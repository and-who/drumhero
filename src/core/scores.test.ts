import { describe, expect, it } from 'vitest';
import type { RunRecord } from './model';
import { addToScoreBook, buildScoreBook, challengeHighscore, challengeLevelText, highscore, recentScores } from './scores';
import { summarize } from './summary';

const run = (id: string, patternId: string, startedAt: string, accuracy: number): RunRecord => ({
  formatVersion: 1,
  id,
  patternId,
  mode: 'fixed',
  startBpm: 80,
  endBpm: 80,
  startedAt,
  inputKind: 'keyboard',
  hits: [],
  judgements: [],
  summary: { ...summarize([], []), accuracy },
});

describe('score book', () => {
  it('groups runs by pattern, oldest first', () => {
    const book = buildScoreBook([
      run('b', 'p1', '2026-01-02T00:00:00Z', 50),
      run('c', 'p2', '2026-01-01T00:00:00Z', 60),
      run('a', 'p1', '2026-01-01T00:00:00Z', 40),
    ]);
    expect(book.get('p1')?.map((e) => e.runId)).toEqual(['a', 'b']);
    expect(book.get('p2')?.map((e) => e.accuracy)).toEqual([60]);
  });

  it('appends a run without changing the original book', () => {
    const book = buildScoreBook([run('a', 'p1', '2026-01-01T00:00:00Z', 40)]);
    const next = addToScoreBook(book, run('b', 'p1', '2026-01-02T00:00:00Z', 50));
    expect(next.get('p1')?.map((e) => e.runId)).toEqual(['a', 'b']);
    expect(book.get('p1')).toHaveLength(1);
    expect(addToScoreBook(book, run('c', 'p3', '2026-01-03T00:00:00Z', 1)).get('p3')).toHaveLength(1);
  });
});

describe('highscore', () => {
  it('is the best accuracy, the earliest on a tie, null without runs', () => {
    const entries = buildScoreBook([
      run('a', 'p', '2026-01-01T00:00:00Z', 80),
      run('b', 'p', '2026-01-02T00:00:00Z', 95),
      run('c', 'p', '2026-01-03T00:00:00Z', 95),
      run('d', 'p', '2026-01-04T00:00:00Z', 60),
    ]).get('p')!;
    expect(highscore(entries)?.runId).toBe('b');
    expect(highscore([])).toBeNull();
  });
});

describe('challengeHighscore', () => {
  const challenge = (id: string, startedAt: string, maxBpm: number, maxStage: number): RunRecord => ({
    ...run(id, 'p', startedAt, 50),
    mode: 'challenge',
    challenge: { stages: 3, maxStage, maxBpm },
  });

  it('is the highest tempo, then the later stage, the earliest on a tie; other runs do not count', () => {
    const entries = buildScoreBook([
      run('fixed', 'p', '2026-01-01T00:00:00Z', 99),
      challenge('a', '2026-01-02T00:00:00Z', 120, 2),
      challenge('b', '2026-01-03T00:00:00Z', 125, 0),
      challenge('c', '2026-01-04T00:00:00Z', 125, 1),
      challenge('d', '2026-01-05T00:00:00Z', 125, 1),
    ]).get('p')!;
    expect(challengeHighscore(entries)?.runId).toBe('c');
    expect(challengeHighscore(entries.slice(0, 1))).toBeNull();
  });

  it('names the stage only for several stages', () => {
    expect(challengeLevelText({ stages: 3, maxStage: 1, maxBpm: 125 })).toBe('125 BPM · stage 2/3');
    expect(challengeLevelText({ stages: 1, maxStage: 0, maxBpm: 90 })).toBe('90 BPM');
  });
});

describe('recentScores', () => {
  it('keeps the last n entries, oldest first', () => {
    const entries = buildScoreBook(
      Array.from({ length: 25 }, (_, i) => run(`r${i}`, 'p', `2026-01-01T00:00:${String(i).padStart(2, '0')}Z`, i)),
    ).get('p')!;
    const recent = recentScores(entries);
    expect(recent).toHaveLength(20);
    expect(recent[0].runId).toBe('r5');
    expect(recent.at(-1)?.runId).toBe('r24');
    expect(recentScores(entries.slice(0, 3))).toHaveLength(3);
  });
});
