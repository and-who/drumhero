// Browser history for the view state machine, so the browser's back and forward buttons move between
// views. Views carry data that cannot go into history.state (patterns, audio buffers), so an entry only
// holds an index into an in-memory list of the views of this page load.
import { useEffect, useRef, useState } from 'react';

/** Tells this page load's entries apart from those of earlier loads (after a reload). */
const PAGE_TOKEN = Math.random().toString(36).slice(2);

interface EntryState {
  drumhero: string;
  index: number;
}

const entryState = (index: number): EntryState => ({ drumhero: PAGE_TOKEN, index });

function entryIndex(state: unknown): number | null {
  const s = state as Partial<EntryState> | null;
  return s?.drumhero === PAGE_TOKEN && typeof s.index === 'number' ? s.index : null;
}

export interface ViewHistoryOptions<V> {
  /** Asked before leaving the current view; false keeps it (e.g. unsaved changes). */
  canLeave: () => boolean | Promise<boolean>;
  /** Whether back/forward may show a view again; others are skipped (e.g. a run). */
  restorable: (view: V) => boolean;
}

export interface ViewHistory<V> {
  view: V;
  /** Opens a view as a new entry. */
  push: (view: V) => Promise<void>;
  /** Swaps the view of the current entry, e.g. a finished run for its result. */
  replace: (view: V) => void;
  /** Goes back like the browser's back button. `force` skips canLeave (e.g. after saving). */
  back: (options?: { steps?: number; force?: boolean }) => Promise<void>;
}

export function useViewHistory<V>(home: V, options: ViewHistoryOptions<V>): ViewHistory<V> {
  const [view, setView] = useState(home);
  const entries = useRef<V[]>([home]);
  const index = useRef(0);
  const opts = useRef(options);
  opts.current = options;
  // popstate events of our own history.go() calls that only undo a move.
  const ignored = useRef(0);
  // Set when we move through the history ourselves and canLeave was already asked.
  const trusted = useRef(false);

  const show = (i: number) => {
    index.current = i;
    setView(entries.current[i]!);
  };

  useEffect(() => {
    history.replaceState(entryState(index.current), '');
    const undo = (delta: number) => {
      ignored.current++;
      history.go(-delta);
    };
    const onPop = (e: PopStateEvent) => {
      if (ignored.current > 0) {
        ignored.current--;
        return;
      }
      const wasTrusted = trusted.current;
      trusted.current = false;
      const target = entryIndex(e.state);
      if (target === null) {
        // An entry of an earlier page load: start over at home.
        entries.current = [home];
        history.replaceState(entryState(0), '');
        show(0);
        return;
      }
      const delta = target - index.current;
      if (delta === 0) return;
      const entry = entries.current[target];
      if (entry === undefined || !opts.current.restorable(entry)) {
        undo(delta);
        return;
      }
      const leave = wasTrusted || opts.current.canLeave();
      if (leave === true) {
        show(target);
        return;
      }
      // The browser has already moved; stay on the current entry until the player decides.
      undo(delta);
      void Promise.resolve(leave).then((ok) => {
        if (!ok) return;
        trusted.current = true;
        history.go(delta);
      });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // The home view is fixed for the lifetime of the app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replace = (next: V) => {
    entries.current = entries.current.map((v, i) => (i === index.current ? next : v));
    setView(next);
  };

  const push = async (next: V) => {
    if (!(await opts.current.canLeave())) return;
    const i = index.current + 1;
    entries.current = [...entries.current.slice(0, i), next];
    history.pushState(entryState(i), '');
    show(i);
  };

  const back = async ({ steps = 1, force = false } = {}) => {
    if (!force && !(await opts.current.canLeave())) return;
    if (index.current - steps < 0) {
      replace(home);
      return;
    }
    trusted.current = true;
    history.go(-steps);
  };

  return { view, push, replace, back };
}
