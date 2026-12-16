"""Unit tests for MRT2 configuration, prompt blending, and streaming engine."""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
import pytest

from app.assets import _safe_dest
from app.config import ServerConfig
from app.engine import (
    MockMRT2Engine,
    SAMPLES_PER_FRAME,
    StyleCache,
    WeightedPrompt,
    blend_style_embeddings,
    sanitize_prompts,
)


def test_sanitize_prompts_clamps_and_filters():
  cleaned = sanitize_prompts([
      {"text": "  Bossa   Nova  ", "weight": 3.5},
      {"text": "Zero weight", "weight": 0.0},
      {"text": "   ", "weight": 1.0},
      {"text": "Jazz", "weight": -1.0},
  ])
  assert cleaned == [WeightedPrompt(text="Bossa Nova", weight=2.0)]


def test_sanitize_prompts_rejects_bad_inputs():
  with pytest.raises(ValueError):
    sanitize_prompts("not a list")  # type: ignore[arg-type]
  with pytest.raises(ValueError):
    sanitize_prompts([{"text": "x", "weight": math.nan}])
  with pytest.raises(ValueError):
    sanitize_prompts([{"text": "x", "weight": 1.0}] * 20)


def test_blend_style_embeddings_weighted_l2_normalized():
  v1 = np.array([1.0, 0.0, 0.0], dtype=np.float32)
  v2 = np.array([0.0, 1.0, 0.0], dtype=np.float32)
  blended = blend_style_embeddings([(v1, 3.0), (v2, 1.0)])
  assert blended is not None
  np.testing.assert_allclose(np.linalg.norm(blended), 1.0, atol=1e-5)
  assert blended[0] > blended[1] * 2.5


def test_style_cache_deduplicates_and_evicts():
  calls = []

  def fake_embed(text: str) -> np.ndarray:
    calls.append(text)
    return np.ones(8, dtype=np.float32)

  cache = StyleCache(fake_embed, max_entries=2)
  cache.get_embedding("Jazz")
  cache.get_embedding("  jazz ")
  assert len(calls) == 1
  cache.get_embedding("Techno")
  cache.get_embedding("Ambient")  # Evicts "jazz"
  cache.get_embedding("Jazz")
  assert len(calls) == 4


def test_mock_engine_streams_realtime_stereo_pcm16():
  cfg = ServerConfig(model_size="mrt2_small", chunk_frames=5, mock_mode=True)
  eng = MockMRT2Engine(cfg)
  state = eng.init_state()
  cond = eng.encode_prompts([WeightedPrompt("Disco funk", 1.0)])

  pcm_bytes, state, metrics = eng.generate_chunk_pcm16(state, cond)
  expected_bytes = 5 * SAMPLES_PER_FRAME * 2 * 2  # 5 frames * 1920 * stereo * int16
  assert len(pcm_bytes) == expected_bytes
  assert metrics.rtf < 1.0
  samples = np.frombuffer(pcm_bytes, dtype="<i2")
  assert np.sqrt(np.mean((samples / 32768.0) ** 2)) > 0.01


def test_assets_safe_dest_blocks_traversal(tmp_path: Path):
  ok = _safe_dest(tmp_path, "checkpoints/mrt2_small.safetensors")
  assert str(ok).startswith(str(tmp_path.resolve()))
  with pytest.raises(ValueError):
    _safe_dest(tmp_path, "../../etc/passwd")
  with pytest.raises(ValueError):
    _safe_dest(tmp_path, "/tmp/escape.bin")


def test_backend_resolution(monkeypatch):
  from app import engine as engine_mod  # pylint: disable=import-outside-toplevel

  monkeypatch.setenv("MRT_BACKEND", "jax")
  assert engine_mod.resolve_backend() == "jax"
  monkeypatch.setenv("MRT_BACKEND", "mlx")
  assert engine_mod.resolve_backend() == "mlx"
  monkeypatch.setenv("MRT_BACKEND", "auto")
  monkeypatch.setattr(engine_mod, "_mlx_available", lambda: False)
  assert engine_mod.resolve_backend() == "jax"
  monkeypatch.setattr(engine_mod, "_mlx_available", lambda: True)
  assert engine_mod.resolve_backend() == "mlx"
  monkeypatch.setenv("MRT_BACKEND", "tpu")
  with pytest.raises(ValueError):
    engine_mod.resolve_backend()


