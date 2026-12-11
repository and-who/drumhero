import { describe, expect, it } from 'vitest';
import { comboIntensity, emptyCombo, notePhase, updateCombo, type Combo } from './combo';
import type { Grade, ScheduledNote } from './model';

const play = (grades: Grade[], from: Combo = emptyCombo()) => grades.reduce(updateCombo, from);

describe('combo', () => {
  it('starts empty and without effects', () => {
    expect(emptyCombo()).toEqual({ level: 0, streak: 0 });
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

  it('drops hard on a miss or the wrong hand, but never below 0', () => {
    const full = play(Array(20).fill('perfect'));
    expect(updateCombo(full, 'miss').level).toBeCloseTo(0.65);
    expect(updateCombo(full, 'wrongHand').level).toBeCloseTo(0.8);
    expect(play(['miss', 'miss'], full).level).toBeCloseTo(0.3);
    expect(updateCombo(emptyCombo(), 'miss').level).toBe(0);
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
