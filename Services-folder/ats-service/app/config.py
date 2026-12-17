"""
Environment configuration, read the same way every other SnapHire service reads it — from the
shared root .env (loaded into the process environment by run-dev.ps1, or by the OS/Docker in
other environments). No service-specific .env file; this mirrors the Java services' pattern of
each reading application.yml properties that resolve from the same shared variables.
"""
import os

from dotenv import load_dotenv

load_dotenv()


def _require(name: str, default: str | None = None) -> str:
    value = os.getenv(name, default)
    if value is None:
        raise RuntimeError(f"Required environment variable {name} is not set")
    return value


class Settings:
    # Service identity — used as the internal system JWT's `sub` and as this service's own
    # `producer` field on any event it publishes.
    SERVICE_NAME = "ats-service"
    PORT = int(os.getenv("ATS_SERVICE_PORT", "8092"))

    # Auth — same shared secret every Java/Node service already validates against. No default on
    # purpose: a fallback committed to source would let anyone mint valid tokens.
    JWT_SECRET = _require("JWT_SECRET")
    SYSTEM_TOKEN_TTL_SECONDS = 60

    # MongoDB — this service's own logical database, per the project's database-per-service rule.
    MONGODB_URI = _require("MONGODB_ATLAS_URI")
    MONGODB_DB_NAME = "snaphire_ats"

    # RabbitMQ — same broker as every other service; a new topic exchange scoped to this service's
    # own published events, plus a binding to application-service's existing outbox exchange.
    RABBITMQ_HOST = os.getenv("RABBITMQ_HOST", "localhost")
    RABBITMQ_PORT = int(os.getenv("RABBITMQ_PORT", "5672"))
    RABBITMQ_USERNAME = os.getenv("RABBITMQ_USERNAME", "guest")
    RABBITMQ_PASSWORD = os.getenv("RABBITMQ_PASSWORD", "guest")

    APPLICATION_EVENTS_EXCHANGE = "snaphire.events"       # application-service's outbox exchange (existing)
    APPLICATION_SUBMITTED_ROUTING_KEY = "application.submitted"
    ATS_QUEUE = "snaphire.ats.scoring"

    ATS_EVENTS_EXCHANGE = "snaphire.ats.events"           # this service's own exchange (new)
    ATS_SCORING_COMPLETED_ROUTING_KEY = "ats.scoring.completed"

    # Internal service URLs — same env-var-per-service convention as the Java clients.
    RESUME_SERVICE_URL = os.getenv("RESUME_SERVICE_URL", "http://localhost:8088")
    JOB_SERVICE_URL = os.getenv("JOB_SERVICE_URL", "http://localhost:8084")
    APPLICATION_SERVICE_URL = os.getenv("APPLICATION_SERVICE_URL", "http://localhost:8085")

    @property
    def rabbitmq_url(self) -> str:
        return f"amqp://{self.RABBITMQ_USERNAME}:{self.RABBITMQ_PASSWORD}@{self.RABBITMQ_HOST}:{self.RABBITMQ_PORT}/"


settings = Settings()
