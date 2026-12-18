import { useEffect, useState } from "react";
import type { DetectionState, HistoryPoint } from "../types";

const CHANNEL = "focus-guard-state";

export function isAuxFocusWindow(): boolean {
  const hash = window.location.hash.replace(/^#/, "");
  return hash === "/overlay" || hash === "/mirror";
}

export function publishFocusState(state: DetectionState, history: HistoryPoint[]) {
  try {
    const bc = new BroadcastChannel(CHANNEL);
    bc.postMessage({ state, history });
    bc.close();
  } catch {
    /* BroadcastChannel unavailable */
  }
}

export function useFocusBroadcast(fallback: DetectionState) {
  const [state, setState] = useState<DetectionState>(fallback);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CHANNEL);
    } catch {
      return;
    }

    bc.onmessage = (ev: MessageEvent<{ state: DetectionState; history: HistoryPoint[] }>) => {
      if (ev.data?.state) {
        setState(ev.data.state);
        setConnected(true);
      }
      if (ev.data?.history) setHistory(ev.data.history);
    };

    return () => bc?.close();
  }, []);

  return { connected, state, history };
}