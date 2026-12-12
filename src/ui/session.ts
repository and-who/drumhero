// Game session glue: wires Sequencer, Judge, AudioEngine and the input adapters together.
// Plain TypeScript, no React. The renderer pulls snapshots via getFrame().
import type { GameFrame, IAudioEngine, InputAdapter, RawHit, SequencerOptions } from '../core/contracts';
import { ANNOUNCE_BARS, Challenge, CHALLENGE_MAX_BPM, CHALLENGE_MIN_BPM, challengeStages } from '../core/challenge';
import { passHighscores, type ChallengeBests } from '../core/scores';
import {
  comboDrone,
  comboEcho,
  comboGuideVolume,
  comboReverb,
  emptyCombo,
  updateCombo,
  updateFullBars,
  type Combo,
} from '../core/combo';
import { Judge } from '../core/judge';
import { windowsOf } from '../core/profiles';
import { hitGain } from '../core/hitGain';
import type {
  Grade,
  Hand,
  Hit,
  InputKind,
  Judgement,
  Pattern,
  PatternMarker,
  PlannedChange,
  RunMode,
  RunRecord,
  RunTimeline,
  ScheduledNote,
  Settings,
  TimingWindows,
} from '../core/model';
import { Sequencer } from '../core/sequencer';
import { summarize, weightedAccuracy } from '../core/summary';

const SCHEDULER_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.15;
const START_DELAY_SEC = 0.3;
/** Delay before the count-in after resume or a jump (a click must not land on the count-in). */
const RESUME_DELAY_SEC = 0.4;
const INPUT_START_WAIT_MS = 1500;
const FIXED_BARS = 8;
const RECENT_MAX = 8;
/** How long notes stay in the render list after they passed the hit line. */
const PAST_VISIBLE_SEC = 0.5;
/** How long strokes stay in the frame for hit feedback. */
const STROKE_VISIBLE_SEC = 1;
/** Endless runs: bars of the timeline generated ahead of the current bar (for the minimap). */
const TIMELINE_AHEAD_BARS = 24;
/** How long an announcement stays after its change (it fades out). */
const ANNOUNCE_FADE_SEC = 0.4;
/** Bars before a pattern change that are marked on the lanes. */
const WARNING_BARS = 1;
/** Longest gap between two scheduler ticks that counts as playing time (longer = paused or a stalled tab). */
const MAX_TICK_GAP_SEC = 0.25;

/** A stroke as played, for visual feedback. Every stroke counts, matched to a note or not. */
export interface Stroke {
  /** Calibrated clock time (where the stroke lands on the timeline). */
  time: number;
  /** Clock time when the stroke arrived (starts its feedback animation). */
  receivedAt: number;
  hand: Hand | null;
  /** null = no note within reach (stray stroke). */
  grade: Grade | null;
}

/**
 * The run's notes ahead of time, bar by bar, for the minimap. Its times are those of the run played
 * straight through, without pauses or jumps; only positions within a bar are meaningful.
 */
export interface Timeline {
  /** All notes generated so far (the whole run for fixed runs), in time order. */
  notes: readonly ScheduledNote[];
  /** Latest judgement per timeline note (by its index in `notes`); a replayed bar shows its last play. */
  judged: ReadonlyMap<number, Judgement>;
  /** Bars covered by `notes`; null = endless (grows while playing). */
  totalBars: number | null;
  generatedBars: number;
  beatsPerBar: number;
  barStartTime(bar: number): number;
  /** Where new parts or challenge stages start in a generated bar (0..1 of the bar) and their names. */
  partStarts(bar: number): readonly PartStart[];
}

/** A named part start in a minimap bar. */
export interface PartStart {
  /** Position in the bar, 0..1. */
  frac: number;
  label: string;
}

/** Stretch of the timeline before a pattern change, marked on the lanes like the notes. */
export interface PatternWarning {
  /** Clock time where the marked stretch starts. */
  start: number;
  /** Clock time of the change. */
  end: number;
  /** True if the tempo drops at the change. */
  slower: boolean;
}

