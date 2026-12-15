"""Streaming primitives shared by every client protocol the server speaks.

* `StreamControl`: playback controls shared by a connection and its generator.
* `ModelRegistry`: the MRT2 models this server can stream, loaded on demand.
* `paced_audio_stream`: real-time paced PCM generation for one listener.
* `StreamSlots`: caps how many listeners generate at once (one GPU).
"""

from __future__ import annotations

import asyncio
import dataclasses
import logging
import math
import threading
import time
from typing import Any, AsyncIterator, Callable

from app.config import ServerConfig
from app.engine import FRAME_MS, BaseStreamingEngine, ChunkMetrics, create_engine

logger = logging.getLogger(__name__)


@dataclasses.dataclass
class StreamControl:
  """Mutable playback controls shared by a client connection and its generator."""

  playing: bool = False
  reset_requested: bool = False
  conditioning: Any = None
  closed: bool = False
  # Model the listener asked for, and the one currently generating (they differ
  # while a newly requested model is still loading).
  model: str = ""
  active_model: str = ""
  # Per-stream sampling overrides (temperature, top_k, cfg_musiccoca, drums);
  # None uses the server defaults.
  sampling: dict[str, Any] | None = None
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


def apply_prompt_update(ctl: StreamControl, encoded: Any) -> None:
  """Apply newly encoded prompts to a stream.

  An empty prompt mix keeps the previous (active) style so playback never
  stalls mid-stream; the UI pauses explicitly when every knob is at zero.
  """
  if encoded and encoded.get("active"):
    ctl.conditioning = encoded
  elif not (ctl.conditioning and ctl.conditioning.get("active")):
    ctl.conditioning = encoded


class ModelRegistry:
  """The MRT2 models this server can stream, loaded on demand onto one GPU.

  The default model loads at startup. Other models enabled with MRT_MODELS load
  in the background the first time a listener picks them, then stay resident
  (both MRT2 models fit in an L4's 24 GB together) and share one MusicCoCa.
  """

  def __init__(
      self, cfg: ServerConfig, preloaded: BaseStreamingEngine | None = None
  ):
    self.cfg = cfg
    self.default_model = cfg.model_size
    self.models = cfg.selectable_models
    self._engines: dict[str, BaseStreamingEngine] = {}
    self._status: dict[str, dict[str, Any]] = {
        m: {"stage": "not loaded", "error": None, "started_at": None, "ready_at": None}
        for m in self.models
    }
    self._lock = threading.Lock()  # Guards _engines / _status.
    self._load_lock = threading.Lock()  # One model load (GPU upload + compile) at a time.
    if preloaded is not None:
      now = time.monotonic()
      self._engines[preloaded.model_size] = preloaded
      self._status.setdefault(preloaded.model_size, {}).update(
          stage="ready", error=None, started_at=now, ready_at=now
      )

  def get(self, model: str) -> BaseStreamingEngine | None:
    return self._engines.get(model)

  @property
  def default_engine(self) -> BaseStreamingEngine | None:
    return self._engines.get(self.default_model)

  def ensure_loading(self, model: str) -> bool:
    """Start loading `model` in the background if needed (False if unavailable)."""
    if model not in self.models:
      return False
    with self._lock:
      status = self._status[model]
      loading = status["started_at"] is not None and status["error"] is None
      if model in self._engines or loading:
        return True
      status.update(stage="queued", error=None, started_at=time.monotonic(), ready_at=None)
    threading.Thread(
        target=self._load, args=(model,), name=f"load-{model}", daemon=True
    ).start()
    return True

  def _load(self, model: str) -> None:
    with self._load_lock:
      try:
        shared_style = next(
            (getattr(e, "style_encoder") for e in list(self._engines.values())
             if getattr(e, "style_encoder", None) is not None),
            None,
        )
        eng = create_engine(
            self.cfg,
            status_callback=lambda stage: self._set_stage(model, stage),
            model_size=model,
            style_encoder=shared_style,
        )
        with self._lock:
          self._engines[model] = eng
          status = self._status[model]
          status.update(stage="ready", ready_at=time.monotonic())
        logger.info(
            "MRT2 engine %s ready after %.1fs",
            model,
            status["ready_at"] - status["started_at"],
        )
      except BaseException as exc:  # pylint: disable=broad-exception-caught
        logger.exception("Failed to load the MRT2 engine %s", model)
        with self._lock:
          self._status[model].update(stage="failed", error=f"{type(exc).__name__}: {exc}")

  def _set_stage(self, model: str, stage: str) -> None:
    with self._lock:
      self._status[model]["stage"] = stage

  def info(self, model: str) -> dict[str, Any]:
    status = self._status[model]
    started = status["started_at"]
    ready = model in self._engines
    elapsed = ((status["ready_at"] or time.monotonic()) - started) if started else 0.0
    return {
        "ready": ready,
        "loading": not ready and started is not None and status["error"] is None,
        "stage": status["stage"],
        "error": status["error"],
        "loading_seconds": round(elapsed, 1),
    }

  def all_info(self) -> dict[str, dict[str, Any]]:
    return {m: self.info(m) for m in self.models}


