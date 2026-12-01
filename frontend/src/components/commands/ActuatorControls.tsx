import { useEffect, useState } from 'react'
import {
  fetchDevices,
  submitCommand,
  type CommandResultDto,
  type CommandType,
  type DeviceDto,
} from '../../services/api'
import { StateBadge } from '../devices/ActuatorStateControl'
import { CommandStatusBadge } from './CommandHistory'

interface Control {
  commandType: CommandType
  label: string
  // Welcher Befehl der State-Maschine (Phase 8) in allowed_commands stehen muss.
  requires: string
}

// Welche Buttons ein Geraetetyp bekommt. Das ist nur Anzeige: ob ein Befehl
// wirklich erlaubt ist, entscheidet immer der State-Guard im Backend.
const CONTROLS: Record<string, Control[]> = {
  water_pump: [
    { commandType: 'start_pump', label: 'Start pump', requires: 'start' },
    { commandType: 'stop_pump', label: 'Stop pump', requires: 'stop' },
  ],
  grow_light: [{ commandType: 'switch_off_light', label: 'Switch off', requires: 'stop' }],
}

function isEnabled(device: DeviceDto, control: Control): boolean {
  return device.allowed_commands.includes(control.requires)
}

// set_light_level schaltet aus idle ein ("start") und darf auch die Helligkeit eines laufenden Lichts aendern.
function canSetLightLevel(device: DeviceDto): boolean {
  return device.allowed_commands.includes('start') || device.state === 'running'
}

/**
 * Steuerung der Aktuatoren ueber Commands.
 *
 * Jeder Klick schickt nur { command_type, device_id, payload } an POST /api/commands.
 * Das Backend baut daraus ein Command-Objekt, prueft den Zustand, ruft den dekorierten
 * Port auf und schreibt command_log. Danach wird alles neu geladen.
 */
export function ActuatorControls({ onCommandDone }: { onCommandDone: () => void }) {
  const [actuators, setActuators] = useState<DeviceDto[]>([])
  const [levels, setLevels] = useState<Record<string, number>>({})
  const [lastResult, setLastResult] = useState<CommandResultDto | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    fetchDevices({ role: 'actuator' })
      .then((devices) => {
        if (!active) return
        setError(null)
        setActuators(devices)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load actuators.')
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  async function send(device: DeviceDto, commandType: CommandType, payload: Record<string, unknown> = {}) {
    setBusyId(device.id)
    setError(null)
    try {
      // rejected/failed kommen als normales Ergebnis (200) zurueck, nicht als Fehler.
      setLastResult(await submitCommand(commandType, device.id, payload))
    } catch (err) {
      // Nur 400/404 landen hier (unbekannter Typ, falscher Payload, Geraet fehlt).
      setError(err instanceof Error ? err.message : 'Could not send command.')
    } finally {
      setBusyId(null)
      // Neuer Zustand -> neue allowed_commands; Historie und Execution-Log neu laden.
      setReloadKey((key) => key + 1)
      onCommandDone()
    }
  }

  const nameOf = (deviceId: string) =>
    actuators.find((d) => d.id === deviceId)?.display_name ?? deviceId.slice(0, 8)

  return (
    <section
      id="controls"
      className="panel"
    >
      <div className="panel-head">
        <h2 className="panel-title">Controls</h2>
        <span className="panel-tag">Phase 10 · Command</span>
      </div>
      <p className="panel-note">{actuators.length} actuators · only commands the current state allows are enabled</p>

      {error && (
        <p className="error-box">
          {error}
        </p>
      )}

      {actuators.length === 0 ? (
        <div className="empty-box mt-4">No actuators yet. Provision a kit under Devices.</div>
      ) : (
        <ul className="mt-3 divide-y divide-rule">
          {actuators.map((device) => {
            const busy = busyId === device.id
            const level = levels[device.id] ?? 70
            return (
              <li key={device.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="flex min-w-[12rem] flex-1 items-center gap-2">
                  <span className="truncate font-medium">{device.display_name}</span>
                  <StateBadge device={device} />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {device.device_type === 'grow_light' && (
                    <>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={level}
                        onChange={(e) => setLevels((all) => ({ ...all, [device.id]: Number(e.target.value) }))}
                        aria-label={`Light level for ${device.display_name}`}
                        className="w-24 accent-primary"
                      />
                      <span className="num w-10 text-right text-sm text-muted">{level}%</span>
                      <CommandButton
                        label="Set level"
                        disabled={busy || !canSetLightLevel(device)}
                        onClick={() => send(device, 'set_light_level', { level })}
                      />
                    </>
                  )}
                  {(CONTROLS[device.device_type] ?? []).map((control) => (
                    <CommandButton
                      key={control.commandType}
                      label={control.label}
                      disabled={busy || !isEnabled(device, control)}
                      onClick={() => send(device, control.commandType)}
                    />
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {lastResult && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
          Last: <span className="text-ink">{lastResult.command_type}</span> on {nameOf(lastResult.device_id)}
          <CommandStatusBadge status={lastResult.status} />
          {lastResult.error_message && <span>{lastResult.error_message}</span>}
        </p>
      )}
    </section>
  )
}

function CommandButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="btn btn-primary btn-sm"
    >
      {label}
    </button>
  )
}
