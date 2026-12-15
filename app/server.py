"""FastAPI + WebSocket (with HTTP chunked fallback) server for MRT2 Prompt DJ."""

from __future__ import annotations

import argparse
import asyncio
import base64
from collections import defaultdict
from contextlib import asynccontextmanager
import dataclasses
import hmac
import json
import logging
from pathlib import Path
import secrets
import time
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from app.config import ServerConfig, VALID_MODEL_SIZES
from app.engine import (
    BaseStreamingEngine,
    WeightedPrompt,
    create_engine,
    sanitize_prompts,
)

logger = logging.getLogger(__name__)
STATIC_DIR = Path(__file__).resolve().parent / "static"

_ALLOWED_HTTP_METHODS = frozenset({"GET", "POST", "HEAD", "OPTIONS"})


class RateLimiter:
  """Lightweight in-memory per-IP token bucket for API & WS control abuse prevention."""

  def __init__(self, max_requests: int = 120, window_seconds: float = 60.0):
    self._max_requests = max_requests
    self._window = window_seconds
    self._hits: dict[str, list[float]] = defaultdict(list)

  def allow(self, key: str) -> bool:
    now = time.monotonic()
    cutoff = now - self._window
    bucket = [t for t in self._hits[key] if t > cutoff]
    if len(bucket) >= self._max_requests:
      self._hits[key] = bucket
      return False
    bucket.append(now)
    self._hits[key] = bucket
    return True


@dataclasses.dataclass
class HttpStreamSession:
  """State for an HTTP-streaming fallback session (e.g., Colab iframe proxy)."""

  session_id: str
  prompts: list[WeightedPrompt] = dataclasses.field(default_factory=list)
  conditioning: Any = None
  playing: bool = False
  reset_requested: bool = False
  closed: bool = False
  last_active: float = dataclasses.field(default_factory=time.monotonic)


def _extract_bearer(header_value: str | None) -> str | None:
  if not header_value:
    return None
  parts = header_value.strip().split(" ", 1)
  if len(parts) == 2 and parts[0].lower() == "bearer":
    return parts[1].strip()
  return None


def _tokens_match(expected: str, provided: str | None) -> bool:
  if not provided:
    return False
  return hmac.compare_digest(expected.encode("utf-8"), provided.encode("utf-8"))


