import base64
import json
import time

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from jwcrypto import jwe

from app.analyzer.detectors import (
    GAZE_CENTER,
    GAZE_LEFT,
    GAZE_RIGHT,
    GAZE_UNKNOWN,
    FaceMeshResult,
    MediapipeFaceMesh,
    ObjectDetection,
    classify_gaze,
)
from app.analyzer.image_io import InvalidImageError, decode_image
from app.analyzer.pipeline import ProctoringAnalyzer
from app.analyzer.rules import evaluate_frame, evaluate_reference
from app.config import settings
from app.main import app
from app.security import key_for


def _types(violations):
    return {v.type for v in violations}


# ---------------------------------------------------------------- rules

def test_clean_frame_has_no_violations():
    assert evaluate_frame(person_count=1, phone_detected=False, face_count=1, gaze=GAZE_CENTER, identity_matched=True) == []


def test_each_cheating_condition_from_the_original_system_is_flagged():
    violations = evaluate_frame(person_count=2, phone_detected=True, face_count=2, gaze=GAZE_LEFT, identity_matched=False)
    assert _types(violations) == {"MULTIPLE_PERSONS", "PHONE_DETECTED", "LOOKING_AWAY", "FACE_MISMATCH"}
    assert {v.severity for v in violations if v.type != "LOOKING_AWAY"} == {"HIGH"}


def test_empty_frame_is_no_face_but_not_looking_away():
    violations = evaluate_frame(person_count=0, phone_detected=False, face_count=0, gaze=GAZE_UNKNOWN, identity_matched=None)
    assert _types(violations) == {"NO_FACE"}


def test_unavailable_detectors_never_produce_violations():
    assert evaluate_frame(person_count=None, phone_detected=None, face_count=None, gaze=GAZE_UNKNOWN, identity_matched=None) == []


def test_reference_photo_must_show_exactly_one_person():
    assert evaluate_reference(face_count=1, person_count=1, phone_detected=False) is None
    assert "No face" in evaluate_reference(face_count=0, person_count=1, phone_detected=False)
    assert "More than one" in evaluate_reference(face_count=2, person_count=2, phone_detected=False)
    assert "phone" in evaluate_reference(face_count=1, person_count=1, phone_detected=True)


# ---------------------------------------------------------------- gaze

def test_gaze_is_centered_when_nose_sits_between_eye_corners():
    assert classify_gaze(0.40, 0.60, 0.50, threshold=0.18) == GAZE_CENTER


def test_gaze_direction_is_reported_from_the_candidates_point_of_view():
    # Unmirrored image: the candidate turning to THEIR left moves the nose toward larger x.
    assert classify_gaze(0.40, 0.60, 0.56, threshold=0.18) == GAZE_LEFT
    assert classify_gaze(0.40, 0.60, 0.44, threshold=0.18) == GAZE_RIGHT


def test_gaze_threshold_scales_with_distance_from_camera():
    # Same relative head turn, face twice as far away (eye span halved) -> same classification.
    assert classify_gaze(0.45, 0.55, 0.53, threshold=0.18) == GAZE_LEFT


# ---------------------------------------------------------------- image decoding

def _jpeg_data_url(width=320, height=240) -> str:
    ok, buffer = cv2.imencode(".jpg", np.full((height, width, 3), 127, dtype=np.uint8))
    assert ok
    return "data:image/jpeg;base64," + base64.b64encode(buffer.tobytes()).decode()


def test_decodes_browser_canvas_data_url():
    image = decode_image(_jpeg_data_url(), max_bytes=1_000_000)
    assert image.shape == (240, 320, 3)


@pytest.mark.parametrize("bad", ["", "not-base64!!", "data:text/plain;base64,aGVsbG8=", base64.b64encode(b"hello").decode()])
def test_rejects_undecodable_images(bad):
    with pytest.raises(InvalidImageError):
        decode_image(bad, max_bytes=1_000_000)


def test_rejects_oversized_images():
    with pytest.raises(InvalidImageError):
        decode_image(_jpeg_data_url(), max_bytes=10)


# ---------------------------------------------------------------- pipeline with fake detectors

class FakeObjects:
    def __init__(self, persons=1, phone=False):
        self.result = ObjectDetection(persons, phone)

    def detect(self, image):
        return self.result


class FakeFaces:
    def __init__(self, faces=1, gaze=GAZE_CENTER):
        self.result = FaceMeshResult(faces, gaze)

    def analyze(self, image):
        return self.result


class FakeIdentity:
    tolerance = 0.5

    def __init__(self, encodings, distance):
        self.encodings = encodings
        self.distance = distance

    def encode_faces(self, image, upsample=0):
        return self.encodings

    def best_distance(self, reference, encodings):
        return self.distance


