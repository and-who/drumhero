import type { Grade, ProfileId, ScheduledNote } from './model';

/**
 * Combo state of a run (combo mode). The level rises with every perfect stroke, sinks a little on
 * a good one and drops hard on a miss. It drives the combo effects.
 */
export interface Combo {
  /** 0..1 */
  level: number;
  /** Perfect strokes in a row. */
  streak: number;
  /** Longest streak of the run so far (max combo). */
  maxStreak: number;
}

/** Change of the level per grade. About 20 perfect strokes in a row fill the meter. */
const LEVEL_DELTA: Record<Grade, number> = { perfect: 0.05, good: -0.03, miss: -0.35 };

/** Below this level the effects stay off, so a few lucky strokes do not light the page up. */
const EFFECT_THRESHOLD = 0.1;

export function emptyCombo(): Combo {
  return { level: 0, streak: 0, maxStreak: 0 };
}

export function updateCombo(c: Combo, grade: Grade): Combo {
  const streak = grade === 'perfect' ? c.streak + 1 : 0;
  return {
    level: Math.max(0, Math.min(1, c.level + LEVEL_DELTA[grade])),
    streak,
    maxStreak: Math.max(c.maxStreak, streak),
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

/** Streak at which the streak effect reaches about 63 % of its strength; it keeps growing above. */
const STREAK_HEAT_SCALE = 24;
/** Time constants (s) of the shown heat: it follows a rising streak quickly and fades out after a break. */
const HEAT_RISE_SEC = 0.12;
const HEAT_FALL_SEC = 0.5;

/**
 * Strength 0..1 of the effect on the combo label and the in-a-row number: 0 without a streak, growing
 * with every perfect stroke in a row and approaching 1 on long streaks. A break drops it to 0 again.
 */
export function streakHeat(streak: number): number {
  return streak <= 0 ? 0 : 1 - Math.exp(-streak / STREAK_HEAT_SCALE);
}

/** The shown heat after `dt` seconds moving toward `target`: fast up, slower down, so a break fades out instead of cutting off. */
export function approachHeat(current: number, target: number, dt: number): number {
  const tau = target > current ? HEAT_RISE_SEC : HEAT_FALL_SEC;
  return target + (current - target) * Math.exp(-Math.max(0, dt) / tau);
}

/** Perfect strokes in a row above which the falling notes get extra effects (trail, shimmer, sparks). */
export const NOTE_FX_STREAK = 10;
/** Strength the note effects start with, so the step over the threshold is visible. */
const NOTE_FX_BASE = 0.35;
/** Further perfect strokes over which the note effects grow to full strength. */
const NOTE_FX_RAMP = 30;

/**
 * Strength 0..1 of the extra effects on the falling notes: 0 up to `NOTE_FX_STREAK` perfect strokes
 * in a row, then a clear start that grows to 1 over the next `NOTE_FX_RAMP` strokes. A break drops it to 0.
 */
export function noteStreakFx(streak: number): number {
  if (streak <= NOTE_FX_STREAK) return 0;
  return NOTE_FX_BASE + (1 - NOTE_FX_BASE) * Math.min(1, (streak - NOTE_FX_STREAK) / NOTE_FX_RAMP);
}

/** Reverb send at full combo; the stroke stays clearly in front of its tail. */
const MAX_REVERB = 0.6;

/**
 * Reverb send 0..1 of the stroke sound in combo mode: off below the effect threshold, then growing
 * with the level up to `MAX_REVERB` at a full meter. A miss drops the level and with it the reverb.
 */
export function comboReverb(c: Combo): number {
  if (c.level < EFFECT_THRESHOLD) return 0;
  return (MAX_REVERB * (c.level - EFFECT_THRESHOLD)) / (1 - EFFECT_THRESHOLD);
}

/**
 * Volume factor 0..1 of click and preview in a challenge run with combo: on the expert profile the
 * guide sounds fade out as the meter fills and are silent at a full meter, so the player has to hold
 * the time alone. The other profiles keep them at full volume.
 */
export function comboGuideVolume(c: Combo, profile: ProfileId): number {
  return profile === 'expert' ? 1 - c.level : 1;
}

/** Combo level at which each drone voice starts to fade in (root, fifth, octave, shimmer). */
const DRONE_VOICE_STARTS = [0.1, 0.35, 0.6, 0.85];
/** Level range over which a voice fades in fully. */
const DRONE_VOICE_FADE = 0.15;

/** Second stage: a plucked tone on the fifth (its sound depends on the theme) joins the drone from this level on. */
const PLUCK_START = 0.7;

/** Third stage: a held major third (its sound depends on the theme) joins once the meter was full this many bars. */
export const THIRD_STAGE_BARS = 2;

/** Send of the strokes into the 16th ping-pong echo: only at a full meter, and very quiet. */
const ECHO_SEND = 0.12;

/** True at a full meter (the level adds up in steps, so it is compared with a little slack). */
export function isComboFull(c: Combo): boolean {
  return c.level >= 1 - 1e-9;
}

/**
 * Bars the meter has been full in a row, updated by `elapsedBars` of playing; any drop resets it.
 * Drives the third stage.
 */
export function updateFullBars(fullBars: number, c: Combo, elapsedBars: number): number {
  return isComboFull(c) ? fullBars + Math.max(0, elapsedBars) : 0;
}

/**
 * Combo drone: gain 0..1 per voice (see `DRONE_VOICE_STARTS`), how far its filter is open (0..1),
 * the level 0..1 of the plucked tone on top (second stage) and of the held third (third stage).
 */
export interface ComboDrone {
  voices: number[];
  brightness: number;
  pluck: number;
  third: number;
}

/**
 * The drone under a run in combo mode: the voices of a chord join one by one as the combo rises
 * (root first, a high shimmer only near a full meter) and the sound gets brighter. In the second
 * stage a plucked tone joins on top, in the third (after `THIRD_STAGE_BARS` bars at a full meter,
 * see `updateFullBars`) a held major third. A miss drops the level and with it voices again.
 */
export function comboDrone(c: Combo, fullBars = 0): ComboDrone {
  const fadeIn = (start: number) => Math.max(0, Math.min(1, (c.level - start) / DRONE_VOICE_FADE));
  return {
    voices: DRONE_VOICE_STARTS.map(fadeIn),
    brightness: c.level < EFFECT_THRESHOLD ? 0 : (c.level - EFFECT_THRESHOLD) / (1 - EFFECT_THRESHOLD),
    pluck: fadeIn(PLUCK_START),
    third: isComboFull(c) && fullBars >= THIRD_STAGE_BARS ? 1 : 0,
  };
}

/** Send 0..1 of a stroke into the 16th ping-pong echo: a subtle echo only at a full meter. */
export function comboEcho(c: Combo): number {
  return isComboFull(c) ? ECHO_SEND : 0;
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
