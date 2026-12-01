import type { DeviceFamily } from '../../services/api'

const FAMILIES: DeviceFamily[] = ['simulation', 'edge']

interface Props {
  value: DeviceFamily
  onChange: (family: DeviceFamily) => void
}

// Zwei Buttons, die die aktive Gerätefamilie im Elternzustand umschalten.
export function DeviceFamilySwitcher({ value, onChange }: Props) {
  return (
    <div className="inline-flex rounded-md bg-raised p-0.5" role="group" aria-label="Device family">
      {FAMILIES.map((family) => (
        <button
          key={family}
          onClick={() => onChange(family)}
          aria-pressed={family === value}
          className={
            family === value
              ? 'h-8 rounded px-3 text-sm font-medium text-ink bg-surface'
              : 'h-8 rounded px-3 text-sm text-muted hover:text-ink'
          }
        >
          {family}
        </button>
      ))}
    </div>
  )
}
