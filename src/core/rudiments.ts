import type { Pattern, PatternNote } from './model';
import { parseSticking } from './patternEditor';

/** Builds evenly spaced notes from a sticking string like "RLRR LRLL" (spaces ignored). */
function grid(sticking: string, perBeat: number, accents: number[] = []): PatternNote[] {
  const hands = parseSticking(sticking);
  if (!hands) throw new Error(`Invalid sticking: ${sticking}`);
  return hands.flatMap((hand, i) =>
    hand ? [{ at: i / perBeat, hand, ...(accents.includes(i) ? { accent: true } : {}) }] : [],
  );
}

function pattern(id: string, name: string, subdivision: number, notes: PatternNote[]): Pattern {
  return { formatVersion: 1, id, name, timeSignature: [4, 4], lengthBeats: 4, subdivision, notes };
}

export const RUDIMENTS: Pattern[] = [
  pattern('single-stroke-roll', 'Single Stroke Roll', 4, grid('RLRL RLRL RLRL RLRL', 4)),
  pattern('double-stroke-roll', 'Double Stroke Roll', 4, grid('RRLL RRLL RRLL RRLL', 4)),
  pattern('single-paradiddle', 'Single Paradiddle', 4, grid('RLRR LRLL RLRR LRLL', 4, [0, 4, 8, 12])),
  // Triplet grid: three strokes on beat 1 (3), fourth stroke accented on beat 2 (4), rest; mirrored on beats 3–4.
  pattern('single-stroke-four', 'Single Stroke Four', 3, [
    { at: 0, hand: 'R' },
    { at: 1 / 3, hand: 'L' },
    { at: 2 / 3, hand: 'R' },
    { at: 1, hand: 'L', accent: true },
    { at: 2, hand: 'L' },
    { at: 2 + 1 / 3, hand: 'R' },
    { at: 2 + 2 / 3, hand: 'L' },
    { at: 3, hand: 'R', accent: true },
  ]),
];
