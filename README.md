# Prompt DJ — Magenta RealTime 2 (One-Click Migration Kit)

> **A drop-in, live-streaming replacement for the retired Lyria RealTime API (`lyria-realtime-exp`) and its PromptDJ apps, self-hosted on Google Cloud (or your own computer) with the open-weights [Magenta RealTime 2 (MRT2)](https://huggingface.co/google/magenta-realtime-2) model.**

One command deploys your own server to **Google Cloud Run with an NVIDIA L4 GPU** that scales to zero (\$0 when idle). Another [runs it locally](#run-it-locally) on an Apple Silicon Mac or an NVIDIA PC. Either way you get:

- **PromptDJ MIDI** (at `/`): a 4×4 grid of weighted prompt knobs with glowing halos, color-blended background, MIDI CC mapping, and a single play/pause button. Audio streams continuously as 48 kHz stereo over a WebSocket while you blend styles in real time.
- **The original Lyria RealTime demo apps**, unchanged: PromptDJ, Prompt DJ Kaoss and Lyria Snake ([details](#apps--lyria-realtime-compatibility)).
- **A model picker on every app** (bottom-left, next to the app switcher) to switch between `mrt2_small` (fast) and `mrt2_base` (higher fidelity) on the same GPU, mid-song.
- **A Lyria RealTime-compatible WebSocket API**, so other apps built on `ai.live.music.connect()` can move over too.

| Verified on Cloud Run (NVIDIA L4, bfloat16, `mrt2_small` unless noted) | |
| :--- | :--- |
| Generation speed | **10.3 ms per 40 ms frame (RTF 0.26, ~4× faster than real time)** |
| Cold start (scale from zero → model ready) | ~1 min (page loads immediately and shows warm-up progress) |
| Press play → first audio (warm instance) | < 0.5 s |
| Style-change latency | ~1–2 s (≈1 s jitter buffer + model transition) |
| Lyria RealTime apps (PromptDJ, Kaoss, Snake) | Stream from the L4 unchanged; first audio ~0.25–0.5 s |
| Switch to `mrt2_base` in the app | Loads in ~45 s on the same L4 while music keeps playing; 37 ms/frame (RTF 0.93) |
| Cost | ~\$1/hr while listening, \$0 when scaled to zero ([details](#cost)) |

---

## Deploy to Google Cloud Run

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://console.cloud.google.com/cloudshell/open?cloudshell_git_repo=https://github.com/magenta/lyria-rt-migration&cloudshell_tutorial=deploy/cloudrun/cloudshell_tutorial.md&show=terminal)

Click **Open in Cloud Shell** (it clones this repo and opens a step-by-step tutorial), or from any machine with `gcloud`:

```bash
# mrt2_small on one L4 GPU (mrt2_base selectable in the app), scale-to-zero, public URL
GCP_PROJECT=your-gcp-project ./deploy/cloudrun/deploy.sh
```

The script enables the required APIs, builds the image remotely with Cloud Build (no local Docker; ~20–30 min the first time while it bakes in the dependencies and weights, ~5 min for later deploys), deploys to Cloud Run, and waits until the GPU instance has warmed up. It prints the URL at the end.

**Access options** (`ACCESS_MODE`):

| Mode | Who can open it | Use when |
| :--- | :--- | :--- |
| `public` (default) | Anyone with the URL | Personal projects. Add `APP_ACCESS_TOKEN="$(openssl rand -hex 24)"` to require a shared token in the UI. |
| `iap` | Google accounts you grant (`IAP_MEMBERS`, defaults to you) | Org policy blocks public services, or team deployments. |
| `private` | IAM principals via `gcloud run services proxy` | Testing / internal tools. |

```bash
ACCESS_MODE=iap IAP_MEMBERS="user:alice@example.com,group:music@example.com" ./deploy/cloudrun/deploy.sh
MRT_MODELS=mrt2_small ./deploy/cloudrun/deploy.sh      # small only: ~10 GB smaller image, no picker
MRT_MODEL_SIZE=mrt2_base ./deploy/cloudrun/deploy.sh   # start on the 2.4B model (8 vCPU / 32 GiB)
MIN_INSTANCES=1 ./deploy/cloudrun/deploy.sh            # keep one GPU warm (no cold starts, billed 24/7)
SKIP_BUILD=1 ./deploy/cloudrun/deploy.sh               # redeploy the last image with new settings
```

Other knobs: `GCP_REGION` (default `us-central1`; must offer Cloud Run L4 GPUs), `CLOUDRUN_SERVICE`, `MAX_INSTANCES` (default 1), `MAX_CONCURRENT_STREAMS` (listeners that can play at once; default 1), `IDLE_DISCONNECT_MIN` (see [Cost](#cost)), `SMOKE_TEST=1` (run the real model on CPU inside the image before deploying), `EXTRA_ENV_VARS` (e.g. `MRT_STREAM_LEAD_MS=1500,MRT_TEMPERATURE=1.1`).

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

## Run it locally

```bash
git clone https://github.com/magenta/lyria-rt-migration && cd lyria-rt-migration
./scripts/run_local.sh
```

The script detects your machine, installs what it needs on first run, downloads the weights (cached in `~/Documents/Magenta/lyria_rt_migration`, about 1 GB for `mrt2_small` on a Mac), starts the server and opens http://127.0.0.1:8080.

| Your computer | What runs | Needs |
| :--- | :--- | :--- |
| **Mac with Apple Silicon** (M1 or newer) | MRT2 natively on the Mac's GPU with [MLX](https://github.com/ml-explore/mlx), using the published `.mlxfn` model exports | [`uv`](https://docs.astral.sh/uv/) (`brew install uv`) or Python 3.12+ |
| **Linux or Windows (WSL2) with an NVIDIA GPU** | The same Docker image as Cloud Run (JAX + CUDA) | Docker + [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) |
| Anything else | `./scripts/run_local.sh --mock`: the full UI and all apps with a synthetic synth instead of the model | Python 3.12+ or `uv` |

Options: `MRT_MODEL_SIZE=mrt2_base` (start on the 2.4B model), `MRT_MODELS=mrt2_small` (hide the picker), `PORT=8090`, `NO_BROWSER=1`. `mrt2_base` downloads the first time you pick it (~2.8 GB on a Mac, ~9.8 GB elsewhere).

On an M3 Max, `mrt2_small` takes 11 ms and `mrt2_base` 25 ms to generate each 40 ms frame (both comfortably real time), and each loads in about a second. `MRT_MLX_MODE=python` builds the model from the JAX checkpoint instead (larger download, slower to load and run). The NVIDIA path is the same image that is verified on Cloud Run.

---

## Apps & Lyria RealTime compatibility

Every page has the same bar in the bottom-left corner: an app switcher and the model picker.

| App | URL | Notes |
| :--- | :--- | :--- |
| PromptDJ MIDI | `/` | Knob grid + MIDI CC mapping (a re-creation of the Lyria app with warm-up progress and an HTTP fallback for proxies) |
| PromptDJ | `/apps/promptdj/` | Text prompts + temperature / guidance / top-k settings |
| Prompt DJ Kaoss | `/apps/prompt-dj-kaoss/` | XY pad |
| Lyria Snake | `/apps/lyria-snake/` | Game that steers the music |

The three `/apps/` are the original AI Studio sources ([`frontends/`](frontends/README.md)) with no code changes. AI Studio apps reach the Lyria RealTime API through `genaiProxy.ts`, a `@google/genai` shim that tunnels `ai.live.music.connect()` over a same-origin WebSocket (`/api/live-ws`); this server implements that protocol on top of MRT2 ([`app/lyria_compat.py`](app/lyria_compat.py)), plus Lyria Snake's own `/ws/music` protocol. Every page starts on `mrt2_small`; the model picker switches the page's music mid-stream, and the other model stays loaded on the GPU afterwards, so switching back and forth is instant.

How Lyria RealTime's settings map onto MRT2:

| Lyria `musicGenerationConfig` | MRT2 |
| :--- | :--- |
| `temperature`, `topK` | Same sampling controls (MRT2 defaults: 1.3, 40) |
| `guidance` | Style (MusicCoCa) classifier-free guidance, 0–6 (MRT2 default 3) |
| `bpm`, `density`, `brightness`, `scale`, `muteBass`, `muteDrums`, `onlyBassAndDrums`, `seed`, `musicGenerationMode` | No MRT2 equivalent yet; ignored (`/api/live-ws` clients get a `warning` message) |

Weighted prompts, `play`, `pause`, `stop` (pause + reset) and `resetContext` behave as in Lyria RealTime, and audio arrives as base64 48 kHz stereo 16-bit PCM chunks (200 ms each).

**Porting your own app:** a browser app that uses `@google/genai`'s `live.music` can point at this server by using the shim instead of the SDK; see [`frontends/README.md`](frontends/README.md#porting-your-own-lyria-realtime-app).

---

## Cost

Cloud Run bills a GPU instance for **every second it is running, including idle time**: about **\$1.05/hr** in `us-central1` (L4 GPU \$0.67 + the mandatory 4 vCPU \$0.26 + 16 GiB \$0.12). When scaled to zero it costs \$0, apart from storing the image in Artifact Registry (\$0.10/GB-month: roughly \$1–2/month with both models, less with `MRT_MODELS=mrt2_small`).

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

**Switching models:** by default the image includes both, `mrt2_small` loads at startup and `mrt2_base` loads the first time someone picks it in the app (about 1–2 minutes; music keeps playing on the current model meanwhile, then switches at the next chunk). Both stay resident on the same GPU afterwards. `MRT_MODELS` controls which models are offered (`MRT_MODELS=mrt2_small` drops `mrt2_base` and ~10 GB from the image). Every page load starts on `mrt2_small`, so the bigger model only loads when someone picks it.

How it works:

1. **MusicCoCa** embeds each prompt (cached per prompt string); the knob weights blend the embeddings, which are quantized into 12 style tokens.
2. **MRT2** (JAX Depthformer + SpectroStream; MLX on Apple Silicon) generates 40 ms audio frames autoregressively; the server streams 200 ms chunks of 48 kHz stereo PCM16 and stays ~1 s ahead of playback (`MRT_STREAM_LEAD_MS`) to absorb network jitter.
3. The browser plays audio through an `AudioWorklet` ring buffer (click-free fades, underrun recovery) and falls back to chunked HTTP streaming (`/api/stream/{id}`) if a proxy strips WebSockets.
4. The server binds its port immediately and loads/compiles the model in the background, so scale-from-zero cold starts show progress in the UI instead of timing out.
5. Paused sessions are disconnected after `MRT_IDLE_DISCONNECT_MIN` so an idle GPU instance can scale to zero.
6. A GPU "stream slot" is held only while a listener is playing (`MAX_CONCURRENT_STREAMS`). Pressing play in another tab or app of the same browser hands the stream over instead of reporting the server as busy.

## Local development & verification

```bash
uv venv --python 3.12 && source .venv/bin/activate
uv pip install -e ".[dev]"

pytest -v                                               # unit, protocol, security & streaming tests (mock engine)
MRT_MOCK=1 MRT_MODELS=mrt2_small,mrt2_base python3 -m app.server --port 8000   # all UIs with a synthetic synth
python3 scripts/smoke_test_engine.py                    # real MRT2 engine (needs `.[mrt2]` or `.[cuda]`)
(cd frontends && npm install && npm run build)          # rebuild the Lyria apps after editing them

# Verify any deployment end to end (TTFA, RTF, mid-stream steering, non-silent audio):
python3 scripts/test_realtime_stream.py --url https://YOUR-SERVICE.run.app --duration 12 --save-wav out.wav
python3 scripts/test_realtime_stream.py --url https://YOUR-SERVICE.run.app --gcloud-auth   # ACCESS_MODE=private
```

## Security

- Strict CSP on the main UI (no `unsafe-inline` / `unsafe-eval`, no third-party scripts, styles or fonts) and no `innerHTML` in its code (DOM is cloned from static `<template>`s). The bundled Lyria apps under `/apps/` also allow inline styles and Google Fonts, which their Lit templates use; scripts are same-origin only everywhere.
- Input validation and rate limiting: ≤16 prompts, ≤200 chars, finite weights clamped to [0, 2], path-traversal-proof asset paths, per-client limits, and `MAX_CONCURRENT_STREAMS` per GPU.
- Optional `APP_ACCESS_TOKEN` enforces bearer auth on every API/WebSocket call. The main UI keeps the token in page memory plus a session cookie so the `/apps/` can use it too. For organizations, prefer `ACCESS_MODE=iap`.

## License

Code (including the AI Studio apps in `frontends/`) is licensed under **Apache 2.0**. Magenta RealTime 2 weights are distributed by Google under **CC BY 4.0** (see the [model card](https://huggingface.co/google/magenta-realtime-2)).
