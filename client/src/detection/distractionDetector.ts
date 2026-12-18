import type { DetectionState, DistractionKind } from "../types";
import { focusSettings } from "../config/focusSettings";
import {
  phoneHeadDownPose,
  phoneUsePose,
  readingPosture,
  studyWorkPosture,
} from "./poseSignals";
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
  private phoneReleaseSince: number | null = null;
  private noFaceSince: number | null = null;
  private phoneMissStreak = 0;
  private phoneCooldownUntil: number | null = null;

  private gazeLatched = false;
  private alertLatched = false;
  private alertClearSince: number | null = null;
  private stableKind: DistractionKind = "none";
  private stableKindSince = 0;

  private emaEar: number | null = null;
  private emaYaw: number | null = null;
  private emaPitch: number | null = null;
  private lastPhone = false;
  private phoneVotes = 0;

  resetTimers(): void {
    this.gazeAwaySince = null;
    this.eyesClosedSince = null;
    this.phoneSince = null;
    this.phoneReleaseSince = null;
    this.noFaceSince = null;
    this.phoneMissStreak = 0;
    this.phoneCooldownUntil = null;
    this.gazeLatched = false;
    this.alertLatched = false;
    this.alertClearSince = null;
    this.stableKind = "none";
    this.emaEar = null;
    this.emaYaw = null;
    this.emaPitch = null;
    this.lastPhone = false;
    this.phoneVotes = 0;
  }

  private smooth(value: number, prev: number | null): number {
    const a = focusSettings.metric_ema_alpha;
    if (prev === null) return value;
    return a * value + (1 - a) * prev;
  }

  private setStableKind(kind: DistractionKind, now: number, force = false): DistractionKind {
    if (force || kind === this.stableKind) {
      this.stableKind = kind;
      this.stableKindSince = now;
      return kind;
    }
    if (now - this.stableKindSince >= focusSettings.kind_hold_sec) {
      this.stableKind = kind;
      this.stableKindSince = now;
    }
    return this.stableKind;
  }

  private applyAlertLatch(rawAlert: boolean, now: number): boolean {
    if (rawAlert) {
      this.alertLatched = true;
      this.alertClearSince = null;
    } else if (this.alertLatched) {
      this.alertClearSince = this.alertClearSince ?? now;
      if (now - this.alertClearSince >= focusSettings.alert_release_sec) {
        this.alertLatched = false;
        this.alertClearSince = null;
      }
    }
    return this.alertLatched;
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
      if (now - this.noFaceSince < focusSettings.no_face_grace_sec) {
        return this.evaluateFromTimers(now, {
          ear: this.emaEar,
          yaw: this.emaYaw,
          pitch: this.emaPitch,
          mode: "hold",
        });
      }
      this.resetTimers();
      this.stableKind = "no_face";
      return {
        kind: "no_face",
        alert_active: false,
        grace_remaining_sec: null,
        ear: null,
        yaw: null,
        pitch: null,
        message: "No face in frame",
        timestamp: now,
      };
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

    const readingPre = readingPosture(
      yaw,
      pitch,
      false,
      focusSettings.reading_pitch_min,
      focusSettings.reading_pitch_max,
      focusSettings.reading_yaw_max
    );
    const studyingPre =
      !readingPre &&
      studyWorkPosture(
        yaw,
        pitch,
        ear,
        false,
        focusSettings.ear_threshold,
        focusSettings.study_yaw_max,
        focusSettings.study_pitch_min,
        focusSettings.study_pitch_max
      );

    const phoneHands = phoneUsePose(hands, face, frameW, frameH, pitch, yaw);
    const phoneHead = phoneHeadDownPose(
      pitch,
      yaw,
      ear,
      focusSettings.ear_threshold,
      readingPre,
      studyingPre
    );
    const phoneRaw = phoneHands || phoneHead;

    if (phoneRaw) {
      this.phoneMissStreak = 0;
      this.phoneVotes = Math.min(12, this.phoneVotes + 3);
    } else {
      this.phoneMissStreak += 1;
      if (this.phoneMissStreak >= 2) {
        this.phoneVotes = Math.max(0, this.phoneVotes - 1);
        this.phoneMissStreak = 0;
      }
    }

    const phoneActive = this.phoneVotes >= focusSettings.phone_votes_required;

    if (this.lastPhone && !phoneActive) {
      this.phoneCooldownUntil = now + focusSettings.post_phone_cooldown_sec;
      this.gazeAwaySince = null;
      this.gazeLatched = false;
    }
    this.lastPhone = phoneActive;

    const reading = readingPosture(
      yaw,
      pitch,
      phoneActive,
      focusSettings.reading_pitch_min,
      focusSettings.reading_pitch_max,
      focusSettings.reading_yaw_max
    );
    const studying =
      !reading &&
      studyWorkPosture(
        yaw,
        pitch,
        ear,
        phoneActive,
        focusSettings.ear_threshold,
        focusSettings.study_yaw_max,
        focusSettings.study_pitch_min,
        focusSettings.study_pitch_max
      );

    const suppressSideGaze = reading || studying || phoneActive;

    if (!suppressSideGaze && Math.abs(yaw) > focusSettings.gaze_yaw_enter) {
      this.gazeLatched = true;
    } else if (this.gazeLatched && Math.abs(yaw) < focusSettings.gaze_yaw_exit) {
      this.gazeLatched = false;
    }

    const eyesClosed = ear < focusSettings.ear_threshold;
    if (eyesClosed) this.eyesClosedSince = this.eyesClosedSince ?? now;
    else this.eyesClosedSince = null;

    if (this.gazeLatched && !suppressSideGaze) {
      this.gazeAwaySince = this.gazeAwaySince ?? now;
    } else {
      this.gazeAwaySince = null;
    }

    if (phoneActive) {
      this.phoneSince = this.phoneSince ?? now;
      this.phoneReleaseSince = null;
      this.phoneCooldownUntil = null;
    } else if (this.phoneSince) {
      this.phoneReleaseSince = this.phoneReleaseSince ?? now;
      if (now - this.phoneReleaseSince >= focusSettings.phone_release_sec) {
        this.phoneSince = null;
        this.phoneReleaseSince = null;
      }
    }

    return this.evaluateFromTimers(now, {
      ear,
      yaw,
      pitch,
      mode: reading ? "reading" : studying ? "study" : "work",
    });
  }

  private evaluateFromTimers(
    now: number,
    metrics: {
      ear: number | null;
      yaw: number | null;
      pitch: number | null;
      mode: "reading" | "study" | "work" | "hold";
    }
  ): DetectionState {
    const inCooldown =
      this.phoneCooldownUntil != null && now < this.phoneCooldownUntil;

    const sleepDur = this.eyesClosedSince ? now - this.eyesClosedSince : 0;
    const gazeDur = this.gazeAwaySince ? now - this.gazeAwaySince : 0;
    const phoneDur = this.phoneSince ? now - this.phoneSince : 0;
    const phoneLimit = focusSettings.phone_distraction_sec;
    const phoneTracking = this.phoneSince != null;

    let rawKind: DistractionKind = "none";
    let rawAlert = false;
    let graceRemaining: number | null = null;
    let message = "Focused on work";

    if (metrics.mode === "hold") {
      message = "Hold position…";
    } else if (inCooldown) {
      message = "Device away — stabilizing";
    } else if (metrics.mode === "reading") {
      rawKind = "reading";
      message = "Reading — not a distraction";
    } else if (metrics.mode === "study" && sleepDur < focusSettings.eyes_closed_sec) {
      rawKind = "study";
      message = "Studying — monitoring paused";
    } else if (sleepDur >= focusSettings.eyes_closed_sec) {
      rawKind = "sleeping";
      rawAlert = true;
      message = "Eyes closed";
    } else if (gazeDur >= focusSettings.gaze_away_sec) {
      rawKind = "gaze_away";
      rawAlert = true;
      message = "Head turned away from desk";
    } else if (phoneTracking && phoneDur >= focusSettings.phone_confirm_sec) {
      const remaining = Math.max(0, phoneLimit - phoneDur);
      graceRemaining = remaining;
      if (phoneDur >= phoneLimit) {
        rawKind = "phone";
        rawAlert = true;
        message = "Phone / device — FOCUS";
      } else {
        rawKind = "phone_grace";
        message = `Phone detected — ${Math.ceil(remaining)}s until FOCUS`;
      }
    } else if (metrics.mode === "study") {
      rawKind = "study";
      message = "Studying — monitoring paused";
    }

    const nextKind =
      inCooldown && rawKind === "none" ? this.stableKind : rawKind;
    const forceKind =
      rawAlert ||
      rawKind === "phone_grace" ||
      rawKind === "phone";
    const kind = this.setStableKind(nextKind, now, forceKind);
    const alert = this.applyAlertLatch(rawAlert, now);

    return {
      kind: alert && kind === "none" ? "phone" : kind,
      alert_active: alert,
      grace_remaining_sec: graceRemaining,
      phone_tracking: phoneTracking,
      ear: metrics.ear,
      yaw: metrics.yaw,
      pitch: metrics.pitch,
      message,
      timestamp: now,
    };
  }
}