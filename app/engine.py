"""Real-time MRT2 streaming engine (JAX GPU + Mock CPU engine for tests).

Wraps Google's official `magenta-rt` JAX Depthformer + SpectroStream + MusicCoCa
stack with three latency optimizations critical for T4/L4 cloud GPUs:
  1. Auto-selects `float16` on Turing GPUs (NVIDIA T4 lacks native BF16 tensor
     cores) and `bfloat16` on Ada/Ampere/Hopper GPUs (L4, A10G, A100, H100).
  2. Stream-loads `.safetensors` directly onto the GPU while casting 2D+
     Depthformer matmul weights to `compute_dtype` (keeping SpectroStream and
     LayerNorm/bias parameters in float32). This halves memory bandwidth and
     VRAM (~5.5 GB for `mrt2_base` instead of ~16.5 GB) and keeps host RAM low.
  3. Caches MusicCoCa text embeddings per prompt string so dragging Prompt DJ
     sliders blends cached 768-dim vectors in <1 ms without re-running the text
     encoder.
"""

from __future__ import annotations

from collections import OrderedDict
import concurrent.futures
import dataclasses
import functools
import hashlib
import importlib.util
import logging
import math
import os
import platform
import sys
import threading
import time
from typing import Any, Callable

import numpy as np

from app.assets import ensure_mrt2_assets
from app.config import ServerConfig

logger = logging.getLogger(__name__)

# Optional hook used by the server to surface model-loading progress in the UI.
StatusCallback = Callable[[str], None]

SAMPLE_RATE = 48000
CHANNELS = 2
FRAME_HZ = 25
SAMPLES_PER_FRAME = SAMPLE_RATE // FRAME_HZ  # 1920 stereo frames = 40ms
FRAME_MS = 1000.0 / FRAME_HZ  # 40.0 ms

MAX_PROMPTS = 16
MAX_PROMPT_LEN = 200
MIN_WEIGHT = 0.0
MAX_WEIGHT = 2.0

# The PromptDJ UI's default knobs. Their MusicCoCa embeddings are computed during
# warm-up so the first press of play (and each knob's first use) is instant.
DEFAULT_UI_PROMPTS: tuple[str, ...] = (
    "Bossa Nova", "Chillwave", "Drum and Bass", "Post Punk", "Shoegaze", "Funk",
    "Chiptune", "Lush Strings", "Sparkling Arpeggios", "Staccato Rhythms",
    "Punchy Kick", "Dubstep", "K Pop", "Neo Soul", "Trip Hop", "Thrash",
)

# MRT2 input channel for per-frame drum conditioning (-1 masked, 0 none, 1 drums).
DRUM_TOKENS_KEY = "drum_pianoroll_tokens"


@dataclasses.dataclass(frozen=True)
class WeightedPrompt:
  """Single Prompt DJ text pad and its current slider/dial weight."""

  text: str
  weight: float


@dataclasses.dataclass(frozen=True)
class ChunkMetrics:
  """Real-time performance telemetry emitted after every generated audio chunk."""

  frames: int
  audio_ms: float
  gen_ms: float
  ms_per_frame: float
  rtf: float


def sanitize_prompts(raw_prompts: list[dict[str, Any]]) -> list[WeightedPrompt]:
  """Validate and clamp untrusted client prompt payloads."""
  if not isinstance(raw_prompts, list):
    raise ValueError("prompts must be a list")
  if len(raw_prompts) > MAX_PROMPTS:
    raise ValueError(f"At most {MAX_PROMPTS} prompts are allowed")

  cleaned: list[WeightedPrompt] = []
  for item in raw_prompts:
    if not isinstance(item, dict):
      raise ValueError("Each prompt must be an object")
    text = item.get("text", "")
    if not isinstance(text, str):
      raise ValueError("Prompt text must be a string")
    text = " ".join(text.strip().split())[:MAX_PROMPT_LEN]
    raw_weight = item.get("weight", 0.0)
    try:
      weight = float(raw_weight)
    except (TypeError, ValueError) as exc:
      raise ValueError("Prompt weight must be numeric") from exc
    if not math.isfinite(weight):
      raise ValueError("Prompt weight must be finite")
    weight = max(MIN_WEIGHT, min(MAX_WEIGHT, weight))
    if text and weight > 1e-4:
      cleaned.append(WeightedPrompt(text=text, weight=weight))
  return cleaned


def blend_style_embeddings(
    weighted_vectors: list[tuple[np.ndarray, float]],
) -> np.ndarray | None:
  """Compute L2-normalized weighted linear blend of style embeddings."""
  if not weighted_vectors:
    return None
  total_weight = sum(w for _, w in weighted_vectors)
  if total_weight <= 1e-6:
    return None
  acc = np.zeros_like(weighted_vectors[0][0], dtype=np.float32)
  for vec, weight in weighted_vectors:
    acc += vec.astype(np.float32) * (weight / total_weight)
  norm = float(np.linalg.norm(acc))
  if norm <= 1e-8:
    return None
  return acc / norm


