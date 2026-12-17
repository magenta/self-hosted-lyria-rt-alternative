"""The drop-in Lyria RealTime clients in clients/ against a real (mock-engine) server."""

from __future__ import annotations

import asyncio
import dataclasses
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

from fastapi.testclient import TestClient
import pytest
from websockets.asyncio.server import serve

from app.config import ServerConfig
from app.engine import MockMRT2Engine
from app.server import create_app
from test_lyria_compat import CHUNK_BYTES, cookie, live_server

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "clients" / "python"))

from lyria_rt import genai  # noqa: E402  pylint: disable=wrong-import-position
from lyria_rt.genai import errors, types  # noqa: E402  pylint: disable=wrong-import-position

MIME = "audio/l16;rate=48000;channels=2"

# The live music surface of google-genai 3.9.0 (the last version that has it).
SDK_FIELDS = {
    "WeightedPrompt": ["text", "weight"],
    "LiveMusicGenerationConfig": [
        "temperature", "top_k", "seed", "guidance", "bpm", "density", "brightness", "scale",
        "mute_bass", "mute_drums", "only_bass_and_drums", "music_generation_mode"],
    "LiveMusicClientSetup": ["model"],
    "LiveMusicClientContent": ["weighted_prompts"],
    "LiveMusicClientMessage": ["setup", "client_content", "music_generation_config", "playback_control"],
    "LiveMusicConnectParameters": ["model"],
    "LiveMusicSetWeightedPromptsParameters": ["weighted_prompts"],
    "LiveMusicSetConfigParameters": ["music_generation_config"],
    "LiveMusicSourceMetadata": ["client_content", "music_generation_config"],
    "AudioChunk": ["data", "mime_type", "source_metadata"],
    "LiveMusicServerContent": ["audio_chunks"],
    "LiveMusicServerSetupComplete": [],
    "LiveMusicFilteredPrompt": ["text", "filtered_reason"],
    "LiveMusicServerMessage": ["setup_complete", "server_content", "filtered_prompt"],
}
SDK_ENUMS = {
    "Scale": [
        "SCALE_UNSPECIFIED", "C_MAJOR_A_MINOR", "D_FLAT_MAJOR_B_FLAT_MINOR", "D_MAJOR_B_MINOR",
        "E_FLAT_MAJOR_C_MINOR", "E_MAJOR_D_FLAT_MINOR", "F_MAJOR_D_MINOR",
        "G_FLAT_MAJOR_E_FLAT_MINOR", "G_MAJOR_E_MINOR", "A_FLAT_MAJOR_F_MINOR",
        "A_MAJOR_G_FLAT_MINOR", "B_FLAT_MAJOR_G_MINOR", "B_MAJOR_A_FLAT_MINOR"],
    "MusicGenerationMode": ["MUSIC_GENERATION_MODE_UNSPECIFIED", "QUALITY", "DIVERSITY", "VOCALIZATION"],
    "LiveMusicPlaybackControl": ["PLAYBACK_CONTROL_UNSPECIFIED", "PLAY", "PAUSE", "STOP", "RESET_CONTEXT"],
}
SESSION_METHODS = ["set_weighted_prompts", "set_music_generation_config", "play", "pause", "stop",
                   "reset_context", "receive", "close"]


