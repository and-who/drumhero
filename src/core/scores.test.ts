import { describe, expect, it } from 'vitest';
import type { Pattern, RunRecord } from './model';
import {
  addToScoreBook,
  averageHighscore,
  buildScoreBook,
  challengeBests,
  challengeHighscore,
  challengeLevelText,
  highscore,
  maxComboHighscore,
  migrateRun,
  passHighscores,
  recentScores,
} from './scores';
import { summarize } from './summary';

const run = (id: string, patternId: string, startedAt: string, accuracy: number): RunRecord => ({
  formatVersion: 4,
  id,
  profile: 'intermediate',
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

describe('max combo', () => {
  const withStreak = (r: RunRecord, maxStreak: number): RunRecord => ({ ...r, summary: { ...r.summary, maxStreak } });

  it('is the attempt with the longest combo, the earliest on a tie', () => {
    const book = buildScoreBook([
      withStreak(run('a', 'p1', '2026-01-01T00:00:00Z', 90), 12),
      withStreak(run('b', 'p1', '2026-01-02T00:00:00Z', 70), 30),
      withStreak(run('c', 'p1', '2026-01-03T00:00:00Z', 95), 30),
    ]);
    expect(maxComboHighscore(book.get('p1') ?? [])?.runId).toBe('b');
  });

  it('is null without a perfect stroke', () => {
    expect(maxComboHighscore(buildScoreBook([run('a', 'p1', '2026-01-01T00:00:00Z', 0)]).get('p1') ?? [])).toBeNull();
  });

  it('is taken from the judgements of runs saved before it was measured', () => {
    const { maxStreak: _, ...summary } = summarize([], []);
    const old: RunRecord = {
      ...run('a', 'p1', '2026-01-01T00:00:00Z', 80),
      judgements: (['perfect', 'perfect', 'miss', 'perfect'] as const).map((grade, noteIndex) => ({ noteIndex, grade, offsetMs: null, hit: null })),
      summary,
    };
    expect(buildScoreBook([old]).get('p1')?.[0].maxStreak).toBe(2);
  });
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

describe('averageHighscore', () => {
  it('averages the best run of each played pattern and skips unplayed ones', () => {
    const book = buildScoreBook([
      run('a', 'p1', '2026-01-01T00:00:00Z', 60),
      run('b', 'p1', '2026-01-02T00:00:00Z', 90),
      run('c', 'p2', '2026-01-03T00:00:00Z', 70),
    ]);
    expect(averageHighscore(book, ['p1', 'p2', 'p3'])).toEqual({ accuracy: 80, played: 2 });
  });

  it('is null when nothing was played', () => {
    expect(averageHighscore(new Map(), ['p1'])).toEqual({ accuracy: null, played: 0 });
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

describe('song challenges', () => {
  const songRun = (id: string, startedAt: string): RunRecord => ({
    ...run(id, 'composed-s', startedAt, 70),
    mode: 'challenge',
    challenge: {
      stages: 2,
      maxStage: 1,
      maxBpm: 110,
      patterns: [
        { patternId: 'p1', maxBpm: 115 },
        { patternId: 'p2', maxBpm: 110 },
      ],
    },
  });

  it('add an entry to each pattern passed, which counts for its challenge highscore only', () => {
    const book = buildScoreBook([run('a', 'p1', '2026-01-01T00:00:00Z', 90), songRun('s', '2026-01-02T00:00:00Z')]);
    const p1 = book.get('p1')!;
    expect(p1.map((e) => [e.runId, e.song])).toEqual([['a', undefined], ['s', 'composed-s']]);
    expect(challengeHighscore(p1)?.challenge).toEqual({ stages: 1, maxStage: 0, maxBpm: 115 });
    expect(highscore(p1)?.runId).toBe('a');
    expect(recentScores(p1).map((e) => e.runId)).toEqual(['a']);
    expect(highscore(book.get('p2')!)).toBeNull();
    expect(book.get('composed-s')).toHaveLength(1);
    expect(addToScoreBook(new Map(), songRun('t', '2026-01-03T00:00:00Z')).get('p2')?.[0].song).toBe('composed-s');
  });

  it('a pattern challenge adds no extra entry', () => {
    const r: RunRecord = { ...run('a', 'p1', '2026-01-01T00:00:00Z', 90), challenge: { stages: 1, maxStage: 0, maxBpm: 90, patterns: [{ patternId: 'p1', maxBpm: 90 }] } };
    expect(buildScoreBook([r]).get('p1')).toHaveLength(1);
  });
});

describe('migrateRun', () => {
  const { formatVersion: _v, profile: _p, ...legacy } = {
    ...run('a', 'p', '2026-01-01T00:00:00Z', 50),
    challenge: { stages: 1, maxStage: 0, maxBpm: 110 },
  };

  it('drops the challenge results of v1 runs (levels played, not passed)', () => {
    const migrated = migrateRun({ ...legacy, formatVersion: 1 });
    expect(migrated.formatVersion).toBe(4);
    expect(migrated.challenge).toBeUndefined();
    expect(migrated.summary.accuracy).toBe(50);
    expect(migrated.profile).toBe('intermediate');
  });

  it('counts v2 runs for intermediate and keeps their challenge result', () => {
    const migrated = migrateRun({ ...legacy, formatVersion: 2 });
    expect(migrated).toMatchObject({ formatVersion: 4, profile: 'intermediate', challenge: { maxBpm: 110 } });
  });

  it('turns wrong-hand judgements of v3 runs into misses without offset', () => {
    const hit = { hand: 'L' as const, time: 1, velocity: null, source: 'keyboard' as const };
    const migrated = migrateRun({
      ...legacy,
      formatVersion: 3,
      profile: 'expert',
      judgements: [
        { noteIndex: 0, grade: 'wrongHand', offsetMs: 12, hit },
        { noteIndex: 1, grade: 'perfect', offsetMs: 3, hit },
      ],
      summary: { ...legacy.summary, counts: { perfect: 1, good: 0, miss: 2, wrongHand: 1 } },
    });
    expect(migrated.formatVersion).toBe(4);
    expect(migrated.judgements.map((j) => [j.grade, j.offsetMs])).toEqual([
      ['miss', null],
      ['perfect', 3],
    ]);
    expect(migrated.summary.counts).toEqual({ perfect: 1, good: 0, miss: 3 });
  });

  it('keeps current runs', () => {
    const current: RunRecord = { ...legacy, formatVersion: 4, profile: 'expert' };
    expect(migrateRun(current)).toBe(current);
  });
});

describe('new challenge highscores while playing', () => {
  const pattern = (id: string, name: string) => ({ id, name }) as Pattern;
  const p1 = pattern('p1', 'Single Stroke Roll');
  const p2 = pattern('p2', 'Paradiddle');

  it('collects the highscores of the song and of its stage patterns', () => {
    const challenge = (id: string, patternId: string, maxBpm: number): RunRecord => ({
      ...run(id, patternId, '2026-01-01T00:00:00Z', 50),
      mode: 'challenge',
      challenge: { stages: 1, maxStage: 0, maxBpm },
    });
    const book = buildScoreBook([challenge('a', 'composed-s', 100), challenge('b', 'p1', 120)]);
    const bests = challengeBests(book, 'composed-s', ['p1', 'p2', 'p1']);
    expect(bests.run?.maxBpm).toBe(100);
    expect([...bests.patterns]).toEqual([['p1', 120]]);
  });

  it('reports what a passed level beats and updates the highscores', () => {
    const bests = { run: { stages: 2, maxStage: 1, maxBpm: 100 }, patterns: new Map([['p1', 120]]) };
    let r = passHighscores({ stage: 0, bpm: 100, pattern: p1 }, 2, 'composed-s', bests);
    expect(r.lines).toEqual([]);
    r = passHighscores({ stage: 0, bpm: 125, pattern: p1 }, 2, 'composed-s', r.bests);
    expect(r.lines).toEqual(['125 BPM · stage 1/2', 'Single Stroke Roll · 125 BPM']);
    r = passHighscores({ stage: 1, bpm: 125, pattern: p2 }, 2, 'composed-s', r.bests);
    expect(r.lines).toEqual(['125 BPM · stage 2/2']); // p2 has no challenge highscore yet
    expect(passHighscores({ stage: 1, bpm: 125, pattern: p2 }, 2, 'composed-s', r.bests).lines).toEqual([]);
  });

  it('reports nothing without a highscore before the run', () => {
    const r = passHighscores({ stage: 0, bpm: 125, pattern: p1 }, 1, 'p1', { run: null, patterns: new Map() });
    expect(r.lines).toEqual([]);
    expect(r.bests.run).toBeNull();
  });
});
