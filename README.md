# Self-Hosted Lyria RealTime Alternative

**Self-host a drop-in replacement for the Lyria RealTime API.**

Google's Lyria RealTime API (`models/lyria-realtime-exp`, the live music API in the [Gemini API music generation docs](https://ai.google.dev/gemini-api/docs/music-generation)) [shut down on December 15, 2026](https://aistudio.google.com/docs/deprecations#lyria-preview-models). This kit runs the same API on your own server. It generates music with Google's open-weights [Magenta RealTime 2](https://huggingface.co/google/magenta-realtime-2) model, but speaks the Lyria RealTime protocol, so code written for Lyria RealTime keeps working: change its import to the drop-in client your server hosts, which has the same API, and nothing else changes.

Your server also hosts the Lyria RealTime demo apps (PromptDJ, PromptDJ MIDI, Prompt DJ Kaoss and Lyria Snake), so you can play with it in a browser right away.

## Step 1: Start your server

### On Google Cloud

You need a Google Cloud project with billing enabled. Click the button, or run the commands yourself from any machine with `gcloud`:

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://console.cloud.google.com/cloudshell/open?cloudshell_git_repo=https://github.com/magenta/self-hosted-lyria-rt-alternative&cloudshell_tutorial=deploy/cloudrun/cloudshell_tutorial.md&show=terminal)

```bash
git clone https://github.com/magenta/self-hosted-lyria-rt-alternative
cd self-hosted-lyria-rt-alternative
GCP_PROJECT=your-project-id ./deploy/cloudrun/deploy.sh
```

This deploys the server to Cloud Run on one NVIDIA L4 GPU and ends by printing **your server's URL**, like `https://mrt2-prompt-dj-abc123xyz-uc.a.run.app`. Open it in a browser to play the demo apps. The first build takes 20–30 minutes; later deploys take about 5. It costs about \$1/hr while someone is playing and \$0 when nobody is (see [Cost](#cost)).

### On your own computer

```bash
git clone https://github.com/magenta/self-hosted-lyria-rt-alternative
cd self-hosted-lyria-rt-alternative
./scripts/run_local.sh
```

**Your server's URL** is `http://127.0.0.1:8080`. The script sets everything up on first run and downloads the weights to `~/Documents/Magenta/self_hosted_lyria_rt_alternative`.

| Your computer | What runs | You need |
| :--- | :--- | :--- |
| Mac with Apple Silicon (M1 or newer) | Magenta RealTime 2 on the Mac's GPU (MLX), about 1 GB of downloads | [`uv`](https://docs.astral.sh/uv/) (`brew install uv`) or Python 3.12+ |
| Linux or Windows (WSL2) with an NVIDIA GPU | The same Docker image as Cloud Run | Docker and the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) |
| Anything else | `./scripts/run_local.sh --mock`: a stand-in synth instead of the model, for trying the apps and API | Python 3.12+ or `uv` |

## Step 2: Point your app at it

> [!IMPORTANT]
> **`YOUR-SERVER` below means your server's URL from Step 1.** Replace `https://YOUR-SERVER` with the URL `deploy.sh` printed, like `https://mrt2-prompt-dj-abc123xyz-uc.a.run.app`, or with `http://127.0.0.1:8080` if the server runs on your computer. To look up the Cloud Run URL again, run `gcloud run services describe mrt2-prompt-dj --region=us-central1 --format='value(status.url)'`.

Your server hosts drop-in copies of the Gemini SDK's Lyria RealTime client, one for JavaScript and one for Python. Take your code from the Lyria RealTime docs and change only the import (and, outside the browser, where the server is).

**JavaScript in a web page:** import the client from your server. It connects back to the server it came from.

```diff
-import { GoogleGenAI } from '@google/genai';
+import { GoogleGenAI } from 'https://YOUR-SERVER/sdk/genai.js';

 const ai = new GoogleGenAI({ apiVersion: 'v1alpha' });

 const session = await ai.live.music.connect({
   model: 'models/lyria-realtime-exp',
   callbacks: {
     onmessage: (message) => {
       for (const chunk of message.serverContent?.audioChunks ?? []) {
         play(chunk.data);  // base64 48 kHz stereo 16-bit PCM
       }
     },
     onerror: (error) => console.error(error),
     onclose: () => console.log('Stream closed'),
   },
 });
 await session.setWeightedPrompts({
   weightedPrompts: [{ text: 'Minimal techno with deep bass', weight: 1.0 }],
 });
 await session.setMusicGenerationConfig({
   musicGenerationConfig: { temperature: 1.1, guidance: 4.0 },
 });
 session.play();
```

**JavaScript in Node.js 22+ or a bundled app:** copy the client and its TypeScript types into your project with `curl -O https://YOUR-SERVER/sdk/genai.js -O https://YOUR-SERVER/sdk/genai.d.ts`, import `./genai.js` instead of `@google/genai`, and say where your server is: `new GoogleGenAI({ apiVersion: 'v1alpha', httpOptions: { baseUrl: 'https://YOUR-SERVER' } })`.

