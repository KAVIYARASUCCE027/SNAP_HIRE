import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.analyzer.detectors import load_detectors
from app.analyzer.pipeline import ProctoringAnalyzer
from app.config import settings
from app.routers import analyze

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [proctoring-service] %(message)s")
logger = logging.getLogger(__name__)


def _build_analyzer() -> ProctoringAnalyzer:
    object_detector, face_mesh, identity = load_detectors(settings)
    analyzer = ProctoringAnalyzer(object_detector, face_mesh, identity, settings.ANALYSIS_WIDTH)
    analyzer.warm_up()
    return analyzer


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Model loading takes several seconds — done off the event loop so /health answers meanwhile.
    app.state.analyzer = None
    app.state.analyzer = await asyncio.to_thread(_build_analyzer)
    logger.info("proctoring-service ready on port %s with capabilities %s", settings.PORT, app.state.analyzer.capabilities)
    yield


app = FastAPI(title="SnapHire Proctoring Service", lifespan=lifespan)
app.include_router(analyze.router)


@app.get("/health")
@app.get("/actuator/health")
async def health():
    analyzer = app.state.analyzer if hasattr(app.state, "analyzer") else None
    if analyzer is None:
        return {"status": "STARTING"}
    return {"status": "UP", "capabilities": analyzer.capabilities}
