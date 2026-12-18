import { useEffect, useRef } from "react";
import type { DetectionState } from "../types";
import { formatDuration, type FocusStats } from "../hooks/useFocusStats";

type Props = {
  visible: boolean;
  state: DetectionState;
  stats: FocusStats;
  connected: boolean;
  sourceVideoRef: React.RefObject<HTMLVideoElement | null>;
  onExpand: () => void;
  tabInBackground: boolean;
};

export function FloatingMiniBar({
  visible,
  state,
  stats,
  connected,
  sourceVideoRef,
  onExpand,
  tabInBackground,
}: Props) {
  const miniRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const sync = () => {
      const src = sourceVideoRef.current;
      const mini = miniRef.current;
      if (src?.srcObject && mini && mini.srcObject !== src.srcObject) {
        mini.srcObject = src.srcObject;
        void mini.play().catch(() => {});
      }
    };
    sync();
    const id = window.setInterval(sync, 500);
    return () => clearInterval(id);
  }, [visible, sourceVideoRef]);

  if (!visible) return null;

  const alert = state.alert_active;
  const kindLabel =
    state.kind === "phone_grace"
      ? "Phone (7s timer)"
      : state.kind.replace(/_/g, " ");

  return (
    <div
      className={`floating-bar ${alert ? "floating-bar--alert" : ""}`}
      role="region"
      aria-label="Focus Guard compact monitor"
    >
      <div className="floating-bar-cam">
        <video
          ref={miniRef}
          autoPlay
          playsInline
          muted
          className="floating-bar-video"
        />
        <span className={`floating-bar-dot ${connected ? "on" : ""}`} />
      </div>
      <div className="floating-bar-body">
        <p className="floating-bar-title">{alert ? "FOCUS" : kindLabel}</p>
        <p className="floating-bar-sub">
          {state.kind === "phone_grace" && state.grace_remaining_sec != null
            ? `Phone timer ${Math.ceil(state.grace_remaining_sec)}s → FOCUS`
            : state.message}
          {tabInBackground ? " · background" : ""}
        </p>
      </div>
      <div className="floating-bar-stats">
        <span>{stats.focusScore}%</span>
        <span>{formatDuration(stats.focusedSec)}</span>
      </div>
      <button type="button" className="floating-bar-expand" onClick={onExpand}>
        Expand
      </button>
    </div>
  );
}