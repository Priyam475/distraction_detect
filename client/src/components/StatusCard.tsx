import type { DetectionState } from "../types";
import { focusSettings } from "../config/focusSettings";

const kindLabels: Record<string, string> = {
  none: "Focused",
  phone_grace: "Grace period",
  phone: "Phone distraction",
  sleeping: "Drowsy",
  gaze_away: "Gaze away",
  no_face: "No face",
  reading: "Reading",
  study: "Studying",
};

const kindClass: Record<string, string> = {
  none: "status-ok",
  phone_grace: "status-warn",
  phone: "status-alert",
  sleeping: "status-alert",
  gaze_away: "status-alert",
  no_face: "status-muted",
  reading: "status-ok",
  study: "status-ok",
};

interface Props {
  state: DetectionState;
  connected: boolean;
  runtimeMode?: string;
  compact?: boolean;
}

export function StatusCard({ state, connected, runtimeMode, compact }: Props) {
  const cls = kindClass[state.kind] ?? "status-muted";
  const tracking = state.phone_tracking && !state.alert_active;
  const timerTotal = focusSettings.phone_distraction_sec;
  const timerPct =
    state.grace_remaining_sec != null
      ? Math.min(
          100,
          Math.max(
            0,
            ((timerTotal - state.grace_remaining_sec) / timerTotal) * 100
          )
        )
      : 0;

  return (
    <div
      className={`status-card ${cls} ${compact ? "status-compact" : ""} ${
        state.alert_active ? "alert-pulse" : ""
      } ${tracking ? "status-card--phone-track" : ""}`}
    >
      <div className="status-header">
        <span className={`live-dot ${connected ? "on" : ""}`} />
        <span className="status-label">
          {connected
            ? runtimeMode === "browser"
              ? "Live (browser)"
              : "Live"
            : "Reconnecting…"}
        </span>
      </div>
      <h2 className="status-kind">{kindLabels[state.kind] ?? state.kind}</h2>
      <p className="status-message">{state.message}</p>
      {tracking && (
        <p className="status-phone-track" aria-live="polite">
          <span className="phone-track-dot" /> Phone in view — counting down
        </p>
      )}
      {state.grace_remaining_sec != null && !state.alert_active && (
        <div className="phone-timer-block">
          <div className="phone-timer-row">
            <span>FOCUS in</span>
            <strong className="phone-timer-digits">
              {Math.ceil(state.grace_remaining_sec)}s
            </strong>
          </div>
          <div
            className="phone-timer-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={timerTotal}
            aria-valuenow={Math.ceil(state.grace_remaining_sec)}
          >
            <div
              className="phone-timer-fill"
              style={{ width: `${timerPct}%` }}
            />
          </div>
        </div>
      )}
      <StatusMetrics state={state} />
    </div>
  );
}

function StatusMetrics({ state }: { state: DetectionState }) {
  const metrics = [
    state.ear != null ? `EAR ${state.ear.toFixed(3)}` : null,
    state.yaw != null ? `Yaw ${state.yaw.toFixed(1)}°` : null,
    state.pitch != null ? `Pitch ${state.pitch.toFixed(1)}°` : null,
  ].filter(Boolean);
  if (!metrics.length) return null;
  return (
    <div className="status-metrics">
      {metrics.map((m) => (
        <span key={m!} className="metric-chip">
          {m}
        </span>
      ))}
    </div>
  );
}