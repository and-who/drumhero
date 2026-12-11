import { describe, expect, it } from 'vitest';
import { clicksPerBeat, migrateClickGrid } from './clickGrid';

describe('clicksPerBeat', () => {
  it('uses a fixed grid regardless of the pattern', () => {
    expect(clicksPerBeat('quarter', { subdivision: 3 })).toBe(1);
    expect(clicksPerBeat('eighth', { subdivision: 3 })).toBe(2);
    expect(clicksPerBeat('sixteenth', { subdivision: 3 })).toBe(4);
  });

  it('follows the pattern on the pattern grid', () => {
    expect(clicksPerBeat('pattern', { subdivision: 3 })).toBe(3);
    expect(clicksPerBeat('pattern', { subdivision: 0 })).toBe(1);
  });
});

describe('migrateClickGrid', () => {
  it('keeps a stored grid', () => {
    expect(migrateClickGrid({ clickGrid: 'eighth' })).toBe('eighth');
  });

  it('maps the old subdivision flag', () => {
    expect(migrateClickGrid({ clickSubdivision: true })).toBe('pattern');
    expect(migrateClickGrid({ clickSubdivision: false })).toBe('quarter');
  });

  it('falls back to quarters', () => {
    expect(migrateClickGrid(undefined)).toBe('quarter');
    expect(migrateClickGrid({ clickGrid: 'triplet' })).toBe('quarter');
  });
});
