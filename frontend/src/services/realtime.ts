import { API_BASE_URL } from './api'

// Phase 12: Dashboard-WebSocket (WS /api/ws). Der Server ist ein Subscriber am
// EventBus; er schickt { type, payload } fuer reading.created, alert.created und
// actuator.state_changed. Eine Verbindung fuer die ganze App, mit Reconnect.
// Kein Geraetekanal: ESP32 & Co. nutzen HTTP oder MQTT.

// Eine Nachricht vom Server, z.B. { type: 'alert.created', payload: {...} }.
export interface RealtimeEvent {
  type: string
  payload: unknown
}

export type ConnectionStatus = 'connected' | 'connecting' | 'down'

// http://host -> ws://host, https://host -> wss://host
const WS_URL = `${API_BASE_URL.replace(/^http/, 'ws')}/api/ws`
const RETRY_MS = 3000

const eventListeners = new Set<(event: RealtimeEvent) => void>()
const statusListeners = new Set<() => void>()
let status: ConnectionStatus = 'connecting'
let started = false

function setStatus(next: ConnectionStatus) {
  status = next
  statusListeners.forEach((listener) => listener())
}

function connect() {
  const socket = new WebSocket(WS_URL)
  socket.onopen = () => setStatus('connected')
  socket.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data) as RealtimeEvent
      eventListeners.forEach((listener) => listener(event))
    } catch {
      // Kein gueltiges JSON: ignorieren.
    }
  }
  // Nach einem Fehler kommt immer auch close. Dann "down" und spaeter neu versuchen.
  socket.onclose = () => {
    setStatus('down')
    setTimeout(connect, RETRY_MS)
  }
}

// Die Verbindung startet mit dem ersten Listener und bleibt danach offen.
function start() {
  if (started) return
  started = true
  connect()
}

// Meldet einen Listener an und gibt eine Funktion zum Abmelden zurueck.
export function subscribeRealtime(onEvent: (event: RealtimeEvent) => void): () => void {
  eventListeners.add(onEvent)
  start()
  return () => {
    eventListeners.delete(onEvent)
  }
}

// Passend fuer React: useSyncExternalStore(subscribeStatus, getRealtimeStatus).
export function subscribeStatus(onChange: () => void): () => void {
  statusListeners.add(onChange)
  start()
  return () => {
    statusListeners.delete(onChange)
  }
}

export function getRealtimeStatus(): ConnectionStatus {
  return status
}