class StyleCache:
  """Thread-safe bounded LRU cache for MusicCoCa text embeddings."""

  def __init__(self, embed_fn, max_entries: int = 256):
    self._embed_fn = embed_fn
    self._max_entries = max_entries
    self._cache: OrderedDict[str, np.ndarray] = OrderedDict()
    self._lock = threading.Lock()

  def get_embedding(self, text: str) -> np.ndarray:
    key = text.strip().lower()
    with self._lock:
      if key in self._cache:
        self._cache.move_to_end(key)
        return self._cache[key]

    emb = np.asarray(self._embed_fn(key), dtype=np.float32)

    with self._lock:
      self._cache[key] = emb
      self._cache.move_to_end(key)
      while len(self._cache) > self._max_entries:
        self._cache.popitem(last=False)
    return emb


class StyleEncoder:
  """MusicCoCa text -> MRT2 style tokens, shared by every loaded model.

  The TFLite interpreters are not thread-safe, so calls are serialized, and
  text embeddings are LRU-cached per prompt string so dragging a knob only
  re-blends cached vectors and re-runs the tiny RVQ quantizer.
  """

  def __init__(self, resource_dir: Any, use_mapper: bool = True):
    from magenta_rt import musiccoca  # pylint: disable=import-outside-toplevel

    self._lock = threading.Lock()
    self._use_mapper = use_mapper
    self._model = musiccoca.MusicCoCa(resource_dir=resource_dir, lazy=True)
    self._cache = StyleCache(self._embed_text)
    # Warm up the text encoder, mapper, and quantizer (skips audio models).
    self.tokenize(self.embedding("ambient synth"))

  @property
  def music_coca(self) -> Any:
    """The underlying `magenta_rt.musiccoca.MusicCoCa` (e.g. for MLX systems)."""
    return self._model

  def _embed_text(self, text: str) -> np.ndarray:
    with self._lock:
      return self._model.embed(text, use_mapper=self._use_mapper)

  def embedding(self, text: str) -> np.ndarray:
    return self._cache.get_embedding(text)

  def tokenize(self, embedding: np.ndarray) -> list[int]:
    with self._lock:
      return [int(t) for t in self._model.tokenize(embedding).tolist()]

  def encode(self, prompts: list[WeightedPrompt]) -> dict[str, Any]:
    if not prompts:
      return {"active": False, "tokens": None}
    blended = blend_style_embeddings(
        [(self.embedding(p.text), p.weight) for p in prompts]
    )
    if blended is None:
      return {"active": False, "tokens": None}
    return {"active": True, "tokens": self.tokenize(blended)}


class BaseStreamingEngine:
  """Common interface for real GPU MRT2 and local Mock streaming engines."""

  sample_rate: int = SAMPLE_RATE
  channels: int = CHANNELS

  def __init__(self, config: ServerConfig, model_size: str | None = None):
    self.config = config
    self.model_size = model_size or config.model_size
    self.device_name = "unknown"
    self.compute_dtype_name = "unknown"
    self.warmup_rtf: float | None = None
    self.warmup_ms_per_frame: float | None = None

  def init_state(self) -> Any:
    raise NotImplementedError

  def encode_prompts(self, prompts: list[WeightedPrompt]) -> Any:
    raise NotImplementedError

  def generate_chunk_pcm16(
      self,
      state: Any,
      conditioning: Any,
      frames: int | None = None,
      sampling: dict[str, Any] | None = None,
  ) -> tuple[bytes, Any, ChunkMetrics]:
    """Generate `frames` x 40 ms of int16 stereo audio.

    `sampling` holds optional per-stream overrides of the server defaults:
    `temperature`, `top_k`, `cfg_musiccoca` (style guidance) and the
    experimental `drums` (MRT2 drum conditioning: 0 = no drum onsets, 1 = drum
    onsets; with the default drum guidance it has little audible effect).
    """
    raise NotImplementedError

  def status_dict(self) -> dict[str, Any]:
    return {
        "model_size": self.model_size,
        "device": self.device_name,
        "compute_dtype": self.compute_dtype_name,
        "sample_rate": self.sample_rate,
        "channels": self.channels,
        "frame_ms": FRAME_MS,
        "chunk_frames": self.config.chunk_frames,
        "chunk_ms": self.config.chunk_frames * FRAME_MS,
        "mock_mode": self.config.mock_mode,
        "warmup_rtf": self.warmup_rtf,
        "warmup_ms_per_frame": self.warmup_ms_per_frame,
    }


