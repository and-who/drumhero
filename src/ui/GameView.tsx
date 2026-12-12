// Mounts the canvas and a GameSession. React stays out of the per-frame path.
import { useEffect, useRef, useState } from 'react';
import { padHand } from '../core/midiPads';
import type { Pattern, RunRecord, RunTimeline, Settings } from '../core/model';
import { emptyPadNav } from '../core/padNav';
import type { ChallengeBests } from '../core/scores';
import type { AudioEngine } from '../platform/audio';
import { TOUCH_HAND_ATTR } from '../platform/touch';
import { createInputs, type RunConfig } from './App';
import { usePadActions, useSuspendPadNav } from './padNav';
import { minimapBarAt, startRenderer, type RenderState } from './renderer';
import { GameSession } from './session';
import { VolumeControls } from './VolumeControls';

/** Tempo step of the arrow keys and buttons; with Shift. */
const TEMPO_STEP = 1;
const TEMPO_STEP_LARGE = 5;

interface Props {
  config: RunConfig;
  pattern: Pattern;
  /** Bars of a fixed run (songs are played once from start to end); default 8. */
  bars?: number;
  /** Challenge runs: the highscores before this run, for the new-highscore flash. */
  challengeBests?: ChallengeBests;
  settings: Settings;
  audio: AudioEngine;
  /** Volume changes during the run apply immediately. */
  onVolumesChange: (v: Settings['volumes']) => void;
  onFinish: (record: RunRecord, timeline: RunTimeline) => void;
  onAbort: () => void;
  /** Starts the same run again from the beginning (this run is dropped). */
  onRestart: () => void;
}

