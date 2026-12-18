import { useFocus } from "../context/FocusContext";
import { apiUrl } from "../config/env";

export function CameraMirror({ compact = false }: { compact?: boolean }) {
  const { runtimeMode, videoRef } = useFocus();
  const serverMirror = apiUrl("/api/mirror");

  return (
    <div className={`mirror-card ${compact ? "mirror-compact" : ""}`}>
      <div className="mirror-head">
        <h3>Live mirror</h3>
        <span className="mirror-badge">Webcam</span>
      </div>
      <div className="mirror-frame">
        {runtimeMode === "browser" ? (
          <video
            ref={videoRef}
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
      <p className="mirror-caption">
        Position your face in frame — preview matches detection.
      </p>
    </div>
  );
}