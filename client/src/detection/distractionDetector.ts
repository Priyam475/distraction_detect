import type { DetectionState, DistractionKind } from "../types";
import { focusSettings } from "../config/focusSettings";

type Landmark = { x: number; y: number; z: number };

const LEFT_EYE = [33, 160, 158, 133, 153, 144] as const;
const RIGHT_EYE = [362, 385, 387, 263, 373, 380] as const;

function eyeAspectRatio(landmarks: Landmark[], eye: readonly number[]): number {
  const pts = eye.map((i) => [landmarks[i].x, landmarks[i].y] as const);
  const dist = (a: readonly [number, number], b: readonly [number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1]);
  const v1 = dist(pts[1], pts[5]);
  const v2 = dist(pts[2], pts[4]);
  const h = dist(pts[0], pts[3]);
  if (h < 1e-6) return 0;
  return (v1 + v2) / (2 * h);
}

function headPoseYpr(
  landmarks: Landmark[],
  frameW: number,
  frameH: number
): { yaw: number; pitch: number } {
  const pt = (i: number) =>
    [
      landmarks[i].x * frameW,
      landmarks[i].y * frameH,
      landmarks[i].z * frameW,
    ] as const;
  const nose = pt(1);
  const chin = pt(152);
  const leftEye = pt(33);
  const rightEye = pt(263);
  const eyeMid = [
    (leftEye[0] + rightEye[0]) / 2,
    (leftEye[1] + rightEye[1]) / 2,
    (leftEye[2] + rightEye[2]) / 2,
  ];
  let dx = chin[0] - eyeMid[0];
  let dy = chin[1] - eyeMid[1];
  let dz = chin[2] - eyeMid[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len;
  dy /= len;
  dz /= len;
  const yaw = (Math.atan2(dx, dz + 1e-6) * 180) / Math.PI;
  const pitch = (Math.asin(Math.max(-1, Math.min(1, dy))) * 180) / Math.PI;
  return { yaw, pitch };
}

function handNearFace(
  hands: Landmark[][] | undefined,
  face: Landmark[] | undefined,
  frameW: number,
  frameH: number
): boolean {
  if (!face?.length || !hands?.length) return false;
  const cheekL = [face[234].x * frameW, face[234].y * frameH] as const;
  const cheekR = [face[454].x * frameW, face[454].y * frameH] as const;
  const mouth = [face[13].x * frameW, face[13].y * frameH] as const;
  const anchors = [cheekL, cheekR, mouth];
  const limit = 0.22 * frameW;

  for (const hand of hands) {
    for (const idx of [0, 8, 12]) {
      const p = [hand[idx].x * frameW, hand[idx].y * frameH] as const;
      for (const anchor of anchors) {
        if (Math.hypot(p[0] - anchor[0], p[1] - anchor[1]) < limit) return true;
      }
    }
  }
  return false;
}

export class DistractionDetector {
  private gazeAwaySince: number | null = null;
  private eyesClosedSince: number | null = null;
  private handNearSince: number | null = null;
  private graceStartedAt: number | null = null;
  private noFaceSince: number | null = null;

  private emaEar: number | null = null;
  private emaYaw: number | null = null;
  private emaPitch: number | null = null;
  private lastHandNear = false;

  resetTimers(): void {
    this.gazeAwaySince = null;
    this.eyesClosedSince = null;
    this.handNearSince = null;
    this.graceStartedAt = null;
    this.noFaceSince = null;
    this.emaEar = null;
    this.emaYaw = null;
    this.emaPitch = null;
    this.lastHandNear = false;
  }

  private smooth(value: number, prev: number | null): number {
    const a = focusSettings.metric_ema_alpha;
    if (prev === null) return value;
    return a * value + (1 - a) * prev;
  }

  processFrame(
    face: Landmark[] | undefined,
    hands: Landmark[][] | undefined,
    frameW: number,
    frameH: number
  ): DetectionState {
    const now = Date.now() / 1000;

    if (!face?.length) {
      this.noFaceSince = this.noFaceSince ?? now;
      const noFaceDur = now - this.noFaceSince;
      if (noFaceDur < focusSettings.no_face_grace_sec) {
        return this.evaluateFromTimers(now, {
          ear: this.emaEar,
          yaw: this.emaYaw,
          pitch: this.emaPitch,
          handNear: this.lastHandNear,
          messageSuffix: " — hold still",
        });
      }
      this.resetTimers();
      return this.snapshot(
        "no_face",
        false,
        null,
        null,
        null,
        null,
        "No face detected — position yourself in frame",
        now
      );
    }

    this.noFaceSince = null;

    const rawEar =
      (eyeAspectRatio(face, LEFT_EYE) + eyeAspectRatio(face, RIGHT_EYE)) / 2;
    const { yaw: rawYaw, pitch: rawPitch } = headPoseYpr(face, frameW, frameH);
    const ear = this.smooth(rawEar, this.emaEar);
    const yaw = this.smooth(rawYaw, this.emaYaw);
    const pitch = this.smooth(rawPitch, this.emaPitch);
    this.emaEar = ear;
    this.emaYaw = yaw;
    this.emaPitch = pitch;

    const handNear = handNearFace(hands, face, frameW, frameH);
    this.lastHandNear = handNear;

    const eyesClosed = ear < focusSettings.ear_threshold;
    const gazeAway =
      Math.abs(yaw) > focusSettings.gaze_yaw_threshold ||
      Math.abs(pitch) > focusSettings.gaze_pitch_threshold;

    if (eyesClosed) {
      this.eyesClosedSince = this.eyesClosedSince ?? now;
    } else {
      this.eyesClosedSince = null;
    }

    if (gazeAway && !handNear) {
      this.gazeAwaySince = this.gazeAwaySince ?? now;
    } else {
      this.gazeAwaySince = null;
    }

    if (handNear) {
      this.handNearSince = this.handNearSince ?? now;
    } else {
      this.handNearSince = null;
      this.graceStartedAt = null;
    }

    return this.evaluateFromTimers(now, {
      ear,
      yaw,
      pitch,
      handNear,
      messageSuffix: "",
    });
  }

  private evaluateFromTimers(
    now: number,
    metrics: {
      ear: number | null;
      yaw: number | null;
      pitch: number | null;
      handNear: boolean;
      messageSuffix: string;
    }
  ): DetectionState {
    const sleepDur = this.eyesClosedSince ? now - this.eyesClosedSince : 0;
    const gazeDur = this.gazeAwaySince ? now - this.gazeAwaySince : 0;
    const handDur = this.handNearSince ? now - this.handNearSince : 0;

    let kind: DistractionKind = "none";
    let alert = false;
    let graceRemaining: number | null = null;
    let message = `Focused${metrics.messageSuffix}`;

    if (sleepDur >= focusSettings.eyes_closed_sec) {
      kind = "sleeping";
      alert = true;
      message = "Eyes closed — stay awake";
      this.graceStartedAt = null;
    } else if (gazeDur >= focusSettings.gaze_away_sec) {
      kind = "gaze_away";
      alert = true;
      message = "Looking away — return focus to screen";
      this.graceStartedAt = null;
    } else if (handDur >= focusSettings.hand_near_face_sec) {
      if (this.graceStartedAt === null) {
        this.graceStartedAt = now;
      }
      const elapsedGrace = now - this.graceStartedAt;
      const remaining = Math.max(0, focusSettings.grace_period_sec - elapsedGrace);
      graceRemaining = remaining;
      if (elapsedGrace >= focusSettings.grace_period_sec) {
        kind = "phone";
        alert = true;
        message = "Phone / hand distraction — put device down";
      } else {
        kind = "phone_grace";
        message = `Phone detected — alert in ${Math.round(remaining)}s if still distracted`;
      }
    }

    return this.snapshot(
      kind,
      alert,
      graceRemaining,
      metrics.ear,
      metrics.yaw,
      metrics.pitch,
      message,
      now
    );
  }

  private snapshot(
    kind: DistractionKind,
    alert_active: boolean,
    grace_remaining_sec: number | null,
    ear: number | null,
    yaw: number | null,
    pitch: number | null,
    message: string,
    timestamp: number
  ): DetectionState {
    return {
      kind,
      alert_active,
      grace_remaining_sec,
      ear,
      yaw,
      pitch,
      message,
      timestamp,
    };
  }
}