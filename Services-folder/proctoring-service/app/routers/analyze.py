from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.analyzer.image_io import InvalidImageError, decode_image
from app.analyzer.pipeline import ProctoringAnalyzer
from app.config import settings
from app.models import (
    FrameAnalysisRequest,
    FrameAnalysisResponse,
    ReferenceAnalysisRequest,
    ReferenceAnalysisResponse,
    ViolationDto,
)
from app.security import require_internal_system_caller

router = APIRouter(prefix="/api/v1/proctoring/analyze", tags=["analysis"])


def _analyzer(request: Request) -> ProctoringAnalyzer:
    analyzer = getattr(request.app.state, "analyzer", None)
    if analyzer is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Detection models are still loading")
    return analyzer


def _decode(image: str):
    try:
        return decode_image(image, settings.MAX_IMAGE_BYTES)
    except InvalidImageError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))


# Plain `def` (not async): the detectors are CPU-bound, so FastAPI runs these on its thread pool
# instead of blocking the event loop.
@router.post("/reference", response_model=ReferenceAnalysisResponse)
def analyze_reference(
    body: ReferenceAnalysisRequest,
    analyzer: ProctoringAnalyzer = Depends(_analyzer),
    _caller: str = Depends(require_internal_system_caller),
):
    result = analyzer.analyze_reference(_decode(body.image))
    return ReferenceAnalysisResponse(
        accepted=result.accepted,
        reason=result.reason,
        face_count=result.face_count,
        encoding=result.encoding,
        identity_verification_available=analyzer.capabilities["identityVerification"],
        processing_ms=result.processing_ms,
    )


@router.post("/frame", response_model=FrameAnalysisResponse)
def analyze_frame(
    body: FrameAnalysisRequest,
    analyzer: ProctoringAnalyzer = Depends(_analyzer),
    _caller: str = Depends(require_internal_system_caller),
):
    result = analyzer.analyze_frame(_decode(body.image), body.reference_encoding)
    return FrameAnalysisResponse(
        person_count=result.person_count,
        phone_detected=result.phone_detected,
        face_count=result.face_count,
        gaze=result.gaze,
        identity_checked=result.identity_checked,
        identity_matched=result.identity_matched,
        identity_distance=result.identity_distance,
        violations=[ViolationDto(type=v.type, severity=v.severity, message=v.message) for v in result.violations],
        processing_ms=result.processing_ms,
    )
