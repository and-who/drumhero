// Interfaces between the layers. Implementations live in:
//   src/core/*      – Sequencer, Judge, summarize, rudiments (pure TS, Vitest)
//   src/platform/*  – AudioEngine, input adapters, storage (browser APIs)
//   src/ui/*        – GameSession, canvas renderer, React views
import type { ComboDrone } from './combo';
import type {
  ClickGrid,
  ComposedSong,
  Hand,
  Hit,
  InputKind,
  Judgement,
  Pattern,
  PatternMarker,
  RunRecord,
  RunSummary,
  Song,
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
  clickGrid: ClickGrid;
  /** 'countIn' clicks only during the count-in bar (songs bring their own beat). Default 'all'. */
  clicks?: 'all' | 'countIn';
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
  /** Time when the last bar ends; Infinity in endless mode. */
  readonly endTime: number;
  /** Time when the first (non-count-in) bar starts. */
  readonly firstBarTime: number;
  /** Current bpm at clock time t (respects ramp). */
  bpmAt(t: number): number;
  /** Clock time where bar `bar` (>= fromBar) starts; fromBar - 1 = the count-in. */
  barStartTime(bar: number): number;
  /** Pattern starts with fromTime <= time <= toTime, in time order (none in the count-in). */
  patternMarkers(fromTime: number, toTime: number): PatternMarker[];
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
// onsetEnvelope, analyzeEnvelope (audio → song pattern)                   – in src/core/songAnalysis.ts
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
  /** Plays the theme's stroke sound immediately, with a reverb send 0..1 (default dry). */
  playHit(accent: boolean, reverb?: number): void;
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
  /** Applies immediately, also to sounds that are already playing (e.g. during a run). */
  setVolumes(v: Settings['volumes']): void;
  /** Decodes an encoded audio file (e.g. MP3). */
  decode(data: ArrayBuffer): Promise<AudioBuffer>;
  /**
   * Plays `buffer` so that its time 0 falls on clock time `when`. If `when` has already passed,
   * playback starts right away at the matching position in the buffer.
   */
  playMusic(buffer: AudioBuffer, when: number): void;
  /** Cancels all scheduled, not yet played clicks and previews and stops the music. */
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
 *   listSongs(): Promise<Song[]>   (invalid ones are skipped)
 *   saveSong(s: Song, audio: Blob): Promise<void>
 *   updateSong(s: Song): Promise<void>   (keeps the stored audio)
 *   loadSongAudio(id: string): Promise<Blob | null>
 *   deleteSong(id: string): Promise<void>   (removes the audio too, keeps the song's runs)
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
  listSongs(): Promise<Song[]>;
  saveSong(s: Song, audio: Blob): Promise<void>;
  updateSong(s: Song): Promise<void>;
  loadSongAudio(id: string): Promise<Blob | null>;
  deleteSong(id: string): Promise<void>;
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