/** A solo bar on the clock. */
export interface SoloSpan {
  start: number;
  end: number;
}

/** A coming change of pattern or tempo, for the announcement text that swells until it happens. */
export interface Announcement {
  change: PlannedChange;
  /** Clock time where the announcement starts: ANNOUNCE_BARS bars before, at most since the previous change. */
  start: number;
  /** Beat length before the change (s), for blinking on the beat. */
  beatSec: number;
}

/** New challenge highscores the player just set, flashed on the screen. */
export interface HighscoreFlash {
  /** One line per highscore, e.g. "125 BPM · stage 2/3" or "Single Paradiddle · 125 BPM". */
  lines: string[];
  /** Clock time when it was set. */
  at: number;
}

/** GameFrame plus extras the renderer can use (not part of the frozen contract). */
export interface SessionFrame extends GameFrame {
  /** Clock time where the first non-count-in bar starts. */
  firstBarTime: number;
  /** Clock time where the count-in bar starts. */
  countInTime: number;
  /** Strokes of the last STROKE_VISIBLE_SEC, oldest first. */
  strokes: readonly Stroke[];
  timeline: Timeline | null;
  /** Pattern starts in the render window (part starts of a composed song are named). */
  patternMarkers: readonly PatternMarker[];
  /** Pattern changes whose warning stretch overlaps the render window. */
  patternWarnings: readonly PatternWarning[];
  /** Solo bars (nothing to play, nothing judged) that overlap the render window. */
  soloSpans: readonly SoloSpan[];
  /** Timing windows of the run (for the per-hand timing meters). */
  windows: TimingWindows;
  /** Where the run is: bar and fraction of it played (0 during a count-in); null before the start. */
  position: { bar: number; frac: number } | null;
  paused: boolean;
  announcement: Announcement | null;
  /** True in a challenge run (the announcement says whether the level goes up or down). */
  challenge: boolean;
  /** Challenge runs: the latest new highscore, null before the first one. */
  highscore: HighscoreFlash | null;
  /** Tempo a manual tempo change is heading for, until a bar plays at it; null = none pending. */
  tempoTarget: number | null;
}

export interface GameSessionOptions {
  pattern: Pattern;
  bpm: number;
  mode: RunMode;
  settings: Settings;
  audio: IAudioEngine;
  /** Bars of a fixed run; default 8. */
  bars?: number;
  /** Challenge runs: the highscores before this run, which passed levels can beat. */
  challengeBests?: ChallengeBests;
  /** All active inputs; hits from every adapter count. */
  inputs: InputAdapter[];
  /** Called when a run ends and should be saved (fixed run completed, endless or challenge run stopped). */
  onFinish: (record: RunRecord, timeline: RunTimeline) => void;
  /** Called when a run ends without a result (fixed run stopped, or nothing was played). */
  onAbort: () => void;
  /** Called when the run is paused or continues (also when it pauses because the page was hidden). */
  onPausedChange?: (paused: boolean) => void;
}

/** Touch shares the keyboard calibration (the calibration view takes taps as keyboard input). */
export function calibrationFor(settings: Settings, kind: InputKind): number {
  if (kind === 'mic') return 0;
  return settings.calibrationMs[kind === 'touch' ? 'keyboard' : kind];
}

/** The input kind that produced most hits; the first adapter's kind if there were none. */
function mainInputKind(hits: readonly Hit[], fallback: InputKind): InputKind {
  const counts = new Map<InputKind, number>();
  for (const h of hits) counts.set(h.source, (counts.get(h.source) ?? 0) + 1);
  let best = fallback;
  for (const [kind, n] of counts) if (n > (counts.get(best) ?? 0)) best = kind;
  return best;
}

