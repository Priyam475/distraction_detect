/** Detection tunables — kept in sync with server/config.py defaults. */
export const focusSettings = {
  /** Seconds on phone before FOCUS beep (single timer from first stable detect). */
  phone_distraction_sec: 7,
  phone_confirm_sec: 0,
  grace_period_sec: 7,
  post_phone_cooldown_sec: 3,
  phone_release_sec: 2.0,
  phone_votes_required: 1,
  gaze_away_sec: 4.5,
  eyes_closed_sec: 2.2,
  no_face_grace_sec: 0.9,
  ear_threshold: 0.19,
  gaze_yaw_enter: 30,
  gaze_yaw_exit: 23,
  reading_pitch_min: 12,
  reading_pitch_max: 40,
  reading_yaw_max: 24,
  study_yaw_max: 34,
  study_pitch_min: -18,
  study_pitch_max: 36,
  alert_release_sec: 2,
  kind_hold_sec: 0.8,
  metric_ema_alpha: 0.22,
  siren_interval_ms: 3200,
} as const;

export const MEDIAPIPE_WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";

export const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";