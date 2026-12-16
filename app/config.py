"""Validated runtime configuration for the MRT2 Prompt DJ server."""

from __future__ import annotations

import dataclasses
import os
from pathlib import Path
import re

VALID_MODEL_SIZES = frozenset({"mrt2_small", "mrt2_base"})
VALID_DTYPE_MODES = frozenset({"auto", "bfloat16", "float16", "float32"})
VALID_DOWNLOAD_SOURCES = frozenset({"gcs", "hf"})
_MAGENTA_DIR = Path.home() / "Documents" / "Magenta"
# Weights cache when MAGENTA_HOME is unset. Installs from before the repo was
# renamed keep using their old folder instead of downloading everything again.
DEFAULT_MAGENTA_HOME = (
    _MAGENTA_DIR / "lyria_rt_migration"
    if (_MAGENTA_DIR / "lyria_rt_migration").is_dir()
    and not (_MAGENTA_DIR / "self_hosted_lyria_rt").exists()
    else _MAGENTA_DIR / "self_hosted_lyria_rt"
)


def _parse_bool(raw: str | None, default: bool) -> bool:
  if raw is None:
    return default
  return raw.strip().lower() in {"1", "true", "yes", "on"}


def _parse_int(raw: str | None, default: int, lo: int, hi: int) -> int:
  if raw is None:
    return default
  try:
    val = int(raw.strip())
  except ValueError:
    return default
  return max(lo, min(hi, val))


def _parse_float(raw: str | None, default: float, lo: float, hi: float) -> float:
  if raw is None:
    return default
  try:
    val = float(raw.strip())
  except ValueError:
    return default
  return max(lo, min(hi, val))


