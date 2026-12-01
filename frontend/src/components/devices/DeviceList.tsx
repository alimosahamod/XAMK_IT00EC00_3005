import { useEffect, useState } from 'react'
import {
  fetchDevices,
  provisionDeviceFamily,
  type DeviceDto,
  type DeviceFamily,
} from '../../services/api'
import { ActuatorStateControl, StateBadge } from './ActuatorStateControl'
import { DeviceFamilySwitcher } from './DeviceFamilySwitcher'

// reloadKey: das Dashboard erhoeht ihn nach jedem Command, damit Zustaende aktuell bleiben.
export function DeviceList({ reloadKey = 0 }: { reloadKey?: number }) {
  const [family, setFamily] = useState<DeviceFamily>('simulation')
  const [devices, setDevices] = useState<DeviceDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Die Familie wird bei jedem Laden mitgeschickt, sonst mischt die Liste Familien.
  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    fetchDevices({ family })
      .then((result) => {
        if (active) setDevices(result)
      })
      .catch(() => {
        if (active) setError('Could not load devices.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [family, reloadKey])

  // Nach einem erfolgreichen Wechsel nur dieses eine Geraet in der Liste ersetzen.
  function replaceDevice(updated: DeviceDto) {
    setDevices((current) => current.map((d) => (d.id === updated.id ? updated : d)))
  }

  async function handleProvision() {
    setError(null)
    try {
      await provisionDeviceFamily(family)
      // Nach dem Anlegen die gefilterte Liste neu laden.
      setDevices(await fetchDevices({ family }))
    } catch {
      setError('Could not provision this family.')
    }
  }

  return (
    <section id="devices" className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Devices</h2>
        <span className="panel-tag">Phase 3 · Abstract Factory · Phase 8 · State</span>
      </div>
      <p className="panel-note">{loading ? 'Loading devices…' : `${devices.length} devices in the ${family} family`}</p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <DeviceFamilySwitcher value={family} onChange={setFamily} />
        <button onClick={handleProvision} className="btn btn-secondary btn-sm">
          Provision {family} kit
        </button>
      </div>

      {error && <p className="error-box">{error}</p>}

      {!loading && devices.length === 0 ? (
        <p className="empty-box mt-3">No devices in this family yet. Provision a kit.</p>
      ) : (
        <ul className="mt-2 divide-y divide-rule">
          {devices.map((device) => (
            <li key={device.id} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{device.display_name}</span>
                <StateBadge device={device} />
              </div>
              <div className="truncate text-xs text-muted" title={JSON.stringify(device.default_config)}>
                {device.role} · {device.device_type} · {JSON.stringify(device.default_config)}
              </div>
              {device.role === 'actuator' && <ActuatorStateControl device={device} onChange={replaceDevice} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
