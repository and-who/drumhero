// Stroke sound per input: keyboard keys, MIDI pads and the microphone. Pure TypeScript.
import type { Hand, HitSound, InputKind, Settings } from './model';

export type SoundConfig = Settings['sounds'];

/** Every stroke without an own assignment sounds like this. */
export const DEFAULT_HIT_SOUND: HitSound = 'tabla';

/** All sounds in the order the pickers list them. */
export const HIT_SOUNDS: ReadonlyArray<{ id: HitSound; label: string }> = [
  { id: 'tabla', label: 'Tabla' },
  { id: 'snare1', label: 'Snare 1' },
  { id: 'snare2', label: 'Snare 2' },
  { id: 'snare3', label: 'Snare 3' },
  { id: 'tom', label: 'Tom' },
  { id: 'kick', label: 'Bass' },
  { id: 'hihat', label: 'Hi-Hat' },
];

export function isHitSound(v: unknown): v is HitSound {
  return HIT_SOUNDS.some((s) => s.id === v);
}

/** Sound of a MIDI pad (the default if it has none). */
export function padSound(cfg: SoundConfig, note: number): HitSound {
  return cfg.pads.find((p) => p.note === note)?.sound ?? DEFAULT_HIT_SOUND;
}

/** Sets the sound of a MIDI pad. The default sound removes the entry, so the list only holds changes. */
export function setPadSound(cfg: SoundConfig, note: number, sound: HitSound): SoundConfig {
  const pads = cfg.pads.filter((p) => p.note !== note);
  if (sound !== DEFAULT_HIT_SOUND) pads.push({ note, sound });
  return { ...cfg, pads: pads.sort((a, b) => a.note - b.note) };
}

/** Gives all `notes` the same sound; pads not in `notes` keep theirs. */
export function setPadSounds(cfg: SoundConfig, notes: readonly number[], sound: HitSound): SoundConfig {
  return notes.reduce((c, note) => setPadSound(c, note, sound), cfg);
}

/**
 * The sound a stroke plays: keyboard strokes by key (hand), MIDI strokes by pad, microphone
 * strokes the microphone sound. A MIDI stroke without a note number gets the default.
 */
export function hitSoundFor(cfg: SoundConfig, kind: InputKind, hand: Hand | null, midiNote?: number): HitSound {
  if (kind === 'keyboard') return hand === 'R' ? cfg.keyboardRight : cfg.keyboardLeft;
  if (kind === 'mic') return cfg.mic;
  return midiNote === undefined ? DEFAULT_HIT_SOUND : padSound(cfg, midiNote);
}

/** Cleans stored sound settings: unknown sounds fall back to the default, invalid pad entries are dropped. */
export function normalizeSounds(stored: unknown): SoundConfig {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  const sound = (v: unknown) => (isHitSound(v) ? v : DEFAULT_HIT_SOUND);
  let cfg: SoundConfig = { keyboardLeft: sound(s.keyboardLeft), keyboardRight: sound(s.keyboardRight), mic: sound(s.mic), pads: [] };
  for (const p of Array.isArray(s.pads) ? s.pads : []) {
    const note = (p as { note?: unknown } | null)?.note;
    const padSnd = (p as { sound?: unknown } | null)?.sound;
    if (Number.isInteger(note) && (note as number) >= 0 && (note as number) <= 127 && isHitSound(padSnd)) {
      cfg = setPadSound(cfg, note as number, padSnd);
    }
  }
  return cfg;
}