def create_app(
    config: ServerConfig | None = None,
    engine: BaseStreamingEngine | None = None,
) -> FastAPI:
  """Build the FastAPI Prompt DJ application."""
  cfg = config or ServerConfig.from_env()
  rate_limiter = RateLimiter(max_requests=240, window_seconds=60.0)
  http_sessions: dict[str, HttpStreamSession] = {}
  stream_semaphore = asyncio.Semaphore(cfg.max_concurrent_streams)

  # TODO(security): When APP_ACCESS_TOKEN is unset, endpoints run in open
  # single-user sandbox mode (intended for personal Colab / Cloud Run / Modal
  # prototypes). For any shared or clinical deployment (such as UCSF CHIME),
  # set APP_ACCESS_TOKEN via Secret Manager / Modal Secrets or enable Cloud Run
  # IAM / Identity-Aware Proxy.

  state_holder: dict[str, BaseStreamingEngine | None] = {"engine": engine}

  @asynccontextmanager
  async def lifespan(_app: FastAPI):
    if state_holder["engine"] is None:
      state_holder["engine"] = create_engine(cfg)
    yield
    for sess in http_sessions.values():
      sess.closed = True
    http_sessions.clear()

  app = FastAPI(
      title="Magenta RealTime 2 — Prompt DJ",
      docs_url=None,
      redoc_url=None,
      openapi_url=None,
      lifespan=lifespan,
  )

  if cfg.allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

  def _get_engine() -> BaseStreamingEngine:
    eng = state_holder["engine"]
    if eng is None:
      raise HTTPException(status_code=503, detail="Model engine is still loading")
    return eng

  def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"

  def _require_auth_http(request: Request) -> None:
    if cfg.access_token is None:
      return
    token = _extract_bearer(request.headers.get("authorization"))
    if not _tokens_match(cfg.access_token, token):
      raise HTTPException(status_code=401, detail="Unauthorized")

  @app.middleware("http")
  async def security_headers_middleware(request: Request, call_next):
    if request.method.upper() not in _ALLOWED_HTTP_METHODS:
      return JSONResponse(status_code=405, content={"detail": "Method not allowed"})

    if request.url.path.startswith("/api/"):
      if not rate_limiter.allow(_client_ip(request)):
        return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})

    response: Response = await call_next(request)

    if cfg.allow_iframe:
      frame_ancestors = (
          "'self' https://colab.research.google.com https://*.googleusercontent.com"
      )
    else:
      frame_ancestors = "'self'"
      response.headers["X-Frame-Options"] = "SAMEORIGIN"

    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self'; "
        "connect-src 'self' ws: wss:; "
        "img-src 'self' data:; "
        "object-src 'none'; "
        "base-uri 'self'; "
        f"frame-ancestors {frame_ancestors}"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = (
        "camera=(), microphone=(), geolocation=()"
    )
    if request.url.path.startswith("/api/"):
      response.headers["Cache-Control"] = "no-store"
    return response

  app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

  @app.get("/")
  async def index():
    return FileResponse(STATIC_DIR / "index.html")

  @app.get("/health")
  async def health():
    eng = state_holder["engine"]
    if eng is None:
      return JSONResponse(status_code=503, content={"status": "loading"})
    return {"status": "ok", "model_size": eng.model_size}

  @app.get("/api/status")
  async def api_status(request: Request):
    _require_auth_http(request)
    eng = _get_engine()
    info = eng.status_dict()
    info["auth_required"] = cfg.access_token is not None
    info["active_streams"] = cfg.max_concurrent_streams - stream_semaphore._value  # noqa: SLF001
    info["max_concurrent_streams"] = cfg.max_concurrent_streams
    return info

  # ---------------------------------------------------------------------------
  # WebSocket Real-Time Audio Streaming (/ws)
  # ---------------------------------------------------------------------------

  @app.websocket("/ws")
  async def ws_stream(websocket: WebSocket):
    # Enforce Origin allow-list when configured.
    if cfg.allowed_origins:
      origin = websocket.headers.get("origin")
      if origin and origin not in cfg.allowed_origins:
        await websocket.close(code=1008, reason="Origin not allowed")
        return

    client_host = websocket.client.host if websocket.client else "unknown"
    if not rate_limiter.allow(f"ws:{client_host}"):
      await websocket.close(code=1008, reason="Rate limit exceeded")
      return

    await websocket.accept()

    # Optional token auth (sent in first JSON message or Authorization header,
    # never via URL query parameters).
    if cfg.access_token is not None:
      header_tok = _extract_bearer(websocket.headers.get("authorization"))
      authed = _tokens_match(cfg.access_token, header_tok)
      if not authed:
        try:
          first_raw = await asyncio.wait_for(websocket.receive_text(), timeout=10.0)
          first_msg = json.loads(first_raw)
          if (
              isinstance(first_msg, dict)
              and first_msg.get("type") == "auth"
              and _tokens_match(cfg.access_token, first_msg.get("token"))
          ):
            authed = True
        except Exception:  # pylint: disable=broad-exception-caught
          authed = False
      if not authed:
        await websocket.send_json({"type": "error", "message": "Unauthorized"})
        await websocket.close(code=1008, reason="Unauthorized")
        return

    eng = state_holder["engine"]
    if eng is None:
      await websocket.send_json({"type": "error", "message": "Model loading"})
      await websocket.close(code=1013, reason="Model loading")
      return

    # Acquire a GPU stream slot without blocking indefinitely.
    try:
      await asyncio.wait_for(stream_semaphore.acquire(), timeout=1.0)
    except asyncio.TimeoutError:
      await websocket.send_json({
          "type": "error",
          "message": (
              "GPU stream slot busy. Close another active tab or increase "
              "MAX_CONCURRENT_STREAMS."
          ),
      })
      await websocket.close(code=1013, reason="Stream slot busy")
      return

    loop = asyncio.get_running_loop()
    state_lock = asyncio.Lock()
    playing = False
    reset_requested = False
    conditioning: Any = None
    active_prompts: list[WeightedPrompt] = []
    stop_event = asyncio.Event()

    async def send_status(extra: dict[str, Any] | None = None):
      payload = {"type": "ready", **eng.status_dict()}
      if extra:
        payload.update(extra)
      await websocket.send_json(payload)

    async def generator_loop():
      nonlocal reset_requested
      model_state = None
      chunk_seconds = (cfg.chunk_frames * 40.0) / 1000.0
      next_deadline = loop.time()

      try:
        while not stop_event.is_set():
          async with state_lock:
            is_playing = playing
            should_reset = reset_requested
            cond = conditioning
            if should_reset:
              reset_requested = False

          if should_reset:
            model_state = await loop.run_in_executor(None, eng.init_state)
            next_deadline = loop.time()

          if not is_playing or not cond or not cond.get("active", False):
            await asyncio.sleep(0.03)
            next_deadline = loop.time()
            continue

          pcm_bytes, model_state, metrics = await loop.run_in_executor(
              None,
              eng.generate_chunk_pcm16,
              model_state,
              cond,
              cfg.chunk_frames,
          )
          if stop_event.is_set():
            break

          # Pace slightly behind real-time generation so client jitter buffer
          # doesn't grow unboundedly when GPU RTF << 1.0.
          now = loop.time()
          sleep_s = next_deadline - now
          if sleep_s > 0:
            await asyncio.sleep(min(sleep_s, chunk_seconds))
          elif sleep_s < -chunk_seconds * 2:
            next_deadline = now
          next_deadline += chunk_seconds

          await websocket.send_bytes(pcm_bytes)
          await websocket.send_json({
              "type": "telemetry",
              "rtf": round(metrics.rtf, 3),
              "ms_per_frame": round(metrics.ms_per_frame, 2),
              "gen_ms": round(metrics.gen_ms, 1),
              "audio_ms": round(metrics.audio_ms, 1),
              "frames": metrics.frames,
          })
      except asyncio.CancelledError:
        return
      except WebSocketDisconnect:
        return
      except Exception:  # pylint: disable=broad-exception-caught
        logger.exception("Error inside streaming generation loop")
        try:
          await websocket.send_json(
              {"type": "error", "message": "Streaming generation error"}
          )
        except Exception:  # pylint: disable=broad-exception-caught
          pass

    gen_task = asyncio.create_task(generator_loop())

    try:
      await send_status()
      while True:
        raw = await websocket.receive_text()
        if len(raw) > 16384:
          await websocket.send_json(
              {"type": "error", "message": "Control message too large"}
          )
          continue
        if not rate_limiter.allow(f"wsmsg:{client_host}"):
          await websocket.send_json(
              {"type": "error", "message": "Control rate limit exceeded"}
          )
          continue

        try:
          msg = json.loads(raw)
        except json.JSONDecodeError:
          await websocket.send_json({"type": "error", "message": "Invalid JSON"})
          continue

        if not isinstance(msg, dict):
          await websocket.send_json(
              {"type": "error", "message": "Message must be a JSON object"}
          )
          continue

        msg_type = msg.get("type")
        if msg_type == "prompts":
          try:
            cleaned = sanitize_prompts(msg.get("prompts", []))
          except ValueError as err:
            await websocket.send_json({"type": "error", "message": str(err)})
            continue
          encoded = await loop.run_in_executor(None, eng.encode_prompts, cleaned)
          async with state_lock:
            active_prompts = cleaned
            conditioning = encoded
          await websocket.send_json({
              "type": "prompts_ack",
              "active_count": len(active_prompts),
          })
        elif msg_type == "play":
          async with state_lock:
            playing = True
          await websocket.send_json({"type": "state", "playing": True})
        elif msg_type == "pause":
          async with state_lock:
            playing = False
          await websocket.send_json({"type": "state", "playing": False})
        elif msg_type == "reset":
          async with state_lock:
            reset_requested = True
          await websocket.send_json({"type": "state", "reset": True})
        elif msg_type == "ping":
          await websocket.send_json({"type": "pong"})
        else:
          await websocket.send_json(
              {"type": "error", "message": "Unknown message type"}
          )
    except WebSocketDisconnect:
      logger.info("WebSocket client disconnected")
    finally:
      stop_event.set()
      gen_task.cancel()
      try:
        await gen_task
      except asyncio.CancelledError:
        pass
      stream_semaphore.release()

  # ---------------------------------------------------------------------------
  # HTTP Streaming Fallback (works inside Colab iframes if WS upgrades fail)
  # ---------------------------------------------------------------------------

  def _prune_stale_sessions() -> None:
    cutoff = time.monotonic() - 1800.0
    stale = [sid for sid, s in http_sessions.items() if s.last_active < cutoff]
    for sid in stale:
      http_sessions[sid].closed = True
      del http_sessions[sid]

  @app.post("/api/session")
  async def create_http_session(request: Request):
    _require_auth_http(request)
    _prune_stale_sessions()
    if len(http_sessions) >= 16:
      raise HTTPException(status_code=429, detail="Too many active HTTP sessions")
    sid = secrets.token_urlsafe(24)
    http_sessions[sid] = HttpStreamSession(session_id=sid)
    return {"session_id": sid}

  @app.post("/api/session/{session_id}/control")
  async def control_http_session(session_id: str, request: Request):
    _require_auth_http(request)
    sess = http_sessions.get(session_id)
    if sess is None or sess.closed:
      raise HTTPException(status_code=404, detail="Session not found")
    sess.last_active = time.monotonic()

    try:
      body = await request.json()
    except Exception as exc:
      raise HTTPException(status_code=400, detail="Invalid JSON body") from exc
    if not isinstance(body, dict):
      raise HTTPException(status_code=400, detail="Body must be a JSON object")

    eng = _get_engine()
    loop = asyncio.get_running_loop()
    action = body.get("type")
    if action == "prompts":
      try:
        cleaned = sanitize_prompts(body.get("prompts", []))
      except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err
      sess.prompts = cleaned
      sess.conditioning = await loop.run_in_executor(
          None, eng.encode_prompts, cleaned
      )
      return {"ok": True, "active_count": len(cleaned)}
    if action == "play":
      sess.playing = True
      return {"ok": True, "playing": True}
    if action == "pause":
      sess.playing = False
      return {"ok": True, "playing": False}
    if action == "reset":
      sess.reset_requested = True
      return {"ok": True, "reset": True}
    if action == "close":
      sess.closed = True
      http_sessions.pop(session_id, None)
      return {"ok": True, "closed": True}
    raise HTTPException(status_code=400, detail="Unknown control action")

  @app.get("/api/stream/{session_id}")
  async def stream_http_audio(session_id: str, request: Request):
    _require_auth_http(request)
    sess = http_sessions.get(session_id)
    if sess is None or sess.closed:
      raise HTTPException(status_code=404, detail="Session not found")
    eng = _get_engine()

    try:
      await asyncio.wait_for(stream_semaphore.acquire(), timeout=1.0)
    except asyncio.TimeoutError as exc:
      raise HTTPException(status_code=503, detail="GPU stream slot busy") from exc

    loop = asyncio.get_running_loop()
    chunk_seconds = (cfg.chunk_frames * 40.0) / 1000.0

    async def ndjson_generator():
      model_state = None
      next_deadline = loop.time()
      try:
        while not sess.closed:
          if await request.is_disconnected():
            break
          sess.last_active = time.monotonic()
          if sess.reset_requested:
            sess.reset_requested = False
            model_state = await loop.run_in_executor(None, eng.init_state)
            next_deadline = loop.time()
          if not sess.playing or not sess.conditioning or not sess.conditioning.get("active"):
            await asyncio.sleep(0.05)
            next_deadline = loop.time()
            continue

          pcm_bytes, model_state, metrics = await loop.run_in_executor(
              None,
              eng.generate_chunk_pcm16,
              model_state,
              sess.conditioning,
              cfg.chunk_frames,
          )
          now = loop.time()
          sleep_s = next_deadline - now
          if sleep_s > 0:
            await asyncio.sleep(min(sleep_s, chunk_seconds))
          elif sleep_s < -chunk_seconds * 2:
            next_deadline = now
          next_deadline += chunk_seconds

          line = json.dumps({
              "pcm_b64": base64.b64encode(pcm_bytes).decode("ascii"),
              "rtf": round(metrics.rtf, 3),
              "ms_per_frame": round(metrics.ms_per_frame, 2),
              "gen_ms": round(metrics.gen_ms, 1),
              "audio_ms": round(metrics.audio_ms, 1),
          })
          yield (line + "\n").encode("utf-8")
      finally:
        sess.closed = True
        http_sessions.pop(session_id, None)
        stream_semaphore.release()

    return StreamingResponse(
        ndjson_generator(),
        media_type="application/x-ndjson",
        headers={"X-Accel-Buffering": "no"},
    )

  return app


