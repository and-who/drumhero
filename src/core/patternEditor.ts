// Pattern editing: a grid-based draft that converts to and from `Pattern`.
// Pure TypeScript: no React, no browser APIs. All operations return new drafts.
import type { GraceNote, Hand, Pattern, PatternNote } from './model';

export const TIME_SIGNATURES: ReadonlyArray<[number, number]> = [
  [2, 4],
  [3, 4],
  [4, 4],
  [5, 4],
  [6, 8],
  [7, 8],
];

export const SUBDIVISIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 2, label: '8ths' },
  { value: 4, label: '16ths' },
  { value: 8, label: '32nds' },
  { value: 3, label: '8th triplets' },
  { value: 6, label: '16th triplets' },
];

export const MAX_BARS = 4;

/** IDs of custom patterns start with this prefix, so they never collide with built-in rudiments. */
export const CUSTOM_ID_PREFIX = 'custom-';

export type GraceType = GraceNote['type'];

export interface Stroke {
  hand: Hand;
  accent: boolean;
  grace: GraceType | null;
}

export type Cell = Stroke | null;

export interface Draft {
  /** null until the pattern is saved for the first time. */
  id: string | null;
  name: string;
  timeSignature: [number, number];
  subdivision: number;
  bars: number;
  /** One entry per grid step across all bars. */
  cells: Cell[];
}

/** Result of an operation that may drop strokes (grid change, shorter length, too long sticking). */
export interface EditResult {
  draft: Draft;
  /** Number of strokes (or sticking characters) that were dropped. */
  lost: number;
}

const EPS = 1e-6;

export function isCustomPatternId(id: string): boolean {
  return id.startsWith(CUSTOM_ID_PREFIX);
}

/** Length of one bar in beats (quarter notes). */
export function beatsPerBar([num, den]: [number, number]): number {
  return (num * 4) / den;
}

/** Grid steps per bar, or null if the subdivision does not fit the bar evenly (e.g. 7/8 with 8th triplets). */
export function cellsPerBar(timeSignature: [number, number], subdivision: number): number | null {
  const n = beatsPerBar(timeSignature) * subdivision;
  return Number.isInteger(n) ? n : null;
}

export function isAllowedTimeSignature(ts: unknown): ts is [number, number] {
  return Array.isArray(ts) && TIME_SIGNATURES.some(([n, d]) => ts[0] === n && ts[1] === d && ts.length === 2);
}

export function isAllowedSubdivision(sub: unknown): sub is number {
  return SUBDIVISIONS.some((s) => s.value === sub);
}

/** Whether the editor can lay out this time signature and subdivision as a grid. */
export function isValidGrid(timeSignature: [number, number], subdivision: number): boolean {
  return cellsPerBar(timeSignature, subdivision) !== null;
}

function gridSize(timeSignature: [number, number], subdivision: number, bars: number): number {
  const perBar = cellsPerBar(timeSignature, subdivision);
  if (perBar === null) throw new Error(`${timeSignature.join('/')} cannot be split into ${subdivision} steps per beat`);
  return perBar * bars;
}

export function createDraft(): Draft {
  return { id: null, name: '', timeSignature: [4, 4], subdivision: 4, bars: 1, cells: Array(16).fill(null) };
}

export function strokeCount(draft: Draft): number {
  return draft.cells.filter((c) => c !== null).length;
}

/** Parses a sticking string like "RLRR LRLL". Spaces are ignored, "-", "." and "_" are rests. */
export function parseSticking(sticking: string): Array<Hand | null> | null {
  const out: Array<Hand | null> = [];
  for (const ch of sticking.replace(/\s/g, '').toUpperCase()) {
    if (ch === 'R' || ch === 'L') out.push(ch);
    else if (ch === '-' || ch === '.' || ch === '_') out.push(null);
    else return null;
  }
  return out;
}

