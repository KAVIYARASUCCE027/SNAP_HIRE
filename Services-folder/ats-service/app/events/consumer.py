"""
Consumes `application.submitted` (published by application-service's existing outbox) and runs
the scoring pipeline: fetch the resume's parsed data + the job's requirements, score
deterministically, persist the result, publish `ats.scoring.completed`.

Idempotent against RabbitMQ's at-least-once redelivery: an applicationId already SCORED/FAILED/
NO_RESUME is a silent no-op rather than re-scoring (matches the same idempotency discipline
notification-service already applies via its ProcessedEvent guard, adapted to this service's own
natural idempotency key — applicationId — rather than a separate processed-events collection).
"""
import asyncio
import json
import logging

from aio_pika.abc import AbstractIncomingMessage

from app.clients import job_client, resume_client
from app.clients.job_client import JobNotFound
from app.clients.resume_client import ResumeNotFound
from app.db import ats_results_collection
from app.events.publisher import publish_scoring_completed
from app.events.rabbitmq import get_ats_queue
from app.models.ats_result import AtsResult, AtsStatus
from app.scoring.ats_engine import score_application
from app.security.jwt_auth import mint_system_token

logger = logging.getLogger(__name__)


async def start_consuming() -> None:
    queue = get_ats_queue()
    await queue.consume(_handle_message)
    logger.info("ats-service consumer started")


async def _already_processed(application_id: str) -> bool:
    existing = await ats_results_collection().find_one({"applicationId": application_id})
    return existing is not None and existing.get("status") in (
        AtsStatus.SCORED.value, AtsStatus.FAILED.value, AtsStatus.NO_RESUME.value,
    )


async def _save(result: AtsResult) -> None:
    doc = result.model_dump(mode="json", by_alias=True)
    await ats_results_collection().update_one(
        {"applicationId": result.application_id}, {"$set": doc}, upsert=True)


async def _handle_message(message: AbstractIncomingMessage) -> None:
    try:
        envelope = json.loads(message.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        logger.error("Malformed message on %s — dropping (not requeued)", message.routing_key)
        await message.ack()
        return

    payload = envelope.get("payload", {}) or {}
    application_id = payload.get("applicationId")
    job_id = payload.get("jobId")
    candidate_id = payload.get("candidateId")
    resume_id = payload.get("resumeId")

    if not application_id or not job_id or not candidate_id:
        logger.error("application.submitted event missing required fields: %s", payload)
        await message.ack()  # malformed, retrying won't help
        return

    if await _already_processed(application_id):
        logger.info("Application %s already scored — skipping (redelivery)", application_id)
        await message.ack()
        return

    if not resume_id:
        await _save(AtsResult(
            application_id=application_id, job_id=job_id, candidate_id=candidate_id,
            status=AtsStatus.NO_RESUME,
        ))
        await message.ack()
        return

    try:
        resume_json = await resume_client.get_resume(resume_id, mint_system_token())
    except ResumeNotFound:
        await _save(AtsResult(
            application_id=application_id, job_id=job_id, candidate_id=candidate_id, resume_id=resume_id,
            status=AtsStatus.FAILED, error_message="Resume not found",
        ))
        await message.ack()
        return

    if resume_json.get("parsingStatus") == "PROCESSING":
        # Resume hasn't finished parsing yet — genuinely transient. Requeue and let RabbitMQ
        # redeliver; parsing is typically a few seconds at most. If it's stuck (resume-service's
        # own async worker hung), this will keep retrying rather than silently giving up — a
        # known v1 tradeoff, worth a dead-letter/backoff exchange in a later pass.
        await message.nack(requeue=True)
        return

    parsed = resume_client.parsed_resume_from(resume_json)
    if resume_json.get("parsingStatus") == "FAILED" or parsed is None:
        await _save(AtsResult(
            application_id=application_id, job_id=job_id, candidate_id=candidate_id, resume_id=resume_id,
            status=AtsStatus.FAILED, error_message="Resume parsing failed or produced no structured data",
        ))
        await message.ack()
        return

    try:
        job = await job_client.get_job(job_id, mint_system_token())
    except JobNotFound:
        await _save(AtsResult(
            application_id=application_id, job_id=job_id, candidate_id=candidate_id, resume_id=resume_id,
            status=AtsStatus.FAILED, error_message="Job not found",
        ))
        await message.ack()
        return

    try:
        # score_application now runs a real sentence-embedding inference (domain-relevance
        # scoring) — CPU-bound and no longer microseconds, so it's offloaded to a thread rather
        # than run inline on the consumer's event loop.
        result = await asyncio.to_thread(
            score_application, application_id, job_id, candidate_id, resume_id, parsed, job)
        await _save(result)
        await publish_scoring_completed(result, correlation_id=envelope.get("correlationId"))
        logger.info("Scored application %s: %s (%s)", application_id, result.overall_score, result.category)
    except Exception as e:
        logger.exception("Scoring failed for application %s", application_id)
        await _save(AtsResult(
            application_id=application_id, job_id=job_id, candidate_id=candidate_id, resume_id=resume_id,
            status=AtsStatus.FAILED, error_message=str(e),
        ))

    await message.ack()
