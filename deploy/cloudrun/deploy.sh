#!/usr/bin/env bash
# One-click Google Cloud Run deployment of Prompt DJ powered by Magenta RealTime 2
# (NVIDIA L4 GPU, scale-to-zero). Works from Cloud Shell or any machine with
# gcloud; no local Docker needed (images are built remotely by Cloud Build).
#
# Usage:
#   ./deploy/cloudrun/deploy.sh                          # mrt2_small, public URL
#   GCP_PROJECT=my-proj ./deploy/cloudrun/deploy.sh
#   MRT_MODEL_SIZE=mrt2_base ./deploy/cloudrun/deploy.sh
#   ACCESS_MODE=iap ./deploy/cloudrun/deploy.sh          # Google sign-in (IAP)
#   ACCESS_MODE=private ./deploy/cloudrun/deploy.sh      # IAM only; use `gcloud run services proxy`
#
# Optional environment variables:
#   GCP_PROJECT       Project ID (default: `gcloud config get-value project`)
#   GCP_REGION        Region with Cloud Run L4 GPUs (default: us-central1)
#   CLOUDRUN_SERVICE  Service name (default: mrt2-prompt-dj)
#   MRT_MODEL_SIZE    mrt2_small (default, 230M) | mrt2_base (2.4B): loads at startup
#   MRT_MODELS        Models listeners can pick in the app (default:
#                     "mrt2_small,mrt2_base"; others load on first use, ~1-2 min).
#                     Set to just your MRT_MODEL_SIZE for a ~10 GB smaller image.
#   ACCESS_MODE       public (default) | iap | private
#   IAP_MEMBERS       Comma-separated IAM members allowed through IAP
#                     (default: the active gcloud account), e.g. "domain:example.com"
#   APP_ACCESS_TOKEN  Optional shared bearer token enforced by the app itself
#   MIN_INSTANCES     Warm instances to keep (default: 0 = scale to zero, $0 idle)
#   MAX_INSTANCES     Max GPU instances (default: 1; each serves one live stream)
#   MAX_CONCURRENT_STREAMS  Live streams one GPU may serve at once (default: 1;
#                     mrt2_small has headroom for ~3 on an L4)
#   IDLE_DISCONNECT_MIN  Hang up on a paused browser tab after N minutes (default: 5)
#                     so an idle instance can scale to zero (an open connection
#                     keeps it alive, and GPU instances are billed while alive).
#   SMOKE_TEST        1 = run the real model on CPU in Cloud Build before deploying
#                     (default: 1 for mrt2_small, 0 for mrt2_base)
#   SKIP_BUILD        1 = redeploy the last built image without rebuilding
#   EXTRA_ENV_VARS    Extra container env vars, e.g. "MRT_STREAM_LEAD_MS=1500"

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT="${GCP_PROJECT:-${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${CLOUDRUN_SERVICE:-mrt2-prompt-dj}"
MODEL_SIZE="${MRT_MODEL_SIZE:-mrt2_small}"
MODELS="${MRT_MODELS:-mrt2_small,mrt2_base}"
ACCESS_MODE="${ACCESS_MODE:-public}"
ACCESS_TOKEN="${APP_ACCESS_TOKEN:-}"
PREFETCH_WEIGHTS="${PREFETCH_WEIGHTS:-1}"
MIN_INSTANCES="${MIN_INSTANCES:-0}"
MAX_INSTANCES="${MAX_INSTANCES:-1}"
MAX_CONCURRENT_STREAMS="${MAX_CONCURRENT_STREAMS:-1}"
IDLE_DISCONNECT_MIN="${IDLE_DISCONNECT_MIN:-5}"
SKIP_BUILD="${SKIP_BUILD:-0}"
EXTRA_ENV_VARS="${EXTRA_ENV_VARS:-}"

die() { echo "Error: $*" >&2; exit 1; }

if ! command -v gcloud >/dev/null 2>&1; then
  die "gcloud CLI not found. Run this from Google Cloud Shell or install https://cloud.google.com/sdk"
fi
if [[ -z "${PROJECT}" || "${PROJECT}" == "(unset)" ]]; then
  die "Set GCP_PROJECT=<your-project-id> or run 'gcloud config set project <id>'."
fi
case "${MODEL_SIZE}" in
  mrt2_small|mrt2_base) ;;
  *) die "MRT_MODEL_SIZE must be 'mrt2_small' or 'mrt2_base' (got '${MODEL_SIZE}')." ;;
