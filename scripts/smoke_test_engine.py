#!/usr/bin/env python3
"""Headless smoke test for the MRT2 streaming engine (GPU, CPU, or mock).

Loads the configured model exactly like the server does, streams a few chunks
while switching prompt mixes, and verifies correctly-shaped, non-silent 48 kHz
stereo PCM16 output. Cloud Build runs this inside the freshly built image (on
CPU) before the image is deployed to Cloud Run.

Usage:
  python3 scripts/smoke_test_engine.py                 # uses MRT_* env vars
  MRT_MOCK=1 python3 scripts/smoke_test_engine.py      # no weights needed
  python3 scripts/smoke_test_engine.py --require-realtime --save-wav out.wav
"""

from __future__ import annotations

import argparse
import logging
import math
from pathlib import Path
import sys
import time
import wave

import numpy as np

# Allow running as `python3 scripts/smoke_test_engine.py` from the repo root.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import ServerConfig  # noqa: E402
from app.engine import (  # noqa: E402
    CHANNELS,
    SAMPLE_RATE,
    SAMPLES_PER_FRAME,
    WeightedPrompt,
    create_engine,
)


def main() -> int:
  parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
  parser.add_argument("--chunks", type=int, default=4, help="Chunks to generate")
  parser.add_argument(
      "--require-realtime",
      action="store_true",
      help="Fail unless mean RTF < 1.0 (only meaningful on a GPU)",
  )
  parser.add_argument("--save-wav", default=None, help="Optional output WAV path")
  args = parser.parse_args()

  logging.basicConfig(
      level=logging.INFO,
      format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
  )

  cfg = ServerConfig.from_env()
  t0 = time.perf_counter()
  engine = create_engine(cfg)
  print(f"Engine ready in {time.perf_counter() - t0:.1f}s")
  print("Engine status:", engine.status_dict())

  cond_a = engine.encode_prompts([
      WeightedPrompt("Bossa Nova", 1.0),
      WeightedPrompt("Chillwave", 0.5),
  ])
  cond_b = engine.encode_prompts([WeightedPrompt("Drum and Bass", 1.0)])
  for cond in (cond_a, cond_b):
    assert cond.get("active"), f"Prompt conditioning inactive: {cond}"
    tokens = cond.get("tokens")
    if tokens is not None:
      assert len(tokens) == 12, f"Expected 12 MusicCoCa tokens, got {tokens}"
      assert all(0 <= int(t) < 1024 for t in tokens), tokens
  print("MusicCoCa tokens A:", cond_a.get("tokens"))
  print("MusicCoCa tokens B:", cond_b.get("tokens"))

  state = engine.init_state()
  pcm_chunks: list[bytes] = []
  rtfs: list[float] = []
  for i in range(max(1, args.chunks)):
    cond = cond_a if i < args.chunks // 2 else cond_b
    pcm, state, metrics = engine.generate_chunk_pcm16(state, cond)
    expected = metrics.frames * SAMPLES_PER_FRAME * CHANNELS * 2
    assert len(pcm) == expected, f"chunk {i}: {len(pcm)} bytes != {expected}"
    pcm_chunks.append(pcm)
    rtfs.append(metrics.rtf)
    print(
        f"chunk {i}: {metrics.frames} frames, gen {metrics.gen_ms:.1f} ms, "
        f"{metrics.ms_per_frame:.1f} ms/frame, RTF {metrics.rtf:.3f}"
    )

  raw = b"".join(pcm_chunks)
  audio = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
  rms = float(np.sqrt(np.mean(audio**2))) if audio.size else 0.0
  peak = float(np.max(np.abs(audio))) if audio.size else 0.0
  mean_rtf = float(np.mean(rtfs))
  print(f"Audio: {audio.size // CHANNELS / SAMPLE_RATE:.2f}s, RMS {rms:.4f}, peak {peak:.4f}")
  print(f"Mean RTF {mean_rtf:.3f} on {engine.device_name} ({engine.compute_dtype_name})")

  if args.save_wav:
    with wave.open(args.save_wav, "wb") as wf:
      wf.setnchannels(CHANNELS)
      wf.setsampwidth(2)
      wf.setframerate(SAMPLE_RATE)
      wf.writeframes(raw)
    print(f"Saved {args.save_wav}")

  if not math.isfinite(rms) or rms < 1e-3:
    print(f"FAIL: generated audio is silent (RMS={rms:.5f})", file=sys.stderr)
    return 1
  if args.require_realtime and mean_rtf >= 1.0:
    print(f"FAIL: mean RTF {mean_rtf:.3f} >= 1.0 (slower than real time)", file=sys.stderr)
    return 1
  print("PASS: MRT2 engine smoke test")
  return 0


if __name__ == "__main__":
  sys.exit(main())
