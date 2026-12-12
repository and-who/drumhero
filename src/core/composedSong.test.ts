import { describe, expect, it } from 'vitest';
import {
  MAX_REPEATS,
  addPart,
  buildSongPattern,
  createSongDraft,
  draftToSong,
  movePart,
  removePart,
  setRepeats,
  validateComposedSong,
  type SongDraft,
} from './composedSong';
import { SOLO_PART_ID, type ComposedSong, type Pattern } from './model';
import { RUDIMENTS } from './rudiments';
import { Sequencer } from './sequencer';

const byId = (id: string) => RUDIMENTS.find((p) => p.id === id) as Pattern;
const single = byId('single-stroke-roll');
const paradiddle = byId('single-paradiddle');
const four = byId('single-stroke-four');

const waltz: Pattern = {
  formatVersion: 1,
  id: 'custom-waltz',
  name: 'Waltz',
  timeSignature: [3, 4],
  lengthBeats: 3,
  subdivision: 2,
  notes: [{ at: 0, hand: 'R' }],
};
const eighths: Pattern = { ...single, id: 'custom-eighths', name: 'Eighths', subdivision: 2, notes: [{ at: 0, hand: 'L' }] };

const lookup = (id: string) => [...RUDIMENTS, waltz, eighths].find((p) => p.id === id);

function song(parts: ComposedSong['parts'], name = 'Song'): ComposedSong {
  return { formatVersion: 1, id: 'composed-1', name, parts, createdAt: '2026-01-01T00:00:00.000Z' };
}

function build(parts: ComposedSong['parts']): Pattern {
  const r = buildSongPattern(song(parts), lookup);
  if (!r.ok) throw new Error(r.errors.join(' '));
  return r.pattern;
}

function withParts(...ids: string[]): SongDraft {
  return ids.reduce(addPart, { ...createSongDraft(), name: 'Song' });
}

describe('editing a song draft', () => {
  it('appends parts and merges a repeated pattern into the last part', () => {
    const d = withParts(single.id, single.id, paradiddle.id);
    expect(d.parts).toEqual([
      { patternId: single.id, repeats: 2 },
      { patternId: paradiddle.id, repeats: 1 },
    ]);
  });

  it('moves and removes parts', () => {
    const d = withParts(single.id, paradiddle.id, four.id);
    expect(movePart(d, 2, -1).parts.map((p) => p.patternId)).toEqual([single.id, four.id, paradiddle.id]);
    expect(movePart(d, 0, -1)).toBe(d);
    expect(removePart(d, 1).parts.map((p) => p.patternId)).toEqual([single.id, four.id]);
  });

  it('clamps repeats', () => {
    const d = withParts(single.id);
    expect(setRepeats(d, 0, 0).parts[0].repeats).toBe(1);
    expect(setRepeats(d, 0, 999).parts[0].repeats).toBe(MAX_REPEATS);
    expect(setRepeats(d, 0, 4).parts[0].repeats).toBe(4);
  });
});

describe('buildSongPattern', () => {
  it('plays the parts one after another, each repeated', () => {
    const p = build([
      { patternId: single.id, repeats: 2 },
      { patternId: paradiddle.id, repeats: 1 },
    ]);
    expect(p.id).toBe('composed-1');
    expect(p.lengthBeats).toBe(12);
    expect(p.timeSignature).toEqual([4, 4]);
    expect(p.notes).toHaveLength(48);
    expect(p.notes[16]).toEqual({ ...single.notes[0], at: 4 });
    expect(p.notes[32]).toEqual({ ...paradiddle.notes[0], at: 8 });
    // Sorted and without duplicate positions, as the Sequencer expects.
    for (let i = 1; i < p.notes.length; i++) expect(p.notes[i].at).toBeGreaterThan(p.notes[i - 1].at);
  });

  it('plays exactly once through the song in a fixed run of its length', () => {
    const p = build([
      { patternId: single.id, repeats: 1 },
      { patternId: four.id, repeats: 2 },
    ]);
    const seq = new Sequencer({ pattern: p, bpm: 120, startTime: 0, bars: 3, clickGrid: 'quarter' });
    const notes = seq.notesUntil(Infinity);
    expect(notes).toHaveLength(16 + 2 * 8);
    expect(notes[16]).toMatchObject({ bar: 1, hand: 'R', time: 2 + 2 });
    expect(notes.at(-1)).toMatchObject({ bar: 2, hand: 'R', accent: true });
  });

  it('marks where each pattern starts, part starts named and repeats counted', () => {
    const p = build([
      { patternId: single.id, repeats: 1 },
      { patternId: four.id, repeats: 2 },
    ]);
    expect(p.sections?.map((s) => [s.at, s.repeat, s.repeats])).toEqual([[0, 0, 1], [4, 0, 2], [8, 1, 2]]);
    const seq = new Sequencer({ pattern: p, bpm: 120, startTime: 0, bars: 3, clickGrid: 'quarter' });
    expect(seq.patternMarkers(0, Infinity)).toEqual([
      { time: 2, partStart: true, label: single.name },
      { time: 4, partStart: true, label: four.name },
      { time: 6, partStart: false, label: '2/2' },
    ]);
  });

  it('keeps grace notes and accents', () => {
    const flam: Pattern = { ...single, id: 'custom-flam', notes: [{ at: 0, hand: 'R', accent: true, grace: { type: 'flam', hand: 'L' } }] };
    const r = buildSongPattern(song([{ patternId: flam.id, repeats: 2 }]), (id) => (id === flam.id ? flam : undefined));
    expect(r.ok && r.pattern.notes[1]).toEqual({ at: 4, hand: 'R', accent: true, grace: { type: 'flam', hand: 'L' } });
  });

  it('uses a common click grid for mixed subdivisions', () => {
    expect(build([{ patternId: eighths.id, repeats: 1 }, { patternId: single.id, repeats: 1 }]).subdivision).toBe(4);
    expect(build([{ patternId: single.id, repeats: 1 }, { patternId: four.id, repeats: 1 }]).subdivision).toBe(1);
  });

  it('rejects missing patterns and mixed time signatures', () => {
    const missing = buildSongPattern(song([{ patternId: 'custom-gone', repeats: 1 }]), lookup);
    expect(missing.ok).toBe(false);
    expect(!missing.ok && missing.errors[0]).toMatch(/Part 1/);

    const mixed = buildSongPattern(song([{ patternId: single.id, repeats: 1 }, { patternId: waltz.id, repeats: 1 }]), lookup);
    expect(!mixed.ok && mixed.errors[0]).toMatch(/3\/4.*4\/4/);
  });
});

