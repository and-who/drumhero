import { describe, expect, it } from 'vitest';
import {
  analyzeEnvelope,
  assignHands,
  fitGrid,
  mixDown,
  onsetEnvelope,
  pickOnsets,
  songExcerpt,
  type Onset,
} from './songAnalysis';

const SR = 22050;

/** Deterministic pseudo-random numbers so the tests are stable. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Renders decaying noise bursts (drum-like) at the given times, plus quiet background noise. */
function render(hits: Array<{ time: number; gain: number }>, durationSec: number, noise = 0.01): Float32Array {
  const out = new Float32Array(Math.ceil(durationSec * SR));
  const rand = rng(42);
  for (let i = 0; i < out.length; i++) out[i] = (rand() * 2 - 1) * noise;
  for (const h of hits) {
    const start = Math.round(h.time * SR);
    const len = Math.round(0.08 * SR);
    for (let i = 0; i < len && start + i < out.length; i++) {
      out[start + i] += h.gain * (rand() * 2 - 1) * Math.exp(-i / (0.012 * SR));
    }
  }
  return out;
}

/** Hits on a 16th grid: `steps` are grid indices relative to `startSec`. */
function gridHits(bpm: number, startSec: number, steps: number[], accentEvery = 0) {
  const step = 60 / bpm / 4;
  return steps.map((k, i) => ({ time: startSec + k * step, gain: accentEvery && i % accentEvery === 0 ? 0.9 : 0.5 }));
}

const meta = { id: 'song-test', name: 'Test' };

describe('mixDown', () => {
  it('averages channels and downsamples', () => {
    const l = new Float32Array([1, 1, 0, 0]);
    const r = new Float32Array([0, 0, 1, 1]);
    expect([...mixDown([l, r], 2)]).toEqual([0.5, 0.5]);
  });
});

describe('pickOnsets', () => {
  it('finds isolated drum hits within a few milliseconds', () => {
    const times = [0.5, 1.1, 1.45, 2.0, 2.9];
    const env = onsetEnvelope(render(times.map((time) => ({ time, gain: 0.6 })), 3.5), SR);
    const onsets = pickOnsets(env);
    expect(onsets.map((o) => o.time)).toHaveLength(times.length);
    onsets.forEach((o, i) => expect(Math.abs(o.time - times[i])).toBeLessThan(0.012));
  });

  it('finds fewer onsets at lower sensitivity', () => {
    const hits = [0.5, 1, 1.5, 2].map((time, i) => ({ time, gain: i % 2 ? 0.05 : 0.8 }));
    const env = onsetEnvelope(render(hits, 2.5), SR);
    expect(pickOnsets(env, 0).length).toBeLessThan(pickOnsets(env, 1).length);
  });

  it('returns nothing for silence', () => {
    expect(pickOnsets(onsetEnvelope(new Float32Array(SR), SR))).toEqual([]);
  });
});

describe('fitGrid', () => {
  it('recovers a slightly off tempo and the phase from exact onsets', () => {
    const bpm = 97.3;
    const step = 60 / bpm / 4;
    const onsets: Onset[] = Array.from({ length: 400 }, (_, i) => ({ time: 0.123 + i * 2 * step, strength: 1, loudness: 1 }));
    const grid = fitGrid(onsets, 97);
    expect(grid.bpm).toBeCloseTo(bpm, 2);
    // The last onset must still sit on the grid (no drift).
    const last = onsets[onsets.length - 1].time;
    const r = (last - grid.phaseSec) / grid.stepSec;
    expect(Math.abs(r - Math.round(r)) * grid.stepSec).toBeLessThan(0.001);
  });
});

describe('assignHands', () => {
  it('alternates and restarts on R after a rest of a beat or more', () => {
    expect(assignHands([0, 1, 2, 3, 8, 10, 11])).toEqual(['R', 'L', 'R', 'L', 'R', 'L', 'R']);
  });
});

describe('analyzeEnvelope', () => {
  const bpm = 120;
  const start = 0.73;
  // 8 bars of a groove: 8ths with 16th pickups at the end of every second beat.
  const steps: number[] = [];
  for (let bar = 0; bar < 8; bar++) {
    for (const s of [0, 2, 4, 6, 7, 8, 10, 12, 14, 15]) steps.push(bar * 16 + s);
  }
  const hits = gridHits(bpm, start, steps, 5);
  const env = onsetEnvelope(render(hits, start + 17), SR);

  it('detects the tempo and places every note on its onset', () => {
    const a = analyzeEnvelope(env, meta);
    expect(a.bpm).toBeGreaterThan(119.5);
    expect(a.bpm).toBeLessThan(120.5);
    expect(a.pattern.notes).toHaveLength(steps.length);
    const beat = 60 / a.bpm;
    a.pattern.notes.forEach((n, i) => {
      expect(Math.abs(a.firstBeatSec + n.at * beat - hits[i].time)).toBeLessThan(0.01);
    });
  });

  it('builds a 4/4 song pattern with whole bars, starting at or before the first onset', () => {
    const a = analyzeEnvelope(env, meta);
    expect(a.pattern.id).toBe('song-test');
    expect(a.pattern.timeSignature).toEqual([4, 4]);
    expect(a.pattern.lengthBeats % 4).toBe(0);
    expect(a.pattern.notes[0].at).toBeGreaterThanOrEqual(0);
    expect(a.pattern.notes[a.pattern.notes.length - 1].at).toBeLessThan(a.pattern.lengthBeats);
    expect(a.firstBeatSec).toBeLessThanOrEqual(hits[0].time + 0.01);
  });

  it('marks the loud hits as accents', () => {
    const a = analyzeEnvelope(env, meta);
    const accented = a.pattern.notes.flatMap((n, i) => (n.accent ? [i] : []));
    expect(accented.length).toBeGreaterThan(0);
    for (const i of accented) expect(i % 5).toBe(0);
  });

  it('honours a tempo override', () => {
    const a = analyzeEnvelope(env, meta, { bpm: 60 });
    expect(a.bpm).toBeCloseTo(60, 0);
  });
});

describe('songExcerpt', () => {
  it('keeps only the notes of the first bars', () => {
    const notes = [0, 3.75, 4, 9].map((at) => ({ at, hand: 'R' as const }));
    const p = { formatVersion: 1 as const, id: 'song-x', name: 'x', timeSignature: [4, 4] as [number, number], lengthBeats: 12, subdivision: 4, notes };
    const e = songExcerpt(p, 1);
    expect(e.lengthBeats).toBe(4);
    expect(e.notes.map((n) => n.at)).toEqual([0, 3.75]);
  });
});
