/** Detection tunables — kept in sync with server/config.py defaults. */
export const focusSettings = {
  grace_period_sec: 20,
  gaze_away_sec: 3,
  eyes_closed_sec: 2,
  hand_near_face_sec: 0.8,
  no_face_grace_sec: 0.75,
  ear_threshold: 0.2,
  gaze_yaw_threshold: 25,
  gaze_pitch_threshold: 20,
  /** EMA smoothing for landmarks-derived metrics (0–1, higher = smoother). */
  metric_ema_alpha: 0.35,
} as const;

export const MEDIAPIPE_WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";

export const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";