import { useEffect, useState } from 'react'
import { ExecutionLog } from '../components/actuators/ExecutionLog'
import { EventFeed } from '../components/alerts/EventFeed'
import { StrategyPanel } from '../components/automation/StrategyPanel'
import { ActuatorControls } from '../components/commands/ActuatorControls'
import { CommandHistory } from '../components/commands/CommandHistory'
import { LocationConfigWizard } from '../components/config/LocationConfigWizard'
import { DeviceList } from '../components/devices/DeviceList'
import { OverviewPanel } from '../components/overview/OverviewPanel'
import { SensorList } from '../features/sensors/SensorList'
import { subscribeRealtime } from '../services/realtime'

// Jede Sektion behaelt ihre feste id (#sensors, #events, ...).
export function DashboardPage() {
  // Steigt nach jedem Command, damit Devices, Historie und Execution-Log neu laden.
  const [commandsSent, setCommandsSent] = useState(0)
  const onCommandDone = () => setCommandsSent((n) => n + 1)

  // Phase 12: ein Zustandswechsel per WebSocket laedt Devices, Historie und Log ebenfalls neu.
  useEffect(
    () =>
      subscribeRealtime((event) => {
        if (event.type === 'actuator.state_changed') setCommandsSent((n) => n + 1)
      }),
    [],
  )

  // Raster bei 1440px: 1440 - 2 x 32 Rand = 1376 = 980 (Hauptspalte) + 12 (Abstand) + 384 (Rail).
  // Hauptspalte: die Live-Werte zuerst (die Frage des Screens), dann Steuern und Protokolle.
  // Rail: zeitkritische Alarme zuerst, dann Geraete, Automatik und Standort-Uebersicht.
  return (
    <div>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-base text-muted">
          Live soil moisture and light, actuator commands, automation and alerts of the greenhouse.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_384px]">
        {/* Unter lg loesen sich die Spalten auf (contents); order sortiert dann nach Dringlichkeit:
            Live-Werte, Alarme, Steuern, Geraete, Protokolle, Einrichtung. */}
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
          <div className="order-1 min-w-0"><SensorList /></div>
          <div className="order-3 min-w-0"><ActuatorControls onCommandDone={onCommandDone} /></div>
          <div className="order-5 min-w-0"><CommandHistory reloadKey={commandsSent} /></div>
          <div className="order-6 min-w-0"><ExecutionLog reloadKey={commandsSent} /></div>
          <div className="order-9 min-w-0"><LocationConfigWizard /></div>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
          {/* Phase 12: live per WebSocket; pollt GET /api/alerts nur, wenn der Socket down ist. */}
          <div className="order-2 min-w-0"><EventFeed /></div>
          <div className="order-4 min-w-0"><DeviceList reloadKey={commandsSent} /></div>
          <div className="order-7 min-w-0"><StrategyPanel /></div>
          <div className="order-8 min-w-0"><OverviewPanel /></div>
        </div>
      </div>
    </div>
  )
}
