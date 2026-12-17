"""Integration & security verification tests for the Prompt DJ server (127.0.0.1)."""

from __future__ import annotations

import asyncio
import json
import socket
import threading
import time

from fastapi.testclient import TestClient
import numpy as np
import pytest
import uvicorn

from app.config import ServerConfig
from app.engine import MockMRT2Engine, WeightedPrompt
from app.server import create_app


def _make_client(**overrides) -> TestClient:
  cfg = ServerConfig(mock_mode=True, host="127.0.0.1", **overrides)
  eng = MockMRT2Engine(cfg)
  app = create_app(config=cfg, engine=eng)
  return TestClient(app)


def test_security_headers_and_csp():
  with _make_client() as client:
    r = client.get("/")
    assert r.status_code == 200
    assert "Content-Security-Policy" in r.headers
    csp = r.headers["Content-Security-Policy"]
    assert "unsafe-inline" not in csp
    assert "unsafe-eval" not in csp
    assert "script-src 'self'" in csp
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert "microphone=()" in r.headers["Permissions-Policy"]

    r_api = client.get("/api/status")
    assert r_api.status_code == 200
    assert r_api.headers.get("Cache-Control") == "no-store"

    # Disallowed HTTP method must be rejected
    r_del = client.delete("/api/status")
    assert r_del.status_code == 405


def test_auth_token_fail_closed():
  with _make_client(access_token="super-secret-token-123") as client:
    assert client.get("/api/status").status_code == 401
    assert (
        client.get(
            "/api/status", headers={"Authorization": "Bearer wrong"}
        ).status_code
        == 401
    )
    ok = client.get(
        "/api/status",
        headers={"Authorization": "Bearer super-secret-token-123"},
    )
    assert ok.status_code == 200
    assert ok.json()["auth_required"] is True


def test_websocket_streaming_and_midstream_prompt_steering():
  with _make_client(chunk_frames=5) as client:
    with client.websocket_connect("/ws") as ws:
      ready = ws.receive_json()
      assert ready["type"] == "ready"
      assert ready["model_size"] == "mrt2_small"

      ws.send_json({
          "type": "prompts",
          "prompts": [{"text": "Bossa Nova guitar", "weight": 1.0}],
      })
      ack = ws.receive_json()
      assert ack == {"type": "prompts_ack", "active_count": 1}

      ws.send_json({"type": "play"})
      state_msg = ws.receive_json()
      assert state_msg == {"type": "state", "playing": True}

      pcm_1 = ws.receive_bytes()
      telem_1 = ws.receive_json()
      assert len(pcm_1) == 5 * 1920 * 4
      assert telem_1["type"] == "telemetry"
      assert telem_1["rtf"] < 1.0

      # Steer prompt weights mid-stream without restarting socket
      ws.send_json({
          "type": "prompts",
          "prompts": [{"text": "Minimal techno", "weight": 1.5}],
      })
      got_pcm_2 = False
      for _ in range(6):
        msg = ws.receive()
        if "bytes" in msg and msg["bytes"]:
          arr = np.frombuffer(msg["bytes"], dtype="<i2")
          assert np.max(np.abs(arr)) > 500
          got_pcm_2 = True
          break
      assert got_pcm_2

      ws.send_json({"type": "pause"})


def test_http_fallback_streaming():
  with _make_client(chunk_frames=2) as client:
    r_home = client.get("/")
    assert "frame-ancestors 'self'" in r_home.headers["Content-Security-Policy"]
    assert r_home.headers["X-Frame-Options"] == "SAMEORIGIN"

    sid = client.post("/api/session").json()["session_id"]
    r_ctrl = client.post(
        f"/api/session/{sid}/control",
        json={"type": "prompts", "prompts": [{"text": "Jazz", "weight": 1.0}]},
    )
    assert r_ctrl.status_code == 200
    assert client.post(
        f"/api/session/{sid}/control", json={"type": "play"}
    ).status_code == 200

    with client.stream("GET", f"/api/stream/{sid}") as resp:
      assert resp.status_code == 200
      for line in resp.iter_lines():
        if line:
          chunk = json.loads(line)
          assert "pcm_b64" in chunk
          assert chunk["rtf"] < 1.0
          break


