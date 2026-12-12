import { describe, expect, it } from 'vitest';
import { Judge } from './judge';
import type { Hand, Hit, ScheduledNote, TimingWindows } from './model';

const W: TimingWindows = { perfectMs: 25, goodMs: 50, missMs: 100 };

function notes(times: number[], hands: Hand[] = ['R', 'L']): ScheduledNote[] {
  return times.map((time, index) => ({ index, time, hand: hands[index % hands.length], accent: false, bar: 0, bpm: 120 }));
}
const hit = (time: number, hand: Hand | null = 'R'): Hit => ({ time, hand, velocity: null, source: 'keyboard' });

function judge(times: number[], handAware = true) {
  const j = new Judge(W, handAware);
  j.addNotes(notes(times));
  return j;
}

describe('Judge', () => {
  it('grades perfect, good and miss by offset', () => {
    const j = judge([1, 2, 3]);
    expect(j.onHit(hit(1.02))).toMatchObject({ noteIndex: 0, grade: 'perfect' });
    expect(j.onHit(hit(1.96, 'L'))).toMatchObject({ noteIndex: 1, grade: 'good' });
    const m = j.onHit(hit(3.08));
    expect(m).toMatchObject({ noteIndex: 2, grade: 'miss' });
    expect(m!.offsetMs).toBeCloseTo(80);
  });

  it('ignores hits outside every window but records them', () => {
    const j = judge([1]);
    expect(j.onHit(hit(1.15))).toBeNull();
    expect(j.hits).toEqual([expect.objectContaining({ time: 1.15, noteIndex: null })]);
    expect(j.judgements).toHaveLength(0);
  });

  it('does not judge a note twice', () => {
    const j = judge([1]);
    j.onHit(hit(1));
    expect(j.onHit(hit(1.01))).toBeNull();
  });

  it('grades the wrong hand as a miss without offset, only when hand-aware', () => {
    expect(judge([1]).onHit(hit(1, 'L'))).toMatchObject({ grade: 'miss', offsetMs: null, noteIndex: 0 });
    expect(judge([1], false).onHit(hit(1, 'L'))).toMatchObject({ grade: 'perfect' });
    expect(judge([1]).onHit(hit(1, null))).toMatchObject({ grade: 'perfect' });
  });

  it('matches the nearest unjudged note', () => {
    const j = judge([1, 1.15]);
    expect(j.onHit(hit(1.1, 'L'))).toMatchObject({ noteIndex: 1 });
    expect(j.onHit(hit(1.06))).toMatchObject({ noteIndex: 0, grade: 'miss' });
  });

  it('clamps windows to half the distance to neighbors (dense 16ths at 200 bpm)', () => {
    // 16ths at 200 bpm are 75 ms apart -> windows ±37.5 ms.
    const j = judge([1, 1.075, 1.15]);
    expect(j.onHit(hit(1.036))).toMatchObject({ noteIndex: 0, grade: 'good' });
    expect(j.onHit(hit(1.04, 'L'))).toMatchObject({ noteIndex: 1, grade: 'good' });
    // Note 0's late window ends at +37.5 ms even though goodMs is 50.
    const c = judge([1, 1.075]);
    c.onHit(hit(1.075, 'L'));
    expect(c.onHit(hit(1.045))).toBeNull();
    expect(c.onHit(hit(1.035))).toMatchObject({ noteIndex: 0, grade: 'good' });
    // First note has no earlier neighbor: full 100 ms early window.
    const k = judge([1, 1.075]);
    expect(k.onHit(hit(0.92))).toMatchObject({ noteIndex: 0, grade: 'miss' });
    // Last note's late window is clamped only by missMs.
    expect(k.onHit(hit(1.165, 'L'))).toMatchObject({ noteIndex: 1, grade: 'miss' });
  });

  it('advance() misses notes whose window ended', () => {
    const j = judge([1, 1.075, 2]);
    expect(j.advance(1.03)).toHaveLength(0);
    const missed = j.advance(1.04);
    expect(missed).toEqual([{ noteIndex: 0, grade: 'miss', offsetMs: null, hit: null }]);
    j.onHit(hit(1.075, 'L'));
    expect(j.advance(2.05)).toHaveLength(0);
    expect(j.advance(2.11)).toMatchObject([{ noteIndex: 2 }]);
    expect(j.judgements.map((x) => x.noteIndex)).toEqual([0, 1, 2]);
    expect(j.onHit(hit(1.0))).toBeNull();
  });

  it('accepts notes added incrementally', () => {
    const j = new Judge(W, true);
    const all = notes([1, 1.05]);
    j.addNotes([all[0]]);
    j.addNotes([all[1]]);
    expect(j.onHit(hit(1.03, 'L'))).toMatchObject({ noteIndex: 1 });
  });

  it('forgets unjudged notes on dropPending and judges notes added later', () => {
    const j = judge([1, 2, 3]);
    j.onHit(hit(1));
    j.onHit(hit(3.01)); // the third note is judged ahead of the second
    j.dropPending();
    expect(j.advance(10)).toEqual([]);
    expect(j.onHit(hit(2, 'L'))).toBeNull();
    j.addNotes([{ index: 3, time: 20, hand: 'R', accent: false, bar: 0, bpm: 120 }]);
    expect(j.onHit(hit(20.01))).toMatchObject({ noteIndex: 3, grade: 'perfect' });
    expect(j.judgements.map((x) => x.noteIndex)).toEqual([0, 2, 3]);
  });
});
