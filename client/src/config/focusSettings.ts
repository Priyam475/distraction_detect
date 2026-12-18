/** Detection tunables — kept in sync with server/config.py defaults. */
export const focusSettings = {
  /** Seconds of sustained phone pose before grace countdown starts. */
  phone_confirm_sec: 0.45,
  /** Grace after phone confirmed — then FOCUS alert. */
  grace_period_sec: 6,
  /** Ignore gaze/phone alerts briefly after you put the phone down. */
  post_phone_cooldown_sec: 2.5,
  gaze_away_sec: 3.5,
  eyes_closed_sec: 2,
  no_face_grace_sec: 0.75,
  ear_threshold: 0.2,
  /** Side-to-side only; downward look is reading/phone, not “gaze away”. */
  gaze_yaw_threshold: 26,
  reading_pitch_min: 10,
  reading_pitch_max: 42,
  reading_yaw_max: 22,
  metric_ema_alpha: 0.35,
} as const;

export const MEDIAPIPE_WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";

export const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";