import { describe, expect, it } from 'vitest';
import { validateComposedSong } from './composedSong';
import { DEFAULT_SONGS } from './defaultSongs';
import { SOLO_PART_ID } from './model';
import { RUDIMENTS } from './rudiments';

describe('default songs', () => {
  it('are valid composed songs', () => {
    for (const s of DEFAULT_SONGS) expect(validateComposedSong(s)).toEqual([]);
  });

  it('only use existing rudiments', () => {
    const ids = new Set(RUDIMENTS.map((p) => p.id));
    for (const s of DEFAULT_SONGS) {
      for (const p of s.parts) if (p.patternId !== SOLO_PART_ID) expect(ids).toContain(p.patternId);
    }
  });

  it('have unique ids', () => {
    expect(new Set(DEFAULT_SONGS.map((s) => s.id)).size).toBe(DEFAULT_SONGS.length);
  });
});
