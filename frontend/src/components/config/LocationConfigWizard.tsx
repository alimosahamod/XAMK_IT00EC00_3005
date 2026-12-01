import { useState } from 'react'
import {
  createLocationConfig,
  type LocationConfigDto,
  type ZoneRequest,
} from '../../services/api'

// Der Zustand im Formular ist bewusst String-basiert: ein leeres Zahlenfeld
// waere sonst NaN. Die Umwandlung passiert erst beim Absenden.
interface ZoneForm {
  name: string
  low: string
  high: string
  schedule: string
}

const emptyZone = (): ZoneForm => ({ name: '', low: '0.2', high: '0.45', schedule: '' })

/**
 * Schritt-fuer-Schritt-Formular fuer eine Standort-Konfiguration.
 *
 * Das UI sammelt nur die Eingaben und zeigt offensichtliche Fehler sofort an.
 * Die verbindlichen Regeln liegen im Builder im Backend: das Formular
 * wiederholt sie zur Bequemlichkeit, ersetzt sie aber nicht.
 */
export function LocationConfigWizard() {
  const [locationName, setLocationName] = useState('')
  const [zones, setZones] = useState<ZoneForm[]>([emptyZone()])
  const [fieldErrors, setFieldErrors] = useState<string[]>([])
  const [apiError, setApiError] = useState<string | null>(null)
  const [saved, setSaved] = useState<LocationConfigDto | null>(null)
  const [saving, setSaving] = useState(false)

  function updateZone(index: number, patch: Partial<ZoneForm>) {
    setZones((current) =>
      current.map((zone, i) => (i === index ? { ...zone, ...patch } : zone)),
    )
  }

  function addZone() {
    setZones((current) => [...current, emptyZone()])
  }

  function removeZone(index: number) {
    setZones((current) => current.filter((_, i) => i !== index))
  }

  // Nur die Fehler, die der Nutzer direkt sieht. Alles Weitere meldet das Backend.
  function validate(): string[] {
    const messages: string[] = []
    if (!locationName.trim()) messages.push('Location name is required.')
    if (zones.length === 0) messages.push('At least one zone is required.')

    zones.forEach((zone, index) => {
      const label = zone.name.trim() || `Zone ${index + 1}`
      const low = Number(zone.low)
      const high = Number(zone.high)
      if (!zone.name.trim()) messages.push(`${label}: name is required.`)
      if (Number.isNaN(low) || Number.isNaN(high)) {
        messages.push(`${label}: thresholds must be numbers.`)
        return
      }
      if (low < 0 || low > 1 || high < 0 || high > 1) {
        messages.push(`${label}: thresholds must be between 0 and 1.`)
      }
      if (low >= high) {
        messages.push(`${label}: low must be lower than high.`)
      }
      if (zone.schedule.trim() && !parseSchedule(zone.schedule)) {
        messages.push(`${label}: schedule must be valid JSON.`)
      }
    })

    return messages
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setApiError(null)

    const messages = validate()
    setFieldErrors(messages)
    if (messages.length > 0) return

    const payload = {
      location_name: locationName.trim(),
      zones: zones.map<ZoneRequest>((zone) => ({
        name: zone.name.trim(),
        moisture_threshold_low: Number(zone.low),
        moisture_threshold_high: Number(zone.high),
        schedule: parseSchedule(zone.schedule) ?? {},
      })),
    }

    setSaving(true)
    try {
      setSaved(await createLocationConfig(payload))
    } catch (error) {
      // Die Meldung stammt aus dem Builder und wird unveraendert gezeigt.
      setApiError(error instanceof Error ? error.message : 'Could not save config.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section
      id="configuration"
      className="panel"
    >
      <div className="panel-head">
        <h2 className="panel-title">Configuration</h2>
        <span className="panel-tag">Phase 4 · Builder</span>
      </div>
      <p className="panel-note">A location with one or more zones and their moisture band, validated as a whole before it is stored.</p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="label">Location name</span>
          <input
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            placeholder="Lab Site A"
            className="input"
          />
        </label>

        <div className="flex flex-col gap-3">
          {zones.map((zone, index) => (
            <div key={index} className="rounded-md bg-raised/60 p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium">Zone {index + 1}</span>
                {zones.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeZone(index)}
                    className="text-sm text-muted hover:text-negative"
                  >
                    Remove
                  </button>
                )}
              </div>

              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field
                  label="Zone name"
                  value={zone.name}
                  placeholder="Bench 1"
                  onChange={(value) => updateZone(index, { name: value })}
                />
                <Field
                  label="Schedule (JSON, optional)"
                  value={zone.schedule}
                  placeholder='{"watering": "08:00"}'
                  onChange={(value) => updateZone(index, { schedule: value })}
                />
                <Field
                  label="Moisture low (0–1)"
                  value={zone.low}
                  type="number"
                  onChange={(value) => updateZone(index, { low: value })}
                />
                <Field
                  label="Moisture high (0–1)"
                  value={zone.high}
                  type="number"
                  onChange={(value) => updateZone(index, { high: value })}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addZone}
            className="btn btn-ghost"
          >
            Add zone
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-secondary"
          >
            {saving ? 'Saving…' : 'Save configuration'}
          </button>
        </div>
      </form>

      {fieldErrors.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 rounded-md border border-[#fde68a] bg-pill-warning-bg px-6 py-2 text-sm text-pill-warning-ink">
          {fieldErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      {apiError && (
        <p className="error-box">
          {apiError}
        </p>
      )}

      {saved && <SavedConfig config={saved} />}
    </section>
  )
}

function SavedConfig({ config }: { config: LocationConfigDto }) {
  return (
    <div className="mt-4 rounded-md bg-raised/60 p-3">
      <p className="font-medium">Saved “{config.location.name}”</p>
      <p className="mt-1 text-sm text-muted">
        location id <span className="select-all font-mono text-ink">{config.location.id}</span>
      </p>
      <ul className="mt-2 divide-y divide-rule">
        {config.zones.map((zone) => (
          <li key={zone.id} className="flex items-center justify-between gap-3 py-2">
            <span className="font-medium">{zone.name}</span>
            <span className="num text-muted">
              {zone.moisture_threshold_low} – {zone.moisture_threshold_high} vwc
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface FieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
}

function Field({ label, value, onChange, placeholder, type = 'text' }: FieldProps) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm text-muted">{label}</span>
      <input
        type={type}
        step={type === 'number' ? '0.01' : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="input"
      />
    </label>
  )
}

// Leeres Feld bedeutet "kein Zeitplan"; ungueltiges JSON gibt null zurueck,
// damit die Pruefung oben eine Meldung zeigen kann.
function parseSchedule(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}
