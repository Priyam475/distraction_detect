import { CameraMirror } from "./CameraMirror";
import "./MirrorWindow.css";

/** Quarter-screen always-on-top mirror (Electron #/mirror). */
export function MirrorWindow() {
  return (
    <div className="mirror-window-root">
      <CameraMirror compact />
    </div>
  );
}