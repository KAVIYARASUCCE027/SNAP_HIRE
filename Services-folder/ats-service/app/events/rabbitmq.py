"""
RabbitMQ connection + topology setup. Two exchanges are involved:

- `snaphire.events` (existing, owned by application-service's outbox) — this service only BINDS
  a queue to it on routing key `application.submitted`; it never declares or publishes there.
- `snaphire.ats.events` (new, owned by this service) — where scoring results are published for
  application-service's own consumer to pick up, mirroring the same outbox-driven pattern every
  other service already uses for cross-service fan-out.

Exchange declaration is idempotent (same name/type/durability every time), matching how every
Java service's RabbitMQConfig re-asserts `snaphire.events` independently without conflict.
"""
import logging

import aio_pika
from aio_pika import ExchangeType
from aio_pika.abc import AbstractChannel, AbstractConnection, AbstractExchange, AbstractQueue

from app.config import settings

logger = logging.getLogger(__name__)

_connection: AbstractConnection | None = None
_channel: AbstractChannel | None = None
_application_events_exchange: AbstractExchange | None = None
_ats_events_exchange: AbstractExchange | None = None
_ats_queue: AbstractQueue | None = None


async def connect() -> None:
    global _connection, _channel, _application_events_exchange, _ats_events_exchange, _ats_queue

    _connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    _channel = await _connection.channel()
    await _channel.set_qos(prefetch_count=5)

    _application_events_exchange = await _channel.declare_exchange(
        settings.APPLICATION_EVENTS_EXCHANGE, ExchangeType.TOPIC, durable=True)
    _ats_events_exchange = await _channel.declare_exchange(
        settings.ATS_EVENTS_EXCHANGE, ExchangeType.TOPIC, durable=True)

    _ats_queue = await _channel.declare_queue(settings.ATS_QUEUE, durable=True)
    await _ats_queue.bind(_application_events_exchange, routing_key=settings.APPLICATION_SUBMITTED_ROUTING_KEY)

    logger.info("RabbitMQ connected: bound %s to %s/%s, publishing on %s",
                settings.ATS_QUEUE, settings.APPLICATION_EVENTS_EXCHANGE,
                settings.APPLICATION_SUBMITTED_ROUTING_KEY, settings.ATS_EVENTS_EXCHANGE)


async def disconnect() -> None:
    if _connection is not None:
        await _connection.close()


def get_ats_queue() -> AbstractQueue:
    if _ats_queue is None:
        raise RuntimeError("RabbitMQ not connected yet")
    return _ats_queue


def get_ats_events_exchange() -> AbstractExchange:
    if _ats_events_exchange is None:
        raise RuntimeError("RabbitMQ not connected yet")
    return _ats_events_exchange
