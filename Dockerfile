# syntax=docker/dockerfile:1
# Production GPU container for Google Cloud Run (NVIDIA L4) and local Docker.
#
# Two stages:
#   runtime  Python/CUDA/JAX dependencies + model weights (~10-20 GB, slow to
#            build and push, rarely changes).
#   app      The server code on top (small, changes often).
# A plain `docker build .` builds both. Cloud Build (deploy/cloudrun/cloudbuild.yaml)
# builds `--target=runtime` once per dependency/model set, pushes it under a
# content-hash tag, and later builds only the app stage on top of it with
# `--build-arg BASE_IMAGE=<that image>`, so redeploys never rebuild or re-push
# the multi-GB layers.
#
# Defaults to `mrt2_small` (230M, ~1.7 GB of assets) baked into the image for
# fast scale-to-zero cold starts. For `mrt2_base` (2.4B, ~10.4 GB of assets):
#   --build-arg MRT_MODEL_SIZE=mrt2_base
# Add models to the in-app picker with --build-arg MRT_MODELS="mrt2_small;mrt2_base".
# Pass --build-arg PREFETCH_WEIGHTS=0 to download weights at container start.

ARG BASE_IMAGE=runtime

FROM python:3.12-slim AS runtime

ARG MRT_MODEL_SIZE=mrt2_small
ARG PREFETCH_WEIGHTS=1

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HOST=0.0.0.0 \
    PORT=8080 \
    MRT_MODEL_SIZE=${MRT_MODEL_SIZE} \
    MRT_CHUNK_FRAMES=5 \
    MRT_DTYPE=auto \
    MRT_CAST_PARAMS=1 \
    MRT_DOWNLOAD_SOURCE=gcs \
    MAX_CONCURRENT_STREAMS=1 \
    MAGENTA_HOME=/app/cache \
    JAX_COMPILATION_CACHE_DIR=/app/cache/jax_cache

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      libsndfile1 \
      libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 1000 --shell /bin/bash appuser

WORKDIR /app

# 1) Python dependencies: JAX + CUDA 12 wheels + magenta-rt (largest layer).
#    Only invalidated when pyproject.toml changes.
COPY pyproject.toml ./
RUN pip install --no-cache-dir uv \
    && uv pip install --system --no-cache -r pyproject.toml --extra cuda \
    && python3 -c "import jax, flax, sequence_layers, ai_edge_litert, magenta_rt; print('jax', jax.__version__, '| magenta_rt', magenta_rt.__version__)" \
    && uv pip freeze --system > /app/requirements.lock.txt

# 2) Model weights: MusicCoCa text encoder/mapper/quantizer + MRT2 checkpoint.
#    Files stay root-owned/world-readable; only directories are handed to the
#    runtime user (a recursive chown would duplicate the multi-GB layer).
COPY app/__init__.py app/config.py app/assets.py /app/app/
RUN mkdir -p /app/cache/jax_cache \
    && if [ "${PREFETCH_WEIGHTS}" = "1" ]; then \
         python3 -c "import logging; logging.basicConfig(level=logging.INFO); from pathlib import Path; from app.assets import ensure_mrt2_assets; ensure_mrt2_assets(Path('/app/cache/magenta-rt-v3'), '${MRT_MODEL_SIZE}', 'gcs')"; \
       fi \
    && find /app/cache -type d -exec chown appuser:appuser {} +

# 2b) Extra models for the in-app model picker, e.g. MRT_MODELS="mrt2_small;mrt2_base"
#     (comma/semicolon separated). They load on first use and share the GPU.
#     Declared after the layers above so adding models keeps those cached.
ARG MRT_MODELS=""
RUN if [ "${PREFETCH_WEIGHTS}" = "1" ] && [ -n "${MRT_MODELS}" ]; then \
      for m in $(echo "${MRT_MODELS}" | tr ',;+' '   '); do \
        [ "$m" = "${MRT_MODEL_SIZE}" ] && continue; \
        python3 -c "import logging; logging.basicConfig(level=logging.INFO); from pathlib import Path; from app.assets import ensure_mrt2_assets; ensure_mrt2_assets(Path('/app/cache/magenta-rt-v3'), '$m', 'gcs')" || exit 1; \
      done; \
    fi \
    && find /app/cache -type d -exec chown appuser:appuser {} +
ENV MRT_MODELS=${MRT_MODELS}

# 3) Application code (small; changes most often).
FROM ${BASE_IMAGE} AS app
COPY app /app/app
COPY clients /app/clients
COPY scripts /app/scripts

USER appuser
EXPOSE 8080

CMD ["sh", "-c", "exec python3 -m app.server --host \"${HOST}\" --port \"${PORT}\""]
