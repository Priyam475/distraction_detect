import { useEffect, useRef, useState } from "react";
import {
  FaceLandmarker,
  HandLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";
import { startAlertSiren, stopAlertSiren } from "../utils/alertSound";
import { DistractionDetector } from "../detection/distractionDetector";
import {
  FACE_MODEL_URL,
  HAND_MODEL_URL,
  MEDIAPIPE_WASM,
} from "../config/focusSettings";
import type { DetectionState, HistoryPoint } from "../types";
import { publishFocusState } from "./useFocusBroadcast";

const defaultState: DetectionState = {
  kind: "none",
  alert_active: false,
  grace_remaining_sec: null,
  ear: null,
  yaw: null,
  pitch: null,
  message: "Loading detection models…",
  timestamp: Date.now() / 1000,
};

const HISTORY_MAX = 500;

async function waitForVideo(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  ms = 8000
): Promise<HTMLVideoElement | null> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (videoRef.current) return videoRef.current;
    await new Promise((r) => setTimeout(r, 80));
  }
  return null;
}

export function useBrowserFocus(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<DetectionState>(defaultState);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const alertWasActive = useRef(false);
  const detectorRef = useRef<DistractionDetector | null>(null);
  const historyRef = useRef<HistoryPoint[]>([]);
  const rafRef = useRef<number>(0);
  const bgIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const visHandlerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let face: FaceLandmarker | null = null;
    let hands: HandLandmarker | null = null;

    const run = async () => {
      detectorRef.current = new DistractionDetector();
      setState((s) => ({ ...s, message: "Loading AI models…" }));

      try {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
        const makeLandmarkers = async (delegate: "GPU" | "CPU") => {
          face = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
            runningMode: "VIDEO",
            numFaces: 1,
            minFaceDetectionConfidence: 0.4,
            minFacePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
          hands = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.35,
            minHandPresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          });
        };
        try {
          await makeLandmarkers("GPU");
        } catch {
          await makeLandmarkers("CPU");
        }
      } catch {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            message: "Could not load detection models — refresh and try again",
          }));
        }
        return;
      }

      if (cancelled) return;
      setState((s) => ({ ...s, message: "Requesting camera…" }));

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: "user",
          },
          audio: false,
        });
      } catch {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            kind: "no_face",
            message: "Allow camera permission in the browser bar",
          }));
        }
        return;
      }

      const video = await waitForVideo(videoRef);
      if (!video || cancelled) {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            message: "Camera element not ready — refresh page",
          }));
        }
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      video.srcObject = stream;
      video.muted = true;
      try {
        await video.play();
      } catch {
        /* autoplay policies */
      }

      const waitDims = async () => {
        for (let i = 0; i < 80; i++) {
          if (video.videoWidth > 0) return;
          await new Promise((r) => setTimeout(r, 50));
        }
      };
      await waitDims();

      if (cancelled) return;
      setConnected(true);
      setState((s) => ({ ...s, message: "Focused on work" }));

      let lastTs = -1;
      let lastHistoryTs = 0;

      const processOnce = () => {
        if (cancelled || !video.videoWidth || !face || !hands) return;

        try {
          const nowMs = performance.now();
          if (nowMs - lastTs < 24) return;
          lastTs = nowMs;

          const faceRes = face.detectForVideo(video, nowMs);
          const handRes = hands.detectForVideo(video, nowMs);
          const faceLms = faceRes.faceLandmarks?.[0];
          const handLms = handRes.handLandmarks ?? undefined;

          const snap = detectorRef.current!.processFrame(
            faceLms,
            handLms,
            video.videoWidth,
            video.videoHeight
          );

          setState(snap);
          if (snap.timestamp - lastHistoryTs >= 0.45) {
            lastHistoryTs = snap.timestamp;
            setHistory((prev) => {
              const next = [
                ...prev,
                {
                  t: snap.timestamp,
                  alert: snap.alert_active ? 1 : 0,
                  kind: snap.kind,
                },
              ];
              const trimmed =
                next.length > HISTORY_MAX ? next.slice(-HISTORY_MAX) : next;
              historyRef.current = trimmed;
              publishFocusState(snap, trimmed);
              return trimmed;
            });
          } else {
            publishFocusState(snap, historyRef.current);
          }
        } catch (err) {
          console.error("Focus detection frame error", err);
        }
      };

      const loopRaf = () => {
        processOnce();
        if (!cancelled && !document.hidden) {
          rafRef.current = requestAnimationFrame(loopRaf);
        }
      };

      const startBg = () => {
        if (bgIntervalRef.current) return;
        bgIntervalRef.current = setInterval(processOnce, 140);
      };

      const stopBg = () => {
        if (bgIntervalRef.current) {
          clearInterval(bgIntervalRef.current);
          bgIntervalRef.current = null;
        }
      };

      visHandlerRef.current = () => {
        if (document.hidden) {
          cancelAnimationFrame(rafRef.current);
          startBg();
        } else {
          stopBg();
          rafRef.current = requestAnimationFrame(loopRaf);
        }
      };

      document.addEventListener("visibilitychange", visHandlerRef.current);
      if (document.hidden) startBg();
      else rafRef.current = requestAnimationFrame(loopRaf);
    };

    void run();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      if (bgIntervalRef.current) clearInterval(bgIntervalRef.current);
      if (visHandlerRef.current) {
        document.removeEventListener("visibilitychange", visHandlerRef.current);
      }
      stream?.getTracks().forEach((t) => t.stop());
      face?.close();
      hands?.close();
      if (videoRef.current) videoRef.current.srcObject = null;
      setConnected(false);
    };
  }, [videoRef]);

  useEffect(() => {
    if (state.alert_active && !alertWasActive.current) {
      startAlertSiren();
      window.focusGuard?.showAlertOverlay();
    }
    if (!state.alert_active && alertWasActive.current) {
      stopAlertSiren();
      window.focusGuard?.hideAlertOverlay();
    }
    alertWasActive.current = state.alert_active;
  }, [state.alert_active]);

  return { connected, state, history, mode: "browser" as const };
}