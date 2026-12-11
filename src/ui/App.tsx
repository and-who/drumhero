// View state machine (no router). Holds settings and the shared AudioEngine.
import { useEffect, useRef, useState } from 'react';
import type { InputAdapter } from '../core/contracts';
import { buildSongPattern, isComposedSongId, partBars, type SongDraft } from '../core/composedSong';
import {
  DEFAULT_SETTINGS,
  type ComposedSong,
  type Pattern,
  type RunMode,
  type RunRecord,
  type RunTimeline,
  type Settings,
  type Song,
} from '../core/model';
import type { Draft } from '../core/patternEditor';
import { RUDIMENTS } from '../core/rudiments';
import { addToScoreBook, buildScoreBook, highscore, type ScoreBook } from '../core/scores';
import { AudioEngine } from '../platform/audio';
import { KeyboardAdapter } from '../platform/keyboard';
import { MidiAdapter, isMidiSupported } from '../platform/midi';
import { TouchAdapter } from '../platform/touch';
import {
  deleteComposedSong,
  deletePattern,
  deleteSong,
  listComposedSongs,
  listPatterns,
  listRuns,
  listSongs,
  loadSettings,
  loadSongAudio,
  savePattern,
  saveComposedSong,
  saveRun,
  saveSettings,
  saveSong,
  updateSong,
} from '../platform/storage';
import { CalibrationView } from './CalibrationView';
import { EditorView } from './EditorView';
import { GameView } from './GameView';
import { usePadNavigation } from './padNav';
import { ResultView } from './ResultView';
import type { GameMusic } from './GameView';
import { SettingsView } from './SettingsView';
import { SongBuilderView } from './SongBuilderView';
import { SongImportView, type SongSource } from './SongImportView';
import { StartView } from './StartView';
import { VolumeControls } from './VolumeControls';
import { THEMES, applyTheme, initialTheme, type ThemeId } from './theme';
import './styles.css';

export type InputChoice = 'keyboard' | 'midi';

export interface RunConfig {
  patternId: string;
  bpm: number;
  mode: RunMode;
}

/** Volume changes are saved this long after the last slider move. */
const VOLUME_SAVE_DELAY_MS = 500;

type View =
  | { name: 'start' }
  | { name: 'game'; config: RunConfig; pattern: Pattern; runId: number; music?: GameMusic; bars?: number }
  | {
      name: 'result';
      config: RunConfig;
      pattern: Pattern;
      record: RunRecord;
      timeline: RunTimeline;
      previousBest: number | null;
    }
  | { name: 'settings' }
  | { name: 'calibration' }
  | { name: 'editor'; draft: Draft }
  | { name: 'songBuilder'; draft: SongDraft; createdAt: string | null }
  | { name: 'songImport'; existing?: { song: Song; source: SongSource } };

/** Creates fresh adapters per run so they reflect the current settings. Keyboard and MIDI run side by side. */
export function createInputs(settings: Settings): InputAdapter[] {
  const inputs: InputAdapter[] = [new KeyboardAdapter(settings.keys), new TouchAdapter()];
  let midi = false;
  try {
    midi = isMidiSupported();
  } catch {
    // treat as unsupported
  }
  if (midi) inputs.push(new MidiAdapter(settings.midi));
  return inputs;
}

let headerObserver: ResizeObserver | null = null;

/** Publishes the header height as --header-h; the header wraps with the window width and sticky content sits below it. */
function trackHeaderHeight(el: HTMLElement | null) {
  headerObserver?.disconnect();
  headerObserver = null;
  if (!el) return;
  headerObserver = new ResizeObserver(() =>
    document.documentElement.style.setProperty('--header-h', `${el.offsetHeight}px`),
  );
  headerObserver.observe(el);
}

