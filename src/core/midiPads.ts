// MIDI pad assignment: which note numbers count as left or right hand. Pure TypeScript.
import type { Hand, Settings } from './model';

export type MidiConfig = Settings['midi'];

/**
 * What a note-on from `note` means in a run:
 * - no pads assigned at all: every pad counts, hands are not told apart (null)
 * - otherwise: assigned pads give their hand, unassigned pads are ignored ('ignore')
 */
export function padHand(cfg: MidiConfig, note: number): Hand | null | 'ignore' {
  if (cfg.leftNotes.length === 0 && cfg.rightNotes.length === 0) return null;
  if (cfg.leftNotes.includes(note)) return 'L';
  if (cfg.rightNotes.includes(note)) return 'R';
  return 'ignore';
}

/** Hands can only be judged when both hands have at least one pad. */
export function isHandAware(cfg: MidiConfig): boolean {
  return cfg.leftNotes.length > 0 && cfg.rightNotes.length > 0;
}

/** Assigns a pad to one hand (removing it from the other) or unassigns it (side null). */
export function assignPad(cfg: MidiConfig, note: number, side: Hand | null): MidiConfig {
  const without = (notes: number[]) => notes.filter((n) => n !== note);
  const add = (notes: number[]) => [...without(notes), note].sort((a, b) => a - b);
  return {
    ...cfg,
    leftNotes: side === 'L' ? add(cfg.leftNotes) : without(cfg.leftNotes),
    rightNotes: side === 'R' ? add(cfg.rightNotes) : without(cfg.rightNotes),
  };
}

export function padSide(cfg: MidiConfig, note: number): Hand | null {
  return cfg.leftNotes.includes(note) ? 'L' : cfg.rightNotes.includes(note) ? 'R' : null;
}

function isNoteList(v: unknown): v is number[] {
  return Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 127);
}

/**
 * Upgrades stored MIDI settings: before multiple pads per hand, they held one
 * `leftNote` / `rightNote` (number | null). Unknown shapes fall back to no assignment.
 */
export function migrateMidiSettings(stored: unknown): MidiConfig {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  const inputId = typeof s.inputId === 'string' ? s.inputId : null;
  if (isNoteList(s.leftNotes) || isNoteList(s.rightNotes)) {
    let cfg: MidiConfig = { leftNotes: [], rightNotes: [], inputId };
    for (const n of isNoteList(s.leftNotes) ? s.leftNotes : []) cfg = assignPad(cfg, n, 'L');
    for (const n of isNoteList(s.rightNotes) ? s.rightNotes : []) cfg = assignPad(cfg, n, 'R');
    return cfg;
  }
  // The old format allowed the same note for both hands (timing only), which means no assignment now.
  if (s.leftNote === s.rightNote) return { leftNotes: [], rightNotes: [], inputId };
  const one = (v: unknown) => (isNoteList([v]) ? [v as number] : []);
  return { leftNotes: one(s.leftNote), rightNotes: one(s.rightNote), inputId };
}

/** General MIDI percussion names (channel 10), which most e-drum kits follow by default. */
const GM_DRUMS: Record<number, string> = {
  35: 'Acoustic Bass Drum',
  36: 'Bass Drum',
  37: 'Side Stick',
  38: 'Snare',
  39: 'Hand Clap',
  40: 'Snare (rim)',
  41: 'Low Floor Tom',
  42: 'Closed Hi-Hat',
  43: 'High Floor Tom',
  44: 'Pedal Hi-Hat',
  45: 'Low Tom',
  46: 'Open Hi-Hat',
  47: 'Low-Mid Tom',
  48: 'Hi-Mid Tom',
  49: 'Crash Cymbal 1',
  50: 'High Tom',
  51: 'Ride Cymbal',
  52: 'China Cymbal',
  53: 'Ride Bell',
  54: 'Tambourine',
  55: 'Splash Cymbal',
  56: 'Cowbell',
  57: 'Crash Cymbal 2',
  59: 'Ride Cymbal 2',
};

/** Typical pad name for a note number, or null if it is not a standard drum note. */
export function gmDrumName(note: number): string | null {
  return GM_DRUMS[note] ?? null;
}
