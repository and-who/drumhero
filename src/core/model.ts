// Core data model. Pure TypeScript: no React, no browser APIs.
// All persisted formats carry a formatVersion so later versions can migrate them.

export type Hand = 'L' | 'R';

/** Grace notes (flam/drag) are modeled and displayed, but not judged in the prototype. */
export interface GraceNote {
  type: 'flam' | 'drag';
  hand: Hand;
}

export interface PatternNote {
  /** Position within the pattern in beats (quarter note = 1). Triplets use fractions, e.g. 1/3. */
  at: number;
  hand: Hand;
  accent?: boolean;
  grace?: GraceNote;
  /** Reserved for later multi-instrument patterns (e.g. 'snare', 'hihat'). */
  instrument?: string;
}

export interface Pattern {
  formatVersion: 1;
  id: string;
  name: string;
  /** e.g. [4, 4] */
  timeSignature: [number, number];
  /** Length of one pattern cycle in beats (quarter notes). Usually one bar. */
  lengthBeats: number;
  /** Notes per beat, used for the optional subdivision click and display grid (4 = 16ths, 3 = triplets). */
  subdivision: number;
  notes: PatternNote[];
  /** Where the patterns of a composed song start within the cycle. Absent: one pattern per cycle. */
  sections?: PatternSection[];
}

/** One play of a pattern inside a composed song: its start (beats) and which repeat of its part it is. */
export interface PatternSection {
  at: number;
  name: string;
  /** 0 = first play of the part. */
  repeat: number;
  repeats: number;
}

/** Where a pattern starts on the shared clock, for the marker on the lanes. */
export interface PatternMarker {
  time: number;
  /** True where a new part of a composed song starts (not a repeat, not a plain pattern cycle). */
  partStart: boolean;
  /** Part name at a part start, "2/4" at a repeat, null for plain pattern cycles. */
  label: string | null;
}

/** A pattern note placed on the shared clock (AudioContext time, seconds). */
export interface ScheduledNote {
  /** Running index across the whole run, starting at 0. */
  index: number;
  time: number;
  hand: Hand;
  accent: boolean;
  grace?: GraceNote;
  /** Bar number (0-based, count-in excluded). */
  bar: number;
  bpm: number;
}

/**
 * A level generated from an uploaded audio file. Its pattern spans the whole song as one cycle;
 * the audio itself is stored separately (it never leaves the device and is not part of exports).
 */
export interface Song {
  formatVersion: 1;
  /** Same as pattern.id, starts with 'song-'. */
  id: string;
  name: string;
  fileName: string;
  durationSec: number;
  /** Fixed tempo of the song (the music cannot be played faster or slower). */
  bpm: number;
  /** Audio time (s) of pattern beat 0; may be negative if the first bar starts before the audio. */
  firstBeatSec: number;
  pattern: Pattern;
  /** Options the pattern was generated with, so the analysis can be re-run and adjusted. */
  analysis: { sensitivity: number; bpmOverride: number | null };
  createdAt: string; // ISO date
}

/** One part of a composed song: a rudiment or custom pattern, played `repeats` times in a row. */
export interface SongPart {
  patternId: string;
  repeats: number;
}

/**
 * A song the player puts together from rudiments and custom patterns. Parts reference patterns by
 * id, so editing a pattern changes every song that uses it. See core/composedSong.ts.
 */
export interface ComposedSong {
  formatVersion: 1;
  /** Starts with 'composed-'. */
  id: string;
  name: string;
  parts: SongPart[];
  createdAt: string; // ISO date
}

export interface ScheduledClick {
  time: number;
  kind: 'downbeat' | 'beat' | 'subdivision';
  /** True for clicks in the count-in bar. */
  countIn: boolean;
}

/** Metronome grid: quarters, a fixed 8th or 16th grid, or the pattern's own subdivision. */
export type ClickGrid = 'quarter' | 'eighth' | 'sixteenth' | 'pattern';

export type InputKind = 'keyboard' | 'midi' | 'mic';

/** Synthetic stroke sounds an input or pad can play. See core/hitSounds.ts. */
export type HitSound = 'tabla' | 'snare1' | 'snare2' | 'snare3' | 'tom' | 'kick' | 'hihat';

/** A stroke, already converted to the shared clock and latency-corrected. */
export interface Hit {
  /** null if the input source cannot tell hands apart (then only timing is judged). */
  hand: Hand | null;
  /** AudioContext time in seconds. */
  time: number;
  /** 0..1, null if unknown (keyboard). Stored, not judged. */
  velocity: number | null;
  source: InputKind;
}

export type Grade = 'perfect' | 'good' | 'miss' | 'wrongHand';

export interface Judgement {
  noteIndex: number;
  grade: Grade;
  /** hit.time - note.time in ms; null for a miss without any hit. Negative = early. */
  offsetMs: number | null;
  hit: Hit | null;
}

export interface TimingWindows {
  perfectMs: number; // default 25
  goodMs: number; // default 50
  missMs: number; // default 100; beyond this a hit is ignored
}

export type Tier = 'S' | 'A' | 'B' | 'C';

