import type { ISequencer, SequencerOptions } from './contracts';
import { clicksPerBeat } from './clickGrid';
import {
  SOLO_PART_ID,
  type BarPlan,
  type Pattern,
  type PatternMarker,
  type PatternSection,
  type PlannedChange,
  type ScheduledClick,
  type ScheduledNote,
} from './model';

const EPS = 1e-9;

/** What a bar plays: the pattern, where in it the bar starts (beats) and the tempo. */
interface BarContent {
  pattern: Pattern;
  offset: number;
  bpm: number;
  plan: BarPlan | null;
}

/** A pattern start inside a bar; `change` names the pattern if a different one starts here. */
type BarMarker = PatternMarker & { change: string | null };

/**
 * Generates one count-in bar, then the bars from `fromBar` up to `bars` (or endless).
 * Bars are computed incrementally, so tempo ramps change exactly at bar boundaries.
 */
export class Sequencer implements ISequencer {
  readonly firstBarTime: number;

  private readonly opts: SequencerOptions;
  private readonly beatsPerBar: number;
  private readonly fromBar: number;
  /** barStarts[i] = start time of bar fromBar + i - 1 (index 0 is the count-in bar). */
  private readonly barStarts: number[];
  /** Next bar to generate (fromBar - 1 = count-in). */
  private nextBar: number;
  private noteIndex: number;
  /** Manual tempo change for the bars not generated yet (see setTempoShift). */
  private tempoShift: number;
  /** tempoShifts[i] = tempo change bar fromBar + i was generated with. */
  private readonly tempoShifts: number[];
  private pendingNotes: ScheduledNote[] = [];
  private pendingClicks: ScheduledClick[] = [];

  constructor(opts: SequencerOptions) {
    this.opts = opts;
    const [num, den] = opts.pattern.timeSignature;
    this.beatsPerBar = (num * 4) / den;
    this.fromBar = opts.fromBar ?? 0;
    this.nextBar = this.fromBar - 1;
    this.noteIndex = opts.firstIndex ?? 0;
    this.tempoShift = opts.tempoShift ?? 0;
    // The first bar keeps the tempo of its count-in.
    this.tempoShifts = [this.tempoShift];
    this.barStarts = [opts.startTime];
    this.firstBarTime = this.barStart(this.fromBar);
  }

  get endTime(): number {
    return this.opts.bars == null ? Infinity : this.barStart(this.opts.bars);
  }

  /**
   * Manual tempo change: `shift` BPM are added to every bar that is not generated yet (generated
   * bars and the first bar keep their tempo). Later bar starts move accordingly.
   */
  setTempoShift(shift: number): void {
    if (shift === this.tempoShift) return;
    this.tempoShift = shift;
    // Starts up to the first bar not generated yet stay; the ones after depend on the new tempo.
    const keep = Math.max(1, this.nextBar - this.fromBar + 1) + 1;
    if (this.barStarts.length > keep) this.barStarts.length = keep;
  }

  /** Tempo of the next bar not generated yet: the first one a tempo change can still reach. */
  upcomingBpm(): number {
    const last = this.opts.bars == null ? Infinity : this.opts.bars - 1;
    return this.barBpm(Math.min(last, Math.max(this.nextBar, this.fromBar)));
  }

  notesUntil(untilTime: number): ScheduledNote[] {
    this.generateUntil(untilTime);
    return take(this.pendingNotes, untilTime);
  }

  clicksUntil(untilTime: number): ScheduledClick[] {
    this.generateUntil(untilTime);
    return take(this.pendingClicks, untilTime);
  }

  bpmAt(t: number): number {
    if (t < this.firstBarTime) return this.barBpm(this.fromBar);
    const last = this.opts.bars == null ? Infinity : this.opts.bars - 1;
    let bar = this.fromBar;
    while (bar < last && this.barStart(bar + 1) <= t) bar++;
    return this.barBpm(bar);
  }

  barStartTime(bar: number): number {
    return this.barStart(bar);
  }

  patternMarkers(fromTime: number, toTime: number): PatternMarker[] {
    const out: PatternMarker[] = [];
    this.forBars(fromTime, toTime, (bar) => {
      for (const { time, partStart, label } of this.barMarkers(bar)) {
        if (time >= fromTime && time <= toTime) out.push({ time, partStart, label });
      }
    });
    return out;
  }

