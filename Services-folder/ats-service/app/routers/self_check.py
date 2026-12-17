"""
Candidate-initiated, on-demand self-check: "how well does MY resume match THIS job?" — the exact
same deterministic scoring engine used by the automatic recruiter-facing pipeline
(events/consumer.py), just triggered live by the candidate instead of by an application.submitted
event, and never persisted — a repeatable, disposable check the candidate can re-run any time
(e.g. after editing their resume), distinct from the official ATS record an application gets once
they actually apply.
"""
import asyncio

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.clients import job_client, resume_client
from app.clients.job_client import JobNotFound
from app.clients.resume_client import ResumeAccessDenied, ResumeNotFound
from app.models.ats_result import AtsResult
from app.scoring.ats_engine import score_application
from app.security.jwt_auth import AuthenticatedUser, extract_bearer_token, require_candidate_or_admin

router = APIRouter(prefix="/api/v1/ats", tags=["self-check"])


class SelfCheckRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    resume_id: str
    job_id: str


@router.post("/self-check", response_model=AtsResult)
async def self_check(
    body: SelfCheckRequest,
    request: Request,
    user: AuthenticatedUser = Depends(require_candidate_or_admin),
) -> AtsResult:
    # Forwards the CALLER's own token (not a system token) to both downstream services — the
    # candidate can only ever self-check their own resume, because resume-service's existing
    # ownership check runs as them, not as ats-service. No ownership logic duplicated here.
    caller_token = extract_bearer_token(request)

    try:
        resume_json = await resume_client.get_resume(body.resume_id, caller_token)
    except ResumeNotFound:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")
    except ResumeAccessDenied:
        # Same 404-for-both shape as resume-service's own IDOR prevention — never confirm a
        # resume exists to someone it doesn't belong to.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    if resume_json.get("parsingStatus") == "PROCESSING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This resume is still being analyzed — try again in a few seconds.")

    parsed = resume_client.parsed_resume_from(resume_json)
    if resume_json.get("parsingStatus") == "FAILED" or parsed is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Couldn't extract structured data from this resume. Try re-uploading it as a text-based PDF or DOCX (not a scanned image).")

    try:
        job = await job_client.get_job(body.job_id, caller_token)
    except JobNotFound:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    # Synthetic id — there may be no real Application at all yet (this is a pre-application
    # self-check). Never written to the database, so it can never collide with or be mistaken
    # for a real application's ATS record.
    synthetic_application_id = f"self-check:{user.user_id}:{body.job_id}"

    # Offloaded to a thread — score_application now runs a real sentence-embedding inference
    # (domain-relevance scoring), which is CPU-bound and would otherwise block this HTTP worker's
    # event loop for the duration of the call.
    return await asyncio.to_thread(
        score_application,
        application_id=synthetic_application_id, job_id=body.job_id, candidate_id=user.user_id,
        resume_id=body.resume_id, resume=parsed, job=job,
    )
