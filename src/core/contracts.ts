// Interfaces between the layers. Implementations live in:
//   src/core/*      – Sequencer, Judge, summarize, rudiments (pure TS, Vitest)
//   src/platform/*  – AudioEngine, input adapters, storage (browser APIs)
//   src/ui/*        – GameSession, canvas renderer, React views
import type { ComboDrone } from './combo';
import type { PreviewStroke } from './preview';
import type {
  ClickGrid,
  ComposedSong,
  Hand,
  Hit,
  InputKind,
  Judgement,
  Pattern,
  BarPlan,
  PatternMarker,
  PlannedChange,
  RunRecord,
  RunSummary,
  ScheduledClick,
  ScheduledNote,
  Settings,
  TempoRamp,
  ThemeId,
  TimingWindows,
} from './model';

// ---------- core ----------

export interface SequencerOptions {
  pattern: Pattern;
  bpm: number;
  /** Clock time (s) where the count-in bar starts. Notes start one bar later. */
  startTime: number;
  /** Number of bars after the count-in; null = endless. */
  bars: number | null;
  /**
   * Bar to start at (after its own count-in); default 0. Bar numbers, tempo ramp and `bars` stay
   * those of the whole run, so a run can be resumed or continued anywhere.
   */
  fromBar?: number;
  /** Index of the first generated note; default 0. */
  firstIndex?: number;
  /** Endless mode only: tempo increases by stepBpm every `everyBars` bars. */
  ramp?: TempoRamp | null;
  /**
   * Challenge: pattern and tempo per bar, decided while playing (overrides pattern, bpm and ramp;
   * `pattern` still sets the time signature). Called in bar order; a bar's plan must never change.
   */
  plan?: (bar: number) => BarPlan;
  clickGrid: ClickGrid;
  /** Manual tempo change: BPM added to every bar (on top of ramp or plan); default 0. */
  tempoShift?: number;
}

/**
 * Lazily generates notes and clicks on the shared clock.
 * Implementation: `new Sequencer(opts)` in src/core/sequencer.ts.
 */
export interface ISequencer {
  /** Returns all not-yet-returned notes with time < untilTime, in time order. */
  notesUntil(untilTime: number): ScheduledNote[];
  /** Returns all not-yet-returned clicks with time < untilTime, in time order (includes count-in). */
  clicksUntil(untilTime: number): ScheduledClick[];
  /** Time when the last bar ends; Infinity in endless mode. Moves with setTempoShift. */
  readonly endTime: number;
  /** Time when the first (non-count-in) bar starts. */
  readonly firstBarTime: number;
  /** Current bpm at clock time t (respects ramp). */
  bpmAt(t: number): number;
  /** Clock time where bar `bar` (>= fromBar) starts; fromBar - 1 = the count-in. */
  barStartTime(bar: number): number;
  /** Pattern starts with fromTime <= time <= toTime, in time order (none in the count-in). */
  patternMarkers(fromTime: number, toTime: number): PatternMarker[];
  /** Pattern and tempo changes with fromTime <= time <= toTime, in time order (the run's start is none). */
  changes(fromTime: number, toTime: number): PlannedChange[];
  /** Sets the manual tempo change (BPM) for every bar not generated yet. */
  setTempoShift(shift: number): void;
  /** Tempo of the next bar not generated yet. */
  upcomingBpm(): number;
}

/**
 * Matches hits to notes and grades them.
 * Implementation: `new Judge(windows, handAware)` in src/core/judge.ts.
 * Windows of each note are clamped to half the distance to its neighbor notes.
 */
export interface IJudge {
  /** Notes must be added in time order, ahead of time (at least missMs before they are due). */
  addNotes(notes: ScheduledNote[]): void;
  /** Returns the judgement for this hit, or null if the hit is outside every window (ignored). */
  onHit(hit: Hit): Judgement | null;
  /** Marks all unjudged notes whose window ended before `now` as miss and returns those judgements. */
  advance(now: number): Judgement[];
  /**
   * Forgets all unjudged notes (pause or jump): they are neither missed nor hit later. Notes added
   * afterwards must still come later in time than every judged note.
   */
  dropPending(): void;
  readonly judgements: readonly Judgement[];
  /** All hits received, with matched note index (null if ignored). */
  readonly hits: ReadonlyArray<Hit & { noteIndex: number | null }>;
}

// summarize(judgements: Judgement[], notes: ScheduledNote[]): RunSummary  – in src/core/summary.ts
// suggestBpm(summary, bpm, settings): number | null                     – in src/core/summary.ts
// RUDIMENTS: Pattern[]                                                    – in src/core/rudiments.ts
// Draft editing, draftToPattern, validatePattern                          – in src/core/patternEditor.ts
// SongDraft editing, buildSongPattern (composed song → pattern)          – in src/core/composedSong.ts
export type Summarize = (judgements: readonly Judgement[], notes: readonly ScheduledNote[]) => RunSummary;
export type { TimingWindows };

