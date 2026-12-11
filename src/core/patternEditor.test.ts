import { describe, expect, it } from 'vitest';
import type { Pattern } from './model';
import {
  clearDraft,
  createDraft,
  cycleCell,
  draftFromPattern,
  draftToPattern,
  fillSticking,
  setBars,
  setCell,
  setGrace,
  setSubdivision,
  setTimeSignature,
  strokeCount,
  toggleAccent,
  validatePattern,
  type Draft,
} from './patternEditor';
import { RUDIMENTS } from './rudiments';

const byId = (id: string) => RUDIMENTS.find((p) => p.id === id) as Pattern;

function named(d: Draft, name = 'Test'): Draft {
  return { ...d, name };
}

function filled(sticking: string, d: Draft = createDraft()): Draft {
  const r = fillSticking(d, sticking);
  if (!r) throw new Error('invalid sticking');
  return named(r.draft);
}

function toPattern(d: Draft): Pattern {
  const r = draftToPattern(d, 'custom-1');
  if (!r.ok) throw new Error(r.errors.join(' '));
  return r.pattern;
}

function load(p: Pattern): Draft {
  const r = draftFromPattern(p);
  if (!r.ok) throw new Error(r.error);
  return r.draft;
}

const ats = (p: Pattern) => p.notes.map((n) => n.at);
const hands = (p: Pattern) => p.notes.map((n) => n.hand).join('');

describe('draft → Pattern', () => {
  it('builds a 4/4 16th pattern', () => {
    const p = toPattern(filled('RLRR LRLL'));
    expect(p).toMatchObject({ formatVersion: 1, id: 'custom-1', name: 'Test', timeSignature: [4, 4], lengthBeats: 4, subdivision: 4 });
    expect(ats(p)).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75]);
    expect(hands(p)).toBe('RLRRLRLL');
  });

  it('builds triplets', () => {
    const d = setSubdivision(createDraft(), 3).draft;
    const p = toPattern(filled('RLR L', d));
    expect(p.subdivision).toBe(3);
    ats(p).forEach((at, i) => expect(at).toBeCloseTo([0, 1 / 3, 2 / 3, 1][i], 12));
  });

  it('builds 6/8 and 7/8 bars in quarter-note beats', () => {
    const six = setSubdivision(setTimeSignature(createDraft(), [6, 8]).draft, 2).draft;
    expect(six.cells).toHaveLength(6);
    const p6 = toPattern(filled('RLLRLL', six));
    expect(p6).toMatchObject({ timeSignature: [6, 8], lengthBeats: 3, subdivision: 2 });
    expect(ats(p6)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);

    const seven = setTimeSignature(createDraft(), [7, 8]).draft;
    expect(seven.cells).toHaveLength(14);
    expect(toPattern(filled('R', seven)).lengthBeats).toBe(3.5);
  });

  it('builds multi-bar patterns', () => {
    const d = setBars(setTimeSignature(createDraft(), [3, 4]).draft, 2).draft;
    expect(d.cells).toHaveLength(24);
    const p = toPattern(setCell(filled('R', d), 12, 'L'));
    expect(p.lengthBeats).toBe(6);
    expect(p.notes).toEqual([
      { at: 0, hand: 'R' },
      { at: 3, hand: 'L' },
    ]);
  });

  it('places grace notes on the opposite hand', () => {
    let d = filled('RL');
    d = setGrace(setGrace(d, 0, 'flam'), 1, 'drag');
    const p = toPattern(d);
    expect(p.notes[0].grace).toEqual({ type: 'flam', hand: 'L' });
    expect(p.notes[1].grace).toEqual({ type: 'drag', hand: 'R' });
    expect(toPattern(setGrace(d, 0, null)).notes[0].grace).toBeUndefined();
  });

  it('keeps accents', () => {
    const p = toPattern(toggleAccent(filled('RL'), 1));
    expect(p.notes.map((n) => !!n.accent)).toEqual([false, true]);
  });
});

describe('Pattern → draft → Pattern', () => {
  it.each(RUDIMENTS.map((r) => [r.id, r] as const))('is lossless for %s', (_, rudiment) => {
    const back = draftToPattern(load(rudiment), rudiment.id);
    expect(back).toEqual({ ok: true, pattern: rudiment });
  });

  it('rejects off-grid patterns', () => {
    const p = { ...byId('single-stroke-roll'), notes: [{ at: 0.1, hand: 'R' as const }] };
    expect(draftFromPattern(p).ok).toBe(false);
  });

  it('rejects patterns that are not whole bars', () => {
    expect(draftFromPattern({ ...byId('single-stroke-roll'), lengthBeats: 3 }).ok).toBe(false);
  });
});