@dataclasses.dataclass(frozen=True)
class ServerConfig:
  """Immutable server and model settings loaded from environment variables."""

  model_size: str = "mrt2_small"
  # Models the UI may switch between (the default `model_size` loads at startup,
  # others load on first use and stay resident on the same GPU).
  models: tuple[str, ...] = ()
  chunk_frames: int = 5  # 5 frames * 40ms = 200ms audio chunks
  dtype_mode: str = "auto"  # auto -> float16 on T4, bfloat16 on L4/A100/H100
  cast_params: bool = True  # Cast large depthformer weights to compute_dtype
  use_mapper: bool = True  # Use MusicCoCa pMF text->audio mapper
  # Sampling / guidance defaults match magenta_rt.jax.system.MagentaRTSystem.
  temperature: float = 1.3
  top_k: int = 40
  cfg_musiccoca: float = 3.0
  cfg_notes: float = 1.0
  cfg_drums: float = 1.0
  # Max audio the server generates ahead of real time (= client jitter buffer).
  # Larger is more robust to network jitter; smaller reacts faster to knobs.
  stream_lead_ms: int = 1000
  download_source: str = "gcs"
  # Weights cache. Our own folder, so other Magenta RT tools' files in
  # ~/Documents/Magenta/magenta-rt-v3 are never touched.
  magenta_home: Path = dataclasses.field(
      default_factory=lambda: DEFAULT_MAGENTA_HOME
  )
  jax_cache_dir: Path | None = None
  mock_mode: bool = False
  host: str = "127.0.0.1"
  port: int = 8000
  max_concurrent_streams: int = 1
  access_token: str | None = None
  allowed_origins: tuple[str, ...] = ()
  # Cost control. GPU instances on Cloud Run are billed for their whole lifetime
  # (including idle) and an open connection keeps an instance alive, so paused
  # or forgotten tabs are disconnected to let the service scale to zero.
  idle_disconnect_s: float = 300.0  # Close streams paused this long (0 = never)

  @classmethod
  def from_env(cls) -> ServerConfig:
    model_size = os.environ.get("MRT_MODEL_SIZE", "mrt2_small").strip()
    if model_size not in VALID_MODEL_SIZES:
      raise ValueError(
          f"Invalid MRT_MODEL_SIZE={model_size!r}. "
          f"Expected one of {sorted(VALID_MODEL_SIZES)}."
      )

    models = [m for m in re.split(r"[,;+\s]+", os.environ.get("MRT_MODELS", "")) if m]
    for name in models:
      if name not in VALID_MODEL_SIZES:
        raise ValueError(
            f"Invalid model {name!r} in MRT_MODELS. "
            f"Expected any of {sorted(VALID_MODEL_SIZES)}."
        )

    dtype_mode = os.environ.get("MRT_DTYPE", "auto").strip().lower()
    if dtype_mode not in VALID_DTYPE_MODES:
      raise ValueError(
          f"Invalid MRT_DTYPE={dtype_mode!r}. "
          f"Expected one of {sorted(VALID_DTYPE_MODES)}."
      )

    download_source = os.environ.get("MRT_DOWNLOAD_SOURCE", "gcs").strip().lower()
    if download_source not in VALID_DOWNLOAD_SOURCES:
      raise ValueError(
          f"Invalid MRT_DOWNLOAD_SOURCE={download_source!r}. "
          f"Expected one of {sorted(VALID_DOWNLOAD_SOURCES)}."
      )

    magenta_home = Path(
        os.environ.get(
            "MAGENTA_HOME", str(DEFAULT_MAGENTA_HOME)
        )
    ).expanduser()

    raw_cache = os.environ.get("JAX_COMPILATION_CACHE_DIR", "").strip()
    jax_cache_dir = Path(raw_cache).expanduser() if raw_cache else None

    raw_origins = os.environ.get("ALLOWED_ORIGINS", "").strip()
    allowed_origins = tuple(
        o.strip() for o in raw_origins.split(",") if o.strip()
    )

    raw_token = os.environ.get("APP_ACCESS_TOKEN", "").strip()
    access_token = raw_token if raw_token else None

    return cls(
        model_size=model_size,
        models=tuple(dict.fromkeys(models)),
        chunk_frames=_parse_int(os.environ.get("MRT_CHUNK_FRAMES"), 5, 1, 25),
        dtype_mode=dtype_mode,
        cast_params=_parse_bool(os.environ.get("MRT_CAST_PARAMS"), True),
        use_mapper=_parse_bool(os.environ.get("MRT_USE_MAPPER"), True),
        temperature=_parse_float(os.environ.get("MRT_TEMPERATURE"), 1.3, 0.1, 2.5),
        top_k=_parse_int(os.environ.get("MRT_TOP_K"), 40, 1, 1024),
        cfg_musiccoca=_parse_float(os.environ.get("MRT_CFG_STYLE"), 3.0, -1.0, 7.0),
        cfg_notes=_parse_float(os.environ.get("MRT_CFG_NOTES"), 1.0, -1.0, 7.0),
        cfg_drums=_parse_float(os.environ.get("MRT_CFG_DRUMS"), 1.0, -1.0, 7.0),
        stream_lead_ms=_parse_int(os.environ.get("MRT_STREAM_LEAD_MS"), 1000, 200, 4000),
        download_source=download_source,
        magenta_home=magenta_home,
        jax_cache_dir=jax_cache_dir,
        mock_mode=_parse_bool(os.environ.get("MRT_MOCK"), False),
        host=os.environ.get("HOST", "127.0.0.1").strip() or "127.0.0.1",
        port=_parse_int(os.environ.get("PORT"), 8000, 1, 65535),
        max_concurrent_streams=_parse_int(
            os.environ.get("MAX_CONCURRENT_STREAMS"), 1, 1, 8
        ),
        access_token=access_token,
        allowed_origins=allowed_origins,
        idle_disconnect_s=_parse_float(
            os.environ.get("MRT_IDLE_DISCONNECT_MIN"), 5.0, 0.0, 1440.0
        ) * 60.0,
    )

  @property
  def assets_root(self) -> Path:
    return self.magenta_home / "magenta-rt-v3"

  @property
  def selectable_models(self) -> tuple[str, ...]:
    """Default model first, then any other models enabled via MRT_MODELS."""
    return tuple(dict.fromkeys((self.model_size, *self.models)))
