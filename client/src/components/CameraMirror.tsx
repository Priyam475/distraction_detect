const MIRROR_URL = "http://127.0.0.1:8765/api/mirror";

export function CameraMirror({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`mirror-card ${compact ? "mirror-compact" : ""}`}>
      <div className="mirror-head">
        <h3>Live mirror</h3>
        <span className="mirror-badge">Webcam</span>
      </div>
      <div className="mirror-frame">
        <img
          src={MIRROR_URL}
          alt="Your live camera feed"
          className="mirror-img"
          draggable={false}
        />
      </div>
      <p className="mirror-caption">Position your face in frame — preview matches detection.</p>
    </div>
  );
}