import { useState, type ReactNode } from 'react';
import { buildSongPattern, createSongDraft, draftFromSong, partBars, type PatternLookup, type SongDraft } from '../core/composedSong';
import type { ComposedSong, Pattern, Song } from '../core/model';
import { SUBDIVISIONS, createDraft, draftFromPattern, type Draft } from '../core/patternEditor';
import { RUDIMENTS } from '../core/rudiments';
import { highscore, type ScoreBook } from '../core/scores';
import { songExcerpt } from '../core/songAnalysis';
import { isMidiSupported } from '../platform/midi';
import type { RunConfig } from './App';
import { useConfirm } from './ConfirmDialog';
import { ScoreHistory } from './ScoreHistory';

interface Props {
  config: RunConfig;
  customPatterns: Pattern[];
  songs: Song[];
  composedSongs: ComposedSong[];
  /** Resolves rudiments and custom patterns (the parts of composed songs). */
  lookup: PatternLookup;
  scores: ScoreBook;
  onChange: (c: RunConfig) => void;
  onStart: (c: RunConfig) => Promise<void>;
  onEdit: (draft: Draft) => void;
  onDelete: (p: Pattern) => Promise<void>;
  onImportSong: () => void;
  onAdjustSong: (song: Song) => Promise<void>;
  onDeleteSong: (song: Song) => Promise<void>;
  /** Opens the song builder; `createdAt` is null for a new song (also for a duplicate). */
  onEditComposedSong: (draft: SongDraft, createdAt: string | null) => void;
  onDeleteComposedSong: (song: ComposedSong) => Promise<void>;
}

const MIN_BPM = 20;
const MAX_BPM = 300;

function midiAvailable(): boolean {
  try {
    return isMidiSupported();
  } catch {
    return false;
  }
}

export function patternMeta(p: Pattern): string {
  const grid = SUBDIVISIONS.find((s) => s.value === p.subdivision)?.label ?? `${p.subdivision} per beat`;
  const beatsPerBar = (p.timeSignature[0] * 4) / p.timeSignature[1];
  const bars = Math.round(p.lengthBeats / beatsPerBar);
  return `${p.timeSignature.join('/')} · ${grid}${bars > 1 ? ` · ${bars} bars` : ''}`;
}