/** Index of the first note in bar `bar` or later (notes are in time order, so bars are ascending). */
export function firstNoteOfBar(notes: readonly ScheduledNote[], bar: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].bar < bar) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * One stretch of the run played without interruption: it starts with a count-in at `fromBar`.
 * The run starts with one segment; resume and jumps start a new one.
 */
interface Segment {
  fromBar: number;
  /** Index of the segment's first note (indices continue across segments). */
  firstIndex: number;
  /** Index in the timeline of the note that matches the segment's first note. */
  timelineFirst: number;
}

export class GameSession {
  private readonly opts: GameSessionOptions;
  /** Generates the current segment. */
  private sequencer: Sequencer | null = null;
  private segment: Segment | null = null;
  /** Options shared by all segments and the timeline. */
  private seqBase: Omit<SequencerOptions, 'startTime' | 'fromBar' | 'firstIndex'> | null = null;
  private judge: Judge | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly notes: ScheduledNote[] = [];
  /** Index into `notes` of the first note that may still be visible. */
  private visibleStart = 0;
  /** Index of the next note a new segment starts with. */
  private nextIndex = 0;
  private readonly judged = new Map<number, Judgement>();
  private readonly recent: Judgement[] = [];
  /**
   * Combo of the run (null = combo mode off): it adds reverb to the stroke sound and drives the drone.
   * The renderer keeps its own for the meter.
   */
  private combo: Combo | null = null;
  /** Bars the combo meter has been full in a row (third drone stage), and the clock time of the last tick. */
  private comboFullBars = 0;
  private lastTickAt: number | null = null;
  private startedAt = '';
  private countInTime = Infinity;
  private strokes: Stroke[] = [];
  /** A second sequencer for the whole run, played straight through, generates the notes for the minimap. */
  private preview: Sequencer | null = null;
  private readonly timelineNotes: ScheduledNote[] = [];
  private timelineBars = 0;
  /** Note index → index of the matching timeline note. */
  private readonly timelineIndex = new Map<number, number>();
  private readonly timelineJudged = new Map<number, Judgement>();
  /** Part starts per generated timeline bar (generated bars never change). */
  private readonly timelinePartStarts = new Map<number, PartStart[]>();
  private pausedAt: { bar: number; frac: number } | null = null;
  /** Challenge runs: plans the bars while playing. */
  private challenge: Challenge | null = null;
  /** Challenge runs: next bar of the current segment to report once it is played. */
  private reportBar = 0;
  /** Challenge runs: highscores to beat (updated when the run beats them) and the latest one beaten. */
  private challengeBests: ChallengeBests | null = null;
  private highscore: HighscoreFlash | null = null;
  /** Manual tempo change in BPM (not in challenge runs, which change their level instead). */
  private tempoShift = 0;
  /** Tempo the latest manual change is heading for, until a bar plays at it. */
  private tempoTarget: number | null = null;
  private state: 'idle' | 'starting' | 'running' | 'paused' | 'done' = 'idle';

  constructor(opts: GameSessionOptions) {
    this.opts = opts;
    if (opts.settings.comboMode) this.combo = emptyCombo();
  }

