# syntax=docker/dockerfile:1
#
# proctoring-service — Python 3.12 / FastAPI (ultralytics YOLOv8, MediaPipe, OpenCV,
# face_recognition/dlib). Stateless and internal-only: called by assessment-service, never
# through the gateway. Build context: this directory.
#   docker build -t snaphire/proctoring-service .
#
# x86_64 only as written: the pinned mediapipe / dlib-bin wheels are what this was built and
# tested against. Building for arm64 (Graviton) is not verified.
#
# Deliberately a single stage: every dependency installs from a prebuilt wheel, so there is no
# compiler toolchain to leave behind in a build stage. A second stage would only make the build
# host store several GB of installed packages twice (once in the build cache, once in the image).

FROM python:3.12-slim-bookworm

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONUNBUFFERED=1

# Shared libraries the OpenCV wheels link against but do not bundle.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 10001 snaphire \
 && useradd --system --uid 10001 --gid snaphire --create-home --home-dir /home/snaphire snaphire

# ultralytics pulls in torch + torchvision. On Linux the default PyPI wheels bundle the CUDA
# runtime (several GB) which a CPU-only EC2 instance never uses, so the CPU-only wheels are
# installed first from PyTorch's own index; pip then treats the requirement as already satisfied.
# The default versions are the ones the local development virtualenv resolved to.
ARG TORCH_VERSION=2.14.0
ARG TORCHVISION_VERSION=0.29.0
RUN pip install --index-url https://download.pytorch.org/whl/cpu \
        "torch==${TORCH_VERSION}" "torchvision==${TORCHVISION_VERSION}"

WORKDIR /app
COPY requirements.txt .
# face_recognition is installed separately with --no-deps, exactly as run-dev.ps1 does: its
# declared `dlib` dependency would be compiled from source, while requirements.txt already
# provides the same module as the prebuilt dlib-bin wheel.
RUN pip install -r requirements.txt \
 && pip install --no-deps face_recognition==1.3.0

COPY --chown=snaphire:snaphire app ./app
# YOLOv8-nano weights are versioned in the repository; config.py resolves them at /app/models.
COPY --chown=snaphire:snaphire models ./models

# ultralytics and matplotlib each write a small settings/cache directory on import; point them
# at /tmp so they never depend on the home directory being writable. (ultralytics appends its
# own "Ultralytics" folder to YOLO_CONFIG_DIR and does not create missing parents.)
ENV PYTHONDONTWRITEBYTECODE=1 \
    YOLO_CONFIG_DIR=/tmp \
    MPLCONFIGDIR=/tmp/matplotlib
USER snaphire
EXPOSE 8094

# /health is served only once the detectors are loaded, and reports "UP" at that point.
HEALTHCHECK --interval=15s --timeout=5s --start-period=180s --retries=5 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if b'\"UP\"' in urllib.request.urlopen('http://127.0.0.1:8094/health', timeout=4).read() else 1)"]

# Exec form: uvicorn is PID 1 and handles SIGTERM itself. Binds 0.0.0.0 because callers are other
# containers (run-dev.ps1 binds 127.0.0.1 because there the caller is on the same host).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8094"]
