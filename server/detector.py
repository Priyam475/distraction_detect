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
    STUDY = "study"


@dataclass
class DetectionSnapshot:
    kind: DistractionKind
    alert_active: bool
    grace_remaining_sec: Optional[float]
    ear: Optional[float]
    yaw: Optional[float]
    pitch: Optional[float]
    message: str
    phone_tracking: bool = False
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


def _hand_in_device_zone(
    hand: Sequence,
    face_cx: float,
    eye_y: float,
    chin_y: float,
    frame_w: int,
    frame_h: int,
    widen: bool,
) -> bool:
    y_max = chin_y + (0.42 if widen else 0.14) * frame_h
    x_limit = (0.5 if widen else 0.32) * frame_w
    y_min = eye_y - (0.14 if widen else 0.05) * frame_h
    for idx in (0, 5, 8, 9, 12):
        x, y = _px(hand[idx], frame_w), _py(hand[idx], frame_h)
        if y > y_min and y < y_max and abs(x - face_cx) < x_limit:
            return True
    return False


def _phone_use_pose(
    hand_landmarks_list: Optional[List],
    face_landmarks: Optional[Sequence],
    frame_w: int,
    frame_h: int,
    pitch: float = 0.0,
    yaw: float = 0.0,
) -> bool:
    if not face_landmarks or not hand_landmarks_list:
        return False

    cheek_l = face_landmarks[234]
    cheek_r = face_landmarks[454]
    face_cx = (_px(cheek_l, frame_w) + _px(cheek_r, frame_w)) / 2
    eye_y = (_py(face_landmarks[33], frame_h) + _py(face_landmarks[263], frame_h)) / 2
    chin_y = _py(face_landmarks[152], frame_h)
    ear_limit = 0.24 * frame_w

    def near_ear(pt: object) -> bool:
        for anchor in (cheek_l, cheek_r, face_landmarks[127], face_landmarks[356]):
            if np.linalg.norm(
                [_px(pt, frame_w) - _px(anchor, frame_w), _py(pt, frame_h) - _py(anchor, frame_h)]
            ) < ear_limit:
                return True
        return False

    zone_hits = 0
    wide_hits = 0
    for hand in hand_landmarks_list:
        if near_ear(hand[0]) or near_ear(hand[8]):
            return True
        thumb, index = hand[4], hand[8]
        pinch = np.linalg.norm(
            [_px(thumb, frame_w) - _px(index, frame_w), _py(thumb, frame_h) - _py(index, frame_h)]
        ) < 0.09 * frame_w
        pinch_y = (_py(thumb, frame_h) + _py(index, frame_h)) / 2
        pinch_x = (_px(thumb, frame_w) + _px(index, frame_w)) / 2
        pinch_front = (
            pinch_y > eye_y - 0.06 * frame_h
            and pinch_y < chin_y + 0.16 * frame_h
            and abs(pinch_x - face_cx) < 0.38 * frame_w
        )
        if pinch and pinch_front:
            return True
        if _hand_in_device_zone(hand, face_cx, eye_y, chin_y, frame_w, frame_h, False):
            zone_hits += 1
        if _hand_in_device_zone(hand, face_cx, eye_y, chin_y, frame_w, frame_h, True):
            wide_hits += 1

    if zone_hits >= 2:
        return True
    if wide_hits >= 2 and abs(yaw) < 42:
        return True
    if wide_hits >= 1 and 15 < pitch < 88 and abs(yaw) < 38:
        return True
    if len(hand_landmarks_list) >= 2 and pitch > 20 and abs(yaw) < 40:
        low = sum(1 for h in hand_landmarks_list if _py(h[0], frame_h) > eye_y - 0.05 * frame_h)
        if low >= 2:
            return True
    return False


def _phone_head_down_pose(
    pitch: float,
    yaw: float,
    ear: float,
    ear_min: float,
    reading: bool,
    studying: bool,
) -> bool:
    if reading or studying:
        return False
    if ear < ear_min:
        return False
    if abs(yaw) > 38:
        return False
    if 38 <= pitch <= 72:
        return True
    return False


