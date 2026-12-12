import type { Pattern, PatternNote } from './model';

/**
 * Builds evenly spaced notes from a sticking string like ">RLRR >LRLL" (spaces ignored).
 * Each step is R, L or a rest (-), optionally prefixed by > (accent) and then f (flam) or d (drag);
 * grace notes are played by the other hand.
 */
function grid(sticking: string, perBeat: number): PatternNote[] {
  const compact = sticking.replace(/\s/g, '');
  const steps = [...compact.matchAll(/(>?)([fd]?)([RL-])/g)];
  if (steps.map((m) => m[0]).join('') !== compact) throw new Error(`Invalid sticking: ${sticking}`);
  return steps.flatMap(([, accent, grace, hand], i) => {
    if (hand === '-') return [];
    const note: PatternNote = { at: i / perBeat, hand: hand as 'R' | 'L' };
    if (accent) note.accent = true;
    if (grace) note.grace = { type: grace === 'f' ? 'flam' : 'drag', hand: hand === 'R' ? 'L' : 'R' };
    return [note];
  });
}

function pattern(id: string, name: string, subdivision: number, notes: PatternNote[], lengthBeats = 4): Pattern {
  return { formatVersion: 1, id, name, timeSignature: [4, 4], lengthBeats, subdivision, notes };
}

/**
 * Library groups in learning order, after Dr. John Wooton's four-tier rudimental learning sequence
 * (Vic Firth, "40 Essential Rudiments"). Tier 1 also holds the note values, a start before the rudiments.
 */
export const RUDIMENT_TIERS: ReadonlyArray<{ name: string; patterns: Pattern[] }> = [
  {
    name: 'Tier 1',
    patterns: [
      // Note values: alternating hands on the plain grid.
      pattern('whole-notes', 'Whole Notes', 2, grid('R------- L-------', 2), 8),
      pattern('half-notes', 'Half Notes', 2, grid('R---L---', 2)),
      pattern('quarter-notes', 'Quarter Notes', 2, grid('R-L-R-L-', 2)),
      pattern('eighth-notes', '8th Notes', 2, grid('RLRL RLRL', 2)),
      pattern('eighth-triplets', '8th-Note Triplets', 3, grid('RLR LRL RLR LRL', 3)),
      pattern('sixteenth-notes', '16th Notes', 4, grid('>RLRL >RLRL >RLRL >RLRL', 4)),
      pattern('sixteenth-triplets', '16th-Note Triplets', 6, grid('RLRLRL RLRLRL RLRLRL RLRLRL', 6)),
      pattern('single-stroke-roll', 'Single Stroke Roll', 4, grid('RLRL RLRL RLRL RLRL', 4)),
      pattern('double-stroke-roll', 'Double Stroke Roll', 4, grid('RRLL RRLL RRLL RRLL', 4)),
      pattern('single-paradiddle', 'Single Paradiddle', 4, grid('>RLRR >LRLL >RLRR >LRLL', 4)),
      pattern('flam', 'Flam', 2, grid('fR- fL- fR- fL-', 2)),
      pattern('drag', 'Drag', 2, grid('dR- dL- dR- dL-', 2)),
    ],
  },
  {
    name: 'Tier 2',
    patterns: [
      // Triplet grid: three strokes on beat 1, fourth stroke accented on beat 2, rest; mirrored on beats 3–4.
      pattern('single-stroke-four', 'Single Stroke Four', 3, grid('RLR >L-- LRL >R--', 3)),
      pattern('single-stroke-seven', 'Single Stroke Seven', 3, grid('RLR LRL >R-- --- LRL RLR >L-- ---', 3), 8),
      pattern('double-paradiddle', 'Double Paradiddle', 3, grid('>RLRLRR >LRLRLL', 3)),
      pattern('triple-paradiddle', 'Triple Paradiddle', 4, grid('>RLRL RLRR >LRLR LRLL', 4)),
      pattern('paradiddle-diddle', 'Paradiddle-Diddle', 3, grid('>RLRRLL >RLRRLL', 3)),
      pattern('five-stroke-roll', '5 Stroke Roll', 4, grid('RRLL >R--- LLRR >L---', 4)),
      pattern('seven-stroke-roll', '7 Stroke Roll', 4, grid('RRLL RR>L- LLRR LL>R-', 4)),
      pattern('nine-stroke-roll', '9 Stroke Roll', 4, grid('RRLL RRLL >R--- ---- LLRR LLRR >L--- ----', 4), 8),
      pattern('flam-tap', 'Flam Tap', 4, grid('>fRR >fLL >fRR >fLL >fRR >fLL >fRR >fLL', 4)),
      pattern('flam-accent', 'Flam Accent', 3, grid('>fRLR >fLRL >fRLR >fLRL', 3)),
      pattern('single-drag-tap', 'Single Drag Tap', 4, grid('dRL>R- dLR>L- dRL>R- dLR>L-', 4)),
    ],
  },
  {
    name: 'Tier 3',
    patterns: [
      pattern('six-stroke-roll', '6 Stroke Roll', 4, grid('>RLL RR>L- >RLL RR>L-', 4)),
      pattern('ten-stroke-roll', '10 Stroke Roll', 4, grid('RRLL RRLL >R->L- ----', 4)),
      pattern('eleven-stroke-roll', '11 Stroke Roll', 4, grid('RRLL RRLL RR>L- ----', 4)),
      pattern('thirteen-stroke-roll', '13 Stroke Roll', 4, grid('RRLL RRLL RRLL >R--- LLRR LLRR LLRR >L---', 4), 8),
      pattern('flammed-mill', 'Flammed Mill', 4, grid('>fRRLR >fLLRL >fRRLR >fLLRL', 4)),
      pattern('swiss-army-triplet', 'Swiss Army Triplet', 3, grid('>fRRL >fRRL >fRRL >fRRL', 3)),
      pattern('flamacue', 'Flamacue', 4, grid('fR>LRL fR--- fL>RLR fL---', 4)),
    ],
  },
  {
    name: 'Tier 4',
    patterns: [
      pattern('triple-stroke-roll', 'Triple Stroke Roll', 6, grid('RRRLLL RRRLLL RRRLLL RRRLLL', 6)),
      pattern('flam-paradiddle', 'Flam Paradiddle', 4, grid('>fRLRR >fLRLL >fRLRR >fLRLL', 4)),
      pattern('pataflafla', 'Patafla-Fla', 4, grid('fRLRfL fRLRfL fRLRfL fRLRfL', 4)),
      pattern('flam-paradiddle-diddle', 'Flam Paradiddle-Diddle', 3, grid('>fRLRRLL >fLRLLRR', 3)),
      // 16th-note triplet into an accented 8th.
      pattern('single-ratamacue', 'Single Ratamacue', 6, grid('dRLR>L-- dLRL>R-- dRLR>L-- dLRL>R--', 6)),
      pattern('inverted-flam-tap', 'Inverted Flam Tap', 4, grid('fRLfLR fRLfLR fRLfLR fRLfLR', 4)),
    ],
  },
];

export const RUDIMENTS: Pattern[] = RUDIMENT_TIERS.flatMap((t) => t.patterns);
