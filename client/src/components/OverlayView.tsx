import { useAlertSiren } from "../hooks/useAlertSiren";
import "./OverlayView.css";

export function OverlayView() {
  useAlertSiren(false, true);

  return (
    <div className="overlay-root" aria-live="assertive">
      <div className="overlay-vignette" />
      <div className="overlay-banner">
        <span className="overlay-pulse" />
        <h1 className="overlay-focus">FOCUS</h1>
        <p className="overlay-sub">Return your attention to work</p>
      </div>
    </div>
  );
}