export interface HandTiming {
  /** Mean signed offset in ms (negative = early), null if no data. */
  meanOffsetMs: number | null;
  /** Standard deviation of offsets in ms (evenness), null if < 2 samples. */
  stdDevMs: number | null;
  count: number;
}

/** Played tempo of a run, independent of the pattern. See core/tempoFit.ts. */
export interface TempoSummary {
  /** Played tempo relative to the set tempo in % over the whole run (positive = rushing). */
  deviationPct: number;
  /** Constant offset in ms at the end of the run (negative = early). */
  offsetMs: number;
  /** Spread of the strokes around the played tempo in ms. */
  jitterMs: number;
  count: number;
  /** Slowest and fastest stretch (running fit over TEMPO_WINDOW_BEATS); null if no stretch was long enough. */
  minDeviationPct: number | null;
  maxDeviationPct: number | null;
}

export interface RunSummary {
  totalNotes: number;
  counts: Record<Grade, number>;
  /** Weighted accuracy 0..100 (perfect 100, good 70, miss/wrongHand 0). */
  accuracy: number;
  tier: Tier;
  timing: { L: HandTiming; R: HandTiming };
  /** Null with too few strokes; missing in runs saved before tempo measurement. */
  tempo?: TempoSummary | null;
}

/** Accuracy of one bar of a run, for the result timeline. */
export interface BarStats {
  /** 0-based, count-in excluded. */
  bar: number;
  totalNotes: number;
  counts: Record<Grade, number>;
  /** Weighted accuracy 0..100 like RunSummary.accuracy; null for a bar without notes (rest). */
  accuracy: number | null;
}

/** The notes of a finished run and where its bars start, for the result timeline. Not persisted. */
export interface RunTimeline {
  /** Judged notes, in time order. */
  notes: ScheduledNote[];
  /** Clock time where each bar starts, plus the end of the last bar (bars + 1 entries). */
  barStarts: number[];
}

export type RunMode = 'fixed' | 'endless';

export interface TempoRamp {
  stepBpm: number;
  everyBars: number;
}

export interface RunRecord {
  formatVersion: 1;
  id: string;
  patternId: string;
  mode: RunMode;
  startBpm: number;
  endBpm: number;
  startedAt: string; // ISO date
  inputKind: InputKind;
  /** Raw data: every hit with its matched note (if any). */
  hits: Array<Hit & { noteIndex: number | null }>;
  judgements: Judgement[];
  summary: RunSummary;
}

export interface Settings {
  formatVersion: 1;
  keys: { left: string; right: string }; // KeyboardEvent.code, default 'KeyF' / 'KeyJ'
  /** MIDI note numbers of the pads per hand (a pad belongs to at most one hand). See core/midiPads.ts. */
  midi: { leftNotes: number[]; rightNotes: number[]; inputId: string | null };
  /** MIDI note numbers of the pads that drive the UI outside of runs (a pad has at most one action). See core/padNav.ts. */
  padNav: { up: number[]; down: number[]; left: number[]; right: number[]; select: number[]; back: number[] };
  /**
   * 0..1. `master` scales the others; `hit` is the stroke sound for keyboard and MIDI alike;
   * `preview` plays every note of the pattern when it is due (0 = off).
   */
  volumes: { master: number; click: number; hit: number; music: number; preview: number };
  /**
   * Stroke sound per input. `pads` maps MIDI note numbers to sounds; pads without an entry use the
   * default sound. An array (not an object keyed by note) so loadSettings keeps it as a whole.
   */
  sounds: { keyboardLeft: HitSound; keyboardRight: HitSound; mic: HitSound; pads: Array<{ note: number; sound: HitSound }> };
  /** Metronome grid. See core/clickGrid.ts. */
  clickGrid: ClickGrid;
  windows: TimingWindows;
  leadTimeSec: number; // default 2
  /** Combo meter during runs; a high combo makes lanes and controls pulse on the beat. See core/combo.ts. */
  comboMode: boolean;
  /** Latency offset in ms subtracted from hit times, per input kind. */
  calibrationMs: { keyboard: number; midi: number };
  tempo: {
    suggestThreshold: number; // accuracy %, default 90
    suggestStepBpm: number; // default 5
    endlessRamp: TempoRamp | null; // null = no automatic ramp
  };
}

export const DEFAULT_SETTINGS: Settings = {
  formatVersion: 1,
  keys: { left: 'KeyF', right: 'KeyJ' },
  midi: { leftNotes: [], rightNotes: [], inputId: null },
  padNav: { up: [], down: [], left: [], right: [], select: [], back: [] },
  volumes: { master: 1, click: 0.7, hit: 0.6, music: 0.8, preview: 0 },
  sounds: { keyboardLeft: 'tabla', keyboardRight: 'tabla', mic: 'tabla', pads: [] },
  clickGrid: 'quarter',
  windows: { perfectMs: 25, goodMs: 50, missMs: 100 },
  leadTimeSec: 2,
  comboMode: true,
  calibrationMs: { keyboard: 0, midi: 0 },
  tempo: { suggestThreshold: 90, suggestStepBpm: 5, endlessRamp: null },
};
