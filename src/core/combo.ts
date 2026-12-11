import type { Grade } from './model';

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
 * Strength 0..1 of the combo effects at a point of the beat (`beatPhase` 0..1, 0 = on the beat):
 * a steady glow plus a pulse on every beat that decays until the next, both scaled by the level.
 */
export function comboIntensity(c: Combo, beatPhase: number): number {
  if (c.level < EFFECT_THRESHOLD) return 0;
  const level = (c.level - EFFECT_THRESHOLD) / (1 - EFFECT_THRESHOLD);
  const pulse = Math.exp(-5 * Math.max(0, Math.min(1, beatPhase)));
  return level * (0.35 + 0.65 * pulse);
}
