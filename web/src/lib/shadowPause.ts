import type { ShadowPauseMode } from "../types";

export const MIN_SHADOW_PAUSE_SEC = 0.5;
export const MAX_SHADOW_PAUSE_SEC = 15.0;
export const SHADOW_PAUSE_STEP_SEC = 0.5;
export const DEFAULT_SHADOW_PAUSE_SEC = 3.0;

export const SHADOW_PAUSE_CUSTOM_PRESETS = [1.0, 2.0, 3.0, 5.0, 8.0] as const;

export const SHORT_SHADOW_PAUSE_MS = 1500;
export const LONG_SHADOW_PAUSE_MS = 4000;
export const MATCH_SHADOW_MIN_MS = 1400;
export const MATCH_SHADOW_MAX_MS = 6000;

/**
 * Clamp and snap any persisted or user-supplied custom shadowing pause
 * duration to [0.5, 15.0] seconds in 0.5s increments.
 */
export function clampShadowPauseSec(raw: unknown): number {
  let num: number;
  if (typeof raw === "number") {
    num = raw;
  } else if (typeof raw === "string" && raw.trim() !== "") {
    num = Number(raw);
  } else {
    return DEFAULT_SHADOW_PAUSE_SEC;
  }
  if (!Number.isFinite(num)) return DEFAULT_SHADOW_PAUSE_SEC;
  const clamped = Math.min(MAX_SHADOW_PAUSE_SEC, Math.max(MIN_SHADOW_PAUSE_SEC, num));
  return Math.round(clamped * 2) / 2;
}

export function stepShadowPauseSec(current: number, deltaSteps: -1 | 1): number {
  return clampShadowPauseSec(current + deltaSteps * SHADOW_PAUSE_STEP_SEC);
}

export function formatShadowPauseSec(sec: number): string {
  const normalized = clampShadowPauseSec(sec);
  return `${Number.isInteger(normalized) ? normalized.toFixed(0) : normalized.toFixed(1)}s`;
}

export function formatShadowPauseSummary(
  mode: ShadowPauseMode,
  customSec: number
): string {
  if (mode === "short") return "1.5s 短停";
  if (mode === "long") return "4s 长停";
  if (mode === "custom") return `自定义 ${formatShadowPauseSec(customSec)}`;
  return "与句等长";
}

/**
 * Compute how long (ms) to pause after a sentence finishes in shadowing mode.
 */
export function computeShadowPauseMs(
  sentenceDurationMs: number,
  pauseMode: ShadowPauseMode,
  customPauseSec: number,
  playbackRate: number
): number {
  if (pauseMode === "short") return SHORT_SHADOW_PAUSE_MS;
  if (pauseMode === "long") return LONG_SHADOW_PAUSE_MS;
  if (pauseMode === "custom") {
    return Math.round(clampShadowPauseSec(customPauseSec) * 1000);
  }
  const rawDuration = Math.max(800, sentenceDurationMs);
  const scaled = Math.round(rawDuration / Math.max(0.6, playbackRate));
  return Math.max(MATCH_SHADOW_MIN_MS, Math.min(MATCH_SHADOW_MAX_MS, scaled));
}
