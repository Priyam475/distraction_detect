import { useFocus } from "../context/FocusContext";
import { apiUrl } from "../config/env";

type Props = {
  compact?: boolean;
  detectionOnly?: boolean;
};

export function CameraMirror({ compact = false, detectionOnly = false }: Props) {
  const { runtimeMode, videoRef } = useFocus();
  const serverMirror = apiUrl("/api/mirror");

  if (detectionOnly) {
    if (runtimeMode !== "browser") return null;
    return (
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="detection-video"
      />
    );
  }

  return (
    <div className={`mirror-card ${compact ? "mirror-compact" : ""} mirror-dock`}>
      <div className="mirror-head">
        <h3>Live mirror</h3>
        <span className="mirror-badge">Webcam</span>
      </div>
      <div className="mirror-frame mirror-frame-fill">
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
    </div>
  );
}