// Composed songs: rudiments and custom patterns played one after another, each a number of times.
// Pure TypeScript: no React, no browser APIs. All operations return new drafts.
import { SOLO_PART_ID, type ComposedSong, type Pattern, type PatternNote, type PatternSection, type SongPart } from './model';
import { beatsPerBar, isAllowedSubdivision } from './patternEditor';

/** IDs of composed songs start with this prefix, so they never collide with patterns or imported songs. */
export const COMPOSED_ID_PREFIX = 'composed-';

export const MAX_REPEATS = 32;
export const MAX_PARTS = 64;

const EPS = 1e-6;

/** Looks up a rudiment or custom pattern by id. */
export type PatternLookup = (id: string) => Pattern | undefined;

export interface SongDraft {
  /** null until the song is saved for the first time. */
  id: string | null;
  name: string;
  parts: SongPart[];
}

export function isComposedSongId(id: string): boolean {
  return id.startsWith(COMPOSED_ID_PREFIX);
}

export function createSongDraft(): SongDraft {
  return { id: null, name: '', parts: [] };
}

export function draftFromSong(song: ComposedSong): SongDraft {
  return { id: song.id, name: song.name, parts: song.parts.map((p) => ({ ...p })) };
}

const clampRepeats = (n: number) => Math.max(1, Math.min(MAX_REPEATS, Math.round(n)));

export function isSoloPart(part: Pick<SongPart, 'patternId'>): boolean {
  return part.patternId === SOLO_PART_ID;
}

/** Name of a solo part, in markers and announcements. */
export const SOLO_NAME = 'Solo';

/**
 * Appends a pattern. If the last part already plays it, that part gets one more repeat instead.
 * A solo is always one bar, so a solo right after a solo is not added.
 */
export function addPart(draft: SongDraft, patternId: string): SongDraft {
  const last = draft.parts[draft.parts.length - 1];
  if (patternId === SOLO_PART_ID) {
    if (last && isSoloPart(last)) return draft;
  } else if (last?.patternId === patternId && last.repeats < MAX_REPEATS) {
    return setRepeats(draft, draft.parts.length - 1, last.repeats + 1);
  }
  if (draft.parts.length >= MAX_PARTS) return draft;
  return { ...draft, parts: [...draft.parts, { patternId, repeats: 1 }] };
}

export function removePart(draft: SongDraft, index: number): SongDraft {
  return { ...draft, parts: draft.parts.filter((_, i) => i !== index) };
}

/** Moves a part by `delta` positions (e.g. -1 = up). Out-of-range moves leave the draft unchanged. */
export function movePart(draft: SongDraft, index: number, delta: number): SongDraft {
  const to = index + delta;
  if (index < 0 || index >= draft.parts.length || to < 0 || to >= draft.parts.length) return draft;
  const parts = draft.parts.slice();
  const [part] = parts.splice(index, 1);
  parts.splice(to, 0, part);
  return { ...draft, parts };
}

/** Sets how often a part is played, clamped to 1..MAX_REPEATS. A solo is always played once. */
export function setRepeats(draft: SongDraft, index: number, repeats: number): SongDraft {
  if (index < 0 || index >= draft.parts.length || !Number.isFinite(repeats)) return draft;
  if (isSoloPart(draft.parts[index])) return draft;
  const parts = draft.parts.slice();
  parts[index] = { ...parts[index], repeats: clampRepeats(repeats) };
  return { ...draft, parts };
}

/** Number of bars a pattern lasts, played `repeats` times. */
export function partBars(pattern: Pattern, repeats = 1): number {
  return (pattern.lengthBeats / beatsPerBar(pattern.timeSignature)) * repeats;
}