def test_live_localhost_end_to_end_realtime_verifier():
  """Run scripts/test_realtime_stream.py against a real 127.0.0.1 Uvicorn server."""
  from scripts.test_realtime_stream import verify_ws_stream

  # Pick a free local port on 127.0.0.1 (never 0.0.0.0 in tests)
  with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]

  cfg = ServerConfig(
      model_size="mrt2_small",
      chunk_frames=5,
      mock_mode=True,
      host="127.0.0.1",
      port=port,
  )
  app = create_app(config=cfg, engine=MockMRT2Engine(cfg))
  server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error"))
  thread = threading.Thread(target=server.run, daemon=True)
  thread.start()

  try:
    for _ in range(40):
      if server.started:
        break
      time.sleep(0.05)
    summary = asyncio.run(
        verify_ws_stream(f"http://127.0.0.1:{port}", duration_sec=2.0, token=None, save_wav=None)
    )
    assert summary["mean_rtf"] < 1.0
    assert summary["midstream_steered"] is True
  finally:
    server.should_exit = True
    thread.join(timeout=3)


def test_background_engine_loading_and_readiness_endpoints():
  """The port serves immediately; /health flips to 200 once the model loads."""
  cfg = ServerConfig(mock_mode=True, host="127.0.0.1")
  app = create_app(config=cfg)  # No engine passed: loads in a background thread.
  with TestClient(app) as client:
    assert client.get("/healthz").status_code == 200
    ready = False
    for _ in range(100):
      r = client.get("/health")
      if r.status_code == 200:
        ready = True
        break
      assert r.status_code == 503
      assert r.json()["status"] == "loading"
      time.sleep(0.02)
    assert ready
    status = client.get("/api/status").json()
    assert status["ready"] is True
    assert status["stage"] == "ready"
    assert status["error"] is None
    assert status["model_size"] == "mrt2_small"
    assert client.get("/healthz").json()["ready"] is True


def test_engine_load_failure_is_reported(monkeypatch):
  import app.server as server_mod
  import app.streaming as streaming_mod

  def _boom(*_args, **_kwargs):
    raise RuntimeError("no GPU here")

  monkeypatch.setattr(streaming_mod, "create_engine", _boom)
  cfg = ServerConfig(mock_mode=False, host="127.0.0.1")
  with TestClient(server_mod.create_app(config=cfg)) as client:
    for _ in range(100):
      r = client.get("/health")
      if r.status_code == 500:
        break
      time.sleep(0.02)
    assert r.status_code == 500
    assert "no GPU here" in r.json()["error"]
    status = client.get("/api/status").json()
    assert status["ready"] is False and status["stage"] == "failed"
    with client.websocket_connect("/ws") as ws:
      msg = ws.receive_json()
      assert msg["type"] == "error" and msg["message"] == "Model loading"


def test_static_assets_revalidate_and_api_is_not_cached():
  with _make_client() as client:
    assert client.get("/").headers["Cache-Control"] == "no-cache"
    assert client.get("/apps/promptdj-midi/app.js").headers["Cache-Control"] == "no-cache"
    assert client.get("/static/switcher.js").headers["Cache-Control"] == "no-cache"
    assert client.get("/health").headers["Cache-Control"] == "no-store"


def test_empty_prompt_update_keeps_previous_style():
  from app.server import StreamControl, apply_prompt_update

  ctl = StreamControl()
  apply_prompt_update(ctl, {"active": False, "tokens": None})
  assert ctl.conditioning == {"active": False, "tokens": None}
  apply_prompt_update(ctl, {"active": True, "tokens": [1] * 12})
  apply_prompt_update(ctl, {"active": False, "tokens": None})
  assert ctl.conditioning == {"active": True, "tokens": [1] * 12}
  apply_prompt_update(ctl, {"active": True, "tokens": [2] * 12})
  assert ctl.conditioning["tokens"] == [2] * 12


def test_paced_stream_stays_within_lead_of_real_time():
  """A fast engine must not race arbitrarily far ahead of playback."""
  from app.server import ModelRegistry, StreamControl, paced_audio_stream

  cfg = ServerConfig(mock_mode=True, chunk_frames=5, stream_lead_ms=400)
  eng = MockMRT2Engine(cfg)
  ctl = StreamControl(
      playing=True,
      conditioning=eng.encode_prompts([WeightedPrompt("Funk", 1.0)]),
  )

  async def run() -> tuple[float, float]:
    t0 = time.monotonic()
    audio_s = 0.0
    registry = ModelRegistry(cfg, preloaded=eng)
    async for pcm, metrics, _model in paced_audio_stream(registry, cfg, ctl, lambda: False):
      assert len(pcm) == 5 * 1920 * 4
      audio_s += metrics.audio_ms / 1000.0
      if time.monotonic() - t0 >= 1.0:
        break
    return audio_s, time.monotonic() - t0

  audio_s, wall_s = asyncio.run(run())
  # Bursts up to the lead, then paces at real time: audio ~= wall + lead.
  assert audio_s >= wall_s, (audio_s, wall_s)
  assert audio_s <= wall_s + 0.4 + 0.2 + 0.15, (audio_s, wall_s)