/** Read-only sticking grid of a pattern, one row per bar. */
export function StickingPreview({ pattern }: { pattern: Pattern }) {
  const r = draftFromPattern(pattern);
  if (!r.ok) return <p className="muted small">No preview available.</p>;
  const { cells, bars, subdivision } = r.draft;
  const perBar = cells.length / bars;
  return (
    <div className="sticking" aria-label="Sticking preview">
      {Array.from({ length: bars }, (_, bar) => (
        <div key={bar} className="sticking-bar">
          {cells.slice(bar * perBar, (bar + 1) * perBar).map((cell, j) => (
            <span
              key={j}
              className={[
                'sticking-cell',
                cell ? `hand-${cell.hand}` : 'rest',
                cell?.accent ? 'accent' : '',
                j % subdivision === 0 ? 'beat-start' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {cell?.grace && <span className="grace">{cell.grace === 'flam' ? 'f' : 'd'}</span>}
              {cell ? cell.hand : '·'}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The parts of a composed song, in playing order, with problems that keep it from being played. */
function SongParts({ song, lookup, errors }: { song: ComposedSong; lookup: PatternLookup; errors: string[] }) {
  return (
    <>
      <ol className="song-overview">
        {song.parts.map((part, i) => {
          const p = lookup(part.patternId);
          return (
            <li key={i} className={p ? '' : 'missing'}>
              <span className="pattern-name">{p?.name ?? 'Missing pattern'}</span>
              <span className="pattern-meta">
                {part.repeats > 1 ? `× ${part.repeats}` : '× 1'}
                {p ? ` · ${patternMeta(p)}` : ''}
              </span>
            </li>
          );
        })}
      </ol>
      {errors.length > 0 && (
        <ul className="error">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function songMeta(s: Song): string {
  const sec = Math.round(s.durationSec);
  return `${s.bpm.toFixed(1)} BPM · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} · ${s.pattern.notes.length} notes`;
}

function composedMeta(s: ComposedSong, lookup: PatternLookup): string {
  const r = buildSongPattern(s, lookup);
  const parts = s.parts.length === 1 ? '1 part' : `${s.parts.length} parts`;
  if (!r.ok) return `${parts} · needs fixing`;
  const bars = partBars(r.pattern);
  return `${r.pattern.timeSignature.join('/')} · ${parts} · ${bars === 1 ? '1 bar' : `${bars} bars`}`;
}

function BestTier(props: { scores: ScoreBook; id: string }) {
  const best = highscore(props.scores.get(props.id) ?? []);
  if (!best) return null;
  const label = `Best ${best.accuracy.toFixed(1)} % · tier ${best.tier}`;
  return (
    <span className={`tier best-tier tier-${best.tier}`} aria-label={label} title={label}>
      {best.tier}
    </span>
  );
}

function PatternList<T extends { id: string; name: string }>(props: {
  title: string;
  patterns: T[];
  selected: string;
  scores: ScoreBook;
  onSelect: (id: string) => void;
  empty?: string;
  meta: (p: T) => string;
  action?: ReactNode;
}) {
  return (
    <section className="library-group">
      {props.action ? (
        <div className="library-head">
          <h2>{props.title}</h2>
          {props.action}
        </div>
      ) : (
        <h2>{props.title}</h2>
      )}
      {props.patterns.length === 0 && props.empty && <p className="muted small">{props.empty}</p>}
      <ul className="pattern-list" role="listbox" aria-label={props.title}>
        {props.patterns.map((p) => (
          <li
            key={p.id}
            role="option"
            aria-selected={p.id === props.selected}
            tabIndex={0}
            data-nav-then=".start-button"
            className={p.id === props.selected ? 'pattern-item selected' : 'pattern-item'}
            onClick={() => props.onSelect(p.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                props.onSelect(p.id);
              }
            }}
          >
            <span className="pattern-name">{p.name}</span>
            <span className="pattern-meta">
              {props.meta(p)}
              <BestTier scores={props.scores} id={p.id} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StartView(props: Props) {
  const { config, customPatterns, songs, composedSongs, lookup, scores, onChange, onStart, onEdit, onDelete } = props;
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const [bpmText, setBpmText] = useState(String(config.bpm));
  const midiOk = midiAvailable();
  // Touch pads are shown in the game on touch screens only (see styles.css).
  const touchOk = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const bpm = Number(bpmText);
  const bpmValid = Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM;
  const builtIn = RUDIMENTS.find((p) => p.id === config.patternId);
  const custom = customPatterns.find((p) => p.id === config.patternId);
  const song = songs.find((s) => s.id === config.patternId);
  const composed = composedSongs.find((s) => s.id === config.patternId);
  const composedBuild = composed ? buildSongPattern(composed, lookup) : null;
  const selected = builtIn ?? custom ?? song?.pattern ?? (composedBuild?.ok ? composedBuild.pattern : undefined);
  const title = selected?.name ?? composed?.name;

  const run = (action: () => Promise<void>) => {
    setError(null);
    action().catch((err: unknown) => setError(String(err)));
  };

  const setBpm = (v: number) => {
    const clamped = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v)));
    setBpmText(String(clamped));
    onChange({ ...config, bpm: clamped });
  };

  /** Opens a pattern in the editor; as a copy (new id) unless it is edited in place. */
  const edit = (p: Pattern, asCopy: boolean) => {
    const r = draftFromPattern(p);
    if (!r.ok) {
      setError(`Cannot open "${p.name}" in the editor: ${r.error}`);
      return;
    }
    onEdit(asCopy ? { ...r.draft, id: null, name: `${p.name} (copy)` } : r.draft);
  };

  const select = (id: string) => onChange({ ...config, patternId: id });

  const confirmDelete = (message: string, action: () => Promise<void>) =>
    void confirm(message, { confirmLabel: 'Delete', danger: true }).then((ok) => {
      if (ok) run(action);
    });

  return (
    <div className="start-layout">
      <aside className="panel library">
        <h1>Library</h1>
        <PatternList
          title="Rudiments"
          patterns={RUDIMENTS}
          selected={config.patternId}
          scores={scores}
          onSelect={select}
          meta={patternMeta}
        />
        <PatternList
          title="My patterns"
          patterns={customPatterns}
          selected={config.patternId}
          scores={scores}
          onSelect={select}
          meta={patternMeta}
          empty="None yet. Create one or use a rudiment as a template."
          action={<button onClick={() => onEdit(createDraft())}>+ New pattern</button>}
        />
        <PatternList
          title="My songs"
          patterns={composedSongs}
          selected={config.patternId}
          scores={scores}
          onSelect={select}
          meta={(s) => composedMeta(s, lookup)}
          empty="Chain rudiments and patterns into a song."
          action={<button onClick={() => props.onEditComposedSong(createSongDraft(), null)}>+ New song</button>}
        />
        <PatternList
          title="Imported songs"
          patterns={songs.map((s) => s.pattern)}
          selected={config.patternId}
          scores={scores}
          onSelect={select}
          meta={(p) => {
            const s = songs.find((x) => x.id === p.id);
            return s ? songMeta(s) : patternMeta(p);
          }}
          empty="Import an MP3 to play along with a real song."
          action={<button onClick={props.onImportSong}>+ Import song</button>}
        />
      </aside>

      <section className="panel session">
        {title ? (
          <>
            <div className="session-head">
              <div>
                <p className="eyebrow">{builtIn ? 'Rudiment' : song ? 'Imported song' : composed ? 'My song' : 'My pattern'}</p>
                <h1 className="session-title">{title}</h1>
                <p className="muted">
                  {song
                    ? `${songMeta(song)} · ${song.fileName}`
                    : composed
                      ? composedMeta(composed, lookup)
                      : selected && patternMeta(selected)}
                </p>
              </div>
              <div className="pattern-actions">
                {composed && (
                  <>
                    <button onClick={() => props.onEditComposedSong(draftFromSong(composed), composed.createdAt)}>Edit</button>
                    <button
                      onClick={() =>
                        props.onEditComposedSong({ ...draftFromSong(composed), id: null, name: `${composed.name} (copy)` }, null)
                      }
                    >
                      Duplicate
                    </button>
                    <button
                      className="danger"
                      onClick={() =>
                        confirmDelete(`Delete "${composed.name}"? Its saved runs are kept.`, () => props.onDeleteComposedSong(composed))
                      }
                    >
                      Delete
                    </button>
                  </>
                )}
                {builtIn && <button onClick={() => edit(builtIn, true)}>Use as template</button>}
                {song && (
                  <>
                    <button onClick={() => run(() => props.onAdjustSong(song))}>Adjust</button>
                    <button
                      className="danger"
                      onClick={() =>
                        confirmDelete(`Delete "${song.name}" and its audio? Its saved runs are kept.`, () => props.onDeleteSong(song))
                      }
                    >
                      Delete
                    </button>
                  </>
                )}
                {custom && (
                  <>
                    <button onClick={() => edit(custom, false)}>Edit</button>
                    <button onClick={() => edit(custom, true)}>Duplicate</button>
                    <button
                      className="danger"
                      onClick={() => {
                        const usedIn = composedSongs.filter((s) => s.parts.some((p) => p.patternId === custom.id));
                        const warning = usedIn.length
                          ? ` It is used in ${usedIn.map((s) => `"${s.name}"`).join(', ')}, which will need fixing.`
                          : '';
                        confirmDelete(`Delete "${custom.name}"? Its saved runs are kept.${warning}`, () => onDelete(custom));
                      }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
            {composed ? (
              <SongParts song={composed} lookup={lookup} errors={composedBuild?.ok === false ? composedBuild.errors : []} />
            ) : (
              selected && (
                <>
                  {song && <p className="eyebrow">First 2 bars</p>}
                  <StickingPreview pattern={song ? songExcerpt(song.pattern, 2) : selected} />
                </>
              )
            )}
          </>
        ) : (
          <p className="muted">Select a pattern from the library.</p>
        )}

        <div className="session-controls">
          <div className="control bpm-control">
            <span className="control-label">Tempo{song ? ' · set by the song' : ''}</span>
            <div className="bpm-row">
              <button className="icon" aria-label="Slower" disabled={!!song} onClick={() => setBpm((bpmValid ? bpm : config.bpm) - 5)}>
                −
              </button>
              <input
                className="bpm-input"
                type="number"
                min={MIN_BPM}
                max={MAX_BPM}
                value={song ? song.bpm.toFixed(1) : bpmText}
                disabled={!!song}
                aria-label="BPM"
                onChange={(e) => {
                  setBpmText(e.target.value);
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= MIN_BPM && v <= MAX_BPM) onChange({ ...config, bpm: v });
                }}
              />
              <button className="icon" aria-label="Faster" disabled={!!song} onClick={() => setBpm((bpmValid ? bpm : config.bpm) + 5)}>
                +
              </button>
              <span className="bpm-unit">BPM</span>
            </div>
            <input
              type="range"
              min={MIN_BPM}
              max={MAX_BPM}
              value={song ? Math.round(song.bpm) : bpmValid ? bpm : config.bpm}
              disabled={!!song}
              aria-label="BPM slider"
              onChange={(e) => setBpm(Number(e.target.value))}
            />
          </div>

          <div className="control">
            <span className="control-label">Mode</span>
            <div className="segmented" role="radiogroup" aria-label="Mode">
              {(['fixed', 'endless'] as const).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={song ? m === 'fixed' : config.mode === m}
                  className={(song ? m === 'fixed' : config.mode === m) ? 'active' : ''}
                  disabled={!!song}
                  onClick={() => onChange({ ...config, mode: m })}
                >
                  {m === 'fixed' ? (song || composed ? 'Full song' : 'Fixed · 8 bars') : composed ? 'Endless · loop' : 'Endless'}
                </button>
              ))}
            </div>
          </div>

          <div className="control">
            <span className="control-label">Input</span>
            <span className="input-info" title={midiOk ? 'Keyboard and MIDI pads are both active' : 'Web MIDI is not supported in this browser'}>
              {[touchOk ? 'Touch' : 'Keyboard', ...(midiOk ? ['MIDI'] : [])].join(' + ')}
            </span>
          </div>
        </div>

        {error && <p className="error">{error}</p>}

        <button
          className="primary start-button"
          data-nav-default
          disabled={(!bpmValid && !song) || !selected}
          onClick={() => run(() => onStart({ ...config, bpm }))}
        >
          Start
        </button>

        {title && <ScoreHistory entries={scores.get(config.patternId) ?? []} />}
      </section>
    </div>
  );
}
