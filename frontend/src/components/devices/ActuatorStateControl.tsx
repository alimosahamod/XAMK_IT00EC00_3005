import { useState } from 'react'
import { transitionActuator, type ActuatorState, type DeviceDto } from '../../services/api'

// Nur Farben fuer die Anzeige. Welche Wechsel erlaubt sind, entscheidet das Backend.
const BADGE_STYLES: Record<ActuatorState, string> = {
  off: 'border border-control text-muted',
  idle: 'pill-neutral',
  running: 'pill-positive',
  error: 'pill-negative',
  maintenance: 'pill-warning',
}

const STATES = Object.keys(BADGE_STYLES) as ActuatorState[]

// Badge mit Tooltip: zeigt, welche Befehle im aktuellen Zustand moeglich sind.
export function StateBadge({ device }: { device: DeviceDto }) {
  if (!device.state) return null
  const tooltip = `Allowed commands: ${device.allowed_commands.join(', ') || 'none'}`
  return (
    <span
      title={tooltip}
      className={`cursor-help pill ${BADGE_STYLES[device.state]}`}
    >
      {device.state}
    </span>
  )
}

// Demo-Steuerung bis Phase 10: jeder Zielzustand kann gewaehlt werden,
// das Backend lehnt illegale Wechsel ab und die Meldung wird angezeigt.
export function ActuatorStateControl({
  device,
  onChange,
}: {
  device: DeviceDto
  onChange: (updated: DeviceDto) => void
}) {
  const [target, setTarget] = useState<ActuatorState>('running')
  const [error, setError] = useState<string | null>(null)

  async function handleApply() {
    setError(null)
    try {
      onChange(await transitionActuator(device.id, target))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change state.')
    }
  }

  return (
    <div className="mt-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted">Move to</span>
        <select
          value={target}
          onChange={(event) => setTarget(event.target.value as ActuatorState)}
          aria-label={`Target state for ${device.display_name}`}
          className="input h-8"
        >
          {STATES.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
        <button
          onClick={handleApply}
          className="btn btn-secondary btn-sm"
        >
          Apply
        </button>
      </div>
      {error && <p className="mt-1 text-sm text-negative">{error}</p>}
    </div>
  )
}
