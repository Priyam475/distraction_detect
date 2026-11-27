import type { DetectionState } from "../types";

interface Props {
  state: DetectionState;
}

export function AlertBanner({ state }: Props) {
  if (!state.alert_active) return null;
  return (
    <div className="alert-banner" role="alert">
      <span className="alert-icon">!</span>
      <AlertText state={state} />
    </div>
  );
}

function AlertText({ state }: { state: DetectionState }) {
  return (
    <>
      <strong>Distraction detected</strong>
      <span>{state.message}</span>
    </>
  );
}