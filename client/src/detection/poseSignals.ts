import type { Landmark } from "./types";

export function phoneUsePose(
  hands: Landmark[][] | undefined,
  face: Landmark[] | undefined,
  frameW: number,
  frameH: number
): boolean {
  if (!face?.length || !hands?.length) return false;

  const px = (lm: Landmark) => lm.x * frameW;
  const py = (lm: Landmark) => lm.y * frameH;

  const cheekL = face[234];
  const cheekR = face[454];
  const faceCx = (px(cheekL) + px(cheekR)) / 2;
  const eyeY = (py(face[33]) + py(face[263])) / 2;
  const chinY = py(face[152]);
  const earLimit = 0.19 * frameW;

  const nearEar = (pt: Landmark) => {
    for (const anchor of [cheekL, cheekR, face[127], face[356]]) {
      if (Math.hypot(px(pt) - px(anchor), py(pt) - py(anchor)) < earLimit) {
        return true;
      }
    }
    return false;
  };

  for (const hand of hands) {
    if (nearEar(hand[0]) || nearEar(hand[8])) return true;

    const thumb = hand[4];
    const index = hand[8];
    const pinchDist = Math.hypot(px(thumb) - px(index), py(thumb) - py(index));
    const pinch = pinchDist < 0.075 * frameW;
    const pinchY = (py(thumb) + py(index)) / 2;
    const pinchX = (px(thumb) + px(index)) / 2;
    const deviceBand =
      pinchY > eyeY - 0.04 * frameH &&
      pinchY < chinY + 0.12 * frameH &&
      Math.abs(pinchX - faceCx) < 0.32 * frameW;

    if (pinch && deviceBand) return true;

    let frontHits = 0;
    for (const idx of [0, 8, 5]) {
      const x = px(hand[idx]);
      const y = py(hand[idx]);
      if (
        y > eyeY - 0.05 * frameH &&
        y < chinY + 0.11 * frameH &&
        Math.abs(x - faceCx) < 0.3 * frameW
      ) {
        frontHits += 1;
      }
    }
    if (frontHits >= 2) return true;
  }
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