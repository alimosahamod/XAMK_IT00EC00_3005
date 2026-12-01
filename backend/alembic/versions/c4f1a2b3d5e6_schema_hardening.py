"""schema_hardening

Revision ID: c4f1a2b3d5e6
Revises: 39d8b4f2a497
Create Date: 2026-12-01 10:00:00.000000

Phase 12: forward-only Hardening. Aeltere Revisionen bleiben unveraendert.

- devices.protocol + devices.sampling_interval_seconds (Sampler, Device-HTTP, MQTT)
- Indexe, die der Live-Betrieb braucht (Alarm-Feed nach Standort / Status)
- Idempotenter Demo-Seed: ein Standort, eine Zone, ein Simulations-Feuchtesensor
  mit 5-Sekunden-Intervall und tracking_enabled=true, plus ein erster Messwert.

ON DELETE ist bereits in den frueheren Revisionen gesetzt und wird hier nicht
geaendert: Messwerte, Logs, Zustaende -> CASCADE; devices.location_id/zone_id
und alle alerts-FKs -> SET NULL; zones/automation_rules -> CASCADE.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c4f1a2b3d5e6"
down_revision: Union[str, Sequence[str], None] = "39d8b4f2a497"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Feste ids, damit der Seed bei jedem Lauf dieselben Zeilen trifft (ON CONFLICT DO NOTHING).
DEMO_LOCATION_ID = "00000000-0000-4000-8000-000000000001"
DEMO_ZONE_ID = "00000000-0000-4000-8000-000000000002"
DEMO_SENSOR_ID = "00000000-0000-4000-8000-000000000003"


def upgrade() -> None:
    op.add_column(
        "devices",
        sa.Column("protocol", sa.String(length=16), server_default=sa.text("'simulation'"), nullable=False),
    )
    op.add_column(
        "devices",
        sa.Column("sampling_interval_seconds", sa.Integer(), server_default=sa.text("60"), nullable=False),
    )

    # sensor_readings (device_id, recorded_at DESC) und command_log (created_at)
    # existieren schon seit Phase 5 bzw. 10.
    op.create_index("ix_alerts_location_id_created_at", "alerts", ["location_id", "created_at"])
    op.create_index("ix_alerts_status_created_at", "alerts", ["status", "created_at"])

    # --- Idempotenter Demo-Seed ---------------------------------------------
    op.execute(
        f"""
        INSERT INTO locations (id, name)
        VALUES ('{DEMO_LOCATION_ID}', 'Demo greenhouse')
        ON CONFLICT (id) DO NOTHING
        """
    )
    op.execute(
        f"""
        INSERT INTO zones (id, location_id, name, moisture_threshold_low, moisture_threshold_high)
        VALUES ('{DEMO_ZONE_ID}', '{DEMO_LOCATION_ID}', 'Bench 1', 0.17, 0.40)
        ON CONFLICT (id) DO NOTHING
        """
    )
    op.execute(
        f"""
        INSERT INTO devices (id, device_type, role, device_family, display_name, default_config,
                             location_id, zone_id, tracking_enabled, protocol, sampling_interval_seconds)
        VALUES ('{DEMO_SENSOR_ID}', 'moisture_sensor', 'sensor', 'simulation', 'Demo moisture sensor',
                '{{"unit": "vwc"}}'::jsonb, '{DEMO_LOCATION_ID}', '{DEMO_ZONE_ID}', true, 'simulation', 5)
        ON CONFLICT (id) DO NOTHING
        """
    )
    # Ein erster Messwert, aber nur wenn der Sensor noch keinen hat.
    op.execute(
        f"""
        INSERT INTO sensor_readings (device_id, value, unit, source, recorded_at)
        SELECT '{DEMO_SENSOR_ID}', 0.3, 'vwc', 'simulation', now()
        WHERE NOT EXISTS (SELECT 1 FROM sensor_readings WHERE device_id = '{DEMO_SENSOR_ID}')
        """
    )


def downgrade() -> None:
    # CASCADE / SET NULL raeumen Messwerte und Alarm-Referenzen mit auf.
    op.execute(f"DELETE FROM devices WHERE id = '{DEMO_SENSOR_ID}'")
    op.execute(f"DELETE FROM locations WHERE id = '{DEMO_LOCATION_ID}'")
    op.drop_index("ix_alerts_status_created_at", table_name="alerts")
    op.drop_index("ix_alerts_location_id_created_at", table_name="alerts")
    op.drop_column("devices", "sampling_interval_seconds")
    op.drop_column("devices", "protocol")