**Python:** install the client, then replace `google` with `lyria_rt` in your imports and say where your server is.

```bash
pip install "lyria-rt @ git+https://github.com/magenta/self-hosted-lyria-rt-alternative#subdirectory=clients/python"
```

```diff
 import asyncio
-from google import genai
-from google.genai import types
+from lyria_rt import genai
+from lyria_rt.genai import types

 client = genai.Client(
-    http_options={"api_version": "v1alpha"},
+    http_options={"api_version": "v1alpha", "base_url": "https://YOUR-SERVER"},  # or http://127.0.0.1:8080
 )

 async def main():
     async with client.aio.live.music.connect(model="models/lyria-realtime-exp") as session:
         await session.set_weighted_prompts(
             prompts=[types.WeightedPrompt(text="Minimal techno with deep bass", weight=1.0)]
         )
         await session.set_music_generation_config(
             config=types.LiveMusicGenerationConfig(temperature=1.1, guidance=4.0)
         )
         await session.play()
         async for message in session.receive():
             for chunk in message.server_content.audio_chunks:
                 play(chunk.data)  # 48 kHz stereo 16-bit PCM

 asyncio.run(main())
```

Instead of pip, you can copy `lyria_rt.py` from `https://YOUR-SERVER/sdk/lyria_rt.py` into your project; it only needs `pip install websockets`.

The rest of the API works as documented: `setWeightedPrompts`, `setMusicGenerationConfig`, `play`, `pause`, `stop`, `resetContext` and `close` (in Python, `set_weighted_prompts` and so on, plus `receive`), with audio arriving in `serverContent.audioChunks`. Pass an API key only if your server sets `APP_ACCESS_TOKEN`. To check your server from Python, run `python3 scripts/test_genai_sdk.py --url https://YOUR-SERVER`.

Each client is a single file that doesn't use Google's SDKs (the Python one needs only `websockets`), so SDK updates can't break your app, and your app can keep using the latest SDK for other Gemini APIs. See [`clients/`](clients/README.md).

### Or keep Google's SDK

Google's SDKs also work with your server if you only change how the client is created: `httpOptions: { baseUrl: 'https://YOUR-SERVER' }` in JavaScript, `http_options={"base_url": "https://YOUR-SERVER"}` in Python, plus `apiKey`/`api_key` set to any value. But both SDKs removed live music in version 3.10, so your app has to stay on 3.9 or earlier (`npm install @google/genai@3.9`, `pip install "google-genai<3.10"`). The Python SDK also always connects with `wss://`, so it needs an HTTPS server such as your Cloud Run URL. To check your server with it, run `python3 scripts/test_genai_sdk.py --url https://YOUR-SERVER --client google-genai`.

### What's different from Lyria RealTime

- **The model:** Magenta RealTime 2 makes the music. `models/lyria-realtime-exp` plays the server's default model (`mrt2_small`); ask for `models/mrt2_small` or `models/mrt2_base` to pick one ([compare them](#models)).
- **Settings:** `temperature`, `topK` and `guidance` work as before. `bpm`, `density`, `brightness`, `scale`, `muteBass`, `muteDrums`, `onlyBassAndDrums`, `seed` and `musicGenerationMode` are accepted but ignored, because Magenta RealTime 2 has no equivalent yet.
- **No prompt filtering:** the server never sends `filteredPrompt`.
- **API key:** none is needed, unless you set `APP_ACCESS_TOKEN` on the server; then that token is the key.
- **One stream at a time** by default, since there's one GPU. If someone else is already playing, `play` closes the connection with code 1013 (try again later). Set `MAX_CONCURRENT_STREAMS` to share the GPU.
- **Without a client library:** open a WebSocket to `wss://YOUR-SERVER/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateMusic` (`ws://` for a local server) and send the same JSON messages as the Gemini API (`setup`, `clientContent`, `musicGenerationConfig`, `playbackControl`).

## Try the demo apps

Open your server's URL in a browser and pick an app:

| App | How you play it |
| :--- | :--- |
| PromptDJ | Prompt sliders plus temperature, guidance and top-k |
| PromptDJ MIDI | 16 prompt knobs; map them to a MIDI controller with the MIDI button |
| Prompt DJ Kaoss | Drag a dot around an XY pad that blends four prompts |
| Lyria Snake | Play Snake; the genres you eat steer the music |

Each app has a bar in its bottom-left corner to switch apps and models. When the GPU has been idle, the first visit takes about a minute while it starts up; the page shows progress.

PromptDJ, Prompt DJ Kaoss and Lyria Snake are the original AI Studio apps with no code changes. AI Studio apps reach Lyria through a `genaiProxy.ts` shim, which the server also speaks, so you can host your own AI Studio app the same way: build it and put it in `app/static/apps/<name>/` (see [`frontends/README.md`](frontends/README.md)).

## Models

