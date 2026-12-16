"""Lyria RealTime API compatibility: run apps built for Lyria RealTime on MRT2.

Three WebSocket protocols are served. All carry the Lyria RealTime `live.music`
session API (weighted prompts, music generation config, play, pause, stop,
reset context) and stream 48 kHz stereo 16-bit PCM, base64-encoded, like Lyria:

* `/ws/google.ai.generativelanguage.{version}.GenerativeService.BidiGenerateMusic`:
  the Gemini API's own Lyria RealTime protocol at the same path as on
  generativelanguage.googleapis.com. The official SDKs (`@google/genai` and
  `google-genai` up to 3.9) connect to it when their base URL points at this
  server, so existing apps only change that URL (and their API key).
* `/api/live-ws`: the protocol of AI Studio's `genaiProxy.ts`, the drop-in
  `@google/genai` shim used by apps exported from AI Studio Build (PromptDJ,
  Prompt DJ Kaoss, ...). Those apps run against this server unchanged.
* `/ws/music`: the simpler protocol of the Lyria Snake demo's own server.

Model names: `models/lyria-realtime-exp` (or any `lyria*` name) streams on the
server's default MRT2 model; `models/mrt2_small` and `models/mrt2_base` pick
one explicitly.

Lyria `musicGenerationConfig` maps onto MRT2 where an equivalent exists:
temperature, topK and guidance (style CFG). bpm, density, brightness, scale,
muteBass, muteDrums, onlyBassAndDrums, seed and musicGenerationMode have no
MRT2 equivalent yet and are ignored (MRT2's drum conditioning was tried for
muteDrums but made no measurable difference).
"""

from __future__ import annotations

import asyncio
import base64
import dataclasses
import json
import logging
import math
from typing import Any, Awaitable, Callable

from fastapi import WebSocket, WebSocketDisconnect

from app.config import ServerConfig
from app.engine import MAX_PROMPTS, MAX_WEIGHT, WeightedPrompt, sanitize_prompts
from app.streaming import (
    ModelRegistry,
    StreamControl,
    StreamHolder,
    StreamSlots,
    apply_prompt_update,
    paced_audio_stream,
)

logger = logging.getLogger(__name__)

AUDIO_MIME = "audio/pcm;rate=48000;channels=2"
# Linear 16-bit PCM, as the Gemini API labeled Lyria RealTime audio chunks.
GEMINI_AUDIO_MIME = "audio/l16;rate=48000;channels=2"
# Lyria apps keep their own ~1.5-2 s playback buffer, so the server only needs
# a small lead of its own (more would just add knob-to-ear latency).
LYRIA_LEAD_MS = 400
IDLE_CLOSE_CODE = 4000

UNSUPPORTED_CONFIG_KEYS = (
    "bpm", "density", "brightness", "scale", "muteBass", "muteDrums",
    "onlyBassAndDrums", "seed", "musicGenerationMode",
)
_UNSET = (None, False, "", "SCALE_UNSPECIFIED", "MUSIC_GENERATION_MODE_UNSPECIFIED")

BUSY_MESSAGE = (
    "This server is already streaming to another listener "
    "(MAX_CONCURRENT_STREAMS). Try again when they stop."
)
# WebSocket close codes, following the Gemini API's use of them.
CLOSE_UNSUPPORTED = 1003
CLOSE_INVALID_ARGUMENT = 1007
CLOSE_POLICY = 1008  # Bad API key, unknown model.
CLOSE_INTERNAL = 1011
CLOSE_TRY_AGAIN_LATER = 1013  # Busy.


def _number(value: Any) -> float | None:
  if isinstance(value, bool) or not isinstance(value, (int, float)):
    return None
  return float(value) if math.isfinite(value) else None


def _camel(key: str) -> str:
  head, *rest = key.split("_")
  return head + "".join(part[:1].upper() + part[1:] for part in rest)