def test_client_buffer_report_reanchors_pacing():
  """If the browser reports an empty buffer (clock drift / stall), refill it."""
  from app.server import (
      ModelRegistry,
      StreamControl,
      apply_buffer_report,
      paced_audio_stream,
  )

  cfg = ServerConfig(mock_mode=True, chunk_frames=5, stream_lead_ms=600)
  eng = MockMRT2Engine(cfg)
  ctl = StreamControl(
      playing=True,
      conditioning=eng.encode_prompts([WeightedPrompt("Funk", 1.0)]),
  )
  assert not apply_buffer_report(ctl, "lots")
  assert not apply_buffer_report(ctl, float("nan"))

  async def run() -> tuple[float, float]:
    t0 = time.monotonic()
    audio_s = 0.0
    reported_at = None
    audio_at_report = 0.0
    registry = ModelRegistry(cfg, preloaded=eng)
    async for _pcm, metrics, _model in paced_audio_stream(registry, cfg, ctl, lambda: False):
      audio_s += metrics.audio_ms / 1000.0
      elapsed = time.monotonic() - t0
      if reported_at is None and elapsed >= 0.5:
        # Server believes ~0.6s is buffered; the client says it has nothing.
        assert apply_buffer_report(ctl, 0)
        reported_at, audio_at_report = elapsed, audio_s
      if reported_at is not None and elapsed - reported_at >= 0.15:
        return audio_s - audio_at_report, elapsed - reported_at
    raise AssertionError("stream ended")

  burst_audio, burst_wall = asyncio.run(run())
  # Without the report only ~burst_wall of audio would follow; with it the
  # server immediately regenerates the full lead.
  assert burst_audio >= 0.6, (burst_audio, burst_wall)


def test_paused_websocket_is_disconnected_when_idle():
  """Forgotten/paused tabs must not keep a billed GPU instance alive."""
  with _make_client(idle_disconnect_s=0.3) as client:
    with client.websocket_connect("/ws") as ws:
      assert ws.receive_json()["type"] == "ready"
      ws.send_json({"type": "prompts", "prompts": [{"text": "Funk", "weight": 1.0}]})
      assert ws.receive_json()["type"] == "prompts_ack"
      ws.send_json({"type": "play"})
      assert ws.receive_json() == {"type": "state", "playing": True}
      ws.send_json({"type": "pause"})
      # Drain audio/telemetry until the server announces the idle hang-up.
      idle = None
      for _ in range(200):
        msg = ws.receive()
        if msg.get("text") and '"idle"' in msg["text"]:
          idle = json.loads(msg["text"])
          break
        assert msg["type"] != "websocket.close"
      assert idle == {"type": "idle", "idle_minutes": 0.01}
      closing = ws.receive()
      assert closing["type"] == "websocket.close"
      assert closing["code"] == 4000


def test_playing_websocket_is_not_idle_disconnected():
  with _make_client(idle_disconnect_s=0.2, chunk_frames=2) as client:
    with client.websocket_connect("/ws") as ws:
      ws.receive_json()
      ws.send_json({"type": "prompts", "prompts": [{"text": "Funk", "weight": 1.0}]})
      ws.receive_json()
      ws.send_json({"type": "play"})
      t0 = time.monotonic()
      audio_chunks = 0
      while time.monotonic() - t0 < 0.8:
        msg = ws.receive()
        assert msg["type"] != "websocket.close"
        assert '"idle"' not in (msg.get("text") or "")
        audio_chunks += 1 if msg.get("bytes") else 0
      assert audio_chunks >= 5


def test_http_stream_ends_with_idle_event():
  with _make_client(chunk_frames=2, idle_disconnect_s=0.3) as client:
    sid = client.post("/api/session").json()["session_id"]
    with client.stream("GET", f"/api/stream/{sid}") as resp:
      lines = [json.loads(line) for line in resp.iter_lines() if line]
    assert lines[-1] == {"event": "idle", "idle_minutes": 0.01}


def _two_model_client(**overrides) -> TestClient:
  cfg = ServerConfig(
      mock_mode=True,
      host="127.0.0.1",
      models=("mrt2_small", "mrt2_base"),
      **overrides,
  )
  return TestClient(create_app(config=cfg, engine=MockMRT2Engine(cfg)))


