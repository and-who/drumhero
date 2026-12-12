// Core data model. Pure TypeScript: no React, no browser APIs.
// All persisted formats carry a formatVersion so later versions can migrate them.

export type Hand = 'L' | 'R';

/** Grace notes (flam/drag): their strokes are accepted without counting against the main note, but not graded. */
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
  /** Id of the part's pattern (absent for the single section of a plain pattern). */
  patternId?: string;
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

/**
 * A change of pattern or tempo on the shared clock, announced before it happens: a new part of a
 * composed song, a step of the endless tempo ramp or a level change in a challenge.
 */
export interface PlannedChange {
  time: number;
  /** Name of the pattern that starts here; null if the pattern stays. */
  pattern: string | null;
  fromBpm: number;
  toBpm: number;
}

/** What one bar of a challenge plays. See core/challenge.ts. */
export interface BarPlan {
  /** Stage pattern (one cycle of it, no sections). */
  pattern: Pattern;
  /** 0-based stage index. */
  stage: number;
  bpm: number;
  /** Bar where the stage started; the pattern runs from there. */
  startBar: number;
  /** Stage name for markers and announcements; null if the challenge has only one stage. */
  name: string | null;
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
 * Pattern id of a solo part: one bar without notes where the player plays freely and nothing is
 * judged. It leads into the next part; in a challenge it moves on after its bar. See core/composedSong.ts.
 */
export const SOLO_PART_ID = 'solo';

/** One part of a composed song: a rudiment or custom pattern (or a solo), played `repeats` times in a row. */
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

export type InputKind = 'keyboard' | 'midi' | 'touch' | 'mic';

/** Visual theme, one per music genre. It also sets the stroke sound and the combo drone. */
export type ThemeId = 'techno' | 'metal' | 'pop' | 'jazz' | 'psychedelic' | 'synthwave' | 'reggae' | 'punk' | 'chiptune';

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

/** A stroke with the wrong hand is a miss (FR-22). */
export type Grade = 'perfect' | 'good' | 'miss';

export interface Judgement {
  noteIndex: number;
  grade: Grade;
  /** hit.time - note.time in ms; null for a miss without any hit or with the wrong hand. Negative = early. */
  offsetMs: number | null;
  hit: Hit | null;
}

export interface TimingWindows {
  perfectMs: number;
  goodMs: number;
  missMs: number; // beyond this a hit is ignored
}

/** Difficulty profile: sets the timing windows; highscores are kept per profile. See core/profiles.ts. */
export type ProfileId = 'beginner' | 'intermediate' | 'expert';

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
  /** Weighted accuracy 0..100 (perfect 100, good 70, miss 0). */
  accuracy: number;
  tier: Tier;
  timing: { L: HandTiming; R: HandTiming };
  /** Null with too few strokes; missing in runs saved before tempo measurement. */
  tempo?: TempoSummary | null;
  /** Longest run of perfect strokes in a row (max combo); missing in runs saved before it was measured. */
  maxStreak?: number;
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

export type RunMode = 'fixed' | 'endless' | 'challenge';

export interface TempoRamp {
  stepBpm: number;
  everyBars: number;
}

/** Challenge levels: step up while the accuracy holds, otherwise stay. See core/challenge.ts. */
export interface ChallengeSettings {
  /** Mean accuracy % over `holdBars` bars to move up a level. */
  upAccuracy: number;
  holdBars: number;
  stepBpm: number;
}

/**
 * Highest level a challenge run passed (by tempo, then stage): the player held the accuracy to move
 * up from it. Levels only played do not count.
 */
export interface ChallengeResult {
  stages: number;
  /** 0-based. */
  maxStage: number;
  maxBpm: number;
  /** Highest tempo each stage pattern was passed at, by pattern id (for a song: its parts' patterns). */
  patterns?: Array<{ patternId: string; maxBpm: number }>;
}

/**
 * v2: `challenge` is the highest level passed; v1 stored the highest one played and drops it on load.
 * v3: `profile`; older runs were played on intermediate.
 */
/** v4: the grade `wrongHand` is gone, such judgements are misses. */
export interface RunRecord {
  formatVersion: 4;
  id: string;
  profile: ProfileId;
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
  /** Challenge runs only. */
  challenge?: ChallengeResult;
}

/**
 * v2: the stroke sounds per key, pad and microphone (`sounds`) are gone; the theme sets the sound.
 * v3: the song (MP3) volume `volumes.music` is gone with the song import.
 * v4: timing windows per difficulty profile (`profile`, `profiles`); v3 `windows` become intermediate's.
 */
export interface Settings {
  formatVersion: 4;
  keys: { left: string; right: string }; // KeyboardEvent.code, default 'KeyF' / 'KeyJ'
  /** MIDI note numbers of the pads per hand (a pad belongs to at most one hand). See core/midiPads.ts. */
  midi: { leftNotes: number[]; rightNotes: number[]; inputId: string | null };
  /** MIDI note numbers of the pads that drive the UI outside of runs (a pad has at most one action). See core/padNav.ts. */
  padNav: { up: number[]; down: number[]; left: number[]; right: number[]; select: number[]; back: number[] };
  /**
   * 0..1. `master` scales the others; `hit` is the stroke sound for keyboard and MIDI alike;
   * `preview` plays every note of the pattern when it is due (0 = off).
   */
  volumes: { master: number; click: number; hit: number; preview: number };
  /** Metronome grid. See core/clickGrid.ts. */
  clickGrid: ClickGrid;
  /** Active difficulty profile. */
  profile: ProfileId;
  profiles: Record<ProfileId, TimingWindows>;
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
  challenge: ChallengeSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  formatVersion: 4,
  keys: { left: 'KeyF', right: 'KeyJ' },
  midi: { leftNotes: [], rightNotes: [], inputId: null },
  padNav: { up: [], down: [], left: [], right: [], select: [], back: [] },
  volumes: { master: 1, click: 0.7, hit: 0.6, preview: 0 },
  clickGrid: 'quarter',
  profile: 'intermediate',
  profiles: {
    beginner: { perfectMs: 45, goodMs: 90, missMs: 140 },
    intermediate: { perfectMs: 30, goodMs: 60, missMs: 100 },
    expert: { perfectMs: 18, goodMs: 35, missMs: 70 },
  },
  leadTimeSec: 2,
  comboMode: true,
  calibrationMs: { keyboard: 0, midi: 0 },
  tempo: { suggestThreshold: 90, suggestStepBpm: 5, endlessRamp: null },
  challenge: { upAccuracy: 90, holdBars: 4, stepBpm: 5 },
};
