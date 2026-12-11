// Drives the UI with MIDI pads outside of runs: nav pads move DOM focus spatially, select clicks the
// focused element, back clicks the view's [data-nav-back] button.
//
// Markup hooks for views:
//   data-nav-default        – focused by the first pad hit when nothing is focused
//   data-nav-back           – clicked by the back pad
//   data-nav-then="<sel>"   – on an aria-selected element: select focuses <sel> instead of clicking again
// A focused element can handle actions itself: it receives a cancelable 'padnav' CustomEvent
// (detail: NavAction) first and calls preventDefault() if it used the action.
// An open [role=dialog][aria-modal=true] limits navigation to itself.
import { useEffect, useRef } from 'react';
import { padSound } from '../core/hitSounds';
import type { Settings } from '../core/model';
import { isPadNavConfigured, navAction, pickNeighbor, type NavAction, type PadNavConfig } from '../core/padNav';
import type { AudioEngine } from '../platform/audio';
import { isMidiSupported, monitorPads } from '../platform/midi';

/** E-drum pads often retrigger on one stroke; hits of the same pad closer than this are dropped. */
const RETRIGGER_MS = 150;

/** Name of the CustomEvent a focused element receives before an action is applied. */
export const PAD_NAV_EVENT = 'padnav';

let suspendCount = 0;

/** Pauses UI navigation while `active` (pad test, MIDI calibration, runs). */
export function useSuspendPadNav(active = true): void {
  useEffect(() => {
    if (!active) return;
    suspendCount++;
    return () => {
      suspendCount--;
    };
  }, [active]);
}

/**
 * Calls `onAction` for every hit on a pad with a navigation action, until unmount.
 * `padNav` null switches listening off.
 */
export function usePadActions(
  padNav: PadNavConfig | null,
  inputId: string | null,
  onAction: (action: NavAction, note: number, velocity: number) => void,
): void {
  const latest = useRef({ padNav, onAction });
  latest.current = { padNav, onAction };
  const configured = padNav !== null && isPadNavConfigured(padNav);

  useEffect(() => {
    let supported = false;
    try {
      supported = isMidiSupported();
    } catch {
      // treat as unsupported
    }
    // Only listen with pads assigned, so the MIDI permission prompt never appears just for this.
    if (!configured || !supported) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    const lastHit = new Map<number, number>();
    monitorPads(inputId, (hit) => {
      const cfg = latest.current.padNav;
      const action = cfg && navAction(cfg, hit.note);
      if (!action) return;
      const now = performance.now();
      if (now - (lastHit.get(hit.note) ?? -Infinity) < RETRIGGER_MS) return;
      lastHit.set(hit.note, now);
      latest.current.onAction(action, hit.note, hit.velocity);
    })
      .then((unlisten) => {
        if (cancelled) unlisten();
        else stop = unlisten;
      })
      .catch(() => {
        // No MIDI access: pad navigation stays off, mouse and keyboard still work.
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [configured, inputId]);
}

/** App-wide pad navigation (paused by useSuspendPadNav). Nav pads play their pad sound like in a run. */
export function usePadNavigation(settings: Settings | null, audio: AudioEngine): void {
  usePadActions(settings?.padNav ?? null, settings?.midi.inputId ?? null, (action, note, velocity) => {
    if (suspendCount !== 0 || !settings) return;
    // Silent until the audio context runs (it needs a click or key press on the page once).
    audio.playHit(velocity >= 0.8 * 127, padSound(settings.sounds, note));
    performNavAction(action);
  });
  // Mouse use hides the pad focus ring again.
  useEffect(() => {
    const off = () => document.documentElement.classList.remove('pad-nav');
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, []);
}

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';
const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel', 'password']);

function navScope(): HTMLElement {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  return dialogs[dialogs.length - 1] ?? document.body;
}

function isUsable(el: HTMLElement): boolean {
  if (el.matches(':disabled') || el.closest('[inert]')) return false;
  if (el.getClientRects().length === 0) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isUsable);
}

function focusEl(el: HTMLElement): void {
  el.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function defaultTarget(root: HTMLElement, items: HTMLElement[]): HTMLElement | undefined {
  const marked = root.querySelector<HTMLElement>('[data-nav-default]');
  if (marked && items.includes(marked)) return marked;
  return items.find((el) => el.closest('main')) ?? items[0];
}

/** Sets a form control's value so React's onChange sees it. */
function setValue(el: HTMLInputElement | HTMLSelectElement, value: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

/** Left/right change sliders, number fields and selects instead of moving focus. Returns whether it did. */
function adjust(el: HTMLElement, delta: 1 | -1): boolean {
  if (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'number')) {
    const before = el.value;
    try {
      if (delta > 0) el.stepUp();
      else el.stepDown();
    } catch {
      return false; // step="any"
    }
    // stepUp bypasses React's value tracking, so the input event is seen as a change.
    if (el.value !== before) el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  if (el instanceof HTMLSelectElement) {
    const options = [...el.options];
    let i = el.selectedIndex + delta;
    while (options[i]?.disabled) i += delta;
    if (options[i]) setValue(el, options[i].value);
    return true;
  }
  return false;
}

function activate(el: HTMLElement): void {
  const then = el.dataset.navThen;
  if (then && el.getAttribute('aria-selected') === 'true') {
    const target = document.querySelector<HTMLElement>(then);
    if (target && isUsable(target)) {
      focusEl(target);
      return;
    }
  }
  if (el instanceof HTMLInputElement && (TEXT_INPUTS.has(el.type) || el.type === 'number' || el.type === 'range')) return;
  el.click();
}

export function performNavAction(action: NavAction): void {
  document.documentElement.classList.add('pad-nav');
  const root = navScope();
  if (action === 'back') {
    const back = [...root.querySelectorAll<HTMLElement>('[data-nav-back]')].find(isUsable);
    back?.click();
    return;
  }
  const items = focusables(root);
  const focused = document.activeElement;
  const active = focused instanceof HTMLElement && items.includes(focused) ? focused : null;
  if (!active) {
    const target = defaultTarget(root, items);
    if (target) focusEl(target);
    return;
  }
  const own = new CustomEvent<NavAction>(PAD_NAV_EVENT, { detail: action, cancelable: true });
  if (!active.dispatchEvent(own)) return;
  if (action === 'select') {
    activate(active);
    return;
  }
  if ((action === 'left' || action === 'right') && adjust(active, action === 'right' ? 1 : -1)) return;
  const others = items.filter((el) => el !== active);
  const next = pickNeighbor(
    active.getBoundingClientRect(),
    others.map((el) => el.getBoundingClientRect()),
    action,
  );
  if (next !== null) focusEl(others[next]);
}
