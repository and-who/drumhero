import { useState, type ReactNode } from 'react';
import {
  buildSongPattern,
  createSongDraft,
  draftFromSong,
  isSoloPart,
  partBars,
  type PatternLookup,
  type SongDraft,
} from '../core/composedSong';
import type { IAudioEngine } from '../core/contracts';
import type { ClickGrid, ComposedSong, Pattern } from '../core/model';
import { SUBDIVISIONS, createDraft, draftFromPattern, type Draft } from '../core/patternEditor';
import { RUDIMENTS, RUDIMENT_TIERS } from '../core/rudiments';
import { averageHighscore, challengeHighscore, challengeLevelText, highscore, type ScoreBook } from '../core/scores';
import { bpmTier, tierFor } from '../core/summary';
import type { RunConfig } from './App';
import { useConfirm } from './ConfirmDialog';
import { usePatternPreview } from './patternPreview';
import { PreviewButton } from './PreviewButton';
import { ScoreHistory } from './ScoreHistory';

interface Props {
  config: RunConfig;
  customPatterns: Pattern[];
  composedSongs: ComposedSong[];
  /** Resolves rudiments and custom patterns (the parts of composed songs). */
  lookup: PatternLookup;
  scores: ScoreBook;
  /** Plays the preview of the selected pattern. */
  audio: IAudioEngine;
  clickGrid: ClickGrid;
  onChange: (c: RunConfig) => void;
  onStart: (c: RunConfig) => Promise<void>;
  onEdit: (draft: Draft) => void;
  onDelete: (p: Pattern) => Promise<void>;
  /** Opens the song builder; `createdAt` is null for a new song (also for a duplicate). */
  onEditComposedSong: (draft: SongDraft, createdAt: string | null) => void;
  onDeleteComposedSong: (song: ComposedSong) => Promise<void>;
  /** Names of the expanded pattern groups; kept by the app so they survive leaving the view. */
  openTiers: ReadonlySet<string>;
  onToggleTier: (name: string) => void;
}

const MIN_BPM = 20;
const MAX_BPM = 300;

/** Both shapes are rendered; the theme shows one of them (lightning bolt or star, see styles.css). */
function ChallengeIcon() {
  return (
    <span className="challenge-icon" aria-hidden="true">
      <svg className="challenge-icon-bolt" viewBox="0 0 24 24" width="22" height="22">
        <path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor" />
      </svg>
      <svg className="challenge-icon-star" viewBox="0 0 24 24" width="22" height="22">
        <path d="m12 2 3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8l-6.3 3.6 1.5-7.1L1.8 9.4 9 8.6z" fill="currentColor" />
      </svg>
    </span>
  );
}

export function patternMeta(p: Pattern): string {
  const grid = SUBDIVISIONS.find((s) => s.value === p.subdivision)?.label ?? `${p.subdivision} per beat`;
  const beatsPerBar = (p.timeSignature[0] * 4) / p.timeSignature[1];
  const bars = Math.round(p.lengthBeats / beatsPerBar);
  return `${p.timeSignature.join('/')} · ${grid}${bars > 1 ? ` · ${bars} bars` : ''}`;
}

