import { useEffect, useState } from 'react'
import { createSensor, fetchSensors, type SensorDto } from '../../services/api'
import { SensorReadingPanel } from './SensorReadingPanel'

export function SensorList() {
  const [sensors, setSensors] = useState<SensorDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Sensoren beim Mount laden.
  async function load() {
    setLoading(true)
    setError(null)
    try {
      setSensors(await fetchSensors())
    } catch {
      setError('Could not load sensors.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function handleAdd(type: string) {
    setError(null)
    try {
      await createSensor(type)
      await load()
    } catch {
      setError('Could not add sensor.')
    }
  }

  return (
    <section id="sensors" className="panel">
      <div className="panel-head">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="panel-title">Sensors</h2>
          <span className="panel-tag">Phase 2 · Phase 5 · live in Phase 12</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => handleAdd('moisture')} className="btn btn-secondary btn-sm">
            Add moisture
          </button>
          <button onClick={() => handleAdd('light')} className="btn btn-secondary btn-sm">
            Add light
          </button>
        </div>
      </div>
      <p className="panel-note">
        {loading ? 'Loading sensors…' : `${sensors.length} sensors · newest reading per sensor`}
      </p>

      {error && <p className="error-box">{error}</p>}

      {!loading && sensors.length === 0 ? (
        <p className="empty-box mt-4">No sensors yet. Add a moisture or light sensor.</p>
      ) : (
        <ul className="mt-3 divide-y divide-rule">
          {sensors.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:flex-nowrap">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{s.display_name ?? s.device_type}</div>
                <div className="truncate text-xs text-muted" title={JSON.stringify(s.default_config)}>
                  {s.device_type} · {JSON.stringify(s.default_config)}
                </div>
              </div>
              <SensorReadingPanel sensorId={s.id} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
