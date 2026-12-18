from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    camera_index: int = 0
    grace_period_sec: float = 20.0
    gaze_away_sec: float = 3.0
    eyes_closed_sec: float = 2.0
    hand_near_face_sec: float = 0.8
    no_face_grace_sec: float = 0.75
    ear_threshold: float = 0.20
    gaze_yaw_threshold: float = 25.0
    gaze_pitch_threshold: float = 20.0
    metric_ema_alpha: float = 0.35
    frame_width: int = 640
    frame_height: int = 480
    host: str = "127.0.0.1"
    port: int = 8765

    class Config:
        env_prefix = "FOCUS_"


settings = Settings()