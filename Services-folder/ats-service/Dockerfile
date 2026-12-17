# syntax=docker/dockerfile:1
#
# ats-service — Python 3.12 / FastAPI (motor, aio-pika, sentence-transformers).
# Build context: this directory.
#   docker build -t snaphire/ats-service .
#
# Python 3.12 matches the interpreter this service's local virtualenv is built with.
#
# Deliberately a single stage: every dependency installs from a prebuilt wheel, so there is no
# compiler toolchain to leave behind in a build stage. A second stage would only make the build
# host store the ~1.5 GB of installed packages twice (once in the build cache, once in the image).

FROM python:3.12-slim-bookworm

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf-cache \
    HF_HUB_DISABLE_TELEMETRY=1

RUN groupadd --system --gid 10001 snaphire \
 && useradd --system --uid 10001 --gid snaphire --create-home --home-dir /home/snaphire snaphire

# sentence-transformers pulls in torch. On Linux the default PyPI wheel bundles the CUDA runtime
# (several GB) which a CPU-only EC2 instance never uses, so the CPU-only wheel is installed first
# from PyTorch's own index; pip then treats the requirement as already satisfied. The default
# version is the one the local development virtualenv resolved to.
ARG TORCH_VERSION=2.14.0
RUN pip install --index-url https://download.pytorch.org/whl/cpu "torch==${TORCH_VERSION}"

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

# Bake all-MiniLM-L6-v2 into the image. semantic_similarity.py loads it with
# local_files_only=True first, so the container starts without any call to huggingface.co and
# needs neither a writable cache nor outbound access to the Hub at runtime.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')" \
 && chown -R snaphire:snaphire /opt/hf-cache

COPY --chown=snaphire:snaphire app ./app

ENV PYTHONDONTWRITEBYTECODE=1
USER snaphire
EXPOSE 8092

# /health is served only after the lifespan startup (MongoDB client, RabbitMQ, model preload)
# has completed, so a 200 here means the service is actually ready.
HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=5 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8092/health', timeout=4).status == 200 else 1)"]

# Exec form: uvicorn is PID 1, handles SIGTERM itself and runs the lifespan shutdown
# (cancels the consumer, closes RabbitMQ and MongoDB).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8092"]
