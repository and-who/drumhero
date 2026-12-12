// Grid editor for custom patterns. All editing logic lives in core/patternEditor; this view only holds the draft.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { IAudioEngine } from '../core/contracts';
import type { ClickGrid, Pattern } from '../core/model';
import type { NavAction } from '../core/padNav';
import {
  CUSTOM_ID_PREFIX,
  MAX_BARS,
  SUBDIVISIONS,
  TIME_SIGNATURES,
  clearDraft,
  cycleCell,
  draftToPattern,
  fillSticking,
  isCustomPatternId,
  isValidGrid,
  setBars,
  setCell,
  setGrace,
  setSubdivision,
  setTimeSignature,
  strokeCount,
  toggleAccent,
  type Draft,
  type EditResult,
  type GraceType,
} from '../core/patternEditor';
import { useConfirm } from './ConfirmDialog';
import { PAD_NAV_EVENT } from './padNav';
import { usePatternPreview } from './patternPreview';
import { PreviewButton } from './PreviewButton';

interface Props {
  initial: Draft;
  /** Plays the preview of the draft at `bpm`. */
  audio: IAudioEngine;
  bpm: number;
  clickGrid: ClickGrid;
  onSave: (p: Pattern) => Promise<void>;
  onPractice: (p: Pattern) => Promise<void>;
  onCancel: () => void;
  /** Reports unsaved changes, so every way out (Cancel, header, browser back) asks first. */
  onDirtyChange: (dirty: boolean) => void;
}

const tsKey = (ts: [number, number]) => ts.join('/');

function strokesText(n: number): string {
  return n === 1 ? '1 stroke' : `${n} strokes`;
}

