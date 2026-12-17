"""
Pure, deterministic violation rules over detector outputs — no models involved, so every rule is
unit-testable without a camera, YOLO weights, or dlib. Each rule mirrors a "cheating condition" in
the standalone AI-Proctoring-System's main.py; NO_FACE is new (the desktop app only ever looked
at whoever sat in front of it, a web exam also has to notice the candidate walking away).

`None` inputs mean "that detector is not available" and never produce a violation on their own.
"""
from dataclasses import dataclass
from typing import Optional

from app.analyzer.detectors import GAZE_LEFT, GAZE_RIGHT

HIGH = "HIGH"
MEDIUM = "MEDIUM"
LOW = "LOW"


@dataclass(frozen=True)
class Violation:
    type: str
    severity: str
    message: str


def evaluate_frame(
    person_count: Optional[int],
    phone_detected: Optional[bool],
    face_count: Optional[int],
    gaze: Optional[str],
    identity_matched: Optional[bool],
) -> list[Violation]:
    violations: list[Violation] = []

    if face_count == 0 or (face_count is None and person_count == 0):
        violations.append(Violation("NO_FACE", MEDIUM, "No face detected — the candidate is not visible to the camera."))

    if (person_count or 0) > 1 or (face_count or 0) > 1:
        seen = max(person_count or 0, face_count or 0)
        violations.append(Violation("MULTIPLE_PERSONS", HIGH, f"{seen} people detected in the camera view."))

    if phone_detected:
        violations.append(Violation("PHONE_DETECTED", HIGH, "A mobile phone was detected in the camera view."))

    if gaze in (GAZE_LEFT, GAZE_RIGHT) and (face_count or 0) >= 1:
        direction = "left" if gaze == GAZE_LEFT else "right"
        violations.append(Violation("LOOKING_AWAY", LOW, f"Candidate is looking away from the screen ({direction})."))

    if identity_matched is False:
        violations.append(Violation("FACE_MISMATCH", HIGH, "The face in view does not match the candidate's verification photo."))

    return violations


def evaluate_reference(face_count: Optional[int], person_count: Optional[int], phone_detected: Optional[bool]) -> Optional[str]:
    """Returns the reason a verification photo is rejected, or None if it is acceptable."""
    if face_count is None:
        return None if person_count == 1 else "Make sure you are clearly visible in the camera."
    if face_count == 0:
        return "No face detected. Face the camera in good lighting and try again."
    if face_count > 1 or (person_count or 0) > 1:
        return "More than one person is visible. Only you should be in the camera view."
    if phone_detected:
        return "A mobile phone is visible. Put it away before starting the assessment."
    return None
