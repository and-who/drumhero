import type { IJudge } from './contracts';
import type { Grade, Hit, Judgement, ScheduledNote, TimingWindows } from './model';

/**
 * Matches hits to the nearest unjudged note whose window contains them.
 * Each side of a note's window is clamped to half the gap to the neighbor note
 * (either hand); neighbors at the same time are skipped for clamping.
 *
 * Grace notes (flam: 1 stroke, drag: 2) are not graded, but their strokes must not count against
 * the main note. With a known hand, strokes of the grace hand are absorbed by the main note. With
 * an unknown hand, an early hit is held back: if more strokes follow, it was a grace stroke and the
 * last one is the main stroke; if none follows, it is judged when the note's window ends.
 */
export class Judge implements IJudge {
  readonly judgements: Judgement[] = [];
  readonly hits: Array<Hit & { noteIndex: number | null }> = [];

  private readonly notes: ScheduledNote[] = [];
  private readonly judged: boolean[] = [];
  /** Grace strokes still expected per note. */
  private readonly graceLeft: number[] = [];
  /** Early hit of unknown hand held back per note (it may still turn out to be a grace stroke). */
  private readonly pending: Array<Hit | null> = [];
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
      this.graceLeft.push(n.grace ? (n.grace.type === 'drag' ? 2 : 1) : 0);
      this.pending.push(null);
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
    const offsetMs = (hit.time - note.time) * 1000;
    const handKnown = this.handAware && hit.hand != null;
    if (this.graceLeft[best] > 0) {
      if (handKnown && note.grace && hit.hand === note.grace.hand) {
        this.graceLeft[best]--;
        return null;
      }
      if (!handKnown) {
        // A held-back hit followed by another one was a grace stroke.
        if (this.pending[best]) this.graceLeft[best]--;
        if (offsetMs < 0 && this.graceLeft[best] > 0) {
          this.pending[best] = hit;
          return null;
        }
      }
    }
    // The wrong hand is a miss; its offset is the other hand's timing, so it is left out.
    if (this.handAware && hit.hand != null && hit.hand !== note.hand) {
      return this.record(best, { noteIndex: note.index, grade: 'miss', offsetMs: null, hit });
    }
    return this.record(best, { noteIndex: note.index, grade: this.grade(offsetMs), offsetMs, hit });
  }

  advance(now: number): Judgement[] {
    const out: Judgement[] = [];
    for (let i = this.first; i < this.notes.length; i++) {
      if (this.judged[i]) continue;
      // Window ends are monotonic in note order, so we can stop at the first open one.
      if (this.notes[i].time + this.lateMs(i) / 1000 >= now) break;
      const note = this.notes[i];
      const hit = this.pending[i];
      if (hit) {
        const offsetMs = (hit.time - note.time) * 1000;
        out.push(this.record(i, { noteIndex: note.index, grade: this.grade(offsetMs), offsetMs, hit }));
      } else {
        out.push(this.record(i, { noteIndex: note.index, grade: 'miss', offsetMs: null, hit: null }));
      }
    }
    return out;
  }

  dropPending(): void {
    let k = 0;
    for (let i = 0; i < this.notes.length; i++) {
      if (!this.judged[i]) continue;
      this.notes[k] = this.notes[i];
      this.judged[k] = true;
      this.graceLeft[k] = this.graceLeft[i];
      this.pending[k] = null;
      k++;
    }
    this.notes.length = k;
    this.judged.length = k;
    this.graceLeft.length = k;
    this.pending.length = k;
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
