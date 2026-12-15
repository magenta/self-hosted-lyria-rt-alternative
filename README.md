# Prompt DJ — Magenta RealTime 2 (One-Click Migration Kit)

> **A drop-in, live-streaming replacement for the retired Lyria RealTime API (`lyria-realtime-exp`) and its "PromptDJ MIDI" app, self-hosted on Google Cloud with the open-weights [Magenta RealTime 2 (MRT2)](https://huggingface.co/google/magenta-realtime-2) model.**

One command deploys your own Prompt DJ to **Google Cloud Run with an NVIDIA L4 GPU** that scales to zero (\$0 when idle). The web app mirrors PromptDJ MIDI: a 4×4 grid of weighted prompt knobs with glowing halos, color-blended background, MIDI CC mapping, and a single play/pause button. Audio streams continuously as 48 kHz stereo over a WebSocket while you blend styles in real time.

| Verified on Cloud Run (NVIDIA L4, `mrt2_small`, bfloat16) | |
| :--- | :--- |
| Generation speed | **10.3 ms per 40 ms frame (RTF 0.26, ~4× faster than real time)** |
| Cold start (scale from zero → model ready) | ~1 min (page loads immediately and shows warm-up progress) |
| Press play → first audio (warm instance) | < 0.5 s |
| Style-change latency | ~1–2 s (≈1 s jitter buffer + model transition) |
| Cost | ~\$1/hr while listening, \$0 when scaled to zero ([details](#cost)) |

---

## Deploy to Google Cloud Run

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://console.cloud.google.com/cloudshell/open?cloudshell_git_repo=https://github.com/magenta/lyria-rt-migration&cloudshell_tutorial=deploy/cloudrun/cloudshell_tutorial.md&show=terminal)

Click **Open in Cloud Shell** (it clones this repo and opens a step-by-step tutorial), or from any machine with `gcloud`:

```bash
# mrt2_small on one L4 GPU, scale-to-zero, public URL
GCP_PROJECT=your-gcp-project ./deploy/cloudrun/deploy.sh
```

The script enables the required APIs, builds the image remotely with Cloud Build (no local Docker; ~5–10 min the first time, ~3 min when cached), runs the real model on CPU inside the new image as a smoke test, deploys to Cloud Run, and waits until the GPU instance has warmed up. It prints the URL at the end.

**Access options** (`ACCESS_MODE`):

| Mode | Who can open it | Use when |
| :--- | :--- | :--- |
| `public` (default) | Anyone with the URL | Personal projects. Add `APP_ACCESS_TOKEN="$(openssl rand -hex 24)"` to require a shared token in the UI. |
| `iap` | Google accounts you grant (`IAP_MEMBERS`, defaults to you) | Org policy blocks public services, or team deployments. |
| `private` | IAM principals via `gcloud run services proxy` | Testing / internal tools. |

```bash
ACCESS_MODE=iap IAP_MEMBERS="user:alice@example.com,group:music@example.com" ./deploy/cloudrun/deploy.sh
MRT_MODEL_SIZE=mrt2_base ./deploy/cloudrun/deploy.sh   # 2.4B model, 8 vCPU / 32 GiB
MIN_INSTANCES=1 ./deploy/cloudrun/deploy.sh            # keep one GPU warm (no cold starts, billed 24/7)
SKIP_BUILD=1 ./deploy/cloudrun/deploy.sh               # redeploy the last image with new settings
```

Other knobs: `GCP_REGION` (default `us-central1`; must offer Cloud Run L4 GPUs), `CLOUDRUN_SERVICE`, `MAX_INSTANCES` (default 1 — each instance serves one live stream), `MAX_CONCURRENT_STREAMS`, `IDLE_DISCONNECT_MIN` (see [Cost](#cost)), `EXTRA_ENV_VARS` (e.g. `MRT_STREAM_LEAD_MS=1500,MRT_TEMPERATURE=1.1`).

Delete everything with `gcloud run services delete mrt2-prompt-dj --region=us-central1` (and the `prompt-dj` Artifact Registry repo if you like).

> [!NOTE]
> The [Cloud Run button](https://deploy.cloud.run?git_repo=https://github.com/magenta/lyria-rt-migration) also works: it builds in Cloud Shell, creates the service, then `deploy/cloudrun/attach_gpu.sh` attaches the L4 GPU. Pick a region with L4 GPUs (e.g. `us-central1`). `deploy.sh` is faster and more robust.

### Troubleshooting

- **`Quota exceeded` for GPUs** — request "Total Nvidia L4 GPU allocation without zonal redundancy" quota for Cloud Run in your region.
- **Public access not granted** — your organization restricts `allUsers`; redeploy with `ACCESS_MODE=iap`.
- **Logs** — `gcloud run services logs read mrt2-prompt-dj --region=us-central1 --limit=100`.
- **Readiness** — `GET /health` returns 200 once the model is loaded (503 + `stage` while warming up); `GET /healthz` is the liveness probe.
- **Choppy audio behind a corporate proxy** — append `?transport=http` to the URL to force chunked HTTP streaming instead of WebSockets.

---

## Cost

Cloud Run bills a GPU instance for **every second it is running, including idle time**: about **\$1.05/hr** in `us-central1` (L4 GPU \$0.67 + the mandatory 4 vCPU \$0.26 + 16 GiB \$0.12). When scaled to zero it costs \$0, apart from a few cents a month for the stored image.

What the kit does to keep the bill down:

- **Lets the GPU scale to zero when nobody is listening.** An open connection keeps an instance alive, so a paused or forgotten tab is disconnected after `IDLE_DISCONNECT_MIN` (default 5) minutes. Cloud Run then retires the idle instance on its own schedule (it may keep it warm, and billed, for up to ~15 minutes; there is no setting to shorten this, and exiting the container doesn't help because Cloud Run immediately starts a replacement). The next visit cold-starts in about a minute.
- **Scale to zero** (`MIN_INSTANCES=0`), at most one instance, no GPU zonal redundancy (~35% cheaper L4), and the smallest CPU/RAM shape Cloud Run allows with an L4.

So a one-hour session costs roughly \$1.10–1.35 (the hour, ~1 min of warm-up, and up to ~15 idle minutes after you leave).

Ways to spend even less:

| Option | Approx. price | Tradeoff |
| :--- | :--- | :--- |
| Share the GPU: `MAX_CONCURRENT_STREAMS=3 ./deploy/cloudrun/deploy.sh` | Same \$/hr, split across up to 3 listeners | `mrt2_small` (RTF 0.26) has room for ~3 streams on one L4, with less headroom each. |
| Shorter disconnect, e.g. `IDLE_DISCONNECT_MIN=2` | Saves a few minutes when a tab is left paused | Reconnects (and possibly a cold start) after short breaks. |
| Compute Engine Spot VM (`g2-standard-4`, same L4) | ~\$0.42/hr spot (\$0.71 on-demand) | No scale-to-zero (start/stop it yourself), can be preempted mid-song, more setup. Not included in this kit. |

---

## Models

| Model | Params | Assets (incl. MusicCoCa 0.58 GB) | Precision | Measured on Cloud Run L4 |
| :--- | ---: | ---: | :--- | :--- |
| **`mrt2_small`** (default) | 230M | ~1.7 GB | `bfloat16` on L4/A100/H100, `float16` on T4 | **10.3 ms/frame, RTF 0.26** — plenty of headroom |
| **`mrt2_base`** | 2.4B | ~10.4 GB | `bfloat16` (Depthformer weights downcast, ~5.5 GB VRAM) | 37.3 ms/frame, RTF 0.93 — real time, but little headroom; prefer a faster GPU |

How it works:

1. **MusicCoCa** embeds each prompt (cached per prompt string); the knob weights blend the embeddings, which are quantized into 12 style tokens.
2. **MRT2** (JAX Depthformer + SpectroStream) generates 40 ms audio frames autoregressively; the server streams 200 ms chunks of 48 kHz stereo PCM16 and stays ~1 s ahead of playback (`MRT_STREAM_LEAD_MS`) to absorb network jitter.
3. The browser plays audio through an `AudioWorklet` ring buffer (click-free fades, underrun recovery) and falls back to chunked HTTP streaming (`/api/stream/{id}`) if a proxy strips WebSockets.
4. The server binds its port immediately and loads/compiles the model in the background, so scale-from-zero cold starts show progress in the UI instead of timing out.
5. Paused sessions are disconnected after `MRT_IDLE_DISCONNECT_MIN` so an idle GPU instance can scale to zero.

## Local development & verification

```bash
uv venv --python 3.12 && source .venv/bin/activate
uv pip install -e ".[dev]"

pytest -v                                               # unit, security & streaming tests (mock engine)
MRT_MOCK=1 python3 -m app.server --port 8000            # UI with a synthetic CPU "synth" engine
python3 scripts/smoke_test_engine.py                    # real MRT2 engine (needs `.[mrt2]` or `.[cuda]`)

# Verify any deployment end to end (TTFA, RTF, mid-stream steering, non-silent audio):
python3 scripts/test_realtime_stream.py --url https://YOUR-SERVICE.run.app --duration 12 --save-wav out.wav
python3 scripts/test_realtime_stream.py --url https://YOUR-SERVICE.run.app --gcloud-auth   # ACCESS_MODE=private
```

## Security

- Strict CSP (no `unsafe-inline` / `unsafe-eval`, no third-party scripts, styles or fonts) and no `innerHTML` in the frontend (DOM is cloned from static `<template>`s).
- Input validation and rate limiting: ≤16 prompts, ≤200 chars, finite weights clamped to [0, 2], path-traversal-proof asset paths, per-client limits, and `MAX_CONCURRENT_STREAMS` per GPU.
- Optional `APP_ACCESS_TOKEN` enforces bearer auth on every API/WebSocket call (kept only in page memory). For organizations, prefer `ACCESS_MODE=iap`.

## License

Code is licensed under **Apache 2.0**. Magenta RealTime 2 weights are distributed by Google under **CC BY 4.0** (see the [model card](https://huggingface.co/google/magenta-realtime-2)).
