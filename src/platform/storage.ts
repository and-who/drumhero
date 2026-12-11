import { validateComposedSong } from '../core/composedSong';
import {
  DEFAULT_SETTINGS,
  type ComposedSong,
  type Pattern,
  type RunRecord,
  type Settings,
  type Song,
} from '../core/model';
import { migrateClickGrid } from '../core/clickGrid';
import { migrateMidiSettings } from '../core/midiPads';
import { migratePadNav } from '../core/padNav';
import { validatePattern } from '../core/patternEditor';

const DB_NAME = 'drumhero';
// v2: adds the `patterns` store for custom patterns.
// v3: adds `songs` (levels generated from audio files) and `songAudio` (their audio, as Blobs).
// v4: adds `composedSongs` (songs built from rudiments and custom patterns).
const DB_VERSION = 4;
const SETTINGS = 'settings';
const RUNS = 'runs';
const PATTERNS = 'patterns';
const SONGS = 'songs';
const SONG_AUDIO = 'songAudio';
const COMPOSED_SONGS = 'composedSongs';

/** Wraps an IDBRequest in a promise. */
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Resolves when the transaction has committed. */
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS);
        if (!db.objectStoreNames.contains(RUNS)) {
          db.createObjectStore(RUNS, { keyPath: 'id' }).createIndex('patternId', 'patternId');
        }
        if (!db.objectStoreNames.contains(PATTERNS)) db.createObjectStore(PATTERNS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(SONGS)) db.createObjectStore(SONGS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(SONG_AUDIO)) db.createObjectStore(SONG_AUDIO);
        if (!db.objectStoreNames.contains(COMPOSED_SONGS)) db.createObjectStore(COMPOSED_SONGS, { keyPath: 'id' });
      };
      r.onsuccess = () => {
        const db = r.result;
        // Let a newer version (other tab) upgrade; reopen on next access.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('IndexedDB open blocked'));
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Recursively merges `stored` onto `defaults`; arrays and primitives are replaced. */
function deepMerge<T>(defaults: T, stored: unknown): T {
  if (!isPlainObject(defaults) || !isPlainObject(stored)) {
    return stored === undefined ? structuredClone(defaults) : (stored as T);
  }
  const out: Record<string, unknown> = { ...stored };
  for (const [k, v] of Object.entries(defaults)) out[k] = deepMerge(v, stored[k]);
  return out as T;
}

/** Returns DEFAULT_SETTINGS merged with stored values. */
export async function loadSettings(): Promise<Settings> {
  const db = await openDb();
  const stored = await req<unknown>(db.transaction(SETTINGS).objectStore(SETTINGS).get(SETTINGS));
  const {
    clickSubdivision: _oldGrid,
    sounds: _oldSounds,
    ...settings
  } = deepMerge(DEFAULT_SETTINGS, stored) as Settings & { clickSubdivision?: unknown; sounds?: unknown };
  // Older versions stored one pad per hand, a click subdivision flag and a sound per key and pad (v1).
  return {
    ...settings,
    formatVersion: DEFAULT_SETTINGS.formatVersion,
    clickGrid: migrateClickGrid(stored),
    midi: migrateMidiSettings(isPlainObject(stored) ? stored.midi : undefined),
    padNav: migratePadNav(isPlainObject(stored) ? stored.padNav : undefined),
  };
}

export async function saveSettings(s: Settings): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SETTINGS, 'readwrite');
  tx.objectStore(SETTINGS).put(s, SETTINGS);
  await done(tx);
}

export async function saveRun(r: RunRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(RUNS, 'readwrite');
  tx.objectStore(RUNS).put(r);
  await done(tx);
}

