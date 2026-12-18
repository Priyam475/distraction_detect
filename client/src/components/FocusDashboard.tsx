import type { ReactNode } from "react";
import { formatDuration, type FocusStats } from "../hooks/useFocusStats";
import type { DetectionState } from "../types";

type Props = {
  stats: FocusStats;
  state: DetectionState;
  timelineAlerts: number;
  connected: boolean;
  runtimeMode: string;
};

export function FocusDashboard({
  stats,
  state,
  timelineAlerts,
  connected,
  runtimeMode,
}: Props) {
  const totalTracked =
    stats.focusedSec + stats.distractedSec + stats.readingSec;

  return (
    <section className="dashboard">
      <motionRow title="Session overview">
        <StatTile
          label="Focus score"
          value={`${stats.focusScore}%`}
          hint="Time focused vs distracted this session"
          accent
        />
        <StatTile
          label="Focused time"
          value={formatDuration(stats.focusedSec)}
          hint="Screen work without alerts"
        />
        <StatTile
          label="Session length"
          value={formatDuration(Math.max(0, state.timestamp - stats.sessionStartedAt))}
          hint={`~${stats.sessionMinutes} min tracked`}
        />
        <StatTile
          label="Current streak"
          value={formatDuration(stats.currentStreakSec)}
          hint={`Best: ${formatDuration(stats.longestFocusStreakSec)}`}
        />
      </motionRow>

      <motionRow title="Distractions & reading">
        <StatTile
          label="Alert beeps"
          value={String(Math.max(stats.alertCount, timelineAlerts))}
          hint="Phone, gaze, drowsiness"
          warn={stats.alertCount > 0}
        />
        <StatTile
          label="Phone alerts"
          value={String(stats.phoneAlerts)}
          hint="After ~6s on device"
        />
        <StatTile
          label="Gaze / sleep"
          value={`${stats.gazeAlerts} / ${stats.sleepAlerts}`}
          hint="Side look & eyes closed"
        />
        <StatTile
          label="Reading time"
          value={formatDuration(stats.readingSec)}
          hint="Book / notes — no alarms"
          ok
        />
      </motionRow>

      <div className="dashboard-panels">
        <div className="panel-card">
          <h3>Live posture</h3>
          <ul className="panel-list">
            <li>
              <span>Status</span>
              <strong>{state.message}</strong>
            </li>
            <li>
              <span>Kind</span>
              <strong>{state.kind.replace(/_/g, " ")}</strong>
            </li>
            <li>
              <span>Yaw / pitch</span>
              <strong>
                {state.yaw != null ? `${state.yaw.toFixed(1)}°` : "—"} /{" "}
                {state.pitch != null ? `${state.pitch.toFixed(1)}°` : "—"}
              </strong>
            </li>
            <li>
              <span>Eye openness (EAR)</span>
              <strong>{state.ear != null ? state.ear.toFixed(3) : "—"}</strong>
            </li>
            <li>
              <span>Last distraction</span>
              <strong>{stats.lastDistractionLabel}</strong>
            </li>
          </ul>
        </div>

        <div className="panel-card">
          <h3>Detection modes</h3>
          <ul className="feature-list">
            <li>
              <strong>Phone</strong> — hand at ear or device in front of face;
              FOCUS after a short grace (~6s).
            </li>
            <li>
              <strong>Reading</strong> — looking down at a book; alerts paused.
            </li>
            <li>
              <strong>Gaze</strong> — turning head to the side (not reading/phone).
            </li>
            <li>
              <strong>Set-down cooldown</strong> — no false alarm right after you
              put the phone away.
            </li>
          </ul>
          <p className="panel-meta">
            Pipeline:{" "}
            <strong>{connected ? "online" : "offline"}</strong> ·{" "}
            {runtimeMode === "browser" ? "Browser ML" : "Local Python server"} ·{" "}
            {totalTracked > 0
              ? `${formatDuration(stats.distractedSec)} distracted in session`
              : "Gathering stats…"}
          </p>
        </div>
      </div>
    </section>
  );
}

function motionRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="stat-row">
      <h3 className="stat-row-title">{title}</h3>
      <div className="stat-grid">{children}</div>
    </div>
  );
}

function StatTile({
  label,
  value,
  hint,
  accent,
  warn,
  ok,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
  warn?: boolean;
  ok?: boolean;
}) {
  const cls = accent ? "stat-accent" : warn ? "stat-warn" : ok ? "stat-ok" : "";
  return (
    <div className={`stat-tile ${cls}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      <span className="stat-hint">{hint}</span>
    </div>
  );
}