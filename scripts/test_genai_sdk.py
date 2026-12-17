#!/usr/bin/env python3
"""Check a server with a Lyria RealTime client: ours (lyria_rt) or Google's SDK.

Runs the same code an existing Lyria RealTime app would, and reports what came
back. The code is identical for both clients; only the import differs.

  python3 scripts/test_genai_sdk.py --url https://YOUR-SERVICE.run.app
  python3 scripts/test_genai_sdk.py --url http://127.0.0.1:8080 --model models/mrt2_base

  pip install "google-genai<3.10"   # 3.10 removed live music support
  python3 scripts/test_genai_sdk.py --url https://YOUR-SERVICE.run.app --client google-genai

Add --api-key YOUR_APP_ACCESS_TOKEN if the server sets one. (Google's Python SDK
always uses wss://, so for a plain-HTTP local server this script points its
WebSocket at ws:// itself.)
"""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
import sys
import time


def import_client(name: str):
  if name == "lyria_rt":
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "clients" / "python"))
    from lyria_rt import genai  # pylint: disable=import-outside-toplevel
    from lyria_rt.genai import types  # pylint: disable=import-outside-toplevel
  else:
    from google import genai  # pylint: disable=import-outside-toplevel
    from google.genai import types  # pylint: disable=import-outside-toplevel
  return genai, types


async def run(args: argparse.Namespace) -> dict:
  genai, types = import_client(args.client)
  client = genai.Client(
      api_key=args.api_key,
      http_options={"api_version": "v1alpha", "base_url": args.url},
  )
  if args.client == "google-genai" and args.url.startswith("http://"):
    ws_url = "ws://" + args.url[len("http://"):].rstrip("/")
    client._api_client._websocket_base_url = lambda *_: ws_url  # pylint: disable=protected-access

  chunks, audio_bytes, mime, first_audio = 0, 0, None, None
  t0 = time.perf_counter()
  async with client.aio.live.music.connect(model=args.model) as session:
    connected = time.perf_counter() - t0
    await session.set_weighted_prompts(prompts=[
        types.WeightedPrompt(text="Minimal techno", weight=1.0),
        types.WeightedPrompt(text="Lush strings", weight=0.5),
    ])
    await session.set_music_generation_config(
        config=types.LiveMusicGenerationConfig(temperature=1.1, top_k=40, guidance=4.0, bpm=120)
    )
    await session.play()
    t_play = time.perf_counter()
    async for message in session.receive():
      content = message.server_content
      if content and content.audio_chunks:
        chunk = content.audio_chunks[0]
        chunks += 1
        audio_bytes += len(chunk.data)
        mime = chunk.mime_type
        first_audio = first_audio or time.perf_counter() - t_play
        if audio_bytes >= args.seconds * 48000 * 4:
          break
    await session.pause()
  return {
      "client": f"{args.client} {genai.__version__}",
      "connect_s": round(connected, 2),
      "first_audio_s": round(first_audio or 0, 2),
      "audio_seconds": round(audio_bytes / (48000 * 4), 2),
      "chunks": chunks,
      "mime_type": mime,
  }


def main() -> int:
  ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
  ap.add_argument("--url", required=True, help="Server base URL, e.g. https://YOUR-SERVICE.run.app")
  ap.add_argument("--client", choices=("lyria_rt", "google-genai"), default="lyria_rt",
                  help="lyria_rt (clients/python, the default) or Google's SDK (google-genai<3.10)")
  ap.add_argument("--api-key", default=None, help="APP_ACCESS_TOKEN if the server sets one")
  ap.add_argument("--model", default="models/lyria-realtime-exp")
  ap.add_argument("--seconds", type=float, default=5.0)
  args = ap.parse_args()
  if args.client == "google-genai" and not args.api_key:
    args.api_key = "unused"  # Google's SDK requires one.
  summary = asyncio.run(run(args))
  print(json.dumps(summary, indent=2))
  ok = summary["audio_seconds"] >= args.seconds * 0.9
  print("PASS" if ok else "FAIL")
  return 0 if ok else 1


if __name__ == "__main__":
  sys.exit(main())
