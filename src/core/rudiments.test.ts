import { describe, expect, it } from 'vitest';
import { draftFromPattern } from './patternEditor';
import { RUDIMENTS, RUDIMENT_TIERS } from './rudiments';

describe('RUDIMENTS', () => {
  it('has unique ids', () => {
    expect(new Set(RUDIMENTS.map((p) => p.id)).size).toBe(RUDIMENTS.length);
  });

  it('groups them into four tiers', () => {
    expect(RUDIMENT_TIERS.map((t) => t.name)).toEqual(['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4']);
    expect(RUDIMENT_TIERS.every((t) => t.patterns.length > 0)).toBe(true);
  });

  it('plays grace notes with the other hand', () => {
    const flam = RUDIMENTS.find((p) => p.id === 'flam-tap')!;
    expect(flam.notes[0]).toEqual({ at: 0, hand: 'R', accent: true, grace: { type: 'flam', hand: 'L' } });
    expect(flam.notes[1]).toEqual({ at: 0.25, hand: 'R' });
  });

  it.each(RUDIMENTS.map((p) => [p.name, p] as const))('%s fills whole bars', (_, p) => {
    expect(p.notes.every((n) => n.at >= 0 && n.at < p.lengthBeats)).toBe(true);
    expect(p.lengthBeats % 4).toBe(0);
  });

  it.each(RUDIMENTS.map((p) => [p.name, p] as const))('%s opens in the editor', (_, p) => {
    expect(draftFromPattern(p).ok).toBe(true);
  });
});