/** Loads a pattern into a draft. Fails if the notes do not sit on a single grid the editor supports. */
export function draftFromPattern(pattern: Pattern): { ok: true; draft: Draft } | { ok: false; error: string } {
  const errors = validatePattern(pattern);
  if (errors.length > 0) return { ok: false, error: errors.join(' ') };
  const { timeSignature, subdivision } = pattern;
  const perBar = cellsPerBar(timeSignature, subdivision);
  if (perBar === null) return { ok: false, error: 'Time signature and subdivision do not form a grid.' };
  const bars = pattern.lengthBeats / beatsPerBar(timeSignature);
  if (!Number.isInteger(bars) || bars < 1 || bars > MAX_BARS) {
    return { ok: false, error: `Pattern length must be 1 to ${MAX_BARS} whole bars.` };
  }
  const cells: Cell[] = Array(perBar * bars).fill(null);
  for (const n of pattern.notes) {
    const pos = n.at * subdivision;
    const i = Math.round(pos);
    if (Math.abs(pos - i) > EPS) return { ok: false, error: 'Pattern has notes off the grid.' };
    cells[i] = { hand: n.hand, accent: !!n.accent, grace: n.grace?.type ?? null };
  }
  return {
    ok: true,
    draft: { id: pattern.id, name: pattern.name, timeSignature: [...timeSignature], subdivision, bars, cells },
  };
}

function withCell(draft: Draft, index: number, cell: Cell): Draft {
  if (index < 0 || index >= draft.cells.length) return draft;
  const cells = draft.cells.slice();
  cells[index] = cell;
  return { ...draft, cells };
}

/** Sets a cell to a stroke with the given hand (keeping accent and grace note) or clears it. */
export function setCell(draft: Draft, index: number, hand: Hand | null): Draft {
  const cur = draft.cells[index];
  return withCell(draft, index, hand === null ? null : { accent: false, grace: null, ...cur, hand });
}

/** Cycles a cell: empty → R → L → empty. */
export function cycleCell(draft: Draft, index: number): Draft {
  const hand = draft.cells[index]?.hand;
  return setCell(draft, index, hand === undefined ? 'R' : hand === 'R' ? 'L' : null);
}

/** Toggles the accent of a stroke. Empty cells are left alone. */
export function toggleAccent(draft: Draft, index: number): Draft {
  const cur = draft.cells[index];
  return cur ? withCell(draft, index, { ...cur, accent: !cur.accent }) : draft;
}

/** Sets or removes the grace note of a stroke. It is always played by the other hand. */
export function setGrace(draft: Draft, index: number, grace: GraceType | null): Draft {
  const cur = draft.cells[index];
  return cur ? withCell(draft, index, { ...cur, grace }) : draft;
}

export function clearDraft(draft: Draft): Draft {
  return { ...draft, cells: draft.cells.map(() => null) };
}

/** Fills the grid from the start with a sticking string and clears the rest. */
export function fillSticking(draft: Draft, sticking: string): EditResult | null {
  const hands = parseSticking(sticking);
  if (!hands) return null;
  const cells: Cell[] = draft.cells.map((_, i) => {
    const hand = hands[i] ?? null;
    return hand ? { hand, accent: false, grace: null } : null;
  });
  const lost = hands.slice(draft.cells.length).filter((h) => h !== null).length;
  return { draft: { ...draft, cells }, lost };
}

/**
 * Lays the strokes out on a new grid. Strokes keep their bar and their position within the bar
 * and move to the nearest new step. Strokes beyond the new bar or length, and strokes that
 * collide on one step (the closer one wins), are dropped and counted.
 */
function reshape(draft: Draft, timeSignature: [number, number], subdivision: number, bars: number): EditResult {
  const oldPerBar = draft.cells.length / draft.bars;
  const newPerBar = gridSize(timeSignature, subdivision, 1);
  const cells: Cell[] = Array(newPerBar * bars).fill(null);
  const distance: number[] = [];
  let lost = 0;
  draft.cells.forEach((cell, i) => {
    if (!cell) return;
    const bar = Math.floor(i / oldPerBar);
    const pos = ((i % oldPerBar) / draft.subdivision) * subdivision;
    const step = Math.round(pos);
    if (bar >= bars || step >= newPerBar) {
      lost++;
      return;
    }
    const target = bar * newPerBar + step;
    const d = Math.abs(pos - step);
    if (cells[target] === null) {
      cells[target] = cell;
      distance[target] = d;
    } else {
      lost++;
      if (d < distance[target] - EPS) {
        cells[target] = cell;
        distance[target] = d;
      }
    }
  });
  return { draft: { ...draft, timeSignature: [...timeSignature], subdivision, bars, cells }, lost };
}

