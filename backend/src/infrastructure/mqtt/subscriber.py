import json
import logging
from collections.abc import Callable
from urllib.parse import urlparse
from uuid import UUID

import paho.mqtt.client as mqtt

logger = logging.getLogger(__name__)

# Phase 12 (optional): Broker-Anbindung fuer Geraete mit protocol=mqtt.
# Wird nur gestartet, wenn MQTT_BROKER_URL gesetzt ist. Diese Klasse parst keine
# Messwerte und publiziert keine Domain-Events: sie reicht (device_id, dict) an
# den Handler aus der Composition Root weiter (Translator -> ReadingService.ingest).

READING_TOPIC = "greenhouse/devices/+/reading"
CONFIG_TOPIC = "greenhouse/devices/{device_id}/config"

ReadingHandler = Callable[[UUID, dict], None]


class MqttBridge:
    def __init__(self, broker_url: str, on_reading: ReadingHandler):
        url = urlparse(broker_url)
        self._host = url.hostname or "localhost"
        self._port = url.port or 1883
        self._on_reading = on_reading
        self._client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        self._client.on_connect = self._handle_connect
        self._client.on_message = self._handle_message

    def start(self) -> None:
        # connect_async + loop_start: ist der Broker (noch) nicht da, versucht paho es
        # im Hintergrund weiter - die API startet trotzdem.
        self._client.connect_async(self._host, self._port)
        self._client.loop_start()

    def stop(self) -> None:
        self._client.loop_stop()
        self._client.disconnect()

    def publish_config(self, device_id: UUID, sampling_interval_seconds: int, tracking_enabled: bool) -> None:
        """Retained: ein Geraet, das sich spaeter verbindet, bekommt sofort die aktuelle Config."""
        payload = {"sampling_interval_seconds": sampling_interval_seconds, "tracking_enabled": tracking_enabled}
        self._client.publish(CONFIG_TOPIC.format(device_id=device_id), json.dumps(payload), qos=1, retain=True)

    def _handle_connect(self, client, userdata, flags, reason_code, properties) -> None:
        # Bei jedem (Re-)Connect neu abonnieren.
        client.subscribe(READING_TOPIC, qos=1)

    def _handle_message(self, client, userdata, message) -> None:
        # Topic: greenhouse/devices/{device_id}/reading
        try:
            device_id = UUID(message.topic.split("/")[2])
            raw = json.loads(message.payload)
        except (IndexError, ValueError) as exc:
            logger.warning("MQTT message dropped on %s: %s", message.topic, exc)
            return
        self._on_reading(device_id, raw)
