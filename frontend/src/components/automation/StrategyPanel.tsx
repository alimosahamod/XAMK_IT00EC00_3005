import { useEffect, useState } from 'react'
import {
  evaluateAutomation,
  fetchAutomationRule,
  fetchSensors,
  fetchStrategyKeys,
  linkSensorToLocation,
  saveStrategy,
  type RecommendationDto,
  type SensorDto,
} from '../../services/api'

// Farbe der Empfehlung: irrigate faellt auf, wait bleibt ruhig.
const actionStyles: Record<string, string> = {
  irrigate: 'pill-warning',
  wait: 'pill-neutral',
}

/**
 * Strategie pro Standort waehlen, speichern und auswerten.
 *
 * Das Panel entscheidet nichts selbst: Save speichert nur den Key,
 * Evaluate fragt das Backend, das den gespeicherten Key verwendet.
 */
export function StrategyPanel() {
  const [keys, setKeys] = useState<string[]>([])
  const [sensors, setSensors] = useState<SensorDto[]>([])
  const [locationId, setLocationId] = useState('')
  const [strategyKey, setStrategyKey] = useState('')
  const [sensorId, setSensorId] = useState('')
  const [result, setResult] = useState<RecommendationDto | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetchStrategyKeys()
      .then((loaded) => {
        setKeys(loaded)
        setStrategyKey(loaded[0] ?? '')
      })
      .catch(() => setError('Could not load strategies.'))
    fetchSensors()
      .then((loaded) => setSensors(loaded.filter((s) => s.device_type === 'moisture_sensor')))
      .catch(() => setError('Could not load sensors.'))
  }, [])

  // Gemeinsamer Ablauf fuer alle Buttons: busy setzen, Meldungen leeren, Fehler zeigen.
  async function run(action: () => Promise<void>) {
    if (!locationId.trim()) {
      setError('Enter a location id first.')
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }

  const id = locationId.trim()

  const handleLoad = () =>
    run(async () => {
      const rule = await fetchAutomationRule(id)
      if (rule.strategy_key) {
        setStrategyKey(rule.strategy_key)
        setMessage(`Saved strategy: ${rule.strategy_key}`)
      } else {
        setMessage('No strategy saved for this location yet.')
      }
    })

  const handleSave = () =>
    run(async () => {
      const rule = await saveStrategy(id, strategyKey)
      setResult(null)
      setMessage(`Saved “${rule.strategy_key}”. Evaluate to see the new recommendation.`)
    })

  const handleLink = () =>
    run(async () => {
      if (!sensorId) throw new Error('Choose a moisture sensor first.')
      await linkSensorToLocation(id, sensorId)
      setMessage('Sensor linked. Read it in the sensor list, then evaluate.')
    })

  const handleEvaluate = () =>
    run(async () => {
      setResult(await evaluateAutomation(id))
    })

  return (
    <section
      id="automation"
      className="panel"
    >
      <div className="panel-head">
        <h2 className="panel-title">Automation</h2>
        <span className="panel-tag">Phase 6 · Strategy</span>
      </div>
      <p className="panel-note">
        One irrigation strategy per location, evaluated against the latest moisture reading and the zone thresholds.
      </p>

      <div className="mt-4 flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="label">Location id</span>
          <div className="flex gap-2">
            <input
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              placeholder="from the configuration card"
              className="input min-w-0 flex-1 font-mono"
            />
            <SecondaryButton onClick={handleLoad} disabled={busy}>
              Load
            </SecondaryButton>
          </div>
        </label>

        <label className="flex flex-col gap-2">
          <span className="label">Strategy</span>
          <div className="flex gap-2">
            <select
              value={strategyKey}
              onChange={(e) => setStrategyKey(e.target.value)}
              className="input min-w-0 flex-1"
            >
              {keys.map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </select>
            <button
              onClick={handleSave}
              disabled={busy || !strategyKey}
              className="btn btn-secondary"
            >
              Save
            </button>
          </div>
        </label>

        <label className="flex flex-col gap-2">
          <span className="label">Moisture sensor</span>
          <div className="flex gap-2">
            <select
              value={sensorId}
              onChange={(e) => setSensorId(e.target.value)}
              className="input min-w-0 flex-1"
            >
              <option value="">Choose a sensor…</option>
              {sensors.map((sensor) => (
                <option key={sensor.id} value={sensor.id}>
                  {sensor.display_name ?? sensor.device_type} ({sensor.id.slice(0, 8)})
                </option>
              ))}
            </select>
            <SecondaryButton onClick={handleLink} disabled={busy}>
              Link
            </SecondaryButton>
          </div>
        </label>

        <button
          onClick={handleEvaluate}
          disabled={busy}
          className="btn btn-secondary w-full"
        >
          {busy ? 'Working…' : 'Evaluate'}
        </button>
      </div>

      {message && (
        <p className="mt-3 rounded-md bg-raised px-3 py-2 text-sm text-ink">
          {message}
        </p>
      )}

      {error && (
        <p className="error-box">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-3 rounded-md bg-raised/60 p-3">
          <div className="flex items-center gap-2">
            <span className={`pill ${actionStyles[result.action] ?? actionStyles.wait}`}>{result.action}</span>
            <span className="text-sm text-muted">with {result.strategy_key}</span>
          </div>
          <p className="mt-2">{result.reason}</p>
        </div>
      )}
    </section>
  )
}

interface SecondaryButtonProps {
  onClick: () => void
  disabled: boolean
  children: string
}

function SecondaryButton({ onClick, disabled, children }: SecondaryButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="btn btn-ghost"
    >
      {children}
    </button>
  )
}
