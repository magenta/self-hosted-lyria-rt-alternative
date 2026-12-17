"""FastAPI + WebSocket (with HTTP chunked fallback) server for MRT2 Prompt DJ."""

from __future__ import annotations

import argparse
import asyncio
import base64
from collections import defaultdict
from contextlib import asynccontextmanager
import copy
import dataclasses
import hashlib
import hmac
import json
import logging
from pathlib import Path
import re
import secrets
import time
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.requests import HTTPConnection
import uvicorn
from uvicorn.config import LOGGING_CONFIG

from app.config import ServerConfig, VALID_MODEL_SIZES
from app.engine import FRAME_MS, BaseStreamingEngine, WeightedPrompt, sanitize_prompts
from app.lyria_compat import (
    BUSY_MESSAGE,
    GeminiMusicProtocol,
    GenaiProxyProtocol,
    LyriaContext,
    MusicWsProtocol,
    serve_lyria_session,
)
from app.streaming import (  # pylint: disable=unused-import
    ModelRegistry,
    StreamControl,
    StreamHolder,
    StreamSlots,
    apply_buffer_report,
    apply_prompt_update,
    paced_audio_stream,
)

logger = logging.getLogger(__name__)
STATIC_DIR = Path(__file__).resolve().parent / "static"
APPS_DIR = STATIC_DIR / "apps"
CLIENTS_DIR = Path(__file__).resolve().parent.parent / "clients"
# Drop-in Lyria RealTime clients (see clients/), served at /sdk/<name>.
SDK_FILES = {
    "genai.js": (CLIENTS_DIR / "js" / "genai.js", "text/javascript; charset=utf-8"),
    "genai.d.ts": (CLIENTS_DIR / "js" / "genai.d.ts", "text/plain; charset=utf-8"),
    "lyria_rt.py": (CLIENTS_DIR / "python" / "lyria_rt.py", "text/x-python; charset=utf-8"),
}

_ALLOWED_HTTP_METHODS = frozenset({"GET", "POST", "HEAD", "OPTIONS"})
CLIENT_COOKIE = "mrt_cid"
TOKEN_COOKIE = "mrt_access_token"
_CLIENT_ID_RE = re.compile(r"[A-Za-z0-9_-]{16,64}")
_COOKIE_MAX_AGE = 365 * 24 * 3600
PREEMPTED_MESSAGE = "Playback moved to another tab or app in this browser."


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


# Size caps for what clients send; the apps' JSON messages are tiny.
MAX_BODY_BYTES = 64 * 1024
MAX_WS_MESSAGE_BYTES = 256 * 1024


async def _read_json(request: Request, limit: int = MAX_BODY_BYTES) -> Any:
  """The request's JSON body: 413 if larger than `limit` bytes, 400 if invalid."""
  declared = request.headers.get("content-length", "")
  if declared.isdigit() and int(declared) > limit:
    raise HTTPException(status_code=413, detail="Request body too large")
  body = bytearray()
  async for chunk in request.stream():
    body += chunk
    if len(body) > limit:
      raise HTTPException(status_code=413, detail="Request body too large")
  try:
    return json.loads(body)
  except ValueError as exc:
    raise HTTPException(status_code=400, detail="Invalid JSON body") from exc


class RedactSecretsFilter(logging.Filter):
  """Keeps API keys out of the logs.

  Browsers can only send an API key in the WebSocket URL (`?key=...`), which
  would otherwise be logged with every connection.
  """

  _SECRET_PARAM = re.compile(r"([?&](?:key|access_token)=)[^&\s\"']+")

  def _redact(self, value: Any) -> Any:
    return self._SECRET_PARAM.sub(r"\1REDACTED", value) if isinstance(value, str) else value

  def filter(self, record: logging.LogRecord) -> bool:
    record.msg = self._redact(record.msg)
    if isinstance(record.args, tuple):  # Keep the shape uvicorn's formatters expect.
      record.args = tuple(self._redact(arg) for arg in record.args)
    elif isinstance(record.args, dict):
      record.args = {k: self._redact(v) for k, v in record.args.items()}
    return True


def uvicorn_log_config() -> dict[str, Any]:
  """Uvicorn's default logging, with API keys redacted."""
  config = copy.deepcopy(LOGGING_CONFIG)
  config.setdefault("filters", {})["redact_secrets"] = {"()": RedactSecretsFilter}
  for handler in config["handlers"].values():
    handler.setdefault("filters", []).append("redact_secrets")
  return config


