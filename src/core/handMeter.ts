import type { Grade, TimingWindows } from './model';

/**
 * Running timing state of one hand during a run, for the per-hand meter next to the lanes.
 * Both values are smoothed so a single stroke moves the meter without making it jumpy.
 */
export interface HandMeter {
  /** Smoothed signed offset in ms (negative = early). */
  offsetMs: number;
  /** Smoothed quality 0..1 of the recent strokes (perfect pulls it to 1, misses to 0). */
  quality: number;
  /**
   * Latest judgement: grade, when it was seen (clock time s) and its raw offset (null for a miss
   * without a stroke or a wrong hand); null before the first one.
   */
  last: { grade: Grade; at: number; offsetMs: number | null } | null;
}

/** Weight of the newest stroke in the smoothed values. */
const OFFSET_SMOOTHING = 0.65;
const QUALITY_SMOOTHING = 0.35;
const QUALITY_TARGET: Record<Grade, number> = { perfect: 1, good: 0.5, wrongHand: 0.15, miss: 0 };

export function emptyHandMeter(): HandMeter {
  return { offsetMs: 0, quality: 1, last: null };
}

/** Folds one judgement of this hand into the meter. A miss without a stroke keeps the offset. */
export function updateHandMeter(m: HandMeter, grade: Grade, offsetMs: number | null, at: number): HandMeter {
  return {
    offsetMs: offsetMs === null ? m.offsetMs : m.offsetMs + OFFSET_SMOOTHING * (offsetMs - m.offsetMs),
    quality: m.quality + QUALITY_SMOOTHING * (QUALITY_TARGET[grade] - m.quality),
    last: { grade, at, offsetMs },
  };
}

/**
 * How good the hand is right now, 0..1: 1 inside the perfect window with only perfect strokes,
 * falling with the distance from the perfect window (0 at the miss window) and with the quality.
 */
export function handMeterScore(m: HandMeter, windows: TimingWindows): number {
  const beyond = Math.max(0, Math.abs(m.offsetMs) - windows.perfectMs);
  const timing = 1 - Math.min(1, beyond / Math.max(1, windows.missMs - windows.perfectMs));
  return timing * m.quality;
}
