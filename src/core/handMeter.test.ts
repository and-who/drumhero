import { describe, expect, it } from 'vitest';
import { emptyHandMeter, handMeterScore, updateHandMeter } from './handMeter';
import type { TimingWindows } from './model';

const windows: TimingWindows = { perfectMs: 25, goodMs: 50, missMs: 100 };

describe('handMeter', () => {
  it('starts centered and perfect', () => {
    const m = emptyHandMeter();
    expect(m.last).toBeNull();
    expect(handMeterScore(m, windows)).toBe(1);
  });

  it('moves the offset toward each stroke and keeps it on a miss without a stroke', () => {
    let m = updateHandMeter(emptyHandMeter(), 'good', 40, 1);
    expect(m.offsetMs).toBeGreaterThan(0);
    expect(m.offsetMs).toBeLessThan(40);
    expect(m.last).toEqual({ grade: 'good', at: 1, offsetMs: 40 });
    const before = m.offsetMs;
    m = updateHandMeter(m, 'miss', null, 2);
    expect(m.offsetMs).toBe(before);
    expect(m.last).toEqual({ grade: 'miss', at: 2, offsetMs: null });
  });

  it('converges to the played offset and grade', () => {
    let m = emptyHandMeter();
    for (let i = 0; i < 20; i++) m = updateHandMeter(m, 'good', -45, i);
    expect(m.offsetMs).toBeCloseTo(-45, 1);
    expect(m.quality).toBeCloseTo(0.5, 2);
  });

  it('scores lower the further the hand drifts from the perfect window and the worse the grades', () => {
    const at = (offsetMs: number, quality = 1) => handMeterScore({ offsetMs, quality, last: null }, windows);
    expect(at(20)).toBe(1);
    expect(at(-20)).toBe(1);
    expect(at(60)).toBeCloseTo(1 - 35 / 75);
    expect(at(150)).toBe(0);
    expect(at(0, 0.4)).toBeCloseTo(0.4);
    expect(at(-60)).toBeGreaterThan(at(-80));
  });
});