class MockMRT2Engine(BaseStreamingEngine):
  """Deterministic polyphonic synth engine for CPU tests without GPU weights."""

  def __init__(self, config: ServerConfig, model_size: str | None = None):
    super().__init__(config, model_size)
    self.device_name = "CPU (Mock Synth)"
    self.compute_dtype_name = "float32"
    self._cache = StyleCache(self._mock_embed)
    self.warmup_rtf = 0.05
    self.warmup_ms_per_frame = 2.0
    self.last_sampling: dict[str, Any] = {}
    # Test hook: simulate slow model loading (e.g. MRT_MOCK_LOAD_SECONDS=5).
    delay_s = float(os.environ.get("MRT_MOCK_LOAD_SECONDS", "0") or 0)
    if delay_s > 0 and self.model_size != config.model_size:
      time.sleep(min(delay_s, 60.0))

  @staticmethod
  def _mock_embed(text: str) -> np.ndarray:
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    seed = int.from_bytes(digest[:4], "little")
    rng = np.random.default_rng(seed)
    vec = rng.standard_normal(16).astype(np.float32)
    return vec / (np.linalg.norm(vec) + 1e-8)

  def init_state(self) -> dict[str, Any]:
    return {"sample_index": 0}

  def encode_prompts(self, prompts: list[WeightedPrompt]) -> dict[str, Any]:
    if not prompts:
      return {"active": False, "freqs": (220.0, 277.18, 329.63), "brightness": 0.3}
    weighted = [(self._cache.get_embedding(p.text), p.weight) for p in prompts]
    blended = blend_style_embeddings(weighted)
    assert blended is not None
    # Map blended embedding smoothly onto a pleasant musical pentatonic triad.
    scale_hz = [130.81, 146.83, 164.81, 196.00, 220.00, 261.63, 293.66, 329.63, 392.00, 440.00, 523.25]
    root_idx = int((blended[0] + 1.0) * 3.0) % 5
    freqs = (
        scale_hz[root_idx],
        scale_hz[root_idx + 2],
        scale_hz[root_idx + 4],
        scale_hz[root_idx + 5],
    )
    brightness = float(np.clip((blended[1] + 1.0) * 0.5, 0.15, 0.9))
    pulse_hz = float(np.clip(2.0 + (blended[2] + 1.0) * 2.5, 1.5, 6.0))
    return {
        "active": True,
        "freqs": freqs,
        "brightness": brightness,
        "pulse_hz": pulse_hz,
    }

  def generate_chunk_pcm16(
      self,
      state: Any,
      conditioning: Any,
      frames: int | None = None,
      sampling: dict[str, Any] | None = None,
  ) -> tuple[bytes, Any, ChunkMetrics]:
    t0 = time.perf_counter()
    n_frames = frames or self.config.chunk_frames
    n_samples = n_frames * SAMPLES_PER_FRAME
    if state is None:
      state = self.init_state()
    self.last_sampling = dict(sampling or {})  # Inspected by tests.

    idx0 = state["sample_index"]
    t = (np.arange(n_samples, dtype=np.float32) + idx0) / SAMPLE_RATE
    state = {"sample_index": idx0 + n_samples}

    if not conditioning or not conditioning.get("active", False):
      pcm = np.zeros((n_samples, CHANNELS), dtype=np.int16)
    else:
      freqs = conditioning["freqs"]
      bright = conditioning["brightness"]
      pulse = 0.65 + 0.35 * np.sin(2.0 * np.pi * conditioning["pulse_hz"] * t)
      left = np.zeros(n_samples, dtype=np.float32)
      right = np.zeros(n_samples, dtype=np.float32)
      for i, f in enumerate(freqs):
        detune = 1.0 + (i - 1.5) * 0.0025
        tone = np.sin(2.0 * np.pi * f * t) + bright * 0.28 * np.sin(
            2.0 * np.pi * (2.0 * f) * t
        )
        pan_l = 0.5 + 0.25 * math.cos(i * 1.1)
        pan_r = 1.0 - pan_l
        left += tone * pan_l
        right += np.sin(2.0 * np.pi * f * detune * t) * pan_r
      stereo = np.stack([left, right], axis=-1) * (0.14 * pulse[:, None])
      stereo = np.clip(stereo, -0.95, 0.95)
      pcm = np.round(stereo * 32767.0).astype(np.int16)

    gen_ms = (time.perf_counter() - t0) * 1000.0
    audio_ms = n_frames * FRAME_MS
    metrics = ChunkMetrics(
        frames=n_frames,
        audio_ms=audio_ms,
        gen_ms=gen_ms,
        ms_per_frame=gen_ms / n_frames,
        rtf=gen_ms / audio_ms,
    )
    return pcm.tobytes(), state, metrics


