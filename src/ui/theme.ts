// Visual themes. Each theme is a set of CSS custom properties in styles.css, selected via
// <html data-theme="…">. The canvas renderer reads the same properties (see readGameTheme). The
// theme also sets the sounds (see platform/themeSounds.ts).
import type { ThemeId } from '../core/model';
import { loadTheme, saveTheme } from '../platform/storage';

export type { ThemeId };

// One theme per family of genres. The old genre themes stay selectable, listed last.
export const THEMES: ReadonlyArray<{ id: ThemeId; label: string }> = [
  { id: 'jungle', label: 'Jungle' },
  { id: 'studio', label: 'Studio' },
  { id: 'neon', label: 'Neon' },
  { id: 'atelier', label: 'Atelier' },
  { id: 'lounge', label: 'Lounge' },
  { id: 'techno', label: 'Old · Techno' },
  { id: 'metal', label: 'Old · Metal' },
  { id: 'pop', label: 'Old · Dark Pop' },
  { id: 'jazz', label: 'Old · Jazz' },
  { id: 'psychedelic', label: 'Old · Psychedelic' },
  { id: 'synthwave', label: 'Old · Synthwave' },
  { id: 'reggae', label: 'Old · Reggae' },
  { id: 'punk', label: 'Old · Punk' },
  { id: 'chiptune', label: 'Old · Chiptune' },
];

const DEFAULT_THEME: ThemeId = 'studio';

/** Themes that were replaced, mapped to their closest successor so a stored choice survives. */
const LEGACY_THEMES: Record<string, ThemeId> = {
  vice: 'techno',
  acoustic: 'jazz',
  indie: 'pop',
};

function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v);
}

export function initialTheme(): ThemeId {
  const stored = loadTheme();
  if (isThemeId(stored)) return stored;
  return (stored && LEGACY_THEMES[stored]) || DEFAULT_THEME;
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  saveTheme(id);
}

/** Colors and fonts used by the game canvas, resolved from the active theme. */
export interface GameTheme {
  bgTop: string;
  bgBottom: string;
  horizon: string;
  lane: string;
  laneBorder: string;
  hitLine: string;
  text: string;
  muted: string;
  noteText: string;
  L: string;
  R: string;
  LAccent: string;
  RAccent: string;
  accentRing: string;
  perfect: string;
  good: string;
  miss: string;
  /** Glow radius in px for notes and the hit line; 0 disables glow. */
  glow: number;
  fontUi: string;
  fontDisplay: string;
}

export function readGameTheme(el: Element = document.documentElement): GameTheme {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    bgTop: v('--game-bg-top'),
    bgBottom: v('--game-bg-bottom'),
    horizon: v('--game-horizon'),
    lane: v('--game-lane'),
    laneBorder: v('--game-lane-border'),
    hitLine: v('--game-hit-line'),
    text: v('--text'),
    muted: v('--muted'),
    noteText: v('--game-note-text'),
    L: v('--hand-l'),
    R: v('--hand-r'),
    LAccent: v('--hand-l-accent'),
    RAccent: v('--hand-r-accent'),
    accentRing: v('--game-accent-ring'),
    perfect: v('--perfect'),
    good: v('--good'),
    miss: v('--miss'),
    glow: Number.parseFloat(v('--game-glow')) || 0,
    fontUi: v('--font-ui'),
    fontDisplay: v('--font-display'),
  };
}