def test_status_lists_selectable_models():
  with _two_model_client() as client:
    status = client.get("/api/status").json()
    assert status["default_model"] == "mrt2_small"
    assert list(status["models"]) == ["mrt2_small", "mrt2_base"]
    assert status["models"]["mrt2_small"]["ready"] is True
    assert status["models"]["mrt2_base"]["ready"] is False
    assert status["models"]["mrt2_base"]["loading"] is False


def test_switch_model_mid_stream_over_websocket():
  """Playback continues on the old model, then switches once the new one loads."""
  with _two_model_client(chunk_frames=2) as client:
    with client.websocket_connect("/ws") as ws:
      ready = ws.receive_json()
      assert set(ready["models"]) == {"mrt2_small", "mrt2_base"}
      ws.send_json({"type": "prompts", "prompts": [{"text": "Funk", "weight": 1.0}]})
      ws.receive_json()
      ws.send_json({"type": "play"})
      ws.receive_json()

      models_seen = []
      requested = False
      for _ in range(400):
        msg = ws.receive()
        text = msg.get("text")
        if not text:
          continue
        data = json.loads(text)
        if data["type"] == "telemetry":
          models_seen.append(data["model"])
          if not requested:
            ws.send_json({"type": "model", "model": "mrt2_base"})
            requested = True
          elif data["model"] == "mrt2_base":
            break
        elif data["type"] == "model":
          assert data["requested"] == "mrt2_base"
      assert models_seen[0] == "mrt2_small"
      assert models_seen[-1] == "mrt2_base"
    status = client.get("/api/status").json()
    assert status["models"]["mrt2_base"]["ready"] is True


def test_unavailable_model_is_rejected():
  with _make_client() as client:  # Single-model server.
    with client.websocket_connect("/ws") as ws:
      ws.receive_json()
      ws.send_json({"type": "model", "model": "mrt2_base"})
      err = ws.receive_json()
      assert err["type"] == "error" and "not available" in err["message"]
    sid = client.post("/api/session").json()["session_id"]
    r = client.post(f"/api/session/{sid}/control", json={"type": "model", "model": "nope"})
    assert r.status_code == 400


def test_models_env_parsing(monkeypatch):
  monkeypatch.setenv("MRT_MODEL_SIZE", "mrt2_small")
  monkeypatch.setenv("MRT_MODELS", "mrt2_base, mrt2_small,mrt2_base")
  cfg = ServerConfig.from_env()
  assert cfg.selectable_models == ("mrt2_small", "mrt2_base")
  monkeypatch.setenv("MRT_MODELS", "mrt2_huge")
  with pytest.raises(ValueError):
    ServerConfig.from_env()
  monkeypatch.delenv("MRT_MODELS")
  assert ServerConfig.from_env().selectable_models == ("mrt2_small",)


def test_request_bodies_are_capped():
  with _make_client() as client:
    huge = json.dumps({"model": "mrt2_small", "pad": "x" * 100_000})
    r = client.post("/api/model", content=huge, headers={"Content-Type": "application/json"})
    assert r.status_code == 413
    r = client.post("/api/model", content="{not json", headers={"Content-Type": "application/json"})
    assert r.status_code == 400
    r = client.post("/api/model", json={"model": "mrt2_small"})
    assert r.status_code == 200


def test_api_keys_stay_out_of_logs():
  import logging  # pylint: disable=import-outside-toplevel
  from uvicorn.logging import AccessFormatter  # pylint: disable=import-outside-toplevel
  from app.server import RedactSecretsFilter, uvicorn_log_config  # pylint: disable=import-outside-toplevel

  redact = RedactSecretsFilter()
  # Uvicorn's WebSocket line: browsers can only send their key in the URL.
  ws = logging.LogRecord("uvicorn.error", logging.INFO, __file__, 1, '%s - "WebSocket %s" [accepted]',
                         ("1.2.3.4:5", "/ws/x?key=s3cret-key&model=m"), None)
  assert redact.filter(ws)
  assert "s3cret" not in ws.getMessage() and "?key=REDACTED&model=m" in ws.getMessage()
  # Access lines keep the argument shape uvicorn's formatter unpacks.
  access = logging.LogRecord("uvicorn.access", logging.INFO, __file__, 1, '%s - "%s %s HTTP/%s" %d',
                             ("1.2.3.4:5", "GET", "/api/status?access_token=s3cret-key", "1.1", 200), None)
  redact.filter(access)
  line = AccessFormatter('%(client_addr)s - "%(request_line)s" %(status_code)s').format(access)
  assert "s3cret" not in line and "access_token=REDACTED" in line
  assert all("redact_secrets" in h["filters"] for h in uvicorn_log_config()["handlers"].values())
