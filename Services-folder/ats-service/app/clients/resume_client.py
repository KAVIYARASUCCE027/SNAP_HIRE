"""
Internal client for resume-service.

Callers decide what token to send: the RabbitMQ consumer has no end-user request to forward a
token from, so it mints and passes a system token (see app.security.jwt_auth.mint_system_token).
The candidate self-check endpoint, by contrast, forwards the CALLING candidate's own token —
resume-service's existing ownership check (a candidate may only read their own resume) then does
the authorization work, so this client never needs its own "is this really your resume" logic.

Note: resume-service's controller returns its DTOs directly (no {data, traceId} envelope), unlike
job-service/application-service/user-service — confirmed against ResumeController.java, which
calls `ResponseEntity.ok(mapToResponse(...))` with no wrapping helper. Don't add an unwrap step
here that the other clients need but this one doesn't.
"""
import httpx

from app.config import settings
from app.models.parsed_resume import ParsedResume
from app.parsing.resume_structurer import structure_resume


class ResumeNotFound(Exception):
    pass


class ResumeAccessDenied(Exception):
    pass


async def get_resume(resume_id: str, token: str) -> dict:
    """Returns the raw resume JSON (resumeId, candidateId, parsingStatus, parsedData, rawText, ...)."""
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"{settings.RESUME_SERVICE_URL}/api/v1/resumes/{resume_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
    if response.status_code == 404:
        raise ResumeNotFound(f"Resume not found: {resume_id}")
    if response.status_code == 403:
        raise ResumeAccessDenied(f"Not authorized for resume: {resume_id}")
    response.raise_for_status()
    return response.json()


def parsed_resume_from(resume_json: dict) -> ParsedResume | None:
    parsed_data = resume_json.get("parsedData")
    if parsed_data:
        return ParsedResume.model_validate(parsed_data)
    # resume-service extracts the raw text itself (Tika) and only asks this service to structure
    # it. If this service was unreachable at upload time, the resume is stored as COMPLETED with
    # no parsedData and nothing ever retries — so the self-check told the candidate to re-upload a
    # perfectly readable resume, and application scoring marked it FAILED. The stored text is all
    # structuring needs, so do it here instead.
    raw_text = (resume_json.get("rawText") or "").strip()
    if raw_text:
        return structure_resume(raw_text)
    return None