export function EditorView({ initial, audio, bpm, clickGrid, onSave, onPractice, onCancel, onDirtyChange }: Props) {
  const [draft, setDraft] = useState(initial);
  const [cursor, setCursor] = useState(0);
  const [sticking, setSticking] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const confirm = useConfirm();

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const perBar = draft.cells.length / draft.bars;
  const current = draft.cells[cursor] ?? null;
  // The preview plays the draft as it is; a missing name does not keep it from playing.
  const previewDraft = draftToPattern({ ...draft, name: draft.name.trim() || 'Preview' }, draft.id ?? 'preview');
  const preview = usePatternPreview(audio, previewDraft.ok ? previewDraft.pattern : null, bpm, clickGrid);

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
    // Only on changes of the flag; the callback identity changes with every App render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (d: Draft) => {
    setDraft(d);
    setCursor((c) => Math.min(c, d.cells.length - 1));
    setErrors([]);
  };

  /** Applies a grid change, asking first if strokes would be lost. */
  const applyReshape = async (r: EditResult) => {
    if (r.lost > 0 && !(await confirm(`${strokesText(r.lost)} will be lost. Continue?`))) return;
    update(r.draft);
  };

  const move = (to: number) => setCursor(Math.max(0, Math.min(draft.cells.length - 1, to)));

  // Pads in the grid: left/right move the cursor, up/down jump a bar (and leave the grid at its edge),
  // select cycles the cell like a click.
  const padRef = useRef({ draft, cursor, perBar });
  padRef.current = { draft, cursor, perBar };
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const onPad = (e: Event) => {
      const { draft: d, cursor: c, perBar: n } = padRef.current;
      const last = d.cells.length - 1;
      const action = (e as CustomEvent<NavAction>).detail;
      let to: number | null = null;
      if (action === 'left') to = Math.max(0, c - 1);
      else if (action === 'right') to = Math.min(last, c + 1);
      else if (action === 'up' && c - n >= 0) to = c - n;
      else if (action === 'down' && c + n <= last) to = c + n;
      else if (action === 'select') {
        const next = cycleCell(d, c);
        padRef.current.draft = next; // the next hit may come before the next render
        setDraft(next);
        setErrors([]);
        e.preventDefault();
        return;
      }
      if (to === null) return;
      padRef.current.cursor = to;
      setCursor(to);
      e.preventDefault();
    };
    grid.addEventListener(PAD_NAV_EVENT, onPad);
    return () => grid.removeEventListener(PAD_NAV_EVENT, onPad);
  }, []);

  const toggleGrace = (type: GraceType) => update(setGrace(draft, cursor, current?.grace === type ? null : type));

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    switch (key) {
      case 'ArrowLeft':
        move(cursor - 1);
        break;
      case 'ArrowRight':
        move(cursor + 1);
        break;
      case 'ArrowUp':
        move(cursor - perBar);
        break;
      case 'ArrowDown':
        move(cursor + perBar);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(draft.cells.length - 1);
        break;
      case 'r':
      case 'l':
        update(setCell(draft, cursor, key === 'r' ? 'R' : 'L'));
        move(cursor + 1);
        break;
      case '-':
        update(setCell(draft, cursor, null));
        move(cursor + 1);
        break;
      case 'Delete':
        update(setCell(draft, cursor, null));
        break;
      case 'Backspace':
        update(setCell(draft, cursor, null));
        move(cursor - 1);
        break;
      case ' ':
      case 'Enter':
        update(cycleCell(draft, cursor));
        break;
      case 'a':
        update(toggleAccent(draft, cursor));
        break;
      case 'f':
        toggleGrace('flam');
        break;
      case 'd':
        toggleGrace('drag');
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const fill = async () => {
    const r = fillSticking(draft, sticking);
    if (!r) {
      setErrors(['Sticking may only contain R, L, spaces and "-" for rests.']);
      return;
    }
    const warnings = [
      strokeCount(draft) > 0 ? 'This replaces all current strokes.' : '',
      r.lost > 0 ? `${strokesText(r.lost)} do not fit into the grid and will be dropped.` : '',
    ].filter(Boolean);
    if (warnings.length > 0 && !(await confirm(`${warnings.join(' ')} Continue?`))) return;
    update(r.draft);
  };

  const clear = async () => {
    if (strokeCount(draft) > 0 && !(await confirm('Remove all strokes?', { confirmLabel: 'Remove', danger: true }))) return;
    update(clearDraft(draft));
  };

  const submit = (action: (p: Pattern) => Promise<void>) => {
    const id = draft.id && isCustomPatternId(draft.id) ? draft.id : `${CUSTOM_ID_PREFIX}${crypto.randomUUID()}`;
    const r = draftToPattern(draft, id);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setBusy(true);
    setErrors([]);
    action(r.pattern).catch((err: unknown) => {
      setBusy(false);
      setErrors([`Could not save: ${String(err)}`]);
    });
  };


  return (
    <div className="panel panel-wide">
      <h1>{draft.id && isCustomPatternId(draft.id) ? 'Edit pattern' : 'New pattern'}</h1>

      <label className="field">
        <span>Name</span>
        <input
          className="grow"
          type="text"
          value={draft.name}
          placeholder="e.g. Paradiddle with moving accent"
          onChange={(e) => update({ ...draft, name: e.target.value })}
        />
      </label>

      <div className="editor-settings">
        <label className="inline">
          Time signature
          <select
            value={tsKey(draft.timeSignature)}
            onChange={(e) => {
              const ts = TIME_SIGNATURES.find((t) => tsKey(t) === e.target.value);
              if (ts) void applyReshape(setTimeSignature(draft, ts));
            }}
          >
            {TIME_SIGNATURES.map((ts) => (
              <option key={tsKey(ts)} value={tsKey(ts)} disabled={!isValidGrid(ts, draft.subdivision)}>
                {tsKey(ts)}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          Grid
          <select value={draft.subdivision} onChange={(e) => void applyReshape(setSubdivision(draft, Number(e.target.value)))}>
            {SUBDIVISIONS.map((s) => (
              <option key={s.value} value={s.value} disabled={!isValidGrid(draft.timeSignature, s.value)}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          Bars
          <select value={draft.bars} onChange={(e) => void applyReshape(setBars(draft, Number(e.target.value)))}>
            {Array.from({ length: MAX_BARS }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div
        ref={gridRef}
        className="pattern-grid"
        role="grid"
        tabIndex={0}
        aria-label="Pattern grid"
        onKeyDown={onGridKey}
      >
        {Array.from({ length: draft.bars }, (_, bar) => (
          <div key={bar} className="grid-bar" role="row">
            <span className="grid-bar-label">{bar + 1}</span>
            <div className="grid-cells">
              {draft.cells.slice(bar * perBar, (bar + 1) * perBar).map((cell, j) => {
                const i = bar * perBar + j;
                const beatStart = j % draft.subdivision === 0;
                const classes = [
                  'grid-cell',
                  cell ? `hand-${cell.hand}` : '',
                  cell?.accent ? 'accent' : '',
                  beatStart ? 'beat-start' : '',
                  i === cursor ? 'cursor' : '',
                  i === preview.step ? 'playing' : '',
                ];
                return (
                  <div
                    key={i}
                    role="gridcell"
                    aria-selected={i === cursor}
                    aria-label={`Bar ${bar + 1}, step ${j + 1}: ${
                      cell ? `${cell.hand}${cell.accent ? ' accent' : ''}${cell.grace ? ` ${cell.grace}` : ''}` : 'empty'
                    }`}
                    className={classes.filter(Boolean).join(' ')}
                    onClick={() => {
                      setCursor(i);
                      update(cycleCell(draft, i));
                      gridRef.current?.focus();
                    }}
                  >
                    {beatStart && (
                      <span className="beat-number" aria-hidden>
                        {j / draft.subdivision + 1}
                      </span>
                    )}
                    {cell?.grace && (
                      <span className="grace" aria-hidden>
                        {cell.grace === 'flam' ? 'f' : 'd'}
                      </span>
                    )}
                    <span aria-hidden>{cell?.hand ?? ''}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="cell-tools">
        <button disabled={!current} className={current?.accent ? 'active' : ''} onClick={() => update(toggleAccent(draft, cursor))}>
          Accent (A)
        </button>
        <button disabled={!current} className={current?.grace === 'flam' ? 'active' : ''} onClick={() => toggleGrace('flam')}>
          Flam (F)
        </button>
        <button disabled={!current} className={current?.grace === 'drag' ? 'active' : ''} onClick={() => toggleGrace('drag')}>
          Drag (D)
        </button>
        <button onClick={() => void clear()}>Clear all</button>
        <PreviewButton
          preview={preview}
          bpm={bpm}
          disabled={!previewDraft.ok}
          onError={(e) => setErrors([e])}
        />
      </div>
      <p className="muted small">
        Click a cell to cycle empty → R → L. Keyboard: arrows move, R/L set a stroke, Del/Backspace clear, A accent,
        F flam, D drag. Grace notes are played by the other hand; they do not count against the main stroke but are not graded.
      </p>

      <div className="field">
        <input
          className="grow"
          type="text"
          value={sticking}
          placeholder='Sticking, e.g. "RLRR LRLL" (- = rest)'
          onChange={(e) => setSticking(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void fill();
          }}
        />
        <button disabled={sticking.trim() === ''} onClick={() => void fill()}>
          Fill
        </button>
      </div>

      {errors.length > 0 && (
        <ul className="error">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="buttons">
        <button className="primary" disabled={busy} onClick={() => submit(onPractice)}>
          Save &amp; practice
        </button>
        <button disabled={busy} onClick={() => submit(onSave)}>
          Save
        </button>
        <button disabled={busy} data-nav-back onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
