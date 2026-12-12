// Latency calibration (a sub-screen of settings): tap along with a steady click; the mean offset
// goes into the settings draft as the calibration value.
import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../core/model';
import type { AudioEngine } from '../platform/audio';
import { MidiAdapter } from '../platform/midi';
import type { InputChoice } from './App';
import { useSuspendPadNav } from './padNav';

interface Props {
  /** The settings draft: volumes, MIDI input and the current offsets. */
  settings: Settings;
  audio: AudioEngine;
  onApply: (kind: InputChoice, ms: number) => void;
  onBack: () => void;
}

const BPM = 100;
const BEAT_SEC = 60 / BPM;
const COUNT_IN = 4;
const BEATS = 16;
const MIN_TAPS = 8;
/** Taps further than this from the nearest click are ignored as outliers. */
const MAX_OFFSET_MS = 200;

interface Result {
  meanMs: number;
  stdDevMs: number;
  count: number;
}

type Phase =
  | { name: 'idle' }
  | { name: 'running'; beat: number; taps: number }
  | { name: 'done'; result: Result | null };

function analyze(taps: number[], t0: number): Result | null {
  const offsets: number[] = [];
  for (const t of taps) {
    const beat = Math.round((t - t0) / BEAT_SEC);
    if (beat < COUNT_IN || beat >= COUNT_IN + BEATS) continue;
    const ms = (t - (t0 + beat * BEAT_SEC)) * 1000;
    if (Math.abs(ms) <= MAX_OFFSET_MS) offsets.push(ms);
  }
  if (offsets.length < MIN_TAPS) return null;
  const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
  const variance = offsets.reduce((a, b) => a + (b - mean) ** 2, 0) / (offsets.length - 1);
  return { meanMs: mean, stdDevMs: Math.sqrt(variance), count: offsets.length };
}

export function CalibrationView({ settings, audio, onApply, onBack }: Props) {
  const [kind, setKind] = useState<InputChoice>('keyboard');
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupRef.current?.(), []);

  const start = async () => {
    cleanupRef.current?.();
    setError(null);
    setApplied(false);
    const taps: number[] = [];
    let midi: MidiAdapter | null = null;
    let removeKey = () => {};

    try {
      await audio.resume();
      audio.setVolumes(settings.volumes);
      if (kind === 'midi') {
        // No note mapping: any pad counts as a tap.
        midi = new MidiAdapter({ leftNotes: [], rightNotes: [], inputId: settings.midi.inputId });
        await midi.start((raw) => taps.push(audio.perfToAudioTime(raw.perfTimeMs)));
      } else {
        const onKey = (e: KeyboardEvent) => {
          if (e.repeat || e.code === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
          e.preventDefault();
          taps.push(audio.perfToAudioTime(e.timeStamp));
        };
        // Taps on a touch screen count too; touch shares the keyboard calibration.
        const onTap = (e: PointerEvent) => {
          if (e.pointerType !== 'touch') return;
          e.preventDefault();
          taps.push(audio.perfToAudioTime(e.timeStamp));
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', onTap);
        removeKey = () => {
          window.removeEventListener('keydown', onKey);
          window.removeEventListener('pointerdown', onTap);
        };
      }
    } catch (err) {
      removeKey();
      midi?.stop();
      setError(`Could not start: ${String(err)}`);
      return;
    }

    const t0 = audio.now() + 0.5;
    for (let i = 0; i < COUNT_IN + BEATS; i++) {
      audio.scheduleClick({
        time: t0 + i * BEAT_SEC,
        kind: i % 4 === 0 ? 'downbeat' : 'beat',
        countIn: i < COUNT_IN,
      });
    }
    const endTime = t0 + (COUNT_IN + BEATS) * BEAT_SEC + 0.3;

    const timer = setInterval(() => {
      const now = audio.now();
      if (now >= endTime) {
        cleanup();
        setPhase({ name: 'done', result: analyze(taps, t0) });
        return;
      }
      setPhase({ name: 'running', beat: Math.floor((now - t0) / BEAT_SEC), taps: taps.length });
    }, 100);

    const cleanup = () => {
      clearInterval(timer);
      removeKey();
      midi?.stop();
      audio.cancelScheduled();
      cleanupRef.current = null;
    };
    cleanupRef.current = cleanup;
    setPhase({ name: 'running', beat: -1, taps: 0 });
  };

  const apply = (meanMs: number) => {
    onApply(kind, Math.round(meanMs));
    setApplied(true);
  };

  const running = phase.name === 'running';
  // Pad taps must not navigate while they are being measured.
  useSuspendPadNav(running && kind === 'midi');

  let status: string;
  if (phase.name === 'running') {
    if (phase.beat < 0) status = 'Get ready…';
    else if (phase.beat < COUNT_IN) status = `Count-in ${phase.beat + 1} / ${COUNT_IN} – start tapping on the next beat`;
    else status = `Tap along: beat ${Math.min(phase.beat - COUNT_IN + 1, BEATS)} / ${BEATS} · ${phase.taps} taps`;
  } else {
    status = `Press Start, listen to ${COUNT_IN} count-in clicks, then tap along for ${BEATS} beats at ${BPM} BPM.`;
  }

  return (
    <div className="calibration">
      <div className="midi-pads-head">
        <div>
          <h2>Calibration</h2>
          <p className="muted">Measures your input latency so hits are judged where you actually played them.</p>
        </div>
        <button
          data-nav-back
          onClick={() => {
            cleanupRef.current?.();
            onBack();
          }}
        >
          ← Back to settings
        </button>
      </div>

      <label className="field">
        <span>Input</span>
        <select
          value={kind}
          disabled={running}
          onChange={(e) => {
            setKind(e.target.value === 'midi' ? 'midi' : 'keyboard');
            setPhase({ name: 'idle' });
          }}
        >
          <option value="keyboard">Keyboard or touch (any key or tap)</option>
          <option value="midi">MIDI (any pad)</option>
        </select>
      </label>

      <p className="muted">Current offset: {settings.calibrationMs[kind]} ms</p>
      <p className="status">{status}</p>

      {phase.name === 'done' &&
        (phase.result ? (
          <div className="calib-result">
            <p>
              Mean offset: <strong>{Math.round(phase.result.meanMs)} ms</strong>{' '}
              ({phase.result.meanMs < 0 ? 'early' : 'late'}) · spread ±{Math.round(phase.result.stdDevMs)} ms ·{' '}
              {phase.result.count} taps
            </p>
            {applied ? (
              <p className="suggestion">Set as {kind} offset. Save the settings to keep it.</p>
            ) : (
              <button className="primary" onClick={() => apply(phase.result!.meanMs)}>
                Use {Math.round(phase.result.meanMs)} ms for {kind}
              </button>
            )}
          </div>
        ) : (
          <p className="error">Not enough taps (need at least {MIN_TAPS}). Try again.</p>
        ))}

      {error && <p className="error">{error}</p>}

      <div className="buttons">
        <button className={phase.name === 'done' ? '' : 'primary'} data-nav-default disabled={running} onClick={() => void start()}>
          {phase.name === 'done' ? 'Again' : 'Start'}
        </button>
      </div>
    </div>
  );
}
