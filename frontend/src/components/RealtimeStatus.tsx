import { useSyncExternalStore } from 'react'
import { getRealtimeStatus, subscribeStatus, type ConnectionStatus } from '../services/realtime'

const STYLES: Record<ConnectionStatus, { dot: string; label: string }> = {
  connected: { dot: 'bg-positive', label: 'Live' },
  connecting: { dot: 'bg-pill-warning-ink', label: 'Connecting…' },
  down: { dot: 'bg-negative', label: 'Live down' },
}

/** Phase 12: Zustand des Dashboard-WebSockets (connected / connecting / down). */
export function RealtimeStatus() {
  const status = useSyncExternalStore(subscribeStatus, getRealtimeStatus)
  const { dot, label } = STYLES[status]

  return (
    <div
      id="realtime-badge"
      title="Dashboard WebSocket /api/ws"
      className="flex items-center gap-2 text-sm text-muted"
    >
      <span className={`inline-block h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </div>
  )
}
