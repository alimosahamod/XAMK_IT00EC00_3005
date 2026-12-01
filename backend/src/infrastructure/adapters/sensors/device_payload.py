from datetime import UTC, datetime
from uuid import UUID

from domain.sensors.errors import SensorReadError
from domain.sensors.reading import Reading

# Phase 5 Translator fuer Payloads, die ein Geraet selbst schickt (Phase 12).
# Device-HTTP und MQTT liefern dieselbe Form { "value": 0.41, "unit": "vwc" }.
# Beide rufen NUR diese Funktion und danach ReadingService.ingest - keiner der
# beiden Transporte parst selbst oder publiziert selbst.

ALLOWED_UNITS = {"vwc", "lux"}


def translate_device_payload(device_id: UUID, raw: dict, source: str = "mqtt") -> Reading:
    """Reine Uebersetzung ohne I/O: dict -> Reading. Ungueltig -> SensorReadError.

    `source` ist standardmaessig "mqtt"; die HTTP-Route uebergibt "http".
    Die Messzeit setzt das Backend beim Empfang (das Geraet hat keine verlaessliche Uhr).
    """
    try:
        value = float(raw["value"])
        unit = str(raw["unit"])
    except (KeyError, TypeError, ValueError) as exc:
        raise SensorReadError(f"Device payload cannot be translated: {exc}")
    if unit not in ALLOWED_UNITS:
        raise SensorReadError(f"Unknown unit: {unit!r}")
    return Reading(
        device_id=device_id,
        value=round(value, 4),
        unit=unit,
        source=source,
        recorded_at=datetime.now(UTC),
    )
