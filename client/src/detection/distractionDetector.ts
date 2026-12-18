import type { DetectionState, DistractionKind } from "../types";
import { focusSettings } from "../config/focusSettings";
import { phoneUsePose, readingPosture } from "./poseSignals";
import type { Landmark } from "./types";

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

export class DistractionDetector {
  private gazeAwaySince: number | null = null;
  private eyesClosedSince: number | null = null;
  private phoneSince: number | null = null;
  private graceStartedAt: number | null = null;
  private noFaceSince: number | null = null;
  private phoneCooldownUntil: number | null = null;

  private emaEar: number | null = null;
  private emaYaw: number | null = null;
  private emaPitch: number | null = null;
  private lastPhone = false;
  private phoneVotes = 0;

  resetTimers(): void {
    this.gazeAwaySince = null;
    this.eyesClosedSince = null;
    this.phoneSince = null;
    this.graceStartedAt = null;
    this.noFaceSince = null;
    this.phoneCooldownUntil = null;
    this.emaEar = null;
    this.emaYaw = null;
    this.emaPitch = null;
    this.lastPhone = false;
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
          reading: false,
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

    const phoneRaw = phoneUsePose(hands, face, frameW, frameH);
    if (phoneRaw) this.phoneVotes = Math.min(4, this.phoneVotes + 1);
    else this.phoneVotes = Math.max(0, this.phoneVotes - 2);
    const phoneActive = this.phoneVotes >= 2;
    const reading = readingPosture(
      yaw,
      pitch,
      phoneActive,
      hands,
      face,
      frameW,
      frameH,
      focusSettings.reading_pitch_min,
      focusSettings.reading_pitch_max,
      focusSettings.reading_yaw_max
    );

    if (this.lastPhone && !phoneActive) {
      this.phoneCooldownUntil = now + focusSettings.post_phone_cooldown_sec;
      this.phoneSince = null;
      this.graceStartedAt = null;
      this.gazeAwaySince = null;
    }
    this.lastPhone = phoneActive;

    const eyesClosed = ear < focusSettings.ear_threshold;
    const gazeAway =
      !reading &&
      !phoneActive &&
      Math.abs(yaw) > focusSettings.gaze_yaw_threshold;

    if (eyesClosed) {
      this.eyesClosedSince = this.eyesClosedSince ?? now;
    } else {
      this.eyesClosedSince = null;
    }

    if (gazeAway) {
      this.gazeAwaySince = this.gazeAwaySince ?? now;
    } else {
      this.gazeAwaySince = null;
    }

    if (phoneActive) {
      this.phoneSince = this.phoneSince ?? now;
      this.phoneCooldownUntil = null;
    } else if (!this.phoneCooldownUntil || now >= this.phoneCooldownUntil) {
      this.phoneSince = null;
      this.graceStartedAt = null;
    }

    return this.evaluateFromTimers(now, {
      ear,
      yaw,
      pitch,
      reading,
      messageSuffix: "",
    });
  }

  private evaluateFromTimers(
    now: number,
    metrics: {
      ear: number | null;
      yaw: number | null;
      pitch: number | null;
      reading: boolean;
      messageSuffix: string;
    }
  ): DetectionState {
    const inCooldown =
      this.phoneCooldownUntil != null && now < this.phoneCooldownUntil;

    const sleepDur = this.eyesClosedSince ? now - this.eyesClosedSince : 0;
    const gazeDur = this.gazeAwaySince ? now - this.gazeAwaySince : 0;
    const phoneDur = this.phoneSince ? now - this.phoneSince : 0;

    let kind: DistractionKind = "none";
    let alert = false;
    let graceRemaining: number | null = null;
    let message = `Focused${metrics.messageSuffix}`;

    if (metrics.reading && !inCooldown && sleepDur < focusSettings.eyes_closed_sec) {
      return this.snapshot(
        "reading",
        false,
        null,
        metrics.ear,
        metrics.yaw,
        metrics.pitch,
        "Reading — alerts paused for book / notes",
        now
      );
    }

    if (inCooldown) {
      return this.snapshot(
        "none",
        false,
        null,
        metrics.ear,
        metrics.yaw,
        metrics.pitch,
        "Phone set down — settling (no false alarm)",
        now
      );
    }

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
    } else if (phoneDur >= focusSettings.phone_confirm_sec) {
      if (this.graceStartedAt === null) {
        this.graceStartedAt = now;
      }
      const elapsedGrace = now - this.graceStartedAt;
      const remaining = Math.max(0, focusSettings.grace_period_sec - elapsedGrace);
      graceRemaining = remaining;
      if (elapsedGrace >= focusSettings.grace_period_sec) {
        kind = "phone";
        alert = true;
        message = "Phone use — put device down and refocus";
      } else {
        kind = "phone_grace";
        message = `Phone detected — FOCUS in ${Math.ceil(remaining)}s if still on device`;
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