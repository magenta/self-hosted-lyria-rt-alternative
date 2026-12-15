#!/usr/bin/env bash
# Cloud Run Button (deploy.cloud.run) postcreate hook.
#
# The button can't request GPUs itself, so after it creates the service this
# hook re-configures it with an NVIDIA L4 GPU and the settings deploy.sh uses.
set -euo pipefail

SERVICE="${K_SERVICE:?K_SERVICE not set}"
REGION="${GOOGLE_CLOUD_REGION:?GOOGLE_CLOUD_REGION not set}"
PROJECT="${GOOGLE_CLOUD_PROJECT:?GOOGLE_CLOUD_PROJECT not set}"

echo "Attaching an NVIDIA L4 GPU to Cloud Run service '${SERVICE}' (${REGION})..."
if ! gcloud run services update "${SERVICE}" \
    --project="${PROJECT}" \
    --region="${REGION}" \
    --gpu=1 \
    --gpu-type=nvidia-l4 \
    --no-gpu-zonal-redundancy \
    --no-cpu-throttling \
    --cpu-boost \
    --cpu=4 \
    --memory=16Gi \
    --min-instances=0 \
    --max-instances=1 \
    --concurrency=16 \
    --timeout=3600 \
    --startup-probe="httpGet.path=/healthz,httpGet.port=8080,initialDelaySeconds=0,timeoutSeconds=5,periodSeconds=5,failureThreshold=60" \
    --quiet; then
  echo ""
  echo "Could not attach an L4 GPU in ${REGION}. Cloud Run L4 GPUs are offered in"
  echo "regions such as us-central1, us-east4, europe-west1, europe-west4 and"
  echo "asia-southeast1, and may need GPU quota. Re-deploy with:"
  echo "  GCP_REGION=us-central1 ./deploy/cloudrun/deploy.sh"
  exit 1
fi
echo "GPU attached. The first visit warms up the model (about 1-2 minutes)."
