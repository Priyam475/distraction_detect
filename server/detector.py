"""Webcam distraction detection using OpenCV + MediaPipe Tasks."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import List, Optional, Sequence, Tuple

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from config import settings

MODELS_DIR = Path(__file__).resolve().parent / "models"
FACE_MODEL = MODELS_DIR / "face_landmarker.task"
HAND_MODEL = MODELS_DIR / "hand_landmarker.task"


class DistractionKind(str, Enum):
    NONE = "none"
    PHONE_GRACE = "phone_grace"
    PHONE = "phone"
    SLEEPING = "sleeping"
    GAZE_AWAY = "gaze_away"
    NO_FACE = "no_face"


@dataclass
class DetectionSnapshot:
    kind: DistractionKind
    alert_active: bool
    grace_remaining_sec: Optional[float]
    ear: Optional[float]
    yaw: Optional[float]
    pitch: Optional[float]
    message: str
    timestamp: float = field(default_factory=time.time)


LEFT_EYE = (33, 160, 158, 133, 153, 144)
RIGHT_EYE = (362, 385, 387, 263, 373, 380)


def _eye_aspect_ratio(
    landmarks: Sequence, eye_indices: Tuple[int, ...]
) -> float:
    pts = np.array([(landmarks[i].x, landmarks[i].y) for i in eye_indices])
    v1 = np.linalg.norm(pts[1] - pts[5])
    v2 = np.linalg.norm(pts[2] - pts[4])
    h = np.linalg.norm(pts[0] - pts[3])
    if h < 1e-6:
        return 0.0
    return float((v1 + v2) / (2.0 * h))


def _head_pose_ypr(landmarks: Sequence, frame_w: int, frame_h: int) -> Tuple[float, float]:
    nose = np.array([landmarks[1].x * frame_w, landmarks[1].y * frame_h, landmarks[1].z * frame_w])
    chin = np.array([landmarks[152].x * frame_w, landmarks[152].y * frame_h, landmarks[152].z * frame_w])
    left_eye = np.array([landmarks[33].x * frame_w, landmarks[33].y * frame_h, landmarks[33].z * frame_w])
    right_eye = np.array([landmarks[263].x * frame_w, landmarks[263].y * frame_h, landmarks[263].z * frame_w])

    eye_mid = (left_eye + right_eye) / 2
    face_dir = chin - eye_mid
    face_dir /= np.linalg.norm(face_dir) + 1e-6

    yaw = math.degrees(math.atan2(face_dir[0], face_dir[2] + 1e-6))
    pitch = math.degrees(math.asin(np.clip(face_dir[1], -1, 1)))
    return yaw, pitch


def _hand_near_face(
    hand_landmarks_list: Optional[List],
    face_landmarks: Optional[Sequence],
    frame_w: int,
    frame_h: int,
) -> bool:
    if not face_landmarks or not hand_landmarks_list:
        return False
    cheek_l = np.array([face_landmarks[234].x * frame_w, face_landmarks[234].y * frame_h])
    cheek_r = np.array([face_landmarks[454].x * frame_w, face_landmarks[454].y * frame_h])
    mouth = np.array([face_landmarks[13].x * frame_w, face_landmarks[13].y * frame_h])
    limit = 0.22 * frame_w

    for hand in hand_landmarks_list:
        for idx in (0, 8, 12):
            pt = hand[idx]
            p = np.array([pt.x * frame_w, pt.y * frame_h])
            for anchor in (cheek_l, cheek_r, mouth):
                if np.linalg.norm(p - anchor) < limit:
                    return True
    return False


class DistractionDetector:
    def __init__(self) -> None:
        if not FACE_MODEL.is_file() or not HAND_MODEL.is_file():
            raise FileNotFoundError(
                "Missing model files in server/models. See README for download URLs."
            )

        conf = 0.4
        face_options = vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(FACE_MODEL)),
            running_mode=vision.RunningMode.VIDEO,
            num_faces=1,
            min_face_detection_confidence=conf,
            min_face_presence_confidence=conf,
            min_tracking_confidence=conf,
            output_face_blendshapes=False,
        )
        hand_options = vision.HandLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(HAND_MODEL)),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
            min_hand_detection_confidence=conf,
            min_hand_presence_confidence=conf,
            min_tracking_confidence=conf,
        )
        self._face = vision.FaceLandmarker.create_from_options(face_options)
        self._hands = vision.HandLandmarker.create_from_options(hand_options)

        self._gaze_away_since: Optional[float] = None
        self._eyes_closed_since: Optional[float] = None
        self._hand_near_since: Optional[float] = None
        self._grace_started_at: Optional[float] = None
        self._no_face_since: Optional[float] = None

        self._ema_ear: Optional[float] = None
        self._ema_yaw: Optional[float] = None
        self._ema_pitch: Optional[float] = None
        self._last_hand_near: bool = False
        self._frame_ms: int = 0

    def reset_timers(self) -> None:
        self._gaze_away_since = None
        self._eyes_closed_since = None
        self._hand_near_since = None
        self._grace_started_at = None
        self._no_face_since = None
        self._ema_ear = None
        self._ema_yaw = None
        self._ema_pitch = None
        self._last_hand_near = False

    def close(self) -> None:
        self._face.close()
        self._hands.close()

    def _smooth(self, value: float, prev: Optional[float]) -> float:
        if prev is None:
            return value
        a = settings.metric_ema_alpha
        return float(a * value + (1.0 - a) * prev)

    def _evaluate(
        self,
        now: float,
        ear: Optional[float],
        yaw: Optional[float],
        pitch: Optional[float],
        message_suffix: str = "",
    ) -> DetectionSnapshot:
        sleep_dur = (now - self._eyes_closed_since) if self._eyes_closed_since else 0
        gaze_dur = (now - self._gaze_away_since) if self._gaze_away_since else 0
        hand_dur = (now - self._hand_near_since) if self._hand_near_since else 0

        kind = DistractionKind.NONE
        alert = False
        grace_remaining: Optional[float] = None
        message = f"Focused{message_suffix}"

        if sleep_dur >= settings.eyes_closed_sec:
            kind = DistractionKind.SLEEPING
            alert = True
            message = "Eyes closed — stay awake"
            self._grace_started_at = None
        elif gaze_dur >= settings.gaze_away_sec:
            kind = DistractionKind.GAZE_AWAY
            alert = True
            message = "Looking away — return focus to screen"
            self._grace_started_at = None
        elif hand_dur >= settings.hand_near_face_sec:
            if self._grace_started_at is None:
                self._grace_started_at = now
            elapsed_grace = now - self._grace_started_at
            remaining = max(0.0, settings.grace_period_sec - elapsed_grace)
            grace_remaining = remaining
            if elapsed_grace >= settings.grace_period_sec:
                kind = DistractionKind.PHONE
                alert = True
                message = "Phone / hand distraction — put device down"
            else:
                kind = DistractionKind.PHONE_GRACE
                message = f"Phone detected — alert in {remaining:.0f}s if still distracted"

        return DetectionSnapshot(
            kind=kind,
            alert_active=alert,
            grace_remaining_sec=grace_remaining,
            ear=ear,
            yaw=yaw,
            pitch=pitch,
            message=message,
            timestamp=now,
        )

    def process_frame(self, frame_bgr: np.ndarray) -> DetectionSnapshot:
        now = time.time()
        h, w = frame_bgr.shape[:2]
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

        self._frame_ms = (self._frame_ms + 33) % 1_000_000_000
        face_res = self._face.detect_for_video(mp_image, self._frame_ms)
        hand_res = self._hands.detect_for_video(mp_image, self._frame_ms)

        hands = hand_res.hand_landmarks if hand_res.hand_landmarks else None
        face_lms = (
            face_res.face_landmarks[0] if face_res.face_landmarks else None
        )

        if face_lms is None:
            self._no_face_since = self._no_face_since or now
            no_face_dur = now - self._no_face_since
            if no_face_dur < settings.no_face_grace_sec:
                return self._evaluate(
                    now,
                    self._ema_ear,
                    self._ema_yaw,
                    self._ema_pitch,
                    message_suffix=" — hold still",
                )
            self.reset_timers()
            return DetectionSnapshot(
                kind=DistractionKind.NO_FACE,
                alert_active=False,
                grace_remaining_sec=None,
                ear=None,
                yaw=None,
                pitch=None,
                message="No face detected — position yourself in frame",
                timestamp=now,
            )

        self._no_face_since = None

        ear_l = _eye_aspect_ratio(face_lms, LEFT_EYE)
        ear_r = _eye_aspect_ratio(face_lms, RIGHT_EYE)
        raw_ear = (ear_l + ear_r) / 2.0
        raw_yaw, raw_pitch = _head_pose_ypr(face_lms, w, h)

        ear = self._smooth(raw_ear, self._ema_ear)
        yaw = self._smooth(raw_yaw, self._ema_yaw)
        pitch = self._smooth(raw_pitch, self._ema_pitch)
        self._ema_ear = ear
        self._ema_yaw = yaw
        self._ema_pitch = pitch

        hand_near = _hand_near_face(hands, face_lms, w, h)
        self._last_hand_near = hand_near

        eyes_closed = ear < settings.ear_threshold
        gaze_away = (
            abs(yaw) > settings.gaze_yaw_threshold
            or abs(pitch) > settings.gaze_pitch_threshold
        )

        if eyes_closed:
            self._eyes_closed_since = self._eyes_closed_since or now
        else:
            self._eyes_closed_since = None

        if gaze_away and not hand_near:
            self._gaze_away_since = self._gaze_away_since or now
        else:
            self._gaze_away_since = None

        if hand_near:
            self._hand_near_since = self._hand_near_since or now
        else:
            self._hand_near_since = None
            self._grace_started_at = None

        return self._evaluate(now, ear, yaw, pitch)


class CameraStream:
    def __init__(self, index: int = 0) -> None:
        self._cap = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        self._cap.set(cv2.CAP_PROP_FRAME_WIDTH, settings.frame_width)
        self._cap.set(cv2.CAP_PROP_FRAME_HEIGHT, settings.frame_height)

    @property
    def opened(self) -> bool:
        return self._cap.isOpened()

    def read(self) -> Optional[np.ndarray]:
        ok, frame = self._cap.read()
        if not ok:
            return None
        return frame

    def release(self) -> None:
        self._cap.release()