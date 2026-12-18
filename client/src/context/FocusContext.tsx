import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FOCUS_MODE, apiUrl } from "../config/env";
import { useBrowserFocus } from "../hooks/useBrowserFocus";
import {
  isAuxFocusWindow,
  useFocusBroadcast,
} from "../hooks/useFocusBroadcast";
import { useFocusSocket } from "../hooks/useFocusSocket";
import type { DetectionState, HistoryPoint } from "../types";

type FocusRuntimeMode = "browser" | "server" | "resolving";

type FocusContextValue = {
  connected: boolean;
  state: DetectionState;
  history: HistoryPoint[];
  runtimeMode: FocusRuntimeMode;
  videoRef: React.RefObject<HTMLVideoElement | null>;
};

const FocusContext = createContext<FocusContextValue | null>(null);

const resolvingState: DetectionState = {
  kind: "none",
  alert_active: false,
  grace_remaining_sec: null,
  ear: null,
  yaw: null,
  pitch: null,
  message: "Connecting…",
  timestamp: Date.now() / 1000,
};

async function serverReachable(): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(apiUrl("/api/health"), { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

function BrowserFocusAuxProvider({ children }: { children: ReactNode }) {
  const broadcast = useFocusBroadcast(resolvingState);
  return (
    <FocusContext.Provider
      value={{
        connected: broadcast.connected,
        state: broadcast.state,
        history: broadcast.history,
        runtimeMode: "browser",
        videoRef: { current: null },
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

function BrowserFocusProvider({ children }: { children: ReactNode }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const browser = useBrowserFocus(videoRef);

  return (
    <FocusContext.Provider
      value={{
        connected: browser.connected,
        state: browser.state,
        history: browser.history,
        runtimeMode: "browser",
        videoRef,
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="detection-pipeline-video"
        aria-hidden
      />
      {children}
    </FocusContext.Provider>
  );
}

function ServerFocusProvider({ children }: { children: ReactNode }) {
  const server = useFocusSocket();
  return (
    <FocusContext.Provider
      value={{
        connected: server.connected,
        state: server.state,
        history: server.history,
        runtimeMode: "server",
        videoRef: { current: null },
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const [resolved, setResolved] = useState<"browser" | "server" | null>(
    FOCUS_MODE === "browser" || FOCUS_MODE === "server" ? FOCUS_MODE : null
  );

  useEffect(() => {
    if (FOCUS_MODE !== "auto") return;
    let cancelled = false;
    void serverReachable().then((ok) => {
      if (!cancelled) setResolved(ok ? "server" : "browser");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!resolved) {
    return (
      <FocusContext.Provider
        value={{
          connected: false,
          state: resolvingState,
          history: [],
          runtimeMode: "resolving",
          videoRef: { current: null },
        }}
      >
        {children}
      </FocusContext.Provider>
    );
  }

  if (resolved === "browser" && isAuxFocusWindow()) {
    return <BrowserFocusAuxProvider>{children}</BrowserFocusAuxProvider>;
  }
  if (resolved === "browser") {
    return <BrowserFocusProvider>{children}</BrowserFocusProvider>;
  }
  return <ServerFocusProvider>{children}</ServerFocusProvider>;
}

export function useFocus(): FocusContextValue {
  const ctx = useContext(FocusContext);
  if (!ctx) throw new Error("useFocus must be used within FocusProvider");
  return ctx;
}

export function useFocusSafe(): FocusContextValue | null {
  return useContext(FocusContext);
}