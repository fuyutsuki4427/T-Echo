export const MIN_PLAYBACK_RATE = 0.6;
export const MAX_PLAYBACK_RATE = 1.25;
export const PLAYBACK_RATE_STEP = 0.05;
export const DEFAULT_PLAYBACK_RATE = 1.0;

export const SPEED_PRESETS = [0.7, 0.8, 0.9, 1.0, 1.2] as const;

/**
 * Clamp and snap any persisted or user-supplied playback rate to [0.6, 1.25]
 * in 0.05 increments, preventing stale 1.5x/2.0x values or floating-point drift.
 */
export function clampPlaybackRate(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_PLAYBACK_RATE;
  const clamped = Math.min(MAX_PLAYBACK_RATE, Math.max(MIN_PLAYBACK_RATE, num));
  return Math.round(clamped * 20) / 20;
}

export function stepPlaybackRate(current: number, deltaSteps: -1 | 1): number {
  return clampPlaybackRate(current + deltaSteps * PLAYBACK_RATE_STEP);
}

export function formatPlaybackRate(rate: number): string {
  const normalized = clampPlaybackRate(rate);
  return `${normalized
    .toFixed(normalized % 1 === 0 ? 1 : 2)
    .replace(/(\.\d)0$/, "$1")}x`;
}
