import { describe, expect, it } from 'vitest';
import { barStats, betterTier, bpmTier, maxStreak, suggestBpm, summarize } from './summary';
import { DEFAULT_SETTINGS, type Grade, type Judgement, type ScheduledNote } from './model';

const notes: ScheduledNote[] = Array.from({ length: 10 }, (_, index) => ({
  index, time: index, hand: index % 2 ? 'L' : 'R', accent: false, bar: 0, bpm: 100,
}));
const j = (noteIndex: number, grade: Grade, offsetMs: number | null): Judgement => ({ noteIndex, grade, offsetMs, hit: null });

describe('summarize', () => {
  it('computes weighted accuracy, counts and tier', () => {
    const js = [
      ...Array.from({ length: 8 }, (_, i) => j(i, 'perfect', 0)),
      j(8, 'good', 40),
      j(9, 'miss', null),
    ];
    const s = summarize(js, notes);
    expect(s.totalNotes).toBe(10);
    expect(s.accuracy).toBeCloseTo(87);
    expect(s.tier).toBe('B');
    expect(s.maxStreak).toBe(8);
    expect(s.counts).toEqual({ perfect: 8, good: 1, miss: 1 });
  });

  it('assigns tiers at thresholds', () => {
    const tier = (perfect: number, total: number) =>
      summarize(Array.from({ length: perfect }, (_, i) => j(i, 'perfect', 0)), notes.slice(0, total)).tier;
    expect(tier(10, 10)).toBe('S');
    expect(tier(9, 10)).toBe('A');
    expect(tier(8, 10)).toBe('B');
    expect(tier(7, 10)).toBe('C');
    expect(summarize([], []).accuracy).toBe(0);
  });

  it('assigns tempo tiers at thresholds', () => {
    expect(bpmTier(60)).toBe('C');
    expect(bpmTier(89)).toBe('C');
    expect(bpmTier(89.6)).toBe('B');
    expect(bpmTier(90)).toBe('B');
    expect(bpmTier(109)).toBe('B');
    expect(bpmTier(110)).toBe('A');
    expect(bpmTier(129)).toBe('A');
    expect(bpmTier(130)).toBe('S');
    expect(bpmTier(300)).toBe('S');
  });

  it('computes per-hand timing from non-null offsets', () => {
    const s = summarize([j(0, 'perfect', -10), j(2, 'miss', 10), j(4, 'miss', null), j(1, 'good', 30)], notes);
    expect(s.timing.R).toEqual({ meanOffsetMs: 0, stdDevMs: expect.closeTo(Math.sqrt(200)), count: 2 });
    expect(s.timing.L).toEqual({ meanOffsetMs: 30, stdDevMs: null, count: 1 });
    expect(summarize([], notes).timing.L).toEqual({ meanOffsetMs: null, stdDevMs: null, count: 0 });
  });

  it('suggests a faster tempo from the threshold', () => {
    const at = (acc: number) => suggestBpm({ ...summarize([], notes), accuracy: acc }, 100, DEFAULT_SETTINGS);
    expect(at(90)).toBe(105);
    expect(at(89.9)).toBeNull();
  });
});

describe('maxStreak', () => {
  it('is the longest run of perfect strokes in judging order', () => {
    expect(maxStreak([])).toBe(0);
    expect(maxStreak([j(0, 'perfect', 0), j(1, 'good', 30), j(2, 'perfect', 0), j(3, 'perfect', 0), j(4, 'miss', null)])).toBe(2);
    expect(maxStreak([j(0, 'miss', null), j(1, 'good', 30)])).toBe(0);
  });
});

describe('barStats', () => {
  const barNotes: ScheduledNote[] = [0, 0, 1, 1, 3].map((bar, index) => ({
    index, time: index, hand: 'R', accent: false, bar, bpm: 100,
  }));

  it('computes counts and weighted accuracy per bar', () => {
    const stats = barStats([j(0, 'perfect', 0), j(1, 'good', 30), j(2, 'miss', null), j(3, 'miss', null), j(4, 'perfect', 0)], barNotes, 4);
    expect(stats.map((s) => s.accuracy)).toEqual([85, 0, null, 100]);
    expect(stats[1].counts).toEqual({ perfect: 0, good: 0, miss: 2 });
    expect(stats[2].totalNotes).toBe(0);
  });

  it('counts unjudged notes as 0 and ignores notes outside the bar range', () => {
    const stats = barStats([j(0, 'perfect', 0), j(4, 'perfect', 0)], barNotes, 2);
    expect(stats.map((s) => s.accuracy)).toEqual([50, 0]);
    expect(stats.map((s) => s.totalNotes)).toEqual([2, 2]);
  });
});

describe('betterTier', () => {
  it('ranks S over A over B over C', () => {
    expect(betterTier('S', 'A')).toBe(true);
    expect(betterTier('B', 'C')).toBe(true);
    expect(betterTier('A', 'A')).toBe(false);
    expect(betterTier('C', 'S')).toBe(false);
  });
});
