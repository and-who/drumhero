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

function pattern(id: string, name: string, subdivision: number, notes: PatternNote[], lengthBeats = 4): Pattern {
  return { formatVersion: 1, id, name, timeSignature: [4, 4], lengthBeats, subdivision, notes };
}

export const RUDIMENTS: Pattern[] = [
  // Note values: alternating hands on the plain grid, a good start before the rudiments.
  pattern('whole-notes', 'Whole Notes', 2, grid('R------- L-------', 2), 8),
  pattern('half-notes', 'Half Notes', 2, grid('R---L---', 2)),
  pattern('quarter-notes', 'Quarter Notes', 2, grid('R-L-R-L-', 2)),
  pattern('eighth-notes', '8th Notes', 2, grid('RLRL RLRL', 2)),
  pattern('eighth-triplets', '8th-Note Triplets', 3, grid('RLR LRL RLR LRL', 3)),
  pattern('sixteenth-notes', '16th Notes', 4, grid('RLRL RLRL RLRL RLRL', 4, [0, 4, 8, 12])),
  pattern('sixteenth-triplets', '16th-Note Triplets', 6, grid('RLRLRL RLRLRL RLRLRL RLRLRL', 6)),
  pattern('single-stroke-roll', 'Single Stroke Roll', 4, grid('RLRL RLRL RLRL RLRL', 4)),
  pattern('double-stroke-roll', 'Double Stroke Roll', 4, grid('RRLL RRLL RRLL RRLL', 4)),
  pattern('single-paradiddle', 'Single Paradiddle', 4, grid('RLRR LRLL RLRR LRLL', 4, [0, 4, 8, 12])),
  pattern('double-paradiddle', 'Double Paradiddle', 3, grid('RLRLRR LRLRLL', 3, [0, 6])),
  pattern('paradiddle-diddle', 'Paradiddle-Diddle', 3, grid('RLRRLL RLRRLL', 3, [0, 6])),
  pattern('triple-stroke-roll', 'Triple Stroke Roll', 6, grid('RRRLLL RRRLLL RRRLLL RRRLLL', 6)),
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
