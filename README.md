# Smart Greenhouse

A three-tier smart-greenhouse monitoring system: a **FastAPI** backend, **PostgreSQL** with **Alembic** migrations, and a **Vite + React + TypeScript + Tailwind** frontend. This repository is built up phase by phase; Phase 1 is the runnable skeleton with no business tables yet.

## Prerequisites

| Tool | Minimum version |
|------|-----------------|
| Python | 3.11+ |
| Node.js | 20 LTS |
| Docker Desktop | current |
| Git | any |

## First-time setup

```bash
# 1. Environment
cp .env.example .env                 # root: DB credentials, DATABASE_URL, API host/port, CORS
cp frontend/.env.example frontend/.env.local   # optional: VITE_API_BASE_URL

# 2. Database (PostgreSQL 16 via Docker Compose)
docker compose up -d
docker compose ps                    # wait until postgres is "healthy"

# 3. Backend (from backend/)
cd backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -e ".[dev]"

# 4. Apply all migrations (full schema + idempotent demo seed)
alembic upgrade head
alembic current                      # should point at c4f1a2b3d5e6 (schema_hardening)

# 5. Frontend (from frontend/)
cd ../frontend
npm install
```

## Daily start

Run each in its own terminal:

```bash
# Database
docker compose up -d

# Backend  (from backend/, venv active)
cd backend/src && uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Frontend (from frontend/)
cd frontend && npm run dev
```

> **Note:** start Uvicorn from `backend/src/` so the `infrastructure` / `interfaces` packages import correctly.

## URLs

| What | URL |
|------|-----|
| API root (discovery) | http://localhost:8000/ |
| Health check | http://localhost:8000/health |
| Scalar API reference | http://localhost:8000/scalar |
| OpenAPI schema | http://localhost:8000/openapi.json |
| Web UI | http://localhost:5173/ |
| Dashboard | http://localhost:5173/dashboard |

Swagger `/docs` and ReDoc `/redoc` are intentionally disabled; use Scalar instead.

## Quality tooling (optional)

```bash
cd backend
ruff check . && ruff format --check .
PYTHONPATH=src pytest
```

## Phase order

See [docs/phases/README.md](docs/phases/README.md) for the full phase sequence.

- Phase 2 (Factory Method) adds the `devices` table, sensor creators, `/api/sensors`, and fills the **Sensors** dashboard section.
- Phase 3 (Abstract Factory) adds device families, `/api/devices`, and the **Devices** dashboard section.
- Phase 4 (Builder) adds the `locations` and `zones` tables (FK `zones.location_id`), `/api/locations/config`, and the **Configuration** dashboard wizard.
- Phase 12 (API + WebSocket hardening) adds the dashboard WebSocket, the simulation sampler, device HTTP, an optional MQTT subscriber and the `schema_hardening` migration. See below.

## Phase 12 — Live dashboard

### Quick demo (no hardware, no broker)

```bash
docker compose up -d postgres
cd backend && alembic upgrade head            # schema + demo seed
cd src && uvicorn main:app --reload --port 8000
cd frontend && npm run dev                    # open http://localhost:5173/dashboard
```

The seed creates **Demo greenhouse → Bench 1** and the sensor **Demo moisture sensor**
(`protocol=simulation`, `sampling_interval_seconds=5`, `tracking_enabled=true`).
The backend starts the `SimulationSampler` with the app. Every 5 seconds the sensor card
shows a new value, without "Read now" and without a page refresh. The header badge shows
**Live** (WebSocket connected), **Connecting…** or **Live down**. ESP32 and Mosquitto are optional.

The seed is idempotent (fixed ids, `ON CONFLICT DO NOTHING`).

### REST

All REST routes are under **`/api/...`**. Only `GET /health` has no prefix. Scalar
(`/scalar`) documents every route, including the device routes. The frontend uses a single
base URL (`VITE_API_BASE_URL`, default `http://localhost:8000`) in `frontend/src/services/api.ts`.

