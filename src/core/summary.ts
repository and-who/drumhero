import { summarizeTempo, timingPoint, type TimingPoint } from './tempoFit';
import type { BarStats, Grade, Hand, HandTiming, Judgement, RunSummary, ScheduledNote, Tier } from './model';

const WEIGHTS: Record<Grade, number> = { perfect: 100, good: 70, miss: 0 };

/** Weighted accuracy over all notes (unjudged notes count as 0), tier, counts, per-hand timing, played tempo and max combo. */
export function summarize(judgements: readonly Judgement[], notes: readonly ScheduledNote[]): RunSummary {
  const counts: Record<Grade, number> = { perfect: 0, good: 0, miss: 0 };
  const offsets: Record<Hand, number[]> = { L: [], R: [] };
  const noteOf = new Map(notes.map((n) => [n.index, n]));
  const timingPoints: TimingPoint[] = [];
  let points = 0;

  for (const j of judgements) {
    counts[j.grade]++;
    points += WEIGHTS[j.grade];
    const note = noteOf.get(j.noteIndex);
    if (note && j.offsetMs != null) offsets[note.hand].push(j.offsetMs);
    const tp = timingPoint(j, note);
    if (tp) timingPoints.push(tp);
  }

  const totalNotes = notes.length;
  const accuracy = weightedAccuracy(judgements, totalNotes);
  return {
    totalNotes,
    counts,
    accuracy,
    tier: tierFor(accuracy),
    timing: { L: handTiming(offsets.L), R: handTiming(offsets.R) },
    tempo: summarizeTempo(timingPoints),
    maxStreak: maxStreak(judgements),
  };
}

/** Longest run of perfect strokes in a row, in the order the judgements were made (as the combo meter counts). */
export function maxStreak(judgements: readonly Judgement[]): number {
  let best = 0;
  let streak = 0;
  for (const j of judgements) {
    streak = j.grade === 'perfect' ? streak + 1 : 0;
    best = Math.max(best, streak);
  }
  return best;
}

/** Weighted accuracy 0..100 of `totalNotes` notes from their judgements (unjudged notes count as 0). */
export function weightedAccuracy(judgements: readonly Judgement[], totalNotes: number): number {
  if (totalNotes <= 0) return 0;
  let points = 0;
  for (const j of judgements) points += WEIGHTS[j.grade];
  return points / totalNotes;
}

/** Counts and weighted accuracy per bar, for bars 0..bars-1 (bars without notes get accuracy null). */
export function barStats(judgements: readonly Judgement[], notes: readonly ScheduledNote[], bars: number): BarStats[] {
  const stats: BarStats[] = Array.from({ length: bars }, (_, bar) => ({
    bar,
    totalNotes: 0,
    counts: { perfect: 0, good: 0, miss: 0 },
    accuracy: null,
  }));
  const points = new Array<number>(bars).fill(0);
  const barOf = new Map<number, number>();
  for (const n of notes) {
    if (n.bar < 0 || n.bar >= bars) continue;
    barOf.set(n.index, n.bar);
    stats[n.bar].totalNotes++;
  }
  for (const j of judgements) {
    const bar = barOf.get(j.noteIndex);
    if (bar === undefined) continue;
    stats[bar].counts[j.grade]++;
    points[bar] += WEIGHTS[j.grade];
  }
  for (const s of stats) if (s.totalNotes > 0) s.accuracy = points[s.bar] / s.totalNotes;
  return stats;
}

/** Lowest accuracy (inclusive) of each tier, best tier first. */
export const TIER_MIN: readonly { tier: Tier; min: number }[] = [
  { tier: 'S', min: 95 },
  { tier: 'A', min: 90 },
  { tier: 'B', min: 80 },
  { tier: 'C', min: 0 },
];

export function tierFor(accuracy: number): Tier {
  return TIER_MIN.find((t) => accuracy >= t.min)?.tier ?? 'C';
}

/** Lowest tempo (inclusive, BPM) of each tier for challenge highscores, best tier first. Same for all profiles and patterns. */
export const BPM_TIER_MIN: readonly { tier: Tier; min: number }[] = [
  { tier: 'S', min: 130 },
  { tier: 'A', min: 110 },
  { tier: 'B', min: 90 },
  { tier: 'C', min: 0 },
];

/** Tier of a challenge tempo, so BPM highscores get the tier colors. */
export function bpmTier(bpm: number): Tier {
  return BPM_TIER_MIN.find((t) => Math.round(bpm) >= t.min)?.tier ?? 'C';
}

/** True if tier `a` is better than tier `b`. */
export function betterTier(a: Tier, b: Tier): boolean {
  const rank = (t: Tier) => TIER_MIN.findIndex((m) => m.tier === t);
  return rank(a) < rank(b);
}

/** Mean and sample standard deviation of signed offsets. */
function handTiming(xs: number[]): HandTiming {
  const count = xs.length;
  if (count === 0) return { meanOffsetMs: null, stdDevMs: null, count };
  const mean = xs.reduce((a, b) => a + b, 0) / count;
  if (count < 2) return { meanOffsetMs: mean, stdDevMs: null, count };
  const variance = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (count - 1);
  return { meanOffsetMs: mean, stdDevMs: Math.sqrt(variance), count };
}

/** A run from this accuracy (%) suggests a tempo SUGGEST_STEP_BPM faster. */
export const SUGGEST_THRESHOLD = 90;
export const SUGGEST_STEP_BPM = 5;

/** Returns bpm + SUGGEST_STEP_BPM if accuracy >= SUGGEST_THRESHOLD, else null. */
export function suggestBpm(summary: RunSummary, bpm: number): number | null {
  return summary.accuracy >= SUGGEST_THRESHOLD ? bpm + SUGGEST_STEP_BPM : null;
}