  changes(fromTime: number, toTime: number): PlannedChange[] {
    const out: PlannedChange[] = [];
    this.forBars(fromTime, toTime, (bar) => {
      const start = this.barStart(bar);
      // The first bar of a segment follows its count-in, not a change.
      const fromBpm = bar > this.fromBar ? this.barBpm(bar - 1) : this.barBpm(bar);
      const toBpm = this.barBpm(bar);
      const found = new Map<number, PlannedChange>();
      if (toBpm !== fromBpm) found.set(start, { time: start, pattern: null, fromBpm, toBpm });
      for (const m of this.barMarkers(bar)) {
        if (m.change === null || (bar === this.fromBar && m.time <= start + EPS)) continue;
        const bpmChange = found.get(m.time);
        found.set(m.time, { time: m.time, pattern: m.change, fromBpm: bpmChange?.fromBpm ?? toBpm, toBpm });
      }
      for (const c of found.values()) if (c.time >= fromTime && c.time <= toTime) out.push(c);
    });
    return out.sort((a, b) => a.time - b.time);
  }

  /**
   * Named part starts (new parts of a composed song, challenge stages) in bar `bar`, as a fraction
   * 0..1 of the bar. Only looks at this bar: in a challenge it does not plan the next one.
   */
  partStarts(bar: number): Array<{ frac: number; label: string }> {
    const start = this.barStart(bar);
    const end = this.barStart(bar + 1);
    return this.barMarkers(bar)
      .filter((m) => m.partStart && m.label !== null)
      .map((m) => ({ frac: (m.time - start) / (end - start), label: m.label as string }));
  }

  /** Solo bars (solo parts of a composed song, solo stages of a challenge) that overlap [fromTime, toTime]. */
  soloSpans(fromTime: number, toTime: number): Array<{ start: number; end: number }> {
    const out: Array<{ start: number; end: number }> = [];
    this.forBars(fromTime, toTime, (bar) => {
      if (this.isSoloBar(bar)) out.push({ start: this.barStart(bar), end: this.barStart(bar + 1) });
    });
    return out;
  }

  private isSoloBar(bar: number): boolean {
    const { pattern, offset, plan } = this.content(bar);
    if (plan) return plan.pattern.id === SOLO_PART_ID;
    const at = offset % pattern.lengthBeats;
    let section: PatternSection | undefined;
    for (const s of pattern.sections ?? []) if (s.at <= at + EPS) section = s;
    return section?.patternId === SOLO_PART_ID;
  }

  /** Calls `fn` for every bar that overlaps [fromTime, toTime], in order. */
  private forBars(fromTime: number, toTime: number, fn: (bar: number) => void): void {
    const last = this.opts.bars == null ? Infinity : this.opts.bars - 1;
    for (let bar = this.fromBar; bar <= last && this.barStart(bar) <= toTime; bar++) {
      if (this.barStart(bar + 1) >= fromTime) fn(bar);
    }
  }

  /** Pattern starts in bar `bar`, in time order. */
  private barMarkers(bar: number): BarMarker[] {
    const { pattern, offset, plan } = this.content(bar);
    const start = this.barStart(bar);
    const end = this.barStart(bar + 1);
    const len = pattern.lengthBeats;
    const sections: PatternSection[] = pattern.sections ?? [{ at: 0, name: pattern.name, repeat: 0, repeats: 1 }];
    const plain = !pattern.sections;
    const out: BarMarker[] = [];
    for (let cycle = Math.floor((offset + EPS) / len); cycle * len < offset + this.beatsPerBar - EPS; cycle++) {
      sections.forEach((s, i) => {
        const beat = cycle * len + s.at;
        if (beat < offset - EPS || beat >= offset + this.beatsPerBar - EPS) return;
        const time = start + ((beat - offset) / this.beatsPerBar) * (end - start);
        // A planned stage (challenge) starts where its plan says, with its own name.
        if (plan?.name != null && bar === plan.startBar && Math.abs(beat) < EPS) {
          out.push({ time, partStart: true, label: plan.name, change: bar > 0 ? plan.name : null });
          return;
        }
        const partStart = !plain && s.repeat === 0;
        const label = plain ? null : partStart ? s.name : `${s.repeat + 1}/${s.repeats}`;
        // The run's start is no change, and neither is a looping song that starts over with the part it ended with.
        const prev = sections[(i - 1 + sections.length) % sections.length];
        const change = partStart && beat > EPS && prev.name !== s.name ? s.name : null;
        out.push({ time, partStart, label, change });
      });
    }
    return out;
  }