def camelize(value: Any) -> Any:
  """Accept snake_case JSON field names too (Google APIs accept both)."""
  if isinstance(value, dict):
    return {_camel(k) if isinstance(k, str) else k: camelize(v) for k, v in value.items()}
  if isinstance(value, list):
    return [camelize(v) for v in value]
  return value


def _close_reason(text: str) -> str:
  """WebSocket close reasons are limited to 123 bytes of UTF-8."""
  data = text.encode("utf-8")[:123]
  return data.decode("utf-8", errors="ignore")


def resolve_model(name: Any, available: tuple[str, ...]) -> tuple[str, str | None]:
  """Map a requested model name to an MRT2 model ("" = the server's choice).

  Returns (model, error message).
  """
  if not isinstance(name, str) or not name.strip():
    return "", None
  short = name.strip().split("/")[-1]
  if short.startswith("lyria"):
    return "", None  # e.g. models/lyria-realtime-exp: stream on the default model.
  if short in available:
    return short, None
  if short in ("mrt2_small", "mrt2_base"):
    return "", f"models/{short} is not enabled on this server (see MRT_MODELS)."
  return "", (
      f"Model {name} is not found. Use models/lyria-realtime-exp, "
      f"{', '.join('models/' + m for m in available)}."
  )


def _is_disconnect(exc: BaseException) -> bool:
  """Errors that just mean the client went away (send/receive on a closed socket)."""
  return isinstance(exc, (WebSocketDisconnect, RuntimeError)) or type(
      exc
  ).__name__.startswith("ConnectionClosed")


def map_generation_config(raw: Any) -> tuple[dict[str, Any], list[str]]:
  """Translate a Lyria `musicGenerationConfig` into MRT2 sampling overrides.

  Returns (overrides, ignored field names). Like Lyria, every call replaces
  the whole config: unset fields fall back to the server's MRT2 defaults.
  """
  if not isinstance(raw, dict):
    return {}, []
  raw = camelize(raw)
  sampling: dict[str, Any] = {}
  if (temperature := _number(raw.get("temperature"))) is not None:
    sampling["temperature"] = min(max(temperature, 0.05), 3.0)
  if (top_k := _number(raw.get("topK"))) is not None:
    sampling["top_k"] = int(min(max(round(top_k), 1), 1000))
  if (guidance := _number(raw.get("guidance"))) is not None:
    sampling["cfg_musiccoca"] = min(max(guidance, 0.0), 6.0)
  ignored = [k for k in UNSUPPORTED_CONFIG_KEYS if raw.get(k) not in _UNSET]
  return sampling, ignored


def clean_weighted_prompts(raw: Any) -> list[WeightedPrompt] | None:
  """Lenient `weightedPrompts` parsing (None if nothing usable was sent).

  Lyria weights are relative, so oversized weights are scaled down together
  (keeping their ratios) and only the strongest MAX_PROMPTS prompts are kept.
  """
  if not isinstance(raw, list):
    return None
  items = []
  for item in raw:
    if not isinstance(item, dict) or not isinstance(item.get("text"), str):
      continue
    weight = _number(item.get("weight"))
    if weight is None or weight <= 0:
      continue
    items.append({"text": item["text"], "weight": weight})
  items.sort(key=lambda p: -p["weight"])
  items = items[:MAX_PROMPTS]
  top = max((p["weight"] for p in items), default=0.0)
  if top > MAX_WEIGHT:
    for p in items:
      p["weight"] *= MAX_WEIGHT / top
  try:
    return sanitize_prompts(items)
  except ValueError:
    return None


