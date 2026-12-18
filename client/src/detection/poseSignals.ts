import type { Landmark } from "./types";

function handInDeviceZone(
  hand: Landmark[],
  faceCx: number,
  eyeY: number,
  chinY: number,
  frameW: number,
  frameH: number,
  widen = false
): boolean {
  const px = (lm: Landmark) => lm.x * frameW;
  const py = (lm: Landmark) => lm.y * frameH;
  const yMax = chinY + (widen ? 0.42 : 0.14) * frameH;
  const xLimit = (widen ? 0.5 : 0.32) * frameW;
  const yMin = eyeY - (widen ? 0.14 : 0.05) * frameH;

  for (const idx of [0, 5, 8, 9, 12]) {
    const x = px(hand[idx]);
    const y = py(hand[idx]);
    if (y > yMin && y < yMax && Math.abs(x - faceCx) < xLimit) return true;
  }
  return false;
}

export function phoneUsePose(
  hands: Landmark[][] | undefined,
  face: Landmark[] | undefined,
  frameW: number,
  frameH: number,
  pitch = 0,
  yaw = 0
): boolean {
  if (!face?.length || !hands?.length) return false;

  const px = (lm: Landmark) => lm.x * frameW;
  const py = (lm: Landmark) => lm.y * frameH;

  const cheekL = face[234];
  const cheekR = face[454];
  const faceCx = (px(cheekL) + px(cheekR)) / 2;
  const eyeY = (py(face[33]) + py(face[263])) / 2;
  const chinY = py(face[152]);
  const earLimit = 0.24 * frameW;

  const nearEar = (pt: Landmark) => {
    for (const anchor of [cheekL, cheekR, face[127], face[356]]) {
      if (Math.hypot(px(pt) - px(anchor), py(pt) - py(anchor)) < earLimit) {
        return true;
      }
    }
    return false;
  };

  let zoneHits = 0;
  for (const hand of hands) {
    if (nearEar(hand[0]) || nearEar(hand[8])) return true;

    const thumb = hand[4];
    const index = hand[8];
    const pinchDist = Math.hypot(px(thumb) - px(index), py(thumb) - py(index));
    const pinch = pinchDist < 0.09 * frameW;
    const pinchY = (py(thumb) + py(index)) / 2;
    const pinchX = (px(thumb) + px(index)) / 2;
    const deviceBand =
      pinchY > eyeY - 0.06 * frameH &&
      pinchY < chinY + 0.16 * frameH &&
      Math.abs(pinchX - faceCx) < 0.38 * frameW;
    if (pinch && deviceBand) return true;

    if (handInDeviceZone(hand, faceCx, eyeY, chinY, frameW, frameH, false)) {
      zoneHits += 1;
    }
    if (handInDeviceZone(hand, faceCx, eyeY, chinY, frameW, frameH, true)) {
      zoneHits += 1;
    }
  }

  if (zoneHits >= 2) return true;

  const handsInWide = hands.filter((h) =>
    handInDeviceZone(h, faceCx, eyeY, chinY, frameW, frameH, true)
  ).length;

  if (handsInWide >= 2 && Math.abs(yaw) < 42) return true;

  if (
    handsInWide >= 1 &&
    pitch > 15 &&
    pitch < 88 &&
    Math.abs(yaw) < 38
  ) {
    return true;
  }

  if (hands.length >= 2 && pitch > 20 && Math.abs(yaw) < 40) {
    const lowHands = hands.filter((h) => py(h[0]) > eyeY - 0.05 * frameH).length;
    if (lowHands >= 2) return true;
  }

  return false;
}

/** Phone-like head tilt when hands are hidden behind the device. */
export function phoneHeadDownPose(
  pitch: number,
  yaw: number,
  ear: number,
  earMin: number,
  reading: boolean,
  studying: boolean
): boolean {
  if (reading || studying) return false;
  if (ear < earMin) return false;
  if (Math.abs(yaw) > 38) return false;
  if (pitch >= 38 && pitch <= 72) return true;
  return false;
}

export function readingPosture(
  yaw: number,
  pitch: number,
  phoneActive: boolean,
  pitchMin: number,
  pitchMax: number,
  yawMax: number
): boolean {
  if (phoneActive) return false;
  if (pitch < pitchMin || pitch > pitchMax) return false;
  return Math.abs(yaw) <= yawMax;
}

export function studyWorkPosture(
  yaw: number,
  pitch: number,
  ear: number,
  phoneActive: boolean,
  earMin: number,
  yawMax: number,
  pitchMin: number,
  pitchMax: number
): boolean {
  if (phoneActive) return false;
  if (ear < earMin) return false;
  if (Math.abs(yaw) > yawMax) return false;
  if (pitch < pitchMin || pitch > pitchMax) return false;
  return true;
}