import logging
from datetime import datetime

from application.readings.service import ReadingService
from domain.sensors.errors import SensorReadError
from infrastructure.persistence.device_repository import DeviceRepository
from infrastructure.persistence.reading_repository import ReadingRepository

logger = logging.getLogger(__name__)


class SimulationSampler:
    """Phase 12: liest getrackte Simulations-Sensoren, sobald ihr Intervall um ist.

    Er oeffnet keinen Socket und publiziert nichts selbst: jeder Wert geht ueber
    `ReadingService.take_reading` (Ingest), der `reading.created` veroeffentlicht.
    """

    def __init__(self, devices: DeviceRepository, readings: ReadingRepository, ingest: ReadingService):
        self._devices = devices
        self._readings = readings
        self._ingest = ingest

    def run_once(self, now: datetime) -> int:
        """Liest alle faelligen Sensoren einmal; gibt die Anzahl gelesener Sensoren zurueck."""
        taken = 0
        for device in self._devices.list_tracked_simulation_sensors():
            last = self._readings.latest_recorded_at(device.id)
            if last is not None and (now - last).total_seconds() < device.sampling_interval_seconds:
                continue  # Intervall noch nicht um
            try:
                self._ingest.take_reading(device.id)
                taken += 1
            except SensorReadError as exc:
                logger.warning("Sampler skipped %s: %s", device.id, exc)
        return taken