describe('draftToSong and validation', () => {
  it('creates a valid song', () => {
    const r = draftToSong({ ...withParts(single.id), name: '  Warm-up ' }, 'composed-x', '2026-01-01', lookup);
    expect(r.ok && r.song).toEqual({
      formatVersion: 1,
      id: 'composed-x',
      name: 'Warm-up',
      parts: [{ patternId: single.id, repeats: 1 }],
      createdAt: '2026-01-01',
    });
  });

  it('reports a missing name and missing parts', () => {
    const r = draftToSong(createSongDraft(), 'composed-x', '2026-01-01', lookup);
    expect(!r.ok && r.errors).toEqual(['Please enter a name.', 'Add at least one pattern.']);
  });

  it('rejects broken stored songs', () => {
    expect(validateComposedSong(song([{ patternId: single.id, repeats: 2 }]))).toEqual([]);
    expect(validateComposedSong(null)).not.toEqual([]);
    expect(validateComposedSong({ ...song([]), id: 'custom-1' })).toContain('Song has no valid id.');
    expect(validateComposedSong(song([{ patternId: single.id, repeats: 0 }]))).toContain(`Repeats must be 1 to ${MAX_REPEATS}.`);
  });
});

describe('solo parts', () => {
  const solo = { patternId: SOLO_PART_ID, repeats: 1 };

  it('repeats a solo like any other part', () => {
    const d = withParts(single.id, SOLO_PART_ID, SOLO_PART_ID, paradiddle.id);
    expect(d.parts).toEqual([{ patternId: single.id, repeats: 1 }, { ...solo, repeats: 2 }, { patternId: paradiddle.id, repeats: 1 }]);
    expect(setRepeats(d, 1, 3).parts[1].repeats).toBe(3);
  });

  it('plays one empty bar in the song\'s time signature, marked as a part', () => {
    const p = build([{ patternId: waltz.id, repeats: 1 }, solo, { patternId: waltz.id, repeats: 2 }]);
    expect(p.lengthBeats).toBe(12);
    expect(p.notes.map((n) => n.at)).toEqual([0, 6, 9]);
    expect(p.sections?.map((s) => [s.at, s.name, s.patternId])).toEqual([
      [0, 'Waltz', waltz.id],
      [3, 'Solo', SOLO_PART_ID],
      [6, 'Waltz', waltz.id],
      [9, 'Waltz', waltz.id],
    ]);
    expect(p.subdivision).toBe(waltz.subdivision);
  });

  it('may start a song, but a song of solos only is rejected', () => {
    expect(build([solo, { patternId: single.id, repeats: 1 }]).sections?.[0].name).toBe('Solo');
    const r = draftToSong({ id: null, name: 'Solo', parts: [solo] }, 'composed-x', '2026-01-01T00:00:00.000Z', lookup);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toContain('A song needs at least one pattern besides solos.');
  });

  it('counts parts with solos when reporting a part', () => {
    const r = buildSongPattern(song([{ patternId: single.id, repeats: 1 }, solo, { patternId: waltz.id, repeats: 1 }]), lookup);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('Part 3:');
  });

  it('plays a repeated solo bar by bar', () => {
    expect(validateComposedSong(song([{ patternId: single.id, repeats: 1 }, { ...solo, repeats: 2 }]))).toEqual([]);
    const p = build([{ patternId: waltz.id, repeats: 1 }, { ...solo, repeats: 2 }]);
    expect(p.lengthBeats).toBe(9);
    expect(p.sections?.map((s) => [s.at, s.patternId, s.repeat])).toEqual([
      [0, waltz.id, 0],
      [3, SOLO_PART_ID, 0],
      [6, SOLO_PART_ID, 1],
    ]);
  });

  it('tells the sequencer which bars are solos', () => {
    const p = build([{ patternId: single.id, repeats: 1 }, solo, { patternId: single.id, repeats: 1 }]);
    const seq = new Sequencer({ pattern: p, bpm: 60, startTime: 0, bars: 3, clickGrid: 'quarter' });
    // Count-in 0..4 s, then one bar per 4 s.
    expect(seq.soloSpans(0, Infinity)).toEqual([{ start: 8, end: 12 }]);
    expect(seq.soloSpans(0, 7)).toEqual([]);
    expect(seq.notesUntil(Infinity).map((n) => n.bar)).not.toContain(1);
  });
});