class MRT2JaxEngine(BaseStreamingEngine):
  """Official Magenta RealTime 2 (JAX) low-latency streaming engine."""

  def __init__(
      self,
      config: ServerConfig,
      model_size: str | None = None,
      style_encoder: StyleEncoder | None = None,
      status_callback: StatusCallback | None = None,
  ):
    super().__init__(config, model_size)
    self._status_callback = status_callback

    # Set MAGENTA_HOME & JAX compilation cache before importing magenta_rt/jax.
    os.environ["MAGENTA_HOME"] = str(config.magenta_home)
    if config.jax_cache_dir is not None:
      config.jax_cache_dir.mkdir(parents=True, exist_ok=True)
      os.environ["JAX_COMPILATION_CACHE_DIR"] = str(config.jax_cache_dir)

    self._report(f"Fetching {self.model_size} + MusicCoCa weights")
    checkpoint_path = ensure_mrt2_assets(
        assets_root=config.assets_root,
        model_size=self.model_size,
        source=config.download_source,
    )

    self._report("Importing JAX / Magenta RT")
    import flax.traverse_util as flaxtu  # pylint: disable=import-outside-toplevel
    import jax  # pylint: disable=import-outside-toplevel
    import jax.numpy as jnp  # pylint: disable=import-outside-toplevel
    from magenta_rt import paths as mrt_paths  # pylint: disable=import-outside-toplevel
    from magenta_rt.config import MUSICCOCA  # pylint: disable=import-outside-toplevel
    from magenta_rt.jax import model as model_configs  # pylint: disable=import-outside-toplevel
    from magenta_rt.jax import spectrostream  # pylint: disable=import-outside-toplevel
    from magenta_rt.jax.system import MagentaRTSampler, discretize_cfg  # pylint: disable=import-outside-toplevel
    from safetensors import safe_open  # pylint: disable=import-outside-toplevel
    import sequence_layers.jax as sl  # pylint: disable=import-outside-toplevel

    self._jax = jax
    self._jnp = jnp
    self._sl = sl
    self._musiccoca_key = MUSICCOCA.key
    self._discretize_cfg = discretize_cfg

    if config.jax_cache_dir is not None:
      jax.config.update("jax_compilation_cache_dir", str(config.jax_cache_dir))

    # Keep paths synchronized even if magenta_rt was imported earlier.
    mrt_paths.set_magenta_home(config.assets_root)

    devices = jax.devices()
    self._device = devices[0]
    self.device_name = getattr(self._device, "device_kind", str(self._device))
    compute_dtype = self._resolve_compute_dtype(config.dtype_mode, self.device_name, jnp)
    self.compute_dtype_name = jnp.dtype(compute_dtype).name
    logger.info(
        "Initializing MRT2 (%s) on %s with compute_dtype=%s (cast_params=%s)",
        self.model_size,
        self.device_name,
        self.compute_dtype_name,
        config.cast_params,
    )

    # Instantiate model config with GPU-appropriate compute_dtype.
    model_cls = model_configs.get_model_class(self.model_size)
    self._model = model_cls()
    self._model.compute_dtype = compute_dtype

    depthformer_config = self._model.depthformer_config()
    rvq_truncation = self._model.spectrostream.rvq_truncation_level
    spectrostream_config = (
        spectrostream.stft_spectrostream_40ms_generic_48khz_stereo_config(
            rvq_truncation_level=rvq_truncation,
            use_unique_codes=False,
        )
    )
    self._sampler = MagentaRTSampler.Config(
        depthformer=depthformer_config,
        spectrostream=spectrostream_config,
    ).make()

    # MusicCoCa (text -> style tokens) is shared when several models are loaded.
    if style_encoder is None:
      self._report("Loading MusicCoCa text encoder")
      style_encoder = StyleEncoder(
          config.assets_root / "resources" / "musiccoca", config.use_mapper
      )
    self.style_encoder = style_encoder

    # Stream-load safetensors tensor-by-tensor onto GPU to minimize peak host RAM
    # and optionally downcast large Depthformer 2D+ kernels to compute_dtype.
    self._report(f"Loading {self.model_size} checkpoint onto {self.device_name}")
    logger.info("Loading checkpoint %s ...", checkpoint_path)
    t_load = time.perf_counter()
    flat_params: dict[tuple[str, ...], Any] = {}
    cast_count = 0
    with safe_open(str(checkpoint_path), framework="numpy") as handle:
      for key in handle.keys():
        arr = handle.get_tensor(key)
        parts = tuple(key.split("/"))
        should_cast = (
            config.cast_params
            and compute_dtype != jnp.float32
            and arr.dtype == np.float32
            and arr.ndim >= 2
            and "depthformer" in parts
            and "soundstream" not in parts
            and not any(tok in key.lower() for tok in ("norm", "bias", "scale"))
        )
        jax_arr = jax.device_put(
            jnp.asarray(arr, dtype=compute_dtype if should_cast else arr.dtype),
            self._device,
        )
        if should_cast:
          cast_count += 1
        flat_params[parts] = jax_arr

    self._params = flaxtu.unflatten_dict(flat_params)
    del flat_params
    logger.info(
        "Loaded checkpoint in %.1fs (downcast %d depthformer weight tensors to %s)",
        time.perf_counter() - t_load,
        cast_count,
        self.compute_dtype_name,
    )

    self._num_channels = sum(
        c.rvq_truncation_level for c in self._model.input_configs
    )
    self._cfg_scales = {
        "musiccoca": config.cfg_musiccoca,
        "notes": config.cfg_notes,
        "drums": config.cfg_drums,
    }
    self._gpu_lock = threading.Lock()
    self._compile_and_warmup()
    self._report("ready")

  def _report(self, stage: str) -> None:
    logger.info("[MRT2 load] %s", stage)
    if self._status_callback is not None:
      try:
        self._status_callback(stage)
      except Exception:  # pylint: disable=broad-exception-caught
        logger.debug("status_callback failed", exc_info=True)

  @staticmethod
  def _resolve_compute_dtype(dtype_mode: str, device_name: str, jnp: Any) -> Any:
    if dtype_mode == "float16":
      return jnp.float16
    if dtype_mode == "bfloat16":
      return jnp.bfloat16
    if dtype_mode == "float32":
      return jnp.float32
    # Auto mode: Turing (T4) has native FP16 tensor cores, no native BF16.
    upper = device_name.upper()
    if "T4" in upper or "V100" in upper or "P100" in upper:
      return jnp.float16
    if "CPU" in upper:
      return jnp.float32
    return jnp.bfloat16

  def _build_conditioning(
      self, style_tokens: list[int] | None, sampling: dict[str, Any] | None = None
  ):
    """Conditioning tokens + sampler constants for one chunk.

    `sampling` holds optional per-stream overrides (see `SAMPLING_KEYS`). They
    are runtime values of the compiled step, so changing them never recompiles.
    """
    sampling = sampling or {}
    scales = dict(self._cfg_scales)
    if sampling.get("cfg_musiccoca") is not None:
      scales["musiccoca"] = float(sampling["cfg_musiccoca"])
    drums = sampling.get("drums")
    cond_list: list[int] = []
    offsets: list[int] = []
    for cfg in self._model.input_configs:
      if cfg.key == self._musiccoca_key and style_tokens is not None:
        tokens = list(style_tokens)
        if len(tokens) < cfg.rvq_truncation_level:
          tokens = tokens + [-1] * (cfg.rvq_truncation_level - len(tokens))
        tokens = tokens[: cfg.rvq_truncation_level]
      elif cfg.cfg_scale_keys:
        tokens = [
            self._discretize_cfg(
                scales.get(scale_key, 3.0),
                cfg.step,
                cfg.codebook_size - 1,
                cfg.cfg_min,
            )
            for scale_key in cfg.cfg_scale_keys
        ][: cfg.rvq_truncation_level]
      elif cfg.key == DRUM_TOKENS_KEY and drums in (0, 1):
        tokens = [int(drums)] * cfg.rvq_truncation_level  # 0 = no drums, 1 = drums
      else:
        tokens = [-1] * cfg.rvq_truncation_level
      cond_list.extend(tokens)
      offsets.extend([cfg.token_offset] * len(tokens))

    cond = np.array(cond_list, dtype=np.int32) + np.array(offsets, dtype=np.int32)
    block = self._sl.Sequence.from_values(cond.reshape(1, 1, -1))
    temperature = sampling.get("temperature", self.config.temperature)
    top_k = sampling.get("top_k", self.config.top_k)
    constants = {
        "temperature": self._jnp.array([temperature], dtype=self._jnp.float32),
        "top_k": self._jnp.array([top_k], dtype=self._jnp.int32),
    }
    return block, constants

  def _compile_and_warmup(self) -> None:
    jax = self._jax
    jnp = self._jnp
    input_channel_spec = jax.ShapeDtypeStruct([self._num_channels], jnp.int32)
    rngs = {
        "params": jax.random.PRNGKey(42),
        "random": jax.random.PRNGKey(0),
    }

    @jax.jit
    def _init_state(params, constants):
      return self._sampler.apply(
          params,
          1,
          input_channel_spec,
          constants=constants,
          training=False,
          rngs=rngs,
          method=self._sampler.get_initial_state,
      )

    @functools.partial(jax.jit, donate_argnums=(3,))
    def _streaming_step(params, x, constants, state):
      return self._sampler.apply(
          params,
          x=x,
          state=state,
          constants=constants,
          training=False,
          rngs=rngs,
          method=self._sampler.step_with_emits,
      )

    logger.info("AOT-compiling MRT2 streaming step...")
    self._report(f"Compiling XLA streaming step on {self.device_name} (one-time, ~1 min)")
    t0 = time.perf_counter()
    block, constants = self._build_conditioning(None)
    self._jit_init_state = _init_state
    state = self._jit_init_state(self._params, {})
    self._jit_streaming_step = _streaming_step.lower(
        self._params, block, constants, state
    ).compile()
    logger.info("Compilation complete in %.1fs", time.perf_counter() - t0)

    # Warmup runs populate CUDA/cuBLAS caches and XLA command buffers (the first
    # executions are several times slower), then measure steady-state RTF.
    self._report("Warming up")
    warm_cond = self.encode_prompts([WeightedPrompt("ambient synth pads", 1.0)])
    state = self.init_state()
    _, state, _ = self.generate_chunk_pcm16(state, warm_cond, frames=2)
    timings = []
    for _ in range(4):
      _, state, metrics = self.generate_chunk_pcm16(
          state, warm_cond, frames=self.config.chunk_frames
      )
      timings.append(metrics)
    metrics = min(timings[1:], key=lambda m: m.rtf)
    self.warmup_rtf = round(metrics.rtf, 3)
    self.warmup_ms_per_frame = round(metrics.ms_per_frame, 2)
    logger.info(
        "Warmup benchmark (%s on %s): %.1f ms/frame (RTF=%.3f, target < 1.0); "
        "per-chunk RTFs: %s",
        self.model_size,
        self.device_name,
        metrics.ms_per_frame,
        metrics.rtf,
        [round(m.rtf, 3) for m in timings],
    )

    self._report("Caching prompt embeddings")
    t_emb = time.perf_counter()
    for text in DEFAULT_UI_PROMPTS:
      self.style_encoder.embedding(text)  # Instant if another model cached them.
    logger.info(
        "Cached %d default prompt embeddings in %.1fs",
        len(DEFAULT_UI_PROMPTS),
        time.perf_counter() - t_emb,
    )

  def init_state(self) -> Any:
    with self._gpu_lock:
      return self._jit_init_state(self._params, {})

  def encode_prompts(self, prompts: list[WeightedPrompt]) -> dict[str, Any]:
    return self.style_encoder.encode(prompts)

  def generate_chunk_pcm16(
      self,
      state: Any,
      conditioning: Any,
      frames: int | None = None,
      sampling: dict[str, Any] | None = None,
  ) -> tuple[bytes, Any, ChunkMetrics]:
    n_frames = frames or self.config.chunk_frames
    audio_ms = n_frames * FRAME_MS

    if not conditioning or not conditioning.get("active", False):
      silence = np.zeros((n_frames * SAMPLES_PER_FRAME, CHANNELS), dtype=np.int16)
      return (
          silence.tobytes(),
          state,
          ChunkMetrics(n_frames, audio_ms, 0.0, 0.0, 0.0),
      )

    block, constants = self._build_conditioning(conditioning.get("tokens"), sampling)
    with self._gpu_lock:
      if state is None:
        state = self._jit_init_state(self._params, {})
      t0 = time.perf_counter()
      results = []
      for _ in range(n_frames):
        step_output, state, _ = self._jit_streaming_step(
            self._params, block, constants, state
        )
        results.append(step_output)
      samples = self._sl.Sequence.concatenate_sequences(results).values[0]
      pcm = np.asarray(self._jax.device_get(samples), dtype=np.int16)
      gen_ms = (time.perf_counter() - t0) * 1000.0

    # Ensure exact [n_frames * 1920, 2] little-endian int16 bytes.
    pcm = np.ascontiguousarray(pcm, dtype="<i2")
    metrics = ChunkMetrics(
        frames=n_frames,
        audio_ms=audio_ms,
        gen_ms=gen_ms,
        ms_per_frame=gen_ms / n_frames,
        rtf=gen_ms / audio_ms,
    )
    return pcm.tobytes(), state, metrics


