#!/usr/bin/env python3
"""End-to-end real-time streaming verifier for any deployed MRT2 Prompt DJ URL.

Connects over WebSocket (or HTTP fallback with --http), sends Prompt DJ style
blends, dynamically shifts prompt weights mid-stream, verifies non-silent stereo
48 kHz PCM16 output, and asserts real-time performance (mean RTF < 1.0).

Usage:
  python3 scripts/test_realtime_stream.py --url http://127.0.0.1:8000
  python3 scripts/test_realtime_stream.py --url https://your-service.run.app --duration 12 --save-wav out.wav
  python3 scripts/test_realtime_stream.py --url https://your-service.run.app --token "$APP_ACCESS_TOKEN"
"""

from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import wave

import numpy as np
import websockets


def _auth_headers(token: str | None) -> dict[str, str]:
  headers = {}
  if token:
    headers["Authorization"] = f"Bearer {token}"
  # Private (IAM-protected) Cloud Run services: pass a Google ID token in
  # X-Serverless-Authorization so `Authorization` stays free for the app token.
  if _CLOUD_RUN_ID_TOKEN:
    headers["X-Serverless-Authorization"] = f"Bearer {_CLOUD_RUN_ID_TOKEN}"
  return headers


_CLOUD_RUN_ID_TOKEN: str | None = None


def _http_get_json(url: str, token: str | None) -> dict:
  req = urllib.request.Request(url, headers=_auth_headers(token))
  with urllib.request.urlopen(req, timeout=30) as resp:
    return json.loads(resp.read().decode("utf-8"))


def wait_until_ready(base_url: str, token: str | None, timeout_sec: float) -> dict:
  """Poll /api/status until the model is loaded (GPU cold starts take minutes)."""
  deadline = time.monotonic() + timeout_sec
  last_stage = None
  while True:
    try:
      status = _http_get_json(f"{base_url.rstrip('/')}/api/status", token)
    except Exception as exc:  # pylint: disable=broad-exception-caught
      status = {"ready": False, "stage": f"unreachable ({exc})"}
    if status.get("ready", True):
      return status
    if status.get("error"):
      raise RuntimeError(f"Server failed to load the model: {status['error']}")
    stage = status.get("stage")
    if stage != last_stage:
      print(f"Waiting for model: {stage} ({status.get('loading_seconds', '?')}s)")
      last_stage = stage
    if time.monotonic() > deadline:
      raise TimeoutError(f"Model not ready after {timeout_sec:.0f}s (last stage: {stage})")
    time.sleep(3)


def _to_ws_url(base_url: str) -> str:
  parsed = urllib.parse.urlparse(base_url.rstrip("/"))
  scheme = "wss" if parsed.scheme == "https" else "ws"
  return urllib.parse.urlunparse((scheme, parsed.netloc, "/ws", "", "", ""))


