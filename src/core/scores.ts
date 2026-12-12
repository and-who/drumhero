import type { ChallengePass } from './challenge';
import { maxStreak } from './summary';
import type { ChallengeResult, Grade, Judgement, RunMode, RunRecord, RunSummary, Tier } from './model';

/** The part of a run needed for highscores and the score history (no hits or judgements). */
export interface ScoreEntry {
  runId: string;
  startedAt: string; // ISO date
  accuracy: number;
  tier: Tier;
  mode: RunMode;
  startBpm: number;
  endBpm: number;
  /** Longest run of perfect strokes in a row (max combo). */
  maxStreak: number;
  /** Challenge runs: highest level passed. */
  challenge?: ChallengeResult;
  /**
   * Set on the entry a song challenge adds to each pattern passed in it: the song's id. Such an entry
   * only counts for the pattern's challenge highscore; its accuracy is the song run's.
   */
  song?: string;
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
    // Runs saved before the max combo was measured get it from their judgements.
    maxStreak: r.summary.maxStreak ?? maxStreak(r.judgements),
    ...(r.challenge ? { challenge: r.challenge } : {}),
  };
}

/** The run's entry for its pattern, plus one per other pattern it passed in a song challenge. */
function scoreEntries(r: RunRecord): Array<[patternId: string, entry: ScoreEntry]> {
  const own = toScoreEntry(r);
  const fromSong = (r.challenge?.patterns ?? [])
    .filter((p) => p.patternId !== r.patternId)
    .map(({ patternId, maxBpm }): [string, ScoreEntry] => [
      patternId,
      { ...own, challenge: { stages: 1, maxStage: 0, maxBpm }, song: r.patternId },
    ]);
  return [[r.patternId, own], ...fromSong];
}

/** Groups runs by pattern, each list sorted oldest first. */
export function buildScoreBook(runs: readonly RunRecord[]): Map<string, ScoreEntry[]> {
  const book = new Map<string, ScoreEntry[]>();
  for (const r of runs) {
    for (const [patternId, entry] of scoreEntries(r)) book.set(patternId, [...(book.get(patternId) ?? []), entry]);
  }
  for (const list of book.values()) list.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return book;
}

/** Returns a new book with the run appended to its pattern's list (and the patterns it passed in a song). */
export function addToScoreBook(book: ScoreBook, r: RunRecord): Map<string, ScoreEntry[]> {
  const next = new Map(book as Map<string, ScoreEntry[]>);
  for (const [patternId, entry] of scoreEntries(r)) next.set(patternId, [...(next.get(patternId) ?? []), entry]);
  return next;
}

type LegacyGrade = Grade | 'wrongHand';
type LegacyJudgement = Omit<Judgement, 'grade'> & { grade: LegacyGrade };
type LegacyFields = 'formatVersion' | 'judgements' | 'summary';
/** A run as stored before v4: judgements may have the grade `wrongHand`. */
type V3Run = Omit<RunRecord, LegacyFields> & {
  formatVersion: 3;
  judgements: LegacyJudgement[];
  summary: Omit<RunSummary, 'counts'> & { counts: Partial<Record<LegacyGrade, number>> };
};
/** A run as stored before v3 (no profile). */
type LegacyRun = Omit<V3Run, 'formatVersion' | 'profile'> & { formatVersion: 1 | 2 };

/**
 * Stored runs in the current format. v1 challenge results (highest level played, not passed) are
 * dropped; runs before v3 were played on intermediate; before v4 the wrong hand was its own grade,
 * now it is a miss (without offset).
 */
export function migrateRun(r: RunRecord | V3Run | LegacyRun): RunRecord {
  if (r.formatVersion === 4) return r;
  if (r.formatVersion === 3) return dropWrongHand(r);
  if (r.formatVersion === 2) return dropWrongHand({ ...r, formatVersion: 3, profile: 'intermediate' });
  const { challenge: _played, ...rest } = r;
  return dropWrongHand({ ...rest, formatVersion: 3, profile: 'intermediate' });
}

