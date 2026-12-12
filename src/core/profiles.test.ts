import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type ProfileId, type RunRecord } from './model';
import { buildProfileBooks, migrateProfiles, profileAverages, windowsOf } from './profiles';
import { buildScoreBook } from './scores';
import { summarize } from './summary';

const run = (id: string, patternId: string, accuracy: number, profile: ProfileId = 'intermediate'): RunRecord => ({
  formatVersion: 3,
  id,
  profile,
  patternId,
  mode: 'fixed',
  startBpm: 80,
  endBpm: 80,
  startedAt: `2026-01-01T00:00:0${id.length}Z`,
  inputKind: 'keyboard',
  hits: [],
  judgements: [],
  summary: { ...summarize([], []), accuracy },
});

const challengeRun = (id: string, patternId: string, maxBpm: number, extra: Partial<RunRecord> = {}): RunRecord => ({
  ...run(id, patternId, 50),
  mode: 'challenge',
  challenge: { stages: 1, maxStage: 0, maxBpm },
  ...extra,
});

describe('windowsOf', () => {
  it('returns the windows of the active profile', () => {
    expect(windowsOf({ ...DEFAULT_SETTINGS, profile: 'expert' })).toEqual({ perfectMs: 18, goodMs: 35, missMs: 70 });
  });
});

describe('migrateProfiles', () => {
  it('turns the v3 windows into the intermediate ones, the others get defaults', () => {
    const windows = { perfectMs: 25, goodMs: 55, missMs: 90 };
    expect(migrateProfiles({ formatVersion: 3, windows })).toEqual({
      profile: 'intermediate',
      profiles: { ...DEFAULT_SETTINGS.profiles, intermediate: windows },
    });
  });

  it('keeps stored profiles and replaces invalid windows and profile ids by defaults', () => {
    const beginner = { perfectMs: 50, goodMs: 100, missMs: 150 };
    const migrated = migrateProfiles({
      profile: 'expert',
      profiles: { beginner, intermediate: { perfectMs: 'x' }, expert: null },
    });
    expect(migrated).toEqual({ profile: 'expert', profiles: { ...DEFAULT_SETTINGS.profiles, beginner } });
    expect(migrateProfiles({ profile: 'god' }).profile).toBe('intermediate');
    expect(migrateProfiles(undefined)).toEqual({ profile: DEFAULT_SETTINGS.profile, profiles: DEFAULT_SETTINGS.profiles });
  });
});

describe('buildProfileBooks', () => {
  it('keeps the runs of each profile apart', () => {
    const books = buildProfileBooks([run('a', 'p1', 70, 'beginner'), run('bb', 'p1', 80), run('ccc', 'p2', 90, 'beginner')]);
    expect(books.beginner.get('p1')?.map((e) => e.runId)).toEqual(['a']);
    expect([...books.beginner.keys()]).toEqual(['p1', 'p2']);
    expect(books.intermediate.get('p1')?.map((e) => e.runId)).toEqual(['bb']);
    expect(books.expert.size).toBe(0);
  });
});

describe('profileAverages', () => {
  it('is null without highscores', () => {
    expect(profileAverages(new Map())).toEqual({ accuracy: null, challengeBpm: null });
  });

  it('averages the accuracy highscores of the patterns played', () => {
    const book = buildScoreBook([run('a', 'p1', 70), run('bb', 'p1', 90), run('ccc', 'p2', 60)]);
    expect(profileAverages(book)).toEqual({ accuracy: 75, challengeBpm: null });
  });

  it('averages the challenge highscores, also of patterns passed in a song', () => {
    const song = challengeRun('a', 'composed-s', 100, {
      challenge: { stages: 2, maxStage: 1, maxBpm: 100, patterns: [{ patternId: 'p1', maxBpm: 100 }, { patternId: 'p2', maxBpm: 90 }] },
    });
    const book = buildScoreBook([song, challengeRun('bb', 'p1', 140), challengeRun('ccc', 'p1', 120)]);
    // composed-s 100, p1 140, p2 90
    expect(profileAverages(book).challengeBpm).toBe(110);
    // p2 was only passed in the song: no accuracy highscore of its own
    expect(profileAverages(book).accuracy).toBe(50);
  });
});
