from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from application.readings.sampler import SimulationSampler
from application.realtime.connection_manager import manager
from application.realtime.ws_subscriber import DashboardSubscriber
from domain.devices.entity import Device
from domain.events.bus import EventBus
from domain.events.events import ActuatorStateChanged, AlertCreated, ReadingCreated
from domain.sensors.errors import SensorReadError
from infrastructure.adapters.sensors.device_payload import translate_device_payload
from infrastructure.db import engine, get_db
from infrastructure.persistence.models import DeviceRow, ReadingRow
from interfaces.api.event_bus import build_event_bus, get_event_bus
from main import app

NOW = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)

# --- Teil 1: ohne DB ---------------------------------------------------------


def test_translator_maps_dict_without_broker():
    device_id = uuid4()
    reading = translate_device_payload(device_id, {"value": "0.41", "unit": "vwc"})

    assert reading.device_id == device_id
    assert reading.value == 0.41
    assert reading.unit == "vwc"
    assert reading.source == "mqtt"  # Default bleibt mqtt
    assert translate_device_payload(device_id, {"value": 1, "unit": "lux"}, source="http").source == "http"


@pytest.mark.parametrize("raw", [{}, {"value": "x", "unit": "vwc"}, {"value": 1, "unit": "pct"}, "nope"])
def test_translator_rejects_invalid_payload(raw):
    with pytest.raises(SensorReadError):
        translate_device_payload(uuid4(), raw)


def test_dashboard_subscriber_builds_envelopes():
    sent = []
    sub = DashboardSubscriber(sent.append)
    device_id, zone_id = uuid4(), uuid4()

    sub.on_reading(ReadingCreated(device_id, 0.42, "vwc", "simulation", NOW, None, zone_id))
    sub.on_reading(ReadingCreated(device_id, 0.42, "vwc", "simulation", NOW, None, None))
    sub.on_alert(AlertCreated(uuid4(), "warning", "Moisture below zone low", "threshold.crossed",
                              device_id, None, zone_id, NOW))
    sub.on_state(ActuatorStateChanged(device_id, None, None, "running"))

    assert [m["type"] for m in sent] == ["reading.created", "reading.created", "alert.created",
                                         "actuator.state_changed"]
    assert sent[0]["payload"] == {
        "device_id": str(device_id), "value": 0.42, "unit": "vwc", "source": "simulation",
        "recorded_at": NOW.isoformat(), "zone_id": str(zone_id),
    }
    assert "zone_id" not in sent[1]["payload"]  # ohne Zone kein zone_id
    assert sent[2]["payload"]["severity"] == "warning"
    assert sent[3]["payload"] == {"device_id": str(device_id), "state": "running"}


def test_websocket_receives_bus_events():
    bus = EventBus()
    bus.subscribe(ReadingCreated, DashboardSubscriber(manager.publish).on_reading)
    device_id = uuid4()

    with TestClient(app).websocket_connect("/api/ws") as ws:
        bus.publish(ReadingCreated(device_id, 0.3, "vwc", "simulation", NOW, None, None))
        message = ws.receive_json()

    assert message["type"] == "reading.created"
    assert message["payload"]["device_id"] == str(device_id)


@pytest.mark.parametrize("path", ["interfaces/api/ws.py", "application/realtime/ws_subscriber.py"])
def test_websocket_side_does_not_write_alerts(path):
    source = (Path(__file__).parent.parent / "src" / path).read_text()
    assert "AlertRepository" not in source
    assert "AlertRow" not in source


class FakeDevices:
    def __init__(self, devices):
        self.devices = devices

    def list_tracked_simulation_sensors(self):
        return self.devices


class FakeReadings:
    def __init__(self, last):
        self.last = last

    def latest_recorded_at(self, device_id):
        return self.last.get(device_id)


class FakeIngest:
    def __init__(self):
        self.taken = []

    def take_reading(self, device_id):
        self.taken.append(device_id)


def sim_sensor(interval=5) -> Device:
    return Device(id=uuid4(), device_type="moisture_sensor", role="sensor", device_family="simulation",
                  display_name="Sim", default_config={}, sampling_interval_seconds=interval)


