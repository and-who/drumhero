import { describe, expect, it } from 'vitest';
import { buildSongPattern } from './composedSong';
import { SOLO_PART_ID, type Pattern, type ScheduledNote } from './model';
import { GRACE_OFFSET_SEC, PREVIEW_LEAD_SEC, partAt, previewBeat, previewStartTime, previewStrokes, stepAt } from './preview';
import { Sequencer } from './sequencer';

const twoBars: Pattern = {
  formatVersion: 1,
  id: 'custom-two',
  name: 'Two',
  timeSignature: [4, 4],
  lengthBeats: 8,
  subdivision: 4,
  notes: [
    { at: 0, hand: 'R', accent: true },
    { at: 5, hand: 'L' },
  ],
};

const note = (n: Partial<ScheduledNote>): ScheduledNote => ({ index: 0, time: 10, hand: 'R', accent: false, bar: 0, bpm: 120, ...n });

describe('previewStrokes', () => {
  it('plays accents louder than plain strokes', () => {
    expect(previewStrokes(note({ accent: true }))).toEqual([{ time: 10, hand: 'R', gain: 1 }]);
    expect(previewStrokes(note({}))[0].gain).toBeLessThan(1);
  });

  it('puts grace strokes of the other hand before the main stroke', () => {
    const flam = previewStrokes(note({ grace: { type: 'flam', hand: 'L' } }));
    expect(flam.map((s) => [s.time, s.hand])).toEqual([
      [10 - GRACE_OFFSET_SEC, 'L'],
      [10, 'R'],
    ]);
    const drag = previewStrokes(note({ grace: { type: 'drag', hand: 'L' } }));
    expect(drag.map((s) => s.time)).toEqual([10 - 2 * GRACE_OFFSET_SEC, 10 - GRACE_OFFSET_SEC, 10]);
    expect(drag[0].gain).toBeLessThan(drag[2].gain);
  });
});

describe('previewStartTime', () => {
  it('lets the first bar start right after now', () => {
    const seq = new Sequencer({ pattern: twoBars, bpm: 120, startTime: previewStartTime(5, twoBars, 120, 0), bars: null, clickGrid: 'quarter' });
    expect(seq.firstBarTime).toBeCloseTo(5 + PREVIEW_LEAD_SEC);
  });

  it('resumes at a beat: the note there sounds right after now', () => {
    const seq = new Sequencer({ pattern: twoBars, bpm: 120, startTime: previewStartTime(5, twoBars, 120, 5), bars: null, clickGrid: 'quarter' });
    const ahead = seq.notesUntil(100).filter((n) => n.time >= 5);
    expect(ahead[0].time).toBeCloseTo(5 + PREVIEW_LEAD_SEC);
    expect(ahead[0].hand).toBe('L');
  });
});

describe('previewBeat', () => {
  it('is null before the first bar and wraps at the pattern length', () => {
    expect(previewBeat(0.9, 1, twoBars, 120)).toBeNull();
    expect(previewBeat(2, 1, twoBars, 120)).toBeCloseTo(2);
    expect(previewBeat(1 + 4.5, 1, twoBars, 120)).toBeCloseTo(1);
  });
});

describe('stepAt', () => {
  it('maps a beat to its grid cell', () => {
    expect(stepAt(twoBars, 0)).toBe(0);
    expect(stepAt(twoBars, 1.24)).toBe(4);
    expect(stepAt(twoBars, 1.25)).toBe(5);
  });
});

describe('partAt', () => {
  it('counts parts, not repeats, and solos as parts', () => {
    const r = buildSongPattern(
      {
        id: 'composed-1',
        name: 'Song',
        parts: [
          { patternId: twoBars.id, repeats: 2 },
          { patternId: SOLO_PART_ID, repeats: 1 },
          { patternId: twoBars.id, repeats: 1 },
        ],
      },
      (id) => (id === twoBars.id ? twoBars : undefined),
    );
    if (!r.ok) throw new Error(r.errors.join());
    expect(partAt(r.pattern, 0)).toBe(0);
    expect(partAt(r.pattern, 15.9)).toBe(0);
    expect(partAt(r.pattern, 16)).toBe(1);
    expect(partAt(r.pattern, 20)).toBe(2);
  });

  it('is 0 for a plain pattern', () => {
    expect(partAt(twoBars, 6)).toBe(0);
  });
});