esac
# Selectable models: the startup model first, then the others (deduplicated).
EXTRA_MODELS=()
for m in $(echo "${MODELS}" | tr ',;+' '   '); do
  case "${m}" in
    mrt2_small|mrt2_base) ;;
    *) die "MRT_MODELS entries must be 'mrt2_small' or 'mrt2_base' (got '${m}')." ;;
  esac
  [[ "${m}" == "${MODEL_SIZE}" ]] && continue
  [[ " ${EXTRA_MODELS[*]-} " == *" ${m} "* ]] && continue
  EXTRA_MODELS+=("${m}")
done
MODEL_LIST="${MODEL_SIZE}"
for m in ${EXTRA_MODELS[@]+"${EXTRA_MODELS[@]}"}; do MODEL_LIST="${MODEL_LIST};${m}"; done
case "${ACCESS_MODE}" in
  public|iap|private) ;;
  *) die "ACCESS_MODE must be 'public', 'iap', or 'private' (got '${ACCESS_MODE}')." ;;
esac

# Cloud Run GPUs need >= 4 vCPU / 16 GiB. mrt2_base needs more host RAM to load.
if [[ "${MODEL_SIZE}" == "mrt2_base" ]]; then
  MEMORY="${CLOUDRUN_MEMORY:-32Gi}"
  CPU="${CLOUDRUN_CPU:-8}"
  SMOKE_TEST="${SMOKE_TEST:-0}"
else
  MEMORY="${CLOUDRUN_MEMORY:-16Gi}"
  CPU="${CLOUDRUN_CPU:-4}"
  SMOKE_TEST="${SMOKE_TEST:-1}"
fi

IMAGE_REPO="prompt-dj"
IMAGE_BASE="${REGION}-docker.pkg.dev/${PROJECT}/${IMAGE_REPO}/${SERVICE}"
IMAGE_TAG="${MODEL_SIZE}"
for m in ${EXTRA_MODELS[@]+"${EXTRA_MODELS[@]}"}; do IMAGE_TAG="${IMAGE_TAG}-with-${m}"; done
IMAGE_URI="${IMAGE_BASE}:${IMAGE_TAG}"
# Reuse the CUDA/JAX layers of the single-model image when adding models.
CACHE_IMAGE="${IMAGE_BASE}:${MODEL_SIZE}"
# The slow part of the image (dependencies + weights) is built once per
# dependency/model set and tagged by a hash of everything that goes into it.
sha256_stdin() { if command -v sha256sum >/dev/null 2>&1; then sha256sum; else shasum -a 256; fi; }
RUNTIME_HASH="$( {
  sed -n '/^FROM .* AS runtime/,/^FROM .* AS app/p' "${REPO_ROOT}/Dockerfile"
  cat "${REPO_ROOT}/pyproject.toml" "${REPO_ROOT}/app/__init__.py" \
      "${REPO_ROOT}/app/config.py" "${REPO_ROOT}/app/assets.py"
  echo "${MODEL_SIZE}|${MODEL_LIST}|${PREFETCH_WEIGHTS}"
} | sha256_stdin | cut -c1-16)"
RUNTIME_IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${IMAGE_REPO}/mrt2-runtime:${RUNTIME_HASH}"

echo "=== Prompt DJ (Magenta RealTime 2) -> Cloud Run with NVIDIA L4 ==="
echo "  Project:    ${PROJECT}"
echo "  Region:     ${REGION}"
echo "  Service:    ${SERVICE}"
echo "  Model:      ${MODEL_SIZE} (selectable in the app: ${MODEL_LIST//;/, })"
echo "  Resources:  1x NVIDIA L4, ${CPU} vCPU, ${MEMORY} RAM, instances ${MIN_INSTANCES}-${MAX_INSTANCES}"
echo "  Access:     ${ACCESS_MODE}"
if [[ "${MIN_INSTANCES}" == "0" ]]; then
  echo "  Billing:    ~\$1/hr while an instance runs, \$0 when scaled to zero (paused tabs"
  echo "              hang up after ${IDLE_DISCONNECT_MIN} min; Cloud Run then retires the idle instance)"
else
  echo "  Billing:    ~\$1/hr per running instance (MIN_INSTANCES=${MIN_INSTANCES} stay up 24/7)"
fi
echo ""

echo "[1/5] Enabling required Google Cloud APIs..."
APIS=(run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com)
if [[ "${ACCESS_MODE}" == "iap" ]]; then
  APIS+=(iap.googleapis.com)
fi
gcloud services enable "${APIS[@]}" --project="${PROJECT}" --quiet

echo "[2/5] Ensuring Artifact Registry repository '${IMAGE_REPO}' exists..."
if ! gcloud artifacts repositories describe "${IMAGE_REPO}" \
    --location="${REGION}" --project="${PROJECT}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${IMAGE_REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --project="${PROJECT}" \
    --description="Magenta RealTime 2 Prompt DJ images" \
    --quiet
fi

