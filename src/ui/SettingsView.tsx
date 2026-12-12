import { useEffect, useState } from 'react';
import { CLICK_GRIDS, CLICK_GRID_LABEL } from '../core/clickGrid';
import { gmDrumName } from '../core/midiPads';
import { DEFAULT_SETTINGS, type ClickGrid, type ProfileId, type Settings, type TimingWindows } from '../core/model';
import { NAV_ACTIONS, NAV_LABEL, NAV_SYMBOL, isPadNavConfigured } from '../core/padNav';
import { PROFILES, PROFILE_LABEL } from '../core/profiles';
import type { AudioEngine } from '../platform/audio';
import { isMidiSupported, listMidiInputs } from '../platform/midi';
import { saveSettings } from '../platform/storage';
import { CalibrationView } from './CalibrationView';
import { useConfirm } from './ConfirmDialog';
import { MidiPadsView } from './MidiPadsView';

interface Props {
  settings: Settings;
  /** Plays the stroke sound while testing MIDI pads. */
  audio: AudioEngine;
  /** The MIDI pad screen; App keeps it as a history entry of its own. */
  padsOpen: boolean;
  onOpenPads: () => void;
  onClosePads: () => void;
  /** The calibration screen; also a history entry of its own. */
  calibrationOpen: boolean;
  onOpenCalibration: () => void;
  onCloseCalibration: () => void;
  onSaved: (s: Settings) => void;
  onCancel: () => void;
}

/** "38 (Snare), 40" – pad list for the settings summary. */
function padList(notes: number[]): string {
  if (notes.length === 0) return '–';
  return notes.map((n) => (gmDrumName(n) ? `${n} (${gmDrumName(n)})` : String(n))).join(', ');
}

function NumberField(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <span className="inline">
        <input
          type="number"
          value={props.value}
          min={props.min}
          max={props.max}
          step={props.step ?? 1}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (e.target.value !== '' && Number.isFinite(v)) props.onChange(v);
          }}
        />
        {props.unit && <span className="muted">{props.unit}</span>}
      </span>
    </label>
  );
}

