import { useEffect, useState } from "react";
import { AlertBanner } from "./components/AlertBanner";
import { CameraMirror } from "./components/CameraMirror";
import { FloatingMiniBar } from "./components/FloatingMiniBar";
import { FocusChart } from "./components/FocusChart";
import { FocusRules } from "./components/FocusRules";
import { FocusStatStrip } from "./components/FocusDashboard";
import { OverlayView } from "./components/OverlayView";
import { StatusCard } from "./components/StatusCard";
import { useFocus } from "./context/FocusContext";
import { useBackgroundDetection } from "./hooks/useBackgroundDetection";
import { useFocusStats } from "./hooks/useFocusStats";
import { usePictureInPicture } from "./hooks/usePictureInPicture";

export default function App() {
  const { connected, state, history, runtimeMode, videoRef } = useFocus();
  const { stats, timelineAlerts } = useFocusStats(state, history);
  const [userFloat, setUserFloat] = useState(false);
  const [tabHidden, setTabHidden] = useState(
    () => document.visibilityState === "hidden"
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const floating = userFloat || tabHidden;

  useBackgroundDetection(connected);
  usePictureInPicture(videoRef, runtimeMode === "browser" && connected);

  return (
    <>
      {!window.focusGuard && state.alert_active && !floating && (
        <div className="inpage-overlay-wrap">
          <OverlayView />
        </div>
      )}

      <div className={`focus-shell ${floating ? "focus-shell--hidden" : ""}`}>
        <header className="focus-top">
          <div className="brand brand-row">
            <BrandMark />
            <p className="tagline-inline">
              Study-safe · device-aware · stable alerts
            </p>
          </div>
          <div className="focus-top-actions">
            <span className="top-pill">
              {connected ? "Guard active" : "Connecting…"}
            </span>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setUserFloat(true)}
            >
              Minimize
            </button>
          </div>
        </header>

        <FocusStatStrip stats={stats} state={state} timelineAlerts={timelineAlerts} />

        <div className="focus-alert-slot">
          {state.alert_active && <AlertBanner state={state} />}
        </div>

        <div className="panel-status">
          <StatusCard
            state={state}
            connected={connected}
            runtimeMode={runtimeMode}
            compact
          />
          <FocusRules />
        </div>

        <div className="panel-mirror">{!floating && <CameraMirror />}</div>

        <div className="panel-chart">
          <FocusChart history={history} fill />
        </div>
      </div>

      {floating && (
        <div className="detection-sink">
          <CameraMirror detectionOnly />
        </div>
      )}

      <FloatingMiniBar
        visible={floating}
        state={state}
        stats={stats}
        connected={connected}
        sourceVideoRef={videoRef}
        onExpand={() => setUserFloat(false)}
        tabInBackground={tabHidden}
      />
    </>
  );
}

function BrandMark() {
  return (
    <>
      <div className="brand-mark" aria-hidden>
        <svg width="24" height="24" viewBox="0 0 28 28" fill="none">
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