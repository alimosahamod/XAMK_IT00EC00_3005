import asyncio
import logging

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Haelt alle offenen Dashboard-WebSockets und schickt JSON an alle (Phase 12).

    Nur fuer Browser auf `WS /api/ws` - kein Geraetekanal. Er kennt keine
    Fachlogik: er bekommt fertige `{type, payload}`-Nachrichten.
    """

    def __init__(self) -> None:
        self._clients: set[WebSocket] = set()
        self._loop: asyncio.AbstractEventLoop | None = None

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()  # Kursmodus: keine Auth, alle werden angenommen
        self._loop = asyncio.get_running_loop()
        self._clients.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._clients.discard(websocket)

    async def broadcast(self, message: dict) -> None:
        for websocket in list(self._clients):
            try:
                await websocket.send_json(message)
            except Exception:  # noqa: BLE001 - jede kaputte Verbindung einfach entfernen
                # Verbindung ist weg: still entfernen, die anderen bekommen die Nachricht.
                self.disconnect(websocket)

    def publish(self, message: dict) -> None:
        """Synchroner Einstieg fuer EventBus-Handler.

        Die Bus-Handler laufen synchron (oft im Threadpool von FastAPI). Deshalb
        wird `broadcast` nur auf dem Event-Loop eingeplant, nicht abgewartet.
        """
        if not self._clients or self._loop is None:
            return
        asyncio.run_coroutine_threadsafe(self.broadcast(message), self._loop)


# Eine Instanz pro Prozess: der WS-Endpoint meldet Clients an, der Subscriber sendet.
manager = ConnectionManager()
