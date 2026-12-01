import { useEffect, useState } from 'react'
import {
  fetchCommands,
  fetchDevices,
  type CommandLogDto,
  type CommandStatus,
  type DeviceDto,
} from '../../services/api'

/**
 * Befehlshistorie aus command_log (neueste zuerst).
 *
 * Zeigt jeden Versuch: success, failed (Policy/Adapter) und rejected (State-Guard).
 * `reloadKey` kommt vom Dashboard und steigt nach jedem gesendeten Befehl.
 */
// Uebersicht: nur die neuesten Versuche (die API liefert bis zu 200).
const ROWS = 10

export function CommandHistory({ reloadKey }: { reloadKey: number }) {
  const [commands, setCommands] = useState<CommandLogDto[]>([])
  const [actuators, setActuators] = useState<DeviceDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [localKey, setLocalKey] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([fetchCommands(ROWS), fetchDevices({ role: 'actuator' })])
      .then(([rows, devices]) => {
        if (!active) return
        setError(null)
        setCommands(rows)
        setActuators(devices)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load command history.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey, localKey])

  const nameOf = (deviceId: string) =>
    actuators.find((d) => d.id === deviceId)?.display_name ?? deviceId.slice(0, 8)

  return (
    <section
      id="command-history"
      className="panel"
    >
      <div className="panel-head">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="panel-title">Command history</h2>
          <span className="panel-tag">Phase 10 · Command</span>
        </div>
        <button onClick={() => setLocalKey((key) => key + 1)} className="btn btn-ghost btn-sm">
          Refresh
        </button>
      </div>
      <p className="panel-note">
        {ROWS} newest attempts from command_log · a rejected command left the actuator unchanged
      </p>

      {error && (
        <p className="error-box">
          {error}
        </p>
      )}

      <div className="mt-3 overflow-x-auto">
        {loading && commands.length === 0 ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : commands.length === 0 ? (
          <div className="empty-box">No commands yet. Start a pump or set a light level under Controls.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="py-2 pr-3 font-normal">Time</th>
                <th className="py-2 pr-3 font-normal">Device</th>
                <th className="py-2 pr-3 font-normal">Command</th>
                <th className="py-2 pr-3 font-normal">Status</th>
                <th className="py-2 font-normal">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {commands.map((row) => (
                <tr key={row.id}>
                  <td className="num whitespace-nowrap py-2.5 pr-3 text-muted">
                    {new Date(row.created_at).toLocaleTimeString()}
                  </td>
                  <td className="py-2.5 pr-3">{nameOf(row.device_id)}</td>
                  <td className="py-2.5 pr-3 text-muted">
                    {row.command_type}
                    {Object.keys(row.payload).length > 0 && (
                      <span className="text-muted"> {JSON.stringify(row.payload)}</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    <CommandStatusBadge status={row.status} />
                  </td>
                  <td className="py-2.5 text-muted">{row.error_message ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

const STATUS_STYLES: Record<CommandStatus, string> = {
  success: 'pill-positive',
  failed: 'pill-negative',
  rejected: 'pill-warning',
}

export function CommandStatusBadge({ status }: { status: CommandStatus }) {
  return <span className={`pill ${STATUS_STYLES[status]}`}>{status}</span>
}
