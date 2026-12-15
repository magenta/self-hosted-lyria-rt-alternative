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
import math
from pathlib import Path
import secrets
import threading
import time
from typing import Any, AsyncIterator, Callable

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from app.config import ServerConfig, VALID_MODEL_SIZES
from app.engine import (
    FRAME_MS,
    BaseStreamingEngine,
    ChunkMetrics,
    WeightedPrompt,
    create_engine,
    sanitize_prompts,
)

logger = logging.getLogger(__name__)
STATIC_DIR = Path(__file__).resolve().parent / "static"

_ALLOWED_HTTP_METHODS = frozenset({"GET", "POST", "HEAD", "OPTIONS"})


class RateLimiter:
  """Lightweight in-memory sliding-window limiter for API & WS abuse prevention."""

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
class StreamControl:
  """Mutable playback controls shared by a client connection and its generator."""

  playing: bool = False
  reset_requested: bool = False
  conditioning: Any = None
  closed: bool = False
  # Latest client-measured playback buffer (seconds) and a counter that bumps on
  # every report. Audio-device clocks drift from the server clock, so pacing
  # re-anchors to what the browser actually has buffered.
  client_buffer_s: float | None = None
  client_buffer_seq: int = 0
  # When playback last stopped (connections start out paused). Used to drop
  # paused/forgotten tabs so an idle GPU instance can scale to zero.
  paused_since: float | None = dataclasses.field(default_factory=time.monotonic)

  def set_playing(self, playing: bool) -> None:
    if playing:
      self.paused_since = None
    elif self.playing or self.paused_since is None:
      self.paused_since = time.monotonic()
    self.playing = playing

  def paused_for(self) -> float:
    if self.playing or self.paused_since is None:
      return 0.0
    return time.monotonic() - self.paused_since


def apply_buffer_report(ctl: StreamControl, raw_ms: Any) -> bool:
  """Record a client buffer report (milliseconds). Returns False if invalid."""
  if isinstance(raw_ms, bool) or not isinstance(raw_ms, (int, float)):
    return False
  if not math.isfinite(raw_ms):
    return False
  ctl.client_buffer_s = max(0.0, min(float(raw_ms), 10_000.0)) / 1000.0
  ctl.client_buffer_seq += 1
  return True


@dataclasses.dataclass
class HttpStreamSession(StreamControl):
  """State for an HTTP-streaming fallback session (proxies without WebSockets)."""

  session_id: str = ""
  prompts: list[WeightedPrompt] = dataclasses.field(default_factory=list)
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


def apply_prompt_update(ctl: StreamControl, encoded: Any) -> None:
  """Apply newly encoded prompts to a stream.

  An empty prompt mix keeps the previous (active) style so playback never
  stalls mid-stream; the UI pauses explicitly when every knob is at zero.
  """
  if encoded and encoded.get("active"):
    ctl.conditioning = encoded
  elif not (ctl.conditioning and ctl.conditioning.get("active")):
    ctl.conditioning = encoded


async def paced_audio_stream(
    eng: BaseStreamingEngine,
    cfg: ServerConfig,
    ctl: StreamControl,
    should_stop: Callable[[], bool],
) -> AsyncIterator[tuple[bytes, ChunkMetrics]]:
  """Yield PCM16 chunks, staying at most `stream_lead_ms` ahead of real time.

  Generating slightly ahead of playback builds a client-side jitter buffer
  (robust to network hiccups) while keeping prompt changes audible quickly.
  """
  loop = asyncio.get_running_loop()
  chunk_s = cfg.chunk_frames * FRAME_MS / 1000.0
  lead_s = cfg.stream_lead_ms / 1000.0
  model_state = None
  clock_start: float | None = None
  sent_s = 0.0
  applied_report = 0

  while not should_stop() and not ctl.closed:
    if ctl.reset_requested:
      ctl.reset_requested = False
      model_state = await loop.run_in_executor(None, eng.init_state)

    cond = ctl.conditioning
    if not ctl.playing or not cond or not cond.get("active", False):
      clock_start = None  # Re-anchor the real-time clock when playback resumes.
      await asyncio.sleep(0.03)
      continue

    now = loop.time()
    if clock_start is None:
      clock_start, sent_s = now, 0.0
      applied_report = ctl.client_buffer_seq  # Ignore reports from before (re)start.
    elif ctl.client_buffer_seq != applied_report and ctl.client_buffer_s is not None:
      applied_report = ctl.client_buffer_seq
      clock_start = now - sent_s + ctl.client_buffer_s  # => ahead_s == client buffer
    ahead_s = sent_s - (now - clock_start)
    if ahead_s < 0.0:
      # Generation or network fell behind real time: re-anchor, don't burst.
      clock_start = now - sent_s
    elif ahead_s > lead_s:
      await asyncio.sleep(min(ahead_s - lead_s, 0.25))
      continue  # Re-check controls (pause / reset / new prompts) after waiting.

    pcm_bytes, model_state, metrics = await loop.run_in_executor(
        None,
        eng.generate_chunk_pcm16,
        model_state,
        ctl.conditioning,
        cfg.chunk_frames,
    )
    if should_stop() or ctl.closed:
      break
    sent_s += chunk_s
    yield pcm_bytes, metrics


