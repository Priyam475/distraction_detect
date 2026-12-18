import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { MirrorWindow } from "./components/MirrorWindow";
import { OverlayView } from "./components/OverlayView";
import { FocusProvider } from "./context/FocusContext";
import "./styles/global.css";

const hash = window.location.hash.replace(/^#/, "");

function Root() {
  if (hash === "/overlay") return <OverlayView />;
  if (hash === "/mirror") return <MirrorWindow />;
  return <App />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <FocusProvider>
      <Root />
    </FocusProvider>
  </React.StrictMode>
);