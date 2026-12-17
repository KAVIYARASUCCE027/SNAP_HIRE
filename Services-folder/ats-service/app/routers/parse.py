"""
Internal endpoint — called by resume-service's async parsing step after Tika extracts raw text.
Gated to system callers only (see require_internal_system_caller); never exposed to end users.
"""
from fastapi import APIRouter, Depends

from app.models.parsed_resume import ParsedResume, ParseResumeRequest
from app.parsing.resume_structurer import structure_resume
from app.security.jwt_auth import require_internal_system_caller

router = APIRouter(prefix="/api/v1/ats", tags=["parsing"])


@router.post("/parse-resume", response_model=ParsedResume, dependencies=[Depends(require_internal_system_caller)])
async def parse_resume(request: ParseResumeRequest) -> ParsedResume:
    return structure_resume(request.raw_text)