export function GameView({ config, pattern, bars, challengeBests, settings, audio, onVolumesChange, onFinish, onAbort, onRestart }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<GameSession | null>(null);
  const renderState = useRef<RenderState>({ minimap: null, hoverBar: null });
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Keep the latest callbacks without restarting the session.
  const callbacks = useRef({ onFinish, onAbort });
  callbacks.current = { onFinish, onAbort };

  // Menu navigation is off during a run. A back pad that is not a play pad works like Esc.
  useSuspendPadNav();
  const backPads = settings.padNav.back.filter((note) => padHand(settings.midi, note) === 'ignore');
  const errorRef = useRef(error);
  errorRef.current = error;
  usePadActions({ ...emptyPadNav(), back: backPads }, settings.midi.inputId, () => {
    if (errorRef.current) callbacks.current.onAbort();
    else sessionRef.current?.stop();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let session: GameSession;
    let stopRenderer = () => {};
    try {
      session = new GameSession({
        pattern,
        bpm: config.bpm,
        mode: config.mode,
        ...(bars !== undefined ? { bars } : {}),
        ...(challengeBests ? { challengeBests } : {}),
        settings,
        audio,
        inputs: createInputs(settings),
        onFinish: (r, t) => callbacks.current.onFinish(r, t),
        onAbort: () => callbacks.current.onAbort(),
        onPausedChange: setPaused,
      });
      sessionRef.current = session;
      stopRenderer = startRenderer(canvas, () => session.getFrame(), renderState.current, { combo: settings.comboMode });
    } catch (err) {
      setError(String(err));
      return;
    }
    session.start().catch((err: unknown) => {
      session.dispose();
      setError(`Could not start: ${String(err)}`);
    });

    // Esc stops, Space pauses and continues, ↑/↓ change the tempo (Shift: larger steps).
    // Keys played as hands are left to the keyboard input.
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === settings.keys.left || e.code === settings.keys.right) return;
      if (e.code === 'Escape') session.stop();
      else if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (session.isPaused()) session.resume();
        else session.pause();
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        // A focused slider takes the arrows itself.
        if (e.target instanceof HTMLInputElement) return;
        e.preventDefault();
        const step = e.shiftKey ? TEMPO_STEP_LARGE : TEMPO_STEP;
        session.changeTempo(e.code === 'ArrowUp' ? step : -step);
      }
    };
    window.addEventListener('keydown', onKey);

    const updateLatency = () => {
      try {
        setLatencyMs(audio.outputLatency() * 1000);
      } catch {
        setLatencyMs(null);
      }
    };
    updateLatency();
    const latencyTimer = setInterval(updateLatency, 1000);

    return () => {
      window.removeEventListener('keydown', onKey);
      clearInterval(latencyTimer);
      stopRenderer();
      session.dispose();
      sessionRef.current = null;
    };
    // The session is created once per mount; App remounts via `key` for a new run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The minimap bar under the pointer (canvas CSS px), or null. */
  const barAtPointer = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return minimapBarAt(renderState.current.minimap, e.clientX - rect.left, e.clientY - rect.top);
  };

  // Buttons lose focus after a click, so Space or Enter (e.g. from a hand key) cannot press them again.
  const transport = (action: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    action();
  };

  return (
    <div className="game">
      <canvas
        ref={canvasRef}
        className="game-canvas"
        onMouseMove={(e) => {
          const bar = barAtPointer(e);
          renderState.current.hoverBar = bar;
          e.currentTarget.style.cursor = bar === null ? '' : 'pointer';
        }}
        onMouseLeave={() => (renderState.current.hoverBar = null)}
        onClick={(e) => {
          const bar = barAtPointer(e);
          if (bar !== null) sessionRef.current?.jumpTo(bar);
        }}
      />
      {!error && (
        // Touch pads for the hands; the TouchAdapter reads the presses, the handlers here only light them up.
        <div className="touch-pads" aria-hidden>
          {(['L', 'R'] as const).map((hand) => (
            <div
              key={hand}
              className={`touch-pad touch-pad-${hand}`}
              {...{ [TOUCH_HAND_ATTR]: hand }}
              onPointerDown={(e) => e.currentTarget.classList.add('pressed')}
              onPointerUp={(e) => e.currentTarget.classList.remove('pressed')}
              onPointerCancel={(e) => e.currentTarget.classList.remove('pressed')}
              onPointerLeave={(e) => e.currentTarget.classList.remove('pressed')}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span>{hand}</span>
            </div>
          ))}
        </div>
      )}
      {!error && (
        <div className="game-tempo" role="group" aria-label="Tempo">
          <button title="Faster (↑, Shift+↑: +5)" onClick={transport(() => sessionRef.current?.changeTempo(TEMPO_STEP))}>
            ▲
          </button>
          <button title="Slower (↓, Shift+↓: −5)" onClick={transport(() => sessionRef.current?.changeTempo(-TEMPO_STEP))}>
            ▼
          </button>
        </div>
      )}
      {!error && (
        <div className="game-controls">
          <div className="game-transport" role="group" aria-label="Run">
            {/* Same as Esc: aborts a fixed run, stops and saves an endless or challenge run. */}
            <button title="Esc" onClick={transport(() => sessionRef.current?.stop())}>← Back</button>
            {/* A challenge runs until stopped, so stopping is its main action instead of Pause. */}
            {config.mode === 'challenge' && (
              <button className="primary" title="Esc" onClick={transport(() => sessionRef.current?.stop())}>
                ■ Stop challenge
              </button>
            )}
            <button
              className={config.mode === 'challenge' ? undefined : 'primary'}
              title="Space"
              onClick={transport(() => (paused ? sessionRef.current?.resume() : sessionRef.current?.pause()))}
            >
              {paused ? '▶ Resume' : '❚❚ Pause'}
            </button>
            <button onClick={transport(onRestart)}>↺ Restart</button>
          </div>
          <VolumeControls volumes={settings.volumes} onChange={onVolumesChange} />
        </div>
      )}
      <span className="game-debug debug">
        output latency: {latencyMs === null ? 'n/a' : `${latencyMs.toFixed(1)} ms`} · calibration: keyboard{' '}
        {settings.calibrationMs.keyboard} ms, MIDI {settings.calibrationMs.midi} ms
      </span>
      {error && (
        <div className="game-error">
          <p className="error">{error}</p>
          <button onClick={onAbort}>Back</button>
        </div>
      )}
    </div>
  );
}
