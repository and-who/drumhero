import type { ChallengeResult, RunMode, RunRecord, Tier } from './model';

/** The part of a run needed for highscores and the score history (no hits or judgements). */
export interface ScoreEntry {
  runId: string;
  startedAt: string; // ISO date
  accuracy: number;
  tier: Tier;
  mode: RunMode;
  startBpm: number;
  endBpm: number;
  /** Challenge runs: highest level reached. */
  challenge?: ChallengeResult;
}

/** Score entries per pattern id, each list oldest first. */
export type ScoreBook = ReadonlyMap<string, readonly ScoreEntry[]>;

/** Number of attempts shown in the score history. */
export const HISTORY_LENGTH = 20;

export function toScoreEntry(r: RunRecord): ScoreEntry {
  return {
    runId: r.id,
    startedAt: r.startedAt,
    accuracy: r.summary.accuracy,
    tier: r.summary.tier,
    mode: r.mode,
    startBpm: r.startBpm,
    endBpm: r.endBpm,
    ...(r.challenge ? { challenge: r.challenge } : {}),
  };
}

/** Groups runs by pattern, each list sorted oldest first. */
export function buildScoreBook(runs: readonly RunRecord[]): Map<string, ScoreEntry[]> {
  const book = new Map<string, ScoreEntry[]>();
  for (const r of runs) {
    const list = book.get(r.patternId) ?? [];
    list.push(toScoreEntry(r));
    book.set(r.patternId, list);
  }
  for (const list of book.values()) list.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return book;
}

/** Returns a new book with the run appended to its pattern's list. */
export function addToScoreBook(book: ScoreBook, r: RunRecord): Map<string, ScoreEntry[]> {
  const next = new Map(book as Map<string, ScoreEntry[]>);
  next.set(r.patternId, [...(book.get(r.patternId) ?? []), toScoreEntry(r)]);
  return next;
}

/** The entry with the highest accuracy; on a tie the earliest one. Null if there are none. */
export function highscore(entries: readonly ScoreEntry[]): ScoreEntry | null {
  let best: ScoreEntry | null = null;
  for (const e of entries) if (!best || e.accuracy > best.accuracy) best = e;
  return best;
}

/** True if challenge result `a` beats `b`: higher tempo, then a later stage. */
export function beatsChallenge(a: ChallengeResult, b: ChallengeResult | null): boolean {
  return !b || a.maxBpm > b.maxBpm || (a.maxBpm === b.maxBpm && a.maxStage > b.maxStage);
}

/** The challenge run with the highest level; on a tie the earliest one. Null without challenge runs. */
export function challengeHighscore(entries: readonly ScoreEntry[]): (ScoreEntry & { challenge: ChallengeResult }) | null {
  let best: (ScoreEntry & { challenge: ChallengeResult }) | null = null;
  for (const e of entries) {
    if (e.challenge && beatsChallenge(e.challenge, best?.challenge ?? null)) best = { ...e, challenge: e.challenge };
  }
  return best;
}

/** "125 BPM", with the stage for challenges over several patterns, e.g. "125 BPM · stage 2/3". */
export function challengeLevelText(c: ChallengeResult): string {
  return `${Math.round(c.maxBpm)} BPM${c.stages > 1 ? ` · stage ${c.maxStage + 1}/${c.stages}` : ''}`;
}

/** The last `n` entries, oldest first. */
export function recentScores(entries: readonly ScoreEntry[], n = HISTORY_LENGTH): ScoreEntry[] {
  return entries.slice(-n);
}
