#!/usr/bin/env bash
# One-click Google Cloud Run (NVIDIA L4, scale-to-zero) deployment script.
#
# Usage:
#   ./deploy/cloudrun/deploy.sh                       # deploys mrt2_small on L4
#   MRT_MODEL_SIZE=mrt2_base ./deploy/cloudrun/deploy.sh
#   GCP_PROJECT=my-proj GCP_REGION=us-central1 ./deploy/cloudrun/deploy.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${CLOUDRUN_SERVICE:-mrt2-prompt-dj}"
MODEL_SIZE="${MRT_MODEL_SIZE:-mrt2_small}"
ACCESS_TOKEN="${APP_ACCESS_TOKEN:-}"
PREFETCH_WEIGHTS="${PREFETCH_WEIGHTS:-1}"

if [[ -z "${PROJECT}" || "${PROJECT}" == "(unset)" ]]; then
  echo "Error: Set GCP_PROJECT=<your-project-id> or run 'gcloud config set project <id>'." >&2
  exit 1
fi

if [[ "${MODEL_SIZE}" != "mrt2_small" && "${MODEL_SIZE}" != "mrt2_base" ]]; then
  echo "Error: MRT_MODEL_SIZE must be 'mrt2_small' or 'mrt2_base' (got '${MODEL_SIZE}')." >&2
  exit 1
fi

# mrt2_base benefits from 32Gi host RAM during safetensors load/XLA compile.
if [[ "${MODEL_SIZE}" == "mrt2_base" ]]; then
  MEMORY="${CLOUDRUN_MEMORY:-32Gi}"
  CPU="${CLOUDRUN_CPU:-8}"
else
  MEMORY="${CLOUDRUN_MEMORY:-24Gi}"
  CPU="${CLOUDRUN_CPU:-4}"
fi

IMAGE_REPO="prompt-dj"
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT}/${IMAGE_REPO}/${SERVICE}:${MODEL_SIZE}"

echo "=== Deploying Magenta RealTime 2 Prompt DJ to Cloud Run (L4 GPU) ==="
echo "  Project:    ${PROJECT}"
echo "  Region:     ${REGION}"
echo "  Service:    ${SERVICE}"
echo "  Model:      ${MODEL_SIZE}"
echo "  Resources:  1x NVIDIA L4, ${CPU} vCPU, ${MEMORY} RAM (scale-to-zero)"
echo ""

echo "[1/4] Enabling required Google Cloud APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  --project="${PROJECT}" --quiet

echo "[2/4] Ensuring Artifact Registry repository '${IMAGE_REPO}' exists..."
if ! gcloud artifacts repositories describe "${IMAGE_REPO}" \
    --location="${REGION}" --project="${PROJECT}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${IMAGE_REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --project="${PROJECT}" \
    --description="Magenta RealTime 2 Prompt DJ images"
fi

echo "[3/4] Building container image via Cloud Build (no local Docker required)..."
gcloud builds submit "${REPO_ROOT}" \
  --project="${PROJECT}" \
  --region="${REGION}" \
  --config=/dev/stdin <<EOF
steps:
  - name: 'gcr.io/cloud-builders/docker'
    args:
      - 'build'
      - '--build-arg'
      - 'MRT_MODEL_SIZE=${MODEL_SIZE}'
      - '--build-arg'
      - 'PREFETCH_WEIGHTS=${PREFETCH_WEIGHTS}'
      - '-t'
      - '${IMAGE_URI}'
      - '.'
images:
  - '${IMAGE_URI}'
options:
  machineType: 'E2_HIGHCPU_8'
EOF

ENV_VARS="MRT_MODEL_SIZE=${MODEL_SIZE},MRT_CHUNK_FRAMES=5,MRT_DTYPE=auto,MRT_CAST_PARAMS=1,MAX_CONCURRENT_STREAMS=1"
if [[ -n "${ACCESS_TOKEN}" ]]; then
  ENV_VARS="${ENV_VARS},APP_ACCESS_TOKEN=${ACCESS_TOKEN}"
fi

echo "[4/4] Deploying to Cloud Run (NVIDIA L4, scale-to-zero, WebSockets enabled)..."
# Note: --concurrency=16 lets one container serve static assets + /api/status +
# 1 WebSocket stream (enforced by MAX_CONCURRENT_STREAMS=1 in FastAPI) without
# accidentally spawning a second GPU container while the browser loads the page.
gcloud run deploy "${SERVICE}" \
  --project="${PROJECT}" \
  --region="${REGION}" \
  --image="${IMAGE_URI}" \
  --gpu=1 \
  --gpu-type=nvidia-l4 \
  --no-gpu-zonal-redundancy \
  --cpu="${CPU}" \
  --memory="${MEMORY}" \
  --min-instances=0 \
  --max-instances=3 \
  --concurrency=16 \
  --timeout=3600 \
  --port=8080 \
  --set-env-vars="${ENV_VARS}" \
  --allow-unauthenticated

SERVICE_URL="$(gcloud run services describe "${SERVICE}" \
  --project="${PROJECT}" --region="${REGION}" --format='value(status.url)')"

echo ""
echo "=== Deployment Complete ==="
echo "Prompt DJ URL: ${SERVICE_URL}"
echo ""
echo "Verify real-time streaming from your terminal:"
echo "  python3 scripts/test_realtime_stream.py --url ${SERVICE_URL}"