def test_sampler_reads_only_devices_whose_interval_elapsed():
    never_read, due, not_due = sim_sensor(), sim_sensor(), sim_sensor()
    last = {due.id: NOW - timedelta(seconds=5), not_due.id: NOW - timedelta(seconds=2)}
    ingest = FakeIngest()

    taken = SimulationSampler(FakeDevices([never_read, due, not_due]), FakeReadings(last), ingest).run_once(NOW)

    assert taken == 2
    assert ingest.taken == [never_read.id, due.id]


# --- Teil 2: gegen die echte Postgres-DB (Transaktion wird zurueckgerollt) --


@pytest.fixture
def db():
    try:
        connection = engine.connect()
    except OperationalError:
        pytest.skip("Postgres is not reachable")
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    yield session
    session.close()
    transaction.rollback()
    connection.close()


class RecordingBus:
    def __init__(self, inner: EventBus):
        self.inner = inner
        self.published = []

    def publish(self, event):
        self.published.append(event)
        self.inner.publish(event)


@pytest.fixture
def spy_bus(db):
    return RecordingBus(build_event_bus(db))


@pytest.fixture
def client(db, spy_bus):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_event_bus] = lambda: spy_bus
    yield TestClient(app)
    app.dependency_overrides.clear()


def http_device(db, tracking=True, protocol="http") -> DeviceRow:
    row = DeviceRow(device_type="moisture_sensor", role="sensor", display_name="ESP32",
                    tracking_enabled=tracking, protocol=protocol, sampling_interval_seconds=30)
    db.add(row)
    db.commit()
    return row


def test_device_http_get_sampling_then_post_reading(client, db, spy_bus):
    device = http_device(db)

    sampling = client.get(f"/api/devices/{device.id}/sampling")
    assert sampling.status_code == 200
    assert sampling.json() == {"sampling_interval_seconds": 30, "tracking_enabled": True}

    response = client.post(f"/api/devices/{device.id}/readings", json={"value": 0.41, "unit": "vwc"})
    assert response.status_code == 201
    row = db.scalars(select(ReadingRow).where(ReadingRow.device_id == device.id)).one()
    assert (row.value, row.unit, row.source) == (0.41, "vwc", "http")
    assert [type(e) for e in spy_bus.published] == [ReadingCreated]


def test_device_http_tracking_off_stores_but_does_not_publish(client, db, spy_bus):
    device = http_device(db, tracking=False)

    response = client.post(f"/api/devices/{device.id}/readings", json={"value": 0.41, "unit": "vwc"})

    assert response.status_code == 201
    assert db.scalars(select(ReadingRow).where(ReadingRow.device_id == device.id)).one().source == "http"
    assert spy_bus.published == []


def test_device_http_unknown_device_is_dropped(client):
    unknown = uuid4()
    assert client.get(f"/api/devices/{unknown}/sampling").status_code == 404
    assert client.post(f"/api/devices/{unknown}/readings", json={"value": 1, "unit": "vwc"}).status_code == 404


def test_patch_sampling_updates_only_interval_and_tracking(client, db):
    device = http_device(db)

    response = client.patch(f"/api/devices/{device.id}/sampling", json={"tracking_enabled": False})

    assert response.json() == {"sampling_interval_seconds": 30, "tracking_enabled": False}
    db.refresh(device)
    assert (device.protocol, device.tracking_enabled) == ("http", False)


def test_patch_sampling_publishes_retained_config_for_mqtt_when_broker_set(client, db):
    published = []

    class FakeBridge:
        def publish_config(self, device_id, interval, tracking):
            published.append((device_id, interval, tracking))

    mqtt_device, http = http_device(db, protocol="mqtt"), http_device(db)
    app.state.mqtt = FakeBridge()
    try:
        client.patch(f"/api/devices/{mqtt_device.id}/sampling", json={"sampling_interval_seconds": 10})
        client.patch(f"/api/devices/{http.id}/sampling", json={"sampling_interval_seconds": 10})
    finally:
        app.state.mqtt = None

    assert published == [(mqtt_device.id, 10, True)]  # http bekommt keine retained Config
