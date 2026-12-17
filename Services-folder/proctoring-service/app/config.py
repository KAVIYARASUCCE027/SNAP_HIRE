"""
Environment configuration, read from the shared root .env exactly like ats-service (loaded into
the process environment by run-dev.ps1). This service is deliberately stateless — no MongoDB, no
RabbitMQ: assessment-service owns every proctoring record (sessions, events, evidence) and calls
this service only to run the detection pipeline on one image at a time.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

_SERVICE_ROOT = Path(__file__).resolve().parent.parent


def _missing(name: str) -> str:
    raise RuntimeError(f"Required environment variable {name} is not set")


class Settings:
    SERVICE_NAME = "proctoring-service"
    PORT = int(os.getenv("PROCTORING_SERVICE_PORT", "8094"))

    # Same shared secret every other service validates against. Only assessment-service's minted
    # system token (sub "system:assessment-service", role ADMIN) may call the analysis endpoints.
    # No default on purpose: a fallback committed to source would let anyone mint valid tokens.
    JWT_SECRET = os.getenv("JWT_SECRET") or _missing("JWT_SECRET")

    # YOLOv8 nano weights — the same file the standalone AI-Proctoring-System ships with.
    YOLO_MODEL_PATH = os.getenv("YOLO_MODEL_PATH", str(_SERVICE_ROOT / "models" / "yolov8n.pt"))
    # COCO class ids used by the original main.py: 0 = person, 67 = cell phone.
    PERSON_CLASS_ID = 0
    PHONE_CLASS_ID = 67
    PERSON_CONFIDENCE = float(os.getenv("PROCTORING_PERSON_CONFIDENCE", "0.50"))
    PHONE_CONFIDENCE = float(os.getenv("PROCTORING_PHONE_CONFIDENCE", "0.35"))

    # face_recognition match threshold — the original system accepted a match below 0.5.
    FACE_MATCH_TOLERANCE = float(os.getenv("PROCTORING_FACE_MATCH_TOLERANCE", "0.50"))

    # Gaze: horizontal offset of the nose tip from the midpoint of the outer eye corners, as a
    # fraction of the eye-corner distance. The original used a fixed 20px offset on a 640px frame,
    # which only worked at one seating distance; normalising by eye distance keeps the same
    # sensitivity whether the candidate sits close to or far from the camera.
    GAZE_OFFSET_THRESHOLD = float(os.getenv("PROCTORING_GAZE_OFFSET_THRESHOLD", "0.18"))

    # Frames are downscaled to this width before analysis (the original analysed 320x240 for
    # YOLO/mediapipe) — keeps per-frame latency low on CPU-only machines.
    ANALYSIS_WIDTH = int(os.getenv("PROCTORING_ANALYSIS_WIDTH", "640"))

    # Hard cap on decoded image size, independent of the cap assessment-service enforces.
    MAX_IMAGE_BYTES = int(os.getenv("PROCTORING_MAX_IMAGE_BYTES", str(2 * 1024 * 1024)))


settings = Settings()
