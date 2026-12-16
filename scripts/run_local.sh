#!/usr/bin/env bash
# One-click local Prompt DJ powered by Magenta RealTime 2 (no cloud needed).
#
#   ./scripts/run_local.sh            # auto-detects your machine
#   ./scripts/run_local.sh --mock     # UI only, synthetic audio (any computer)
#
# - Apple Silicon Mac (M1 or newer): runs natively on the Mac's GPU with MLX
#   (the published .mlxfn model exports; fast to download, load and run).
#   Needs `uv` (https://docs.astral.sh/uv/, e.g. `brew install uv`) or Python 3.12+.
# - Linux / Windows (WSL2) with an NVIDIA GPU: builds and runs the same Docker
#   image as Cloud Run. Needs Docker + the NVIDIA Container Toolkit.
#
# Then open http://127.0.0.1:8080 (the script opens it for you) and pick an app
# (PromptDJ, PromptDJ MIDI, Kaoss, Snake). Each has a model picker at the bottom left.
#
# Optional environment variables:
#   MRT_MODEL_SIZE  Model loaded at startup: mrt2_small (default) | mrt2_base
#   MRT_MODELS      Models offered in the app (default "mrt2_small,mrt2_base";
#                   others download/load the first time you pick them)
#   PORT            Local port (default 8080)
#   MAGENTA_HOME    Where weights are cached (default ~/Documents/Magenta/self_hosted_lyria_rt)
#   MRT_BACKEND     Force "mlx" or "docker" instead of auto-detecting
#   NO_BROWSER=1    Don't open a browser tab

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

MODEL_SIZE="${MRT_MODEL_SIZE:-mrt2_small}"
MODELS="${MRT_MODELS:-mrt2_small,mrt2_base}"
PORT="${PORT:-8080}"
URL="http://127.0.0.1:${PORT}"
MOCK=0
[[ "${1:-}" == "--mock" ]] && MOCK=1

die() { echo "Error: $*" >&2; exit 1; }
say() { printf '\033[1m%s\033[0m\n' "$*"; }

open_browser_when_ready() {
  [[ "${NO_BROWSER:-0}" == "1" ]] && return
  (
    for _ in $(seq 1 900); do
      if curl -fs "${URL}/healthz" >/dev/null 2>&1; then
        if command -v open >/dev/null 2>&1; then open "${URL}"
        elif command -v xdg-open >/dev/null 2>&1; then xdg-open "${URL}" >/dev/null 2>&1
        elif command -v wslview >/dev/null 2>&1; then wslview "${URL}"
        fi
        exit 0
      fi
      sleep 1
    done
  ) &
}

# Creates/updates a virtualenv at $1 with the given pip requirements.
make_venv() {
  local venv="$1"; shift
  if command -v uv >/dev/null 2>&1; then
    [[ -x "${venv}/bin/python" ]] || uv venv --quiet --python 3.12 "${venv}"
    uv pip install --quiet --python "${venv}/bin/python" "$@"
  else
    local py=""
    for cand in python3.13 python3.12 python3; do
      if command -v "${cand}" >/dev/null 2>&1 && "${cand}" -c 'import sys; sys.exit(sys.version_info < (3, 12))'; then
        py="${cand}"; break
      fi
    done
    [[ -n "${py}" ]] || die "Need Python 3.12+ or uv. Install uv with: brew install uv  (or see https://docs.astral.sh/uv/)"
    [[ -x "${venv}/bin/python" ]] || "${py}" -m venv "${venv}"
    "${venv}/bin/python" -m pip install --quiet --upgrade pip
    "${venv}/bin/python" -m pip install --quiet "$@"
  fi
}

SERVER_DEPS=("fastapi>=0.115.0" "uvicorn[standard]>=0.32.0" "websockets>=14.0" "numpy>=1.26.0")

run_mock() {
  say "Starting Prompt DJ in mock mode (synthetic audio, no model) at ${URL}"
  make_venv .venv-local-mock "${SERVER_DEPS[@]}"
  open_browser_when_ready
  MRT_MOCK=1 MRT_MODELS="${MODELS}" MRT_IDLE_DISCONNECT_MIN=0 \
    exec .venv-local-mock/bin/python -m app.server --host 127.0.0.1 --port "${PORT}"
}

run_mlx() {
  say "Apple Silicon detected: running Magenta RealTime 2 on the Mac GPU (MLX)."
  # The weights folder was renamed with the repo; move old downloads over once.
  local old_home="${HOME}/Documents/Magenta/lyria_rt_migration"
  local new_home="${HOME}/Documents/Magenta/self_hosted_lyria_rt"
  if [[ -z "${MAGENTA_HOME:-}" && -d "${old_home}" && ! -e "${new_home}" ]]; then
    mv "${old_home}" "${new_home}" && say "Moved cached weights to ${new_home}."
  fi
  say "First run installs dependencies and downloads about 1 GB of weights for ${MODEL_SIZE}."
  make_venv .venv-local-mlx "${SERVER_DEPS[@]}" "magenta-rt[mlx]>=3.0.0" "huggingface_hub>=0.27.0"
  open_browser_when_ready
  say "Loading the model (watch progress here or in the browser) -> ${URL}"
  MRT_BACKEND=mlx MRT_MODEL_SIZE="${MODEL_SIZE}" MRT_MODELS="${MODELS}" \
    MRT_IDLE_DISCONNECT_MIN=0 MAGENTA_HOME="${MAGENTA_HOME:-${HOME}/Documents/Magenta/self_hosted_lyria_rt}" \
    exec .venv-local-mlx/bin/python -m app.server --host 127.0.0.1 --port "${PORT}"
}

run_docker() {
  command -v docker >/dev/null 2>&1 || die "Docker not found. Install Docker and the NVIDIA Container Toolkit:
  https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html"
  if ! command -v nvidia-smi >/dev/null 2>&1 || ! nvidia-smi >/dev/null 2>&1; then
    die "No NVIDIA GPU found (nvidia-smi failed). Use the Cloud Run deploy instead, or try: $0 --mock"
  fi
  local tag="mrt2-prompt-dj:local"
  say "NVIDIA GPU detected: building the Docker image (first build downloads several GB)..."
  docker build -t "${tag}" \
    --build-arg MRT_MODEL_SIZE="${MODEL_SIZE}" \
    --build-arg MRT_MODELS="${MODELS//,/;}" \
    "${REPO_ROOT}"
  open_browser_when_ready
  say "Starting ${tag} -> ${URL}"
  exec docker run --rm -it --gpus all \
    -p "127.0.0.1:${PORT}:8080" \
    -e MRT_IDLE_DISCONNECT_MIN=0 \
    -v mrt2-jax-cache:/app/cache/jax_cache \
    "${tag}"
}

[[ -f app/server.py ]] || die "Run this from the self-hosted-lyria-rt repository."

if [[ "${MOCK}" == "1" ]]; then
  run_mock
fi

case "${MRT_BACKEND:-auto}" in
  mlx) run_mlx ;;
  docker) run_docker ;;
  auto)
    if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "arm64" ]]; then
      run_mlx
    elif [[ "$(uname -s)" == "Darwin" ]]; then
      die "Intel Macs can't run Magenta RealTime 2 in real time. Deploy to Cloud Run (see README) or try: $0 --mock"
    else
      run_docker
    fi
    ;;
  *) die "MRT_BACKEND must be mlx or docker (got '${MRT_BACKEND}')." ;;
esac
