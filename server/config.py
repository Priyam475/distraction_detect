from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    camera_index: int = 0
    grace_period_sec: float = 20.0
    gaze_away_sec: float = 4.0
    eyes_closed_sec: float = 2.5
  # Hand near face (phone-like) sustained before grace starts
    hand_near_face_sec: float = 1.0
    ear_threshold: float = 0.19
    gaze_yaw_threshold: float = 28.0
    gaze_pitch_threshold: float = 22.0
    frame_width: int = 640
    frame_height: int = 480
    host: str = "127.0.0.1"
    port: int = 8765

    class Config:
        env_prefix = "FOCUS_"


settings = Settings()