  async start(): Promise<void> {
    if (this.state !== 'idle') return;
    this.state = 'starting';
    const { pattern, bpm, mode, settings, audio, inputs } = this.opts;

    // Start the inputs first (MIDI access can take a moment), then place the run on the clock.
    // A failing input (e.g. MIDI access denied) is skipped as long as another one works; one that
    // is still starting after INPUT_START_WAIT_MS (e.g. an unanswered permission prompt) joins late.
    const errors: unknown[] = [];
    const started = inputs.map((i) =>
      i.start((raw) => this.handleRawHit(raw, i.kind)).then(
        () => true,
        (err: unknown) => {
          console.warn(`Input ${i.kind} unavailable:`, err);
          errors.push(err);
          return false;
        },
      ),
    );
    const ok = await Promise.race([
      Promise.all(started),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), INPUT_START_WAIT_MS)),
    ]);
    const noneWorks = ok !== null && !ok.some(Boolean);
    if (this.isDone() || noneWorks) {
      // Disposed while waiting, or no input works.
      for (const i of inputs) i.stop();
      this.state = 'done';
      if (noneWorks) throw errors[0] ?? new Error('No input available');
      return;
    }

    audio.setGuideLevel(1);
    audio.setVolumes(settings.volumes);
    const challenge = mode === 'challenge' ? new Challenge(challengeStages(pattern), bpm, settings.challenge) : null;
    this.challenge = challenge;
    this.challengeBests = this.opts.challengeBests ?? null;
    this.seqBase = {
      pattern,
      bpm,
      bars: mode === 'fixed' ? (this.opts.bars ?? FIXED_BARS) : null,
      ramp: mode === 'endless' ? settings.tempo.endlessRamp : null,
      ...(challenge ? { plan: (bar: number) => challenge.plan(bar) } : {}),
      clickGrid: settings.clickGrid,
    };
    this.preview = new Sequencer({ ...this.seqBase, startTime: 0 });
    this.judge = new Judge(windowsOf(settings), inputs.some((i) => i.handAware));
    this.startedAt = new Date().toISOString();
    this.startSegment(0, START_DELAY_SEC);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  /** Esc / user stop: endless and challenge runs are finished and saved, fixed runs are aborted. */
  stop(): void {
    if (this.state === 'done' || this.state === 'idle') return;
    if (this.state === 'starting') {
      this.dispose();
      this.opts.onAbort();
      return;
    }
    if (this.opts.mode === 'fixed') this.abort();
    else this.finish();
  }

  /** Stops playing where the run is. Notes that are not judged yet are dropped, not missed. */
  pause(): void {
    if (this.state !== 'running') return;
    this.pausedAt = this.position(this.opts.audio.now());
    this.interrupt();
    this.state = 'paused';
    this.opts.onPausedChange?.(true);
  }

  /** Continues at the start of the bar the run was paused in, after a count-in. */
  resume(): void {
    if (this.state !== 'paused' || !this.pausedAt) return;
    this.jumpTo(this.pausedAt.bar);
  }

  /**
   * Continues at the start of `bar` (fixed runs: any bar; endless runs: any bar already in the
   * timeline), after a count-in. Works while playing and while paused.
   */
  jumpTo(bar: number): void {
    if (this.state !== 'running' && this.state !== 'paused') return;
    const last = (this.seqBase?.bars ?? this.timelineBars) - 1;
    const target = Math.max(0, Math.min(last, Math.floor(bar)));
    const wasPaused = this.state === 'paused';
    if (!wasPaused) this.interrupt();
    this.pausedAt = null;
    this.startSegment(target, RESUME_DELAY_SEC);
    if (wasPaused) this.opts.onPausedChange?.(false);
  }

  /**
   * Manual tempo change by `delta` BPM, from the next bar not generated yet (challenge runs: the next
   * bar not planned yet). While paused it applies when the run continues.
   */
  changeTempo(delta: number): void {
    if (this.state !== 'running' && this.state !== 'paused') return;
    if (this.challenge) {
      this.tempoTarget = this.challenge.shiftTempo(delta);
      return;
    }
    const { bpm } = this.opts;
    const target = Math.max(CHALLENGE_MIN_BPM, Math.min(CHALLENGE_MAX_BPM, bpm + this.tempoShift + delta));
    this.tempoShift = target - bpm;
    if (this.seqBase) this.seqBase.tempoShift = this.tempoShift;
    // While paused the frame shows the new tempo already.
    if (this.state === 'running' && this.sequencer) {
      this.sequencer.setTempoShift(this.tempoShift);
      this.tempoTarget = this.sequencer.upcomingBpm();
    }
  }

  isPaused(): boolean {
    return this.state === 'paused';
  }

  /** Tears everything down without calling any callback (e.g. on unmount). */
  dispose(): void {
    if (this.state === 'done') return;
    const hadInputs = this.state === 'running' || this.state === 'paused';
    this.state = 'done';
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.handleVisibility);
    // While 'starting', start() stops the inputs itself once they have started.
    if (hadInputs) for (const i of this.opts.inputs) i.stop();
    try {
      this.opts.audio.cancelScheduled();
      this.opts.audio.setGuideLevel(1);
    } catch {
      // audio may never have been started
    }
  }

  getFrame(): SessionFrame {
    const { audio, settings } = this.opts;
    const now = audio.now();
    const seq = this.sequencer;
    const leadTimeSec = settings.leadTimeSec;
    if (!seq) {
      return {
        now,
        leadTimeSec,
        visibleNotes: [],
        judged: this.judged,
        recent: this.recent,
        countIn: true,
        bpm: this.opts.bpm,
        bar: 0,
        firstBarTime: Infinity,
        countInTime: Infinity,
        strokes: this.strokes,
        timeline: null,
        patternMarkers: [],
        patternWarnings: [],
        soloSpans: [],
        windows: windowsOf(settings),
        position: null,
        paused: false,
        announcement: null,
        challenge: this.challenge !== null,
        highscore: null,
        tempoTarget: null,
      };
    }

    // Drop notes that are long gone from the front of the render window.
    while (this.visibleStart < this.notes.length && this.notes[this.visibleStart].time < now - PAST_VISIBLE_SEC) {
      this.visibleStart++;
    }
    const visibleNotes: ScheduledNote[] = [];
    for (let i = this.visibleStart; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.time > now + leadTimeSec) break;
      visibleNotes.push(n);
    }

    const paused = this.state === 'paused';
    const position = this.position(now);
    const bpm = paused ? this.pausedBpm(position.bar) : seq.bpmAt(Math.min(now, seq.endTime));
    if (this.tempoTarget !== null && bpm === this.tempoTarget) this.tempoTarget = null;
    return {
      now,
      leadTimeSec,
      visibleNotes,
      judged: this.judged,
      recent: this.recent,
      countIn: !paused && now < seq.firstBarTime,
      bpm,
      bar: position.bar,
      firstBarTime: seq.firstBarTime,
      countInTime: this.countInTime,
      strokes: this.strokes,
      timeline: this.timeline(),
      patternMarkers: seq.patternMarkers(now - PAST_VISIBLE_SEC, now + leadTimeSec),
      patternWarnings: this.patternWarnings(seq, now, leadTimeSec),
      soloSpans: seq.soloSpans(now - PAST_VISIBLE_SEC, now + leadTimeSec),
      windows: windowsOf(settings),
      position,
      paused,
      announcement: paused ? null : this.announcement(seq, now),
      challenge: this.challenge !== null,
      highscore: this.highscore,
      tempoTarget: this.tempoTarget,
    };
  }

  /** Tempo the run continues with at `bar` (with the manual tempo change made while paused). */
  private pausedBpm(bar: number): number {
    const preview = this.preview;
    if (!preview) return this.opts.bpm;
    return preview.bpmAt(preview.barStartTime(bar)) + this.tempoShift;
  }

  /**
   * Pattern changes whose last WARNING_BARS bars before them overlap the render window; like the
   * notes, a change stays PAST_VISIBLE_SEC after it, so its zone runs out below the hit line.
   */
  private patternWarnings(seq: Sequencer, now: number, leadTimeSec: number): PatternWarning[] {
    const [num, den] = this.opts.pattern.timeSignature;
    const span = (bpm: number) => (WARNING_BARS * ((num * 4) / den) * 60) / bpm;
    const reach = span(seq.bpmAt(now)) * 2;
    return seq
      .changes(now - PAST_VISIBLE_SEC, now + leadTimeSec + reach)
      .filter((c) => c.pattern !== null)
      .map((c) => ({ start: c.time - span(c.fromBpm), end: c.time, slower: c.toBpm < c.fromBpm }))
      .filter((w) => w.start <= now + leadTimeSec);
  }

  /** The change to announce at `now`: the next one, or the last one while it fades out. */
  private announcement(seq: Sequencer, now: number): Announcement | null {
    const { pattern } = this.opts;
    const beatsPerBar = (pattern.timeSignature[0] * 4) / pattern.timeSignature[1];
    const span = (bpm: number) => (ANNOUNCE_BARS * beatsPerBar * 60) / bpm;
    const reach = span(seq.bpmAt(now));
    const changes = seq.changes(now - reach - ANNOUNCE_FADE_SEC, now + reach + 0.05);
    const i = changes.findIndex((c) => c.time > now - ANNOUNCE_FADE_SEC);
    if (i < 0) return null;
    const change = changes[i];
    const start = Math.max(change.time - span(change.fromBpm), changes[i - 1]?.time ?? -Infinity, seq.firstBarTime);
    return now < start ? null : { change, start, beatSec: 60 / change.fromBpm };
  }

  /** Bar and fraction of it at clock time `now`; during a count-in the bar about to start. */
  private position(now: number): { bar: number; frac: number } {
    if (this.state === 'paused' && this.pausedAt) return this.pausedAt;
    const seq = this.sequencer;
    const seg = this.segment;
    if (!seq || !seg) return { bar: 0, frac: 0 };
    if (now < seq.firstBarTime) return { bar: seg.fromBar, frac: 0 };
    const last = (this.seqBase?.bars ?? Infinity) - 1;
    let bar = seg.fromBar;
    while (bar < last && seq.barStartTime(bar + 1) <= now) bar++;
    const start = seq.barStartTime(bar);
    const frac = Math.min(1, (now - start) / (seq.barStartTime(bar + 1) - start));
    return { bar, frac };
  }

  private timeline(): Timeline | null {
    const preview = this.preview;
    if (!preview) return null;
    const { pattern } = this.opts;
    return {
      notes: this.timelineNotes,
      judged: this.timelineJudged,
      totalBars: Number.isFinite(preview.endTime) ? this.timelineBars : null,
      generatedBars: this.timelineBars,
      beatsPerBar: (pattern.timeSignature[0] * 4) / pattern.timeSignature[1],
      barStartTime: (bar) => preview.barStartTime(bar),
      partStarts: (bar) => this.partStarts(preview, bar),
    };
  }

  private partStarts(preview: Sequencer, bar: number): PartStart[] {
    if (bar >= this.timelineBars) return [];
    let starts = this.timelinePartStarts.get(bar);
    if (!starts) {
      starts = preview.partStarts(bar);
      this.timelinePartStarts.set(bar, starts);
    }
    return starts;
  }

  /** Generates the preview up to TIMELINE_AHEAD_BARS past `bar` (fixed runs: up to the end). */
  private extendTimeline(bar: number): void {
    const preview = this.preview;
    if (!preview) return;
    const fixedBars = this.opts.mode === 'fixed' ? (this.opts.bars ?? FIXED_BARS) : null;
    // A challenge decides its bars while playing, so the timeline only shows the planned ones.
    const ahead = bar + TIMELINE_AHEAD_BARS;
    const target = fixedBars ?? (this.challenge ? Math.min(ahead, this.challenge.plannedBars) : ahead);
    if (target <= this.timelineBars) return;
    for (const n of preview.notesUntil(preview.barStartTime(target))) this.timelineNotes.push(n);
    this.timelineBars = target;
  }

  /** Places a new segment on the clock: a count-in `delaySec` from now, then bar `fromBar` onward. */
  private startSegment(fromBar: number, delaySec: number): void {
    const { audio } = this.opts;
    const base = this.seqBase;
    const preview = this.preview;
    if (!base || !preview) return;
    const startTime = audio.now() + delaySec;
    this.sequencer = new Sequencer({ ...base, startTime, fromBar, firstIndex: this.nextIndex });
    this.extendTimeline(fromBar);
    this.segment = { fromBar, firstIndex: this.nextIndex, timelineFirst: firstNoteOfBar(this.timelineNotes, fromBar) };
    this.countInTime = startTime;
    this.reportBar = fromBar;
    this.state = 'running';
    if (this.timer !== null) clearInterval(this.timer);
    this.tick();
    this.timer = setInterval(this.tick, SCHEDULER_INTERVAL_MS);
  }

  /** Ends the current segment: judges what is due, drops the rest and silences everything scheduled. */
  private interrupt(): void {
    const judge = this.judge;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.opts.audio.cancelScheduled();
    if (!judge) return;
    for (const j of judge.advance(this.opts.audio.now())) this.record(j);
    judge.dropPending();
    const kept = this.notes.filter((n) => this.judged.has(n.index));
    this.notes.length = 0;
    this.notes.push(...kept);
    this.visibleStart = 0;
  }

  private readonly handleRawHit = (raw: RawHit, kind: InputKind): void => {
    if (this.state !== 'running' || !this.judge) return;
    const { audio, settings } = this.opts;
    // Sound first: latency matters more than anything else here.
    audio.playHit(hitGain(raw.velocity), this.combo ? comboReverb(this.combo) : 0, this.combo ? comboEcho(this.combo) : 0);
    const hit: Hit = {
      hand: raw.hand,
      time: audio.perfToAudioTime(raw.perfTimeMs) - calibrationFor(settings, kind) / 1000,
      velocity: raw.velocity,
      source: kind,
    };
    const j = this.judge.onHit(hit);
    if (j) this.record(j);
    const now = audio.now();
    this.strokes = this.strokes.filter((st) => now - st.receivedAt < STROKE_VISIBLE_SEC);
    this.strokes.push({ time: hit.time, receivedAt: now, hand: hit.hand, grade: j?.grade ?? null });
  };

  /** A hidden page pauses the run; it continues with the button. */
  private readonly handleVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.pause();
  };

  private readonly tick = (): void => {
    if (this.state !== 'running' || !this.sequencer || !this.judge || !this.segment) return;
    const { audio, settings } = this.opts;
    const seq = this.sequencer;
    const seg = this.segment;
    const now = audio.now();
    const missSec = windowsOf(settings).missMs / 1000;

    for (const click of seq.clicksUntil(now + LOOKAHEAD_SEC)) {
      audio.scheduleClick(click);
      if (click.kind === 'downbeat' && this.combo) audio.scheduleDronePluck(click.time);
    }

    const newNotes = seq.notesUntil(now + settings.leadTimeSec + missSec);
    if (newNotes.length > 0) {
      this.judge.addNotes(newNotes);
      if (this.opts.mode !== 'fixed') this.extendTimeline(newNotes[newNotes.length - 1].bar);
      for (const n of newNotes) {
        this.notes.push(n);
        this.timelineIndex.set(n.index, seg.timelineFirst + (n.index - seg.firstIndex));
        this.nextIndex = n.index + 1;
        audio.schedulePreview(n);
      }
    }

    for (const j of this.judge.advance(now)) this.record(j);
    if (this.challenge) this.reportBars(now - missSec);
    // Only while running: pausing or stopping cancels the scheduled sounds, which fades the drone out.
    if (this.combo) {
      const bpm = seq.bpmAt(now);
      const [num, den] = this.opts.pattern.timeSignature;
      const barSec = (((num * 4) / den) * 60) / bpm;
      // A pause (or a stalled tab) does not count as time at a full meter.
      const elapsed = this.lastTickAt === null ? 0 : Math.min(now - this.lastTickAt, MAX_TICK_GAP_SEC);
      this.comboFullBars = updateFullBars(this.comboFullBars, this.combo, elapsed / barSec);
      audio.setDrone(comboDrone(this.combo, this.comboFullBars));
      audio.setEchoTime(60 / bpm / 4);
    }
    this.lastTickAt = now;
    // Challenge (expert): the click and preview fade out as the combo rises, the player has to keep the time.
    if (this.combo && this.challenge) audio.setGuideLevel(comboGuideVolume(this.combo, settings.profile));

    if (this.opts.mode === 'fixed' && now > seq.endTime + missSec) this.finish();
  };

  /** Challenge: reports the bars of this segment that are judged completely by clock time `t`. */
  private reportBars(t: number): void {
    const seq = this.sequencer;
    const seg = this.segment;
    const challenge = this.challenge;
    if (!seq || !seg || !challenge) return;
    while (seq.barStartTime(this.reportBar + 1) <= t) {
      const bar = this.reportBar++;
      const notes: ScheduledNote[] = [];
      for (let i = this.notes.length - 1; i >= 0 && this.notes[i].index >= seg.firstIndex; i--) {
        if (this.notes[i].bar === bar) notes.push(this.notes[i]);
      }
      const judgements = notes.flatMap((n) => this.judged.get(n.index) ?? []);
      const pass = challenge.barPlayed(bar, notes.length > 0 ? weightedAccuracy(judgements, notes.length) : null);
      if (pass && this.challengeBests) {
        const { lines, bests } = passHighscores(pass, challenge.stageCount, this.opts.pattern.id, this.challengeBests);
        this.challengeBests = bests;
        if (lines.length > 0) this.highscore = { lines, at: this.opts.audio.now() };
      }
    }
  }

  private isDone(): boolean {
    return this.state === 'done';
  }

  private record(j: Judgement): void {
    this.judged.set(j.noteIndex, j);
    if (this.combo) this.combo = updateCombo(this.combo, j.grade);
    const tl = this.timelineIndex.get(j.noteIndex);
    if (tl !== undefined) this.timelineJudged.set(tl, j);
    this.recent.push(j);
    if (this.recent.length > RECENT_MAX) this.recent.shift();
  }

  private abort(): void {
    this.dispose();
    this.opts.onAbort();
  }

  private finish(): void {
    if ((this.state !== 'running' && this.state !== 'paused') || !this.judge || !this.preview) return;
    const { audio, inputs, pattern, mode, bpm } = this.opts;
    const judge = this.judge;
    const preview = this.preview;
    if (this.state === 'running') for (const j of judge.advance(audio.now())) this.record(j);
    this.dispose();

    // Only notes that were actually judged count (endless runs stop mid-stream).
    const notes = this.notes.filter((n) => this.judged.has(n.index));
    if (notes.length === 0) {
      this.opts.onAbort();
      return;
    }
    const judgements = [...judge.judgements];
    const challenge = this.challenge?.result();
    const record: RunRecord = {
      formatVersion: 4,
      id: crypto.randomUUID(),
      profile: this.opts.settings.profile,
      patternId: pattern.id,
      mode,
      startBpm: bpm,
      endBpm: notes[notes.length - 1].bpm,
      startedAt: this.startedAt,
      inputKind: mainInputKind(judge.hits, inputs[0]?.kind ?? 'keyboard'),
      hits: [...judge.hits],
      judgements,
      summary: summarize(judgements, notes),
      ...(challenge ? { challenge } : {}),
    };
    // The result timeline shows the run played straight through: each note at its place in the
    // timeline, so a bar played several times shows every play on top of each other.
    const timelineNotes = notes.map((n) => {
      const tl = this.timelineIndex.get(n.index);
      return tl === undefined ? n : { ...n, time: this.timelineNotes[tl].time };
    });
    // Fixed runs show every bar (also trailing rests); endless runs end with the last bar played.
    const bars = mode === 'fixed' ? (this.opts.bars ?? FIXED_BARS) : notes.reduce((max, n) => Math.max(max, n.bar), 0) + 1;
    const barStarts = Array.from({ length: bars + 1 }, (_, bar) => preview.barStartTime(bar));
    this.opts.onFinish(record, { notes: timelineNotes, barStarts });
  }
}
