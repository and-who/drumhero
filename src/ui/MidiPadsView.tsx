// MIDI pad test and assignment: lists the pads, shows every hit with its velocity live, and lets
// the player assign any number of pads to the left or right hand (by clicking or by learning) and
// pads to the UI navigation actions (by choosing or with a step-by-step learn). Pad sounds are chosen
// per pad, learned (every hit pad gets the chosen sound) or set for all pads at once.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_HIT_SOUND, HIT_SOUNDS, padSound, setPadSound, setPadSounds, type SoundConfig } from '../core/hitSounds';
import type { Hand, HitSound } from '../core/model';
import { assignPad, gmDrumName, isHandAware, padSide, type MidiConfig } from '../core/midiPads';
import {
  NAV_ACTIONS,
  NAV_LABEL,
  NAV_SYMBOL,
  assignNavPad,
  emptyPadNav,
  isPadNavConfigured,
  navAction,
  type NavAction,
  type PadNavConfig,
} from '../core/padNav';
import type { AudioEngine } from '../platform/audio';
import { monitorPads, type PadHit } from '../platform/midi';
import { useSuspendPadNav } from './padNav';
import { SoundSelect } from './SoundSelect';

interface Props {
  midi: MidiConfig;
  padNav: PadNavConfig;
  sounds: SoundConfig;
  /** Plays each pad's sound while testing. */
  audio: AudioEngine;
  /** Name of the selected input device, or null for all inputs. */
  inputName: string | null;
  onChange: (midi: MidiConfig) => void;
  onSoundsChange: (sounds: SoundConfig) => void;
  onPadNavChange: (padNav: PadNavConfig) => void;
  onBack: () => void;
}

/**
 * Learning pads for a hand or a sound (every hit pad is added) or the navigation actions one after
 * another.
 */
type Learn = { kind: 'hand'; hand: Hand } | { kind: 'sound'; sound: HitSound } | { kind: 'nav'; step: number };

/** Hits right after a navigation learn step are retriggers of the same stroke, not the next pad. */
const NAV_LEARN_PAUSE_MS = 400;

interface PadStats {
  count: number;
  velocity: number;
  peak: number;
  inputName: string;
  /** Increases with every hit; restarts the flash animation. */
  seq: number;
}

const HAND_LABEL: Record<Hand, string> = { L: 'Left', R: 'Right' };

const NAV_HELP: Record<NavAction, string> = {
  up: 'Moves the focus up.',
  down: 'Moves the focus down.',
  left: 'Moves the focus left, or lowers sliders and values.',
  right: 'Moves the focus right, or raises sliders and values.',
  select: 'Presses the focused button or chooses the focused item.',
  back: 'Cancels or goes back; stops a run if it is not a play pad.',
};

