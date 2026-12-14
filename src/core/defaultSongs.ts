// Example songs, one per theme: three of the theme's rudiments with a solo between them. They are
// stored once when the database is created or upgraded (see platform/storage.ts) and are ordinary
// composed songs from then on: the player can edit or delete them, and deleted ones stay deleted.
import { COMPOSED_ID_PREFIX } from './composedSong';
import { SOLO_PART_ID, type ComposedSong } from './model';

function song(theme: string, name: string, [a, b, c]: [string, string, string]): ComposedSong {
  return {
    formatVersion: 1,
    id: `${COMPOSED_ID_PREFIX}example-${theme}`,
    name,
    parts: [
      { patternId: a, repeats: 2 },
      { patternId: b, repeats: 2 },
      { patternId: SOLO_PART_ID, repeats: 1 },
      { patternId: c, repeats: 2 },
    ],
    createdAt: '2026-12-14T00:00:00.000Z',
  };
}

export const DEFAULT_SONGS: ReadonlyArray<ComposedSong> = [
  song('jungle', 'Jungle', ['single-stroke-four', 'paradiddle-diddle', 'flam-tap']),
  song('studio', 'Studio', ['single-stroke-roll', 'single-paradiddle', 'drag']),
  song('neon', 'Neon', ['double-stroke-roll', 'single-paradiddle', 'triple-stroke-roll']),
  song('atelier', 'Atelier', ['flam-accent', 'five-stroke-roll', 'single-ratamacue']),
  song('lounge', 'Lounge', ['double-paradiddle', 'flam-paradiddle', 'single-drag-tap']),
];
