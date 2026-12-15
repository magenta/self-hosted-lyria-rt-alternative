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
