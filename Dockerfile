# Production GPU container for Google Cloud Run (NVIDIA L4) and local Docker.
#
# Build defaults to `mrt2_small` (230M, ~1.6 GB assets) pre-baked into the image
# for fast scale-to-zero cold starts. To deploy `mrt2_base` (2.4B, ~9.7 GB), pass:
#   --build-arg MRT_MODEL_SIZE=mrt2_base --build-arg PREFETCH_WEIGHTS=0
# (or PREFETCH_WEIGHTS=1 if you prefer baking weights into the image).

FROM python:3.12-slim

ARG MRT_MODEL_SIZE=mrt2_small
ARG PREFETCH_WEIGHTS=1

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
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
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.6.14 /uv /usr/local/bin/uv

WORKDIR /app

COPY pyproject.toml ./
COPY app ./app

RUN uv pip install --system --no-cache \
    ".[cuda]"

# Optionally pre-fetch MusicCoCa + MRT2 checkpoint at image build time so
# scale-to-zero Cloud Run instances skip multi-GB downloads on cold boot.
RUN mkdir -p /app/cache/jax_cache && \
    if [ "${PREFETCH_WEIGHTS}" = "1" ]; then \
      python3 -c "from pathlib import Path; from app.assets import ensure_mrt2_assets; ensure_mrt2_assets(Path('/app/cache/magenta-rt-v3'), '${MRT_MODEL_SIZE}', 'gcs')"; \
    fi

# Drop root privileges for runtime security.
RUN useradd --create-home --shell /bin/bash appuser && \
    chown -R appuser:appuser /app
USER appuser

EXPOSE 8080

CMD ["sh", "-c", "python3 -m app.server --host ${HOST} --port ${PORT}"]
