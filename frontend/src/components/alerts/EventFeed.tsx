import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchAlerts, type AlertDto, type AlertSeverity } from '../../services/api'
import { getRealtimeStatus, subscribeRealtime, subscribeStatus } from '../../services/realtime'

// Phase 12: WebSocket bevorzugt. Polling alle 5 s nur als Fallback, wenn der Socket down ist.
const POLL_MS = 5000
// Im Feed sichtbare Zeilen; der Rest hinter "View all".
const VISIBLE = 6

/**
 * Event-Feed aus der Tabelle `alerts` (neueste zuerst).
 *
 * Die Alarme schreibt der AlertPersistenceSubscriber im Backend. Dieses Panel liest
 * sie nur und fragt alle 5 Sekunden neu nach. Weil sie in der DB liegen,
 * sind sie nach einem Refresh der Seite noch da.
 */
export function EventFeed() {
  const [alerts, setAlerts] = useState<AlertDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Eingabefelder und die tatsaechlich aktiven Filter (erst nach "Apply").
  const [locationInput, setLocationInput] = useState('')
  const [zoneInput, setZoneInput] = useState('')
  const [filters, setFilters] = useState({ location_id: '', zone_id: '' })
  const [showAll, setShowAll] = useState(false)
  const live = useSyncExternalStore(subscribeStatus, getRealtimeStatus) === 'connected'

  useEffect(() => {
    let active = true
    const load = () =>
      fetchAlerts(filters)
        .then((rows) => {
          if (!active) return
          setError(null)
          setAlerts(rows)
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Could not load alerts.')
        })
        .finally(() => {
          if (active) setLoading(false)
        })

    load() // sofort laden

    // Live: bei alert.created neu laden (die Filter bleiben so im Backend).
    if (live) {
      const unsubscribe = subscribeRealtime((event) => {
        if (event.type === 'alert.created') load()
      })
      return () => {
        active = false
        unsubscribe()
      }
    }

    // Fallback: Socket down -> alle 5 Sekunden pollen.
    const timer = setInterval(load, POLL_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [filters, live])

  const applyFilters = () => setFilters({ location_id: locationInput.trim(), zone_id: zoneInput.trim() })

  return (
    <section
      id="events"
      className="panel"
    >
      <div className="panel-head">
        <h2 className="panel-title">Events</h2>
        <span className="panel-tag">Phase 11 · Observer · Phase 12</span>
      </div>
      <p className="panel-note">
        {alerts.length} active alerts, newest first ·{' '}
        {live ? 'live' : 'socket down, refreshing every 5 s'}
      </p>

      <div className="mt-4 grid grid-cols-[1fr_1fr_auto] gap-2">
        <input
          value={locationInput}
          onChange={(e) => setLocationInput(e.target.value)}
          placeholder="location id"
          aria-label="Filter by location id"
          className="input min-w-0 flex-1 font-mono"
        />
        <input
          value={zoneInput}
          onChange={(e) => setZoneInput(e.target.value)}
          placeholder="zone id"
          aria-label="Filter by zone id"
          className="input min-w-0 flex-1 font-mono"
        />
        <button
          onClick={applyFilters}
          className="btn btn-secondary"
        >
          Apply
        </button>
      </div>

      {error && (
        <p className="error-box">
          {error}
        </p>
      )}

      <div className="mt-3">
        {loading && alerts.length === 0 ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : alerts.length === 0 ? (
          <div className="empty-box">No active alerts. Moisture is inside every zone band.</div>
        ) : (
          <>
            <ul className="divide-y divide-rule">
              {(showAll ? alerts : alerts.slice(0, VISIBLE)).map((alert) => (
                <li key={alert.id} className="flex items-start gap-3 py-2.5">
                  <SeverityBadge severity={alert.severity} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{alert.message}</p>
                    <p className="truncate text-xs text-muted">
                      {alert.event_type}
                      {alert.device_id && (
                        <>
                          {' · device '}
                          <span className="font-mono">{alert.device_id.slice(0, 8)}</span>
                        </>
                      )}
                      {alert.zone_id ? (
                        <>
                          {' · zone '}
                          <span className="font-mono">{alert.zone_id.slice(0, 8)}</span>
                        </>
                      ) : (
                        ' · no zone'
                      )}
                    </p>
                  </div>
                  <span className="num whitespace-nowrap text-xs text-muted">
                    {new Date(alert.created_at).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
            {alerts.length > VISIBLE && (
              <button onClick={() => setShowAll((v) => !v)} className="btn btn-ghost btn-sm mt-2 w-full">
                {showAll ? 'Show fewer' : `View all ${alerts.length}`}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

// Farbe nach Schweregrad: critical rot, warning gelb, info grau.
const SEVERITY_STYLES: Record<AlertSeverity, string> = {
  critical: 'pill-negative',
  warning: 'pill-warning',
  info: 'pill-neutral',
}

function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  return (
    <span className={`pill mt-0.5 ${SEVERITY_STYLES[severity]}`}>{severity}</span>
  )
}
