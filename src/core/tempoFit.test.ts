import { describe, expect, it } from 'vitest';
import { emptyTempoTrack, fitTempo, summarizeTempo, tempoCurve, timingPoint, updateTempoTrack, type TimingPoint } from './tempoFit';
import type { ScheduledNote } from './model';

/** Strokes on a grid of `step` seconds from `start`, played at `factor` times the set tempo, plus offsets. */
function played(count: number, opts: { bpm?: number; step?: number; start?: number; factor?: number; offsetMs?: number; noise?: (i: number) => number } = {}): TimingPoint[] {
  const { bpm = 120, step = 0.125, start = 100, factor = 1, offsetMs = 0, noise = () => 0 } = opts;
  return Array.from({ length: count }, (_, i) => {
    const time = start + i * step;
    const hit = start + (i * step) / factor + offsetMs / 1000 + noise(i) / 1000;
    return { time, offsetMs: (hit - time) * 1000, bpm };
  });
}

describe('fitTempo', () => {
  it('is 0 % for strokes exactly on the grid, whatever the pattern', () => {
    const irregular = played(16).filter((_, i) => i % 3 !== 1);
    const fit = fitTempo(irregular);
    expect(fit?.deviationPct).toBeCloseTo(0, 6);
    expect(fit?.jitterMs).toBeCloseTo(0, 6);
  });

  it('measures rushing and dragging as a percentage of the set tempo', () => {
    expect(fitTempo(played(32, { factor: 1.02 }))?.deviationPct).toBeCloseTo(2, 6);
    expect(fitTempo(played(32, { factor: 0.95 }))?.deviationPct).toBeCloseTo(-5, 6);
  });

  it('keeps a constant offset out of the tempo', () => {
    const fit = fitTempo(played(32, { offsetMs: -20 }));
    expect(fit?.deviationPct).toBeCloseTo(0, 6);
    expect(fit?.offsetMs).toBeCloseTo(-20, 6);
  });

  it('reports the jitter around the line and drops a single outlier', () => {
    const noisy = played(32, { noise: (i) => (i % 2 ? 10 : -10) });
    expect(fitTempo(noisy)?.jitterMs).toBeCloseTo(10, 0);
    const outlier = played(32, { noise: (i) => (i === 20 ? 80 : 0) });
    const fit = fitTempo(outlier);
    expect(fit?.count).toBe(31);
    expect(fit?.deviationPct).toBeCloseTo(0, 6);
  });

  it('needs enough strokes over enough beats', () => {
    expect(fitTempo(played(5))).toBeNull();
    // 8 strokes within one beat at 120 BPM
    expect(fitTempo(played(8, { step: 0.06 }))).toBeNull();
  });
});

describe('updateTempoTrack', () => {
  it('follows the latest window only', () => {
    let track = emptyTempoTrack();
    const slow = played(64, { factor: 0.97 });
    const lastSlow = slow[slow.length - 1];
    for (const p of slow) track = updateTempoTrack(track, p);
    expect(track.current?.deviationPct).toBeCloseTo(-3, 6);
    // Then on tempo, but with the offset the slow part left behind.
    for (const p of played(64, { start: lastSlow.time + 0.125, offsetMs: lastSlow.offsetMs })) track = updateTempoTrack(track, p);
    expect(track.current?.deviationPct).toBeCloseTo(0, 6);
    expect(track.points.every((p) => p.time >= 100 + 64 * 0.125)).toBe(true);
  });

  it('samples the curve about every half beat', () => {
    let track = emptyTempoTrack();
    for (const p of played(64)) track = updateTempoTrack(track, p);
    // 8 s of 16ths at 120 BPM: a fit from stroke 6 on, then a sample per 0.25 s
    expect(track.curve.length).toBeGreaterThan(25);
    expect(track.curve.length).toBeLessThan(35);
  });
});

describe('summarizeTempo', () => {
  it('gives the overall tempo and the range of the running fit', () => {
    const fast = played(64, { factor: 1.04 });
    const last = fast[fast.length - 1];
    const back = played(64, { start: last.time + 0.125, factor: 0.98, offsetMs: last.offsetMs });
    const s = summarizeTempo([...back, ...fast]);
    expect(s?.maxDeviationPct).toBeCloseTo(4, 1);
    expect(s?.minDeviationPct).toBeCloseTo(-2, 1);
    expect(s?.deviationPct).toBeGreaterThan(-2);
    expect(s?.deviationPct).toBeLessThan(4);
  });

  it('is null without enough strokes', () => {
    expect(summarizeTempo(played(3))).toBeNull();
  });
});

describe('tempoCurve', () => {
  it('follows the running tempo over the whole run, one sample per measured stroke', () => {
    const fast = played(64, { factor: 1.04 });
    const last = fast[fast.length - 1];
    const slow = played(64, { start: last.time + 0.125, factor: 0.98, offsetMs: last.offsetMs });
    const curve = tempoCurve([...slow, ...fast]);
    expect(curve.length).toBeGreaterThan(100);
    expect(curve.every((s, i) => i === 0 || s.time > curve[i - 1].time)).toBe(true);
    expect(curve[10].deviationPct).toBeCloseTo(4, 1);
    expect(curve[curve.length - 1].deviationPct).toBeCloseTo(-2, 1);
  });

  it('is empty without enough strokes', () => {
    expect(tempoCurve(played(3))).toEqual([]);
  });
});

describe('timingPoint', () => {
  const note: ScheduledNote = { index: 0, time: 5, hand: 'L', accent: false, bar: 0, bpm: 90 };
  it('pairs the note time with the offset', () => {
    expect(timingPoint({ noteIndex: 0, grade: 'good', offsetMs: 30, hit: null }, note)).toEqual({ time: 5, offsetMs: 30, bpm: 90 });
    expect(timingPoint({ noteIndex: 0, grade: 'miss', offsetMs: null, hit: null }, note)).toBeNull();
  });
});