| Model | Size | Use it for |
| :--- | :--- | :--- |
| `mrt2_small` (default) | 230M parameters | Everyday use. Runs about 4× faster than real time on an L4. |
| `mrt2_base` | 2.4B parameters | Better sound. Just keeps up in real time on an L4. |

The big model loads the first time someone picks it (about 45 seconds on Cloud Run; music keeps playing meanwhile) and both stay loaded after that. On an M3 Max Mac, both run comfortably in real time.

## Deploy options

Set these in front of `deploy.sh`, e.g. `ACCESS_MODE=iap ./deploy/cloudrun/deploy.sh`. The full list is at the top of [`deploy.sh`](deploy/cloudrun/deploy.sh).

| Setting | What it does |
| :--- | :--- |
| `APP_ACCESS_TOKEN=...` | Require a key. API clients pass it as their API key; in the browser, enter it once in PromptDJ MIDI. |
| `ACCESS_MODE=iap` | Require Google sign-in (browser apps only). Grant access with `IAP_MEMBERS="user:a@example.com,group:b@example.com"`. Use this if your organization doesn't allow public services. |
| `ACCESS_MODE=private` | Only people with IAM access, through `gcloud run services proxy`. |
| `MAX_CONCURRENT_STREAMS=3` | Let up to 3 streams play at once on one GPU (fine with `mrt2_small`). |
| `MRT_MODELS=mrt2_small` | Offer only the small model (a ~10 GB smaller image). |
| `MRT_MODEL_SIZE=mrt2_base` | Make the big model the default (uses a larger 8 vCPU / 32 GiB instance). |
| `MIN_INSTANCES=1` | Keep a GPU running so nobody waits for startup (billed around the clock). |
| `IDLE_DISCONNECT_MIN=5` | Minutes before a paused stream is disconnected so the GPU can shut down. |
| `SKIP_BUILD=1` | Redeploy the last image with new settings. |
| `GCP_REGION`, `CLOUDRUN_SERVICE` | Region (default `us-central1`; it must offer Cloud Run L4 GPUs) and service name. |

To delete everything: `gcloud run services delete mrt2-prompt-dj --region=us-central1` and `gcloud artifacts repositories delete prompt-dj --location=us-central1`.

## Cost

- **About \$1.05/hr while the GPU runs** (L4 GPU plus the minimum CPU and memory Cloud Run requires).
- **\$0 when nobody is listening.** Paused streams disconnect after 5 minutes and Cloud Run then shuts the GPU down, usually within 15 minutes.
- **About \$1–2/month** to store the server image (less with `MRT_MODELS=mrt2_small`).

## Troubleshooting

- **"Quota exceeded" for GPUs:** request "Total Nvidia L4 GPU allocation without zonal redundancy" quota for Cloud Run in your region.
- **Public access couldn't be granted:** your organization blocks public services. Redeploy with `ACCESS_MODE=iap` (browser apps), or `ACCESS_MODE=private` and connect through `gcloud run services proxy`.
- **Connection closed with code 1013, or "already streaming to another listener":** someone else is playing. Wait, or raise `MAX_CONCURRENT_STREAMS`.
- **Connection closed with code 1008:** wrong API key (see `APP_ACCESS_TOKEN`) or an unknown model name.
- **`live.music.connect` throws "no longer supported":** your app uses Google's SDK 3.10 or newer. Switch to the client your server hosts ([Step 2](#step-2-point-your-app-at-it)), or pin the SDK to 3.9 or earlier.
- **Choppy audio behind a corporate proxy:** open PromptDJ MIDI with `?transport=http` added to the URL.
- **Anything else:** check the logs with `gcloud run services logs read mrt2-prompt-dj --region=us-central1 --limit=100`.

## Development

```bash
uv venv --python 3.12 && source .venv/bin/activate
uv pip install -e ".[dev]"
pytest                                                   # tests (no GPU needed)
./scripts/run_local.sh --mock                            # server + apps with a stand-in synth
(cd frontends && npm install && npm run build)           # rebuild the demo apps after editing them
python3 scripts/test_realtime_stream.py --url https://YOUR-SERVER   # check a deployment end to end
python3 scripts/test_genai_sdk.py --url https://YOUR-SERVER         # check it with the Python client
node tests/js_client_smoke.mjs --url https://YOUR-SERVER            # check it with the JavaScript client
```

How it works: MusicCoCa turns each prompt into a style embedding, and the weights blend them. Magenta RealTime 2 then generates 48 kHz stereo audio 40 ms at a time, and the server streams it to the client while staying about a second ahead of playback. The model runs with JAX on NVIDIA GPUs and with MLX on Macs. The Lyria RealTime protocol is implemented in [`app/lyria_compat.py`](app/lyria_compat.py), and the drop-in clients are in [`clients/`](clients/).

## License

The code, including the AI Studio apps in `frontends/`, is licensed under Apache 2.0. The Magenta RealTime 2 weights are released by Google under CC BY 4.0 (see the [model card](https://huggingface.co/google/magenta-realtime-2)).
