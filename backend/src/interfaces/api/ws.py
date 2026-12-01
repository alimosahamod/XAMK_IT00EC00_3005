from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from application.realtime.connection_manager import manager

# Phase 12: Dashboard-WebSocket. Nur Browser - kein Geraetekanal (ESP32 nutzt HTTP/MQTT).
# Der Endpoint empfaengt nichts Fachliches; er haelt die Verbindung nur offen.
# Was gesendet wird, entscheidet der DashboardSubscriber am EventBus.
router = APIRouter()


@router.websocket("/api/ws")
async def dashboard_ws(websocket: WebSocket) -> None:
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()  # Client-Nachrichten werden ignoriert
    except WebSocketDisconnect:
        manager.disconnect(websocket)