def _mlx_available() -> bool:
  """True on Apple Silicon Macs with MLX installed."""
  if sys.platform != "darwin" or platform.machine() != "arm64":
    return False
  return importlib.util.find_spec("mlx") is not None


MLX_MODES = ("auto", "mlxfn", "python")


def resolve_mlx_mode() -> str:
  """MRT_MLX_MODE: "mlxfn" (exported graph), "python" (MLX model), or "auto"."""
  mode = os.environ.get("MRT_MLX_MODE", "auto").strip().lower()
  if mode not in MLX_MODES:
    raise ValueError(f"Invalid MRT_MLX_MODE={mode!r}. Expected one of {MLX_MODES}.")
  return mode


def mlxfn_files(model_size: str) -> tuple[str, str]:
  """Published `.mlxfn` export of `model_size` (paths relative to assets_root)."""
  return (
      f"models/{model_size}/{model_size}.mlxfn",
      f"models/{model_size}/{model_size}_state.safetensors",
  )


def ensure_mlxfn_assets(assets_root: Any, model_size: str) -> None:
  """MusicCoCa text assets + the exported `.mlxfn` model (no JAX checkpoint).

  The exports are what the Magenta RT apps use on Apple Silicon: a compiled
  MLX graph with the weights baked in, smaller to download (~0.46 GB for
  mrt2_small, ~2.8 GB for mrt2_base) and faster to load and run.
  """
  from app import assets  # pylint: disable=import-outside-toplevel

  for rel_path in (*assets._MUSICCOCA_FILES, *mlxfn_files(model_size)):  # pylint: disable=protected-access
    dest = assets._safe_dest(assets_root, rel_path)  # pylint: disable=protected-access
    if dest.exists() and dest.stat().st_size > 0:
      continue
    assets._download_gcs_file(rel_path, dest)  # pylint: disable=protected-access


