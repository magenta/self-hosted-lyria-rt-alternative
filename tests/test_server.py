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
from app.engine import MockMRT2Engine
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


def test_http_fallback_streaming_for_colab_iframes():
  with _make_client(chunk_frames=2, allow_iframe=True) as client:
    r_home = client.get("/")
    assert "colab.research.google.com" in r_home.headers["Content-Security-Policy"]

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
