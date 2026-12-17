"""
The three detectors from the standalone AI-Proctoring-System's main.py, each wrapped so the
service still starts when one of its heavy libraries is missing (face_recognition in particular
needs dlib, which is often not installable on a given machine). A missing detector is reported via
/health and the corresponding check is simply skipped — it never silently turns into a violation.

  - YoloObjectDetector    -> person count + mobile phone (ultralytics YOLOv8, COCO classes 0/67)
  - MediapipeFaceMesh     -> face count + gaze direction (nose tip vs outer eye corners)
  - FaceIdentityVerifier  -> face encodings + distance to the candidate's reference photo
  - HaarFaceCounter       -> OpenCV-only face count, used only when mediapipe is unavailable
"""
import logging
from dataclasses import dataclass
from typing import Optional

import cv2
import numpy as np

logger = logging.getLogger(__name__)

GAZE_CENTER = "CENTER"
GAZE_LEFT = "LEFT"
GAZE_RIGHT = "RIGHT"
GAZE_UNKNOWN = "UNKNOWN"

# MediaPipe Face Mesh landmark indices used by the original system.
_RIGHT_EYE_OUTER = 33
_LEFT_EYE_OUTER = 263
_NOSE_TIP = 1


@dataclass
class ObjectDetection:
    person_count: int
    phone_detected: bool


@dataclass
class FaceMeshResult:
    face_count: int
    gaze: str


class YoloObjectDetector:
    def __init__(self, model_path: str, person_class_id: int, phone_class_id: int,
                 person_confidence: float, phone_confidence: float):
        from ultralytics import YOLO

        self._model = YOLO(model_path)
        self._person_class_id = person_class_id
        self._phone_class_id = phone_class_id
        self._person_confidence = person_confidence
        self._phone_confidence = phone_confidence

    def detect(self, image_bgr: np.ndarray) -> ObjectDetection:
        results = self._model(image_bgr, verbose=False, classes=[self._person_class_id, self._phone_class_id],
                              conf=min(self._person_confidence, self._phone_confidence))
        person_count = 0
        phone_detected = False
        for result in results:
            for box in result.boxes:
                cls = int(box.cls[0])
                confidence = float(box.conf[0])
                if cls == self._person_class_id and confidence >= self._person_confidence:
                    person_count += 1
                elif cls == self._phone_class_id and confidence >= self._phone_confidence:
                    phone_detected = True
        return ObjectDetection(person_count=person_count, phone_detected=phone_detected)


def classify_gaze(right_eye_outer_x: float, left_eye_outer_x: float, nose_x: float, threshold: float) -> str:
    """Horizontal head-turn direction from normalised landmark x-coordinates of an UNMIRRORED
    camera image, reported from the candidate's own point of view.

    The camera faces the candidate, so the candidate's left is the image's right: turning the head
    to their left moves the nose tip toward larger x. The offset is divided by the eye-corner
    distance so the same threshold holds at any distance from the camera.
    """
    eye_distance = abs(left_eye_outer_x - right_eye_outer_x)
    if eye_distance < 1e-6:
        return GAZE_UNKNOWN
    offset = (nose_x - (left_eye_outer_x + right_eye_outer_x) / 2.0) / eye_distance
    if offset > threshold:
        return GAZE_LEFT
    if offset < -threshold:
        return GAZE_RIGHT
    return GAZE_CENTER


class MediapipeFaceMesh:
    def __init__(self, gaze_threshold: float, max_faces: int = 3):
        import mediapipe as mp

        # static_image_mode: frames arrive seconds apart, so there is no motion continuity for the
        # video-mode tracker to exploit — every frame is detected from scratch.
        self._mesh = mp.solutions.face_mesh.FaceMesh(
            static_image_mode=True, max_num_faces=max_faces, refine_landmarks=False, min_detection_confidence=0.5,
        )
        self._gaze_threshold = gaze_threshold

    def analyze(self, image_bgr: np.ndarray) -> FaceMeshResult:
        result = self._mesh.process(cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB))
        faces = result.multi_face_landmarks or []
        if not faces:
            return FaceMeshResult(face_count=0, gaze=GAZE_UNKNOWN)

        # With several faces in view, gaze is judged on the largest (closest) one — the candidate.
        def eye_span(face) -> float:
            return abs(face.landmark[_LEFT_EYE_OUTER].x - face.landmark[_RIGHT_EYE_OUTER].x)

        primary = max(faces, key=eye_span)
        gaze = classify_gaze(
            primary.landmark[_RIGHT_EYE_OUTER].x,
            primary.landmark[_LEFT_EYE_OUTER].x,
            primary.landmark[_NOSE_TIP].x,
            self._gaze_threshold,
        )
        return FaceMeshResult(face_count=len(faces), gaze=gaze)


class HaarFaceCounter:
    """OpenCV's bundled frontal-face cascade — far less accurate than Face Mesh, but needs nothing
    beyond opencv-python, so NO_FACE / multiple-face checks keep working without mediapipe."""

    def __init__(self):
        path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        self._cascade = cv2.CascadeClassifier(path)
        if self._cascade.empty():
            raise RuntimeError(f"Could not load Haar cascade from {path}")

    def analyze(self, image_bgr: np.ndarray) -> FaceMeshResult:
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        faces = self._cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=6, minSize=(60, 60))
        return FaceMeshResult(face_count=len(faces), gaze=GAZE_UNKNOWN)


class FaceIdentityVerifier:
    def __init__(self, tolerance: float):
        import face_recognition

        self._fr = face_recognition
        self.tolerance = tolerance

    def encode_faces(self, image_bgr: np.ndarray, upsample: int = 0) -> list[list[float]]:
        rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
        locations = self._fr.face_locations(rgb, number_of_times_to_upsample=upsample, model="hog")
        if not locations:
            return []
        return [encoding.tolist() for encoding in self._fr.face_encodings(rgb, known_face_locations=locations)]

    def best_distance(self, reference: list[float], encodings: list[list[float]]) -> Optional[float]:
        if not encodings:
            return None
        distances = self._fr.face_distance([np.asarray(e) for e in encodings], np.asarray(reference))
        return float(np.min(distances))


def _try_load(label: str, factory):
    try:
        detector = factory()
        logger.info("%s loaded", label)
        return detector
    except Exception as e:  # noqa: BLE001 — any import/model failure just disables this check
        logger.warning("%s unavailable, its checks will be skipped: %s", label, e)
        return None


def load_detectors(settings):
    object_detector = _try_load("YOLO object detector", lambda: YoloObjectDetector(
        settings.YOLO_MODEL_PATH, settings.PERSON_CLASS_ID, settings.PHONE_CLASS_ID,
        settings.PERSON_CONFIDENCE, settings.PHONE_CONFIDENCE,
    ))
    face_mesh = _try_load("MediaPipe Face Mesh", lambda: MediapipeFaceMesh(settings.GAZE_OFFSET_THRESHOLD))
    if face_mesh is None:
        face_mesh = _try_load("OpenCV Haar face counter (fallback)", HaarFaceCounter)
    identity = _try_load("face_recognition identity verifier", lambda: FaceIdentityVerifier(settings.FACE_MATCH_TOLERANCE))
    return object_detector, face_mesh, identity
