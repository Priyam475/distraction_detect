import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { OverlayView } from "./components/OverlayView";
import "./styles/global.css";

const hash = window.location.hash;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {hash === "#/overlay" ? <OverlayView /> : <App />}
  </React.StrictMode>
);