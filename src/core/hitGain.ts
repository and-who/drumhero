/** Gain of the softest stroke, so ghost notes stay audible. */
export const MIN_HIT_GAIN = 0.08;
/** Curve exponent; above 1 spreads the soft end out like an acoustic drum. */
const HIT_GAIN_CURVE = 1.5;
/** Strokes without velocity (keyboard) sound like a medium stroke. */
export const DEFAULT_HIT_GAIN = 0.45;

/** Stroke sound gain 0..1 for a velocity 0..1 (null = no velocity, e.g. keyboard). */
export function hitGain(velocity: number | null): number {
  if (velocity === null) return DEFAULT_HIT_GAIN;
  const v = Math.min(1, Math.max(0, velocity));
  return MIN_HIT_GAIN + (1 - MIN_HIT_GAIN) * v ** HIT_GAIN_CURVE;
}
