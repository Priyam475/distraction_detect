import { useEffect, useRef } from "react";
import { playAlertBurst, startAlertSiren, stopAlertSiren } from "../utils/alertSound";

/** Repeating alarm while alert is active; optional WebSocket on overlay-only routes. */
export function useAlertSiren(alertActive: boolean, wsOnly = false) {
  const wasActive = useRef(false);

  useEffect(() => {
    if (wsOnly) return;
    if (alertActive && !wasActive.current) startAlertSiren();
    if (!alertActive && wasActive.current) stopAlertSiren();
    wasActive.current = alertActive;
    return () => stopAlertSiren();
  }, [alertActive, wsOnly]);

  useEffect(() => {
    if (!wsOnly) return;
    const WS_URL = "ws://127.0.0.1:8765/ws";
    let ws: WebSocket | null = null;
    let active = false;

    const onState = (alert: boolean) => {
      if (alert && !active) startAlertSiren();
      if (!alert && active) stopAlertSiren();
      active = alert;
    };

    const connect = () => {
      ws = new WebSocket(WS_URL);
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data) as { type: string; data: { alert_active?: boolean } };
        if (msg.type === "state" && msg.data) onState(!!msg.data.alert_active);
      };
      ws.onclose = () => setTimeout(connect, 1500);
    };
    connect();

    return () => {
      ws?.close();
      stopAlertSiren();
    };
  }, [wsOnly]);

  return { playOnce: playAlertBurst };
}