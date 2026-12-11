// Pad navigation: MIDI pads act as buttons (up, down, left, right, select, back) that drive the UI
// outside of runs. Pure TypeScript: the pad → action mapping and the spatial focus search.
import type { Settings } from './model';

export const NAV_ACTIONS = ['up', 'down', 'left', 'right', 'select', 'back'] as const;
export type NavAction = (typeof NAV_ACTIONS)[number];
export type Direction = 'up' | 'down' | 'left' | 'right';
export type PadNavConfig = Settings['padNav'];

export const NAV_LABEL: Record<NavAction, string> = {
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  select: 'Select',
  back: 'Back',
};

export const NAV_SYMBOL: Record<NavAction, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  select: '●',
  back: '↩',
};

export function emptyPadNav(): PadNavConfig {
  return { up: [], down: [], left: [], right: [], select: [], back: [] };
}

/** The action of a pad, or null if it has none. */
export function navAction(cfg: PadNavConfig, note: number): NavAction | null {
  return NAV_ACTIONS.find((a) => cfg[a].includes(note)) ?? null;
}

export function isPadNavConfigured(cfg: PadNavConfig): boolean {
  return NAV_ACTIONS.some((a) => cfg[a].length > 0);
}

/** Assigns a pad to one action (removing it from every other) or unassigns it (action null). */
export function assignNavPad(cfg: PadNavConfig, note: number, action: NavAction | null): PadNavConfig {
  const out = emptyPadNav();
  for (const a of NAV_ACTIONS) {
    const without = cfg[a].filter((n) => n !== note);
    out[a] = a === action ? [...without, note].sort((x, y) => x - y) : without;
  }
  return out;
}

function isNote(v: unknown): v is number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 127;
}

/** Validates stored pad navigation; invalid notes are dropped, a pad shared by two actions keeps the later one. */
export function migratePadNav(stored: unknown): PadNavConfig {
  const s = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  let cfg = emptyPadNav();
  for (const a of NAV_ACTIONS) {
    const notes = s[a];
    if (!Array.isArray(notes)) continue;
    for (const n of notes) if (isNote(n)) cfg = assignNavPad(cfg, n, a);
  }
  return cfg;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Elements may overlap their neighbors by this much (borders, outlines) and still count as beyond. */
const OVERLAP_PX = 2;
/** Sideways offset weighs more than distance, so the element straight ahead wins over a closer one off to the side. */
const CROSS_WEIGHT = 2;

/**
 * Index of the candidate to move focus to from `from` in direction `dir`, or null if there is none.
 * Prefers candidates fully beyond `from`'s edge; falls back to candidates whose center lies beyond.
 */
export function pickNeighbor(from: Rect, candidates: readonly Rect[], dir: Direction): number | null {
  const vertical = dir === 'up' || dir === 'down';
  const sign = dir === 'down' || dir === 'right' ? 1 : -1;
  const center = (r: Rect) => (vertical ? [(r.left + r.right) / 2, (r.top + r.bottom) / 2] : [(r.top + r.bottom) / 2, (r.left + r.right) / 2]);
  // Edges along the movement axis, flipped so that "ahead" is always the positive direction.
  const near = (r: Rect) => (vertical ? (sign > 0 ? r.top : -r.bottom) : sign > 0 ? r.left : -r.right);
  const far = (r: Rect) => (vertical ? (sign > 0 ? r.bottom : -r.top) : sign > 0 ? r.right : -r.left);
  const crossGap = (r: Rect) =>
    vertical ? Math.max(0, r.left - from.right, from.left - r.right) : Math.max(0, r.top - from.bottom, from.top - r.bottom);

  const best = (score: (r: Rect) => number | null) => {
    let index: number | null = null;
    let min = Infinity;
    candidates.forEach((r, i) => {
      const s = score(r);
      if (s !== null && s < min) {
        min = s;
        index = i;
      }
    });
    return index;
  };

  const [fromCross, fromMain] = center(from);
  const strict = best((r) => {
    const gap = near(r) - far(from);
    if (gap < -OVERLAP_PX) return null;
    return Math.max(0, gap) + CROSS_WEIGHT * crossGap(r) + 0.01 * Math.abs(center(r)[0] - fromCross);
  });
  if (strict !== null) return strict;
  return best((r) => {
    const [cross, main] = center(r);
    const ahead = (main - fromMain) * sign;
    if (ahead <= 0) return null;
    return ahead + CROSS_WEIGHT * Math.abs(cross - fromCross);
  });
}
