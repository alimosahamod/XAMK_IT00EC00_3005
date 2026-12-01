import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import UUID

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from scalar_fastapi import get_scalar_api_reference
from sqlalchemy.orm import Session

from application.readings.sampler import SimulationSampler
from application.readings.service import ReadingService
from domain.devices.errors import DeviceNotFoundError
from domain.sensors.errors import SensorReadError
from infrastructure.adapters.sensors.device_payload import translate_device_payload
from infrastructure.adapters.sensors.selector import select_sensor_adapter
from infrastructure.db import SessionLocal
from infrastructure.mqtt.subscriber import MqttBridge
from infrastructure.persistence.device_repository import DeviceRepository
from infrastructure.persistence.reading_repository import ReadingRepository
from infrastructure.settings import settings
from interfaces.api.actuators import router as actuators_router
from interfaces.api.alerts import router as alerts_router
from interfaces.api.automation import router as automation_router
from interfaces.api.commands import router as commands_router
from interfaces.api.devices import router as devices_router
from interfaces.api.event_bus import build_event_bus
from interfaces.api.health import router as health_router
from interfaces.api.locations import router as locations_router
from interfaces.api.overview import router as overview_router
from interfaces.api.sensors import router as sensors_router
from interfaces.api.ws import router as ws_router

logger = logging.getLogger(__name__)

# --- Phase 12: Hintergrund-Arbeit (Composition Root) ------------------------
# Sampler und MQTT bauen pro Durchlauf eine eigene Session und denselben Bus wie
# die Requests (build_event_bus) - so erreicht reading.created auch den WebSocket.

# Wie oft der Sampler prueft, ob ein Sensor faellig ist. Das Intervall selbst steht
# pro Geraet in sampling_interval_seconds (Seed: 5 s).
SAMPLER_TICK_SECONDS = 1


def _reading_service(db: Session) -> ReadingService:
    return ReadingService(DeviceRepository(db), ReadingRepository(db), select_sensor_adapter, build_event_bus(db))


def _sample_once() -> None:
    with SessionLocal() as db:
        sampler = SimulationSampler(DeviceRepository(db), ReadingRepository(db), _reading_service(db))
        sampler.run_once(datetime.now(UTC))


async def _sample_loop(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            # Im Thread, damit die DB-Arbeit den Event-Loop (WebSocket) nicht blockiert.
            await asyncio.to_thread(_sample_once)
        except Exception as exc:  # noqa: BLE001 - der Loop darf nie sterben (z.B. DB down)
            logger.warning("Sampler run failed: %s", exc)
        try:
            await asyncio.wait_for(stop.wait(), timeout=SAMPLER_TICK_SECONDS)
        except TimeoutError:
            continue


def _ingest_mqtt_reading(device_id: UUID, raw: dict) -> None:
    """MQTT-Pfad: derselbe Translator (source=mqtt), dann derselbe Ingest wie HTTP."""
    with SessionLocal() as db:
        try:
            _reading_service(db).ingest(translate_device_payload(device_id, raw, source="mqtt"))
        except (SensorReadError, DeviceNotFoundError) as exc:
            logger.warning("MQTT reading dropped for %s: %s", device_id, exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    stop = asyncio.Event()
    sampler = asyncio.create_task(_sample_loop(stop))
    # MQTT nur mit Broker-URL; ohne Broker laeuft alles andere unveraendert.
    app.state.mqtt = MqttBridge(settings.mqtt_broker_url, _ingest_mqtt_reading) if settings.mqtt_broker_url else None
    if app.state.mqtt:
        app.state.mqtt.start()
    yield
    stop.set()
    await sampler
    if app.state.mqtt:
        app.state.mqtt.stop()


# 1. FastAPI App erstellen (Swagger & ReDoc deaktiviert)
app = FastAPI(
    title="Smart Greenhouse API",
    version="0.1.0",
    description="Backend API for the Smart Greenhouse monitoring system",
    docs_url=None,       # Deaktiviert /docs
    redoc_url=None,      # Deaktiviert /redoc
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

# 2. CORS konfigurieren
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 3. Router einbinden
app.include_router(health_router)
app.include_router(sensors_router)
app.include_router(devices_router)
app.include_router(locations_router)
app.include_router(automation_router)
app.include_router(overview_router)
app.include_router(actuators_router)
app.include_router(commands_router)
app.include_router(alerts_router)
app.include_router(ws_router)  # Phase 12: WS /api/ws (nur Dashboard)


# 4. Discovery-Endpunkt auf GET /
@app.get("/", include_in_schema=False)
def root_discovery() -> dict[str, str]:
    return {
        "name": "Smart Greenhouse API",
        "description": "Welcome to the Smart Greenhouse API service",
        "docs_url": "/scalar",
        "openapi_url": "/openapi.json",
    }


# 5. Scalar API Reference auf GET /scalar
@app.get("/scalar", include_in_schema=False)
async def get_scalar_docs():
    return get_scalar_api_reference(
        openapi_url=app.openapi_url,
        title=f"{app.title} - Documentation",
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=settings.api_host,
        port=settings.api_port,
        reload=True,
    )