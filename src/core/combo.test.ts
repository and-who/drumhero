import { describe, expect, it } from 'vitest';
import {
  approachHeat,
  comboDrone,
  comboEcho,
  comboGuideVolume,
  comboIntensity,
  comboReverb,
  emptyCombo,
  NOTE_FX_STREAK,
  noteStreakFx,
  notePhase,
  streakHeat,
  updateCombo,
  updateFullBars,
  type Combo,
} from './combo';
import type { Grade, ScheduledNote } from './model';

const play = (grades: Grade[], from: Combo = emptyCombo()) => grades.reduce(updateCombo, from);

describe('combo', () => {
  it('starts empty and without effects', () => {
    expect(emptyCombo()).toEqual({ level: 0, streak: 0, maxStreak: 0 });
    expect(comboIntensity(emptyCombo(), 0)).toBe(0);
  });

  it('rises with perfect strokes up to full', () => {
    const c = play(Array(10).fill('perfect'));
    expect(c.level).toBeCloseTo(0.5);
    expect(c.streak).toBe(10);
    expect(play(Array(40).fill('perfect')).level).toBe(1);
  });

  it('sinks a little on a good stroke and resets the streak', () => {
    const before = play(Array(10).fill('perfect'));
    const after = updateCombo(before, 'good');
    expect(after.level).toBeLessThan(before.level);
    expect(after.level).toBeGreaterThan(before.level - 0.05);
    expect(after.streak).toBe(0);
  });

  it('keeps the longest streak of the run as max combo', () => {
    const c = play(['perfect', 'perfect', 'perfect', 'miss', 'perfect', 'good', 'perfect', 'perfect']);
    expect(c.streak).toBe(2);
    expect(c.maxStreak).toBe(3);
  });

  it('heats the streak effect up with the streak and drops it on a break', () => {
    expect(streakHeat(0)).toBe(0);
    expect(streakHeat(1)).toBeGreaterThan(0);
    expect(streakHeat(10)).toBeGreaterThan(streakHeat(5));
    expect(streakHeat(200)).toBeLessThanOrEqual(1);
    expect(streakHeat(200)).toBeGreaterThan(0.99);
  });

  it('lights the falling notes up only above the streak threshold', () => {
    expect(noteStreakFx(0)).toBe(0);
    expect(noteStreakFx(NOTE_FX_STREAK)).toBe(0);
    expect(noteStreakFx(NOTE_FX_STREAK + 1)).toBeGreaterThan(0.3);
    expect(noteStreakFx(NOTE_FX_STREAK + 20)).toBeGreaterThan(noteStreakFx(NOTE_FX_STREAK + 1));
    expect(noteStreakFx(500)).toBe(1);
  });

  it('shows the heat rising fast and fading out slower', () => {
    const up = approachHeat(0, 1, 0.1);
    const down = 1 - approachHeat(1, 0, 0.1);
    expect(up).toBeGreaterThan(down);
    expect(approachHeat(1, 0, 5)).toBeLessThan(0.001);
    expect(approachHeat(0.4, 0.4, 1)).toBeCloseTo(0.4);
  });

  it('drops hard on a miss, but never below 0', () => {
    const full = play(Array(20).fill('perfect'));
    expect(updateCombo(full, 'miss').level).toBeCloseTo(0.65);
    expect(play(['miss', 'miss'], full).level).toBeCloseTo(0.3);
    expect(updateCombo(emptyCombo(), 'miss').level).toBe(0);
  });

  it('fades the guide sounds out as the meter fills on expert, silent at full', () => {
    expect(comboGuideVolume(emptyCombo(), 'expert')).toBe(1);
    expect(comboGuideVolume(play(Array(10).fill('perfect')), 'expert')).toBeCloseTo(0.5);
    expect(comboGuideVolume(play(Array(20).fill('perfect')), 'expert')).toBe(0);
    expect(comboGuideVolume(updateCombo(play(Array(20).fill('perfect')), 'miss'), 'expert')).toBeCloseTo(0.35);
  });

  it('keeps the guide sounds at full volume below the expert profile', () => {
    const full = play(Array(20).fill('perfect'));
    expect(comboGuideVolume(full, 'beginner')).toBe(1);
    expect(comboGuideVolume(full, 'intermediate')).toBe(1);
  });

  it('scales the effects with the level and pulses on the note', () => {
    const half = play(Array(10).fill('perfect'));
    const full = play(Array(20).fill('perfect'));
    expect(comboIntensity(full, 0)).toBeCloseTo(1);
    expect(comboIntensity(half, 0)).toBeLessThan(comboIntensity(full, 0));
    expect(comboIntensity(full, 0.5)).toBeLessThan(comboIntensity(full, 0));
    expect(comboIntensity(full, 0.99)).toBeGreaterThan(0.3);
    // A couple of perfect strokes are not enough to start the effects.
    expect(comboIntensity(play(['perfect']), 0)).toBe(0);
  });

  it('measures the phase from the last due note to the next, at most one beat', () => {
    const note = (index: number, time: number): ScheduledNote => ({ index, time, hand: 'R', accent: false, bar: 0, bpm: 60 });
    const sixteenths = [note(0, 1), note(1, 1.25), note(2, 1.5)];
    expect(notePhase(sixteenths, 0.9)).toBe(1);
    expect(notePhase(sixteenths, 1)).toBe(0);
    expect(notePhase(sixteenths, 1.125)).toBeCloseTo(0.5);
    expect(notePhase(sixteenths, 1.25)).toBe(0);
    // A rest of four beats: the pulse decays within one beat (60 BPM = 1 s).
    const rest = [note(0, 1), note(1, 5)];
    expect(notePhase(rest, 1.5)).toBeCloseTo(0.5);
    expect(notePhase(rest, 3)).toBe(1);
  });
});