FRAME = np.zeros((480, 640, 3), dtype=np.uint8)


def test_frame_from_an_impostor_is_a_face_mismatch():
    analyzer = ProctoringAnalyzer(FakeObjects(), FakeFaces(), FakeIdentity([[0.1] * 128], distance=0.72), 640)
    result = analyzer.analyze_frame(FRAME, reference_encoding=[0.0] * 128)
    assert result.identity_checked and result.identity_matched is False
    assert _types(result.violations) == {"FACE_MISMATCH"}


class FakeMesh(MediapipeFaceMesh):
    """A MediaPipe-typed face detector (gaze-capable) without loading the real graph."""

    def __init__(self, faces=1, gaze=GAZE_CENTER):  # noqa: super().__init__ deliberately skipped
        self.result = FaceMeshResult(faces, gaze)

    def analyze(self, image):
        return self.result


def test_identity_is_not_judged_on_a_turned_head():
    # Real regression: the verified candidate turned ~45 degrees scored 0.50 against their own photo.
    identity = FakeIdentity([[0.1] * 128], distance=0.51)
    result = ProctoringAnalyzer(FakeObjects(), FakeMesh(gaze=GAZE_RIGHT), identity, 640).analyze_frame(FRAME, [0.0] * 128)
    assert result.identity_checked is False
    assert _types(result.violations) == {"LOOKING_AWAY"}


def test_impostor_facing_the_camera_is_still_caught():
    identity = FakeIdentity([[0.1] * 128], distance=0.54)
    result = ProctoringAnalyzer(FakeObjects(), FakeMesh(gaze=GAZE_CENTER), identity, 640).analyze_frame(FRAME, [0.0] * 128)
    assert _types(result.violations) == {"FACE_MISMATCH"}


def test_identity_is_not_checked_without_a_reference_encoding():
    identity = FakeIdentity([[0.1] * 128], distance=0.9)
    result = ProctoringAnalyzer(FakeObjects(), FakeFaces(), identity, 640).analyze_frame(FRAME, reference_encoding=None)
    assert result.identity_checked is False
    assert result.violations == []


def test_missing_identity_model_still_runs_every_other_check():
    analyzer = ProctoringAnalyzer(FakeObjects(persons=1, phone=True), FakeFaces(), None, 640)
    result = analyzer.analyze_frame(FRAME, reference_encoding=[0.0] * 128)
    assert _types(result.violations) == {"PHONE_DETECTED"}
    assert analyzer.capabilities["identityVerification"] is False


def test_reference_needs_a_single_encodable_face_when_identity_is_available():
    accepted = ProctoringAnalyzer(FakeObjects(), FakeFaces(), FakeIdentity([[0.2] * 128], 0.0), 640).analyze_reference(FRAME)
    assert accepted.accepted and accepted.encoding == [0.2] * 128

    blurry = ProctoringAnalyzer(FakeObjects(), FakeFaces(), FakeIdentity([], 0.0), 640).analyze_reference(FRAME)
    assert not blurry.accepted and blurry.encoding is None


# ---------------------------------------------------------------- HTTP layer

def _token(sub="system:assessment-service", role="ADMIN"):
    now = int(time.time())
    token = jwe.JWE(json.dumps({"sub": sub, "role": role, "iat": now, "exp": now + 60}).encode(),
                    protected=json.dumps({"alg": "dir", "enc": "A256GCM"}))
    token.add_recipient(key_for(settings.JWT_SECRET))
    return token.serialize(compact=True)


@pytest.fixture
def client():
    # No `with TestClient(...)` — that would run the lifespan and load the real models.
    app.state.analyzer = ProctoringAnalyzer(FakeObjects(persons=2), FakeFaces(faces=2), None, 640)
    yield TestClient(app)
    app.state.analyzer = None


def test_frame_endpoint_returns_camel_case_violations(client):
    response = client.post(
        "/api/v1/proctoring/analyze/frame",
        json={"image": _jpeg_data_url()},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["personCount"] == 2 and body["faceCount"] == 2
    assert [v["type"] for v in body["violations"]] == ["MULTIPLE_PERSONS"]


def test_candidates_cannot_call_the_analysis_endpoints_directly(client):
    response = client.post(
        "/api/v1/proctoring/analyze/frame",
        json={"image": _jpeg_data_url()},
        headers={"Authorization": f"Bearer {_token(sub='candidate-1', role='CANDIDATE')}"},
    )
    assert response.status_code == 403


def test_invalid_image_is_a_422(client):
    response = client.post(
        "/api/v1/proctoring/analyze/reference",
        json={"image": "data:image/jpeg;base64,AAAA"},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert response.status_code == 422
