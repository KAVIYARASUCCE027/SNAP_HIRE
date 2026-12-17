"""
Internal client for application-service. Two distinct usage patterns:

- `get_application_as_system(...)`: used by the RabbitMQ consumer (no end-user request in scope),
  authenticates with a minted system token.
- `verify_recruiter_access(...)`: used by the recruiter-facing GET /ats/results/{id} endpoint.
  Deliberately forwards the CALLING recruiter's own bearer token rather than a system token, so
  application-service's existing job-ownership check (ApplicationService.getApplication — a
  recruiter only sees applications for jobs they own, everyone else gets a 404 to prevent
  enumeration) does the authorization work. Reusing that check here means ats-service never has
  to re-implement "does this recruiter own this job" itself.
"""
import httpx

from app.config import settings


class ApplicationNotFound(Exception):
    pass


class ApplicationAccessDenied(Exception):
    pass


async def _fetch(application_id: str, bearer_token: str) -> dict:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"{settings.APPLICATION_SERVICE_URL}/api/v1/applications/{application_id}",
            headers={"Authorization": f"Bearer {bearer_token}"},
        )
    if response.status_code == 404:
        raise ApplicationNotFound(f"Application not found or not accessible: {application_id}")
    if response.status_code in (401, 403):
        raise ApplicationAccessDenied(f"Not authorized for application: {application_id}")
    response.raise_for_status()
    return response.json()["data"]


async def get_application_as_system(application_id: str, system_token: str) -> dict:
    return await _fetch(application_id, system_token)


async def verify_recruiter_access(application_id: str, caller_bearer_token: str) -> dict:
    """Returns the application if the caller (via their own token) is authorized to see it;
    raises ApplicationNotFound/ApplicationAccessDenied otherwise — never returns data for an
    application the caller shouldn't see."""
    return await _fetch(application_id, caller_bearer_token)