def test_python_client_has_the_sdk_api():
  for name, fields in SDK_FIELDS.items():
    assert [f.name for f in dataclasses.fields(getattr(types, name))] == fields, name
  for name, values in SDK_ENUMS.items():
    assert [m.value for m in getattr(types, name)] == values, name
  from lyria_rt import AsyncMusicSession  # pylint: disable=import-outside-toplevel
  assert all(callable(getattr(AsyncMusicSession, m)) for m in SESSION_METHODS)
  # Same spellings as the SDK's modules.
  assert genai.types is types and genai.errors is errors
  from lyria_rt.genai.types import WeightedPrompt  # pylint: disable=import-outside-toplevel
  assert WeightedPrompt is types.WeightedPrompt
  # Server messages parse like the SDK's: base64 audio becomes bytes.
  msg = types.LiveMusicServerMessage._from_json(  # pylint: disable=protected-access
      {"serverContent": {"audioChunks": [{"data": "AQIDBA==", "mimeType": MIME}]}, "newField": 1})
  assert msg.server_content.audio_chunks[0].data == b"\x01\x02\x03\x04"
  # Lowercase enum values work, as in the SDK.
  assert types.LiveMusicGenerationConfig(scale="d_major_b_minor").scale is types.Scale.D_MAJOR_B_MINOR
  with pytest.raises(AttributeError, match="only implements live music"):
    genai.Client().models  # pylint: disable=expression-not-assigned


def test_python_client_sends_what_the_sdk_sends():
  """Byte-for-byte the messages google-genai 3.9.0 sends for the same calls."""
  received: list[dict] = []
  headers: dict[str, str] = {}

  async def handler(ws):
    headers.update({k.lower(): v for k, v in ws.request.headers.raw_items()})
    headers["path"] = ws.request.path
    async for raw in ws:
      received.append(json.loads(raw))
      if "setup" in received[-1]:
        await ws.send(json.dumps({"setupComplete": {}}))

  async def run():
    async with serve(handler, "127.0.0.1", 0) as server:
      port = server.sockets[0].getsockname()[1]
      client = genai.Client(api_key="k3y", http_options={"base_url": f"http://127.0.0.1:{port}/"})
      async with client.aio.live.music.connect(model="lyria-realtime-exp") as session:
        await session.set_weighted_prompts(prompts=[
            types.WeightedPrompt(text="Bossa Nova", weight=1.0), {"text": "Strings", "weight": 2}])
        await session.set_music_generation_config(config=types.LiveMusicGenerationConfig(
            temperature=1.1, top_k=40, scale=types.Scale.D_MAJOR_B_MINOR, mute_bass=True,
            music_generation_mode="QUALITY"))
        await session.set_music_generation_config(config={"top_k": 7})
        for control in (session.play, session.pause, session.stop, session.reset_context):
          await control()
        await asyncio.sleep(0.2)

  asyncio.run(run())
  assert received == [
      {"setup": {"model": "models/lyria-realtime-exp"}},
      {"clientContent": {"weightedPrompts": [{"text": "Bossa Nova", "weight": 1.0},
                                             {"text": "Strings", "weight": 2}]}},
      {"musicGenerationConfig": {"temperature": 1.1, "topK": 40, "scale": "D_MAJOR_B_MINOR",
                                 "muteBass": True, "musicGenerationMode": "QUALITY"}},
      {"musicGenerationConfig": {"topK": 7}},
      {"playbackControl": "PLAY"}, {"playbackControl": "PAUSE"},
      {"playbackControl": "STOP"}, {"playbackControl": "RESET_CONTEXT"},
  ]
  assert headers["path"] == "/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateMusic"
  assert headers["x-goog-api-key"] == "k3y"


def test_python_client_streams_audio():
  async def run(host, eng):
    client = genai.Client(http_options={"base_url": f"http://{host}"})
    async with client.aio.live.music.connect(model="models/lyria-realtime-exp") as session:
      await session.set_weighted_prompts(prompts=[types.WeightedPrompt(text="Bossa Nova", weight=1.0)])
      await session.set_music_generation_config(
          config=types.LiveMusicGenerationConfig(temperature=1.1, top_k=50))
      await session.play()
      chunks = []
      async for message in session.receive():
        assert isinstance(message, types.LiveMusicServerMessage)
        chunk = message.server_content.audio_chunks[0]
        assert chunk.mime_type == MIME
        chunks.append(chunk.data)
        if len(chunks) == 3:
          break
      assert all(isinstance(c, bytes) and len(c) == CHUNK_BYTES for c in chunks)
      assert eng.last_sampling == {"temperature": 1.1, "top_k": 50}
      await session.pause()

  with live_server() as (host, eng, _):
    asyncio.run(run(host, eng))


