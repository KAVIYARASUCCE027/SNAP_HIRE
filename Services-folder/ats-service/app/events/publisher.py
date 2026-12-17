"""Publishes this service's own domain events, using the same envelope shape every other service's
outbox already produces — application-service's future consumer deserializes it identically."""
import json
import uuid
from datetime import datetime, timezone

import aio_pika

from app.events.rabbitmq import get_ats_events_exchange
from app.models.ats_result import AtsResult


async def publish_scoring_completed(result: AtsResult, correlation_id: str | None = None) -> None:
    envelope = {
        "eventId": str(uuid.uuid4()),
        "eventType": "AtsScoringCompleted",
        "eventVersion": 1,
        "occurredAt": datetime.now(timezone.utc).isoformat(),
        "producer": "ats-service",
        "correlationId": correlation_id or str(uuid.uuid4()),
        "actorId": "system:ats-service",
        "payload": {
            "applicationId": result.application_id,
            "jobId": result.job_id,
            "candidateId": result.candidate_id,
            "status": result.status.value,
            "overallScore": result.overall_score,
            "category": result.category.value if result.category else None,
        },
    }

    message = aio_pika.Message(
        body=json.dumps(envelope).encode("utf-8"),
        content_type="application/json",
        message_id=envelope["eventId"],
        correlation_id=envelope["correlationId"],
        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
    )
    exchange = get_ats_events_exchange()
    await exchange.publish(message, routing_key="ats.scoring.completed")
