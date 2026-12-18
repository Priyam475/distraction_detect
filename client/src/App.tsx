import { AlertBanner } from "./components/AlertBanner";
import { CameraMirror } from "./components/CameraMirror";
import { FocusChart } from "./components/FocusChart";
import { FocusDashboard } from "./components/FocusDashboard";
import { OverlayView } from "./components/OverlayView";
import { StatusCard } from "./components/StatusCard";
import { useFocus } from "./context/FocusContext";
import { useFocusStats } from "./hooks/useFocusStats";

export default function App() {
  const { connected, state, history, runtimeMode } = useFocus();
  const { stats, timelineAlerts } = useFocusStats(state, history);

  return (
    <div className="app app-wide">
      {!window.focusGuard && state.alert_active && (
        <div className="inpage-overlay-wrap">
          <OverlayView />
        </div>
      )}

      <header className="app-header">
        <div className="brand">
          <BrandMark />
        </div>
        <p className="tagline">
          Smart phone vs reading detection · FOCUS ~6s on device · no false beeps
          after set-down
        </p>
      </header>

      <AlertBanner state={state} />

      <FocusDashboard
        stats={stats}
        state={state}
        timelineAlerts={timelineAlerts}
        connected={connected}
        runtimeMode={runtimeMode}
      />

      <main className="grid grid-home">
        <StatusCard state={state} connected={connected} runtimeMode={runtimeMode} />
        <CameraMirror />
        <FocusChart history={history} />
      </main>
    </div>
  );
}

function BrandMark() {
  return (
    <>
      <div className="brand-mark" aria-hidden>
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
          <circle cx="14" cy="14" r="12" stroke="url(#g)" strokeWidth="2" />
          <circle cx="14" cy="14" r="4" fill="#5eead4" />
          <defs>
            <linearGradient id="g" x1="0" y1="0" x2="28" y2="28">
              <stop stopColor="#5eead4" />
              <stop offset="1" stopColor="#6366f1" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      <h1>Focus Guard</h1>
    </>
  );
}