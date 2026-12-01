from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from domain.actuators.state import INITIAL_STATE
from domain.devices.entity import Device
from domain.sensors.entity import Sensor
from infrastructure.persistence.models import ActuatorStateRow, DeviceRow

# Phase 2 Sensoren hatten noch keine Familie. Damit alte und neue Zeilen
# konsistent bleiben, bekommt der Sensor-Pfad diese Standardfamilie.
DEFAULT_FAMILY = "simulation"


class DeviceRepository:
    """Speichert und liest Geraete-Zeilen; mappt zwischen Row und Domain-Objekt."""

    def __init__(self, db: Session):
        self._db = db

    # --- Phase 2: Sensor-Pfad (bleibt erhalten) ---------------------------

    def save_sensor(self, sensor: Sensor) -> Sensor:
        row = DeviceRow(
            device_type=sensor.device_type,
            role="sensor",
            device_family=DEFAULT_FAMILY,
            display_name=sensor.display_name,
            default_config=sensor.default_config,
        )
        self._db.add(row)
        self._db.commit()
        self._db.refresh(row)  # holt die DB-generierte id
        return self._to_sensor(row)

    def list_sensors(self) -> list[Sensor]:
        stmt = (
            select(DeviceRow)
            .where(DeviceRow.role == "sensor")
            .order_by(DeviceRow.created_at.desc())  # neueste zuerst
        )
        rows = self._db.execute(stmt).scalars().all()
        return [self._to_sensor(row) for row in rows]

    # --- Phase 3: Geraete-Pfad (Sensoren und Aktuatoren) ------------------

    def save_device(self, device: Device) -> Device:
        row = self._to_row(device)
        self._db.add(row)
        self._db.commit()
        self._db.refresh(row)
        return self._to_device(row)

    def save_devices(self, devices: list[Device]) -> list[Device]:
        # Ein Geraeteset gehoert zusammen, deshalb ein gemeinsamer Commit.
        rows = [self._to_row(device) for device in devices]
        self._db.add_all(rows)
        self._db.commit()
        for row in rows:
            self._db.refresh(row)
        return [self._to_device(row) for row in rows]

    def list_devices(
        self,
        *,
        device_family: str | None = None,
        role: str | None = None,
    ) -> list[Device]:
        stmt = select(DeviceRow)
        # Die Filter werden in SQL angewendet, nicht erst in Python.
        if device_family is not None:
            stmt = stmt.where(DeviceRow.device_family == device_family)
        if role is not None:
            stmt = stmt.where(DeviceRow.role == role)
        stmt = stmt.order_by(DeviceRow.created_at.desc())
        rows = self._db.execute(stmt).scalars().all()
        return [self._to_device(row) for row in rows]

    # --- Phase 5: einzelnes Geraet fuer den Lesevorgang -------------------

    def get_device(self, device_id: UUID) -> Device | None:
        row = self._db.get(DeviceRow, device_id)
        return None if row is None else self._to_device(row)

    # --- Phase 6: Sensor einem Standort zuordnen --------------------------

    def assign_location(self, device_id: UUID, location_id: UUID) -> None:
        row = self._db.get(DeviceRow, device_id)
        row.location_id = location_id
        self._db.commit()

    #  Phase 7: Zaehlung fuer die Overview

    def count_by_role(self, location_id: UUID) -> dict[str, int]:
        """Anzahl der Geraete am Standort pro Rolle, z.B. {"sensor": 2}.

        Eine GROUP BY-Abfrage statt alle Geraete zu laden und in Python zu zaehlen.
        Rollen ohne Geraete fehlen im Ergebnis.
        """
        stmt = (
            select(DeviceRow.role, func.count())
            .where(DeviceRow.location_id == location_id)
            .group_by(DeviceRow.role)
        )
        return {role: count for role, count in self._db.execute(stmt)}

    # --- Phase 12: Sampler und Sampling-Konfiguration --------------------

    def list_tracked_simulation_sensors(self) -> list[Device]:
        """Nur Sensoren, die der SimulationSampler lesen darf (http/mqtt posten selbst)."""
        stmt = select(DeviceRow).where(
            DeviceRow.role == "sensor",
            DeviceRow.device_family == "simulation",
            DeviceRow.protocol == "simulation",
            DeviceRow.tracking_enabled.is_(True),
        )
        return [self._to_device(row) for row in self._db.execute(stmt).scalars()]

    def update_sampling(
        self,
        device_id: UUID,
        sampling_interval_seconds: int | None,
        tracking_enabled: bool | None,
    ) -> Device | None:
        """Aendert nur die zwei Spalten, die GET .../sampling liefert. None = unveraendert."""
        row = self._db.get(DeviceRow, device_id)
        if row is None:
            return None
        if sampling_interval_seconds is not None:
            row.sampling_interval_seconds = sampling_interval_seconds
        if tracking_enabled is not None:
            row.tracking_enabled = tracking_enabled
        self._db.commit()
        self._db.refresh(row)
        return self._to_device(row)

    # --- Mapping ----------------------------------------------------------

    @staticmethod
    def _to_row(device: Device) -> DeviceRow:
        row = DeviceRow(
            device_type=device.device_type,
            role=device.role,
            device_family=device.device_family,
            display_name=device.display_name,
            default_config=device.default_config,
            location_id=device.location_id,
            zone_id=device.zone_id,
            tracking_enabled=device.tracking_enabled,
            protocol=device.protocol,
            sampling_interval_seconds=device.sampling_interval_seconds,
        )
        # Phase 8: ein neuer Aktuator bekommt sofort seine Zustandszeile,
        # im selben Commit wie das Geraet selbst.
        if device.role == "actuator":
            row.actuator_state = ActuatorStateRow(state=INITIAL_STATE)
        return row

    @staticmethod
    def _to_device(row: DeviceRow) -> Device:
        return Device(
            id=row.id,
            device_type=row.device_type,
            role=row.role,
            device_family=row.device_family,
            # Die Spalte erlaubt NULL, das Domain-Device verlangt einen Namen.
            display_name=row.display_name or row.device_type,
            default_config=row.default_config,
            state=row.actuator_state.state if row.actuator_state else None,
            location_id=row.location_id,
            zone_id=row.zone_id,
            tracking_enabled=row.tracking_enabled,
            protocol=row.protocol,
            sampling_interval_seconds=row.sampling_interval_seconds,
        )

    @staticmethod
    def _to_sensor(row: DeviceRow) -> Sensor:
        return Sensor(
            id=row.id,
            device_type=row.device_type,
            display_name=row.display_name,
            default_config=row.default_config,
        )