// ---------- platform ----------

/** Raw stroke from an input adapter, before clock conversion and calibration. */
export interface RawHit {
  hand: Hand | null;
  /** performance.now() domain in ms (event.timeStamp for keyboard and MIDI). */
  perfTimeMs: number;
  velocity: number | null;
  /** MIDI note number, if any (for learn mode). */
  midiNote?: number;
}

export interface InputAdapter {
  readonly kind: InputKind;
  /** Whether this adapter can currently distinguish hands. */
  readonly handAware: boolean;
  start(onHit: (hit: RawHit) => void): Promise<void>;
  stop(): void;
}

/**
 * Wraps one AudioContext. Its clock is the shared time base for everything.
 * Implementation: `new AudioEngine()` in src/platform/audio.ts.
 */
export interface IAudioEngine {
  /** Creates/resumes the AudioContext. Must be called from a user gesture. */
  resume(): Promise<void>;
  /** AudioContext.currentTime in seconds. */
  now(): number;
  /** Converts a performance.now()-domain timestamp (ms) to AudioContext time (s). */
  perfToAudioTime(perfTimeMs: number): number;
  /** Output latency in seconds (baseLatency + outputLatency), for display/compensation. */
  outputLatency(): number;
  /** Schedules a click sound at clock time `time`. */
  scheduleClick(click: ScheduledClick): void;
  /**
   * Plays the theme's stroke sound immediately at gain 0..1 (see core/hitGain), with a reverb send
   * and an echo send 0..1 (default dry).
   */
  playHit(gain: number, reverb?: number, echo?: number): void;
  /** Delay of the combo echo in s (a 16th at the current tempo). */
  setEchoTime(seconds: number): void;
  /** Switches stroke sound, drone and pluck to those of the theme; a drone already playing keeps its sound. */
  setTheme(theme: ThemeId): void;
  /**
   * Fades the combo drone to these voice gains and brightness (see core/combo.ts); all zero fades it
   * out. cancelScheduled() fades it out too.
   */
  setDrone(drone: ComboDrone): void;
  /** Plays the drone's plucked tone (second stage) at clock time `time`, if the drone has it. */
  scheduleDronePluck(time: number): void;
  /** Schedules the preview sound of a note at its clock time, panned to its hand. */
  schedulePreview(note: ScheduledNote): void;
  /**
   * Schedules the theme's stroke sound at the stroke's clock time, panned to its hand (pattern
   * preview outside of runs). cancelScheduled() stops it.
   */
  scheduleStroke(stroke: PreviewStroke): void;
  /**
   * Scales the click and preview volume by `level` 0..1 on top of the settings (1 = as set),
   * fading smoothly; it affects scheduled sounds too.
   */
  setGuideLevel(level: number): void;
  /** Applies immediately, also to sounds that are already playing (e.g. during a run). */
  setVolumes(v: Settings['volumes']): void;
  /** Cancels all scheduled, not yet played clicks and previews. */
  cancelScheduled(): void;
}

/**
 * IndexedDB persistence. Implementation: functions in src/platform/storage.ts:
 *   loadSettings(): Promise<Settings>   (returns DEFAULT_SETTINGS merged with stored values)
 *   saveSettings(s: Settings): Promise<void>
 *   saveRun(r: RunRecord): Promise<void>
 *   listRuns(patternId?: string): Promise<RunRecord[]>
 *   listPatterns(): Promise<Pattern[]>   (custom patterns; invalid ones are skipped)
 *   savePattern(p: Pattern): Promise<void>
 *   deletePattern(id: string): Promise<void>   (keeps the pattern's runs)
 *   listComposedSongs(): Promise<ComposedSong[]>   (invalid ones are skipped)
 *   saveComposedSong(s: ComposedSong): Promise<void>
 *   deleteComposedSong(id: string): Promise<void>   (keeps the song's runs)
 */
export interface IStorage {
  loadSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  saveRun(r: RunRecord): Promise<void>;
  listRuns(patternId?: string): Promise<RunRecord[]>;
  listPatterns(): Promise<Pattern[]>;
  savePattern(p: Pattern): Promise<void>;
  deletePattern(id: string): Promise<void>;
  listComposedSongs(): Promise<ComposedSong[]>;
  saveComposedSong(s: ComposedSong): Promise<void>;
  deleteComposedSong(id: string): Promise<void>;
}

// ---------- ui ----------

/** Snapshot the canvas renderer reads every animation frame. No React involved. */
export interface GameFrame {
  now: number;
  leadTimeSec: number;
  /** Notes inside [now - 0.5s, now + leadTimeSec]. */
  visibleNotes: ScheduledNote[];
  /** Judgements by note index (for coloring notes / hit feedback). */
  judged: ReadonlyMap<number, Judgement>;
  /** Most recent judgements for feedback text, newest last. */
  recent: Judgement[];
  countIn: boolean;
  bpm: number;
  bar: number;
}
