import threading
import time
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from app.analyzer.detectors import GAZE_CENTER, GAZE_UNKNOWN, MediapipeFaceMesh
from app.analyzer.image_io import resize_to_width
from app.analyzer.rules import Violation, evaluate_frame, evaluate_reference


@dataclass
class FrameAnalysis:
    person_count: Optional[int]
    phone_detected: Optional[bool]
    face_count: Optional[int]
    gaze: str
    identity_checked: bool
    identity_matched: Optional[bool]
    identity_distance: Optional[float]
    violations: list[Violation] = field(default_factory=list)
    processing_ms: int = 0


@dataclass
class ReferenceAnalysis:
    accepted: bool
    reason: Optional[str]
    face_count: Optional[int]
    encoding: Optional[list[float]]
    processing_ms: int = 0


class ProctoringAnalyzer:
    """Runs the detection pipeline on one still image at a time.

    Detector calls are serialised behind a lock: MediaPipe graphs and the YOLO predictor are not
    safe to drive from several threads at once, and FastAPI runs these sync endpoints on a thread
    pool. Horizontal scaling is by adding uvicorn workers (each loads its own models), not threads.
    """

    def __init__(self, object_detector, face_mesh, identity_verifier, analysis_width: int):
        self._objects = object_detector
        self._faces = face_mesh
        self._identity = identity_verifier
        self._width = analysis_width
        self._lock = threading.Lock()

    @property
    def capabilities(self) -> dict:
        return {
            "objectDetection": self._objects is not None,
            "faceCounting": self._faces is not None,
            "gazeTracking": isinstance(self._faces, MediapipeFaceMesh),
            "identityVerification": self._identity is not None,
        }

    def warm_up(self) -> None:
        """First inference on each model is several times slower than steady state — pay that at
        startup instead of on a candidate's first frame."""
        self.analyze_frame(np.zeros((480, 640, 3), dtype=np.uint8), reference_encoding=None)

    def analyze_reference(self, image: np.ndarray) -> ReferenceAnalysis:
        started = time.perf_counter()
        image = resize_to_width(image, self._width)
        with self._lock:
            objects = self._objects.detect(image) if self._objects else None
            faces = self._faces.analyze(image) if self._faces else None
            # Upsample once for the reference photo — it is taken once, so accuracy beats speed.
            encodings = self._identity.encode_faces(image, upsample=1) if self._identity else None

        face_count = faces.face_count if faces else (len(encodings) if encodings is not None else None)
        reason = evaluate_reference(
            face_count,
            objects.person_count if objects else None,
            objects.phone_detected if objects else None,
        )

        encoding = None
        if reason is None and encodings is not None:
            if len(encodings) == 1:
                encoding = encodings[0]
            else:
                reason = "Your face could not be captured clearly enough for identity verification. Face the camera directly in good lighting and try again."

        return ReferenceAnalysis(
            accepted=reason is None,
            reason=reason,
            face_count=face_count,
            encoding=encoding,
            processing_ms=_elapsed_ms(started),
        )

    def analyze_frame(self, image: np.ndarray, reference_encoding: Optional[list[float]]) -> FrameAnalysis:
        started = time.perf_counter()
        image = resize_to_width(image, self._width)
        with self._lock:
            objects = self._objects.detect(image) if self._objects else None
            faces = self._faces.analyze(image) if self._faces else None
            encodings = self._identity.encode_faces(image) if self._should_check_identity(faces, reference_encoding) else None

        identity_matched = None
        distance = None
        if encodings:
            distance = self._identity.best_distance(reference_encoding, encodings)
            identity_matched = distance is not None and distance < self._identity.tolerance

        person_count = objects.person_count if objects else None
        phone_detected = objects.phone_detected if objects else None
        face_count = faces.face_count if faces else None
        gaze = faces.gaze if faces else GAZE_UNKNOWN

        return FrameAnalysis(
            person_count=person_count,
            phone_detected=phone_detected,
            face_count=face_count,
            gaze=gaze,
            identity_checked=identity_matched is not None,
            identity_matched=identity_matched,
            identity_distance=round(distance, 4) if distance is not None else None,
            violations=evaluate_frame(person_count, phone_detected, face_count, gaze, identity_matched),
            processing_ms=_elapsed_ms(started),
        )


    def _should_check_identity(self, faces, reference_encoding) -> bool:
        """Identity is only judged on a frontal face. face_recognition's encodings drift sharply with
        head yaw: on the sample images shipped with the original system, the verified candidate
        turned ~45 degrees scored 0.50 against their own reference (frontal frames: 0.21-0.26),
        right on the 0.50 match threshold — three such frames would auto-terminate a genuine
        candidate. A turned head is already reported as LOOKING_AWAY, and a frame skipped here
        neither extends nor resets the mismatch streak, so an impostor facing the camera is still
        caught on their next frontal frame."""
        if self._identity is None or not reference_encoding:
            return False
        if isinstance(self._faces, MediapipeFaceMesh):
            return faces is not None and faces.face_count >= 1 and faces.gaze == GAZE_CENTER
        return True


def _elapsed_ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)