def main() -> None:
  logging.basicConfig(
      level=logging.INFO,
      format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
  )
  parser = argparse.ArgumentParser(description="MRT2 Prompt DJ streaming server")
  parser.add_argument(
      "--model",
      choices=sorted(VALID_MODEL_SIZES),
      default=None,
      help="MRT2 model size (overrides MRT_MODEL_SIZE)",
  )
  parser.add_argument("--host", default=None, help="Bind host (default from HOST or 127.0.0.1)")
  parser.add_argument("--port", type=int, default=None, help="Bind port (default from PORT or 8000)")
  parser.add_argument("--chunk-frames", type=int, default=None, help="Frames per chunk (40ms/frame)")
  parser.add_argument("--mock", action="store_true", help="Run CPU mock synth engine")
  args = parser.parse_args()

  base = ServerConfig.from_env()
  overrides: dict[str, Any] = {}
  if args.model is not None:
    overrides["model_size"] = args.model
  if args.host is not None:
    overrides["host"] = args.host
  if args.port is not None:
    overrides["port"] = args.port
  if args.chunk_frames is not None:
    overrides["chunk_frames"] = max(1, min(25, args.chunk_frames))
  if args.mock:
    overrides["mock_mode"] = True

  cfg = dataclasses.replace(base, **overrides)
  app = create_app(cfg)
  uvicorn.run(app, host=cfg.host, port=cfg.port, log_level="info")


if __name__ == "__main__":
  main()