  /** What bar `bar` plays; the count-in (before fromBar) takes the content of the first bar played. */
  private content(bar: number): BarContent {
    const b = Math.max(bar, this.fromBar);
    const plan = this.opts.plan?.(b) ?? null;
    if (plan) return { pattern: plan.pattern, offset: (b - plan.startBar) * this.beatsPerBar, bpm: plan.bpm, plan };
    const { pattern, bpm, ramp, bars } = this.opts;
    const ramped = bars != null || !ramp || ramp.everyBars <= 0 ? bpm : bpm + Math.floor(b / ramp.everyBars) * ramp.stepBpm;
    return { pattern, offset: b * this.beatsPerBar, bpm: ramped, plan: null };
  }

  private barBpm(bar: number): number {
    const k = Math.max(bar, this.fromBar) - this.fromBar;
    return this.content(bar).bpm + (this.tempoShifts[k] ?? this.tempoShift);
  }

  /** Start time of bar `bar` (fromBar - 1 = count-in), extending the cache as needed. */
  private barStart(bar: number): number {
    const k = Math.max(0, bar - this.fromBar + 1);
    while (this.barStarts.length <= k) {
      const i = this.barStarts.length - 1;
      this.barStarts.push(this.barStarts[i] + (this.beatsPerBar * 60) / this.barBpm(this.fromBar + i - 1));
    }
    return this.barStarts[k];
  }

  private generateUntil(untilTime: number): void {
    const last = this.opts.bars == null ? Infinity : this.opts.bars - 1;
    while (this.nextBar <= last && this.barStart(this.nextBar) < untilTime) {
      this.generateBar(this.nextBar++);
    }
  }

  private generateBar(bar: number): void {
    const { clickGrid } = this.opts;
    if (bar - this.fromBar === this.tempoShifts.length) this.tempoShifts.push(this.tempoShift);
    const { pattern, offset } = this.content(bar);
    const bpm = this.barBpm(bar);
    const start = this.barStart(bar);
    const beat = 60 / bpm;
    const countIn = bar < this.fromBar;

    const sub = clicksPerBeat(clickGrid, pattern);
    for (let b = 0; b < this.beatsPerBar; b++) {
      for (let s = 0; s < sub && b + s / sub < this.beatsPerBar - EPS; s++) {
        const kind = s > 0 ? 'subdivision' : b === 0 ? 'downbeat' : 'beat';
        this.pendingClicks.push({ time: start + (b + s / sub) * beat, kind, countIn });
      }
    }
    if (countIn) return;

    // The pattern runs continuously across bars: a pattern shorter than a bar repeats within it,
    // a multi-bar pattern continues where the previous bar left off.
    const len = pattern.lengthBeats;
    const barFrom = offset;
    const notes: ScheduledNote[] = [];
    for (let cycle = Math.floor((barFrom + EPS) / len); cycle * len < barFrom + this.beatsPerBar - EPS; cycle++) {
      for (const n of pattern.notes) {
        let at = cycle * len + n.at - barFrom;
        if (Math.abs(at) < EPS) at = 0;
        if (at < 0 || at >= this.beatsPerBar - EPS) continue;
        notes.push({
          index: 0,
          time: start + at * beat,
          hand: n.hand,
          accent: !!n.accent,
          ...(n.grace ? { grace: n.grace } : {}),
          bar,
          bpm,
        });
      }
    }
    notes.sort((a, b) => a.time - b.time);
    for (const n of notes) n.index = this.noteIndex++;
    this.pendingNotes.push(...notes);
  }
}

/** Removes and returns the leading items with time < untilTime. */
function take<T extends { time: number }>(queue: T[], untilTime: number): T[] {
  let n = 0;
  while (n < queue.length && queue[n].time < untilTime) n++;
  return queue.splice(0, n);
}
