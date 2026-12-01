import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from application.devices.dto import (
    DeviceDto,
    DeviceReadingRequestDto,
    SamplingDto,
    TransitionRequestDto,
    UpdateSamplingDto,
)
from application.devices.family_service import DeviceFamilyService
from application.devices.mappers import device_to_dto, devices_to_dtos
from application.devices.state_service import ActuatorStateService
from application.readings.dto import ReadingDto
from application.readings.service import ReadingService
from domain.actuators.errors import IllegalTransitionError
from domain.devices.errors import DeviceNotFoundError
from domain.events.bus import EventBus
from domain.sensors.errors import SensorReadError
from infrastructure.adapters.sensors.device_payload import translate_device_payload
from infrastructure.db import get_db
from infrastructure.mqtt.subscriber import MqttBridge
from infrastructure.persistence.actuator_state_repository import ActuatorStateRepository
from infrastructure.persistence.device_repository import DeviceRepository
from interfaces.api.event_bus import get_event_bus
from interfaces.api.sensors import get_reading_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/devices", tags=["devices"])


def get_service(db: Session = Depends(get_db)) -> DeviceFamilyService:
    return DeviceFamilyService(DeviceRepository(db))


def get_state_service(
    db: Session = Depends(get_db), bus: EventBus = Depends(get_event_bus)
) -> ActuatorStateService:
    return ActuatorStateService(DeviceRepository(db), ActuatorStateRepository(db), bus)


@router.get("", response_model=list[DeviceDto])
def list_devices(
    family: str | None = Query(default=None, description="Filter by device family"),
    role: str | None = Query(default=None, description="Filter by role: sensor or actuator"),
    service: DeviceFamilyService = Depends(get_service),
) -> list[DeviceDto]:
    devices = service.list_devices(device_family=family, role=role)
    # Der Router mappt genau einmal vom Domain-Objekt auf das DTO.
    return devices_to_dtos(devices)


@router.post("/provision", response_model=list[DeviceDto], status_code=status.HTTP_201_CREATED)
def provision_family(
    family: str = Query(description="Device family to provision: simulation or edge"),
    service: DeviceFamilyService = Depends(get_service),
) -> list[DeviceDto]:
    """Legt ein komplettes Geraeteset der Familie an (Familie als Query-Parameter)."""
    try:
        devices = service.provision_family(family)
    except ValueError as exc:
        # Unbekannte Familie wird in der Domain abgelehnt -> 400.
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return devices_to_dtos(devices)


@router.post(
    "/{device_id}/transition",
    response_model=DeviceDto,
    responses={
        404: {"description": "Actuator not found"},
        409: {"description": "Transition not allowed from the current state"},
    },
)
def transition_actuator(
    device_id: UUID,
    body: TransitionRequestDto,
    service: ActuatorStateService = Depends(get_state_service),
) -> DeviceDto:
    """Wechselt den Zustand eines Aktuators (Demo; ab Phase 10 ueber Command).

    Der Router kennt keine Uebergangsregeln, er uebersetzt nur Domain-Fehler in HTTP.
    """
    try:
        return device_to_dto(service.transition(device_id, body.target))
    except DeviceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except IllegalTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


# --- Phase 12: Device-HTTP (z.B. ESP32 mit protocol=http) --------------------
# Kein Geraete-WebSocket: das Geraet holt seine Config per GET und postet Werte.


def get_mqtt(request: Request) -> MqttBridge | None:
    # Nur gesetzt, wenn MQTT_BROKER_URL konfiguriert ist (siehe main.py lifespan).
    return getattr(request.app.state, "mqtt", None)


@router.get(
    "/{device_id}/sampling",
    response_model=SamplingDto,
    responses={404: {"description": "Device not found"}},
)
def get_sampling(device_id: UUID, db: Session = Depends(get_db)) -> SamplingDto:
    """Gespeichertes Intervall und Tracking-Flag. Das Geraet misst danach im eigenen Takt."""
    device = DeviceRepository(db).get_device(device_id)
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Device {device_id} not found")
    return SamplingDto(
        sampling_interval_seconds=device.sampling_interval_seconds,
        tracking_enabled=device.tracking_enabled,
    )


@router.patch(
    "/{device_id}/sampling",
    response_model=SamplingDto,
    responses={404: {"description": "Device not found"}},
)
def update_sampling(
    device_id: UUID,
    body: UpdateSamplingDto,
    db: Session = Depends(get_db),
    mqtt: MqttBridge | None = Depends(get_mqtt),
) -> SamplingDto:
    """Aendert nur Intervall/Tracking. Bei protocol=mqtt und konfiguriertem Broker
    wird zusaetzlich die retained Config auf greenhouse/devices/{id}/config publiziert."""
    device = DeviceRepository(db).update_sampling(
        device_id, body.sampling_interval_seconds, body.tracking_enabled
    )
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Device {device_id} not found")
    if device.protocol == "mqtt" and mqtt is not None:
        mqtt.publish_config(device_id, device.sampling_interval_seconds, device.tracking_enabled)
    return SamplingDto(
        sampling_interval_seconds=device.sampling_interval_seconds,
        tracking_enabled=device.tracking_enabled,
    )


@router.post(
    "/{device_id}/readings",
    response_model=ReadingDto,
    status_code=status.HTTP_201_CREATED,
    responses={404: {"description": "Device not found (dropped)"}, 400: {"description": "Payload invalid"}},
)
def post_device_reading(
    device_id: UUID,
    body: DeviceReadingRequestDto,
    service: ReadingService = Depends(get_reading_service),
) -> ReadingDto:
    """Phase-5-Translator (source=http), dann Ingest. Die Route publiziert selbst nichts:
    `reading.created` kommt aus dem Ingest, und nur bei tracking_enabled=true."""
    try:
        reading = translate_device_payload(device_id, body.model_dump(), source="http")
        return service.ingest(reading)
    except SensorReadError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except DeviceNotFoundError as exc:
        logger.warning("Device reading dropped: %s", exc)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
