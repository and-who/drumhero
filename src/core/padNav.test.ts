import { describe, expect, it } from 'vitest';
import { assignNavPad, emptyPadNav, isPadNavConfigured, migratePadNav, navAction, pickNeighbor, type Rect } from './padNav';

const box = (left: number, top: number, w = 100, h = 40): Rect => ({ left, top, right: left + w, bottom: top + h });

describe('assignNavPad / navAction', () => {
  it('gives each pad at most one action', () => {
    let cfg = assignNavPad(emptyPadNav(), 48, 'up');
    cfg = assignNavPad(cfg, 45, 'down');
    expect(navAction(cfg, 48)).toBe('up');
    cfg = assignNavPad(cfg, 48, 'select');
    expect(cfg.up).toEqual([]);
    expect(navAction(cfg, 48)).toBe('select');
    expect(navAction(cfg, 38)).toBeNull();
    cfg = assignNavPad(cfg, 48, null);
    expect(navAction(cfg, 48)).toBeNull();
    expect(isPadNavConfigured(cfg)).toBe(true);
    expect(isPadNavConfigured(emptyPadNav())).toBe(false);
  });
});

describe('migratePadNav', () => {
  it('drops invalid notes and resolves duplicates', () => {
    expect(migratePadNav({ up: [48, 300, 'x'], down: [48, 45], back: 'nope' })).toEqual({
      ...emptyPadNav(),
      down: [45, 48],
    });
    expect(migratePadNav(undefined)).toEqual(emptyPadNav());
  });
});

describe('pickNeighbor', () => {
  // Row of three buttons, a wide list item below, a button far right below.
  const from = box(0, 0);
  const candidates = [box(120, 0), box(240, 0), box(0, 60, 300), box(400, 50)];

  it('moves along a row to the nearest element', () => {
    expect(pickNeighbor(from, candidates, 'right')).toBe(0);
    expect(pickNeighbor(candidates[1], [from, candidates[0]], 'left')).toBe(1);
  });

  it('prefers the element straight below over a closer one to the side', () => {
    expect(pickNeighbor(from, candidates, 'down')).toBe(2);
  });

  it('returns null when nothing lies in that direction', () => {
    expect(pickNeighbor(from, candidates, 'up')).toBeNull();
    expect(pickNeighbor(from, candidates, 'left')).toBeNull();
  });

  it('falls back to centers for overlapping elements', () => {
    // Tall element on the left, a short one to its right that starts inside its vertical range.
    const tall = box(0, 0, 100, 200);
    expect(pickNeighbor(tall, [box(0, 150, 300, 100)], 'down')).toBe(0);
  });
});
