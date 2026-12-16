"""Lyria RealTime-compatible endpoints (/api/live-ws, /ws/music) on the mock engine."""

from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import socket
import threading
import time
from typing import Any

import httpx
import pytest
import uvicorn
import websockets

from app.config import ServerConfig
from app.engine import MockMRT2Engine
from app.lyria_compat import (
    AUDIO_MIME,
    BUSY_MESSAGE,
    clean_weighted_prompts,
    map_generation_config,
)
from app.server import APPS_DIR, create_app

APPS = ("promptdj", "promptdj-midi", "prompt-dj-kaoss", "lyria-snake")

CHUNK_BYTES = 5 * 1920 * 2 * 2  # chunk_frames=5 of 40 ms, stereo int16.
PROMPTS = [{"text": "Bossa Nova", "weight": 1.0}, {"text": "Lush Strings", "weight": 0.5}]


@contextlib.contextmanager
def live_server(**overrides):
  """Real Uvicorn server on 127.0.0.1 (WebSocket clients get real timeouts)."""
  with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
  cfg = ServerConfig(mock_mode=True, host="127.0.0.1", port=port, **overrides)
  eng = MockMRT2Engine(cfg)
  app = create_app(config=cfg, engine=eng)
  server = uvicorn.Server(
      uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error")
  )
  thread = threading.Thread(target=server.run, daemon=True)
  thread.start()
  for _ in range(100):
    if server.started:
      break
    time.sleep(0.05)
  try:
    yield f"127.0.0.1:{port}", eng, app
  finally:
    server.should_exit = True
    thread.join(timeout=5)


def cookie(cid: str, **extra: str) -> dict[str, str]:
  parts = [f"mrt_cid={cid}"] + [f"{k}={v}" for k, v in extra.items()]
  return {"Cookie": "; ".join(parts)}


async def recv_json(ws, timeout: float = 5.0) -> dict[str, Any]:
  return json.loads(await asyncio.wait_for(ws.recv(), timeout))


async def genai_connect(host: str, headers: dict[str, str] | None = None):
  ws = await websockets.connect(f"ws://{host}/api/live-ws", additional_headers=headers)
  await ws.send(json.dumps({"type": "connect_music", "model": "models/lyria-realtime-exp"}))
  assert (await recv_json(ws)) == {"type": "connected"}
  assert (await recv_json(ws)) == {"type": "message", "data": {"setupComplete": {}}}
  return ws


async def genai_send(ws, kind: str, params: dict[str, Any] | None = None) -> None:
  msg: dict[str, Any] = {"type": kind}
  if params is not None:
    msg["params"] = params
  await ws.send(json.dumps(msg))


def genai_audio(msg: dict[str, Any]) -> bytes | None:
  chunks = msg.get("data", {}).get("serverContent", {}).get("audioChunks")
  if msg.get("type") != "message" or not chunks:
    return None
  assert chunks[0]["mimeType"] == AUDIO_MIME
  return base64.b64decode(chunks[0]["data"])


async def count_audio(ws, seconds: float, audio_of=genai_audio) -> int:
  """Number of audio chunks received within `seconds`."""
  count, deadline = 0, time.monotonic() + seconds
  while (left := deadline - time.monotonic()) > 0:
    try:
      msg = json.loads(await asyncio.wait_for(ws.recv(), left))
    except asyncio.TimeoutError:
      break
    if audio_of(msg) is not None:
      count += 1
  return count


def test_generation_config_mapping():
  sampling, ignored = map_generation_config({
      "temperature": 1.1, "topK": 50.4, "guidance": 9.0, "muteDrums": True,
      "bpm": 120, "scale": "SCALE_UNSPECIFIED", "muteBass": False, "seed": 3,
  })
  assert sampling == {"temperature": 1.1, "top_k": 50, "cfg_musiccoca": 6.0}
  assert ignored == ["bpm", "muteDrums", "seed"]
  assert map_generation_config({}) == ({}, [])
  assert map_generation_config(None) == ({}, [])
  assert map_generation_config({"temperature": "hot", "topK": True})[0] == {}


def test_weighted_prompt_cleaning_keeps_ratios():
  prompts = clean_weighted_prompts([
      {"text": "Techno", "weight": 8.0}, {"text": "Jazz", "weight": 4.0},
      {"text": "", "weight": 1.0}, {"text": "Muted", "weight": 0}, "junk",
  ])
  assert [(p.text, p.weight) for p in prompts] == [("Techno", 2.0), ("Jazz", 1.0)]
  assert clean_weighted_prompts("nope") is None
  many = [{"text": f"p{i}", "weight": i + 1.0} for i in range(20)]
  assert len(clean_weighted_prompts(many)) == 16


