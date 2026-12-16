"""Lyria RealTime API compatibility: run apps built for Lyria RealTime on MRT2.

Two WebSocket protocols are served. Both carry the Lyria RealTime `live.music`
session API (setWeightedPrompts, setMusicGenerationConfig, play, pause, stop,
resetContext) and stream 48 kHz stereo 16-bit PCM, base64-encoded, like Lyria:

* `/api/live-ws`: the protocol of AI Studio's `genaiProxy.ts`, the drop-in
  `@google/genai` shim used by apps exported from AI Studio Build (PromptDJ,
  Prompt DJ Kaoss, ...). Those apps run against this server unchanged.
* `/ws/music`: the simpler protocol of the Lyria Snake demo's own server.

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
    "This Magenta RealTime server is already streaming to another listener "
    "(MAX_CONCURRENT_STREAMS reached). Try again when they stop."
)


def _number(value: Any) -> float | None:
  if isinstance(value, bool) or not isinstance(value, (int, float)):
    return None
  return float(value) if math.isfinite(value) else None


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


class GenaiProxyProtocol:
  """AI Studio `genaiProxy.ts` protocol (`/api/live-ws`)."""

  needs_connect = True

  def parse(self, msg: dict[str, Any]) -> tuple[str, Any]:
    kind = msg.get("type")
    params = msg.get("params") if isinstance(msg.get("params"), dict) else {}
    if kind == "connect_music":
      return "connect", None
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


async def serve_lyria_session(
    websocket: WebSocket, protocol: GenaiProxyProtocol | MusicWsProtocol, ctx: LyriaContext
) -> None:
  """Run one Lyria RealTime-style music session over `websocket`."""
  if not await ctx.admit(websocket):
    return
  await websocket.accept()
  cfg, registry, slots = ctx.cfg, ctx.registry, ctx.slots
  client = ctx.client_of(websocket)

  if not ctx.authorized(websocket):
    await websocket.send_json(protocol.error("Unauthorized"))
    await websocket.close(code=1008, reason="Unauthorized")
    return

  try:
    if protocol.needs_connect:
      raw = await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
      msg = json.loads(raw)
      cmd, arg = protocol.parse(msg if isinstance(msg, dict) else {})
      if cmd != "connect":
        reason = arg if cmd == "unsupported" else "Expected connect_music first."
        await websocket.send_json(protocol.error(reason))
        await websocket.close(code=1003, reason="Unsupported")
        return

    # Cold start: hold the session open until the default model is ready (the
    # apps show their own loading state meanwhile).
    while registry.default_engine is None:
      info = registry.info(registry.default_model)
      if info["error"]:
        await websocket.send_json(protocol.error(f"Model failed to load: {info['error']}"))
        await websocket.close(code=1011, reason="Model failed to load")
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
  wanted = ctx.model_for(client) or ""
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
        for msg in protocol.idle(
            f"Paused for {minutes} min, so the server released the GPU to save "
            "money. Reload the page to play again."
        ):
          await websocket.send_json(msg)
        await websocket.close(code=IDLE_CLOSE_CODE, reason="Idle")
    except (asyncio.CancelledError, WebSocketDisconnect):
      return
    except Exception as exc:  # pylint: disable=broad-exception-caught
      if stop_event.is_set() or _is_disconnect(exc):
        return
      logger.exception("Error inside Lyria-compatible generation loop")
      try:
        await websocket.send_json(protocol.error("Streaming generation error"))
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
          await websocket.send_json(protocol.error(BUSY_MESSAGE))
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
