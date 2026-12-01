import { useEffect, useState, type ReactNode } from 'react'
import { fetchOverview, type LocationOverviewDto, type ReadingDto } from '../../services/api'
import { subscribeRealtime } from '../../services/realtime'

/**
 * Uebersicht eines Standorts.
 *
 * Genau ein Request (fetchOverview) liefert alles; die Karten zeigen nur das DTO an.
 * Das Panel kombiniert keine weiteren API-Aufrufe - das erledigt die Facade im Backend.
 */
export function OverviewPanel() {
  const [locationId, setLocationId] = useState('')
  const [overview, setOverview] = useState<LocationOverviewDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Phase 12: reading.created aktualisiert den passenden Messwert der Uebersicht direkt.
  useEffect(
    () =>
      subscribeRealtime((event) => {
        if (event.type !== 'reading.created') return
        const r = event.payload as ReadingDto
        setOverview((current) =>
          current && {
            ...current,
            latest_readings: current.latest_readings.map((x) =>
              x.device_id === r.device_id ? { ...x, value: r.value, unit: r.unit, recorded_at: r.recorded_at } : x,
            ),
          },
        )
      }),
    [],
  )

  async function load() {
    if (!locationId.trim()) {
      setError('Enter a location id first.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      setOverview(await fetchOverview(locationId.trim()))
    } catch (err) {
      setOverview(null)
      setError(err instanceof Error ? err.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="overview" className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Overview</h2>
        <span className="panel-tag">Phase 7 · Facade</span>
      </div>
      <p className="panel-note">Devices, latest readings, strategy and recommendation of one location, in one request.</p>

      <div className="mt-3 flex gap-2">
        <input
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          placeholder="location id"
          aria-label="Location id"
          className="input min-w-0 flex-1 font-mono"
        />
        <button onClick={load} disabled={busy} className="btn btn-secondary">
          {busy ? 'Loading…' : overview ? 'Refresh' : 'Load'}
        </button>
      </div>

      {error && <p className="error-box">{error}</p>}

      {overview && (
        <>
          <dl className="mt-3 rounded-md bg-raised/60 px-3 py-1">
            <Row label="Location">{overview.location.name}</Row>
            <Row label="Devices">
              <span className="num">
                {overview.device_counts.sensor ?? 0} sensors · {overview.device_counts.actuator ?? 0} actuators
              </span>
            </Row>
            <Row label="Strategy">{overview.strategy_key ?? <span className="text-muted">—</span>}</Row>
            <Row label="Recommendation">
              {overview.last_recommendation ? (
                <span title={overview.last_recommendation.reason}>{overview.last_recommendation.action}</span>
              ) : (
                <span className="text-muted">not ready yet</span>
              )}
            </Row>
          </dl>
          {overview.last_recommendation && (
            <p className="mt-2 text-sm text-muted">{overview.last_recommendation.reason}</p>
          )}

          <h3 className="mt-4 text-sm font-medium">Latest readings</h3>
          {overview.latest_readings.length === 0 ? (
            <p className="empty-box mt-2">No readings at this location yet.</p>
          ) : (
            <ul className="mt-1 divide-y divide-rule">
              {overview.latest_readings.map((r) => (
                <li key={r.device_id} className="flex items-center gap-3 py-2">
                  <span className="font-mono text-xs text-muted">{r.device_id.slice(0, 8)}</span>
                  <span className="num ml-auto text-data">
                    {r.value} <span className="text-muted">{r.unit}</span>
                  </span>
                  <span className="num w-20 text-right text-xs text-muted">
                    {new Date(r.recorded_at).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="truncate text-right">{children}</dd>
    </div>
  )
}