def test_genai_proxy_session_streams_and_maps_config():
  async def run(host, eng):
    ws = await genai_connect(host)
    await genai_send(ws, "setWeightedPrompts", {"weightedPrompts": PROMPTS})
    await genai_send(ws, "setMusicGenerationConfig", {"musicGenerationConfig": {
        "temperature": 1.1, "topK": 50, "guidance": 4.5, "bpm": 120}})
    await genai_send(ws, "play")
    warning, audio = None, []
    while len(audio) < 3:
      msg = await recv_json(ws)
      if "warning" in msg.get("data", {}):
        warning = msg["data"]["warning"]
      elif (pcm := genai_audio(msg)) is not None:
        audio.append(pcm)
    assert warning and "bpm" in warning
    assert all(len(pcm) == CHUNK_BYTES for pcm in audio)
    assert any(pcm.strip(b"\x00") for pcm in audio)  # Not silence.
    assert eng.last_sampling == {"temperature": 1.1, "top_k": 50, "cfg_musiccoca": 4.5}

    await genai_send(ws, "pause")
    await count_audio(ws, 0.5)  # Drain chunks already in flight.
    assert await count_audio(ws, 0.6) == 0
    await genai_send(ws, "play")
    assert await count_audio(ws, 1.0) > 0
    await genai_send(ws, "close")
    await ws.wait_closed()

  with live_server() as (host, eng, _):
    asyncio.run(run(host, eng))


def test_music_ws_protocol_streams_audio():
  async def run(host):
    async with websockets.connect(f"ws://{host}/ws/music") as ws:
      assert (await recv_json(ws)) == {"type": "setupComplete"}
      await ws.send(json.dumps({"type": "setMusicGenerationConfig",
                                "musicGenerationConfig": {"guidance": 6.0}}))
      await ws.send(json.dumps({"type": "setWeightedPrompts", "weightedPrompts": PROMPTS}))
      await ws.send(json.dumps({"type": "play"}))
      msg = await recv_json(ws)
      assert msg["type"] == "audioChunk"
      assert len(base64.b64decode(msg["data"])) == CHUNK_BYTES

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_gemini_live_connect_is_rejected():
  async def run(host):
    async with websockets.connect(f"ws://{host}/api/live-ws") as ws:
      await ws.send(json.dumps({"type": "connect", "model": "gemini-live"}))
      msg = await recv_json(ws)
      assert msg["type"] == "error" and "music" in msg["message"]
      await asyncio.wait_for(ws.wait_closed(), 5)

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_same_browser_hands_stream_to_newest_player():
  async def run(host):
    a = await genai_connect(host, cookie("browser-one-aaaaaaaa"))
    b = await genai_connect(host, cookie("browser-one-aaaaaaaa"))
    for ws in (a, b):
      await genai_send(ws, "setWeightedPrompts", {"weightedPrompts": PROMPTS})
    await genai_send(a, "play")
    assert await count_audio(a, 0.6) > 0
    await genai_send(b, "play")  # Same browser: takes over instead of "busy".
    assert await count_audio(b, 0.8) > 0
    await count_audio(a, 0.3)
    assert await count_audio(a, 0.6) == 0
    async with httpx.AsyncClient() as http:
      assert (await http.get(f"http://{host}/api/status")).json()["active_streams"] == 1
    await a.close()
    await b.close()

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_other_browser_is_refused_while_busy():
  async def run(host):
    a = await genai_connect(host, cookie("browser-one-aaaaaaaa"))
    b = await genai_connect(host, cookie("browser-two-bbbbbbbb"))
    for ws in (a, b):
      await genai_send(ws, "setWeightedPrompts", {"weightedPrompts": PROMPTS})
    await genai_send(a, "play")
    assert await count_audio(a, 0.5) > 0
    await genai_send(b, "play")
    msg = await recv_json(b)
    assert msg == {"type": "error", "message": BUSY_MESSAGE}
    await genai_send(a, "pause")  # Frees the slot...
    await asyncio.sleep(0.1)
    await genai_send(b, "play")  # ...so the other browser can play now.
    assert await count_audio(b, 0.8) > 0
    await a.close()
    await b.close()

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_lyria_app_takes_over_this_browsers_prompt_dj_tab():
  async def run(host):
    headers = cookie("browser-one-aaaaaaaa")
    ui = await websockets.connect(f"ws://{host}/ws", additional_headers=headers)
    assert (await recv_json(ui))["type"] == "ready"
    await ui.send(json.dumps({"type": "prompts", "prompts": PROMPTS}))
    await ui.send(json.dumps({"type": "play"}))
    app = await genai_connect(host, headers)
    await genai_send(app, "setWeightedPrompts", {"weightedPrompts": PROMPTS})
    await genai_send(app, "play")
    preempted = False
    for _ in range(100):
      raw = await asyncio.wait_for(ui.recv(), 5)
      if isinstance(raw, str) and json.loads(raw)["type"] == "preempted":
        preempted = True
        break
    assert preempted
    assert await count_audio(app, 0.8) > 0
    await ui.close()
    await app.close()

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_model_choice_applies_to_the_page_and_resets_on_page_load():
  async def run(host, app):
    cid = "browser-one-aaaaaaaa"
    ws = await genai_connect(host, cookie(cid))
    await genai_send(ws, "setWeightedPrompts", {"weightedPrompts": PROMPTS})
    await genai_send(ws, "play")
    assert await count_audio(ws, 0.6) > 0
    (session,) = app.state.slots.sessions(f"c:{cid}", kind="lyria")
    assert session.ctl.active_model == "mrt2_small"  # Pages start on the default.
    async with httpx.AsyncClient() as http:
      status = (await http.get(f"http://{host}/api/status")).json()
      assert status["models"]["mrt2_base"]["stage"] == "not loaded"  # Nothing loads unasked.
      r = await http.post(f"http://{host}/api/model", json={"model": "mrt2_base"},
                          headers=cookie(cid))
      assert r.status_code == 200 and "set-cookie" not in r.headers
      assert await count_audio(ws, 0.8) > 0  # Keeps playing across the switch.
      assert session.ctl.active_model == "mrt2_base"
      # A reconnect from the same page keeps the choice...
      again = await genai_connect(host, cookie(cid))
      (_, fresh) = app.state.slots.sessions(f"c:{cid}", kind="lyria")
      assert fresh.ctl.model == "mrt2_base"
      await again.close()
      # ...but loading a page starts over on mrt2_small.
      assert (await http.get(f"http://{host}/apps/promptdj/", headers=cookie(cid))).status_code in (200, 404)
      later = await genai_connect(host, cookie(cid))
      newest = app.state.slots.sessions(f"c:{cid}", kind="lyria")[-1]
      assert newest.ctl.model == "mrt2_small"
      await later.close()
      bad = await http.post(f"http://{host}/api/model", json={"model": "lyria"})
      assert bad.status_code == 400
    await ws.close()

  with live_server(models=("mrt2_small", "mrt2_base")) as (host, _, app):
    asyncio.run(run(host, app))


