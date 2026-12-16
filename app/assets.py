"""Minimal, verified asset downloader for Magenta RealTime 2 (MRT2)."""

from __future__ import annotations

import logging
import os
from pathlib import Path
import urllib.request

from app.config import VALID_DOWNLOAD_SOURCES, VALID_MODEL_SIZES

logger = logging.getLogger(__name__)

_GCS_BASE_URL = "https://storage.googleapis.com/magenta-rt-public/magenta-rt-2"
_HF_REPO_ID = "google/magenta-realtime-2"
_HF_REVISION = "mrt2-2.1.0"

# Exact allow-list of MusicCoCa assets required for text-prompt Prompt DJ.
_MUSICCOCA_FILES: tuple[str, ...] = (
    "resources/musiccoca/spm.model",
    "resources/musiccoca/text_encoder.tflite",
    "resources/musiccoca/mapper.tflite",
    "resources/musiccoca/pretrained_vector_quantizer.tflite",
)

# Exact allow-list of MRT2 safetensors checkpoints.
_CHECKPOINT_FILES: dict[str, str] = {
    "mrt2_small": "checkpoints/mrt2_small.safetensors",
    "mrt2_base": "checkpoints/mrt2_base.safetensors",
}


def _safe_dest(root: Path, rel_path: str) -> Path:
  """Resolve destination strictly inside root (blocks path traversal)."""
  resolved_root = root.resolve()
  dest = (resolved_root / rel_path).resolve()
  if not str(dest).startswith(str(resolved_root) + os.sep):
    raise ValueError(f"Path escapes assets root: {rel_path!r}")
  return dest


def _download_gcs_file(rel_path: str, dest: Path) -> None:
  url = f"{_GCS_BASE_URL}/{rel_path}"
  dest.parent.mkdir(parents=True, exist_ok=True)
  tmp = dest.with_suffix(dest.suffix + ".tmp")
  logger.info("Downloading %s from GCS -> %s", rel_path, dest)
  req = urllib.request.Request(
      url, headers={"User-Agent": "self-hosted-lyria-rt-alternative/0.1"}
  )
  try:
    with urllib.request.urlopen(req, timeout=120) as resp, open(tmp, "wb") as f:
      total = int(resp.headers.get("Content-Length", "0") or "0")
      written = 0
      last_pct = -1
      while True:
        chunk = resp.read(1024 * 1024)
        if not chunk:
          break
        f.write(chunk)
        written += len(chunk)
        if total > 0:
          pct = int((written / total) * 100)
          if pct // 20 != last_pct // 20:
            last_pct = pct
            logger.info(
                "  %s: %d%% (%.1f / %.1f MB)",
                rel_path,
                pct,
                written / 1e6,
                total / 1e6,
            )
    if written == 0:
      raise RuntimeError(f"Downloaded empty file from {url}")
    tmp.replace(dest)
  except Exception:
    if tmp.exists():
      tmp.unlink(missing_ok=True)
    raise


def _download_hf_file(rel_path: str, root: Path) -> None:
  import huggingface_hub  # pylint: disable=import-outside-toplevel

  logger.info("Downloading %s from Hugging Face -> %s", rel_path, root)
  huggingface_hub.hf_hub_download(
      repo_id=_HF_REPO_ID,
      filename=rel_path,
      revision=_HF_REVISION,
      local_dir=str(root),
      token=os.environ.get("HF_TOKEN") or None,
  )


def ensure_mrt2_assets(
    assets_root: Path,
    model_size: str,
    source: str = "gcs",
) -> Path:
  """Ensure MusicCoCa text assets and the requested MRT2 checkpoint exist locally.

  Args:
    assets_root: Directory corresponding to `MAGENTA_HOME/magenta-rt-v3`.
    model_size: One of `mrt2_small` or `mrt2_base`.
    source: Primary download mirror (`gcs` or `hf`). Automatically falls back to
      the other source if the primary fails.

  Returns:
    Path to the verified local checkpoint `.safetensors` file.
  """
  if model_size not in VALID_MODEL_SIZES:
    raise ValueError(f"Unsupported model_size={model_size!r}")
  if source not in VALID_DOWNLOAD_SOURCES:
    raise ValueError(f"Unsupported source={source!r}")

  assets_root.mkdir(parents=True, exist_ok=True)
  required_files = list(_MUSICCOCA_FILES) + [_CHECKPOINT_FILES[model_size]]
  fallback_source = "hf" if source == "gcs" else "gcs"

  for rel_path in required_files:
    dest = _safe_dest(assets_root, rel_path)
    if dest.exists() and dest.stat().st_size > 0:
      logger.info("Asset cached: %s (%.1f MB)", rel_path, dest.stat().st_size / 1e6)
      continue
    try:
      if source == "gcs":
        _download_gcs_file(rel_path, dest)
      else:
        _download_hf_file(rel_path, assets_root)
    except Exception as primary_err:  # pylint: disable=broad-exception-caught
      logger.warning(
          "Primary download (%s) failed for %s: %s. Trying %s...",
          source,
          rel_path,
          primary_err,
          fallback_source,
      )
      if fallback_source == "gcs":
        _download_gcs_file(rel_path, dest)
      else:
        _download_hf_file(rel_path, assets_root)

  return _safe_dest(assets_root, _CHECKPOINT_FILES[model_size])
