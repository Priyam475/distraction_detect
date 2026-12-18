import { useEffect } from "react";

/** Keeps camera inference alive when the tab is in the background (throttled rAF). */
export function useBackgroundDetection(active: boolean) {
  useEffect(() => {
    if (!active) return;

    let wake: WakeLockSentinel | null = null;

    const acquireWake = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") {
          wake = await navigator.wakeLock.request("screen");
        }
      } catch {
        /* unsupported or denied */
      }
    };

    void acquireWake();

    const onVis = () => {
      if (document.visibilityState === "visible") {
        void acquireWake();
      } else {
        wake?.release().catch(() => {});
        wake = null;
      }
    };

    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      wake?.release().catch(() => {});
    };
  }, [active]);
}