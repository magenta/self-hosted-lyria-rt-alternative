# Self-Hosted Lyria RealTime Alternative: deploy to Cloud Run

<walkthrough-tutorial-duration duration="30"></walkthrough-tutorial-duration>

This replaces the Lyria RealTime API with your own **Magenta RealTime 2** server
and the PromptDJ apps, on a Cloud Run **NVIDIA L4 GPU** that scales to zero
($0 when idle).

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
(about 20-30 minutes the first time, ~5 minutes for later deploys), deploys it to Cloud Run
with one L4 GPU, and waits until the model is warmed up.

If your organization does not allow public (unauthenticated) services, use
Google sign-in through Identity-Aware Proxy instead:

```sh
ACCESS_MODE=iap ./deploy/cloudrun/deploy.sh
```

The app starts on `mrt2_small` and offers `mrt2_base` (2.4B parameters, higher
fidelity) in its model picker. For a ~10 GB smaller image with only the small
model:

```sh
MRT_MODELS=mrt2_small ./deploy/cloudrun/deploy.sh
```

## Open Prompt DJ

Open the URL printed at the end (your server's URL), pick an app (PromptDJ,
PromptDJ MIDI, Prompt DJ Kaoss or Lyria Snake) and press play. The bar in each
app's bottom-left corner switches apps and models (MRT2 Small or Base). After a
period of inactivity the GPU scales to zero; the next visit cold-starts it
(about 1-2 minutes, the page shows progress).

To use the server from your own app, follow Step 2 of the README and replace
`https://YOUR-SERVER` in its examples with this URL.

Check real-time performance from the terminal:

```sh
python3 scripts/test_realtime_stream.py --url "$(gcloud run services describe mrt2-prompt-dj --region=us-central1 --format='value(status.url)')"
```

<walkthrough-conclusion-trophy></walkthrough-conclusion-trophy>