class GeminiMusicProtocol:
  """The Gemini API's Lyria RealTime protocol (BidiGenerateMusic).

  Client messages: {"setup": {"model"}}, {"clientContent": {"weightedPrompts"}},
  {"musicGenerationConfig": {...}}, {"playbackControl": "PLAY" | "PAUSE" |
  "STOP" | "RESET_CONTEXT"}. Server messages: {"setupComplete": {}} and
  {"serverContent": {"audioChunks": [{"data", "mimeType"}]}}. Like the Gemini
  API there is no in-band error message: errors close the socket with a code
  and reason, which the SDKs raise as errors.
  """

  needs_connect = True

  def parse(self, msg: dict[str, Any]) -> tuple[str, Any]:
    msg = camelize(msg)
    if "setup" in msg:
      setup = msg["setup"] if isinstance(msg["setup"], dict) else {}
      return "connect", setup.get("model")
    if "clientContent" in msg:
      content = msg["clientContent"] if isinstance(msg["clientContent"], dict) else {}
      return "prompts", content.get("weightedPrompts")
    if "musicGenerationConfig" in msg:
      return "config", msg["musicGenerationConfig"] or {}
    if "playbackControl" in msg:
      control = str(msg["playbackControl"]).upper()
      return {
          "PLAY": "play", "PAUSE": "pause", "STOP": "stop",
          "RESET_CONTEXT": "resetContext",
      }.get(control, "unknown"), control
    return "unknown", None

  def ready(self) -> list[dict[str, Any]]:
    return [{"setupComplete": {}}]

  def audio(self, b64: str) -> dict[str, Any]:
    return {"serverContent": {"audioChunks": [{"data": b64, "mimeType": GEMINI_AUDIO_MIME}]}}

  def warning(self, text: str) -> dict[str, Any] | None:
    del text  # The protocol has no warning message (the SDKs reject unknown fields).
    return None

  def error(self, text: str) -> dict[str, Any] | None:
    del text  # Errors close the socket instead (see `fail`).
    return None

  def idle(self, text: str) -> list[dict[str, Any]]:
    del text  # The close reason explains it.
    return []


class GenaiProxyProtocol:
  """AI Studio `genaiProxy.ts` protocol (`/api/live-ws`)."""

  needs_connect = True

  def parse(self, msg: dict[str, Any]) -> tuple[str, Any]:
    kind = msg.get("type")
    params = msg.get("params") if isinstance(msg.get("params"), dict) else {}
    if kind == "connect_music":
      return "connect", msg.get("model")
    if kind == "connect":
      return "unsupported", (
          "This server hosts Lyria RealTime music sessions "
          "(ai.live.music.connect) only, not the Gemini Live API."
      )
    if kind == "setWeightedPrompts":
      return "prompts", params.get("weightedPrompts")
    if kind == "setMusicGenerationConfig":
      return "config", params.get("musicGenerationConfig")
    if kind in ("play", "pause", "stop", "resetContext", "close"):
      return kind, None
    return "unknown", kind

  def ready(self) -> list[dict[str, Any]]:
    return [{"type": "connected"}, {"type": "message", "data": {"setupComplete": {}}}]

  def audio(self, b64: str) -> dict[str, Any]:
    return {
        "type": "message",
        "data": {"serverContent": {"audioChunks": [{"data": b64, "mimeType": AUDIO_MIME}]}},
    }

  def warning(self, text: str) -> dict[str, Any] | None:
    return {"type": "message", "data": {"warning": text}}

  def error(self, text: str) -> dict[str, Any]:
    return {"type": "error", "message": text}

  def idle(self, text: str) -> list[dict[str, Any]]:
    del text  # These apps report any close as a connection error; just close.
    return []


class MusicWsProtocol:
  """Lyria Snake demo server protocol (`/ws/music`)."""

  needs_connect = False

  def parse(self, msg: dict[str, Any]) -> tuple[str, Any]:
    kind = msg.get("type")
    if kind == "setWeightedPrompts":
      return "prompts", msg.get("weightedPrompts")
    if kind == "setMusicGenerationConfig":
      return "config", msg.get("musicGenerationConfig")
    if kind in ("play", "pause", "stop", "resetContext", "close"):
      return kind, None
    return "unknown", kind

  def ready(self) -> list[dict[str, Any]]:
    return [{"type": "setupComplete"}]

  def audio(self, b64: str) -> dict[str, Any]:
    return {"type": "audioChunk", "data": b64}

  def warning(self, text: str) -> dict[str, Any] | None:
    del text
    return None

  def error(self, text: str) -> dict[str, Any]:
    return {"type": "error", "message": text}

  def idle(self, text: str) -> list[dict[str, Any]]:
    # An error first stops the app's automatic reconnect (which would keep an
    # idle GPU instance alive) and tells the player why the music stopped.
    return [self.error(text)]


