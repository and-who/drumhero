import type { Grade, ScheduledNote } from './model';

/**
 * Combo state of a run (combo mode). The level rises with every perfect stroke, sinks a little on
 * a good one and drops hard on a miss or a stroke with the wrong hand. It drives the combo effects.
 */
export interface Combo {
  /** 0..1 */
  level: number;
  /** Perfect strokes in a row. */
  streak: number;
}

/** Change of the level per grade. About 20 perfect strokes in a row fill the meter. */
const LEVEL_DELTA: Record<Grade, number> = { perfect: 0.05, good: -0.03, wrongHand: -0.2, miss: -0.35 };

/** Below this level the effects stay off, so a few lucky strokes do not light the page up. */
const EFFECT_THRESHOLD = 0.1;

export function emptyCombo(): Combo {
  return { level: 0, streak: 0 };
}

export function updateCombo(c: Combo, grade: Grade): Combo {
  return {
    level: Math.max(0, Math.min(1, c.level + LEVEL_DELTA[grade])),
    streak: grade === 'perfect' ? c.streak + 1 : 0,
  };
}

/**
 * Strength 0..1 of the combo effects at a point between two target notes (`notePhase` 0..1,
 * 0 = a note is due): a steady glow plus a pulse on every note that decays until the next, both
 * scaled by the level.
 */
export function comboIntensity(c: Combo, notePhase: number): number {
  if (c.level < EFFECT_THRESHOLD) return 0;
  const level = (c.level - EFFECT_THRESHOLD) / (1 - EFFECT_THRESHOLD);
  const pulse = Math.exp(-5 * Math.max(0, Math.min(1, notePhase)));
  return level * (0.35 + 0.65 * pulse);
}

/**
 * Phase 0..1 of `now` after the last target note that was due (0 = right on it): the elapsed time
 * relative to the gap to the next note, but at most one beat, so a long rest does not stretch the
 * pulse. 1 when no note was due yet.
 */
export function notePhase(notes: readonly ScheduledNote[], now: number): number {
  let prev: ScheduledNote | null = null;
  let next: ScheduledNote | null = null;
  for (const n of notes) {
    if (n.time <= now) {
      if (!prev || n.time > prev.time) prev = n;
    } else if (!next || n.time < next.time) next = n;
  }
  if (!prev) return 1;
  const beat = 60 / prev.bpm;
  const span = next ? Math.min(next.time - prev.time, beat) : beat;
  return Math.min(1, (now - prev.time) / span);
}
