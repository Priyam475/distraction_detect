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
  const earLimit = 0.21 * frameW;

  const nearEar = (pt: Landmark) => {
    for (const anchor of [cheekL, cheekR, face[127], face[356]]) {
      if (Math.hypot(px(pt) - px(anchor), py(pt) - py(anchor)) < earLimit) {
        return true;
      }
    }
    return false;
  };

  for (const hand of hands) {
    const points = [hand[0], hand[8], hand[5], hand[12], hand[4]];
    if (points.some(nearEar)) return true;

    const thumb = hand[4];
    const index = hand[8];
    const pinch =
      Math.hypot(px(thumb) - px(index), py(thumb) - py(index)) < 0.08 * frameW;
    const pinchY = (py(thumb) + py(index)) / 2;
    const pinchX = (px(thumb) + px(index)) / 2;
    const pinchFront =
      pinchY > eyeY - 0.05 * frameH &&
      pinchY < chinY + 0.14 * frameH &&
      Math.abs(pinchX - faceCx) < 0.34 * frameW;
    if (pinch && pinchFront) return true;

    for (const pt of points) {
      const x = px(pt);
      const y = py(pt);
      const inFrontBand =
        y > eyeY - 0.08 * frameH && y < chinY + 0.14 * frameH;
      const centered = Math.abs(x - faceCx) < 0.34 * frameW;
      if (inFrontBand && centered) return true;
    }
  }
  return false;
}

export function readingPosture(
  yaw: number,
  pitch: number,
  phoneActive: boolean,
  hands: Landmark[][] | undefined,
  face: Landmark[] | undefined,
  frameW: number,
  frameH: number,
  pitchMin: number,
  pitchMax: number,
  yawMax: number
): boolean {
  if (phoneActive) return false;
  if (pitch < pitchMin || pitch > pitchMax) return false;
  if (Math.abs(yaw) > yawMax) return false;
  if (face && hands?.length && phoneUsePose(hands, face, frameW, frameH)) return false;
  return true;
}