_MLX_WORKER: concurrent.futures.ThreadPoolExecutor | None = None
_MLX_WORKER_LOCK = threading.Lock()


def _mlx_worker() -> concurrent.futures.ThreadPoolExecutor:
  """The one thread that runs all MLX work in this process.

  MLX streams are thread-local and exported `.mlxfn` graphs reference the
  stream they were imported on, so every model must load and run on the
  thread that first initialized MLX.
  """
  global _MLX_WORKER
  with _MLX_WORKER_LOCK:
    if _MLX_WORKER is None:
      _MLX_WORKER = concurrent.futures.ThreadPoolExecutor(
          max_workers=1, thread_name_prefix="mlx"
      )
    return _MLX_WORKER


class MRT2MlxEngine(BaseStreamingEngine):
  """Magenta RealTime 2 on Apple Silicon (MLX on the Metal GPU).

  By default runs the published `.mlxfn` export (`MagentaRTSystemStdMlxfn`):
  on an M3 Max that is 11 ms/frame for mrt2_small and 25 ms/frame for
  mrt2_base, loads in about a second, and downloads far less than the JAX
  checkpoints. Falls back to building the model in Python from the JAX
  checkpoint (`MagentaRTSystem`, 8-bit) if the export is unavailable;
  MRT_MLX_MODE=python forces that path. MLX streams are bound to the thread
  that created them, so all MLX work runs on one shared worker thread.
  """

  def __init__(
      self,
      config: ServerConfig,
      model_size: str | None = None,
      style_encoder: StyleEncoder | None = None,
      status_callback: StatusCallback | None = None,
  ):
    super().__init__(config, model_size)
    self._status_callback = status_callback
    os.environ["MAGENTA_HOME"] = str(config.magenta_home)
    self._mode = resolve_mlx_mode()
    if self._mode != "python":
      try:
        self._report(f"Fetching {self.model_size} (.mlxfn) + MusicCoCa weights")
        ensure_mlxfn_assets(config.assets_root, self.model_size)
      except Exception:  # pylint: disable=broad-exception-caught
        if self._mode == "mlxfn":
          raise
        logger.warning("No .mlxfn export for %s; building the MLX model in Python",
                       self.model_size, exc_info=True)
        self._mode = "python"
    if self._mode == "python":
      self._fetch_checkpoint()
    if style_encoder is None:
      self._report("Loading MusicCoCa text encoder")
      style_encoder = StyleEncoder(
          config.assets_root / "resources" / "musiccoca", config.use_mapper
      )
    self.style_encoder = style_encoder
    self._worker = _mlx_worker()
    self._worker.submit(self._load).result()
    self._report("ready")

  def _report(self, stage: str) -> None:
    logger.info("[MRT2 load] %s", stage)
    if self._status_callback is not None:
      try:
        self._status_callback(stage)
      except Exception:  # pylint: disable=broad-exception-caught
        logger.debug("status_callback failed", exc_info=True)

  def _fetch_checkpoint(self) -> None:
    self._report(f"Fetching {self.model_size} + MusicCoCa weights")
    ensure_mrt2_assets(
        assets_root=self.config.assets_root,
        model_size=self.model_size,
        source=self.config.download_source,
    )

  def _load(self) -> None:
    self._report("Importing MLX / Magenta RT")
    import mlx.core as mx  # pylint: disable=import-outside-toplevel
    from magenta_rt import paths as mrt_paths  # pylint: disable=import-outside-toplevel
    from magenta_rt.config import MUSICCOCA  # pylint: disable=import-outside-toplevel
    from magenta_rt.mlx import system as mlx_system  # pylint: disable=import-outside-toplevel

    mrt_paths.set_magenta_home(self.config.assets_root)
    mlx_version = getattr(mx, "__version__", "")
    self._musiccoca_key = MUSICCOCA.key
    cfg_scales = {
        "musiccoca": self.config.cfg_musiccoca,
        "notes": self.config.cfg_notes,
        "drums": self.config.cfg_drums,
    }

    self._report(f"Loading {self.model_size} onto the Apple GPU")
    t0 = time.perf_counter()
    if self._mode != "python":
      try:
        self._system = mlx_system.MagentaRTSystemStdMlxfn(
            size=self.model_size,
            style_model=self.style_encoder.music_coca,
            temperature=self.config.temperature,
            top_k=self.config.top_k,
            cfg_scales=cfg_scales,
        )
        input_configs = self._system.input_configs
        self.device_name = f"Apple GPU (MLX {mlx_version}, .mlxfn)"
        self.compute_dtype_name = "exported"
      except Exception:  # pylint: disable=broad-exception-caught
        if self._mode == "mlxfn":
          raise
        logger.warning("Could not load the .mlxfn export; building the MLX model in Python",
                       exc_info=True)
        self._mode = "python"
        self._fetch_checkpoint()
    if self._mode == "python":
      bits = int(os.environ.get("MRT_MLX_BITS", "8") or 0)
      self._system = mlx_system.MagentaRTSystem(
          size=self.model_size,
          style_model=self.style_encoder.music_coca,
          temperature=self.config.temperature,
          top_k=self.config.top_k,
          cfg_scales=cfg_scales,
          bits=bits or None,
      )
      input_configs = self._system._model.input_configs  # pylint: disable=protected-access
      self.device_name = f"Apple GPU (MLX {mlx_version})"
      self.compute_dtype_name = f"int{bits}" if bits else "float"
    logger.info("Loaded %s (%s) in %.1fs", self.model_size, self.device_name,
                time.perf_counter() - t0)
    self._token_counts = {c.key: c.rvq_truncation_level for c in input_configs}

    self._report("Warming up")
    warm_cond = self.style_encoder.encode([WeightedPrompt("ambient synth pads", 1.0)])
    state = None
    timings = []
    for _ in range(4):
      _, state, metrics = self._generate(
          state, warm_cond["tokens"], self.config.chunk_frames, {}
      )
      timings.append(metrics)
    best = min(timings[1:], key=lambda m: m.rtf)
    self.warmup_rtf = round(best.rtf, 3)
    self.warmup_ms_per_frame = round(best.ms_per_frame, 2)
    logger.info(
        "Warmup benchmark (%s on %s): %.1f ms/frame (RTF=%.3f, target < 1.0)",
        self.model_size, self.device_name, best.ms_per_frame, best.rtf,
    )
    self._report("Caching prompt embeddings")
    for text in DEFAULT_UI_PROMPTS:
      self.style_encoder.embedding(text)

  def _generate(
      self,
      state: Any,
      style_tokens: list[int] | None,
      n_frames: int,
      sampling: dict[str, Any],
  ) -> tuple[bytes, Any, ChunkMetrics]:
    conditioning: dict[str, list[int]] = {}
    if style_tokens is not None:
      n = self._token_counts[self._musiccoca_key]
      tokens = list(style_tokens)[:n]
      conditioning[self._musiccoca_key] = tokens + [-1] * (n - len(tokens))
    drums = sampling.get("drums")
    if drums in (0, 1) and DRUM_TOKENS_KEY in self._token_counts:
      conditioning[DRUM_TOKENS_KEY] = [int(drums)] * self._token_counts[DRUM_TOKENS_KEY]
    cfg_scales = None
    if sampling.get("cfg_musiccoca") is not None:
      cfg_scales = {"musiccoca": float(sampling["cfg_musiccoca"])}

    t0 = time.perf_counter()
    waveform, state = self._system.generate(
        conditioning=conditioning,
        cfg_scales=cfg_scales,
        temperature=sampling.get("temperature"),
        top_k=sampling.get("top_k"),
        frames=n_frames,
        state=state,
    )
    gen_ms = (time.perf_counter() - t0) * 1000.0
    # The sampler emits int16 values; generate() scaled them by 1/32768.
    samples = np.asarray(waveform.samples, dtype=np.float32)
    pcm = np.clip(np.round(samples * 32768.0), -32768, 32767).astype("<i2")
    audio_ms = n_frames * FRAME_MS
    metrics = ChunkMetrics(
        frames=n_frames,
        audio_ms=audio_ms,
        gen_ms=gen_ms,
        ms_per_frame=gen_ms / n_frames,
        rtf=gen_ms / audio_ms,
    )
    return np.ascontiguousarray(pcm).tobytes(), state, metrics

  def init_state(self) -> Any:
    return None  # generate() starts a fresh streaming state.

  def encode_prompts(self, prompts: list[WeightedPrompt]) -> dict[str, Any]:
    return self.style_encoder.encode(prompts)

  def generate_chunk_pcm16(
      self,
      state: Any,
      conditioning: Any,
      frames: int | None = None,
      sampling: dict[str, Any] | None = None,
  ) -> tuple[bytes, Any, ChunkMetrics]:
    n_frames = frames or self.config.chunk_frames
    if not conditioning or not conditioning.get("active", False):
      silence = np.zeros((n_frames * SAMPLES_PER_FRAME, CHANNELS), dtype=np.int16)
      return silence.tobytes(), state, ChunkMetrics(n_frames, n_frames * FRAME_MS, 0.0, 0.0, 0.0)
    return self._worker.submit(
        self._generate, state, conditioning.get("tokens"), n_frames, dict(sampling or {})
    ).result()


