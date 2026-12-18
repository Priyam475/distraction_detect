import type { DetectionState } from "../types";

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
  return (
    <div
      className={`status-card ${cls} ${compact ? "status-compact" : ""} ${
        state.alert_active ? "alert-pulse" : ""
      }`}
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
      {state.grace_remaining_sec != null && (
        <p className="status-grace">
          Grace: <strong>{state.grace_remaining_sec.toFixed(0)}s</strong> until
          alert
        </p>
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