// View state machine (no router). Holds settings and the shared AudioEngine.
import { useEffect, useRef, useState } from 'react';
import type { InputAdapter } from '../core/contracts';
import { buildSongPattern, isComposedSongId, partBars, type SongDraft } from '../core/composedSong';
import {
  DEFAULT_SETTINGS,
  type ChallengeResult,
  type ComposedSong,
  type Pattern,
  type ProfileId,
  type RunMode,
  type RunRecord,
  type RunTimeline,
  type Settings,
} from '../core/model';
import type { Draft } from '../core/patternEditor';
import { RUDIMENTS } from '../core/rudiments';
import { challengeStages } from '../core/challenge';
import { buildProfileBooks } from '../core/profiles';
import { addToScoreBook, challengeBests, challengeHighscore, highscore, maxComboHighscore, type ChallengeBests, type ScoreBook } from '../core/scores';
import { AudioEngine } from '../platform/audio';
import { KeyboardAdapter } from '../platform/keyboard';
import { MidiAdapter, isMidiSupported } from '../platform/midi';
import { TouchAdapter } from '../platform/touch';
import {
  deleteComposedSong,
  deletePattern,
  listComposedSongs,
  listPatterns,
  listRuns,
  loadSettings,
  savePattern,
  saveComposedSong,
  saveRun,
  saveSettings,
} from '../platform/storage';
import { useConfirm } from './ConfirmDialog';
import { EditorView } from './EditorView';
import { GameView } from './GameView';
import { MidiIndicator } from './MidiIndicator';
import { usePadNavigation } from './padNav';
import { ProfileSwitch } from './ProfileSwitch';
import { ResultView } from './ResultView';
import { SettingsView } from './SettingsView';
import { SongBuilderView } from './SongBuilderView';
import { StartView } from './StartView';
import { VolumeMenu } from './VolumeControls';
import { THEMES, applyTheme, initialTheme, type ThemeId } from './theme';
import { useViewHistory } from './viewHistory';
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
  | { name: 'game'; config: RunConfig; pattern: Pattern; runId: number; bars?: number; challengeBests?: ChallengeBests }
  | {
      name: 'result';
      config: RunConfig;
      pattern: Pattern;
      record: RunRecord;
      timeline: RunTimeline;
      previousBest: number | null;
      previousChallengeBest: ChallengeResult | null;
      /** Longest combo of the pattern before this run; null if there was none. */
      previousMaxCombo: number | null;
    }
  /** standalone: the pad screen was opened directly (header MIDI indicator), without a settings entry below it. */
  | { name: 'settings'; pads?: boolean; calibration?: boolean; standalone?: boolean }
  | { name: 'editor'; draft: Draft }
  | { name: 'songBuilder'; draft: SongDraft; createdAt: string | null };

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
  const confirm = useConfirm();
  // Set by views with unsaved changes; leaving them asks first.
  const dirtyRef = useRef(false);
  const views = useViewHistory<View>(
    { name: 'start' },
    {
      canLeave: () =>
        !dirtyRef.current || confirm('Discard unsaved changes?', { confirmLabel: 'Discard', danger: true }),
      // A run cannot be resumed, so back/forward never lands in one.
      restorable: (v) => v.name !== 'game',
    },
  );
  const { view } = views;
  const setDirty = (dirty: boolean) => {
    dirtyRef.current = dirty;
  };
  const [config, setConfig] = useState<RunConfig>({
    patternId: RUDIMENTS[0]?.id ?? '',
    bpm: 80,
    mode: 'fixed',
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Expanded pattern groups in the library and the song builder (all collapsed at start). */
  const [openTiers, setOpenTiers] = useState<ReadonlySet<string>>(() => new Set());
  const toggleTier = (name: string) =>
    setOpenTiers((cur) => {
      const next = new Set(cur);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  const [customPatterns, setCustomPatterns] = useState<Pattern[]>([]);
  const [composedSongs, setComposedSongs] = useState<ComposedSong[]>([]);
  /** Score books per difficulty profile; the active profile's is shown. */
  const [books, setBooks] = useState<Record<ProfileId, ScoreBook>>(() => buildProfileBooks([]));
  const [patternError, setPatternError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeId>(initialTheme);
  const [volumeError, setVolumeError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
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
    const composedLoaded = listComposedSongs().catch((err: unknown) => {
      if (!cancelled) setPatternError(`Could not load your songs (${String(err)})`);
      return [];
    });
    // Scores are not needed to start playing, so they load on their own.
    listRuns()
      .then((runs) => {
        if (!cancelled) setBooks(buildProfileBooks(runs));
      })
      .catch((err: unknown) => {
        if (!cancelled) setPatternError(`Could not load your scores (${String(err)})`);
      });
    void Promise.all([settingsLoaded, patternsLoaded, composedLoaded]).then(([s, patterns, composed]) => {
      if (cancelled) return;
      setCustomPatterns(patterns);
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

  const scores = books[settings.profile];

  /** Rudiments and custom patterns: what composed songs are built from. */
  const lookupPart = (id: string) => RUDIMENTS.find((p) => p.id === id) ?? customPatterns.find((p) => p.id === id);

  const composedPattern = (song: ComposedSong): Pattern => {
    const r = buildSongPattern(song, lookupPart);
    if (!r.ok) throw new Error(r.errors.join(' '));
    return r.pattern;
  };

  const findPattern = (id: string) => {
    const composed = composedSongs.find((s) => s.id === id);
    return lookupPart(id) ?? (composed && composedPattern(composed));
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

  /** Switches the difficulty profile (not during a run: the header is hidden there) and saves it. */
  const changeProfile = (profile: ProfileId) => {
    const next = { ...settings, profile };
    setSettings(next);
    saveSettings(next)
      .then(() => setProfileError(null))
      .catch((err: unknown) => setProfileError(`Profile could not be saved: ${String(err)}`));
  };

  /** `replace` takes the place of the current view (editors, results), so back skips it. */
  const startRun = async (
    c: RunConfig,
    { pattern = findPattern(c.patternId), replace = false } = {},
  ) => {
    if (!pattern) throw new Error('Unknown pattern');
    const open = (v: View) => (replace ? views.replace(v) : views.push(v));
    await audio.resume(); // user gesture
    audio.setVolumes(settings.volumes);
    setSaveError(null);
    // The mode switch on the start screen offers fixed and endless; a challenge has its own button.
    setConfig((prev) => (c.mode === 'challenge' ? { ...c, mode: prev.mode } : c));
    // A composed song is played once from start to end in a fixed run (endless runs loop it).
    const bars = isComposedSongId(pattern.id) ? partBars(pattern) : undefined;
    const bests =
      c.mode === 'challenge' ? challengeBests(scores, pattern.id, challengeStages(pattern).map((s) => s.id)) : undefined;
    await open({ name: 'game', config: c, pattern, runId: Date.now(), bars, challengeBests: bests });
  };

  const handleFinish = (c: RunConfig, pattern: Pattern, record: RunRecord, timeline: RunTimeline) => {
    saveRun(record).catch((err: unknown) => setSaveError(`Run could not be saved: ${String(err)}`));
    const previousBest = highscore(scores.get(record.patternId) ?? [])?.accuracy ?? null;
    const previousChallengeBest = challengeHighscore(scores.get(record.patternId) ?? [])?.challenge ?? null;
    const previousMaxCombo = maxComboHighscore(scores.get(record.patternId) ?? [])?.maxStreak ?? null;
    setBooks((b) => ({ ...b, [record.profile]: addToScoreBook(b[record.profile], record) }));
    views.replace({ name: 'result', config: c, pattern, record, timeline, previousBest, previousChallengeBest, previousMaxCombo });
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
          audio={audio}
          clickGrid={settings.clickGrid}
          onChange={setConfig}
          openTiers={openTiers}
          onToggleTier={toggleTier}
          onStart={(c) => startRun(c)}
          onEdit={(draft) => void views.push({ name: 'editor', draft })}
          composedSongs={composedSongs}
          lookup={lookupPart}
          onEditComposedSong={(draft, createdAt) => void views.push({ name: 'songBuilder', draft, createdAt })}
          onDeleteComposedSong={async (song) => {
            await deleteComposedSong(song.id); // runs of the song are kept
            setComposedSongs((list) => list.filter((s) => s.id !== song.id));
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
          audio={audio}
          bpm={config.bpm}
          clickGrid={settings.clickGrid}
          onDirtyChange={setDirty}
          onSave={async (p) => {
            await storePattern(p);
            await views.back({ force: true });
          }}
          onPractice={async (p) => {
            await storePattern(p);
            await startRun({ ...config, patternId: p.id }, { pattern: p, replace: true });
          }}
          onCancel={() => void views.back()}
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
          audio={audio}
          clickGrid={settings.clickGrid}
          scores={scores}
          openTiers={openTiers}
          onToggleTier={toggleTier}
          onDirtyChange={setDirty}
          onSave={async (song) => {
            await storeComposedSong(song);
            await views.back({ force: true });
          }}
          onPractice={async (song) => {
            await storeComposedSong(song);
            await startRun({ ...config, patternId: song.id }, { pattern: composedPattern(song), replace: true });
          }}
          onCancel={() => void views.back()}
        />
      );
      break;
    case 'game': {
      const { config: c, pattern } = view;
      content = (
        <GameView
          key={view.runId}
          config={c}
          pattern={pattern}
          bars={view.bars}
          challengeBests={view.challengeBests}
          settings={settings}
          audio={audio}
          onVolumesChange={changeVolumes}
          onFinish={(r, t) => handleFinish(c, pattern, r, t)}
          onAbort={() => void views.back()}
          onRestart={() => views.replace({ ...view, runId: Date.now() })}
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
          previousChallengeBest={view.previousChallengeBest}
          previousMaxCombo={view.previousMaxCombo}
          history={scores.get(view.record.patternId) ?? []}
          songName={(id) => composedSongs.find((s) => s.id === id)?.name}
          patternName={view.pattern.name}
          config={view.config}
          saveError={saveError}
          onAgain={(bpm) => startRun({ ...view.config, bpm }, { pattern: view.pattern, replace: true })}
          onBack={() => void views.back()}
        />
      );
      break;
    case 'settings': {
      // The pad and calibration screens are entries of their own, so leaving settings from there goes back two.
      const steps = (view.pads || view.calibration) && !view.standalone ? 2 : 1;
      content = (
        <SettingsView
          settings={settings}
          audio={audio}
          padsOpen={!!view.pads}
          onOpenPads={() => void views.push({ name: 'settings', pads: true })}
          // Opened directly there is no settings entry to go back to, so this entry becomes it (the draft stays).
          onClosePads={() => (view.standalone ? views.replace({ name: 'settings' }) : void views.back())}
          calibrationOpen={!!view.calibration}
          onOpenCalibration={() => void views.push({ name: 'settings', calibration: true })}
          onCloseCalibration={() => void views.back()}
          onSaved={(s) => {
            setSettings(s);
            audio.setVolumes(s.volumes);
            void views.back({ steps, force: true });
          }}
          onCancel={() => void views.back({ steps })}
        />
      );
      break;
    }
  }

  if (view.name === 'game') return <div className="app app-game">{content}</div>;

  // From the settings screen the pad screen keeps its draft, like "Test & assign pads"; from elsewhere it opens on its own.
  const openPads = () => {
    if (view.name !== 'settings') void views.push({ name: 'settings', pads: true, standalone: true });
    else if (!view.pads) void views.push({ name: 'settings', pads: true });
  };

  const nav: Array<{ name: 'start' | 'settings'; label: string; go: () => void }> = [
    { name: 'start', label: 'Practice', go: () => void views.push({ name: 'start' }) },
    { name: 'settings', label: 'Settings', go: () => void views.push({ name: 'settings' }) },
  ];
  const activeNav =
    view.name === 'result' || view.name === 'editor' || view.name === 'songBuilder'
      ? 'start'
      : view.name;

  // Settings are left through the header tabs; the pad and calibration screens have their own way back.
  const showBack = view.name !== 'start' && view.name !== 'settings';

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
              onClick={() => {
                if (n.name !== view.name) n.go();
              }}
            >
              {n.label}
            </button>
          ))}
        </nav>
        <div className="header-level">
          <ProfileSwitch profile={settings.profile} books={books} onChange={changeProfile} />
        </div>
        <div className="header-tools">
          <VolumeMenu volumes={settings.volumes} onChange={changeVolumes} />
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
                  () => audio.playHit(1),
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
          <MidiIndicator onOpen={openPads} />
        </div>
      </header>
      <main className="app-main">
        {loadError && <p className="error banner">{loadError}</p>}
        {volumeError && <p className="error banner">{volumeError}</p>}
        {profileError && <p className="error banner">{profileError}</p>}
        {patternError && <p className="error banner">{patternError}</p>}
        {showBack && (
          <div className="back-bar">
            <button className="back-link" onClick={() => void views.back()}>
              ← Back
            </button>
          </div>
        )}
        {content}
      </main>
    </div>
  );
}
