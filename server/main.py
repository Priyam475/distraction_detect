"""FastAPI + WebSocket server for distraction detection."""

from __future__ import annotations

import asyncio
import json
import threading
import time
from collections import deque
from typing import Any, Deque, Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from detector import CameraStream, DetectionSnapshot, DistractionDetector

app = FastAPI(title="Focus Guard API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_clients: Set[WebSocket] = set()
_history: Deque[dict[str, Any]] = deque(maxlen=500)
_lock = threading.Lock()
_detector = DistractionDetector()
_camera: CameraStream | None = None
_running = False
_latest: dict[str, Any] = {
    "kind": "none",
    "alert_active": False,
    "message": "Idle",
    "timestamp": time.time(),
}


def _snapshot_to_dict(s: DetectionSnapshot) -> dict[str, Any]:
    return {
        "kind": s.kind.value,
        "alert_active": s.alert_active,
        "grace_remaining_sec": s.grace_remaining_sec,
        "ear": s.ear,
        "yaw": s.yaw,
        "pitch": s.pitch,
        "message": s.message,
        "timestamp": s.timestamp,
    }


def _detection_loop() -> None:
    global _camera, _running, _latest
    _camera = CameraStream(settings.camera_index)
    if not _camera.opened:
        _latest = {
            "kind": "no_face",
            "alert_active": False,
            "message": "Camera unavailable",
            "timestamp": time.time(),
        }
        return

    while _running:
        frame = _camera.read()
        if frame is None:
            time.sleep(0.05)
            continue
        snap = _detector.process_frame(frame)
        payload = _snapshot_to_dict(snap)
        with _lock:
            _latest = payload
            _history.append(
                {
                    "t": payload["timestamp"],
                    "alert": 1 if payload["alert_active"] else 0,
                    "kind": payload["kind"],
                }
            )
        time.sleep(0.03)

    if _camera:
        _camera.release()
    _detector.close()


@app.on_event("startup")
async def startup() -> None:
    global _running
    _running = True
    thread = threading.Thread(target=_detection_loop, daemon=True)
    thread.start()


@app.on_event("shutdown")
async def shutdown() -> None:
    global _running
    _running = False


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/settings")
def get_settings() -> dict[str, Any]:
    return {
        "grace_period_sec": settings.grace_period_sec,
        "gaze_away_sec": settings.gaze_away_sec,
        "eyes_closed_sec": settings.eyes_closed_sec,
        "ear_threshold": settings.ear_threshold,
    }


@app.get("/api/history")
def get_history() -> list[dict[str, Any]]:
    with _lock:
        return list(_history)


@app.get("/api/latest")
def get_latest() -> dict[str, Any]:
    with _lock:
        return dict(_latest)


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    _clients.add(ws)
    try:
        with _lock:
            await ws.send_text(json.dumps({"type": "state", "data": _latest}))
            await ws.send_text(
                json.dumps({"type": "history", "data": list(_history)})
            )
        while True:
            with _lock:
                payload = {
                    "type": "state",
                    "data": dict(_latest),
                }
            await ws.send_text(json.dumps(payload))
            await asyncio.sleep(0.1)
    except WebSocketDisconnect:
        pass
    finally:
        _clients.discard(ws)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host=settings.host, port=settings.port, reload=False)