import { AlertBanner } from "./components/AlertBanner";
import { CameraMirror } from "./components/CameraMirror";
import { FocusChart } from "./components/FocusChart";
import { OverlayView } from "./components/OverlayView";
import { StatusCard } from "./components/StatusCard";
import { useFocus } from "./context/FocusContext";

export default function App() {
  const { connected, state, history, runtimeMode } = useFocus();

  return (
    <div className="app">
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
          Background distraction guard · 20s grace after phone pickup
        </p>
      </header>

      <AlertBanner state={state} />

      <main className="grid">
        <StatusCard state={state} connected={connected} runtimeMode={runtimeMode} />
        <CameraMirror />
        <FocusChart history={history} />
        <section className="info-card">
          <h3>How it works</h3>
          <ul>
            <li>
              <strong>Phone / hands near face</strong> — countdown starts; alert
              only after grace period if you stay distracted.
            </li>
            <li>
              <strong>Gaze away</strong> — sustained look off-screen triggers
              alert.
            </li>
            <li>
              <strong>Eyes closed</strong> — drowsiness detection via eye aspect
              ratio.
            </li>
          </ul>
          <p className="run-hint">
            {runtimeMode === "browser"
              ? "Detection runs in your browser — allow camera access when prompted. Deployed builds use browser mode (Vercel-ready)."
              : "Run Electron for the quarter-screen floating mirror and FOCUS overlay on top of all apps, plus repeating alert beeps until you refocus."}
          </p>
        </section>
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