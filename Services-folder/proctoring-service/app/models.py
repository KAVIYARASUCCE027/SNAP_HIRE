"""Wire schemas — camelCase JSON, matching the Java caller (assessment-service's
ProctoringAnalysisClient) rather than Python naming."""
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class _CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class ReferenceAnalysisRequest(_CamelModel):
    image: str = Field(..., description="Base64 JPEG/PNG, raw or as a data URL")


class FrameAnalysisRequest(_CamelModel):
    image: str = Field(..., description="Base64 JPEG/PNG, raw or as a data URL")
    reference_encoding: Optional[list[float]] = Field(
        None, description="128-d face encoding returned by /reference; omit to skip identity verification"
    )


class ViolationDto(_CamelModel):
    type: str
    severity: str
    message: str


class ReferenceAnalysisResponse(_CamelModel):
    accepted: bool
    reason: Optional[str] = None
    face_count: Optional[int] = None
    encoding: Optional[list[float]] = None
    identity_verification_available: bool
    processing_ms: int


class FrameAnalysisResponse(_CamelModel):
    person_count: Optional[int] = None
    phone_detected: Optional[bool] = None
    face_count: Optional[int] = None
    gaze: str
    identity_checked: bool
    identity_matched: Optional[bool] = None
    identity_distance: Optional[float] = None
    violations: list[ViolationDto]
    processing_ms: int
