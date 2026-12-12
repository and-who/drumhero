// Difficulty profiles: each has fixed timing windows, and highscores are kept per profile.
import { DEFAULT_SETTINGS, type ProfileId, type RunRecord, type Settings, type TimingWindows } from './model';
import { buildScoreBook, challengeHighscore, highscore, type ScoreBook, type ScoreEntry } from './scores';

export const PROFILES: ProfileId[] = ['beginner', 'intermediate', 'expert'];

export const PROFILE_LABEL: Record<ProfileId, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  expert: 'Expert',
};

/** Timing windows per profile. Fixed, so highscores of a profile stay comparable. */
export const PROFILE_WINDOWS: Record<ProfileId, TimingWindows> = {
  beginner: { perfectMs: 45, goodMs: 90, missMs: 140 },
  intermediate: { perfectMs: 30, goodMs: 60, missMs: 100 },
  expert: { perfectMs: 18, goodMs: 35, missMs: 70 },
};

/** Timing windows of the active profile. */
export function windowsOf(settings: Pick<Settings, 'profile'>): TimingWindows {
  return PROFILE_WINDOWS[settings.profile];
}

/** Reads the active profile from stored settings; an unknown one falls back to the default. */
export function migrateProfile(stored: unknown): ProfileId {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  return PROFILES.includes(s.profile as ProfileId) ? (s.profile as ProfileId) : DEFAULT_SETTINGS.profile;
}

/** A score book per profile, each with only the runs played on it. */
export function buildProfileBooks(runs: readonly RunRecord[]): Record<ProfileId, ScoreBook> {
  const books = {} as Record<ProfileId, ScoreBook>;
  for (const id of PROFILES) books[id] = buildScoreBook(runs.filter((r) => r.profile === id));
  return books;
}

export interface ProfileAverages {
  /** Mean accuracy % of the accuracy highscores of all patterns and songs played; null if none. */
  accuracy: number | null;
  /** Mean tempo of the challenge highscores (including patterns passed in song challenges); null if none. */
  challengeBpm: number | null;
}

const mean = (xs: number[]) => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export function profileAverages(book: ScoreBook): ProfileAverages {
  const lists: Array<readonly ScoreEntry[]> = [...book.values()];
  return {
    accuracy: mean(lists.flatMap((l) => highscore(l)?.accuracy ?? [])),
    challengeBpm: mean(lists.flatMap((l) => challengeHighscore(l)?.challenge.maxBpm ?? [])),
  };
}
