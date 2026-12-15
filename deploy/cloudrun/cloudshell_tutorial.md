# Deploy Prompt DJ (Magenta RealTime 2) to Cloud Run

<walkthrough-tutorial-duration duration="10"></walkthrough-tutorial-duration>

This replaces the retired Lyria RealTime API with your own **Magenta RealTime 2**
server on a Cloud Run **NVIDIA L4 GPU** that scales to zero ($0 when idle).

## Pick a project

<walkthrough-project-setup billing="true"></walkthrough-project-setup>

Make it the default for this shell:

```sh
gcloud config set project <walkthrough-project-id/>
```

## Deploy

```sh
./deploy/cloudrun/deploy.sh
```

The script enables the needed APIs, builds the GPU image with Cloud Build
(about 5-10 minutes the first time, cached afterwards), deploys it to Cloud Run
with one L4 GPU, and waits until the model is warmed up.

If your organization does not allow public (unauthenticated) services, use
Google sign-in through Identity-Aware Proxy instead:

```sh
ACCESS_MODE=iap ./deploy/cloudrun/deploy.sh
```

For the 2.4B-parameter model (higher quality, larger image):

```sh
MRT_MODEL_SIZE=mrt2_base ./deploy/cloudrun/deploy.sh
```

## Open Prompt DJ

Open the URL printed at the end and press play. After a period of inactivity
the GPU scales to zero; the next visit cold-starts it (about 1-2 minutes, the
page shows progress).

Check real-time performance from the terminal:

```sh
python3 scripts/test_realtime_stream.py --url "$(gcloud run services describe mrt2-prompt-dj --region=us-central1 --format='value(status.url)')"
```

<walkthrough-conclusion-trophy></walkthrough-conclusion-trophy>