async def verify_ws_stream(
    base_url: str,
    duration_sec: float,
    token: str | None,
    save_wav: str | None,
    ready_timeout_sec: float = 600.0,
) -> dict:
  status = wait_until_ready(base_url, token, ready_timeout_sec)
  print("Server status:", json.dumps(status, indent=2))

  sample_rate = int(status.get("sample_rate", 48000))
  channels = int(status.get("channels", 2))
  bytes_per_sec = sample_rate * channels * 2  # 16-bit PCM

  ws_url = _to_ws_url(base_url)
  extra_headers = _auth_headers(token) or None

  pcm_chunks: list[bytes] = []
  rtfs: list[float] = []
  ms_per_frame: list[float] = []
  ttfa_s: float | None = None
  steered_midstream = False

  print(f"Connecting to {ws_url} ...")
  async with websockets.connect(
      ws_url,
      additional_headers=extra_headers,
      max_size=4 * 1024 * 1024,
      open_timeout=60,
  ) as ws:
    if token:
      await ws.send(json.dumps({"type": "auth", "token": token}))

    # Wait for initial ready frame
    first = json.loads(await asyncio.wait_for(ws.recv(), timeout=30))
    if first.get("type") == "error":
      raise RuntimeError(f"Server rejected connection: {first}")

    # Send initial Prompt DJ mix + Play
    await ws.send(json.dumps({
        "type": "prompts",
        "prompts": [
            {"text": "Bossa Nova acoustic guitar", "weight": 1.0},
            {"text": "Warm Rhodes electric piano", "weight": 0.6},
        ],
    }))
    t_play = time.perf_counter()
    await ws.send(json.dumps({"type": "play"}))

    total_bytes = 0
    target_bytes = int(duration_sec * bytes_per_sec)

    while total_bytes < target_bytes:
      msg = await asyncio.wait_for(ws.recv(), timeout=30)
      if isinstance(msg, bytes):
        if ttfa_s is None:
          ttfa_s = time.perf_counter() - t_play
          print(f"Time to First Audio (TTFA): {ttfa_s * 1000:.1f} ms")
        pcm_chunks.append(msg)
        total_bytes += len(msg)

        # Dynamically steer Prompt DJ weights halfway through to prove live control!
        if not steered_midstream and total_bytes >= target_bytes // 2:
          steered_midstream = True
          print("Steering Prompt DJ weights mid-stream -> Minimal techno + Lush strings...")
          await ws.send(json.dumps({
              "type": "prompts",
              "prompts": [
                  {"text": "Minimal techno deep bass", "weight": 1.3},
                  {"text": "Lush ambient strings", "weight": 0.7},
              ],
          }))
      else:
        data = json.loads(msg)
        if data.get("type") == "telemetry":
          rtfs.append(float(data["rtf"]))
          ms_per_frame.append(float(data["ms_per_frame"]))
        elif data.get("type") == "error":
          raise RuntimeError(f"Server error during stream: {data}")

    wall_sec = time.perf_counter() - t_play
    await ws.send(json.dumps({"type": "pause"}))

  raw_pcm = b"".join(pcm_chunks)
  audio_sec = len(raw_pcm) / bytes_per_sec
  arr = np.frombuffer(raw_pcm, dtype="<i2").astype(np.float32) / 32768.0
  rms = float(np.sqrt(np.mean(arr ** 2))) if arr.size else 0.0
  peak = float(np.max(np.abs(arr))) if arr.size else 0.0

  if save_wav:
    with wave.open(save_wav, "wb") as wf:
      wf.setnchannels(channels)
      wf.setsampwidth(2)
      wf.setframerate(sample_rate)
      wf.writeframes(raw_pcm)
    print(f"Saved streamed audio to {save_wav}")

  mean_rtf = float(np.mean(rtfs)) if rtfs else float("nan")
  p95_rtf = float(np.percentile(rtfs, 95)) if rtfs else float("nan")
  mean_ms = float(np.mean(ms_per_frame)) if ms_per_frame else float("nan")

  summary = {
      "model_size": status.get("model_size"),
      "device": status.get("device"),
      "compute_dtype": status.get("compute_dtype"),
      "audio_received_sec": round(audio_sec, 2),
      "wall_elapsed_sec": round(wall_sec, 2),
      "ttfa_ms": round((ttfa_s or 0.0) * 1000.0, 1),
      "mean_ms_per_frame": round(mean_ms, 2),
      "mean_rtf": round(mean_rtf, 3),
      "p95_rtf": round(p95_rtf, 3),
      "rms": round(rms, 4),
      "peak": round(peak, 4),
      "midstream_steered": steered_midstream,
      "chunks_received": len(pcm_chunks),
  }
  print("\n=== Real-Time Stream Verification Summary ===")
  print(json.dumps(summary, indent=2))

  # Assertions proving real-time streaming works
  assert audio_sec >= duration_sec * 0.95, f"Insufficient audio received: {audio_sec:.2f}s"
  assert rms > 0.002, f"Audio appears silent (RMS={rms:.5f})"
  assert mean_rtf < 1.0, f"Server RTF={mean_rtf:.3f}x exceeds real-time budget (1.0x)"
  # Account for initial TTFA; sustained wall-clock throughput must keep up.
  sustained_wall = max(0.1, wall_sec - (ttfa_s or 0.0))
  effective_ratio = audio_sec / sustained_wall
  assert effective_ratio >= 0.85, (
      f"Network+compute delivery fell behind real-time "
      f"({audio_sec:.2f}s audio in {sustained_wall:.2f}s = {effective_ratio:.2f}x)"
  )
  print("PASS: Real-time live streaming verified!")
  return summary


def main() -> None:
  parser = argparse.ArgumentParser(description="Verify real-time Prompt DJ streaming")
  parser.add_argument("--url", required=True, help="Base URL (http(s)://...)")
  parser.add_argument("--duration", type=float, default=10.0, help="Seconds of audio to stream")
  parser.add_argument("--token", default=None, help="Optional APP_ACCESS_TOKEN")
  parser.add_argument("--save-wav", default=None, help="Optional path to save streamed WAV")
  parser.add_argument(
      "--ready-timeout",
      type=float,
      default=600.0,
      help="Seconds to wait for the model to finish loading (cold starts)",
  )
  parser.add_argument(
      "--gcloud-auth",
      action="store_true",
      help="Private Cloud Run service: authenticate with `gcloud auth print-identity-token`",
  )
  args = parser.parse_args()

  if args.gcloud_auth:
    global _CLOUD_RUN_ID_TOKEN  # pylint: disable=global-statement
    _CLOUD_RUN_ID_TOKEN = subprocess.check_output(
        ["gcloud", "auth", "print-identity-token"], text=True
    ).strip()

  try:
    asyncio.run(
        verify_ws_stream(
            args.url, args.duration, args.token, args.save_wav, args.ready_timeout
        )
    )
  except Exception as exc:
    print(f"FAIL: {exc}", file=sys.stderr)
    sys.exit(1)


if __name__ == "__main__":
  main()
