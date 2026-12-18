import { useEffect, useRef, useState } from "react";
import { startAlertSiren, stopAlertSiren } from "../utils/alertSound";
import type { DetectionState, HistoryPoint } from "../types";

import { apiUrl, wsUrl } from "../config/env";

const defaultState: DetectionState = {
  kind: "none",
  alert_active: false,
  grace_remaining_sec: null,
  ear: null,
  yaw: null,
  pitch: null,
  message: "Connecting…",
  timestamp: Date.now() / 1000,
};

export function useFocusSocket() {
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<DetectionState>(defaultState);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const alertWasActive = useRef(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    const connect = () => {
      ws = new WebSocket(wsUrl("/ws"));
      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        reconnectTimer = setTimeout(connect, 2000);
      };
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data) as {
          type: string;
          data: unknown;
        };
        if (msg.type === "state") {
          setState(msg.data as DetectionState);
        } else if (msg.type === "history") {
          setHistory(msg.data as HistoryPoint[]);
        }
      };
    };

    connect();

    fetch(apiUrl("/api/history"))
      .then((r) => r.json())
      .then(setHistory)
      .catch(() => {});

    return () => {
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  useEffect(() => {
    if (state.alert_active && !alertWasActive.current) {
      startAlertSiren();
      window.focusGuard?.showAlertOverlay();
    }
    if (!state.alert_active && alertWasActive.current) {
      stopAlertSiren();
      window.focusGuard?.hideAlertOverlay();
    }
    alertWasActive.current = state.alert_active;
  }, [state.alert_active]);

  return { connected, state, history };
}