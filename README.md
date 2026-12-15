# Prompt DJ — Magenta RealTime 2 (One-Click Migration Kit)

> **A drop-in, live-streaming "Prompt DJ" replacement for the retiring Lyria RealTime API (`lyria-realtime-exp`), powered by open-weights [Magenta RealTime 2 (MRT2)](https://huggingface.co/google/magenta-realtime-2) with one-click deployments for Google Colab, Modal, and Google Cloud Run.**

Choose **`mrt2_small` (230M)** for ultra-fast streaming on free T4 GPUs, or **`mrt2_base` (2.4B)** for full studio quality on NVIDIA L4 GPUs — both using the same FastAPI + binary WebSocket server and click-free 48 kHz stereo `AudioWorklet` Prompt DJ UI.

---

## One-Click Launch Options

### 1. Google Colab (Free T4 GPU — $0/month)
[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/magenta/lyria-rt-migration/blob/main/notebooks/Prompt_DJ_MRT2.ipynb)

Runs directly on Google Colab's free T4 (`mrt2_small`) or Colab Pro L4 (`mrt2_base`). Renders the live Prompt DJ UI inline inside the notebook with zero external accounts, plus an optional one-click `cloudflared` public URL for iPads / collaborators.

1. Click the **Open in Colab** badge above (or open [`notebooks/Prompt_DJ_MRT2.ipynb`](notebooks/Prompt_DJ_MRT2.ipynb)).
2. Select **Runtime → Change runtime type → T4 GPU** (or **L4 GPU** for `mrt2_base`).
3. Click **Runtime → Run all** (Cell 2 verifies `RTF < 1.0` on your GPU; Cell 3 launches Prompt DJ).

### 2. Modal (Serverless L4/T4 GPU — Free inside 30 USD/mo Starter Tier)
Scales to zero after 3 minutes of inactivity (`$0` idle), persists checkpoints and the XLA compilation cache in a `modal.Volume`, and serves native WebSockets over HTTPS.

```bash
# Default: mrt2_small (230M) on NVIDIA L4 (~37 hrs/mo free)
./deploy/modal/deploy.sh

# Full quality: mrt2_base (2.4B) on NVIDIA L4
MRT_MODEL_SIZE=mrt2_base ./deploy/modal/deploy.sh

# Cheapest GPU: mrt2_small on NVIDIA T4 (~50 hrs/mo free, auto-FP16)
MRT_MODEL_SIZE=mrt2_small MRT_GPU=T4 ./deploy/modal/deploy.sh

# Run a headless GPU real-time RTF benchmark on Modal:
uvx modal run deploy/modal/modal_app.py
```

### 3. Google Cloud Run (NVIDIA L4 GPU, Scale-to-Zero — ~0.85 USD/hr active, $0 idle)
[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://console.cloud.google.com/cloudshell/open?cloudshell_git_repo=https://github.com/magenta/lyria-rt-migration)
[![Run on Google Cloud](https://deploy.cloud.run/button.svg)](https://deploy.cloud.run?git_repo=https://github.com/magenta/lyria-rt-migration)

Ideal for persistent team endpoints and academic collaborations (e.g., UCSF CHIME using [Google Cloud Research Credits](https://edu.google.com/programs/credits/research/) + GCP HIPAA/BAA). No local Docker required — builds remotely via Cloud Build and pre-bakes weights for fast cold boots.

```bash
# Deploy mrt2_small on Cloud Run L4 (scale-to-zero, non-zonal cost-optimized)
GCP_PROJECT=your-gcp-project ./deploy/cloudrun/deploy.sh

# Deploy mrt2_base (2.4B) on Cloud Run L4 (32 GiB RAM, 8 vCPU)
GCP_PROJECT=your-gcp-project MRT_MODEL_SIZE=mrt2_base ./deploy/cloudrun/deploy.sh

# Optional: protect with a shared access token
GCP_PROJECT=your-gcp-project APP_ACCESS_TOKEN="$(openssl rand -hex 24)" ./deploy/cloudrun/deploy.sh
```

> **Note on the Cloud Run button:** `deploy.cloud.run` reads `app.json` + `Dockerfile`; after it opens Cloud Shell, make sure GPU attachment (`--gpu=1 --gpu-type=nvidia-l4 --no-gpu-zonal-redundancy`) is enabled, or run `./deploy/cloudrun/deploy.sh` directly in Cloud Shell for guaranteed L4 provisioning.

---

## Model Size & GPU Matrix

| Model | Params | Checkpoint Size | Auto GPU Precision | Recommended GPU | Typical Cold Download |
| :--- | ---: | ---: | :--- | :--- | :--- |
| **`mrt2_small`** (default) | 230M | ~1.05 GB (+0.55 GB MusicCoCa) | `float16` on T4 · `bfloat16` on L4+ | Free Colab T4, Modal T4/L4, Cloud Run L4 | ~10s from GCS |
| **`mrt2_base`** | 2.4B | ~9.16 GB (+0.55 GB MusicCoCa) | `bfloat16` (downcast Depthformer weights -> ~5.5 GB VRAM) | Cloud Run L4, Modal L4, Colab Pro L4/A100 | ~45s from GCS (cached in Modal Volume / Docker image) |

### Why It Streams Smoothly on T4 and L4 GPUs
1. **Turing T4 Auto-FP16:** Standard `magenta-rt` defaults to `bfloat16`, which NVIDIA T4 (Turing) emulates in slow FP32. `app/engine.py` detects T4/V100 GPUs and switches `compute_dtype` to native `float16` tensor cores automatically while keeping L4/A100/H100 on `bfloat16`.
2. **Low-RAM GPU Streaming Loader:** `.safetensors` weights are streamed tensor-by-tensor onto the GPU with large 2D+ Depthformer matmul kernels cast to `compute_dtype` (while SpectroStream and LayerNorm/biases remain `float32`), halving VRAM and memory-bandwidth latency.
3. **Sub-millisecond Prompt Blending:** MusicCoCa text embeddings (`use_mapper=True`) are LRU-cached per prompt string, so sweeping Prompt DJ knobs linearly blends cached 768-dim vectors and runs only the ~1 ms RVQ quantizer.
4. **Dual Transport (WebSocket + HTTP Fallback):** Uses binary WebSockets (`/ws`, 48 kHz 16-bit stereo PCM in 200 ms micro-chunks) everywhere, and automatically falls back to chunked NDJSON streaming (`/api/stream/{id}`) if a restrictive iframe proxy (such as Colab's inline preview) strips WebSocket upgrades.

---

## Local Development & Verification

```bash
# 1. Create a Python 3.12 environment and install dev dependencies
uv venv --python 3.12
source .venv/bin/activate
uv pip install -e ".[dev]"

# 2. Run unit, security, and local real-time streaming tests (CPU mock synth)
pytest -v

# 3. Preview the Prompt DJ web UI locally on CPU (mock synth)
MRT_MOCK=1 python3 -m app.server --host 127.0.0.1 --port 8000
# Open http://127.0.0.1:8000

# 4. Verify real-time streaming (TTFA, RTF < 1.0, mid-stream steering, non-silent stereo PCM)
# against ANY live deployment (Modal, Cloud Run, Colab tunnel, or localhost):
python3 scripts/test_realtime_stream.py --url https://your-deployment-url --duration 12 --save-wav test.wav
```

---

## Security & Verification Checklist

- **Strict CSP & XSS Prevention:** No `unsafe-inline` / `unsafe-eval`, zero external CDN scripts/styles, and zero `innerHTML`/`outerHTML`/`document.write` usage in `app/static/app.js` (all DOM/SVG dials built via `createElement` / `createElementNS`).
- **Input Validation & Rate Limiting:** Allow-listed model sizes, bounded prompt count (≤16) & length (≤200 chars), clamped finite weights (`[0.0, 2.0]`), path-traversal-proof asset paths, per-IP rate limiting, and `MAX_CONCURRENT_STREAMS` GPU guard.
- **Access Control:** Set `APP_ACCESS_TOKEN` in shared/clinical environments (e.g., UCSF CHIME) to enforce fail-closed Bearer auth on all API and WebSocket endpoints (kept strictly in JS memory, never `localStorage` or URL query parameters). When `APP_ACCESS_TOKEN` is unset, the server runs in open single-user sandbox mode.
- **Test Binding:** All local tests bind strictly to `127.0.0.1`.

## License

Code is licensed under **Apache 2.0**. Magenta RealTime 2 model weights are distributed by Google under **CC BY 4.0** (see [MODEL-MRT2.md](https://huggingface.co/google/magenta-realtime-2)).
