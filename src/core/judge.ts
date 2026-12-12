import type { IJudge } from './contracts';
import type { Grade, Hit, Judgement, ScheduledNote, TimingWindows } from './model';

/**
 * Matches hits to the nearest unjudged note whose window contains them.
 * Each side of a note's window is clamped to half the gap to the neighbor note
 * (either hand); neighbors at the same time are skipped for clamping.
 */
export class Judge implements IJudge {
  readonly judgements: Judgement[] = [];
  readonly hits: Array<Hit & { noteIndex: number | null }> = [];

  private readonly notes: ScheduledNote[] = [];
  private readonly judged: boolean[] = [];
  /** Position (in `notes`) of the first unjudged note. */
  private first = 0;

  constructor(
    private readonly windows: TimingWindows,
    private readonly handAware: boolean,
  ) {}

  addNotes(notes: ScheduledNote[]): void {
    for (const n of notes) {
      this.notes.push(n);
      this.judged.push(false);
    }
  }

  onHit(hit: Hit): Judgement | null {
    const missSec = this.windows.missMs / 1000;
    let best = -1;
    let bestDist = Infinity;
    for (let i = this.first; i < this.notes.length; i++) {
      const note = this.notes[i];
      if (note.time - missSec > hit.time) break;
      if (this.judged[i]) continue;
      const offsetMs = (hit.time - note.time) * 1000;
      const bound = offsetMs < 0 ? this.earlyMs(i) : this.lateMs(i);
      if (Math.abs(offsetMs) > bound) continue;
      const dist = Math.abs(offsetMs);
      const better =
        dist < bestDist ||
        (dist === bestDist && hit.hand != null && note.hand === hit.hand && this.notes[best].hand !== hit.hand);
      if (better) {
        best = i;
        bestDist = dist;
      }
    }

    if (best < 0) {
      this.hits.push({ ...hit, noteIndex: null });
      return null;
    }
    const note = this.notes[best];
    this.hits.push({ ...hit, noteIndex: note.index });
    // The wrong hand is a miss; its offset is the other hand's timing, so it is left out.
    if (this.handAware && hit.hand != null && hit.hand !== note.hand) {
      return this.record(best, { noteIndex: note.index, grade: 'miss', offsetMs: null, hit });
    }
    const offsetMs = (hit.time - note.time) * 1000;
    return this.record(best, { noteIndex: note.index, grade: this.grade(offsetMs), offsetMs, hit });
  }

  advance(now: number): Judgement[] {
    const out: Judgement[] = [];
    for (let i = this.first; i < this.notes.length; i++) {
      if (this.judged[i]) continue;
      // Window ends are monotonic in note order, so we can stop at the first open one.
      if (this.notes[i].time + this.lateMs(i) / 1000 >= now) break;
      out.push(this.record(i, { noteIndex: this.notes[i].index, grade: 'miss', offsetMs: null, hit: null }));
    }
    return out;
  }

  dropPending(): void {
    let k = 0;
    for (let i = 0; i < this.notes.length; i++) {
      if (!this.judged[i]) continue;
      this.notes[k] = this.notes[i];
      this.judged[k] = true;
      k++;
    }
    this.notes.length = k;
    this.judged.length = k;
    this.first = k;
  }

  private grade(offsetMs: number): Grade {
    const d = Math.abs(offsetMs);
    if (d <= this.windows.perfectMs) return 'perfect';
    if (d <= this.windows.goodMs) return 'good';
    return 'miss';
  }

  private record(i: number, j: Judgement): Judgement {
    this.judged[i] = true;
    this.judgements.push(j);
    while (this.first < this.notes.length && this.judged[this.first]) this.first++;
    return j;
  }

  /** Early window size in ms (clamped to half the gap to the previous note). */
  private earlyMs(i: number): number {
    const t = this.notes[i].time;
    for (let k = i - 1; k >= 0; k--) {
      const gap = t - this.notes[k].time;
      if (gap > 0) return Math.min(this.windows.missMs, (gap / 2) * 1000);
    }
    return this.windows.missMs;
  }

  /** Late window size in ms (clamped to half the gap to the next note). */
  private lateMs(i: number): number {
    const t = this.notes[i].time;
    for (let k = i + 1; k < this.notes.length; k++) {
      const gap = this.notes[k].time - t;
      if (gap > 0) return Math.min(this.windows.missMs, (gap / 2) * 1000);
    }
    return this.windows.missMs;
  }
}
