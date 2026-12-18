export function FocusRules() {
  return (
    <div className="rules-card">
      <h3>What counts as distraction</h3>
      <div className="rules-grid">
        <div>
          <strong>Phone / device</strong>
          <p>
            Hands at ear or screen near face; 7s visible countdown, then one FOCUS
            beep. Focused study stays quiet.
          </p>
        </div>
        <div>
          <strong>Study / reading</strong>
          <p>Desk work, notes, or books — stable green state, no blinking alerts.</p>
        </div>
        <div>
          <strong>Gaze away</strong>
          <p>Head turned clearly to the side, sustained — not small movements.</p>
        </div>
        <div>
          <strong>Alerts</strong>
          <p>One latched alarm; beeps spaced out, not rapid repeats.</p>
        </div>
      </div>
    </div>
  );
}