def test_idle_music_ws_session_explains_and_closes():
  async def run(host):
    async with websockets.connect(f"ws://{host}/ws/music") as ws:
      assert (await recv_json(ws)) == {"type": "setupComplete"}
      msg = await recv_json(ws, timeout=5)
      assert msg["type"] == "error" and "Reload" in msg["message"]
      await asyncio.wait_for(ws.wait_closed(), 5)
      assert ws.close_code == 4000

  with live_server(idle_disconnect_s=0.5) as (host, _, _):
    asyncio.run(run(host))


def test_browser_cookie_and_app_csp():
  cfg = ServerConfig(mock_mode=True, host="127.0.0.1")
  from fastapi.testclient import TestClient  # pylint: disable=import-outside-toplevel
  with TestClient(create_app(config=cfg, engine=MockMRT2Engine(cfg))) as client:
    r = client.get("/")  # App chooser.
    assert "mrt_cid=" in r.headers["set-cookie"] and "httponly" in r.headers["set-cookie"].lower()
    assert "unsafe-inline" not in r.headers["Content-Security-Policy"]
    for app in APPS:
      assert f'href="/apps/{app}/"' in r.text
    assert "set-cookie" not in client.get("/api/status").headers
    if not (APPS_DIR / "promptdj" / "index.html").exists():
      pytest.skip("frontends not built (cd frontends && npm install && npm run build)")
    for app in APPS:
      page = client.get(f"/apps/{app}/")
      assert page.status_code == 200 and "/static/switcher.js" in page.text
      csp = page.headers["Content-Security-Policy"]
      assert "script-src 'self';" in csp and "style-src 'self' 'unsafe-inline'" in csp


# ---------------------------------------------------------------------------
# Gemini API protocol (BidiGenerateMusic), as spoken by the official SDKs.
# ---------------------------------------------------------------------------

GEMINI_PATH = "/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateMusic"


def gemini_audio(msg: dict[str, Any]) -> bytes | None:
  chunks = msg.get("serverContent", {}).get("audioChunks")
  if not chunks:
    return None
  assert chunks[0]["mimeType"] == "audio/l16;rate=48000;channels=2"
  return base64.b64decode(chunks[0]["data"])


async def gemini_connect(host, model="models/lyria-realtime-exp", query="?key=unused",
                         headers=None, slashes="//"):
  # The JS SDK really does send `//ws/...` when its base URL is a bare origin.
  ws = await websockets.connect(f"ws://{host}{slashes}{GEMINI_PATH[1:]}{query}",
                                additional_headers=headers)
  await ws.send(json.dumps({"setup": {"model": model}}))
  return ws


