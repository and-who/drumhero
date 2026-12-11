// Metronome click grid: quarters only, a fixed 8th or 16th grid, or the pattern's own subdivision.
import type { ClickGrid, Pattern } from './model';

export const CLICK_GRIDS: ClickGrid[] = ['quarter', 'eighth', 'sixteenth', 'pattern'];

export const CLICK_GRID_LABEL: Record<ClickGrid, string> = {
  quarter: 'Quarter notes',
  eighth: '8th notes',
  sixteenth: '16th notes',
  pattern: 'Pattern grid',
};

/** Clicks per beat (quarter note) for a grid; 'pattern' follows the pattern (e.g. 3 for triplets). */
export function clicksPerBeat(grid: ClickGrid, pattern: Pick<Pattern, 'subdivision'>): number {
  switch (grid) {
    case 'quarter':
      return 1;
    case 'eighth':
      return 2;
    case 'sixteenth':
      return 4;
    case 'pattern':
      return Math.max(1, pattern.subdivision);
  }
}

/**
 * Reads the click grid from stored settings. Older versions stored `clickSubdivision: boolean`,
 * where true meant the pattern's grid. Unknown values fall back to quarters.
 */
export function migrateClickGrid(stored: unknown): ClickGrid {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  if (CLICK_GRIDS.includes(s.clickGrid as ClickGrid)) return s.clickGrid as ClickGrid;
  return s.clickSubdivision === true ? 'pattern' : 'quarter';
}
