import { useEffect, useState } from 'react'
import {
  fetchDevices,
  fetchExecutions,
  type DeviceDto,
  type ExecutionDto,
} from '../../services/api'

/**
 * Execution-Log aus actuator_execution_log.
 *
 * Das Panel kennt keine Policies. Es zeigt nur, was der Decorator-Stapel ins Log
 * geschrieben hat. Befehle kommen seit Phase 10 aus den Controls (Command);
 * `reloadKey` steigt nach jedem gesendeten Befehl.
 */
// Uebersicht: nur die neuesten Versuche.
const ROWS = 10

export function ExecutionLog({ reloadKey }: { reloadKey: number }) {
  const [executions, setExecutions] = useState<ExecutionDto[]>([])
  const [actuators, setActuators] = useState<DeviceDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Refresh-Button: laedt Log und Aktuatoren neu.
  const [localKey, setLocalKey] = useState(0)
  const refresh = () => setLocalKey((key) => key + 1)

  useEffect(() => {
    let active = true
    Promise.all([fetchExecutions(ROWS), fetchDevices({ role: 'actuator' })])
      .then(([rows, devices]) => {
        if (!active) return
        setError(null)
        setExecutions(rows)
        setActuators(devices)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load executions.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey, localKey])

  // Geraete-id -> Name, damit die Tabelle lesbar bleibt.
  const nameOf = (deviceId: string) =>
    actuators.find((d) => d.id === deviceId)?.display_name ?? deviceId.slice(0, 8)

  return (
    <section
      id="executions"
      className="panel"
    >
      <div className="panel-head">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="panel-title">Execution log</h2>
          <span className="panel-tag">Phase 9 · Decorator</span>
        </div>
        <button onClick={refresh} className="btn btn-ghost btn-sm">
          Refresh
        </button>
      </div>
      <p className="panel-note">
        {ROWS} newest attempts through logging → maxRunTime → simulation, blocked ones included
      </p>

      {error && (
        <p className="error-box">
          {error}
        </p>
      )}

      <div className="mt-3 overflow-x-auto">
        {loading && executions.length === 0 ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : executions.length === 0 ? (
          <div className="empty-box">No executions yet. Every command that passes the state guard lands here.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="py-2 pr-3 font-normal">Time</th>
                <th className="py-2 pr-3 font-normal">Device</th>
                <th className="py-2 pr-3 font-normal">Result</th>
                <th className="py-2 pr-3 font-normal">Policies</th>
                <th className="py-2 font-normal">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {executions.map((row) => (
                <tr key={row.id}>
                  <td className="num whitespace-nowrap py-2.5 pr-3 text-muted">
                    {new Date(row.created_at).toLocaleTimeString()}
                  </td>
                  <td className="py-2.5 pr-3">{nameOf(row.device_id)}</td>
                  <td className="py-2.5 pr-3">
                    <SuccessBadge success={row.success} />
                  </td>
                  <td className="py-2.5 pr-3 text-muted">{row.policy_applied.join(', ')}</td>
                  <td className="py-2.5 text-muted">{row.message ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

function SuccessBadge({ success }: { success: boolean }) {
  const style = success
    ? 'pill-positive'
    : 'pill-negative'
  return (
    <span className={`pill ${style}`}>
      {success ? 'success' : 'failed'}
    </span>
  )
}
