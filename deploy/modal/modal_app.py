"""One-click Modal deployment for Magenta RealTime 2 (MRT2) Prompt DJ.

Deploy (uses Modal's $30/month free Starter tier, scales to zero when idle):
  MRT_MODEL_SIZE=mrt2_small MRT_GPU=L4 modal deploy deploy/modal/modal_app.py
  MRT_MODEL_SIZE=mrt2_base  MRT_GPU=L4 modal deploy deploy/modal/modal_app.py

Run a headless real-time streaming RTF benchmark on Modal GPU:
  MRT_MODEL_SIZE=mrt2_small MRT_GPU=L4 modal run deploy/modal/modal_app.py
"""

from __future__ import annotations

import os
from pathlib import Path
import time

import modal

REPO_ROOT = Path(__file__).resolve().parents[2]
APP_DIR = REPO_ROOT / "app"

MODEL_SIZE = os.environ.get("MRT_MODEL_SIZE", "mrt2_small").strip()
if MODEL_SIZE not in {"mrt2_small", "mrt2_base"}:
  raise ValueError(f"Unsupported MRT_MODEL_SIZE={MODEL_SIZE!r}")

# Default to NVIDIA L4 (24 GB VRAM, native BF16). Set MRT_GPU=T4 for cheaper
# mrt2_small runs (auto-switches to FP16 on Turing).
GPU_TYPE = os.environ.get("MRT_GPU", "L4").strip()
APP_NAME = os.environ.get("MODAL_APP_NAME", f"mrt2-prompt-dj-{MODEL_SIZE.replace('_', '-')}")
ACCESS_TOKEN = os.environ.get("APP_ACCESS_TOKEN", "").strip()

cache_volume = modal.Volume.from_name(
    "mrt2-prompt-dj-cache", create_if_missing=True
)

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("libsndfile1", "ca-certificates")
    .uv_pip_install(
        "fastapi>=0.115.0",
        "uvicorn[standard]>=0.32.0",
        "websockets>=14.0",
        "numpy>=1.26.0",
        "magenta-rt[jax]>=3.0.0",
        "jax[cuda12]>=0.5.0",
        "huggingface_hub>=0.27.0",
    )
    .env({
        "MAGENTA_HOME": "/cache",
        "JAX_COMPILATION_CACHE_DIR": "/cache/jax_cache",
        "MRT_MODEL_SIZE": MODEL_SIZE,
        "MRT_CHUNK_FRAMES": os.environ.get("MRT_CHUNK_FRAMES", "5"),
        "MRT_DTYPE": os.environ.get("MRT_DTYPE", "auto"),
        "MRT_CAST_PARAMS": os.environ.get("MRT_CAST_PARAMS", "1"),
        "MRT_DOWNLOAD_SOURCE": "gcs",
        "MAX_CONCURRENT_STREAMS": "1",
        "APP_ACCESS_TOKEN": ACCESS_TOKEN,
    })
    .add_local_dir(APP_DIR, remote_path="/root/app")
)

app = modal.App(APP_NAME, image=image)


@app.cls(
    gpu=GPU_TYPE,
    volumes={"/cache": cache_volume},
    scaledown_window=180,
    min_containers=0,
    max_containers=3,
    timeout=3600,
)
@modal.concurrent(max_inputs=16)
class PromptDJServer:
  """Scale-to-zero GPU container serving the Prompt DJ web app & WebSocket."""

  @modal.enter()
  def load_engine(self):
    from app.config import ServerConfig
    from app.engine import create_engine

    cfg = ServerConfig.from_env()
    self.config = cfg
    self.engine = create_engine(cfg)
    # Persist downloaded checkpoints + XLA compilation cache across cold boots.
    cache_volume.commit()

  @modal.asgi_app()
  def web_app(self):
    from app.server import create_app

    return create_app(config=self.config, engine=self.engine)


@app.function(
    gpu=GPU_TYPE,
    volumes={"/cache": cache_volume},
    timeout=900,
)
def benchmark_realtime(model_size: str = MODEL_SIZE, seconds: float = 8.0) -> dict:
  """Headless real-time streaming benchmark on Modal GPU."""
  from app.config import ServerConfig
  from app.engine import WeightedPrompt, create_engine

  os.environ["MRT_MODEL_SIZE"] = model_size
  cfg = ServerConfig.from_env()
  engine = create_engine(cfg)
  cache_volume.commit()

  state = engine.init_state()
  cond_a = engine.encode_prompts([
      WeightedPrompt("Bossa Nova acoustic guitar", 1.0),
      WeightedPrompt("Warm analog synth pads", 0.6),
  ])
  cond_b = engine.encode_prompts([
      WeightedPrompt("Minimal techno deep bass", 1.2),
      WeightedPrompt("Crisp jazz drums", 0.5),
  ])

  chunk_frames = cfg.chunk_frames
  num_chunks = max(2, int((seconds * 25) // chunk_frames))
  rtfs = []
  ms_per_frame = []
  total_bytes = 0
  t_wall0 = time.perf_counter()

  for i in range(num_chunks):
    cond = cond_a if i < num_chunks // 2 else cond_b
    pcm_bytes, state, metrics = engine.generate_chunk_pcm16(
        state, cond, frames=chunk_frames
    )
    total_bytes += len(pcm_bytes)
    rtfs.append(metrics.rtf)
    ms_per_frame.append(metrics.ms_per_frame)

  wall_s = time.perf_counter() - t_wall0
  audio_s = (num_chunks * chunk_frames) / 25.0
  result = {
      "model_size": model_size,
      "device": engine.device_name,
      "compute_dtype": engine.compute_dtype_name,
      "audio_seconds": round(audio_s, 2),
      "wall_seconds": round(wall_s, 2),
      "mean_rtf": round(sum(rtfs) / len(rtfs), 3),
      "max_rtf": round(max(rtfs), 3),
      "mean_ms_per_frame": round(sum(ms_per_frame) / len(ms_per_frame), 2),
      "total_pcm_bytes": total_bytes,
      "realtime_ok": (sum(rtfs) / len(rtfs)) < 1.0,
  }
  print("Modal Benchmark Result:", result)
  return result


@app.local_entrypoint()
def main(model_size: str = MODEL_SIZE, seconds: float = 8.0):
  res = benchmark_realtime.remote(model_size=model_size, seconds=seconds)
  if not res["realtime_ok"]:
    raise RuntimeError(f"Model did not achieve real-time streaming: {res}")