def create_app(
    config: ServerConfig | None = None,
    engine: BaseStreamingEngine | None = None,
) -> FastAPI:
  """Build the FastAPI Prompt DJ application."""
  cfg = config or ServerConfig.from_env()
  # Generous limits: dragging a knob streams ~5-7 prompt updates per second.
  api_rate_limiter = RateLimiter(max_requests=1200, window_seconds=60.0)
  ws_connect_limiter = RateLimiter(max_requests=120, window_seconds=60.0)
  ws_message_limiter = RateLimiter(max_requests=1800, window_seconds=60.0)
  http_sessions: dict[str, HttpStreamSession] = {}
  stream_semaphore = asyncio.Semaphore(cfg.max_concurrent_streams)

  # TODO(security): When APP_ACCESS_TOKEN is unset, endpoints run in open
  # single-user sandbox mode (intended for personal Cloud Run prototypes). For
  # any shared or clinical deployment (such as UCSF CHIME), set APP_ACCESS_TOKEN
  # via Secret Manager or enable Cloud Run IAM / Identity-Aware Proxy
  # (ACCESS_MODE=iap in deploy/cloudrun/deploy.sh).

  state_holder: dict[str, BaseStreamingEngine | None] = {"engine": engine}
  load_state: dict[str, Any] = {
      "stage": "ready" if engine is not None else "starting",
      "error": None,
      "started_at": time.monotonic(),
      "ready_at": time.monotonic() if engine is not None else None,
  }
  def _idle_expired(ctl: StreamControl) -> bool:
    """Paused this long? Then hang up so an idle GPU instance can scale to zero."""
    return cfg.idle_disconnect_s > 0 and ctl.paused_for() >= cfg.idle_disconnect_s

  def _set_stage(stage: str) -> None:
    load_state["stage"] = stage

  def _load_engine_blocking() -> None:
    try:
      eng = create_engine(cfg, status_callback=_set_stage)
      state_holder["engine"] = eng
      load_state["stage"] = "ready"
      load_state["ready_at"] = time.monotonic()
      logger.info(
          "MRT2 engine ready after %.1fs",
          load_state["ready_at"] - load_state["started_at"],
      )
    except BaseException as exc:  # pylint: disable=broad-exception-caught
      logger.exception("Failed to load the MRT2 engine")
      load_state["error"] = f"{type(exc).__name__}: {exc}"
      load_state["stage"] = "failed"

  @asynccontextmanager
  async def lifespan(_app: FastAPI):
    # Load the model in the background so the HTTP port binds immediately:
    # Cloud Run's startup probe passes right away and the UI can show warm-up
    # progress during a scale-from-zero cold start instead of timing out.
    if state_holder["engine"] is None:
      load_state["started_at"] = time.monotonic()
      threading.Thread(
          target=_load_engine_blocking, name="mrt2-engine-loader", daemon=True
      ).start()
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

  def _active_streams() -> int:
    return cfg.max_concurrent_streams - stream_semaphore._value  # noqa: SLF001

  def _load_info() -> dict[str, Any]:
    now = time.monotonic()
    ready_at = load_state["ready_at"]
    return {
        "ready": state_holder["engine"] is not None,
        "stage": load_state["stage"],
        "error": load_state["error"],
        "loading_seconds": round((ready_at or now) - load_state["started_at"], 1),
    }

  @app.middleware("http")
  async def security_headers_middleware(request: Request, call_next):
    if request.method.upper() not in _ALLOWED_HTTP_METHODS:
      return JSONResponse(status_code=405, content={"detail": "Method not allowed"})

    path = request.url.path
    if path.startswith("/api/"):
      if not api_rate_limiter.allow(_client_ip(request)):
        return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})

    response: Response = await call_next(request)

    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self'; "
        "connect-src 'self' ws: wss:; "
        "img-src 'self' data:; "
        "object-src 'none'; "
        "base-uri 'self'; "
        "frame-ancestors 'self'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = (
        "camera=(), microphone=(), geolocation=()"
    )
    if path.startswith("/api/") or path.startswith("/health"):
      response.headers["Cache-Control"] = "no-store"
    elif path == "/" or path.startswith("/static/"):
      # Always revalidate (ETag) so redeploys never serve a stale UI.
      response.headers["Cache-Control"] = "no-cache"
    return response

  app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

  @app.get("/")
  async def index():
    return FileResponse(STATIC_DIR / "index.html")

  @app.get("/favicon.ico", include_in_schema=False)
  async def favicon():
    return FileResponse(STATIC_DIR / "favicon.svg", media_type="image/svg+xml")

  @app.get("/healthz")
  async def healthz():
    """Liveness: the HTTP server is up (the model may still be loading)."""
    return {"status": "alive", **_load_info()}

  @app.get("/health")
  async def health():
    """Readiness: 200 only once the model is loaded and warmed up."""
    eng = state_holder["engine"]
    if eng is not None:
      return {"status": "ok", "model_size": eng.model_size}
    info = _load_info()
    if load_state["error"]:
      return JSONResponse(status_code=500, content={"status": "failed", **info})
    return JSONResponse(status_code=503, content={"status": "loading", **info})

  @app.get("/api/status")
  async def api_status(request: Request):
    _require_auth_http(request)
    eng = state_holder["engine"]
    info: dict[str, Any] = {
        "model_size": cfg.model_size,
        "mock_mode": cfg.mock_mode,
        "chunk_frames": cfg.chunk_frames,
        "chunk_ms": cfg.chunk_frames * FRAME_MS,
        "stream_lead_ms": cfg.stream_lead_ms,
    }
    if eng is not None:
      info.update(eng.status_dict())
    info.update(_load_info())
    info["auth_required"] = cfg.access_token is not None
    info["active_streams"] = _active_streams()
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
    if not ws_connect_limiter.allow(f"ws:{client_host}"):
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
      await websocket.send_json({
          "type": "error",
          "message": "Model loading",
          **_load_info(),
      })
      await websocket.close(code=1013, reason="Model loading")
      return

    # Acquire a GPU stream slot without blocking indefinitely.
    try:
      await asyncio.wait_for(stream_semaphore.acquire(), timeout=1.0)
    except asyncio.TimeoutError:
      await websocket.send_json({
          "type": "error",
          "message": (
              "This GPU is already streaming to another tab or listener. Close "
              "the other session (or raise MAX_CONCURRENT_STREAMS) and retry."
          ),
      })
      await websocket.close(code=1013, reason="Stream slot busy")
      return

    loop = asyncio.get_running_loop()
    ctl = StreamControl()
    stop_event = asyncio.Event()

    async def generator_loop():
      try:
        async for pcm_bytes, metrics in paced_audio_stream(
            eng, cfg, ctl, lambda: stop_event.is_set() or _idle_expired(ctl)
        ):
          await websocket.send_bytes(pcm_bytes)
          await websocket.send_json({
              "type": "telemetry",
              "rtf": round(metrics.rtf, 3),
              "ms_per_frame": round(metrics.ms_per_frame, 2),
              "gen_ms": round(metrics.gen_ms, 1),
              "audio_ms": round(metrics.audio_ms, 1),
              "frames": metrics.frames,
          })
        if _idle_expired(ctl) and not stop_event.is_set():
          # Paused (or forgotten) tab: hang up so the GPU instance can idle out.
          logger.info("Closing WebSocket paused for %.0fs", ctl.paused_for())
          await websocket.send_json({
              "type": "idle",
              "idle_minutes": round(cfg.idle_disconnect_s / 60.0, 2),
          })
          await websocket.close(code=4000, reason="Idle")
      except asyncio.CancelledError:
        return
      except WebSocketDisconnect:
        return
      except Exception:  # pylint: disable=broad-exception-caught
        if stop_event.is_set():
          return
        logger.exception("Error inside streaming generation loop")
        try:
          await websocket.send_json(
              {"type": "error", "message": "Streaming generation error"}
          )
        except Exception:  # pylint: disable=broad-exception-caught
          pass

    gen_task = asyncio.create_task(generator_loop())

    try:
      await websocket.send_json({"type": "ready", **eng.status_dict()})
      while True:
        raw = await websocket.receive_text()
        if len(raw) > 16384:
          await websocket.send_json(
              {"type": "error", "message": "Control message too large"}
          )
          continue
        if not ws_message_limiter.allow(f"wsmsg:{client_host}"):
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
          apply_prompt_update(ctl, encoded)
          await websocket.send_json({
              "type": "prompts_ack",
              "active_count": len(cleaned),
          })
        elif msg_type == "play":
          ctl.set_playing(True)
          await websocket.send_json({"type": "state", "playing": True})
        elif msg_type == "pause":
          ctl.set_playing(False)
          await websocket.send_json({"type": "state", "playing": False})
        elif msg_type == "reset":
          ctl.reset_requested = True
          await websocket.send_json({"type": "state", "reset": True})
        elif msg_type == "ping":
          await websocket.send_json({"type": "pong"})
        elif msg_type == "buffer":
          apply_buffer_report(ctl, msg.get("ms"))  # No ack: sent ~2x per second.
        elif msg_type == "auth":
          continue  # Already authenticated (or auth disabled); ignore.
        else:
          await websocket.send_json(
              {"type": "error", "message": "Unknown message type"}
          )
    except WebSocketDisconnect:
      logger.info("WebSocket client disconnected")
    except RuntimeError:
      # Raised by Starlette when receiving after the server closed the socket
      # (e.g. the idle disconnect above).
      logger.debug("WebSocket closed by server", exc_info=True)
    finally:
      ctl.closed = True
      stop_event.set()
      gen_task.cancel()
      try:
        await gen_task
      except asyncio.CancelledError:
        pass
      stream_semaphore.release()

  # ---------------------------------------------------------------------------
  # HTTP Streaming Fallback (for proxies that strip WebSocket upgrades)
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
      encoded = await loop.run_in_executor(None, eng.encode_prompts, cleaned)
      apply_prompt_update(sess, encoded)
      return {"ok": True, "active_count": len(cleaned)}
    if action == "play":
      sess.set_playing(True)
      return {"ok": True, "playing": True}
    if action == "pause":
      sess.set_playing(False)
      return {"ok": True, "playing": False}
    if action == "reset":
      sess.reset_requested = True
      return {"ok": True, "reset": True}
    if action == "buffer":
      if not apply_buffer_report(sess, body.get("ms")):
        raise HTTPException(status_code=400, detail="Invalid buffer report")
      return {"ok": True}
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

    disconnected = {"value": False}

    async def watch_disconnect():
      while not disconnected["value"] and not sess.closed:
        if await request.is_disconnected():
          disconnected["value"] = True
          return
        await asyncio.sleep(0.5)

    async def ndjson_generator():
      watcher = asyncio.create_task(watch_disconnect())
      try:
        async for pcm_bytes, metrics in paced_audio_stream(
            eng, cfg, sess, lambda: disconnected["value"] or _idle_expired(sess)
        ):
          sess.last_active = time.monotonic()
          line = json.dumps({
              "pcm_b64": base64.b64encode(pcm_bytes).decode("ascii"),
              "rtf": round(metrics.rtf, 3),
              "ms_per_frame": round(metrics.ms_per_frame, 2),
              "gen_ms": round(metrics.gen_ms, 1),
              "audio_ms": round(metrics.audio_ms, 1),
          })
          yield (line + "\n").encode("utf-8")
        if _idle_expired(sess) and not disconnected["value"]:
          logger.info("Ending HTTP stream paused for %.0fs", sess.paused_for())
          idle_line = json.dumps({
              "event": "idle",
              "idle_minutes": round(cfg.idle_disconnect_s / 60.0, 2),
          })
          yield (idle_line + "\n").encode("utf-8")
      finally:
        watcher.cancel()
        sess.closed = True
        http_sessions.pop(session_id, None)
        stream_semaphore.release()

    return StreamingResponse(
        ndjson_generator(),
        media_type="application/x-ndjson",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"},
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
  uvicorn.run(
      app,
      host=cfg.host,
      port=cfg.port,
      log_level="info",
      ws_ping_interval=20.0,
      ws_ping_timeout=60.0,
      timeout_graceful_shutdown=5,
  )


if __name__ == "__main__":
  main()