### Dashboard WebSocket

`ws://localhost:8000/api/ws` is for the **dashboard only**. It is not a device channel.
The server sends JSON `{ "type": ..., "payload": {...} }`:

| `type` | Payload |
|--------|---------|
| `reading.created` | `device_id`, `value`, `unit`, `source`, `recorded_at`, plus `zone_id` / `location_id` when assigned |
| `alert.created` | `id`, `severity`, `message`, `event_type`, `created_at`, plus `device_id` / `zone_id` / `location_id` when set |
| `actuator.state_changed` | `device_id`, `state` |

The socket is a subscriber on the same Phase 11 `EventBus` (`interfaces/api/event_bus.py`).
`reading.created` is only sent for devices with `tracking_enabled=true`. Tracking off still
stores the row but sends no frame.

**Fallback:** while the socket is connected, sensor cards apply `reading.created` and do not
poll. The event feed reloads on `alert.created`. When the socket is down, the cards poll
`GET /api/sensors/{id}/readings?limit=1` and the feed polls `GET /api/alerts` every 5 s.
The client reconnects every 3 s.

### Device HTTP (optional, e.g. ESP32 with `protocol=http`)

```bash
DEVICE=<device uuid>
curl http://localhost:8000/api/devices/$DEVICE/sampling
# {"sampling_interval_seconds": 60, "tracking_enabled": true}
curl -X POST http://localhost:8000/api/devices/$DEVICE/readings \
     -H 'Content-Type: application/json' -d '{"value": 0.41, "unit": "vwc"}'
# stored with source "http"; with tracking on, a reading.created frame follows
curl -X PATCH http://localhost:8000/api/devices/$DEVICE/sampling \
     -H 'Content-Type: application/json' -d '{"sampling_interval_seconds": 30}'
```

The device reads its interval with GET and posts on its own clock. The backend does not poll
the device. The route calls the translator (`translate_device_payload`, `source=http`) and
then `ReadingService.ingest`. Unknown device → logged and 404.

### MQTT (optional, `protocol=mqtt`)

Mosquitto is a Compose **profile**, so a normal `docker compose up` does not start it.
The subscriber only starts when `MQTT_BROKER_URL` is set.

```bash
docker compose --profile mqtt up -d mosquitto
# root .env:  MQTT_BROKER_URL=mqtt://localhost:1883   (in Compose: mqtt://mosquitto:1883)
# restart the backend, then publish one reading:
docker exec greenhouse-mosquitto mosquitto_pub \
  -t greenhouse/devices/$DEVICE/reading -m '{"value": 0.33, "unit": "vwc"}'
```

- `greenhouse/devices/{device_id}/reading` → same translator (`source=mqtt`) → `ReadingService.ingest`.
  With tracking on, you see a `sensor_readings` row and a `reading.created` frame.
- `PATCH /api/devices/{id}/sampling` on a `protocol=mqtt` device publishes a **retained**
  `{"sampling_interval_seconds": 30, "tracking_enabled": true}` on
  `greenhouse/devices/{device_id}/config`. The device should follow that config.
  An `http` device uses GET instead. Simulation devices never need the broker.

The backend Docker image installs `paho-mqtt`; rebuild it once with `docker compose build backend`.

### Schema note

Migration chain: `001_baseline → devices → device_family → locations_and_zones →
sensor_readings → automation_rules → actuator_states → actuator_execution_log →
command_log → alerts → schema_hardening`.

`schema_hardening` (forward-only) adds `devices.protocol` and `devices.sampling_interval_seconds`,
the indexes `alerts (location_id, created_at)` and `alerts (status, created_at)`, and the demo seed.
Already in place from earlier phases: `sensor_readings (device_id, recorded_at DESC)` for
"latest reading per device", `alerts (created_at)`, `command_log (created_at)`.
`ON DELETE`: readings, logs and actuator states → `CASCADE` with their device;
`devices.location_id/zone_id` and all `alerts` FKs → `SET NULL` (alerts stay as history).
