// Difficulty profiles: each sets its own timing windows, and highscores are kept per profile.
import { DEFAULT_SETTINGS, type ProfileId, type RunRecord, type Settings, type TimingWindows } from './model';
import { buildScoreBook, challengeHighscore, highscore, type ScoreBook, type ScoreEntry } from './scores';

export const PROFILES: ProfileId[] = ['beginner', 'intermediate', 'expert'];

export const PROFILE_LABEL: Record<ProfileId, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  expert: 'Expert',
};

/** Timing windows of the active profile. */
export function windowsOf(settings: Pick<Settings, 'profile' | 'profiles'>): TimingWindows {
  return settings.profiles[settings.profile];
}

function isWindows(w: unknown): w is TimingWindows {
  if (typeof w !== 'object' || w === null) return false;
  const r = w as Record<string, unknown>;
  return [r.perfectMs, r.goodMs, r.missMs].every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
}

/**
 * Reads the active profile and the windows per profile from stored settings. v3 stored a single
 * `windows`, which become intermediate's (the profile older runs are counted for). Missing or invalid
 * windows fall back to the defaults.
 */
export function migrateProfiles(stored: unknown): Pick<Settings, 'profile' | 'profiles'> {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  const storedProfiles = typeof s.profiles === 'object' && s.profiles !== null ? (s.profiles as Record<string, unknown>) : {};
  const profiles = {} as Record<ProfileId, TimingWindows>;
  for (const id of PROFILES) {
    const own = storedProfiles[id];
    const legacy = id === 'intermediate' ? s.windows : undefined;
    profiles[id] = { ...(isWindows(own) ? own : isWindows(legacy) ? legacy : DEFAULT_SETTINGS.profiles[id]) };
  }
  const profile = PROFILES.includes(s.profile as ProfileId) ? (s.profile as ProfileId) : DEFAULT_SETTINGS.profile;
  return { profile, profiles };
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