export function MidiPadsView({ midi, padNav, sounds, audio, inputName, onChange, onSoundsChange, onPadNavChange, onBack }: Props) {
  const [stats, setStats] = useState<ReadonlyMap<number, PadStats>>(new Map());
  const [learn, setLearn] = useState<Learn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  /** Sound for "Learn pads" and "Set all pads". */
  const [brush, setBrush] = useState<HitSound>(DEFAULT_HIT_SOUND);
  // Pads are being tested here, so they must not drive the UI meanwhile.
  useSuspendPadNav();

  // The monitor lives as long as the view; it reads the latest config and learn mode via refs.
  const latest = useRef({ midi, padNav, sounds, learn, onChange, onSoundsChange, onPadNavChange, stepAt: 0 });
  Object.assign(latest.current, { midi, padNav, sounds, learn, onChange, onSoundsChange, onPadNavChange });

  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    const onHit = (hit: PadHit) => {
      const l = latest.current;
      if (l.learn?.kind === 'sound' && padSound(l.sounds, hit.note) !== l.learn.sound) {
        const updated = setPadSound(l.sounds, hit.note, l.learn.sound);
        l.sounds = updated; // several hits can arrive before the next render
        l.onSoundsChange(updated);
      }
      // Silent until the audio context runs (it needs a click or key press on the page once).
      audio.playHit(hit.velocity >= 0.8 * 127, padSound(l.sounds, hit.note));
      setStats((prev) => {
        const next = new Map(prev);
        const old = prev.get(hit.note);
        next.set(hit.note, {
          count: (old?.count ?? 0) + 1,
          velocity: hit.velocity,
          peak: Math.max(old?.peak ?? 0, hit.velocity),
          inputName: hit.inputName,
          seq: (old?.seq ?? 0) + 1,
        });
        return next;
      });
      if (l.learn?.kind === 'hand' && padSide(l.midi, hit.note) !== l.learn.hand) {
        const updated = assignPad(l.midi, hit.note, l.learn.hand);
        l.midi = updated; // several hits can arrive before the next render
        l.onChange(updated);
      } else if (l.learn?.kind === 'nav' && performance.now() - l.stepAt >= NAV_LEARN_PAUSE_MS) {
        // The hit pad becomes the only pad of this action.
        const action = NAV_ACTIONS[l.learn.step];
        let updated = l.padNav;
        for (const n of updated[action]) updated = assignNavPad(updated, n, null);
        updated = assignNavPad(updated, hit.note, action);
        const next = l.learn.step + 1;
        l.padNav = updated;
        l.learn = next < NAV_ACTIONS.length ? { kind: 'nav', step: next } : null;
        l.stepAt = performance.now();
        l.onPadNavChange(updated);
        setLearn(l.learn);
      }
    };
    monitorPads(midi.inputId, onHit)
      .then((unlisten) => {
        if (cancelled) unlisten();
        else {
          stop = unlisten;
          setListening(true);
        }
      })
      .catch((err: unknown) => setError(`MIDI: ${String(err)}`));
    return () => {
      cancelled = true;
      stop?.();
      setListening(false);
    };
  }, [midi.inputId, audio]);

  // Esc ends learn mode.
  useEffect(() => {
    if (!learn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') setLearn(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [learn]);

  const startNavLearn = (step = 0) => {
    latest.current.stepAt = performance.now();
    setLearn({ kind: 'nav', step });
  };

  // Clears hands, navigation, pad sounds and test results, so every pad has to be added again.
  const resetAll = () => {
    onChange({ ...midi, leftNotes: [], rightNotes: [] });
    onPadNavChange(emptyPadNav());
    onSoundsChange({ ...sounds, pads: [] });
    setStats(new Map());
  };

  const navNotes = NAV_ACTIONS.flatMap((a) => padNav[a]);
  const notes = [...new Set([...midi.leftNotes, ...midi.rightNotes, ...navNotes, ...stats.keys()])].sort((a, b) => a - b);
  const anyAssigned = midi.leftNotes.length + midi.rightNotes.length > 0;

  let rule: string;
  if (!anyAssigned) rule = 'No pads assigned: every pad counts, but hands are not judged.';
  else if (!isHandAware(midi)) rule = 'Only one hand has pads: hands are not judged. Unassigned pads are ignored.';
  else rule = 'Hands are judged. Unassigned pads are ignored during practice.';

  return (
    <div className="midi-pads">
      <div className="midi-pads-head">
        <div>
          <h2>MIDI pads</h2>
          <p className="muted">
            {error ? '' : listening ? `Listening on ${inputName ?? 'all inputs'}. ` : 'Connecting… '}
            Hit your pads to test them; each one appears below with its velocity.
          </p>
        </div>
        <button data-nav-back onClick={onBack}>
          ← Back to settings
        </button>
      </div>

      {learn?.kind === 'hand' ? (
        <div className="learn">
          <strong>
            Hit every pad for the {HAND_LABEL[learn.hand].toLowerCase()} hand. Pads you hit are added to it.
          </strong>
          <button className="primary" onClick={() => setLearn(null)}>
            Done
          </button>
        </div>
      ) : learn?.kind === 'sound' ? (
        <div className="learn">
          <strong>
            Hit every pad that should sound like {HIT_SOUNDS.find((s) => s.id === learn.sound)?.label}.
          </strong>
          <button className="primary" onClick={() => setLearn(null)}>
            Done
          </button>
        </div>
      ) : learn?.kind === 'nav' ? (
        <div className="learn learn-nav">
          <div>
            <span className="eyebrow">
              Navigation pad {learn.step + 1} / {NAV_ACTIONS.length}
            </span>
            <strong className="learn-nav-action">
              <span className="nav-symbol" aria-hidden>
                {NAV_SYMBOL[NAV_ACTIONS[learn.step]]}
              </span>
              Hit the pad for {NAV_LABEL[NAV_ACTIONS[learn.step]]}
            </strong>
            <span className="muted small">{NAV_HELP[NAV_ACTIONS[learn.step]]}</span>
          </div>
          <div className="buttons">
            <button onClick={() => (learn.step + 1 < NAV_ACTIONS.length ? startNavLearn(learn.step + 1) : setLearn(null))}>
              Skip
            </button>
            <button className="primary" onClick={() => setLearn(null)}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="buttons">
          <button onClick={() => setLearn({ kind: 'hand', hand: 'L' })}>Learn left pads</button>
          <button onClick={() => setLearn({ kind: 'hand', hand: 'R' })}>Learn right pads</button>
          <button onClick={() => startNavLearn()}>Learn navigation pads</button>
          <button disabled={notes.length === 0 && sounds.pads.length === 0} onClick={resetAll}>
            Reset all
          </button>
          <span className="pad-sound-tools">
            <span className="muted small">Pad sound</span>
            <SoundSelect value={brush} label="Sound to assign" audio={audio} onChange={setBrush} />
            <button onClick={() => setLearn({ kind: 'sound', sound: brush })}>Learn pads</button>
            <button disabled={notes.length === 0} onClick={() => onSoundsChange(setPadSounds(sounds, notes, brush))}>
              Set all pads
            </button>
          </span>
        </div>
      )}

      <p className={anyAssigned && !isHandAware(midi) ? 'error' : 'muted'}>{rule}</p>
      <p className="muted">
        {isPadNavConfigured(padNav)
          ? 'Navigation pads control the menus outside of runs and may also be play pads. During a run, a Back pad that is not a play pad stops the run like Esc.'
          : 'Assign navigation pads to control the menus with your kit: move with Up/Down/Left/Right, press with Select, leave with Back.'}
      </p>
      {error && <p className="error">{error}</p>}

      {notes.length === 0 ? (
        <p className="pad-empty">No pads yet. Hit a pad on your kit.</p>
      ) : (
        <div className="pad-table" role="table" aria-label="MIDI pads">
          <div className="pad-row pad-header" role="row">
            <span role="columnheader">Pad</span>
            <span role="columnheader">Velocity</span>
            <span role="columnheader">Hits</span>
            <span role="columnheader">Hand</span>
            <span role="columnheader">Sound</span>
            <span role="columnheader">Navigation</span>
          </div>
          {notes.map((note) => {
            const st = stats.get(note);
            const side = padSide(midi, note);
            const name = gmDrumName(note);
            return (
              <div key={note} className={`pad-row${side ? ` pad-${side}` : ''}`} role="row">
                <span className="pad-name" role="cell">
                  {st && <span key={st.seq} className="pad-flash" aria-hidden />}
                  <strong>Note {note}</strong>
                  <span className="muted small">
                    {[name, st?.inputName].filter(Boolean).join(' · ') || ' '}
                  </span>
                </span>
                <span className="pad-velocity" role="cell">
                  <span className="velocity-meter" aria-label={st ? `Velocity ${st.velocity} of 127` : 'Not hit yet'}>
                    <span key={st?.seq} className="velocity-fill" style={{ width: `${((st?.velocity ?? 0) / 127) * 100}%` }} />
                    {st && <span className="velocity-peak" style={{ left: `${(st.peak / 127) * 100}%` }} />}
                  </span>
                  <span className="velocity-value">{st ? st.velocity : '–'}</span>
                </span>
                <span className="pad-count" role="cell">
                  {st?.count ?? 0}
                </span>
                <span role="cell">
                  <span className="segmented" role="radiogroup" aria-label={`Hand for note ${note}`}>
                    {(['L', null, 'R'] as const).map((s) => (
                      <button
                        key={s ?? 'none'}
                        role="radio"
                        aria-checked={side === s}
                        className={side === s ? 'active' : ''}
                        onClick={() => onChange(assignPad(midi, note, s))}
                      >
                        {s ? HAND_LABEL[s] : 'Off'}
                      </button>
                    ))}
                  </span>
                </span>
                <span role="cell">
                  <SoundSelect
                    value={padSound(sounds, note)}
                    label={`Sound for note ${note}`}
                    audio={audio}
                    onChange={(sound) => onSoundsChange(setPadSound(sounds, note, sound))}
                  />
                </span>
                <span role="cell">
                  <select
                    className="pad-nav-select"
                    aria-label={`Navigation for note ${note}`}
                    value={navAction(padNav, note) ?? ''}
                    onChange={(e) => onPadNavChange(assignNavPad(padNav, note, (e.target.value || null) as NavAction | null))}
                  >
                    <option value="">–</option>
                    {NAV_ACTIONS.map((a) => (
                      <option key={a} value={a}>
                        {NAV_SYMBOL[a]} {NAV_LABEL[a]}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