describe('editing', () => {
  it('cycles a cell empty → R → L → empty', () => {
    let d = createDraft();
    const seen: Array<string | undefined> = [];
    for (let i = 0; i < 4; i++) {
      seen.push(d.cells[0]?.hand);
      d = cycleCell(d, 0);
    }
    expect(seen).toEqual([undefined, 'R', 'L', undefined]);
  });

  it('ignores accent and grace on empty cells', () => {
    const d = createDraft();
    expect(toggleAccent(d, 3)).toBe(d);
    expect(setGrace(d, 3, 'flam')).toBe(d);
  });

  it('fills from a sticking string like the rudiment definitions', () => {
    for (const [id, sticking] of [
      ['single-stroke-roll', 'RLRL RLRL RLRL RLRL'],
      ['double-stroke-roll', 'RRLL RRLL RRLL RRLL'],
    ]) {
      expect(toPattern(filled(sticking)).notes).toEqual(byId(id).notes);
    }
    const para = toPattern([0, 4, 8, 12].reduce(toggleAccent, filled('RLRR LRLL RLRR LRLL')));
    expect(para.notes).toEqual(byId('single-paradiddle').notes);
  });

  it('supports rests and reports overflow in sticking strings', () => {
    expect(hands(toPattern(filled('R-L. _R')))).toBe('RLR');
    expect(fillSticking(createDraft(), 'RLX')).toBeNull();
    expect(fillSticking(createDraft(), 'RL'.repeat(10))?.lost).toBe(4);
  });

  it('clears the grid', () => {
    expect(strokeCount(clearDraft(filled('RLRL')))).toBe(0);
  });
});

describe('changing the grid', () => {
  it('keeps strokes when refining the subdivision', () => {
    const r = setSubdivision(filled('RLRL'), 8);
    expect(r.lost).toBe(0);
    expect(ats(toPattern(r.draft))).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it('moves strokes to the nearest step and reports collisions', () => {
    const r = setSubdivision(filled('RLRL'), 2);
    // 0 → 0, 0.25 → 0.5 (round half up), 0.5 → 0.5 (collides, exact one wins), 0.75 → 1.0
    expect(r.lost).toBe(1);
    const p = toPattern(r.draft);
    expect(ats(p)).toEqual([0, 0.5, 1]);
    expect(hands(p)).toBe('RRL');
  });

  it('reports strokes that fall off the end of a bar', () => {
    const d = setCell(createDraft(), 15, 'R'); // beat 3.75
    expect(setSubdivision(d, 2).lost).toBe(1);
    expect(setTimeSignature(d, [3, 4]).lost).toBe(1);
  });

  it('keeps strokes in their bar when the time signature changes', () => {
    const d = setCell(setCell(setBars(createDraft(), 2).draft, 0, 'R'), 16, 'L');
    const r = setTimeSignature(d, [3, 4]);
    expect(r.lost).toBe(0);
    expect(toPattern(named(r.draft)).notes.map((n) => n.at)).toEqual([0, 3]);
  });

  it('reports lost strokes when shortening', () => {
    const d = setCell(filled('R', setBars(createDraft(), 3).draft), 40, 'L');
    const r = setBars(d, 2);
    expect(r.lost).toBe(1);
    expect(r.draft.cells).toHaveLength(32);
    expect(setBars(d, 4).lost).toBe(0);
  });

  it('rejects grids that do not fit the bar', () => {
    const seven = setTimeSignature(createDraft(), [7, 8]).draft;
    expect(() => setSubdivision(seven, 3)).toThrow();
  });
});

describe('validatePattern', () => {
  const valid = byId('single-paradiddle');

  it('accepts all built-in rudiments', () => {
    for (const r of RUDIMENTS) expect(validatePattern(r)).toEqual([]);
  });

  it('reports an empty name and no strokes', () => {
    const r = draftToPattern(createDraft(), 'custom-1');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toContain('Please enter a name.');
      expect(r.errors).toContain('Add at least one stroke.');
    }
  });

  it.each([
    ['duplicate positions', { notes: [{ at: 0, hand: 'R' }, { at: 0, hand: 'L' }] }],
    ['positions out of range', { notes: [{ at: 4, hand: 'R' }] }],
    ['negative positions', { notes: [{ at: -0.25, hand: 'R' }] }],
    ['unsorted notes', { notes: [{ at: 1, hand: 'R' }, { at: 0, hand: 'L' }] }],
    ['unknown time signatures', { timeSignature: [9, 8] }],
    ['unknown subdivisions', { subdivision: 5 }],
    ['invalid hands', { notes: [{ at: 0, hand: 'X' }] }],
    ['wrong format versions', { formatVersion: 2 }],
  ])('catches %s', (_, change) => {
    expect(validatePattern({ ...valid, ...change })).not.toEqual([]);
  });

  it('rejects non-objects', () => {
    expect(validatePattern(null)).not.toEqual([]);
    expect(validatePattern('x')).not.toEqual([]);
  });
});
