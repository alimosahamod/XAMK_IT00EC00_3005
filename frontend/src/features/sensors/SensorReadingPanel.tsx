import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchLatestReading, readSensor, type ReadingDto } from '../../services/api'
import { getRealtimeStatus, subscribeRealtime, subscribeStatus } from '../../services/realtime'

// Phase 5 Fallback: nur wenn der WebSocket NICHT verbunden ist, wird gepollt.
const POLL_MS = 5000

// Quelle als neutrales Pill: welcher Adapter / Transport den Wert geliefert hat.
const sourceStyles: Record<string, string> = {
  simulation: 'pill-neutral',
  vendor: 'pill-neutral',
  http: 'pill-neutral',
  mqtt: 'pill-neutral',
}

export function SensorReadingPanel({ sensorId }: { sensorId: string }) {
  const [reading, setReading] = useState<ReadingDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = useSyncExternalStore(subscribeStatus, getRealtimeStatus) === 'connected'

  // Phase 12: reading.created vom WebSocket ersetzt den Wert direkt in der Karte.
  useEffect(
    () =>
      subscribeRealtime((event) => {
        const payload = event.payload as ReadingDto
        if (event.type === 'reading.created' && payload.device_id === sensorId) setReading(payload)
      }),
    [sensorId],
  )

  // Socket verbunden -> kein Poll. Socket down -> Phase-5-Poll laeuft wieder.
  useEffect(() => {
    if (live) return
    const timer = setInterval(() => {
      fetchLatestReading(sensorId)
        .then((latest) => latest && setReading(latest))
        .catch(() => {})
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [live, sensorId])

  // Nach einem Refresh kommt der Wert aus der DB, nicht aus altem React-State.
  useEffect(() => {
    let active = true
    fetchLatestReading(sensorId)
      .then((latest) => {
        if (active) setReading(latest)
      })
      .catch(() => {
        if (active) setError('Could not load last reading.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [sensorId])

  async function handleRead() {
    setBusy(true)
    setError(null)
    try {
      setReading(await readSensor(sensorId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read sensor.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 sm:w-auto sm:flex-none sm:flex-nowrap">
      {loading ? (
        <span className="text-sm text-muted">Loading…</span>
      ) : reading ? (
        <>
          {/* key = Messzeit: jeder neue Wert spielt das kurze Aufleuchten neu ab. */}
          <span
            key={reading.recorded_at}
            className="live-tick num rounded px-1 text-lg font-medium text-data sm:w-28 sm:text-right"
          >
            {formatValue(reading.value, reading.unit)}
            <span className="ml-1 text-sm font-normal text-muted">{reading.unit}</span>
          </span>
          <span className={`pill justify-center sm:w-20 ${sourceStyles[reading.source] ?? 'pill-neutral'}`}>
            {reading.source}
          </span>
          <span className="num text-sm text-muted sm:w-16 sm:text-right">
            {new Date(reading.recorded_at).toLocaleTimeString()}
          </span>
        </>
      ) : (
        <span className="text-sm text-muted sm:w-[17rem] sm:text-right">No reading yet</span>
      )}

      <button onClick={handleRead} disabled={busy} className="btn btn-ghost btn-sm ml-auto sm:ml-0 sm:w-24">
        {busy ? 'Reading…' : 'Read now'}
      </button>

      {error && <p className="error-box w-full">{error}</p>}
    </div>
  )
}

// Feste Nachkommastellen je Einheit: Feuchte 3, Licht ganze Lux mit Tausendertrennung.
function formatValue(value: number, unit: string): string {
  if (unit === 'lux') return Math.round(value).toLocaleString('en-US')
  return value.toFixed(3)
}
