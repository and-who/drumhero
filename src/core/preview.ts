// Preview playback of a pattern or song outside of runs: where it starts on the clock, where it is,
// and which strokes a note sounds as. Pure TypeScript: no React, no browser APIs.
import type { Hand, Pattern, ScheduledNote } from './model';

/** Seconds between pressing play and the first sound, so the first strokes are not late. */
export const PREVIEW_LEAD_SEC = 0.1;

/** Grace strokes sound this long before their main note, the drag's first one twice as long. */
export const GRACE_OFFSET_SEC = 0.03;

const EPS = 1e-9;

export interface PreviewStroke {
  time: number;
  hand: Hand;
  /** 0..1 */
  gain: number;
}

/** Strokes a note sounds as: grace strokes (quiet) before the main stroke, accents louder. */
export function previewStrokes(note: ScheduledNote): PreviewStroke[] {
  const out: PreviewStroke[] = [];
  if (note.grace) {
    const count = note.grace.type === 'drag' ? 2 : 1;
    for (let i = count; i > 0; i--) out.push({ time: note.time - i * GRACE_OFFSET_SEC, hand: note.grace.hand, gain: 0.3 });
  }
  out.push({ time: note.time, hand: note.hand, gain: note.accent ? 1 : 0.55 });
  return out;
}

function beatsPerBar(pattern: Pattern): number {
  return (pattern.timeSignature[0] * 4) / pattern.timeSignature[1];
}

/**
 * Sequencer start time (its count-in bar) so that beat `fromBeat` of the pattern sounds
 * PREVIEW_LEAD_SEC after `now`. The count-in and everything before `fromBeat` lie in the past.
 */
export function previewStartTime(now: number, pattern: Pattern, bpm: number, fromBeat: number): number {
  return now + PREVIEW_LEAD_SEC - ((beatsPerBar(pattern) + fromBeat) * 60) / bpm;
}

/** Position in beats within the pattern cycle at clock time `time`; null before the first bar. */
export function previewBeat(time: number, firstBarTime: number, pattern: Pattern, bpm: number): number | null {
  if (time < firstBarTime) return null;
  const beat = ((time - firstBarTime) * bpm) / 60;
  return beat % pattern.lengthBeats;
}

/** Grid step (one cell of the sticking grid) at `beat`. */
export function stepAt(pattern: Pattern, beat: number): number {
  return Math.floor(beat * pattern.subdivision + EPS);
}

/** 0-based part of a composed song at `beat` (solos included); 0 for a plain pattern. */
export function partAt(pattern: Pattern, beat: number): number {
  let part = -1;
  for (const s of pattern.sections ?? []) {
    if (s.at > beat + EPS) break;
    if (s.repeat === 0) part++;
  }
  return Math.max(0, part);
}
