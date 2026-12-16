# Lyria RealTime Migration Kit

The Lyria RealTime API (`lyria-realtime-exp`) is shutting down. This kit lets you keep making live, steerable music by running your own replacement: a server with Google's open-weights [Magenta RealTime 2](https://huggingface.co/google/magenta-realtime-2) (MRT2) model, plus the PromptDJ apps people used with Lyria.

You get:

- **The apps:** PromptDJ, PromptDJ MIDI, Prompt DJ Kaoss and Lyria Snake, streaming music you steer in real time with text prompts.
- **Two models** to switch between mid-song: `mrt2_small` (fast) and `mrt2_base` (higher quality).
- **A Lyria RealTime-compatible API**, so your own Lyria apps can move over too.

Run it on Google Cloud (one command, about \$1/hr while you play and \$0 when idle) or on your own computer.

## Quick start: Google Cloud

You need a Google Cloud project with billing enabled. Click the button below, or run the commands yourself from any machine with `gcloud`:

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://console.cloud.google.com/cloudshell/open?cloudshell_git_repo=https://github.com/magenta/lyria-rt-migration&cloudshell_tutorial=deploy/cloudrun/cloudshell_tutorial.md&show=terminal)

```bash
git clone https://github.com/magenta/lyria-rt-migration
cd lyria-rt-migration
GCP_PROJECT=your-project-id ./deploy/cloudrun/deploy.sh
```

The script builds the server with Cloud Build, deploys it to Cloud Run on one NVIDIA L4 GPU, waits for the model to load, and prints your URL. The first build takes 20–30 minutes; later deploys take about 5.

To delete it: `gcloud run services delete mrt2-prompt-dj --region=us-central1`, and `gcloud artifacts repositories delete prompt-dj --location=us-central1` to stop paying for image storage.

## Quick start: your own computer

```bash
git clone https://github.com/magenta/lyria-rt-migration
cd lyria-rt-migration
./scripts/run_local.sh
```

The script sets everything up on first run, downloads the weights, and opens http://127.0.0.1:8080.

| Your computer | What runs | You need |
| :--- | :--- | :--- |
| Mac with Apple Silicon (M1 or newer) | MRT2 on the Mac's GPU (MLX). About 1 GB of downloads. | [`uv`](https://docs.astral.sh/uv/) (`brew install uv`) or Python 3.12+ |
| Linux or Windows (WSL2) with an NVIDIA GPU | The same Docker image as Cloud Run | Docker and the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) |
| Anything else | `./scripts/run_local.sh --mock`: the apps with a stand-in synth instead of the model | Python 3.12+ or `uv` |

On an M3 Max, both models run comfortably in real time. Weights are cached in `~/Documents/Magenta/lyria_rt_migration`. Options: `PORT=8090`, `NO_BROWSER=1`, `MRT_MODEL_SIZE=mrt2_base` (start on the big model).

## Using the apps

Open your URL, pick an app and press play. Turn knobs, drag sliders, or type new prompts, and the music follows within a few seconds.

| App | Where | How you play it |
| :--- | :--- | :--- |
| PromptDJ | `/apps/promptdj/` | Prompt sliders plus temperature, guidance and top-k |
| PromptDJ MIDI | `/apps/promptdj-midi/` | 16 prompt knobs; map them to a MIDI controller with the MIDI button |
| Prompt DJ Kaoss | `/apps/prompt-dj-kaoss/` | Drag a dot around an XY pad that blends four prompts |
| Lyria Snake | `/apps/lyria-snake/` | Play Snake; the genres you eat steer the music |

The bar in the bottom-left corner of every app switches apps and models. Each page starts on MRT2 Small. Picking MRT2 Base loads it while the music keeps playing (about 45 seconds the first time on Cloud Run), and both models stay loaded after that.

| Model | Size | Use it for |
| :--- | :--- | :--- |
| `mrt2_small` | 230M parameters | Everyday use. Runs about 4× faster than real time on an L4. |
| `mrt2_base` | 2.4B parameters | Better sound. Just keeps up in real time on an L4. |

After you've been away, the first visit takes about a minute while the GPU starts up; the page shows progress.

## Moving your own Lyria RealTime app