/** All runs (or those of one pattern), oldest first by startedAt. */
export async function listRuns(patternId?: string): Promise<RunRecord[]> {
  const db = await openDb();
  const store = db.transaction(RUNS).objectStore(RUNS);
  const runs = await req<RunRecord[]>(
    patternId === undefined ? store.getAll() : store.index('patternId').getAll(patternId),
  );
  return runs.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** All valid custom patterns, sorted by name. Invalid stored patterns are skipped and logged. */
export async function listPatterns(): Promise<Pattern[]> {
  const db = await openDb();
  const stored = await req<unknown[]>(db.transaction(PATTERNS).objectStore(PATTERNS).getAll());
  const patterns: Pattern[] = [];
  for (const p of stored) {
    const errors = validatePattern(p);
    if (errors.length === 0) patterns.push(p as Pattern);
    else console.warn('Skipping invalid stored pattern', p, errors);
  }
  return patterns.sort((a, b) => a.name.localeCompare(b.name));
}

// The theme lives in localStorage, not IndexedDB: it must be readable synchronously before the
// first render so the page does not flash in the wrong theme.
const THEME_KEY = 'drumhero.theme';

/** The stored theme id, or null if none is stored or storage is unavailable. */
export function loadTheme(): string | null {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

export function saveTheme(id: string): void {
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    // Not persisted (e.g. private mode); the theme still applies for this session.
  }
}

/** Creates or overwrites a custom pattern. */
export async function savePattern(p: Pattern): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(PATTERNS, 'readwrite');
  tx.objectStore(PATTERNS).put(p);
  await done(tx);
}

/** Deletes a custom pattern. Its runs are kept. */
export async function deletePattern(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(PATTERNS, 'readwrite');
  tx.objectStore(PATTERNS).delete(id);
  await done(tx);
}

/** Structural check of a stored song; the pattern is not run through the editor's grid rules. */
function isValidSong(v: unknown): v is Song {
  if (!isPlainObject(v)) return false;
  const p = v.pattern;
  return (
    v.formatVersion === 1 &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.bpm === 'number' &&
    v.bpm > 0 &&
    typeof v.firstBeatSec === 'number' &&
    isPlainObject(p) &&
    p.id === v.id &&
    typeof p.lengthBeats === 'number' &&
    p.lengthBeats > 0 &&
    Array.isArray(p.notes) &&
    p.notes.length > 0
  );
}

/** All valid songs, sorted by name. Invalid stored songs are skipped and logged. */
export async function listSongs(): Promise<Song[]> {
  const db = await openDb();
  const stored = await req<unknown[]>(db.transaction(SONGS).objectStore(SONGS).getAll());
  const songs: Song[] = [];
  for (const s of stored) {
    if (isValidSong(s)) songs.push(s);
    else console.warn('Skipping invalid stored song', s);
  }
  return songs.sort((a, b) => a.name.localeCompare(b.name));
}

/** Creates or overwrites a song together with its audio. */
export async function saveSong(song: Song, audio: Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([SONGS, SONG_AUDIO], 'readwrite');
  tx.objectStore(SONGS).put(song);
  tx.objectStore(SONG_AUDIO).put(audio, song.id);
  await done(tx);
}

/** Updates a song's metadata and pattern; the stored audio is kept. */
export async function updateSong(song: Song): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SONGS, 'readwrite');
  tx.objectStore(SONGS).put(song);
  await done(tx);
}

export async function loadSongAudio(id: string): Promise<Blob | null> {
  const db = await openDb();
  const blob = await req<unknown>(db.transaction(SONG_AUDIO).objectStore(SONG_AUDIO).get(id));
  return blob instanceof Blob ? blob : null;
}

/** Deletes a song and its audio. Its runs are kept. */
export async function deleteSong(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([SONGS, SONG_AUDIO], 'readwrite');
  tx.objectStore(SONGS).delete(id);
  tx.objectStore(SONG_AUDIO).delete(id);
  await done(tx);
}

/** All valid composed songs, sorted by name. Invalid stored songs are skipped and logged. */
export async function listComposedSongs(): Promise<ComposedSong[]> {
  const db = await openDb();
  const stored = await req<unknown[]>(db.transaction(COMPOSED_SONGS).objectStore(COMPOSED_SONGS).getAll());
  const songs: ComposedSong[] = [];
  for (const s of stored) {
    const errors = validateComposedSong(s);
    if (errors.length === 0) songs.push(s as ComposedSong);
    else console.warn('Skipping invalid stored composed song', s, errors);
  }
  return songs.sort((a, b) => a.name.localeCompare(b.name));
}

/** Creates or overwrites a composed song. */
export async function saveComposedSong(song: ComposedSong): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(COMPOSED_SONGS, 'readwrite');
  tx.objectStore(COMPOSED_SONGS).put(song);
  await done(tx);
}

/** Deletes a composed song. Its runs are kept. */
export async function deleteComposedSong(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(COMPOSED_SONGS, 'readwrite');
  tx.objectStore(COMPOSED_SONGS).delete(id);
  await done(tx);
}
