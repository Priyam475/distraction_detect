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
    const points = [hand[0], hand[8], hand[5], hand[12]];
    if (points.some(nearEar)) return true;

    for (const pt of points) {
      const x = px(pt);
      const y = py(pt);
      const inFrontBand =
        y > eyeY - 0.06 * frameH && y < chinY + 0.1 * frameH;
      const centered = Math.abs(x - faceCx) < 0.3 * frameW;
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