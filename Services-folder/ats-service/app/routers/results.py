"""
Recruiter-facing endpoint: the full explainable ATS breakdown for one application. Authorization
is two-layered, same defense-in-depth every other service in this codebase already applies:

1. Coarse: the caller must present a valid RECRUITER or ADMIN token (require_recruiter_or_admin).
2. Fine-grained: the caller's OWN token is forwarded to application-service's existing
   GET /applications/{id}, which already enforces "a recruiter only sees applications for jobs
   they own" — reusing that check here means a recruiter can never fetch another recruiter's
   applicant's ATS result, without ats-service having to re-implement job-ownership logic itself.
"""
from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.clients.application_client import ApplicationAccessDenied, ApplicationNotFound, verify_recruiter_access
from app.db import ats_results_collection
from app.models.ats_result import AtsResult
from app.security.jwt_auth import extract_bearer_token, require_recruiter_or_admin

router = APIRouter(prefix="/api/v1/ats", tags=["results"])


@router.get("/results/{application_id}", response_model=AtsResult, dependencies=[Depends(require_recruiter_or_admin)])
async def get_ats_result(application_id: str, request: Request) -> AtsResult:
    caller_token = extract_bearer_token(request)

    try:
        await verify_recruiter_access(application_id, caller_token)
    except (ApplicationNotFound, ApplicationAccessDenied):
        # Same 404-for-both-cases shape application-service itself uses, to avoid confirming
        # whether the application exists to a caller who isn't authorized to see it.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found")

    doc = await ats_results_collection().find_one({"applicationId": application_id})
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="ATS result not yet available")

    return AtsResult.model_validate(doc)
