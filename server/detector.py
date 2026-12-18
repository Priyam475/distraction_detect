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
    READING = "reading"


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


def _px(lm: object, frame_w: int) -> float:
    return float(lm.x * frame_w)  # type: ignore[attr-defined]


def _py(lm: object, frame_h: int) -> float:
    return float(lm.y * frame_h)  # type: ignore[attr-defined]


def _phone_use_pose(
    hand_landmarks_list: Optional[List],
    face_landmarks: Optional[Sequence],
    frame_w: int,
    frame_h: int,
) -> bool:
    if not face_landmarks or not hand_landmarks_list:
        return False

    cheek_l = face_landmarks[234]
    cheek_r = face_landmarks[454]
    face_cx = (_px(cheek_l, frame_w) + _px(cheek_r, frame_w)) / 2
    eye_y = (_py(face_landmarks[33], frame_h) + _py(face_landmarks[263], frame_h)) / 2
    chin_y = _py(face_landmarks[152], frame_h)
    ear_limit = 0.21 * frame_w

    def near_ear(pt: object) -> bool:
        for anchor in (cheek_l, cheek_r, face_landmarks[127], face_landmarks[356]):
            if np.linalg.norm(
                [_px(pt, frame_w) - _px(anchor, frame_w), _py(pt, frame_h) - _py(anchor, frame_h)]
            ) < ear_limit:
                return True
        return False

    for hand in hand_landmarks_list:
        points = [hand[0], hand[8], hand[5], hand[12], hand[4]]
        if any(near_ear(p) for p in points):
            return True
        thumb, index = hand[4], hand[8]
        pinch = np.linalg.norm(
            [_px(thumb, frame_w) - _px(index, frame_w), _py(thumb, frame_h) - _py(index, frame_h)]
        ) < 0.08 * frame_w
        pinch_y = (_py(thumb, frame_h) + _py(index, frame_h)) / 2
        pinch_x = (_px(thumb, frame_w) + _px(index, frame_w)) / 2
        pinch_front = (
            pinch_y > eye_y - 0.05 * frame_h
            and pinch_y < chin_y + 0.14 * frame_h
            and abs(pinch_x - face_cx) < 0.34 * frame_w
        )
        if pinch and pinch_front:
            return True
        for pt in points:
            x, y = _px(pt, frame_w), _py(pt, frame_h)
            in_front = y > eye_y - 0.08 * frame_h and y < chin_y + 0.14 * frame_h
            centered = abs(x - face_cx) < 0.34 * frame_w
            if in_front and centered:
                return True
    return False


def _reading_posture(
    yaw: float,
    pitch: float,
    phone_active: bool,
    hand_landmarks_list: Optional[List],
    face_landmarks: Sequence,
    frame_w: int,
    frame_h: int,
) -> bool:
    if phone_active:
        return False
    if pitch < settings.reading_pitch_min or pitch > settings.reading_pitch_max:
        return False
    if abs(yaw) > settings.reading_yaw_max:
        return False
    if hand_landmarks_list and _phone_use_pose(
        hand_landmarks_list, face_landmarks, frame_w, frame_h
    ):
        return False
    return True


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
        self._phone_since: Optional[float] = None
        self._grace_started_at: Optional[float] = None
        self._no_face_since: Optional[float] = None
        self._phone_cooldown_until: Optional[float] = None

        self._ema_ear: Optional[float] = None
        self._ema_yaw: Optional[float] = None
        self._ema_pitch: Optional[float] = None
        self._last_phone: bool = False
        self._phone_votes: int = 0
        self._frame_ms: int = 0

    def reset_timers(self) -> None:
        self._gaze_away_since = None
        self._eyes_closed_since = None
        self._phone_since = None
        self._grace_started_at = None
        self._no_face_since = None
        self._phone_cooldown_until = None
        self._ema_ear = None
        self._ema_yaw = None
        self._ema_pitch = None
        self._last_phone = False
        self._phone_votes = 0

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
        reading: bool = False,
        message_suffix: str = "",
    ) -> DetectionSnapshot:
        in_cooldown = (
            self._phone_cooldown_until is not None and now < self._phone_cooldown_until
        )

        sleep_dur = (now - self._eyes_closed_since) if self._eyes_closed_since else 0
        gaze_dur = (now - self._gaze_away_since) if self._gaze_away_since else 0
        phone_dur = (now - self._phone_since) if self._phone_since else 0

        kind = DistractionKind.NONE
        alert = False
        grace_remaining: Optional[float] = None
        message = f"Focused{message_suffix}"

        if reading and not in_cooldown and sleep_dur < settings.eyes_closed_sec:
            return DetectionSnapshot(
                kind=DistractionKind.READING,
                alert_active=False,
                grace_remaining_sec=None,
                ear=ear,
                yaw=yaw,
                pitch=pitch,
                message="Reading — alerts paused for book / notes",
                timestamp=now,
            )

        if in_cooldown:
            return DetectionSnapshot(
                kind=DistractionKind.NONE,
                alert_active=False,
                grace_remaining_sec=None,
                ear=ear,
                yaw=yaw,
                pitch=pitch,
                message="Phone set down — settling (no false alarm)",
                timestamp=now,
            )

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
        elif phone_dur >= settings.phone_confirm_sec:
            if self._grace_started_at is None:
                self._grace_started_at = now
            elapsed_grace = now - self._grace_started_at
            remaining = max(0.0, settings.grace_period_sec - elapsed_grace)
            grace_remaining = remaining
            if elapsed_grace >= settings.grace_period_sec:
                kind = DistractionKind.PHONE
                alert = True
                message = "Phone use — put device down and refocus"
            else:
                kind = DistractionKind.PHONE_GRACE
                message = f"Phone detected — FOCUS in {remaining:.0f}s if still on device"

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

        phone_raw = _phone_use_pose(hands, face_lms, w, h)
        if phone_raw:
            self._phone_votes = min(4, self._phone_votes + 1)
        else:
            self._phone_votes = max(0, self._phone_votes - 2)
        phone_active = self._phone_votes >= 2
        reading = _reading_posture(yaw, pitch, phone_active, hands, face_lms, w, h)

        if self._last_phone and not phone_active:
            self._phone_cooldown_until = now + settings.post_phone_cooldown_sec
            self._phone_since = None
            self._grace_started_at = None
            self._gaze_away_since = None
        self._last_phone = phone_active

        eyes_closed = ear < settings.ear_threshold
        gaze_away = (
            not reading
            and not phone_active
            and abs(yaw) > settings.gaze_yaw_threshold
        )

        if eyes_closed:
            self._eyes_closed_since = self._eyes_closed_since or now
        else:
            self._eyes_closed_since = None

        if gaze_away:
            self._gaze_away_since = self._gaze_away_since or now
        else:
            self._gaze_away_since = None

        if phone_active:
            self._phone_since = self._phone_since or now
            self._phone_cooldown_until = None
        elif self._phone_cooldown_until is None or now >= self._phone_cooldown_until:
            self._phone_since = None
            self._grace_started_at = None

        return self._evaluate(now, ear, yaw, pitch, reading=reading)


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