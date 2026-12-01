from collections.abc import Callable

from domain.events.events import ActuatorStateChanged, AlertCreated, ReadingCreated

# Observer (Phase 12): ein weiterer Subscriber am selben EventBus wie Phase 11.
# Er uebersetzt Domain-Events nur in `{ "type", "payload" }` und gibt sie weiter.
# Kein Insert, keine Strategy, kein Command - die Fachlogik ist schon gelaufen.

Send = Callable[[dict], None]


def _ids(**ids) -> dict:
    """UUIDs als Strings; None-Werte (z.B. zone_id ohne Zone) fallen weg."""
    return {key: str(value) for key, value in ids.items() if value is not None}


class DashboardSubscriber:
    def __init__(self, send: Send):
        self._send = send

    def on_reading(self, event: ReadingCreated) -> None:
        self._send({
            "type": "reading.created",
            "payload": {
                "value": event.value,
                "unit": event.unit,
                "source": event.source,
                "recorded_at": event.recorded_at.isoformat(),
                **_ids(device_id=event.device_id, location_id=event.location_id, zone_id=event.zone_id),
            },
        })

    def on_alert(self, event: AlertCreated) -> None:
        self._send({
            "type": "alert.created",
            "payload": {
                "severity": event.severity,
                "message": event.message,
                "event_type": event.alert_type,
                "created_at": event.created_at.isoformat(),
                **_ids(id=event.id, device_id=event.device_id, location_id=event.location_id, zone_id=event.zone_id),
            },
        })

    def on_state(self, event: ActuatorStateChanged) -> None:
        self._send({
            "type": "actuator.state_changed",
            "payload": {
                "state": event.state,
                **_ids(device_id=event.device_id, location_id=event.location_id, zone_id=event.zone_id),
            },
        })