/** Read-only sticking grid of a pattern, one row per bar; `step` marks the cell the preview plays. */
export function StickingPreview({ pattern, step = null }: { pattern: Pattern; step?: number | null }) {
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
                bar * perBar + j === step ? 'playing' : '',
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
function SongParts(props: { song: ComposedSong; lookup: PatternLookup; errors: string[]; playingPart: number | null }) {
  const { song, lookup, errors, playingPart } = props;
  return (
    <>
      <ol className="song-overview">
        {song.parts.map((part, i) => {
          if (isSoloPart(part)) {
            return (
              <li key={i} className={i === playingPart ? 'playing' : ''}>
                <span className="pattern-name">Solo</span>
                <span className="pattern-meta">× {part.repeats} · 1 bar · not judged</span>
              </li>
            );
          }
          const p = lookup(part.patternId);
          return (
            <li key={i} className={[p ? '' : 'missing', i === playingPart ? 'playing' : ''].filter(Boolean).join(' ')}>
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

function composedMeta(s: ComposedSong, lookup: PatternLookup): string {
  const r = buildSongPattern(s, lookup);
  const parts = s.parts.length === 1 ? '1 part' : `${s.parts.length} parts`;
  if (!r.ok) return `${parts} · needs fixing`;
  const bars = partBars(r.pattern);
  return `${r.pattern.timeSignature.join('/')} · ${parts} · ${bars === 1 ? '1 bar' : `${bars} bars`}`;
}

export function BestTier(props: { scores: ScoreBook; id: string }) {
  const best = highscore(props.scores.get(props.id) ?? []);
  if (!best) return null;
  const label = `Best ${best.accuracy.toFixed(1)} % · tier ${best.tier}`;
  return (
    <span className={`tier best-tier tier-${best.tier}`} aria-label={label} title={label}>
      {best.tier}
    </span>
  );
}

/** Highest challenge tempo of a pattern, next to its best tier. */
export function BestChallenge(props: { scores: ScoreBook; id: string }) {
  const best = challengeHighscore(props.scores.get(props.id) ?? []);
  if (!best) return null;
  const label = `Challenge highscore ${challengeLevelText(best.challenge)}`;
  return (
    <span className={`best-challenge tier-${bpmTier(best.challenge.maxBpm)}`} aria-label={label} title={label}>
      ▲{Math.round(best.challenge.maxBpm)}
    </span>
  );
}

interface ItemsProps<T> {
  label: string;
  patterns: T[];
  selected: string;
  scores: ScoreBook;
  onSelect: (id: string) => void;
  meta: (p: T) => string;
}

function PatternItems<T extends { id: string; name: string }>(props: ItemsProps<T>) {
  return (
    <ul className="pattern-list" role="listbox" aria-label={props.label}>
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
            <BestChallenge scores={props.scores} id={p.id} />
            <BestTier scores={props.scores} id={p.id} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function PatternList<T extends { id: string; name: string }>(
  props: Omit<ItemsProps<T>, 'label'> & { title: string; empty?: string; action?: ReactNode },
) {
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
      <PatternItems {...props} label={props.title} />
    </section>
  );
}

/**
 * A collapsible group of patterns (a rudiment tier, my patterns); the head shows how many were played
 * and the mean highscore of those. Shared by the library and the song builder.
 */
export function PatternGroup(props: {
  name: string;
  patterns: Pattern[];
  scores: ScoreBook;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const avg = averageHighscore(props.scores, props.patterns.map((p) => p.id));
  const total = props.patterns.length;
  const label =
    avg.accuracy === null
      ? `Nothing played yet · ${total} patterns`
      : `Average highscore ${avg.accuracy.toFixed(1)} % · ${avg.played} of ${total} played`;
  return (
    <div className={props.open ? 'tier-group open' : 'tier-group'}>
      <button className="tier-toggle" aria-expanded={props.open} title={label} onClick={props.onToggle}>
        <span className="tier-caret" aria-hidden="true">
          ▸
        </span>
        <span className="tier-name">{props.name}</span>
        <span className="pattern-meta">
          {avg.played}/{total}
          {avg.accuracy !== null && (
            <span className={`tier-average tier-${tierFor(avg.accuracy)}`} aria-label={label}>
              Ø {avg.accuracy.toFixed(1)} %
            </span>
          )}
        </span>
      </button>
      {props.open && props.children}
    </div>
  );
}

export function StartView(props: Props) {
  const { config, customPatterns, composedSongs, lookup, scores, onChange, onStart, onEdit, onDelete } = props;
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const [bpmText, setBpmText] = useState(String(config.bpm));
  const bpm = Number(bpmText);
  const bpmValid = Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM;
  const builtIn = RUDIMENTS.find((p) => p.id === config.patternId);
  const custom = customPatterns.find((p) => p.id === config.patternId);
  const composed = composedSongs.find((s) => s.id === config.patternId);
  const composedBuild = composed ? buildSongPattern(composed, lookup) : null;
  const selected = builtIn ?? custom ?? (composedBuild?.ok ? composedBuild.pattern : undefined);
  const title = selected?.name ?? composed?.name;
  const previewBpm = bpmValid ? bpm : config.bpm;
  const preview = usePatternPreview(props.audio, selected ?? null, previewBpm, props.clickGrid);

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
        <section className="library-group">
          <h2>Rudiments</h2>
          {RUDIMENT_TIERS.map((t) => (
            <PatternGroup
              key={t.name}
              name={t.name}
              patterns={t.patterns}
              scores={scores}
              open={props.openTiers.has(t.name)}
              onToggle={() => props.onToggleTier(t.name)}
            >
              <PatternItems
                label={t.name}
                patterns={t.patterns}
                selected={config.patternId}
                scores={scores}
                onSelect={select}
                meta={patternMeta}
              />
            </PatternGroup>
          ))}
        </section>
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
      </aside>

      <section className="panel session">
        {title ? (
          <>
            <div className="session-head">
              <div>
                <p className="eyebrow">{builtIn ? 'Rudiment' : composed ? 'My song' : 'My pattern'}</p>
                <h1 className="session-title">{title}</h1>
                <p className="muted">
                  {composed ? composedMeta(composed, lookup) : selected && patternMeta(selected)}
                </p>
              </div>
              <div className="pattern-actions">
                <PreviewButton preview={preview} bpm={previewBpm} disabled={!selected} onError={setError} />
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
              <SongParts
                song={composed}
                lookup={lookup}
                errors={composedBuild?.ok === false ? composedBuild.errors : []}
                playingPart={preview.part}
              />
            ) : (
              selected && <StickingPreview pattern={selected} step={preview.step} />
            )}
          </>
        ) : (
          <p className="muted">Select a pattern from the library.</p>
        )}

        <div className="session-controls">
          <div className="control bpm-control">
            <span className="control-label">Tempo</span>
            <div className="bpm-row">
              <button className="icon" aria-label="Slower" onClick={() => setBpm((bpmValid ? bpm : config.bpm) - 5)}>
                −
              </button>
              <input
                className="bpm-input"
                type="number"
                min={MIN_BPM}
                max={MAX_BPM}
                value={bpmText}
                aria-label="BPM"
                onChange={(e) => {
                  setBpmText(e.target.value);
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= MIN_BPM && v <= MAX_BPM) onChange({ ...config, bpm: v });
                }}
              />
              <button className="icon" aria-label="Faster" onClick={() => setBpm((bpmValid ? bpm : config.bpm) + 5)}>
                +
              </button>
              <span className="bpm-unit">BPM</span>
              <input
                className="bpm-slider"
                type="range"
                min={MIN_BPM}
                max={MAX_BPM}
                value={bpmValid ? bpm : config.bpm}
                aria-label="BPM slider"
                onChange={(e) => setBpm(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        {error && <p className="error">{error}</p>}

        <div className="start-buttons">
          <div className="start-row">
            <button
              className="primary start-button"
              data-nav-default
              disabled={!bpmValid || !selected}
              onClick={() => run(() => onStart({ ...config, bpm }))}
            >
              Start
            </button>
            <div className="segmented" role="radiogroup" aria-label="Mode">
              {(['fixed', 'endless'] as const).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={config.mode === m}
                  className={config.mode === m ? 'active' : ''}
                  onClick={() => onChange({ ...config, mode: m })}
                >
                  {m === 'fixed' ? (composed ? 'Full song' : 'Fixed · 8 bars') : composed ? 'Endless · loop' : 'Endless'}
                </button>
              ))}
            </div>
          </div>
          <button
            className="primary start-button challenge-button"
            title={
              composed
                ? 'Endless: the next part comes once you hold your accuracy, after the last one the tempo goes up'
                : 'Endless: the tempo goes up while you hold your accuracy'
            }
            disabled={!bpmValid || !selected}
            onClick={() => run(() => onStart({ ...config, bpm, mode: 'challenge' }))}
          >
            <ChallengeIcon />
            Challenge
            <ChallengeIcon />
          </button>
        </div>

        {title && (
          <ScoreHistory
            entries={scores.get(config.patternId) ?? []}
            songName={(id) => composedSongs.find((s) => s.id === id)?.name}
          />
        )}
      </section>
    </div>
  );
}
