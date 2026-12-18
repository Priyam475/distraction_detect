import { useEffect, useRef } from "react";
import { wsUrl } from "../config/env";
import { useFocusSafe } from "../context/FocusContext";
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

  const focus = useFocusSafe();

  useEffect(() => {
    if (!wsOnly) return;
    if (focus?.runtimeMode === "resolving") return;

    if (focus?.runtimeMode === "browser") {
      const onState = (alert: boolean) => {
        if (alert && !wasActive.current) startAlertSiren();
        if (!alert && wasActive.current) stopAlertSiren();
        wasActive.current = alert;
      };
      onState(focus.state.alert_active);
      return () => stopAlertSiren();
    }

    let ws: WebSocket | null = null;

    const connect = () => {
      ws = new WebSocket(wsUrl("/ws"));
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data) as { type: string; data: { alert_active?: boolean } };
        if (msg.type === "state" && msg.data) {
          const alert = !!msg.data.alert_active;
          if (alert && !wasActive.current) startAlertSiren();
          if (!alert && wasActive.current) stopAlertSiren();
          wasActive.current = alert;
        }
      };
      ws.onclose = () => setTimeout(connect, 1500);
    };
    connect();

    return () => {
      ws?.close();
      stopAlertSiren();
    };
  }, [wsOnly, focus?.runtimeMode, focus?.state.alert_active]);

  return { playOnce: playAlertBurst };
}