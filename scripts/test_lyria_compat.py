#!/usr/bin/env python3
"""Verify a server's Lyria RealTime-compatible endpoint (/api/live-ws).

Speaks the same protocol as AI Studio's genaiProxy.ts (what PromptDJ and the
other Lyria demo apps use): connect_music, setWeightedPrompts,
setMusicGenerationConfig, play. Reports time to first audio, chunk timing and
loudness, and can save the audio as a WAV file.

  python3 scripts/test_lyria_compat.py --url https://YOUR-SERVICE.run.app
  python3 scripts/test_lyria_compat.py --url http://127.0.0.1:8080 --seconds 10 \
      --config '{"temperature": 1.1, "guidance": 4.0, "muteDrums": true}' --save-wav out.wav
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import secrets
import sys
import time
import urllib.request
import wave

import numpy as np
import websockets


async def run(args: argparse.Namespace) -> dict:
  ws_url = args.url.rstrip("/").replace("https://", "wss://").replace("http://", "ws://")
  ws_url += "/api/live-ws"
  # Pick the model the way the app bar does: POST /api/model for this "browser".
  headers = {"Cookie": f"mrt_cid=cli{secrets.token_hex(12)}"}
  if args.model:
    req = urllib.request.Request(
        args.url.rstrip("/") + "/api/model", method="POST", headers=headers,
        data=json.dumps({"model": args.model}).encode(),
    )
    req.add_header("Content-Type", "application/json")
    urllib.request.urlopen(req, timeout=30).read()
  prompts = [{"text": p.split(":")[0], "weight": float(p.split(":")[1]) if ":" in p else 1.0}
             for p in args.prompt]
  pcm = bytearray()
  chunk_times = []
  warnings = []
  t_connect = time.perf_counter()
  async with websockets.connect(ws_url, additional_headers=headers, max_size=2**24) as ws:
    await ws.send(json.dumps({"type": "connect_music", "model": "models/lyria-realtime-exp"}))
    msg = json.loads(await asyncio.wait_for(ws.recv(), args.ready_timeout))
    if msg.get("type") != "connected":
      raise RuntimeError(f"Expected 'connected', got {msg}")
    t_ready = time.perf_counter()
    await ws.send(json.dumps({"type": "setWeightedPrompts",
                              "params": {"weightedPrompts": prompts}}))
    if args.config:
      await ws.send(json.dumps({"type": "setMusicGenerationConfig",
                                "params": {"musicGenerationConfig": json.loads(args.config)}}))
    await ws.send(json.dumps({"type": "play"}))
    t_play = time.perf_counter()
    deadline = t_play + args.seconds + 5
    while time.perf_counter() < deadline and len(pcm) < args.seconds * 48000 * 4:
      msg = json.loads(await asyncio.wait_for(ws.recv(), 15))
      if msg.get("type") == "error":
        raise RuntimeError(f"Server error: {msg.get('message')}")
      data = msg.get("data", {})
      if "warning" in data:
        warnings.append(data["warning"])
      for chunk in data.get("serverContent", {}).get("audioChunks", []):
        pcm.extend(base64.b64decode(chunk["data"]))
        chunk_times.append(time.perf_counter())
    await ws.send(json.dumps({"type": "close"}))

  audio = np.frombuffer(bytes(pcm), dtype="<i2").reshape(-1, 2).astype(np.float32) / 32768.0
  if args.save_wav:
    with wave.open(args.save_wav, "wb") as w:
      w.setnchannels(2)
      w.setsampwidth(2)
      w.setframerate(48000)
      w.writeframes(bytes(pcm))
  gaps = np.diff(chunk_times) if len(chunk_times) > 1 else np.array([0.0])
  return {
      "url": ws_url,
      "connect_to_ready_s": round(t_ready - t_connect, 2),
      "time_to_first_audio_s": round(chunk_times[0] - t_play, 2) if chunk_times else None,
      "audio_seconds": round(len(audio) / 48000, 2),
      "chunks": len(chunk_times),
      "max_gap_after_first_s": round(float(gaps[5:].max()) if len(gaps) > 5 else 0.0, 3),
      "rms_dbfs": round(20 * np.log10(float(np.sqrt(np.mean(audio**2))) + 1e-9), 1) if len(audio) else None,
      "peak": round(float(np.abs(audio).max()), 3) if len(audio) else None,
      "warnings": warnings,
  }


def main() -> int:
  ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
  ap.add_argument("--url", required=True)
  ap.add_argument("--seconds", type=float, default=8.0)
  ap.add_argument("--prompt", action="append", default=None,
                  help='Weighted prompt "text:weight" (repeatable)')
  ap.add_argument("--config", default="", help="musicGenerationConfig JSON")
  ap.add_argument("--model", default="", help="mrt2_small | mrt2_base (picked via POST /api/model first)")
  ap.add_argument("--ready-timeout", type=float, default=600.0,
                  help="Seconds to wait for a cold start")
  ap.add_argument("--save-wav", default="")
  args = ap.parse_args()
  args.prompt = args.prompt or ["Bossa Nova:1.0", "Lush Strings:0.6"]
  summary = asyncio.run(run(args))
  print(json.dumps(summary, indent=2))
  ok = summary["audio_seconds"] >= args.seconds * 0.9 and (summary["rms_dbfs"] or -200) > -60
  print("PASS" if ok else "FAIL")
  return 0 if ok else 1


if __name__ == "__main__":
  sys.exit(main())
