// Builds a song from rudiments and custom patterns. All editing logic lives in core/composedSong; this view only holds the draft.
import { useEffect, useState } from 'react';
import {
  COMPOSED_ID_PREFIX,
  MAX_REPEATS,
  addPart,
  buildSongPattern,
  draftToSong,
  isComposedSongId,
  isSoloPart,
  movePart,
  partBars,
  removePart,
  setRepeats,
  type PatternLookup,
  type SongDraft,
} from '../core/composedSong';
import { SOLO_PART_ID, type ComposedSong, type Pattern } from '../core/model';
import { RUDIMENTS } from '../core/rudiments';
import { patternMeta } from './StartView';

interface Props {
  initial: SongDraft;
  /** Creation date of the song being edited; null for a new song. */
  createdAt: string | null;
  customPatterns: Pattern[];
  lookup: PatternLookup;
  /** Tempo used for the length estimate. */
  bpm: number;
  onSave: (song: ComposedSong) => Promise<void>;
  onPractice: (song: ComposedSong) => Promise<void>;
  onCancel: () => void;
  /** Reports unsaved changes, so every way out (Cancel, header, browser back) asks first. */
  onDirtyChange: (dirty: boolean) => void;
}

function barsText(n: number): string {
  return n === 1 ? '1 bar' : `${n} bars`;
}

function durationText(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function SongBuilderView({ initial, createdAt, customPatterns, lookup, bpm, onSave, onPractice, onCancel, onDirtyChange }: Props) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const built = buildSongPattern({ id: draft.id ?? COMPOSED_ID_PREFIX, name: draft.name, parts: draft.parts }, lookup);
  // Parts must share one time signature; the first part sets it.
  const songTimeSignature = draft.parts.map((p) => lookup(p.patternId)).find(Boolean)?.timeSignature;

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

  const update = (d: SongDraft) => {
    setDraft(d);
    setErrors([]);
  };

  const submit = (action: (s: ComposedSong) => Promise<void>) => {
    const id = draft.id && isComposedSongId(draft.id) ? draft.id : `${COMPOSED_ID_PREFIX}${crypto.randomUUID()}`;
    const r = draftToSong(draft, id, createdAt ?? new Date().toISOString(), lookup);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setBusy(true);
    setErrors([]);
    action(r.song).catch((err: unknown) => {
      setBusy(false);
      setErrors([`Could not save: ${String(err)}`]);
    });
  };


  const fits = (p: Pattern) =>
    !songTimeSignature || (p.timeSignature[0] === songTimeSignature[0] && p.timeSignature[1] === songTimeSignature[1]);

  const palette = (title: string, patterns: Pattern[], empty: string) => (
    <section className="library-group">
      <h2>{title}</h2>
      {patterns.length === 0 && <p className="muted small">{empty}</p>}
      <ul className="pattern-list">
        {patterns.map((p) => (
          <li key={p.id}>
            <button
              className="palette-item"
              disabled={!fits(p)}
              title={fits(p) ? `Add "${p.name}" to the song` : `Not in ${songTimeSignature?.join('/')}`}
              onClick={() => update(addPart(draft, p.id))}
            >
              <span className="pattern-name">+ {p.name}</span>
              <span className="pattern-meta">{patternMeta(p)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  const partActions = (i: number) => (
    <span className="part-actions">
      <button className="icon" aria-label="Move up" disabled={i === 0} onClick={() => update(movePart(draft, i, -1))}>
        ↑
      </button>
      <button
        className="icon"
        aria-label="Move down"
        disabled={i === draft.parts.length - 1}
        onClick={() => update(movePart(draft, i, 1))}
      >
        ↓
      </button>
      <button className="icon danger" aria-label="Remove part" onClick={() => update(removePart(draft, i))}>
        ×
      </button>
    </span>
  );

  const last = draft.parts[draft.parts.length - 1];
  const soloAfterSolo = last !== undefined && isSoloPart(last);

  return (
    <div className="panel panel-wide">
      <h1>{draft.id && isComposedSongId(draft.id) ? 'Edit song' : 'New song'}</h1>
      <p className="muted">
        Chain rudiments and your own patterns into a song. Each part is played as often as you set, then the next one
        follows without a break.
      </p>

      <label className="field">
        <span>Name</span>
        <input
          className="grow"
          type="text"
          value={draft.name}
          placeholder="e.g. Warm-up routine"
          onChange={(e) => update({ ...draft, name: e.target.value })}
        />
      </label>

      <div className="song-builder">
        <aside className="song-palette">
          <section className="library-group">
            <h2>Transitions</h2>
            <ul className="pattern-list">
              <li>
                <button
                  className="palette-item"
                  disabled={soloAfterSolo}
                  title={soloAfterSolo ? 'A solo is one bar, add a pattern first' : 'Add a solo bar to the song'}
                  onClick={() => update(addPart(draft, SOLO_PART_ID))}
                >
                  <span className="pattern-name">+ Solo</span>
                  <span className="pattern-meta">1 bar to play freely, not judged</span>
                </button>
              </li>
            </ul>
          </section>
          {palette('Rudiments', RUDIMENTS, '')}
          {palette('My patterns', customPatterns, 'None yet. Create patterns in the pattern editor.')}
        </aside>

        <section className="song-parts">
          <h2>Parts</h2>
          {draft.parts.length === 0 ? (
            <p className="muted small">Add patterns from the list to build your song.</p>
          ) : (
            <ol className="part-list">
              {draft.parts.map((part, i) => {
                if (isSoloPart(part)) {
                  return (
                    <li key={i} className="part-row solo">
                      <span className="part-index">{i + 1}</span>
                      <span className="part-info">
                        <span className="pattern-name">Solo</span>
                        <span className="pattern-meta">1 bar · play freely, not judged</span>
                      </span>
                      <span className="part-repeats" />
                      {partActions(i)}
                    </li>
                  );
                }
                const p = lookup(part.patternId);
                return (
                  <li key={i} className={p ? 'part-row' : 'part-row missing'}>
                    <span className="part-index">{i + 1}</span>
                    <span className="part-info">
                      <span className="pattern-name">{p?.name ?? 'Missing pattern'}</span>
                      <span className="pattern-meta">
                        {p ? `${patternMeta(p)} · ${barsText(partBars(p, part.repeats))}` : 'This pattern was deleted.'}
                      </span>
                    </span>
                    <span className="part-repeats">
                      <button
                        className="icon"
                        aria-label="Fewer repeats"
                        disabled={part.repeats <= 1}
                        onClick={() => update(setRepeats(draft, i, part.repeats - 1))}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={MAX_REPEATS}
                        value={part.repeats}
                        aria-label={`Repeats of part ${i + 1}`}
                        onChange={(e) => update(setRepeats(draft, i, Number(e.target.value)))}
                      />
                      <button
                        className="icon"
                        aria-label="More repeats"
                        disabled={part.repeats >= MAX_REPEATS}
                        onClick={() => update(setRepeats(draft, i, part.repeats + 1))}
                      >
                        +
                      </button>
                      <span className="muted small">×</span>
                    </span>
                    {partActions(i)}
                  </li>
                );
              })}
            </ol>
          )}
          {built.ok && (
            <p className="muted small">
              {songTimeSignature?.join('/')} · {barsText(partBars(built.pattern))} · {built.pattern.notes.length} notes · about{' '}
              {durationText(built.pattern.lengthBeats * (60 / bpm))} at {bpm} BPM
            </p>
          )}
        </section>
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
