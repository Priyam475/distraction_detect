import { focusSettings } from "../config/focusSettings";

let ctx: AudioContext | null = null;
let sirenTimer: ReturnType<typeof setInterval> | null = null;

function getCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Short dual-tone alarm burst (works in dashboard and overlay windows). */
export function playAlertBurst(): void {
  try {
    const audio = getCtx();
    const now = audio.currentTime;
    const gain = audio.createGain();
    gain.gain.value = 0.35;
    gain.connect(audio.destination);

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = audio.createOscillator();
      osc.type = "square";
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(now + start);
      osc.stop(now + start + duration);
    };

    playTone(880, 0, 0.12);
    playTone(660, 0.14, 0.12);
    playTone(880, 0.28, 0.14);
    playTone(660, 0.44, 0.14);
  } catch {
    /* ignore */
  }
}

export function startAlertSiren(): void {
  stopAlertSiren();
  playAlertBurst();
  sirenTimer = setInterval(playAlertBurst, focusSettings.siren_interval_ms);
}

export function stopAlertSiren(): void {
  if (sirenTimer) {
    clearInterval(sirenTimer);
    sirenTimer = null;
  }
}