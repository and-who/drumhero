// Visual themes. Each theme is a set of CSS custom properties in styles.css, selected via
// <html data-theme="…">. The canvas renderer reads the same properties (see readGameTheme).
import { loadTheme, saveTheme } from '../platform/storage';

// One theme per music genre.
export const THEMES = [
  { id: 'techno', label: 'Techno' },
  { id: 'metal', label: 'Metal' },
  { id: 'pop', label: 'Dark Pop' },
  { id: 'indie', label: 'Indie' },
  { id: 'jazz', label: 'Jazz' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

const DEFAULT_THEME: ThemeId = 'techno';

/** Themes that were replaced, mapped to their closest successor so a stored choice survives. */
const LEGACY_THEMES: Record<string, ThemeId> = {
  vice: 'techno',
  atelier: 'jazz',
  acoustic: 'jazz',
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
  wrongHand: string;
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
    wrongHand: v('--miss'),
    glow: Number.parseFloat(v('--game-glow')) || 0,
    fontUi: v('--font-ui'),
    fontDisplay: v('--font-display'),
  };
}
