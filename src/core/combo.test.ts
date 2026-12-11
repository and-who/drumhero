import { describe, expect, it } from 'vitest';
import { comboIntensity, emptyCombo, updateCombo, type Combo } from './combo';
import type { Grade } from './model';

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

  it('scales the effects with the level and pulses on the beat', () => {
    const half = play(Array(10).fill('perfect'));
    const full = play(Array(20).fill('perfect'));
    expect(comboIntensity(full, 0)).toBeCloseTo(1);
    expect(comboIntensity(half, 0)).toBeLessThan(comboIntensity(full, 0));
    expect(comboIntensity(full, 0.5)).toBeLessThan(comboIntensity(full, 0));
    expect(comboIntensity(full, 0.99)).toBeGreaterThan(0.3);
    // A couple of perfect strokes are not enough to start the effects.
    expect(comboIntensity(play(['perfect']), 0)).toBe(0);
  });
});
