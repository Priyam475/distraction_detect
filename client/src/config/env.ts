/** API/WebSocket base; empty = same origin (not used in browser-detection mode). */
export const FOCUS_API_ORIGIN =
  import.meta.env.VITE_FOCUS_API_URL?.replace(/\/$/, "") ?? "";

export type FocusMode = "browser" | "server" | "auto";

export const FOCUS_MODE = (import.meta.env.VITE_FOCUS_MODE ?? "auto") as FocusMode;

export function apiUrl(path: string): string {
  const base = FOCUS_API_ORIGIN || "http://127.0.0.1:8765";
  return `${base}${path}`;
}

export function wsUrl(path: string): string {
  const base = FOCUS_API_ORIGIN || "http://127.0.0.1:8765";
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}${path}`;
}