The server speaks the Lyria RealTime API itself (the Gemini API's `BidiGenerateMusic` WebSocket, at the same path), so an app built on the official Gemini SDK only needs a new base URL:

```js
// JavaScript: @google/genai
const ai = new GoogleGenAI({
  apiKey: 'unused',  // or your server's APP_ACCESS_TOKEN
  apiVersion: 'v1alpha',
  httpOptions: { baseUrl: 'https://YOUR-SERVER' },
});
const session = await ai.live.music.connect({ model: 'models/lyria-realtime-exp', callbacks });
```

```python
# Python: google-genai
client = genai.Client(
    api_key="unused",  # or your server's APP_ACCESS_TOKEN
    http_options={"api_version": "v1alpha", "base_url": "https://YOUR-SERVER"},
)
async with client.aio.live.music.connect(model="models/lyria-realtime-exp") as session:
    ...
```

Everything else stays the same: weighted prompts, the music generation config, play, pause, stop and reset context, and audio arrives as 48 kHz stereo 16-bit PCM chunks.

- **SDK version:** both SDKs dropped live music in version 3.10, after the shutdown. Keep the version your app already uses, or pin one up to 3.9 (`npm install @google/genai@3.9`, `pip install "google-genai<3.10"`).
- **Models:** `models/lyria-realtime-exp` plays the server's default model; `models/mrt2_small` and `models/mrt2_base` pick one.
- **Settings:** `temperature`, `topK` and `guidance` carry over. `bpm`, `density`, `brightness`, `scale`, the mute options, `seed` and `musicGenerationMode` are ignored because MRT2 has no equivalent yet. There's no prompt filtering.
- **Errors** close the connection, as with the Gemini API: code 1013 when someone else is already playing, 1008 for a wrong API key or unknown model.
- **Without an SDK:** open a WebSocket to `wss://YOUR-SERVER/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateMusic` and send the same JSON messages (`setup`, `clientContent`, `musicGenerationConfig`, `playbackControl`).
- **AI Studio apps** reach Lyria through `genaiProxy.ts`, which this server also speaks: build the app and serve it from here (put the build in `app/static/apps/<name>/`). That's how PromptDJ, Prompt DJ Kaoss and Lyria Snake run unchanged; see [`frontends/README.md`](frontends/README.md).

Check a server with the official Python SDK: `python3 scripts/test_genai_sdk.py --url https://YOUR-SERVER`.

## Deploy options

Set these in front of `deploy.sh`, e.g. `ACCESS_MODE=iap ./deploy/cloudrun/deploy.sh`. The full list is at the top of [`deploy.sh`](deploy/cloudrun/deploy.sh).

| Setting | What it does |
| :--- | :--- |
| `ACCESS_MODE=iap` | Require Google sign-in. Grant access with `IAP_MEMBERS="user:a@example.com,group:b@example.com"` (defaults to you). Use this if your organization doesn't allow public services. |
| `ACCESS_MODE=private` | Only people with IAM access, through `gcloud run services proxy`. |
| `APP_ACCESS_TOKEN=...` | Require a shared password in the apps; API clients pass it as their API key. |
| `MRT_MODELS=mrt2_small` | Offer only the small model (a ~10 GB smaller image). |
| `MRT_MODEL_SIZE=mrt2_base` | Start on the big model (uses a larger 8 vCPU / 32 GiB instance). |
| `MAX_CONCURRENT_STREAMS=3` | Let up to 3 people play at once on one GPU (fine with `mrt2_small`). |
| `MIN_INSTANCES=1` | Keep a GPU running so nobody waits for startup (billed around the clock). |
| `IDLE_DISCONNECT_MIN=5` | Minutes before a paused tab disconnects so the GPU can shut down. |
| `SKIP_BUILD=1` | Redeploy the last image with new settings. |
| `GCP_REGION`, `CLOUDRUN_SERVICE` | Region (default `us-central1`; it must offer Cloud Run L4 GPUs) and service name. |

## Cost

- **About \$1.05/hr while the GPU runs** (L4 GPU plus the minimum CPU and memory Cloud Run requires).
- **\$0 when nobody is listening.** Paused tabs disconnect after 5 minutes and Cloud Run then shuts the GPU down, usually within 15 minutes.
- **About \$1–2/month** to store the server image (less with `MRT_MODELS=mrt2_small`).

## Troubleshooting

- **"Quota exceeded" for GPUs:** request "Total Nvidia L4 GPU allocation without zonal redundancy" quota for Cloud Run in your region.
- **Public access couldn't be granted:** your organization blocks public services. Redeploy with `ACCESS_MODE=iap`.
- **"Already streaming to another listener":** someone else is playing and the GPU is limited to one stream. Wait, or raise `MAX_CONCURRENT_STREAMS`.
- **Choppy audio behind a corporate proxy:** open PromptDJ MIDI with `?transport=http` added to the URL.
- **Anything else:** check the logs with `gcloud run services logs read mrt2-prompt-dj --region=us-central1 --limit=100`.

## Development

```bash
uv venv --python 3.12 && source .venv/bin/activate
uv pip install -e ".[dev]"
pytest                                                   # tests (no GPU needed)
./scripts/run_local.sh --mock                            # all apps with a stand-in synth
(cd frontends && npm install && npm run build)           # rebuild the Lyria apps after editing them
python3 scripts/test_realtime_stream.py --url YOUR_URL   # check a deployment end to end
python3 scripts/test_lyria_compat.py --url YOUR_URL      # check its Lyria RealTime API
```

How it works: MusicCoCa turns each prompt into a style embedding, and the knob weights blend them. MRT2 then generates 48 kHz stereo audio 40 ms at a time. The server streams it to the browser over a WebSocket, staying about a second ahead of playback. The model runs with JAX on NVIDIA GPUs and with MLX on Macs. Server code is in [`app/`](app/) and the Lyria RealTime protocol is in [`app/lyria_compat.py`](app/lyria_compat.py).

## License

The code, including the AI Studio apps in `frontends/`, is licensed under Apache 2.0. The Magenta RealTime 2 weights are released by Google under CC BY 4.0 (see the [model card](https://huggingface.co/google/magenta-realtime-2)).
