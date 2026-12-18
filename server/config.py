from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    camera_index: int = 0
    phone_distraction_sec: float = 7.0
    phone_confirm_sec: float = 0.0
    grace_period_sec: float = 7.0
    post_phone_cooldown_sec: float = 3.0
    phone_release_sec: float = 2.0
    phone_votes_required: int = 1
    gaze_away_sec: float = 4.5
    eyes_closed_sec: float = 2.2
    no_face_grace_sec: float = 0.9
    ear_threshold: float = 0.19
    gaze_yaw_enter: float = 30.0
    gaze_yaw_exit: float = 23.0
    reading_pitch_min: float = 12.0
    reading_pitch_max: float = 40.0
    reading_yaw_max: float = 24.0
    study_yaw_max: float = 34.0
    study_pitch_min: float = -18.0
    study_pitch_max: float = 36.0
    alert_release_sec: float = 2.0
    kind_hold_sec: float = 0.8
    metric_ema_alpha: float = 0.22
    frame_width: int = 640
    frame_height: int = 480
    host: str = "127.0.0.1"
    port: int = 8765

    class Config:
        env_prefix = "FOCUS_"


settings = Settings()