def test_python_client_models_and_errors(monkeypatch):
  async def run(host, app):
    monkeypatch.setenv("LYRIA_RT_BASE_URL", f"http://{host}")  # Instead of base_url.
    client = genai.Client(http_options={"headers": cookie("browser-lyr-aaaaaaaa")})
    async with client.aio.live.music.connect(model="models/mrt2_base"):
      (session,) = app.state.slots.sessions("c:browser-lyr-aaaaaaaa", kind="lyria")
      assert session.ctl.model == "mrt2_base"
    with pytest.raises(errors.APIError) as err:
      async with client.aio.live.music.connect(model="models/gemini-2.5-flash"):
        pass
    assert err.value.code == 1008 and "not found" in err.value.message
    with pytest.raises(errors.ClientError) as err:  # Not a Lyria RealTime endpoint.
      async with genai.Client(http_options={"base_url": f"http://{host}/nope"}).aio.live.music.connect(
          model="lyria-realtime-exp"):
        pass
    assert err.value.code in (403, 404)

  with live_server(models=("mrt2_small", "mrt2_base")) as (host, _, app):
    asyncio.run(run(host, app))


def test_python_client_api_key():
  async def run(host):
    base = {"base_url": f"http://{host}"}
    with pytest.raises(errors.APIError) as err:
      async with genai.Client(http_options=base).aio.live.music.connect(model="lyria-realtime-exp"):
        pass
    assert err.value.code == 1008 and "API key" in err.value.message
    async with genai.Client(api_key="s3cret-token-123", http_options=base).aio.live.music.connect(
        model="lyria-realtime-exp") as session:
      await session.close()

  with live_server(access_token="s3cret-token-123") as (host, _, _):
    asyncio.run(run(host))


def test_sdk_files_are_served_to_any_site():
  cfg = ServerConfig(mock_mode=True)
  with TestClient(create_app(config=cfg, engine=MockMRT2Engine(cfg))) as client:
    for name, mime in (("genai.js", "text/javascript"), ("genai.d.ts", "text/plain"),
                       ("lyria_rt.py", "text/x-python")):
      res = client.get(f"/sdk/{name}", headers={"Origin": "https://example.com"})
      assert res.status_code == 200 and res.headers["content-type"].startswith(mime), name
      assert res.headers["access-control-allow-origin"] == "*"
      assert res.content == (ROOT / "clients" / ("python" if name.endswith(".py") else "js") / name).read_bytes()
    assert client.get("/sdk/../app/config.py").status_code == 404
    assert client.get("/sdk/server.py").status_code == 404


def _node_major() -> int:
  node = shutil.which("node")
  if not node:
    return 0
  version = subprocess.run([node, "--version"], capture_output=True, text=True, check=False).stdout
  match = re.match(r"v(\d+)", version.strip())
  return int(match.group(1)) if match else 0


@pytest.mark.skipif(_node_major() < 22, reason="needs Node.js 22+")
def test_js_client_streams_audio():
  with live_server() as (host, eng, _):
    out = subprocess.run(
        [shutil.which("node"), str(ROOT / "tests" / "js_client_smoke.mjs"),
         "--url", f"http://{host}", "--seconds", "1"],
        capture_output=True, text=True, timeout=90, check=False)
    assert out.returncode == 0, out.stderr
    result = json.loads(out.stdout.strip().splitlines()[-1])
    assert eng.last_sampling == {"temperature": 1.1, "top_k": 40}
  assert result["setupComplete"] and result["audioChunks"] >= 3, result
  assert result["mime"] == MIME and result["audioSeconds"] >= 1
  assert result["emptyPromptsRejected"] and result["otherApisExplained"]
  assert result["badModelClose"] == 1008
  assert not result["errors"], result