if [[ "${SKIP_BUILD}" == "1" ]]; then
  echo "[3/5] SKIP_BUILD=1: reusing ${IMAGE_URI}"
else
  echo "[3/5] Building the GPU image with Cloud Build (first build ~20-30 min, then ~5 min)..."
  gcloud builds submit "${REPO_ROOT}" \
    --project="${PROJECT}" \
    --region="${REGION}" \
    --config="${REPO_ROOT}/deploy/cloudrun/cloudbuild.yaml" \
    --substitutions="_IMAGE=${IMAGE_URI},_RUNTIME_IMAGE=${RUNTIME_IMAGE},_CACHE_IMAGE=${CACHE_IMAGE},_MODEL_SIZE=${MODEL_SIZE},_MODELS=${MODEL_LIST},_PREFETCH_WEIGHTS=${PREFETCH_WEIGHTS},_SMOKE_TEST=${SMOKE_TEST}" \
    --quiet
fi

ENV_VARS="MRT_MODEL_SIZE=${MODEL_SIZE},MRT_MODELS=${MODEL_LIST},MRT_CHUNK_FRAMES=5,MRT_DTYPE=auto,MRT_CAST_PARAMS=1,MAX_CONCURRENT_STREAMS=${MAX_CONCURRENT_STREAMS}"
ENV_VARS="${ENV_VARS},MRT_IDLE_DISCONNECT_MIN=${IDLE_DISCONNECT_MIN}"
if [[ -n "${ACCESS_TOKEN}" ]]; then
  ENV_VARS="${ENV_VARS},APP_ACCESS_TOKEN=${ACCESS_TOKEN}"
fi
if [[ -n "${EXTRA_ENV_VARS}" ]]; then
  ENV_VARS="${ENV_VARS},${EXTRA_ENV_VARS}"
fi

case "${ACCESS_MODE}" in
  public)  ACCESS_FLAGS=(--allow-unauthenticated --no-iap) ;;
  iap)     ACCESS_FLAGS=(--no-allow-unauthenticated --iap) ;;
  private) ACCESS_FLAGS=(--no-allow-unauthenticated --no-iap) ;;
esac

echo "[4/5] Deploying to Cloud Run (L4 GPU, WebSockets, scale-to-zero)..."
# - GPUs require CPU to stay allocated (--no-cpu-throttling).
# - The server binds its port immediately and loads the model in the background,
#   so the startup probe only checks liveness (/healthz); the UI shows warm-up
#   progress during cold starts.
# - --concurrency lets one instance serve the page, status polls and the stream;
#   MAX_CONCURRENT_STREAMS=1 gives each live stream the whole GPU.
gcloud run deploy "${SERVICE}" \
  --project="${PROJECT}" \
  --region="${REGION}" \
  --image="${IMAGE_URI}" \
  --gpu=1 \
  --gpu-type=nvidia-l4 \
  --no-gpu-zonal-redundancy \
  --cpu="${CPU}" \
  --memory="${MEMORY}" \
  --no-cpu-throttling \
  --cpu-boost \
  --min-instances="${MIN_INSTANCES}" \
  --max-instances="${MAX_INSTANCES}" \
  --concurrency=16 \
  --timeout=3600 \
  --port=8080 \
  --startup-probe="httpGet.path=/healthz,httpGet.port=8080,initialDelaySeconds=0,timeoutSeconds=5,periodSeconds=5,failureThreshold=60" \
  --set-env-vars="${ENV_VARS}" \
  --labels="app=prompt-dj,model=${MODEL_SIZE//_/-}" \
  "${ACCESS_FLAGS[@]}" \
  --quiet

SERVICE_URL="$(gcloud run services describe "${SERVICE}" \
  --project="${PROJECT}" --region="${REGION}" --format='value(status.url)')"