def _reading_posture(yaw: float, pitch: float, phone_active: bool) -> bool:
    if phone_active:
        return False
    if pitch < settings.reading_pitch_min or pitch > settings.reading_pitch_max:
        return False
    return abs(yaw) <= settings.reading_yaw_max


def _study_work_posture(
    yaw: float, pitch: float, ear: float, phone_active: bool
) -> bool:
    if phone_active:
        return False
    if ear < settings.ear_threshold:
        return False
    if abs(yaw) > settings.study_yaw_max:
        return False
    if pitch < settings.study_pitch_min or pitch > settings.study_pitch_max:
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
        self._phone_miss_streak: int = 0
        self._no_face_since: Optional[float] = None
        self._phone_cooldown_until: Optional[float] = None

        self._ema_ear: Optional[float] = None
        self._ema_yaw: Optional[float] = None
        self._ema_pitch: Optional[float] = None
        self._last_phone: bool = False
        self._phone_votes: int = 0
        self._phone_release_since: Optional[float] = None
        self._gaze_latched: bool = False
        self._alert_latched: bool = False
        self._alert_clear_since: Optional[float] = None
        self._stable_kind: DistractionKind = DistractionKind.NONE
        self._stable_kind_since: float = 0.0
        self._frame_ms: int = 0

    def reset_timers(self) -> None:
        self._gaze_away_since = None
        self._eyes_closed_since = None
        self._phone_since = None
        self._phone_miss_streak = 0
        self._no_face_since = None
        self._phone_cooldown_until = None
        self._ema_ear = None
        self._ema_yaw = None
        self._ema_pitch = None
        self._last_phone = False
        self._phone_votes = 0
        self._phone_release_since = None
        self._gaze_latched = False
        self._alert_latched = False
        self._alert_clear_since = None
        self._stable_kind = DistractionKind.NONE

    def close(self) -> None:
        self._face.close()
        self._hands.close()

    def _smooth(self, value: float, prev: Optional[float]) -> float:
        if prev is None:
            return value
        a = settings.metric_ema_alpha
        return float(a * value + (1.0 - a) * prev)

    def _set_stable_kind(
        self, kind: DistractionKind, now: float, force: bool = False
    ) -> DistractionKind:
        if force or kind == self._stable_kind:
            self._stable_kind = kind
            self._stable_kind_since = now
        elif now - self._stable_kind_since >= settings.kind_hold_sec:
            self._stable_kind = kind
            self._stable_kind_since = now
        return self._stable_kind

    def _apply_alert_latch(self, raw_alert: bool, now: float) -> bool:
        if raw_alert:
            self._alert_latched = True
            self._alert_clear_since = None
        elif self._alert_latched:
            self._alert_clear_since = self._alert_clear_since or now
            if now - self._alert_clear_since >= settings.alert_release_sec:
                self._alert_latched = False
                self._alert_clear_since = None
        return self._alert_latched

    def _evaluate(
        self,
        now: float,
        ear: Optional[float],
        yaw: Optional[float],
        pitch: Optional[float],
        mode: str = "work",
    ) -> DetectionSnapshot:
        in_cooldown = (
            self._phone_cooldown_until is not None and now < self._phone_cooldown_until
        )

        sleep_dur = (now - self._eyes_closed_since) if self._eyes_closed_since else 0
        gaze_dur = (now - self._gaze_away_since) if self._gaze_away_since else 0
        phone_dur = (now - self._phone_since) if self._phone_since else 0
        phone_limit = settings.phone_distraction_sec
        phone_tracking = self._phone_since is not None

        raw_kind = DistractionKind.NONE
        raw_alert = False
        grace_remaining: Optional[float] = None
        message = "Focused on work"

        if mode == "hold":
            message = "Hold position…"
        elif in_cooldown:
            message = "Device away — stabilizing"
        elif mode == "reading":
            raw_kind = DistractionKind.READING
            message = "Reading — not a distraction"
        elif mode == "study" and sleep_dur < settings.eyes_closed_sec:
            raw_kind = DistractionKind.STUDY
            message = "Studying — monitoring paused"
        elif sleep_dur >= settings.eyes_closed_sec:
            raw_kind = DistractionKind.SLEEPING
            raw_alert = True
            message = "Eyes closed"
        elif gaze_dur >= settings.gaze_away_sec:
            raw_kind = DistractionKind.GAZE_AWAY
            raw_alert = True
            message = "Head turned away from desk"
        elif phone_tracking and phone_dur >= settings.phone_confirm_sec:
            remaining = max(0.0, phone_limit - phone_dur)
            grace_remaining = remaining
            if phone_dur >= phone_limit:
                raw_kind = DistractionKind.PHONE
                raw_alert = True
                message = "Phone / device — FOCUS"
            else:
                raw_kind = DistractionKind.PHONE_GRACE
                message = f"Phone detected — {math.ceil(remaining)}s until FOCUS"

        next_kind = (
            self._stable_kind if in_cooldown and raw_kind == DistractionKind.NONE else raw_kind
        )
        force_kind = raw_alert or raw_kind in (
            DistractionKind.PHONE_GRACE,
            DistractionKind.PHONE,
        )
        kind = self._set_stable_kind(next_kind, now, force_kind)
        alert = self._apply_alert_latch(raw_alert, now)
        if alert and kind == DistractionKind.NONE:
            kind = DistractionKind.PHONE

        return DetectionSnapshot(
            kind=kind,
            alert_active=alert,
            grace_remaining_sec=grace_remaining,
            phone_tracking=phone_tracking,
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
                    mode="hold",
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

        reading_pre = _reading_posture(yaw, pitch, False)
        studying_pre = not reading_pre and _study_work_posture(yaw, pitch, ear, False)
        phone_hands = _phone_use_pose(hands, face_lms, w, h, pitch, yaw)
        phone_head = _phone_head_down_pose(
            pitch, yaw, ear, settings.ear_threshold, reading_pre, studying_pre
        )
        phone_raw = phone_hands or phone_head
        if phone_raw:
            self._phone_miss_streak = 0
            self._phone_votes = min(12, self._phone_votes + 3)
        else:
            self._phone_miss_streak += 1
            if self._phone_miss_streak >= 2:
                self._phone_votes = max(0, self._phone_votes - 1)
                self._phone_miss_streak = 0
        phone_active = self._phone_votes >= settings.phone_votes_required
        reading = _reading_posture(yaw, pitch, phone_active)
        studying = not reading and _study_work_posture(yaw, pitch, ear, phone_active)

        if self._last_phone and not phone_active:
            self._phone_cooldown_until = now + settings.post_phone_cooldown_sec
            self._gaze_away_since = None
            self._gaze_latched = False
        self._last_phone = phone_active

        suppress_gaze = reading or studying or phone_active
        if not suppress_gaze and abs(yaw) > settings.gaze_yaw_enter:
            self._gaze_latched = True
        elif self._gaze_latched and abs(yaw) < settings.gaze_yaw_exit:
            self._gaze_latched = False

        if ear < settings.ear_threshold:
            self._eyes_closed_since = self._eyes_closed_since or now
        else:
            self._eyes_closed_since = None

        if self._gaze_latched and not suppress_gaze:
            self._gaze_away_since = self._gaze_away_since or now
        else:
            self._gaze_away_since = None

        if phone_active:
            self._phone_since = self._phone_since or now
            self._phone_release_since = None
            self._phone_cooldown_until = None
        elif self._phone_since:
            self._phone_release_since = self._phone_release_since or now
            if now - self._phone_release_since >= settings.phone_release_sec:
                self._phone_since = None
                self._phone_release_since = None

        mode = "reading" if reading else "study" if studying else "work"
        return self._evaluate(now, ear, yaw, pitch, mode=mode)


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