function dropWrongHand(r: V3Run): RunRecord {
  const { wrongHand = 0, ...counts } = r.summary.counts;
  return {
    ...r,
    formatVersion: 4,
    judgements: r.judgements.map((j) => (j.grade === 'wrongHand' ? { ...j, grade: 'miss', offsetMs: null } : { ...j, grade: j.grade })),
    summary: {
      ...r.summary,
      counts: { perfect: counts.perfect ?? 0, good: counts.good ?? 0, miss: (counts.miss ?? 0) + wrongHand },
    },
  };
}

/** The runs of the pattern itself, without the entries song challenges added. */
export function attempts(entries: readonly ScoreEntry[]): ScoreEntry[] {
  return entries.filter((e) => e.song === undefined);
}

/** The attempt with the highest accuracy; on a tie the earliest one. Null if there are none. */
export function highscore(entries: readonly ScoreEntry[]): ScoreEntry | null {
  let best: ScoreEntry | null = null;
  for (const e of attempts(entries)) if (!best || e.accuracy > best.accuracy) best = e;
  return best;
}

/** Mean highscore accuracy over the given patterns that have one; null if none was played yet. */
export function averageHighscore(book: ScoreBook, patternIds: readonly string[]): { accuracy: number | null; played: number } {
  const bests = patternIds.flatMap((id) => highscore(book.get(id) ?? []) ?? []);
  const accuracy = bests.length ? bests.reduce((sum, e) => sum + e.accuracy, 0) / bests.length : null;
  return { accuracy, played: bests.length };
}

/** The attempt with the longest combo; on a tie the earliest one. Null without attempts or if none had a perfect stroke. */
export function maxComboHighscore(entries: readonly ScoreEntry[]): ScoreEntry | null {
  let best: ScoreEntry | null = null;
  for (const e of attempts(entries)) if (e.maxStreak > (best?.maxStreak ?? 0)) best = e;
  return best;
}

/** True if challenge result `a` beats `b`: higher tempo, then a later stage. */
export function beatsChallenge(a: ChallengeResult, b: ChallengeResult | null): boolean {
  return !b || a.maxBpm > b.maxBpm || (a.maxBpm === b.maxBpm && a.maxStage > b.maxStage);
}

/**
 * The challenge run with the highest level (also from song challenges the pattern was passed in);
 * on a tie the earliest one. Null without challenge runs.
 */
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

/** The last `n` attempts, oldest first. */
export function recentScores(entries: readonly ScoreEntry[], n = HISTORY_LENGTH): ScoreEntry[] {
  return attempts(entries).slice(-n);
}

/** Challenge highscores before a run: of the run's pattern or song, and of the patterns of its stages. */
export interface ChallengeBests {
  run: ChallengeResult | null;
  /** Highest tempo by pattern id; patterns without a challenge highscore are left out. */
  patterns: ReadonlyMap<string, number>;
}

/** The challenge highscores of pattern or song `patternId` and of the stage patterns `stageIds`. */
export function challengeBests(book: ScoreBook, patternId: string, stageIds: readonly string[]): ChallengeBests {
  const patterns = new Map<string, number>();
  for (const id of stageIds) {
    const best = id === patternId ? null : challengeHighscore(book.get(id) ?? []);
    if (best) patterns.set(id, best.challenge.maxBpm);
  }
  return { run: challengeHighscore(book.get(patternId) ?? [])?.challenge ?? null, patterns };
}

/**
 * The new challenge highscores a passed level sets: the run's own (pattern or song), and in a song the
 * one of the stage's pattern. Only highscores that existed before the run can be beaten, so a first
 * challenge sets none. Returns a line per new highscore and the highscores to compare the next pass to.
 */
export function passHighscores(
  pass: ChallengePass,
  stages: number,
  patternId: string,
  bests: ChallengeBests,
): { lines: string[]; bests: ChallengeBests } {
  const lines: string[] = [];
  let run = bests.run;
  const level: ChallengeResult = { stages, maxStage: pass.stage, maxBpm: pass.bpm };
  if (run && beatsChallenge(level, run)) {
    lines.push(challengeLevelText(level));
    run = level;
  }
  const patterns = new Map(bests.patterns);
  const prev = pass.pattern.id === patternId ? undefined : patterns.get(pass.pattern.id);
  if (prev !== undefined && pass.bpm > prev) {
    lines.push(`${pass.pattern.name} · ${Math.round(pass.bpm)} BPM`);
    patterns.set(pass.pattern.id, pass.bpm);
  }
  return { lines, bests: { run, patterns } };
}