def test_mlx_engine_conditioning_and_int16_conversion():
  """MRT2MlxEngine._generate against a fake MagentaRTSystem (no MLX needed)."""
  import concurrent.futures  # pylint: disable=import-outside-toplevel
  from types import SimpleNamespace  # pylint: disable=import-outside-toplevel

  from app.engine import DRUM_TOKENS_KEY, MRT2MlxEngine  # pylint: disable=import-outside-toplevel

  calls = []

  class FakeSystem:

    def generate(self, conditioning, cfg_scales, temperature, top_k, frames, state):
      calls.append(dict(conditioning=conditioning, cfg_scales=cfg_scales,
                        temperature=temperature, top_k=top_k, frames=frames, state=state))
      n = frames * SAMPLES_PER_FRAME
      ramp = np.linspace(-32768, 32767, n * 2).round().reshape(n, 2) / 32768.0
      return SimpleNamespace(samples=ramp.astype(np.float32)), {"step": (state or {}).get("step", 0) + 1}

  eng = object.__new__(MRT2MlxEngine)
  eng.config = ServerConfig(mock_mode=True)
  eng._system = FakeSystem()  # pylint: disable=protected-access
  eng._musiccoca_key = "musiccoca_tokens"  # pylint: disable=protected-access
  eng._token_counts = {"musiccoca_tokens": 6, DRUM_TOKENS_KEY: 1}  # pylint: disable=protected-access
  eng._worker = concurrent.futures.ThreadPoolExecutor(max_workers=1)  # pylint: disable=protected-access

  pcm, state, metrics = eng.generate_chunk_pcm16(
      None, {"active": True, "tokens": [1, 2, 3, 4]}, frames=2,
      sampling={"temperature": 1.1, "top_k": 50, "cfg_musiccoca": 4.0, "drums": 0},
  )
  samples = np.frombuffer(pcm, dtype="<i2").reshape(-1, 2)
  assert samples.shape == (2 * SAMPLES_PER_FRAME, 2)
  assert samples.min() == -32768 and samples.max() == 32767  # Exact int16 round trip.
  assert state == {"step": 1} and metrics.frames == 2
  assert calls[-1]["conditioning"] == {"musiccoca_tokens": [1, 2, 3, 4, -1, -1], DRUM_TOKENS_KEY: [0]}
  assert calls[-1]["cfg_scales"] == {"musiccoca": 4.0}
  assert (calls[-1]["temperature"], calls[-1]["top_k"]) == (1.1, 50)

  eng.generate_chunk_pcm16(state, {"active": True, "tokens": list(range(9))}, frames=1)
  assert calls[-1]["conditioning"] == {"musiccoca_tokens": [0, 1, 2, 3, 4, 5]}
  assert calls[-1]["cfg_scales"] is None and calls[-1]["temperature"] is None
  silence, _, _ = eng.generate_chunk_pcm16(state, {"active": False}, frames=1)
  assert not any(silence) and len(calls) == 2


def test_mlx_mode_and_mlxfn_assets(monkeypatch, tmp_path):
  from app import assets  # pylint: disable=import-outside-toplevel
  from app import engine as engine_mod  # pylint: disable=import-outside-toplevel

  monkeypatch.delenv("MRT_MLX_MODE", raising=False)
  assert engine_mod.resolve_mlx_mode() == "auto"
  monkeypatch.setenv("MRT_MLX_MODE", "python")
  assert engine_mod.resolve_mlx_mode() == "python"
  monkeypatch.setenv("MRT_MLX_MODE", "jit")
  with pytest.raises(ValueError):
    engine_mod.resolve_mlx_mode()

  assert engine_mod.mlxfn_files("mrt2_small") == (
      "models/mrt2_small/mrt2_small.mlxfn",
      "models/mrt2_small/mrt2_small_state.safetensors",
  )
  fetched = []

  def fake_download(rel_path, dest):
    fetched.append(rel_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(b"x")

  monkeypatch.setattr(assets, "_download_gcs_file", fake_download)
  cached = tmp_path / "resources" / "musiccoca" / "spm.model"
  cached.parent.mkdir(parents=True)
  cached.write_bytes(b"cached")
  engine_mod.ensure_mlxfn_assets(tmp_path, "mrt2_small")
  assert "resources/musiccoca/spm.model" not in fetched  # Already there.
  assert "models/mrt2_small/mrt2_small.mlxfn" in fetched
  assert not any("checkpoints/" in f for f in fetched)  # No JAX checkpoint needed.
