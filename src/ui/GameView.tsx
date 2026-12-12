// Mounts the canvas and a GameSession. React stays out of the per-frame path.
import { useEffect, useRef, useState } from 'react';
import { padHand } from '../core/midiPads';
import type { Pattern, RunRecord, RunTimeline, Settings } from '../core/model';
import { emptyPadNav } from '../core/padNav';
import type { AudioEngine } from '../platform/audio';
import { TOUCH_HAND_ATTR } from '../platform/touch';
import { createInputs, type RunConfig } from './App';
import { usePadActions, useSuspendPadNav } from './padNav';
import { minimapBarAt, startRenderer, type RenderState } from './renderer';
import { GameSession } from './session';
import { MODE_LABEL } from './ScoreHistory';
import { VolumeControls } from './VolumeControls';

interface Props {
  config: RunConfig;
  pattern: Pattern;
  /** Bars of a fixed run (songs are played once from start to end); default 8. */
  bars?: number;
  settings: Settings;
  audio: AudioEngine;
  /** Volume changes during the run apply immediately. */
  onVolumesChange: (v: Settings['volumes']) => void;
  onFinish: (record: RunRecord, timeline: RunTimeline) => void;
  onAbort: () => void;
  /** Starts the same run again from the beginning (this run is dropped). */
  onRestart: () => void;
}

export function GameView({ config, pattern, bars, settings, audio, onVolumesChange, onFinish, onAbort, onRestart }: Props) {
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

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') session.stop();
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
        <div className="game-controls">
          <div className="game-transport" role="group" aria-label="Run">
            {/* Same as Esc: aborts a fixed run, stops and saves an endless or challenge run. */}
            <button onClick={transport(() => sessionRef.current?.stop())}>← Back</button>
            {/* A challenge runs until stopped, so stopping is its main action instead of Pause. */}
            {config.mode === 'challenge' && (
              <button className="primary" onClick={transport(() => sessionRef.current?.stop())}>
                ■ Stop challenge
              </button>
            )}
            <button
              className={config.mode === 'challenge' ? undefined : 'primary'}
              onClick={transport(() => (paused ? sessionRef.current?.resume() : sessionRef.current?.pause()))}
            >
              {paused ? '▶ Resume' : '❚❚ Pause'}
            </button>
            <button onClick={transport(onRestart)}>↺ Restart</button>
          </div>
          <VolumeControls volumes={settings.volumes} onChange={onVolumesChange} />
        </div>
      )}
      <div className="game-overlay">
        <span className="game-hint">
          {MODE_LABEL[config.mode]} · Esc{backPads.length > 0 ? ' or back pad' : ''} to{' '}
          {config.mode === 'fixed' ? 'abort' : 'stop & save'}
        </span>
        <span className="debug">
          output latency: {latencyMs === null ? 'n/a' : `${latencyMs.toFixed(1)} ms`} · calibration: keyboard{' '}
          {settings.calibrationMs.keyboard} ms, MIDI {settings.calibrationMs.midi} ms
        </span>
      </div>
      {error && (
        <div className="game-error">
          <p className="error">{error}</p>
          <button onClick={onAbort}>Back</button>
        </div>
      )}
    </div>
  );
}
