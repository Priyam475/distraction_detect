import "./OverlayView.css";

export function OverlayView() {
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