describe('comboReverb', () => {
  it('stays dry below the effect threshold', () => {
    expect(comboReverb(emptyCombo())).toBe(0);
    expect(comboReverb({ level: 0.05, streak: 1, maxStreak: 0 })).toBe(0);
  });

  it('grows with the level up to its maximum at a full meter', () => {
    const half = comboReverb({ level: 0.5, streak: 10, maxStreak: 0 });
    const full = comboReverb({ level: 1, streak: 20, maxStreak: 0 });
    expect(half).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(half);
    expect(full).toBeCloseTo(0.6);
  });

  it('drops with the level after a miss', () => {
    const full = play(Array(20).fill('perfect'));
    expect(comboReverb(updateCombo(full, 'miss'))).toBeLessThan(comboReverb(full));
  });
});

describe('comboDrone', () => {
  it('is silent below the effect threshold', () => {
    expect(comboDrone(emptyCombo())).toEqual({ voices: [0, 0, 0, 0], brightness: 0, pluck: 0, third: 0 });
  });

  it('adds voices one by one as the combo rises', () => {
    const playing = (level: number) => comboDrone({ level, streak: 0, maxStreak: 0 }).voices.filter((v) => v > 0).length;
    expect(playing(0.2)).toBe(1);
    expect(playing(0.45)).toBe(2);
    expect(playing(0.7)).toBe(3);
    expect(comboDrone({ level: 1, streak: 20, maxStreak: 0 })).toEqual({ voices: [1, 1, 1, 1], brightness: 1, pluck: 1, third: 0 });
  });

  it('adds the plucked tone as a second stage at a high combo', () => {
    expect(comboDrone({ level: 0.6, streak: 12, maxStreak: 0 }).pluck).toBe(0);
    expect(comboDrone({ level: 0.75, streak: 15, maxStreak: 0 }).pluck).toBeGreaterThan(0);
    expect(comboDrone({ level: 0.9, streak: 18, maxStreak: 0 }).pluck).toBe(1);
  });

  it('adds the held third as a third stage after two bars at a full meter', () => {
    const full = play(Array(20).fill('perfect'));
    expect(full.level).toBeCloseTo(1);
    let bars = 0;
    bars = updateFullBars(bars, full, 1.5);
    expect(comboDrone(full, bars).third).toBe(0);
    bars = updateFullBars(bars, full, 0.5);
    expect(comboDrone(full, bars).third).toBe(1);
    const missed = updateCombo(full, 'miss');
    bars = updateFullBars(bars, missed, 0.1);
    expect(bars).toBe(0);
    expect(comboDrone(missed, bars).third).toBe(0);
  });

  it('loses voices and brightness after a miss', () => {
    const full = play(Array(20).fill('perfect'));
    const after = comboDrone(updateCombo(full, 'miss'));
    expect(after.voices[3]).toBe(0);
    expect(after.pluck).toBe(0);
    expect(after.brightness).toBeLessThan(1);
  });
});

describe('comboEcho', () => {
  it('echoes the strokes only at a full meter', () => {
    expect(comboEcho(emptyCombo())).toBe(0);
    expect(comboEcho({ level: 0.95, streak: 19, maxStreak: 0 })).toBe(0);
    const full = play(Array(20).fill('perfect'));
    expect(comboEcho(full)).toBeGreaterThan(0);
    expect(comboEcho(full)).toBeLessThan(0.2);
    expect(comboEcho(updateCombo(full, 'good'))).toBe(0);
  });
});
