import { describe, expect, it } from 'vitest';
import { draftFromPattern } from './patternEditor';
import { RUDIMENTS } from './rudiments';

describe('RUDIMENTS', () => {
  it('has unique ids', () => {
    expect(new Set(RUDIMENTS.map((p) => p.id)).size).toBe(RUDIMENTS.length);
  });

  it.each(RUDIMENTS.map((p) => [p.name, p] as const))('%s opens in the editor', (_, p) => {
    expect(draftFromPattern(p).ok).toBe(true);
  });
});
