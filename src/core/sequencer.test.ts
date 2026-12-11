import { describe, expect, it } from 'vitest';
import { RUDIMENTS } from './rudiments';
import { Sequencer } from './sequencer';
import type { Pattern } from './model';

const byId = (id: string) => RUDIMENTS.find((p) => p.id === id) as Pattern;
const single = byId('single-stroke-roll');

describe('Sequencer', () => {
  it('offsets notes by one count-in bar', () => {
    const seq = new Sequencer({ pattern: single, bpm: 120, startTime: 10, bars: 2, clickGrid: 'quarter' });
    expect(seq.firstBarTime).toBe(12); // 4 beats at 0.5s
    expect(seq.endTime).toBe(16);
    const notes = seq.notesUntil(Infinity);
    expect(notes).toHaveLength(32);
    expect(notes[0]).toMatchObject({ index: 0, time: 12, hand: 'R', bar: 0, bpm: 120 });
    expect(notes[1].time).toBeCloseTo(12.125);
    expect(notes[16]).toMatchObject({ index: 16, time: 14, bar: 1 });
    expect(notes.map((n) => n.index)).toEqual([...Array(32).keys()]);
  });

  it('generates count-in and bar clicks', () => {
    const seq = new Sequencer({ pattern: single, bpm: 120, startTime: 0, bars: 1, clickGrid: 'quarter' });
    const clicks = seq.clicksUntil(Infinity);
    expect(clicks).toHaveLength(8);
    expect(clicks.slice(0, 4).every((c) => c.countIn)).toBe(true);
    expect(clicks.map((c) => c.kind)).toEqual(['downbeat', 'beat', 'beat', 'beat', 'downbeat', 'beat', 'beat', 'beat']);
    expect(clicks[4]).toMatchObject({ time: 2, countIn: false });
  });

  it('clicks only during the count-in when asked to', () => {
    const seq = new Sequencer({ pattern: single, bpm: 120, startTime: 0, bars: 2, clickGrid: 'pattern', clicks: 'countIn' });
    const clicks = seq.clicksUntil(Infinity);
    expect(clicks.length).toBeGreaterThan(0);
    expect(clicks.every((c) => c.countIn)).toBe(true);
    expect(seq.notesUntil(Infinity)).toHaveLength(32);
  });

  it('adds subdivision clicks on a triplet grid', () => {
    const seq = new Sequencer({ pattern: byId('single-stroke-four'), bpm: 60, startTime: 0, bars: 1, clickGrid: 'pattern' });
    const clicks = seq.clicksUntil(Infinity);
    expect(clicks).toHaveLength(24);
    expect(clicks[1]).toMatchObject({ kind: 'subdivision', countIn: true });
    expect(clicks[1].time).toBeCloseTo(1 / 3);
    expect(clicks[3]).toMatchObject({ kind: 'beat', time: 1 });
  });

  it('clicks a fixed 8th or 16th grid regardless of the pattern', () => {
    const triplets = byId('single-stroke-four');
    const eighths = new Sequencer({ pattern: triplets, bpm: 60, startTime: 0, bars: 1, clickGrid: 'eighth' }).clicksUntil(Infinity);
    expect(eighths).toHaveLength(16);
    expect(eighths[1]).toMatchObject({ kind: 'subdivision', time: 0.5 });
    const sixteenths = new Sequencer({ pattern: triplets, bpm: 60, startTime: 0, bars: 1, clickGrid: 'sixteenth' }).clicksUntil(Infinity);
    expect(sixteenths).toHaveLength(32);
    expect(sixteenths[1].time).toBeCloseTo(0.25);
    expect(sixteenths[4]).toMatchObject({ kind: 'beat', time: 1 });
  });

  it('marks every pattern cycle after the count-in, within the asked time range', () => {
    const seq = new Sequencer({ pattern: single, bpm: 120, startTime: 0, bars: 3, clickGrid: 'quarter' });
    expect(seq.patternMarkers(0, Infinity).map((m) => m.time)).toEqual([2, 4, 6]);
    expect(seq.patternMarkers(3, 6)).toEqual([
      { time: 4, partStart: false, label: null },
      { time: 6, partStart: false, label: null },
    ]);
  });

  it('places triplet notes', () => {
    const seq = new Sequencer({ pattern: byId('single-stroke-four'), bpm: 90, startTime: 0, bars: 1, clickGrid: 'quarter' });
    const beat = 60 / 90;
    const times = seq.notesUntil(Infinity).map((n) => n.time - seq.firstBarTime);
    const expected = [0, 1 / 3, 2 / 3, 1, 2, 7 / 3, 8 / 3, 3].map((b) => b * beat);
    times.forEach((t, i) => expect(t).toBeCloseTo(expected[i], 9));
  });

  it('generates lazily without repeating items', () => {
    const seq = new Sequencer({ pattern: single, bpm: 120, startTime: 0, bars: 2, clickGrid: 'quarter' });
    expect(seq.notesUntil(2)).toHaveLength(0); // still count-in
    const a = seq.notesUntil(2.5); // notes at 2.0 .. 2.375
    expect(a).toHaveLength(4);
    expect(seq.notesUntil(2.5)).toHaveLength(0);
    const b = seq.notesUntil(Infinity);
    expect(b[0].index).toBe(4);
    expect(a.length + b.length).toBe(32);
    expect(seq.clicksUntil(1)).toHaveLength(2);
    expect(seq.clicksUntil(Infinity)).toHaveLength(10);
  });

  it('ramps tempo at bar boundaries in endless mode', () => {
    const seq = new Sequencer({
      pattern: single, bpm: 60, startTime: 0, bars: null, ramp: { stepBpm: 60, everyBars: 2 }, clickGrid: 'quarter',
    });
    expect(seq.endTime).toBe(Infinity);
    // count-in 4s, bars 0–1 at 60 bpm (4s each), bars 2–3 at 120 bpm (2s each), bar 4 at 180 bpm.
    const notes = seq.notesUntil(16);
    const firsts = notes.filter((n) => n.index % 16 === 0);
    expect(firsts.map((n) => [n.bar, n.time, n.bpm])).toEqual([[0, 4, 60], [1, 8, 60], [2, 12, 120], [3, 14, 120]]);
    expect(seq.notesUntil(16.001)[0]).toMatchObject({ bar: 4, time: 16, bpm: 180 });
    expect(seq.bpmAt(1)).toBe(60);
    expect(seq.bpmAt(11.9)).toBe(60);
    expect(seq.bpmAt(12)).toBe(120);
    expect(seq.bpmAt(17)).toBe(180);
    expect([-1, 0, 2, 4, 5].map((b) => seq.barStartTime(b))).toEqual([0, 4, 12, 16, 17 + 1 / 3]);
  });

  it('ignores the ramp for fixed runs', () => {
    const seq = new Sequencer({
      pattern: single, bpm: 60, startTime: 0, bars: 4, ramp: { stepBpm: 10, everyBars: 1 }, clickGrid: 'quarter',
    });
    expect(seq.endTime).toBe(20);
    expect(seq.bpmAt(19)).toBe(60);
  });

  it('continues multi-bar patterns across bars', () => {
    const twoBars: Pattern = { ...single, lengthBeats: 8, notes: [{ at: 0, hand: 'R' }, { at: 5, hand: 'L' }] };
    const seq = new Sequencer({ pattern: twoBars, bpm: 60, startTime: 0, bars: 4, clickGrid: 'quarter' });
    const notes = seq.notesUntil(Infinity);
    expect(notes.map((n) => [n.bar, n.time - seq.firstBarTime, n.hand])).toEqual([
      [0, 0, 'R'], [1, 5, 'L'], [2, 8, 'R'], [3, 13, 'L'],
    ]);
  });

  it('repeats patterns in odd meters', () => {
    const sevenEight: Pattern = { ...single, timeSignature: [7, 8], lengthBeats: 3.5, subdivision: 2, notes: [{ at: 0, hand: 'R' }, { at: 3, hand: 'L' }] };
    const seq = new Sequencer({ pattern: sevenEight, bpm: 60, startTime: 0, bars: 2, clickGrid: 'pattern' });
    expect(seq.notesUntil(Infinity).map((n) => n.time - seq.firstBarTime)).toEqual([0, 3, 3.5, 6.5]);
    // 7 eighth clicks per bar, none beyond the bar end.
    expect(seq.clicksUntil(Infinity)).toHaveLength(21);
  });

  it('starts at a later bar after its own count-in, with run-wide bar numbers and indices', () => {
    const full = new Sequencer({ pattern: single, bpm: 120, startTime: 0, bars: 4, clickGrid: 'quarter' });
    const fullNotes = full.notesUntil(Infinity);
    const seq = new Sequencer({ pattern: single, bpm: 120, startTime: 100, bars: 4, fromBar: 2, firstIndex: 500, clickGrid: 'quarter' });
    expect(seq.firstBarTime).toBe(102);
    expect(seq.barStartTime(1)).toBe(100);
    expect(seq.barStartTime(3)).toBe(104);
    expect(seq.endTime).toBe(106);
    const clicks = seq.clicksUntil(Infinity);
    expect(clicks.filter((c) => c.countIn).map((c) => c.time)).toEqual([100, 100.5, 101, 101.5]);
    const notes = seq.notesUntil(Infinity);
    expect(notes).toHaveLength(32);
    expect(notes[0]).toMatchObject({ index: 500, time: 102, bar: 2 });
    const rel = (time: number, barStart: number) => Math.round((time - barStart) * 1000);
    expect(notes.map((n) => [n.bar, n.hand, rel(n.time, 102)])).toEqual(
      fullNotes.filter((n) => n.bar >= 2).map((n) => [n.bar, n.hand, rel(n.time, full.barStartTime(2))]),
    );
  });

  it('keeps the tempo ramp of the whole run when starting later', () => {
    const ramp = { stepBpm: 10, everyBars: 2 };
    const seq = new Sequencer({ pattern: single, bpm: 60, startTime: 0, bars: null, ramp, fromBar: 2, clickGrid: 'quarter' });
    // Count-in and bar 2 at 70 BPM: 4 beats of 60/70 s.
    expect(seq.bpmAt(0)).toBe(70);
    expect(seq.firstBarTime).toBeCloseTo(240 / 70);
    expect(seq.notesUntil(seq.barStartTime(3))[0]).toMatchObject({ bar: 2, bpm: 70 });
    expect(seq.bpmAt(seq.barStartTime(4) + 0.01)).toBe(80);
  });
});