export function App() {
  const audioRef = useRef<AudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new AudioEngine();
    audioRef.current.setTheme(initialTheme());
  }
  const audio = audioRef.current;

  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ name: 'start' });
  const [config, setConfig] = useState<RunConfig>({
    patternId: RUDIMENTS[0]?.id ?? '',
    bpm: 80,
    mode: 'fixed',
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [customPatterns, setCustomPatterns] = useState<Pattern[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [composedSongs, setComposedSongs] = useState<ComposedSong[]>([]);
  const [scores, setScores] = useState<ScoreBook>(new Map());
  const [patternError, setPatternError] = useState<string | null>(null);
  // Decoded audio of the last played song; decoding a whole song takes a moment.
  const musicCache = useRef<{ id: string; buffer: AudioBuffer } | null>(null);
  const [theme, setTheme] = useState<ThemeId>(initialTheme);
  const [volumeError, setVolumeError] = useState<string | null>(null);
  // Latest settings for the deferred volume save (other views may save settings meanwhile).
  const settingsRef = useRef<Settings | null>(null);
  settingsRef.current = settings;
  const volumeSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const settingsLoaded = loadSettings().catch((err: unknown) => {
      if (!cancelled) setLoadError(`Could not load settings, using defaults (${String(err)})`);
      return DEFAULT_SETTINGS;
    });
    const patternsLoaded = listPatterns().catch((err: unknown) => {
      if (!cancelled) setPatternError(`Could not load your patterns (${String(err)})`);
      return [];
    });
    const songsLoaded = listSongs().catch((err: unknown) => {
      if (!cancelled) setPatternError(`Could not load your songs (${String(err)})`);
      return [];
    });
    const composedLoaded = listComposedSongs().catch((err: unknown) => {
      if (!cancelled) setPatternError(`Could not load your songs (${String(err)})`);
      return [];
    });
    // Scores are not needed to start playing, so they load on their own.
    listRuns()
      .then((runs) => {
        if (!cancelled) setScores(buildScoreBook(runs));
      })
      .catch((err: unknown) => {
        if (!cancelled) setPatternError(`Could not load your scores (${String(err)})`);
      });
    void Promise.all([settingsLoaded, patternsLoaded, songsLoaded, composedLoaded]).then(([s, patterns, songList, composed]) => {
      if (cancelled) return;
      setCustomPatterns(patterns);
      setSongs(songList);
      setComposedSongs(composed);
      setSettings(s);
      audio.setVolumes(s.volumes);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      if (volumeSaveTimer.current !== null) clearTimeout(volumeSaveTimer.current);
    },
    [],
  );

  usePadNavigation(settings, audio);

  if (!settings) return <div className="app"><main className="app-main"><p className="muted">Loading…</p></main></div>;

  /** Rudiments and custom patterns: what composed songs are built from. */
  const lookupPart = (id: string) => RUDIMENTS.find((p) => p.id === id) ?? customPatterns.find((p) => p.id === id);

  const composedPattern = (song: ComposedSong): Pattern => {
    const r = buildSongPattern(song, lookupPart);
    if (!r.ok) throw new Error(r.errors.join(' '));
    return r.pattern;
  };

  const findPattern = (id: string) => {
    const composed = composedSongs.find((s) => s.id === id);
    return lookupPart(id) ?? songs.find((s) => s.id === id)?.pattern ?? (composed && composedPattern(composed));
  };

  /** Applies volumes right away (also during a run) and saves them shortly after. */
  const changeVolumes = (volumes: Settings['volumes']) => {
    audio.setVolumes(volumes);
    setSettings((s) => (s ? { ...s, volumes } : s));
    if (volumeSaveTimer.current !== null) clearTimeout(volumeSaveTimer.current);
    volumeSaveTimer.current = setTimeout(() => {
      volumeSaveTimer.current = null;
      const latest = settingsRef.current;
      if (!latest) return;
      saveSettings(latest)
        .then(() => setVolumeError(null))
        .catch((err: unknown) => setVolumeError(`Volume could not be saved: ${String(err)}`));
    }, VOLUME_SAVE_DELAY_MS);
  };

  /** Decoded audio of a song, from the cache or loaded from storage. */
  const songBuffer = async (song: Song): Promise<AudioBuffer> => {
    if (musicCache.current?.id === song.id) return musicCache.current.buffer;
    const blob = await loadSongAudio(song.id);
    if (!blob) throw new Error(`The audio of "${song.name}" is missing. Import the song again.`);
    const buffer = await audio.decode(await blob.arrayBuffer());
    musicCache.current = { id: song.id, buffer };
    return buffer;
  };

  const startRun = async (c: RunConfig, pattern = findPattern(c.patternId), song = songs.find((s) => s.id === c.patternId)) => {
    if (!pattern) throw new Error('Unknown pattern');
    await audio.resume(); // user gesture
    audio.setVolumes(settings.volumes);
    setSaveError(null);
    if (song) {
      // A song sets tempo and length; the player's BPM and mode stay as they were for patterns.
      const music = { buffer: await songBuffer(song), firstBeatSec: song.firstBeatSec };
      setConfig((prev) => ({ ...prev, patternId: c.patternId }));
      const runConfig: RunConfig = { ...c, bpm: song.bpm, mode: 'fixed' };
      setView({ name: 'game', config: runConfig, pattern: song.pattern, runId: Date.now(), music, bars: partBars(song.pattern) });
      return;
    }
    setConfig(c);
    // A composed song is played once from start to end in a fixed run (endless runs loop it).
    const bars = isComposedSongId(pattern.id) ? partBars(pattern) : undefined;
    setView({ name: 'game', config: c, pattern, runId: Date.now(), bars });
  };

  /** Saves a song (with its audio if new) and selects it. */
  const storeSong = async (song: Song, source: SongSource, buffer: AudioBuffer, isNew: boolean) => {
    if (isNew) await saveSong(song, source.blob);
    else await updateSong(song);
    musicCache.current = { id: song.id, buffer };
    setSongs((list) => [...list.filter((s) => s.id !== song.id), song].sort((a, b) => a.name.localeCompare(b.name)));
    setConfig((c) => ({ ...c, patternId: song.id }));
  };

  const handleFinish = (c: RunConfig, pattern: Pattern, record: RunRecord, timeline: RunTimeline) => {
    saveRun(record).catch((err: unknown) => setSaveError(`Run could not be saved: ${String(err)}`));
    const previousBest = highscore(scores.get(record.patternId) ?? [])?.accuracy ?? null;
    setScores((book) => addToScoreBook(book, record));
    setView({ name: 'result', config: c, pattern, record, timeline, previousBest });
  };

  /** Saves a custom pattern and selects it as the exercise. */
  const storePattern = async (p: Pattern) => {
    await savePattern(p);
    setCustomPatterns((list) =>
      [...list.filter((q) => q.id !== p.id), p].sort((a, b) => a.name.localeCompare(b.name)),
    );
    setConfig((c) => ({ ...c, patternId: p.id }));
  };

  /** Saves a composed song and selects it. */
  const storeComposedSong = async (song: ComposedSong) => {
    await saveComposedSong(song);
    setComposedSongs((list) =>
      [...list.filter((s) => s.id !== song.id), song].sort((a, b) => a.name.localeCompare(b.name)),
    );
    setConfig((c) => ({ ...c, patternId: song.id }));
  };

  let content;
  switch (view.name) {
    case 'start':
      content = (
        <StartView
          config={config}
          customPatterns={customPatterns}
          scores={scores}
          onChange={setConfig}
          onStart={(c) => startRun(c)}
          onEdit={(draft) => setView({ name: 'editor', draft })}
          songs={songs}
          composedSongs={composedSongs}
          lookup={lookupPart}
          onEditComposedSong={(draft, createdAt) => setView({ name: 'songBuilder', draft, createdAt })}
          onDeleteComposedSong={async (song) => {
            await deleteComposedSong(song.id); // runs of the song are kept
            setComposedSongs((list) => list.filter((s) => s.id !== song.id));
            setConfig((c) => (c.patternId === song.id ? { ...c, patternId: RUDIMENTS[0]?.id ?? '' } : c));
          }}
          onImportSong={() => setView({ name: 'songImport' })}
          onAdjustSong={async (song) => {
            const blob = await loadSongAudio(song.id);
            if (!blob) throw new Error(`The audio of "${song.name}" is missing. Import the song again.`);
            setView({ name: 'songImport', existing: { song, source: { blob, fileName: song.fileName } } });
          }}
          onDeleteSong={async (song) => {
            await deleteSong(song.id); // runs of the song are kept
            if (musicCache.current?.id === song.id) musicCache.current = null;
            setSongs((list) => list.filter((s) => s.id !== song.id));
            setConfig((c) => (c.patternId === song.id ? { ...c, patternId: RUDIMENTS[0]?.id ?? '' } : c));
          }}
          onDelete={async (p) => {
            await deletePattern(p.id); // runs of the pattern are kept
            setCustomPatterns((list) => list.filter((q) => q.id !== p.id));
            setConfig((c) => (c.patternId === p.id ? { ...c, patternId: RUDIMENTS[0]?.id ?? '' } : c));
          }}
        />
      );
      break;
    case 'editor':
      content = (
        <EditorView
          initial={view.draft}
          onSave={async (p) => {
            await storePattern(p);
            setView({ name: 'start' });
          }}
          onPractice={async (p) => {
            await storePattern(p);
            await startRun({ ...config, patternId: p.id }, p);
          }}
          onCancel={() => setView({ name: 'start' })}
        />
      );
      break;
    case 'songBuilder':
      content = (
        <SongBuilderView
          initial={view.draft}
          createdAt={view.createdAt}
          customPatterns={customPatterns}
          lookup={lookupPart}
          bpm={config.bpm}
          onSave={async (song) => {
            await storeComposedSong(song);
            setView({ name: 'start' });
          }}
          onPractice={async (song) => {
            await storeComposedSong(song);
            await startRun({ ...config, patternId: song.id }, composedPattern(song));
          }}
          onCancel={() => setView({ name: 'start' })}
        />
      );
      break;
    case 'songImport': {
      const existing = view.existing;
      content = (
        <SongImportView
          audio={audio}
          existing={existing}
          onSave={async (song, source, buffer, play) => {
            await storeSong(song, source, buffer, !existing);
            if (play) await startRun({ ...config, patternId: song.id }, song.pattern, song);
            else setView({ name: 'start' });
          }}
          onCancel={() => setView({ name: 'start' })}
        />
      );
      break;
    }
    case 'game': {
      const { config: c, pattern } = view;
      content = (
        <GameView
          key={view.runId}
          config={c}
          pattern={pattern}
          music={view.music}
          bars={view.bars}
          settings={settings}
          audio={audio}
          onVolumesChange={changeVolumes}
          onFinish={(r, t) => handleFinish(c, pattern, r, t)}
          onAbort={() => setView({ name: 'start' })}
          onRestart={() => setView({ ...view, runId: Date.now() })}
        />
      );
      break;
    }
    case 'result':
      content = (
        <ResultView
          record={view.record}
          timeline={view.timeline}
          previousBest={view.previousBest}
          history={scores.get(view.record.patternId) ?? []}
          patternName={view.pattern.name}
          isSong={songs.some((s) => s.id === view.pattern.id)}
          config={view.config}
          settings={settings}
          saveError={saveError}
          onAgain={(bpm) => startRun({ ...view.config, bpm }, view.pattern)}
          onBack={() => setView({ name: 'start' })}
        />
      );
      break;
    case 'settings':
      content = (
        <SettingsView
          settings={settings}
          audio={audio}
          onSaved={(s) => {
            setSettings(s);
            audio.setVolumes(s.volumes);
            setView({ name: 'start' });
          }}
          onCancel={() => setView({ name: 'start' })}
        />
      );
      break;
    case 'calibration':
      content = (
        <CalibrationView
          settings={settings}
          audio={audio}
          initialInput="keyboard"
          onSaved={setSettings}
          onBack={() => setView({ name: 'start' })}
        />
      );
      break;
  }

  if (view.name === 'game') return <div className="app app-game">{content}</div>;

  const openCalibration = async () => {
    await audio.resume(); // user gesture
    audio.setVolumes(settings.volumes);
    setView({ name: 'calibration' });
  };

  // The editor guards unsaved changes with its own Cancel button, so navigation is locked there.
  const navLocked = view.name === 'editor' || view.name === 'songImport' || view.name === 'songBuilder';
  const nav: Array<{ name: 'start' | 'settings' | 'calibration'; label: string; go: () => void }> = [
    { name: 'start', label: 'Practice', go: () => setView({ name: 'start' }) },
    { name: 'settings', label: 'Settings', go: () => setView({ name: 'settings' }) },
    { name: 'calibration', label: 'Calibration', go: () => void openCalibration() },
  ];
  const activeNav =
    view.name === 'result' || view.name === 'editor' || view.name === 'songImport' || view.name === 'songBuilder'
      ? 'start'
      : view.name;

  return (
    <div className="app">
      <header className="app-header" ref={trackHeaderHeight}>
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          <span className="brand-name">DrumHero</span>
          <span className="brand-tag">rudiment trainer</span>
        </div>
        <nav className="app-nav">
          {nav.map((n) => (
            <button
              key={n.name}
              className={n.name === activeNav ? 'nav-item active' : 'nav-item'}
              aria-current={n.name === activeNav ? 'page' : undefined}
              disabled={navLocked && n.name !== activeNav}
              onClick={n.go}
            >
              {n.label}
            </button>
          ))}
        </nav>
        <div className="header-tools">
          <VolumeControls volumes={settings.volumes} onChange={changeVolumes} />
          <label className="theme-select">
            <span className="theme-swatch" aria-hidden />
            <select
              aria-label="Theme"
              value={theme}
              onChange={(e) => {
                const id = e.target.value as ThemeId;
                applyTheme(id);
                setTheme(id);
                // The theme brings its own stroke sound; play it once. The change is a user gesture,
                // so the audio context may start here.
                audio.setTheme(id);
                audio.resume().then(
                  () => audio.playHit(true),
                  () => {},
                );
              }}
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <main className="app-main">
        {loadError && <p className="error banner">{loadError}</p>}
        {volumeError && <p className="error banner">{volumeError}</p>}
        {patternError && <p className="error banner">{patternError}</p>}
        {content}
      </main>
    </div>
  );
}
