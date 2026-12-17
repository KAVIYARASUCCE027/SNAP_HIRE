import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import db
from app.config import settings
from app.events import rabbitmq
from app.events.consumer import start_consuming
from app.routers import parse, results, self_check
from app.scoring import semantic_similarity

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [ats-service] %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.connect()
    await rabbitmq.connect()
    # Loads the sentence-transformer model now (a few seconds, one-time) rather than on the first
    # scoring call — off the event loop via a thread so it doesn't block startup of anything else.
    await asyncio.to_thread(semantic_similarity.preload)
    consumer_task = asyncio.create_task(start_consuming())
    logger.info("ats-service ready on port %s", settings.PORT)
    yield
    consumer_task.cancel()
    await rabbitmq.disconnect()
    db.disconnect()


app = FastAPI(title="SnapHire ATS Service", lifespan=lifespan)
app.include_router(parse.router)
app.include_router(results.router)
app.include_router(self_check.router)


@app.get("/health")
@app.get("/actuator/health")
async def health():
    return {"status": "UP"}
