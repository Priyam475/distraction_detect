import { useEffect, useRef, useState } from "react";
import type { DetectionState, HistoryPoint } from "../types";

export type FocusStats = {
  sessionStartedAt: number;
  sessionMinutes: number;
  focusedSec: number;
  distractedSec: number;
  readingSec: number;
  focusScore: number;
  alertCount: number;
  phoneAlerts: number;
  gazeAlerts: number;
  sleepAlerts: number;
  longestFocusStreakSec: number;
  currentStreakSec: number;
  lastDistractionLabel: string;
};

const DISTRACTED_KINDS = new Set(["phone", "gaze_away", "sleeping"]);

function emptyStats(): FocusStats {
  const now = Date.now() / 1000;
  return {
    sessionStartedAt: now,
    sessionMinutes: 0,
    focusedSec: 0,
    distractedSec: 0,
    readingSec: 0,
    focusScore: 100,
    alertCount: 0,
    phoneAlerts: 0,
    gazeAlerts: 0,
    sleepAlerts: 0,
    longestFocusStreakSec: 0,
    currentStreakSec: 0,
    lastDistractionLabel: "—",
  };
}

function labelForKind(kind: string): string {
  const map: Record<string, string> = {
    phone: "Phone",
    phone_grace: "Phone (grace)",
    gaze_away: "Gaze away",
    sleeping: "Drowsy",
    reading: "Reading",
    none: "Focused",
    no_face: "No face",
  };
  return map[kind] ?? kind;
}

export function useFocusStats(state: DetectionState, history: HistoryPoint[]) {
  const [stats, setStats] = useState<FocusStats>(() => emptyStats());
  const prev = useRef<{ t: number; kind: string; alert: boolean } | null>(null);
  const streak = useRef(0);
  const longest = useRef(0);

  useEffect(() => {
    const now = state.timestamp;
    const kind = state.kind;
    const alert = state.alert_active;

  if (prev.current) {
      const dt = Math.max(0, Math.min(3, now - prev.current.t));
      const prevKind = prev.current.kind;

      setStats((s) => {
        let focusedSec = s.focusedSec;
        let distractedSec = s.distractedSec;
        let readingSec = s.readingSec;
        let alertCount = s.alertCount;
        let phoneAlerts = s.phoneAlerts;
        let gazeAlerts = s.gazeAlerts;
        let sleepAlerts = s.sleepAlerts;
        let lastDistractionLabel = s.lastDistractionLabel;

        if (prevKind === "reading" || prevKind === "study") readingSec += dt;
        else if (DISTRACTED_KINDS.has(prevKind)) {
          distractedSec += dt;
          lastDistractionLabel = labelForKind(prevKind);
        } else if (prevKind === "none" || prevKind === "phone_grace") {
          focusedSec += dt;
        }

        if (alert && !prev.current!.alert) {
          alertCount += 1;
          if (kind === "phone") phoneAlerts += 1;
          if (kind === "gaze_away") gazeAlerts += 1;
          if (kind === "sleeping") sleepAlerts += 1;
        }

        const tracked = focusedSec + distractedSec + readingSec;
        const focusScore =
          tracked > 0 ? Math.round((focusedSec / tracked) * 100) : 100;

        const sessionMinutes = Math.max(
          1,
          Math.round((now - s.sessionStartedAt) / 60)
        );

        return {
          ...s,
          sessionMinutes,
          focusedSec,
          distractedSec,
          readingSec,
          focusScore,
          alertCount,
          phoneAlerts,
          gazeAlerts,
          sleepAlerts,
          longestFocusStreakSec: longest.current,
          currentStreakSec: streak.current,
          lastDistractionLabel,
        };
      });

      if (DISTRACTED_KINDS.has(kind) || kind === "phone_grace") {
        streak.current = 0;
      } else if (kind === "none" || kind === "reading" || kind === "study") {
        streak.current += dt;
        longest.current = Math.max(longest.current, streak.current);
      }
    }

    prev.current = { t: now, kind, alert };
  }, [state]);

  const timelineAlerts = history.filter((h) => h.alert === 1).length;

  return { stats, timelineAlerts };
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h}h ${rm}m`;
  }
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}