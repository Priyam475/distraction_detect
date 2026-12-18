import { useEffect, useRef } from "react";
import { useFocus } from "../context/FocusContext";
import { apiUrl } from "../config/env";

type Props = {
  compact?: boolean;
  detectionOnly?: boolean;
};

export function CameraMirror({ compact = false, detectionOnly = false }: Props) {
  const { runtimeMode, videoRef } = useFocus();
  const displayRef = useRef<HTMLVideoElement | null>(null);
  const serverMirror = apiUrl("/api/mirror");

  useEffect(() => {
    if (runtimeMode !== "browser" || detectionOnly) return;
    const sync = () => {
      const src = videoRef.current;
      const display = displayRef.current;
      if (src?.srcObject && display && display.srcObject !== src.srcObject) {
        display.srcObject = src.srcObject;
        void display.play().catch(() => {});
      }
    };
    sync();
    const id = window.setInterval(sync, 400);
    return () => clearInterval(id);
  }, [runtimeMode, detectionOnly, videoRef]);

  if (detectionOnly) return null;

  return (
    <div className={`mirror-card ${compact ? "mirror-compact" : ""} mirror-dock`}>
      <div className="mirror-head">
        <h3>Live mirror</h3>
        <span className="mirror-badge">Webcam</span>
      </div>
      <div className="mirror-frame mirror-frame-fill">
        {runtimeMode === "browser" ? (
          <video
            ref={displayRef}
            autoPlay
            playsInline
            muted
            className="mirror-img mirror-video"
          />
        ) : (
          <img
            src={serverMirror}
            alt="Your live camera feed"
            className="mirror-img"
            draggable={false}
          />
        )}
      </div>
    </div>
  );
}