async def paced_audio_stream(
    registry: ModelRegistry,
    cfg: ServerConfig,
    ctl: StreamControl,
    should_stop: Callable[[], bool],
    lead_ms: int | None = None,
) -> AsyncIterator[tuple[bytes, ChunkMetrics, str]]:
  """Yield (PCM16 chunk, metrics, model) staying <= `lead_ms` ahead.

  Generating slightly ahead of playback builds a client-side jitter buffer
  (robust to network hiccups) while keeping prompt changes audible quickly.
  When the listener picks another model, playback continues on the current
  one until the new model is loaded, then switches at a chunk boundary.
  """
  loop = asyncio.get_running_loop()
  chunk_s = cfg.chunk_frames * FRAME_MS / 1000.0
  lead_s = (cfg.stream_lead_ms if lead_ms is None else lead_ms) / 1000.0
  eng: BaseStreamingEngine | None = None
  active = ""
  model_state = None
  clock_start: float | None = None
  sent_s = 0.0
  applied_report = 0

  while not should_stop() and not ctl.closed:
    wanted = ctl.model or registry.default_model
    if wanted != active:
      candidate = registry.get(wanted)
      if candidate is None and eng is None:
        wanted, candidate = registry.default_model, registry.default_engine
      if candidate is not None and wanted != active:
        eng, active = candidate, wanted
        ctl.active_model = active
        model_state = None  # Streaming state is model-specific: start fresh.
    if eng is None:
      await asyncio.sleep(0.05)
      continue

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

    sampling = ctl.sampling
    pcm_bytes, model_state, metrics = await loop.run_in_executor(
        None,
        lambda s=model_state, c=ctl.conditioning: eng.generate_chunk_pcm16(
            s, c, cfg.chunk_frames, sampling=sampling
        ),
    )
    if should_stop() or ctl.closed:
      break
    sent_s += chunk_s
    yield pcm_bytes, metrics, active


@dataclasses.dataclass(eq=False)
class StreamHolder:
  """A connected listener that may hold one of the server's stream slots."""

  client: str  # Browser identity (cookie), so one browser streams one session.
  kind: str  # "ui" (this server's own page) or "lyria" (Lyria-compatible apps).
  ctl: StreamControl
  # Called (on the event loop) when another session of the same browser takes
  # over the slot. The holder has already been paused and released.
  on_preempt: Callable[[], None] = lambda: None


class StreamSlots:
  """Caps how many listeners generate audio at once; a slot = actively playing.

  One browser streams one session at a time: when a listener presses play,
  other playing sessions from the same browser (another tab, or a session an
  app lost track of) hand their slot over instead of the request being refused.
  Paused or merely connected listeners hold no slot.
  """

  def __init__(self, limit: int):
    self.limit = max(1, limit)
    self._holders: list[StreamHolder] = []
    self._sessions: list[StreamHolder] = []
    self._client_released: dict[str, float] = {}

  @property
  def active(self) -> int:
    return len(self._holders)

  def register(self, holder: StreamHolder) -> None:
    self._sessions.append(holder)

  def unregister(self, holder: StreamHolder) -> None:
    self.release(holder)
    if holder in self._sessions:
      self._sessions.remove(holder)

  def sessions(self, client: str, kind: str | None = None) -> list[StreamHolder]:
    return [
        h for h in self._sessions
        if h.client == client and (kind is None or h.kind == kind)
    ]

  def acquire(self, holder: StreamHolder) -> bool:
    """Claim a slot for `holder` (True on success; idempotent)."""
    if holder in self._holders:
      return True
    for other in [h for h in self._holders if h.client == holder.client]:
      self.release(other)
      other.ctl.set_playing(False)
      try:
        other.on_preempt()
      except Exception:  # pylint: disable=broad-exception-caught
        logger.exception("Stream preemption callback failed")
    if len(self._holders) >= self.limit:
      return False
    self._holders.append(holder)
    return True

  def release(self, holder: StreamHolder) -> None:
    if holder in self._holders:
      self._holders.remove(holder)
      self._client_released[holder.client] = time.monotonic()

  def client_idle_for(self, client: str) -> float:
    """Seconds since any session of `client` last played (0 while playing)."""
    if any(h.client == client for h in self._holders):
      return 0.0
    released = self._client_released.get(client)
    return math.inf if released is None else time.monotonic() - released