@dataclasses.dataclass
class LyriaContext:
  """Server facilities a Lyria-compatible session needs."""

  cfg: ServerConfig
  registry: ModelRegistry
  slots: StreamSlots
  # Origin / rate-limit checks before accept; closes the socket and returns False.
  admit: Callable[[WebSocket], Awaitable[bool]]
  authorized: Callable[[WebSocket], bool]
  message_allowed: Callable[[str], bool]
  client_of: Callable[[WebSocket], str]
  # Model this browser picked on the current page (None = default model).
  model_for: Callable[[str], str | None]


Protocol = GeminiMusicProtocol | GenaiProxyProtocol | MusicWsProtocol


async def fail(
    websocket: WebSocket, protocol: Protocol, code: int, text: str, *, fatal: bool
) -> None:
  """Report an error the protocol's way (in-band message and/or close frame).

  Protocols without an in-band error message (the Gemini API's) always close.
  """
  msg = protocol.error(text)
  if msg is not None:
    await websocket.send_json(msg)
  if fatal or msg is None:
    await websocket.close(code=code, reason=_close_reason(text))


async def serve_lyria_session(websocket: WebSocket, protocol: Protocol, ctx: LyriaContext) -> None:
  """Run one Lyria RealTime-style music session over `websocket`."""
  if not await ctx.admit(websocket):
    return
  await websocket.accept()
  cfg, registry, slots = ctx.cfg, ctx.registry, ctx.slots
  client = ctx.client_of(websocket)

  if not ctx.authorized(websocket):
    await fail(websocket, protocol, CLOSE_POLICY,
               "API key not valid. Pass this server's APP_ACCESS_TOKEN as the API key.",
               fatal=True)
    return

  requested = ""
  try:
    if protocol.needs_connect:
      raw = await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
      msg = json.loads(raw)
      cmd, arg = protocol.parse(msg if isinstance(msg, dict) else {})
      if cmd != "connect":
        reason = arg if cmd == "unsupported" else (
            "The first message must set up the session (setup / connect_music)."
        )
        await fail(websocket, protocol, CLOSE_UNSUPPORTED, reason, fatal=True)
        return
      requested, error = resolve_model(arg, registry.models)
      if error:
        await fail(websocket, protocol, CLOSE_POLICY, error, fatal=True)
        return

    # Cold start: hold the session open until the default model is ready (the
    # apps show their own loading state meanwhile).
    while registry.default_engine is None:
      info = registry.info(registry.default_model)
      if info["error"]:
        await fail(websocket, protocol, CLOSE_INTERNAL,
                   f"Model failed to load: {info['error']}", fatal=True)
        return
      await asyncio.sleep(0.5)
  except (WebSocketDisconnect, asyncio.TimeoutError, json.JSONDecodeError, RuntimeError):
    try:
      await websocket.close(code=1002)
    except Exception:  # pylint: disable=broad-exception-caught
      pass
    return

  eng = registry.default_engine
  loop = asyncio.get_running_loop()
  ctl = StreamControl(model=registry.default_model)
  # An explicit model in the setup message wins; otherwise this browser's pick
  # in the app bar (if any), otherwise the server's default model.
  wanted = requested or ctx.model_for(client) or ""
  if wanted and wanted != registry.default_model and registry.ensure_loading(wanted):
    ctl.model = wanted  # Streams on the default model until this one is loaded.
  holder = StreamHolder(client=client, kind="lyria", ctl=ctl)
  slots.register(holder)
  stop_event = asyncio.Event()
  idle_s = cfg.idle_disconnect_s

  def idle_expired() -> bool:
    # A browser's other sessions (e.g. one an app lost track of) only hang up
    # once the whole browser is idle, so they can't interrupt live playback.
    return (
        idle_s > 0
        and ctl.paused_for() >= idle_s
        and slots.client_idle_for(client) >= idle_s
    )

  async def generator_loop():
    try:
      async for pcm, _metrics, _model in paced_audio_stream(
          registry, cfg, ctl, lambda: stop_event.is_set() or idle_expired(),
          lead_ms=LYRIA_LEAD_MS,
      ):
        await websocket.send_json(protocol.audio(base64.b64encode(pcm).decode("ascii")))
      if idle_expired() and not stop_event.is_set():
        minutes = max(1, round(idle_s / 60.0))
        logger.info("Closing Lyria session paused for %.0fs", ctl.paused_for())
        text = (
            f"Paused for {minutes} min, so the server released the GPU to save "
            "money. Reload the page to play again."
        )
        for msg in protocol.idle(text):
          await websocket.send_json(msg)
        reason = "Idle" if not isinstance(protocol, GeminiMusicProtocol) else (
            f"Paused for {minutes} min; reconnect to play again."
        )
        await websocket.close(code=IDLE_CLOSE_CODE, reason=reason)
    except (asyncio.CancelledError, WebSocketDisconnect):
      return
    except Exception as exc:  # pylint: disable=broad-exception-caught
      if stop_event.is_set() or _is_disconnect(exc):
        return
      logger.exception("Error inside Lyria-compatible generation loop")
      try:
        await fail(websocket, protocol, CLOSE_INTERNAL, "Streaming generation error", fatal=False)
      except Exception:  # pylint: disable=broad-exception-caught
        pass

  gen_task = asyncio.create_task(generator_loop())
  warned: set[str] = set()
  try:
    for msg in protocol.ready():
      await websocket.send_json(msg)
    while True:
      raw = await websocket.receive_text()
      if len(raw) > 65536 or not ctx.message_allowed(client):
        continue
      try:
        msg = json.loads(raw)
      except json.JSONDecodeError:
        continue
      if not isinstance(msg, dict):
        continue
      cmd, arg = protocol.parse(msg)
      if cmd == "prompts":
        prompts = clean_weighted_prompts(arg)
        if prompts is not None:
          encoded = await loop.run_in_executor(None, eng.encode_prompts, prompts)
          apply_prompt_update(ctl, encoded)
      elif cmd == "config":
        sampling, ignored = map_generation_config(arg)
        ctl.sampling = sampling or None
        fresh = [k for k in ignored if k not in warned]
        if fresh:
          warned.update(fresh)
          logger.info("Ignoring unsupported Lyria config fields: %s", fresh)
          note = protocol.warning(
              "Magenta RealTime 2 has no equivalent for "
              f"{', '.join(fresh)}; ignoring."
          )
          if note:
            await websocket.send_json(note)
      elif cmd == "play":
        if slots.acquire(holder):
          ctl.set_playing(True)
        else:
          await fail(websocket, protocol, CLOSE_TRY_AGAIN_LATER, BUSY_MESSAGE, fatal=False)
      elif cmd in ("pause", "stop"):
        ctl.set_playing(False)
        slots.release(holder)
        if cmd == "stop":
          ctl.reset_requested = True  # Lyria's stop = pause + reset context.
      elif cmd == "resetContext":
        ctl.reset_requested = True
      elif cmd == "close":
        break
  except WebSocketDisconnect:
    pass
  except Exception as exc:  # pylint: disable=broad-exception-caught
    if _is_disconnect(exc):
      logger.debug("Lyria WebSocket closed", exc_info=True)
    else:
      logger.exception("Lyria-compatible session failed")
  finally:
    ctl.closed = True
    stop_event.set()
    gen_task.cancel()
    try:
      await gen_task
    except asyncio.CancelledError:
      pass
    slots.unregister(holder)
    try:
      await websocket.close()
    except Exception:  # pylint: disable=broad-exception-caught
      pass
