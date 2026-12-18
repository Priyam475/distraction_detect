import { useEffect, useRef } from "react";

/** Floats the camera into PiP when the tab is hidden so detection can continue. */
export function usePictureInPicture(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  enabled: boolean
) {
  const pipActive = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;

    const onVis = async () => {
      const v = videoRef.current;
      if (!v) return;

      if (document.visibilityState === "hidden") {
        try {
          if (document.pictureInPictureElement !== v) {
            await v.requestPictureInPicture();
            pipActive.current = true;
          }
        } catch {
          /* user gesture / policy */
        }
      } else if (pipActive.current && document.pictureInPictureElement === v) {
        try {
          await document.exitPictureInPicture();
        } catch {
          /* ignore */
        }
        pipActive.current = false;
      }
    };

    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [enabled, videoRef]);
}