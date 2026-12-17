"""
Internal client for job-service. Responses are wrapped as {data, traceId} — unwrap accordingly.

Callers pass whichever token is appropriate for their context — a system token for the RabbitMQ
consumer, or the calling candidate's own token for the self-check endpoint (job-service's public
GET /jobs/{id} works with either, since a published job's requirements are readable by anyone
authenticated; the candidate's own token is used anyway to keep one consistent pattern across
both resume_client and job_client calls in the same request).
"""
import httpx

from app.config import settings
from app.models.job_requirements import JobRequirements


class JobNotFound(Exception):
    pass


async def get_job(job_id: str, token: str) -> JobRequirements:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"{settings.JOB_SERVICE_URL}/api/v1/jobs/{job_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
    if response.status_code == 404:
        raise JobNotFound(f"Job not found: {job_id}")
    response.raise_for_status()
    body = response.json()
    return JobRequirements.model_validate(body["data"])
