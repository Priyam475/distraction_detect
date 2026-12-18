import { formatDuration, type FocusStats } from "../hooks/useFocusStats";
import type { DetectionState } from "../types";

type Props = {
  stats: FocusStats;
  state: DetectionState;
  timelineAlerts: number;
};

export function FocusStatStrip({ stats, state, timelineAlerts }: Props) {
  return (
    <section className="stat-strip" aria-label="Session metrics">
      <MiniStat label="Score" value={`${stats.focusScore}%`} accent />
      <MiniStat label="Focused" value={formatDuration(stats.focusedSec)} />
      <MiniStat
        label="Session"
        value={formatDuration(Math.max(0, state.timestamp - stats.sessionStartedAt))}
      />
      <MiniStat label="Streak" value={formatDuration(stats.currentStreakSec)} />
      <MiniStat
        label="Alerts"
        value={String(Math.max(stats.alertCount, timelineAlerts))}
        warn={stats.alertCount > 0}
      />
      <MiniStat label="Phone" value={String(stats.phoneAlerts)} />
      <MiniStat label="Gaze/Sleep" value={`${stats.gazeAlerts}/${stats.sleepAlerts}`} />
      <MiniStat label="Reading" value={formatDuration(stats.readingSec)} ok />
    </section>
  );
}

function MiniStat({
  label,
  value,
  accent,
  warn,
  ok,
}: {
  label: string;
  value: string;
  accent?: boolean;
  warn?: boolean;
  ok?: boolean;
}) {
  const mod = accent ? "accent" : warn ? "warn" : ok ? "ok" : "";
  return (
    <div className={`mini-stat ${mod}`}>
      <span className="mini-stat-k">{label}</span>
      <span className="mini-stat-v">{value}</span>
    </div>
  );
}