class CollapseSlashesMiddleware:
  """Treat `//ws/...` like `/ws/...`.

  The Gemini JS SDK joins its base URL and path with a doubled slash (Google's
  servers accept that), so SDK clients pointed at this server send `//ws/...`.
  """

  def __init__(self, app):
    self.app = app

  async def __call__(self, scope, receive, send):
    if scope["type"] in ("http", "websocket") and "//" in scope.get("path", ""):
      scope = dict(scope)
      scope["path"] = re.sub(r"/{2,}", "/", scope["path"])
      if isinstance(scope.get("raw_path"), bytes):
        scope["raw_path"] = re.sub(rb"/{2,}", b"/", scope["raw_path"])
    await self.app(scope, receive, send)


def client_identity(conn: HTTPConnection) -> str:
  """Stable per-browser key (cookie, else IP + user agent) for stream handover."""
  cid = conn.cookies.get(CLIENT_COOKIE, "")
  if _CLIENT_ID_RE.fullmatch(cid):
    return f"c:{cid}"
  forwarded = conn.headers.get("x-forwarded-for", "").split(",")[0].strip()
  host = forwarded or (conn.client.host if conn.client else "unknown")
  agent = hashlib.sha256(conn.headers.get("user-agent", "").encode()).hexdigest()[:12]
  return f"ip:{host}|{agent}"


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
  http_holders: dict[str, StreamHolder] = {}
  # Model picked on a Lyria app page, per browser. Every page load starts over
  # on the default model (mrt2_small), so a bigger model only ever loads when
  # someone picks it; the choice covers that page's reconnects.
  client_models: dict[str, str] = {}
  # A slot = a listener actively generating (GPU time is the bottleneck).
  slots = StreamSlots(cfg.max_concurrent_streams)

  # Security: without APP_ACCESS_TOKEN, anyone who can reach the server can use
  # it (fine for a personal prototype). For anything shared, set
  # APP_ACCESS_TOKEN or put the service behind Cloud Run IAM / Identity-Aware
  # Proxy (ACCESS_MODE=private or iap in deploy/cloudrun/deploy.sh).

  registry = ModelRegistry(cfg, preloaded=engine)

  def _idle_expired(ctl: StreamControl) -> bool:
    """Paused this long? Then hang up so an idle GPU instance can scale to zero."""
    return cfg.idle_disconnect_s > 0 and ctl.paused_for() >= cfg.idle_disconnect_s

  @asynccontextmanager
  async def lifespan(_app: FastAPI):
    # Load the model in the background so the HTTP port binds immediately:
    # Cloud Run's startup probe passes right away and the UI can show warm-up
    # progress during a scale-from-zero cold start instead of timing out.
    registry.ensure_loading(registry.default_model)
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
  app.add_middleware(CollapseSlashesMiddleware)
  app.state.registry = registry  # For introspection (tests, debugging).
  app.state.slots = slots

  if cfg.allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

  def _get_engine() -> BaseStreamingEngine:
    eng = registry.default_engine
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
    return slots.active

  def _load_info() -> dict[str, Any]:
    """Loading state of the default model (drives cold-start UX and /health)."""
    return registry.info(registry.default_model)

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
    if path.startswith("/apps/"):
      # The bundled AI Studio apps use inline styles (Lit templates) and Google
      # Fonts; scripts stay same-origin only.
      style_src = "'self' 'unsafe-inline' https://fonts.googleapis.com"
      font_src = "'self' https://fonts.gstatic.com"
    else:
      style_src, font_src = "'self'", "'self'"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        f"style-src {style_src}; "
        f"font-src {font_src}; "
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
    elif path == "/" or path.startswith(("/static/", "/apps/", "/sdk/")):
      # Always revalidate (ETag) so redeploys never serve a stale UI.
      response.headers["Cache-Control"] = "no-cache"
    is_page = response.headers.get("content-type", "").startswith("text/html")
    if is_page:
      client_models.pop(client_identity(request), None)  # New page: default model.
    if is_page and not _CLIENT_ID_RE.fullmatch(request.cookies.get(CLIENT_COOKIE, "")):
      # Identifies this browser so its tabs and apps hand one stream between
      # them instead of being refused as busy (see StreamSlots).
      response.set_cookie(
          CLIENT_COOKIE, secrets.token_urlsafe(18), max_age=_COOKIE_MAX_AGE,
          path="/", httponly=True, samesite="lax",
      )
    return response

  app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
  if APPS_DIR.is_dir():
    # The web apps, each at /apps/<name>/ (built from frontends/, except the
    # plain-JS PromptDJ MIDI).
    app.mount("/apps", StaticFiles(directory=str(APPS_DIR), html=True), name="apps")

  @app.get("/")
  async def index():
    """App chooser."""
    return FileResponse(STATIC_DIR / "home.html")

  @app.get("/favicon.ico", include_in_schema=False)
  async def favicon():
    return FileResponse(STATIC_DIR / "favicon.svg", media_type="image/svg+xml")

  @app.get("/sdk/{name}")
  async def sdk_file(name: str):
    """The drop-in Lyria RealTime clients, importable straight from this server.

    Any site may load them (e.g. `import ... from 'https://SERVER/sdk/genai.js'`).
    """
    path, media_type = SDK_FILES.get(name, (None, None))
    if path is None or not path.is_file():
      raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(path, media_type=media_type,
                        headers={"Access-Control-Allow-Origin": "*"})

  @app.get("/healthz")
  async def healthz():
    """Liveness: the HTTP server is up (the model may still be loading)."""
    return {"status": "alive", **_load_info()}

  @app.get("/health")
  async def health():
    """Readiness: 200 only once the default model is loaded and warmed up."""
    eng = registry.default_engine
    if eng is not None:
      return {"status": "ok", "model_size": eng.model_size}
    info = _load_info()
    if info["error"]:
      return JSONResponse(status_code=500, content={"status": "failed", **info})
    return JSONResponse(status_code=503, content={"status": "loading", **info})

  @app.get("/api/status")
  async def api_status(request: Request):
    _require_auth_http(request)
    eng = registry.default_engine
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
    info["default_model"] = registry.default_model
    info["models"] = registry.all_info()
    info["auth_required"] = cfg.access_token is not None
    info["active_streams"] = _active_streams()
    info["max_concurrent_streams"] = cfg.max_concurrent_streams
    return info

  @app.post("/api/model")
  async def choose_model(request: Request):
    """Pick the MRT2 model for this browser's Lyria-compatible app sessions.

    Used by the app bar's model picker. Live sessions switch at the next chunk
    once the model is loaded, and sessions the page opens later (reconnects)
    use it too, until the browser loads a page again.
    """
    _require_auth_http(request)
    body = await _read_json(request)
    name = body.get("model") if isinstance(body, dict) else None
    if not isinstance(name, str) or not registry.ensure_loading(name):
      raise HTTPException(status_code=400, detail=f"Model {name!r} is not available")
    client = client_identity(request)
    client_models[client] = name
    for holder in slots.sessions(client, kind="lyria"):
      holder.ctl.model = name
    return {"requested": name, "models": registry.all_info()}

  # ---------------------------------------------------------------------------
  # Lyria RealTime-compatible endpoints (apps written for the Lyria RT API)
  # ---------------------------------------------------------------------------

  async def _admit_ws(websocket: WebSocket) -> bool:
    if cfg.allowed_origins:
      origin = websocket.headers.get("origin")
      if origin and origin not in cfg.allowed_origins:
        await websocket.close(code=1008, reason="Origin not allowed")
        return False
    client_host = websocket.client.host if websocket.client else "unknown"
    if not ws_connect_limiter.allow(f"ws:{client_host}"):
      await websocket.close(code=1008, reason="Rate limit exceeded")
      return False
    return True

  def _ws_authorized(websocket: WebSocket) -> bool:
    """APP_ACCESS_TOKEN works as the "API key" of the Lyria-compatible APIs.

    Accepted where the Gemini SDKs send their API key (`?key=` from JS,
    `x-goog-api-key` from Python) plus bearer tokens and the app cookie.
    """
    if cfg.access_token is None:
      return True
    candidates = (
        _extract_bearer(websocket.headers.get("authorization")),
        websocket.headers.get("x-goog-api-key"),
        websocket.query_params.get("key"),
        websocket.query_params.get("access_token"),
        websocket.cookies.get(TOKEN_COOKIE),
    )
    return any(_tokens_match(cfg.access_token, token) for token in candidates if token)

  lyria_ctx = LyriaContext(
      cfg=cfg,
      registry=registry,
      slots=slots,
      admit=_admit_ws,
      authorized=_ws_authorized,
      message_allowed=lambda client: ws_message_limiter.allow(f"wsmsg:{client}"),
      client_of=client_identity,
      model_for=client_models.get,
  )

  @app.websocket("/ws/google.ai.generativelanguage.{version}.GenerativeService.{method}")
  async def lyria_gemini_api(websocket: WebSocket, version: str, method: str):
    """The Gemini API's Lyria RealTime endpoint (BidiGenerateMusic).

    Same path as on generativelanguage.googleapis.com, so the official SDKs
    work with their base URL set to this server.
    """
    del version  # v1alpha (what Lyria RealTime used), v1beta, v1: all the same here.
    if method not in ("BidiGenerateMusic", "BidiGenerateMusicConstrained"):
      if await _admit_ws(websocket):
        await websocket.accept()
        await websocket.close(
            code=1008, reason=f"{method} is not served here; this server hosts BidiGenerateMusic."[:123]
        )
      return
    await serve_lyria_session(websocket, GeminiMusicProtocol(), lyria_ctx)

  @app.websocket("/api/live-ws")
  async def lyria_genai_proxy(websocket: WebSocket):
    """AI Studio genaiProxy protocol (PromptDJ, Prompt DJ Kaoss, ...)."""
    await serve_lyria_session(websocket, GenaiProxyProtocol(), lyria_ctx)

  @app.websocket("/ws/music")
  async def lyria_music_ws(websocket: WebSocket):
    """Lyria Snake demo protocol."""
    await serve_lyria_session(websocket, MusicWsProtocol(), lyria_ctx)

  # ---------------------------------------------------------------------------
  # WebSocket Real-Time Audio Streaming (/ws)
  # ---------------------------------------------------------------------------

  @app.websocket("/ws")
  async def ws_stream(websocket: WebSocket):
    if not await _admit_ws(websocket):
      return
    client_host = websocket.client.host if websocket.client else "unknown"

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

    eng = registry.default_engine
    if eng is None:
      await websocket.send_json({
          "type": "error",
          "message": "Model loading",
          **_load_info(),
      })
      await websocket.close(code=1013, reason="Model loading")
      return

    loop = asyncio.get_running_loop()
    ctl = StreamControl(model=registry.default_model)
    stop_event = asyncio.Event()

    def _on_preempt() -> None:
      # Another tab/app of this browser pressed play and took over the stream.
      async def _notify() -> None:
        try:
          await websocket.send_json({"type": "preempted", "message": PREEMPTED_MESSAGE})
        except Exception:  # pylint: disable=broad-exception-caught
          pass  # Already disconnected.

      asyncio.ensure_future(_notify())

    holder = StreamHolder(
        client=client_identity(websocket), kind="ui", ctl=ctl, on_preempt=_on_preempt
    )
    slots.register(holder)

    async def generator_loop():
      try:
        async for pcm_bytes, metrics, model in paced_audio_stream(
            registry, cfg, ctl, lambda: stop_event.is_set() or _idle_expired(ctl)
        ):
          await websocket.send_bytes(pcm_bytes)
          await websocket.send_json({
              "type": "telemetry",
              "model": model,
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
      await websocket.send_json({
          "type": "ready",
          **eng.status_dict(),
          "default_model": registry.default_model,
          "models": registry.all_info(),
      })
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
          if not slots.acquire(holder):
            await websocket.send_json({"type": "busy", "message": BUSY_MESSAGE})
            continue
          ctl.set_playing(True)
          await websocket.send_json({"type": "state", "playing": True})
        elif msg_type == "pause":
          ctl.set_playing(False)
          slots.release(holder)
          await websocket.send_json({"type": "state", "playing": False})
        elif msg_type == "reset":
          ctl.reset_requested = True
          await websocket.send_json({"type": "state", "reset": True})
        elif msg_type == "ping":
          await websocket.send_json({"type": "pong"})
        elif msg_type == "buffer":
          apply_buffer_report(ctl, msg.get("ms"))  # No ack: sent ~2x per second.
        elif msg_type == "model":
          name = msg.get("model")
          if not isinstance(name, str) or not registry.ensure_loading(name):
            await websocket.send_json({
                "type": "error",
                "message": f"Model {name!r} is not available on this server.",
            })
            continue
          ctl.model = name  # Generator switches once the model is resident.
          await websocket.send_json({
              "type": "model",
              "requested": name,
              "active": ctl.active_model,
              "models": registry.all_info(),
          })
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
      slots.unregister(holder)

  # ---------------------------------------------------------------------------
  # HTTP Streaming Fallback (for proxies that strip WebSocket upgrades)
  # ---------------------------------------------------------------------------

  def _close_http_session(session_id: str) -> None:
    sess = http_sessions.pop(session_id, None)
    if sess is not None:
      sess.closed = True
    holder = http_holders.pop(session_id, None)
    if holder is not None:
      slots.unregister(holder)

  def _prune_stale_sessions() -> None:
    cutoff = time.monotonic() - 1800.0
    stale = [sid for sid, s in http_sessions.items() if s.last_active < cutoff]
    for sid in stale:
      _close_http_session(sid)

  @app.post("/api/session")
  async def create_http_session(request: Request):
    _require_auth_http(request)
    _prune_stale_sessions()
    if len(http_sessions) >= 16:
      raise HTTPException(status_code=429, detail="Too many active HTTP sessions")
    sid = secrets.token_urlsafe(24)
    sess = HttpStreamSession(session_id=sid, model=registry.default_model)
    http_sessions[sid] = sess
    http_holders[sid] = StreamHolder(client=client_identity(request), kind="ui", ctl=sess)
    slots.register(http_holders[sid])
    return {"session_id": sid}

  @app.post("/api/session/{session_id}/control")
  async def control_http_session(session_id: str, request: Request):
    _require_auth_http(request)
    sess = http_sessions.get(session_id)
    if sess is None or sess.closed:
      raise HTTPException(status_code=404, detail="Session not found")
    sess.last_active = time.monotonic()

    body = await _read_json(request)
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
      if not slots.acquire(http_holders[session_id]):
        raise HTTPException(status_code=503, detail=BUSY_MESSAGE)
      sess.set_playing(True)
      return {"ok": True, "playing": True}
    if action == "pause":
      sess.set_playing(False)
      slots.release(http_holders[session_id])
      return {"ok": True, "playing": False}
    if action == "reset":
      sess.reset_requested = True
      return {"ok": True, "reset": True}
    if action == "model":
      name = body.get("model")
      if not isinstance(name, str) or not registry.ensure_loading(name):
        raise HTTPException(status_code=400, detail=f"Model {name!r} is not available")
      sess.model = name
      return {
          "ok": True,
          "requested": name,
          "active": sess.active_model,
          "models": registry.all_info(),
      }
    if action == "buffer":
      if not apply_buffer_report(sess, body.get("ms")):
        raise HTTPException(status_code=400, detail="Invalid buffer report")
      return {"ok": True}
    if action == "close":
      _close_http_session(session_id)
      return {"ok": True, "closed": True}
    raise HTTPException(status_code=400, detail="Unknown control action")

  @app.get("/api/stream/{session_id}")
  async def stream_http_audio(session_id: str, request: Request):
    _require_auth_http(request)
    sess = http_sessions.get(session_id)
    if sess is None or sess.closed:
      raise HTTPException(status_code=404, detail="Session not found")
    _get_engine()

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
        async for pcm_bytes, metrics, model in paced_audio_stream(
            registry, cfg, sess, lambda: disconnected["value"] or _idle_expired(sess)
        ):
          sess.last_active = time.monotonic()
          line = json.dumps({
              "pcm_b64": base64.b64encode(pcm_bytes).decode("ascii"),
              "model": model,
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
        _close_http_session(session_id)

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
  for handler in logging.getLogger().handlers:
    handler.addFilter(RedactSecretsFilter())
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
      log_config=uvicorn_log_config(),
      ws_max_size=MAX_WS_MESSAGE_BYTES,
      ws_ping_interval=20.0,
      ws_ping_timeout=60.0,
      timeout_graceful_shutdown=5,
  )


if __name__ == "__main__":
  main()
