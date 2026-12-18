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
  message: "Starting camera…",
  timestamp: Date.now() / 1000,
};

const HISTORY_MAX = 500;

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

      try {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
        const tryGpu = async () => {
          face = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numFaces: 1,
            minFaceDetectionConfidence: 0.4,
            minFacePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
          hands = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minHandPresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
        };
        try {
          await tryGpu();
        } catch {
          face = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numFaces: 1,
            minFaceDetectionConfidence: 0.4,
            minFacePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
          hands = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minHandPresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
        }
      } catch {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            message: "Could not load detection models — check connection",
          }));
        }
        return;
      }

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
            message: "Camera permission denied or unavailable",
          }));
        }
        return;
      }

      const video = videoRef.current;
      if (!video || cancelled) return;
      video.srcObject = stream;
      await video.play();

      if (!cancelled) setConnected(true);

      let lastTs = -1;
      let lastHistoryTs = 0;

      const processOnce = () => {
        if (cancelled || !video.videoWidth) return;

        const nowMs = performance.now();
        if (nowMs - lastTs < 24) return;
        lastTs = nowMs;
        frameCounter += 1;

        const faceRes = face!.detectForVideo(video, nowMs);
        const handRes = hands!.detectForVideo(video, nowMs);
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
              { t: snap.timestamp, alert: snap.alert_active ? 1 : 0, kind: snap.kind },
            ];
            const trimmed = next.length > HISTORY_MAX ? next.slice(-HISTORY_MAX) : next;
            historyRef.current = trimmed;
            publishFocusState(snap, trimmed);
            return trimmed;
          });
        } else {
          publishFocusState(snap, historyRef.current);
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