export function setTimeSignature(draft: Draft, timeSignature: [number, number]): EditResult {
  return reshape(draft, timeSignature, draft.subdivision, draft.bars);
}

export function setSubdivision(draft: Draft, subdivision: number): EditResult {
  return reshape(draft, draft.timeSignature, subdivision, draft.bars);
}

export function setBars(draft: Draft, bars: number): EditResult {
  if (!Number.isInteger(bars) || bars < 1 || bars > MAX_BARS) throw new Error(`Bars must be 1 to ${MAX_BARS}`);
  return reshape(draft, draft.timeSignature, draft.subdivision, bars);
}

const opposite = (hand: Hand): Hand => (hand === 'R' ? 'L' : 'R');

/** Turns a draft into a validated `Pattern` with the given id. */
export function draftToPattern(draft: Draft, id: string): { ok: true; pattern: Pattern } | { ok: false; errors: string[] } {
  const notes: PatternNote[] = [];
  draft.cells.forEach((cell, i) => {
    if (!cell) return;
    notes.push({
      at: i / draft.subdivision,
      hand: cell.hand,
      ...(cell.accent ? { accent: true } : {}),
      ...(cell.grace ? { grace: { type: cell.grace, hand: opposite(cell.hand) } } : {}),
    });
  });
  const pattern: Pattern = {
    formatVersion: 1,
    id,
    name: draft.name.trim(),
    timeSignature: [...draft.timeSignature],
    lengthBeats: beatsPerBar(draft.timeSignature) * draft.bars,
    subdivision: draft.subdivision,
    notes,
  };
  const errors = validatePattern(pattern);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, pattern };
}

const isHand = (h: unknown): h is Hand => h === 'L' || h === 'R';

/** Checks a pattern (e.g. loaded from storage). Returns human-readable errors; empty means valid. */
export function validatePattern(p: unknown): string[] {
  if (typeof p !== 'object' || p === null) return ['Pattern is not an object.'];
  const v = p as Record<string, unknown>;
  const errors: string[] = [];
  if (v.formatVersion !== 1) errors.push('Unknown format version.');
  if (typeof v.id !== 'string' || v.id === '') errors.push('Pattern has no id.');
  if (typeof v.name !== 'string' || v.name.trim() === '') errors.push('Please enter a name.');
  if (!isAllowedTimeSignature(v.timeSignature)) errors.push('Unsupported time signature.');
  if (!isAllowedSubdivision(v.subdivision)) errors.push('Unsupported subdivision.');
  const length = v.lengthBeats;
  if (typeof length !== 'number' || !Number.isFinite(length) || length <= 0) errors.push('Invalid pattern length.');
  if (!Array.isArray(v.notes)) return [...errors, 'Pattern has no note list.'];
  if (v.notes.length === 0) errors.push('Add at least one stroke.');

  let prev = -Infinity;
  for (const n of v.notes as unknown[]) {
    const note = (typeof n === 'object' && n !== null ? n : {}) as Record<string, unknown>;
    const at = note.at;
    if (typeof at !== 'number' || !Number.isFinite(at)) {
      errors.push('A note has no valid position.');
      break;
    }
    if (typeof length === 'number' && (at < 0 || at >= length)) errors.push(`Note at beat ${at} is outside the pattern.`);
    if (at < prev - EPS) errors.push('Notes are not sorted.');
    else if (Math.abs(at - prev) <= EPS) errors.push(`Two notes share the position ${at}.`);
    prev = at;
    if (!isHand(note.hand)) errors.push('A note has no valid hand.');
    if (note.accent !== undefined && typeof note.accent !== 'boolean') errors.push('A note has an invalid accent.');
    if (note.grace !== undefined) {
      const g = note.grace as Record<string, unknown> | null;
      if (!g || (g.type !== 'flam' && g.type !== 'drag') || !isHand(g.hand)) errors.push('A note has an invalid grace note.');
    }
  }
  return [...new Set(errors)];
}
