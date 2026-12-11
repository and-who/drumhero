import type { ISequencer, SequencerOptions } from './contracts';
import { clicksPerBeat } from './clickGrid';
import type { PatternMarker, PatternSection, ScheduledClick, ScheduledNote } from './model';

const EPS = 1e-9;

/**
 * Generates one count-in bar, then the bars from `fromBar` up to `bars` (or endless).
 * Bars are computed incrementally, so tempo ramps change exactly at bar boundaries.
 */
export class Sequencer implements ISequencer {
  readonly endTime: number;
  readonly firstBarTime: number;

  private readonly opts: SequencerOptions;
  private readonly beatsPerBar: number;
  private readonly fromBar: number;
  /** barStarts[i] = start time of bar fromBar + i - 1 (index 0 is the count-in bar). */
  private readonly barStarts: number[];
  /** Next bar to generate (fromBar - 1 = count-in). */
  private nextBar: number;
  private noteIndex: number;
  private pendingNotes: ScheduledNote[] = [];
  private pendingClicks: ScheduledClick[] = [];

  constructor(opts: SequencerOptions) {
    this.opts = opts;
    const [num, den] = opts.pattern.timeSignature;
    this.beatsPerBar = (num * 4) / den;
    this.fromBar = opts.fromBar ?? 0;
    this.nextBar = this.fromBar - 1;
    this.noteIndex = opts.firstIndex ?? 0;
    this.barStarts = [opts.startTime];
    this.firstBarTime = this.barStart(this.fromBar);
    this.endTime = opts.bars == null ? Infinity : this.barStart(opts.bars);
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
    const { pattern } = this.opts;
    const len = pattern.lengthBeats;
    const sections: PatternSection[] = pattern.sections ?? [{ at: 0, name: '', repeat: 0, repeats: 1 }];
    const plain = !pattern.sections;
    const last = this.opts.bars == null ? Infinity : this.opts.bars - 1;
    const out: PatternMarker[] = [];
    for (let bar = this.fromBar; bar <= last && this.barStart(bar) <= toTime; bar++) {
      const start = this.barStart(bar);
      const end = this.barStart(bar + 1);
      if (end < fromTime) continue;
      const barFrom = bar * this.beatsPerBar;
      const barTo = barFrom + this.beatsPerBar;
      for (let cycle = Math.floor((barFrom + EPS) / len); cycle * len < barTo - EPS; cycle++) {
        for (const s of sections) {
          const beat = cycle * len + s.at;
          if (beat < barFrom - EPS || beat >= barTo - EPS) continue;
          const time = start + ((beat - barFrom) / this.beatsPerBar) * (end - start);
          if (time < fromTime || time > toTime) continue;
          const partStart = !plain && s.repeat === 0;
          const label = plain ? null : partStart ? s.name : `${s.repeat + 1}/${s.repeats}`;
          out.push({ time, partStart, label });
        }
      }
    }
    return out;
  }

  /** Tempo of bar `bar`; the count-in (before fromBar) takes the tempo of the first bar played. */
  private barBpm(bar: number): number {
    const { bpm, ramp, bars } = this.opts;
    const b = Math.max(bar, this.fromBar);
    if (bars != null || !ramp || ramp.everyBars <= 0) return bpm;
    return bpm + Math.floor(b / ramp.everyBars) * ramp.stepBpm;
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
    const { pattern, clickGrid, clicks = 'all' } = this.opts;
    const start = this.barStart(bar);
    const bpm = this.barBpm(bar);
    const beat = 60 / bpm;
    const countIn = bar < this.fromBar;

    const sub = clicksPerBeat(clickGrid, pattern);
    const beats = countIn || clicks === 'all' ? this.beatsPerBar : 0;
    for (let b = 0; b < beats; b++) {
      for (let s = 0; s < sub && b + s / sub < this.beatsPerBar - EPS; s++) {
        const kind = s > 0 ? 'subdivision' : b === 0 ? 'downbeat' : 'beat';
        this.pendingClicks.push({ time: start + (b + s / sub) * beat, kind, countIn });
      }
    }
    if (countIn) return;

    // The pattern runs continuously across bars: a pattern shorter than a bar repeats within it,
    // a multi-bar pattern continues where the previous bar left off.
    const len = pattern.lengthBeats;
    const barFrom = bar * this.beatsPerBar;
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