/** Structural check of a song (e.g. loaded from storage). Returns human-readable errors; empty means valid. */
export function validateComposedSong(v: unknown): string[] {
  if (typeof v !== 'object' || v === null) return ['Song is not an object.'];
  const s = v as Record<string, unknown>;
  const errors: string[] = [];
  if (s.formatVersion !== 1) errors.push('Unknown format version.');
  if (typeof s.id !== 'string' || !isComposedSongId(s.id)) errors.push('Song has no valid id.');
  if (typeof s.name !== 'string' || s.name.trim() === '') errors.push('Please enter a name.');
  if (!Array.isArray(s.parts)) return [...errors, 'Song has no part list.'];
  if (s.parts.length === 0) errors.push('Add at least one pattern.');
  if (s.parts.length > MAX_PARTS) errors.push(`A song can have at most ${MAX_PARTS} parts.`);
  let solos = 0;
  for (const p of s.parts as unknown[]) {
    const part = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
    const r = part.repeats;
    if (typeof part.patternId !== 'string' || part.patternId === '') errors.push('A part has no pattern.');
    if (typeof r !== 'number' || !Number.isInteger(r) || r < 1 || r > MAX_REPEATS) {
      errors.push(`Repeats must be 1 to ${MAX_REPEATS}.`);
    }
    if (part.patternId === SOLO_PART_ID) {
      solos++;
      if (r !== 1) errors.push('A solo is played once.');
    }
  }
  if (s.parts.length > 0 && solos === s.parts.length) errors.push('A song needs at least one pattern besides solos.');
  return [...new Set(errors)];
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * Click grid for parts with different subdivisions: the least common multiple if it is a supported
 * subdivision (e.g. 8ths + 16ths → 16ths), otherwise 1 (the subdivision click then only plays beats).
 */
function commonSubdivision(subdivisions: number[]): number {
  const lcm = subdivisions.reduce((a, b) => (a * b) / gcd(a, b));
  return isAllowedSubdivision(lcm) ? lcm : 1;
}

/**
 * Flattens a song into one long pattern (one cycle = the whole song), which the Sequencer and the
 * Judge play like any other pattern. The pattern gets the song's id, so runs and highscores are
 * stored per song. All parts must share one time signature and last whole bars.
 */
export function buildSongPattern(
  song: Pick<ComposedSong, 'id' | 'name' | 'parts'>,
  lookup: PatternLookup,
): { ok: true; pattern: Pattern } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (song.parts.length === 0) errors.push('Add at least one pattern.');
  else if (song.parts.every(isSoloPart)) errors.push('A song needs at least one pattern besides solos.');
  // Solos take the song's time signature, so they are resolved once it is known.
  const resolved: Array<{ pattern: Pattern; repeats: number; part: number }> = [];
  song.parts.forEach((part, i) => {
    if (isSoloPart(part)) return;
    const pattern = lookup(part.patternId);
    if (!pattern) errors.push(`Part ${i + 1}: the pattern no longer exists. Remove the part or pick another pattern.`);
    else resolved.push({ pattern, repeats: part.repeats, part: i });
  });

  const timeSignature = resolved[0]?.pattern.timeSignature;
  resolved.forEach(({ pattern, part: i }) => {
    if (!timeSignature) return;
    const bars = partBars(pattern);
    if (Math.abs(bars - Math.round(bars)) > EPS) errors.push(`"${pattern.name}" does not fill whole bars.`);
    if (pattern.timeSignature[0] !== timeSignature[0] || pattern.timeSignature[1] !== timeSignature[1]) {
      errors.push(
        `Part ${i + 1}: "${pattern.name}" is in ${pattern.timeSignature.join('/')}, but the song is in ` +
          `${timeSignature.join('/')}. All parts need the same time signature.`,
      );
    }
  });
  if (errors.length > 0 || !timeSignature) return { ok: false, errors: [...new Set(errors)] };

  const solo = soloPattern(timeSignature);
  const byPart = new Map(resolved.map((r) => [r.part, r]));
  const parts = song.parts.map((part, i) => (isSoloPart(part) ? { pattern: solo, repeats: 1 } : byPart.get(i)!));
  const notes: PatternNote[] = [];
  const sections: PatternSection[] = [];
  let offset = 0;
  for (const { pattern, repeats } of parts) {
    for (let r = 0; r < repeats; r++) {
      sections.push({ at: offset, name: pattern.name, patternId: pattern.id, repeat: r, repeats });
      for (const n of pattern.notes) {
        notes.push({ ...n, at: n.at + offset, ...(n.grace ? { grace: { ...n.grace } } : {}) });
      }
      offset += pattern.lengthBeats;
    }
  }
  return {
    ok: true,
    pattern: {
      formatVersion: 1,
      id: song.id,
      name: song.name.trim(),
      timeSignature: [timeSignature[0], timeSignature[1]],
      lengthBeats: offset,
      subdivision: commonSubdivision(resolved.map((r) => r.pattern.subdivision)),
      notes,
      sections,
    },
  };
}

/** The pattern a solo part plays: one empty bar in the song's time signature. */
function soloPattern(timeSignature: [number, number]): Pattern {
  return {
    formatVersion: 1,
    id: SOLO_PART_ID,
    name: SOLO_NAME,
    timeSignature,
    lengthBeats: beatsPerBar(timeSignature),
    subdivision: 1,
    notes: [],
  };
}

/** Turns a draft into a validated song. The parts must resolve to a playable pattern. */
export function draftToSong(
  draft: SongDraft,
  id: string,
  createdAt: string,
  lookup: PatternLookup,
): { ok: true; song: ComposedSong } | { ok: false; errors: string[] } {
  const song: ComposedSong = {
    formatVersion: 1,
    id,
    name: draft.name.trim(),
    parts: draft.parts.map((p) => ({ ...p })),
    createdAt,
  };
  const errors = validateComposedSong(song);
  const built = buildSongPattern(song, lookup);
  if (!built.ok) errors.push(...built.errors);
  const unique = [...new Set(errors)];
  return unique.length > 0 ? { ok: false, errors: unique } : { ok: true, song };
}
