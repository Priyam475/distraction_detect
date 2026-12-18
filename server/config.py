from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    camera_index: int = 0
    phone_confirm_sec: float = 0.45
    grace_period_sec: float = 6.0
    post_phone_cooldown_sec: float = 2.5
    gaze_away_sec: float = 3.5
    eyes_closed_sec: float = 2.0
    no_face_grace_sec: float = 0.75
    ear_threshold: float = 0.20
    gaze_yaw_threshold: float = 26.0
    reading_pitch_min: float = 10.0
    reading_pitch_max: float = 42.0
    reading_yaw_max: float = 22.0
    metric_ema_alpha: float = 0.35
    frame_width: int = 640
    frame_height: int = 480
    host: str = "127.0.0.1"
    port: int = 8765

    class Config:
        env_prefix = "FOCUS_"


settings = Settings()