#!/usr/bin/env bash
# One-click Modal deploy wrapper for Magenta RealTime 2 Prompt DJ.
#
# Usage:
#   ./deploy/modal/deploy.sh                                # mrt2_small on L4
#   MRT_MODEL_SIZE=mrt2_base ./deploy/modal/deploy.sh       # mrt2_base on L4
#   MRT_MODEL_SIZE=mrt2_small MRT_GPU=T4 ./deploy/modal/deploy.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export MRT_MODEL_SIZE="${MRT_MODEL_SIZE:-mrt2_small}"
export MRT_GPU="${MRT_GPU:-L4}"

echo "=== Deploying Magenta RealTime 2 Prompt DJ to Modal ==="
echo "  Model: ${MRT_MODEL_SIZE}"
echo "  GPU:   ${MRT_GPU} (scale-to-zero, covered by Modal's \$30/mo free tier)"
echo ""

if command -v modal >/dev/null 2>&1; then
  MODAL_CMD=(modal)
elif command -v uvx >/dev/null 2>&1; then
  MODAL_CMD=(uvx modal)
else
  echo "Installing modal CLI via pip..."
  python3 -m pip install -q modal
  MODAL_CMD=(python3 -m modal)
fi

if [[ ! -f "${HOME}/.modal.toml" && -z "${MODAL_TOKEN_ID:-}" ]]; then
  echo "No Modal credentials found. Opening browser login..."
  "${MODAL_CMD[@]}" setup
fi

cd "${REPO_ROOT}"
"${MODAL_CMD[@]}" deploy deploy/modal/modal_app.py
