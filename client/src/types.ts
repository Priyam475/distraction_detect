export type DistractionKind =
  | "none"
  | "phone_grace"
  | "phone"
  | "sleeping"
  | "gaze_away"
  | "no_face"
  | "reading"
  | "study";

export interface DetectionState {
  kind: DistractionKind;
  alert_active: boolean;
  grace_remaining_sec: number | null;
  /** True while phone pose is latched (countdown or alert). */
  phone_tracking?: boolean;
  ear: number | null;
  yaw: number | null;
  pitch: number | null;
  message: string;
  timestamp: number;
}

export interface HistoryPoint {
  t: number;
  alert: number;
  kind: string;
}

export interface WsMessage {
  type: "state" | "history";
  data: DetectionState | HistoryPoint[];
}

declare global {
  interface Window {
    focusGuard?: {
      showAlertOverlay: () => void;
      hideAlertOverlay: () => void;
    };
  }
}