def test_gemini_api_protocol_streams_like_lyria():
  async def run(host, eng):
    ws = await gemini_connect(host)
    assert (await recv_json(ws)) == {"setupComplete": {}}
    await ws.send(json.dumps({"clientContent": {"weightedPrompts": PROMPTS}}))
    await ws.send(json.dumps({"music_generation_config": {"temperature": 1.1, "top_k": 50, "bpm": 120}}))
    await ws.send(json.dumps({"playbackControl": "PLAY"}))
    audio = []
    while len(audio) < 3:
      msg = await recv_json(ws)
      assert set(msg) <= {"serverContent"}, msg  # No fields the SDKs don't know.
      if (pcm := gemini_audio(msg)) is not None:
        audio.append(pcm)
    assert all(len(pcm) == CHUNK_BYTES for pcm in audio)
    assert eng.last_sampling == {"temperature": 1.1, "top_k": 50}
    await ws.send(json.dumps({"playbackControl": "PAUSE"}))
    await count_audio(ws, 0.5, gemini_audio)
    assert await count_audio(ws, 0.6, gemini_audio) == 0
    await ws.send(json.dumps({"playbackControl": "RESET_CONTEXT"}))
    await ws.send(json.dumps({"playbackControl": "PLAY"}))
    assert await count_audio(ws, 1.0, gemini_audio) > 0
    await ws.close()

  with live_server() as (host, eng, _):
    asyncio.run(run(host, eng))


def test_gemini_api_model_names():
  async def run(host, app):
    ws = await gemini_connect(host, model="models/mrt2_base", headers=cookie("browser-gem-aaaaaaaa"))
    assert (await recv_json(ws)) == {"setupComplete": {}}
    (session,) = app.state.slots.sessions("c:browser-gem-aaaaaaaa", kind="lyria")
    assert session.ctl.model == "mrt2_base"
    await ws.close()

    for model, reason in (("models/gemini-2.5-flash", "not found"), ("models/mrt2_large", "not found")):
      bad = await gemini_connect(host, model=model)
      with pytest.raises(websockets.ConnectionClosed):
        await asyncio.wait_for(bad.recv(), 5)
      assert bad.close_code == 1008 and reason in bad.close_reason

  with live_server(models=("mrt2_small", "mrt2_base")) as (host, _, app):
    asyncio.run(run(host, app))


def test_gemini_api_errors_close_the_socket():
  async def run(host):
    # Not a music session.
    other = await websockets.connect(
        f"ws://{host}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent")
    with pytest.raises(websockets.ConnectionClosed):
      await asyncio.wait_for(other.recv(), 5)
    assert other.close_code == 1008 and "BidiGenerateMusic" in other.close_reason
    # First message must be setup.
    ws = await websockets.connect(f"ws://{host}{GEMINI_PATH}")
    await ws.send(json.dumps({"playbackControl": "PLAY"}))
    with pytest.raises(websockets.ConnectionClosed):
      await asyncio.wait_for(ws.recv(), 5)
    assert ws.close_code == 1003

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_gemini_api_busy_closes_with_try_again_later():
  async def run(host):
    a = await gemini_connect(host, headers=cookie("browser-one-aaaaaaaa"))
    b = await gemini_connect(host, headers=cookie("browser-two-bbbbbbbb"))
    for ws in (a, b):
      assert (await recv_json(ws)) == {"setupComplete": {}}
      await ws.send(json.dumps({"clientContent": {"weightedPrompts": PROMPTS}}))
    await a.send(json.dumps({"playbackControl": "PLAY"}))
    assert await count_audio(a, 0.5, gemini_audio) > 0
    await b.send(json.dumps({"playbackControl": "PLAY"}))
    with pytest.raises(websockets.ConnectionClosed):
      await asyncio.wait_for(b.recv(), 5)
    assert b.close_code == 1013 and "MAX_CONCURRENT_STREAMS" in b.close_reason
    await a.close()

  with live_server() as (host, _, _):
    asyncio.run(run(host))


def test_gemini_api_key_is_the_access_token():
  async def run(host):
    for query in ("", "?key=wrong"):
      # Rejected right after the handshake, before any setup message.
      ws = await websockets.connect(f"ws://{host}{GEMINI_PATH}{query}")
      with pytest.raises(websockets.ConnectionClosed):
        await asyncio.wait_for(ws.recv(), 5)
      assert ws.close_code == 1008 and "API key" in ws.close_reason
    for query, headers in (("?key=s3cret-token-123", None), ("", {"x-goog-api-key": "s3cret-token-123"})):
      ws = await gemini_connect(host, query=query, headers=headers)
      assert (await recv_json(ws)) == {"setupComplete": {}}
      await ws.close()

  with live_server(access_token="s3cret-token-123") as (host, _, _):
    asyncio.run(run(host))