def resolve_backend() -> str:
  """MRT_BACKEND: "jax" (NVIDIA GPU / CPU), "mlx" (Apple Silicon), or "auto"."""
  backend = os.environ.get("MRT_BACKEND", "auto").strip().lower()
  if backend == "auto":
    return "mlx" if _mlx_available() else "jax"
  if backend not in ("jax", "mlx"):
    raise ValueError(f"Invalid MRT_BACKEND={backend!r}. Expected auto, jax or mlx.")
  return backend


def create_engine(
    config: ServerConfig,
    status_callback: StatusCallback | None = None,
    model_size: str | None = None,
    style_encoder: StyleEncoder | None = None,
) -> BaseStreamingEngine:
  """Factory selecting MockMRT2Engine, MRT2MlxEngine or MRT2JaxEngine.

  Args:
    config: Server configuration.
    status_callback: Receives human-readable loading stages.
    model_size: Model to load (defaults to `config.model_size`).
    style_encoder: Shared MusicCoCa encoder from an already-loaded model.
  """
  if config.mock_mode:
    logger.info("Starting %s in MRT_MOCK=1 mode (CPU synthetic audio)",
                model_size or config.model_size)
    return MockMRT2Engine(config, model_size)
  engine_cls = MRT2MlxEngine if resolve_backend() == "mlx" else MRT2JaxEngine
  return engine_cls(
      config,
      model_size=model_size,
      style_encoder=style_encoder,
      status_callback=status_callback,
  )