echo "[5/5] Configuring access (${ACCESS_MODE})..."
CURL_AUTH=()
case "${ACCESS_MODE}" in
  public)
    if ! gcloud run services get-iam-policy "${SERVICE}" --project="${PROJECT}" \
        --region="${REGION}" --format=json 2>/dev/null | grep -q '"allUsers"'; then
      echo ""
      echo "WARNING: Public (allUsers) access could not be granted - your organization"
      echo "         policy probably restricts public Cloud Run services. Re-run with:"
      echo "           ACCESS_MODE=iap ${0}       # Google sign-in in the browser"
      echo "           ACCESS_MODE=private ${0}   # local proxy via gcloud"
    fi
    ;;
  iap)
    PROJECT_NUMBER="$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')"
    IAP_AGENT="serviceAccount:service-${PROJECT_NUMBER}@gcp-sa-iap.iam.gserviceaccount.com"
    grant_iap_invoker() {
      gcloud run services add-iam-policy-binding "${SERVICE}" \
        --project="${PROJECT}" --region="${REGION}" \
        --member="${IAP_AGENT}" --role=roles/run.invoker --quiet >/dev/null 2>&1
    }
    if ! grant_iap_invoker; then
      # Fresh projects may not have the IAP service agent yet.
      gcloud beta services identity create --service=iap.googleapis.com \
        --project="${PROJECT}" --quiet >/dev/null 2>&1 || true
      grant_iap_invoker || echo "WARNING: could not grant roles/run.invoker to ${IAP_AGENT}"
    fi
    ACTIVE_ACCOUNT="$(gcloud config get-value account 2>/dev/null || true)"
    if [[ "${ACTIVE_ACCOUNT}" == *.gserviceaccount.com ]]; then
      DEFAULT_MEMBER="serviceAccount:${ACTIVE_ACCOUNT}"
    else
      DEFAULT_MEMBER="user:${ACTIVE_ACCOUNT}"
    fi
    MEMBERS="${IAP_MEMBERS:-${DEFAULT_MEMBER}}"
    IFS=',' read -r -a MEMBER_LIST <<< "${MEMBERS}"
    for member in "${MEMBER_LIST[@]}"; do
      [[ -z "${member}" ]] && continue
      echo "  Granting IAP access to ${member}"
      gcloud iap web add-iam-policy-binding \
        --project="${PROJECT}" --region="${REGION}" \
        --resource-type=cloud-run --service="${SERVICE}" \
        --member="${member}" --role=roles/iap.httpsResourceAccessor \
        --quiet >/dev/null
    done
    ;;
  private)
    CURL_AUTH=(-H "Authorization: Bearer $(gcloud auth print-identity-token 2>/dev/null)")
    ;;
esac

# Wake the instance and wait until the model is loaded and warmed up.
if [[ "${ACCESS_MODE}" != "iap" ]] && command -v curl >/dev/null 2>&1; then
  echo ""
  echo "Waiting for the GPU instance to load ${MODEL_SIZE} (cold start ~1-3 min)..."
  ready=0
  for _ in $(seq 1 120); do
    body="$(curl -s --max-time 10 ${CURL_AUTH[@]+"${CURL_AUTH[@]}"} "${SERVICE_URL}/health" || true)"
    if [[ "${body}" == *'"status":"ok"'* ]]; then
      ready=1
      break
    fi
    if [[ "${body}" == *'"status":"failed"'* ]]; then
      echo "  Model failed to load: ${body}"
      echo "  Inspect logs: gcloud run services logs read ${SERVICE} --project=${PROJECT} --region=${REGION} --limit=100"
      break
    fi
    stage="$(printf '%s' "${body}" | sed -n 's/.*"stage":"\([^"]*\)".*/\1/p')"
    echo "  ... ${stage:-starting}"
    sleep 5
  done
  if [[ "${ready}" == "1" ]]; then
    echo "  Model is ready."
  fi
fi

echo ""
echo "=== Deployment Complete ==="
case "${ACCESS_MODE}" in
  public)
    echo "Your server's URL: ${SERVICE_URL}"
    echo "  Open it in a browser to play the demo apps. In the README's code examples,"
    echo "  replace https://YOUR-SERVER with it."
    echo ""
    echo "Verify real-time streaming from a terminal:"
    echo "  python3 scripts/test_realtime_stream.py --url ${SERVICE_URL}"
    ;;
  iap)
    echo "Your server's URL (Google sign-in required): ${SERVICE_URL}"
    echo "Grant more people access with:"
    echo "  gcloud iap web add-iam-policy-binding --project=${PROJECT} --region=${REGION} \\"
    echo "    --resource-type=cloud-run --service=${SERVICE} \\"
    echo "    --member=user:friend@example.com --role=roles/iap.httpsResourceAccessor"
    ;;
  private)
    echo "Your server's URL (IAM-protected): ${SERVICE_URL}"
    echo "Open Prompt DJ through an authenticated local proxy:"
    echo "  gcloud run services proxy ${SERVICE} --project=${PROJECT} --region=${REGION} --port=8080"
    echo "  # then browse to http://localhost:8080"
    ;;
esac
echo ""
if [[ "${MIN_INSTANCES}" == "0" ]]; then
  echo "Cost: ~\$1/hr while a GPU instance runs, \$0 when scaled to zero. After the last"
  echo "listener leaves, Cloud Run retires the idle instance (it may keep it up to ~15 min)."
else
  echo "Cost: ~\$1/hr per running instance; ${MIN_INSTANCES} instance(s) are kept warm 24/7."
fi
echo "Delete everything with:"
echo "  gcloud run services delete ${SERVICE} --project=${PROJECT} --region=${REGION}"