export function SettingsView({
  settings,
  audio,
  padsOpen,
  onOpenPads,
  onClosePads,
  calibrationOpen,
  onOpenCalibration,
  onCloseCalibration,
  onSaved,
  onCancel,
}: Props) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [capturing, setCapturing] = useState<'left' | 'right' | null>(null);
  const [midiInputs, setMidiInputs] = useState<Array<{ id: string; name: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();

  let midiOk = false;
  try {
    midiOk = isMidiSupported();
  } catch {
    midiOk = false;
  }

  // Key capture: the next keydown becomes the binding.
  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.code !== 'Escape') {
        setDraft((d) => ({ ...d, keys: { ...d.keys, [capturing]: e.code } }));
      }
      setCapturing(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [capturing]);

  const loadMidiInputs = () => {
    setError(null);
    listMidiInputs()
      .then(setMidiInputs)
      .catch((err: unknown) => setError(`MIDI: ${String(err)}`));
  };

  const store = async (next: Settings) => {
    setSaving(true);
    setError(null);
    try {
      await saveSettings(next);
      onSaved(next);
    } catch (err) {
      setError(`Could not save: ${String(err)}`);
      setSaving(false);
    }
  };

  // Volumes and the profile are set live in the header, so keep their current values instead of the draft's.
  const save = () => store({ ...draft, volumes: settings.volumes, profile: settings.profile });

  // Saves the defaults right away (also the volumes); scores, patterns and songs live elsewhere.
  const reset = async () => {
    const ok = await confirm(
      'Reset all settings to their defaults? Keys, MIDI pads, navigation pads, volumes, timing and calibration are reset. Your scores, patterns and songs stay.',
      { confirmLabel: 'Reset', danger: true },
    );
    if (ok) await store({ ...structuredClone(DEFAULT_SETTINGS), profile: settings.profile });
  };

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setWindow = (id: ProfileId, key: keyof TimingWindows, v: number) =>
    setDraft((d) => ({ ...d, profiles: { ...d.profiles, [id]: { ...d.profiles[id], [key]: v } } }));
  const ramp = draft.tempo.endlessRamp;
  const inputName =
    draft.midi.inputId === null ? null : (midiInputs?.find((i) => i.id === draft.midi.inputId)?.name ?? draft.midi.inputId);
  const actions = (
    <>
      {error && <p className="error">{error}</p>}
      <div className="buttons sticky-actions">
        <button className="primary" disabled={saving} onClick={save}>
          Save
        </button>
        <button data-nav-back onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );

  if (padsOpen) {
    return (
      <div className="panel panel-wide">
        <MidiPadsView
          midi={draft.midi}
          padNav={draft.padNav}
          audio={audio}
          inputName={inputName}
          onChange={(midi) => setDraft((d) => ({ ...d, midi }))}
          onPadNavChange={(padNav) => setDraft((d) => ({ ...d, padNav }))}
          onBack={onClosePads}
        />
        {actions}
      </div>
    );
  }

  if (calibrationOpen) {
    return (
      <div className="panel panel-wide">
        <CalibrationView
          // Volumes are live in the header, so the click plays at the current ones.
          settings={{ ...draft, volumes: settings.volumes }}
          audio={audio}
          onApply={(kind, ms) => setDraft((d) => ({ ...d, calibrationMs: { ...d.calibrationMs, [kind]: ms } }))}
          onBack={onCloseCalibration}
        />
        {actions}
      </div>
    );
  }

  return (
    <div className="panel panel-wide">
      <h1>Settings</h1>
      <p className="muted">Input, sound, timing and tempo. Changes apply after saving. Keyboard, MIDI and touch are always all active.</p>

      <div className="settings-grid">
        <section className="settings-section">
          <h2>Keyboard</h2>
          {(['left', 'right'] as const).map((side) => (
            <div className="field" key={side}>
              <span>{side === 'left' ? 'Left hand' : 'Right hand'}</span>
              <button onClick={() => setCapturing(side)}>
                {capturing === side ? 'Press a key… (Esc cancels)' : draft.keys[side]}
              </button>
            </div>
          ))}
        </section>
        <section className="settings-section">
          <h2>MIDI</h2>
          {!midiOk ? (
            <p className="muted">Web MIDI is not supported in this browser.</p>
          ) : (
            <>
              <div className="field">
                <span>Input device</span>
                {midiInputs === null ? (
                  <button onClick={loadMidiInputs}>Load devices</button>
                ) : (
                  <select
                    value={draft.midi.inputId ?? ''}
                    onChange={(e) => set('midi', { ...draft.midi, inputId: e.target.value || null })}
                  >
                    <option value="">All inputs</option>
                    {midiInputs.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="field">
                <span>Left hand</span>
                <span className="muted">{padList(draft.midi.leftNotes)}</span>
              </div>
              <div className="field">
                <span>Right hand</span>
                <span className="muted">{padList(draft.midi.rightNotes)}</span>
              </div>
              <div className="field field-top">
                <span>Navigation</span>
                {isPadNavConfigured(draft.padNav) ? (
                  <span className="nav-summary">
                    {NAV_ACTIONS.filter((a) => draft.padNav[a].length > 0).map((a) => (
                      <span key={a} className="nav-chip" title={`${NAV_LABEL[a]}: ${padList(draft.padNav[a])}`}>
                        <span className="nav-symbol" aria-hidden>
                          {NAV_SYMBOL[a]}
                        </span>
                        {NAV_LABEL[a]} {draft.padNav[a].join(', ')}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="muted">Not set up – menus use mouse and keyboard only</span>
                )}
              </div>
              <div className="buttons">
                <button onClick={onOpenPads}>Test &amp; assign pads</button>
              </div>
            </>
          )}
        </section>
        <section className="settings-section">
          <h2>Sound</h2>
          <p className="muted">
            Volumes are set in the header bar. The stroke sound and the combo drone come with the theme (top
            right). Turn up “Preview” to hear every note when it is due.
          </p>
          <label className="field">
            <span>Click</span>
            <select value={draft.clickGrid} onChange={(e) => set('clickGrid', e.target.value as ClickGrid)}>
              {CLICK_GRIDS.map((g) => (
                <option key={g} value={g}>
                  {CLICK_GRID_LABEL[g]}
                </option>
              ))}
            </select>
          </label>
        </section>
        <section className="settings-section">
          <h2>Timing windows</h2>
          <p className="muted">Per difficulty profile; switch the profile in the header. Each profile keeps its own highscores.</p>
          {PROFILES.map((id) => (
            <div key={id} className="profile-windows">
              <h3>{PROFILE_LABEL[id]}</h3>
              <NumberField label="Perfect" unit="± ms" min={1} value={draft.profiles[id].perfectMs} onChange={(v) => setWindow(id, 'perfectMs', v)} />
              <NumberField label="Good" unit="± ms" min={1} value={draft.profiles[id].goodMs} onChange={(v) => setWindow(id, 'goodMs', v)} />
              <NumberField label="Miss (ignore beyond)" unit="± ms" min={1} value={draft.profiles[id].missMs} onChange={(v) => setWindow(id, 'missMs', v)} />
            </div>
          ))}
        </section>
        <section className="settings-section">
          <h2>Display</h2>
          <NumberField label="Lead time" unit="s" min={0.5} max={10} step={0.1} value={draft.leadTimeSec} onChange={(v) => set('leadTimeSec', v)} />
          <label className="field check">
            <input type="checkbox" checked={draft.comboMode} onChange={(e) => set('comboMode', e.target.checked)} />
            <span>Combo mode: perfect strokes build a combo that makes the screen pulse</span>
          </label>
        </section>
        <section className="settings-section">
          <h2>Tempo</h2>
          <NumberField label="Suggest faster tempo from" unit="%" min={0} max={100} value={draft.tempo.suggestThreshold} onChange={(v) => set('tempo', { ...draft.tempo, suggestThreshold: v })} />
          <NumberField label="Suggestion step" unit="BPM" min={1} value={draft.tempo.suggestStepBpm} onChange={(v) => set('tempo', { ...draft.tempo, suggestStepBpm: v })} />
          <label className="field check">
            <input
              type="checkbox"
              checked={ramp !== null}
              onChange={(e) => set('tempo', { ...draft.tempo, endlessRamp: e.target.checked ? { stepBpm: 5, everyBars: 4 } : null })}
            />
            <span>Endless mode: increase tempo automatically</span>
          </label>
          {ramp && (
            <>
              <NumberField label="Increase by" unit="BPM" min={1} value={ramp.stepBpm} onChange={(v) => set('tempo', { ...draft.tempo, endlessRamp: { ...ramp, stepBpm: v } })} />
              <NumberField label="Every" unit="bars" min={1} value={ramp.everyBars} onChange={(v) => set('tempo', { ...draft.tempo, endlessRamp: { ...ramp, everyBars: v } })} />
            </>
          )}
        </section>
        <section className="settings-section">
          <h2>Challenge</h2>
          <p className="muted">The Challenge button moves on to the next part (songs) and then to a faster tempo while you hold your accuracy. Otherwise it stays on the level.</p>
          <NumberField label="Level up from" unit="%" min={0} max={100} value={draft.challenge.upAccuracy} onChange={(v) => set('challenge', { ...draft.challenge, upAccuracy: v })} />
          <NumberField label="Measured over" unit="bars" min={1} value={draft.challenge.holdBars} onChange={(v) => set('challenge', { ...draft.challenge, holdBars: v })} />
          <NumberField label="Tempo step" unit="BPM" min={1} value={draft.challenge.stepBpm} onChange={(v) => set('challenge', { ...draft.challenge, stepBpm: v })} />
        </section>
        <section className="settings-section">
          <h2>Calibration</h2>
          <NumberField label="Keyboard / touch offset" unit="ms" value={draft.calibrationMs.keyboard} onChange={(v) => set('calibrationMs', { ...draft.calibrationMs, keyboard: v })} />
          <NumberField label="MIDI offset" unit="ms" value={draft.calibrationMs.midi} onChange={(v) => set('calibrationMs', { ...draft.calibrationMs, midi: v })} />
          <p className="muted">Run this once before playing so your input latency is compensated.</p>
          <div className="buttons">
            <button onClick={onOpenCalibration}>Measure latency</button>
          </div>
        </section>
        <section className="settings-section">
          <h2>Reset</h2>
          <p className="muted">Puts every setting back to its default. Scores, patterns and songs are kept.</p>
          <div className="buttons">
            <button className="danger" disabled={saving} onClick={reset}>
              Reset settings
            </button>
          </div>
        </section>
      </div>

      {actions}
    </div>
  );
}
