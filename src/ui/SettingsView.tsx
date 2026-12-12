import { useEffect, useState } from 'react';
import { CLICK_GRIDS, CLICK_GRID_LABEL } from '../core/clickGrid';
import { gmDrumName } from '../core/midiPads';
import { DEFAULT_SETTINGS, type ClickGrid, type Settings } from '../core/model';
import { NAV_ACTIONS, NAV_LABEL, NAV_SYMBOL, isPadNavConfigured } from '../core/padNav';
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

/** Label with an optional explanation below it. */
function FieldLabel(props: { label: string; hint?: string }) {
  return (
    <span className="field-label">
      {props.label}
      {props.hint && <small className="field-hint">{props.hint}</small>}
    </span>
  );
}

function NumberField(props: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  return (
    <label className="field">
      <FieldLabel label={props.label} hint={props.hint} />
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
      'Reset all settings to their defaults? Keys, MIDI pads, navigation pads, volumes, display and calibration are reset. Your scores, patterns and songs stay.',
      { confirmLabel: 'Reset', danger: true },
    );
    if (ok) await store({ ...structuredClone(DEFAULT_SETTINGS), profile: settings.profile });
  };

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));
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
      <p className="muted">
        Changes apply after saving. Keyboard, MIDI and touch always work side by side. Volumes and the difficulty
        profile are in the header bar.
      </p>

      <div className="settings-grid">
        <div className="settings-column">
          <section className="settings-section settings-top">
            <h2>MIDI</h2>
            {!midiOk ? (
              <p className="muted">Web MIDI is not supported in this browser. Use Chrome or Edge for a drum kit or pad.</p>
            ) : (
              <>
                <div className="field">
                  <FieldLabel label="Input device" hint="Only strokes from this device count. “All inputs” listens to every connected device." />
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
                  <FieldLabel label="Left hand pads" />
                  <span className="muted">{padList(draft.midi.leftNotes)}</span>
                </div>
                <div className="field">
                  <FieldLabel label="Right hand pads" />
                  <span className="muted">{padList(draft.midi.rightNotes)}</span>
                </div>
                <div className="field field-top">
                  <FieldLabel label="Menu navigation" hint="Pads that move through menus outside of a run." />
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
                    <span className="muted">Not set up</span>
                  )}
                </div>
                <div className="buttons">
                  <button onClick={onOpenPads}>Test &amp; assign pads</button>
                </div>
              </>
            )}
          </section>
          <section className="settings-section">
            <h2>Keyboard</h2>
            {(['left', 'right'] as const).map((side) => (
              <div className="field" key={side}>
                <FieldLabel label={side === 'left' ? 'Left hand key' : 'Right hand key'} />
                <button onClick={() => setCapturing(side)}>
                  {capturing === side ? 'Press a key… (Esc cancels)' : draft.keys[side]}
                </button>
              </div>
            ))}
          </section>
          <section className="settings-section">
            <h2>Display</h2>
            <NumberField
              label="Note look-ahead"
              hint="How many seconds before it is due a note appears. More = notes move slower and you can read further ahead."
              unit="s"
              min={0.5}
              max={10}
              step={0.1}
              value={draft.leadTimeSec}
              onChange={(v) => set('leadTimeSec', v)}
            />
            <label className="field check">
              <input type="checkbox" checked={draft.comboMode} onChange={(e) => set('comboMode', e.target.checked)} />
              <FieldLabel label="Combo mode" hint="Perfect strokes in a row build a combo that makes the screen pulse." />
            </label>
          </section>
        </div>
        <div className="settings-column">
          <section className="settings-section settings-top">
            <h2>Metronome</h2>
            <label className="field">
              <FieldLabel label="Click on" hint="Which notes of the bar the metronome clicks on." />
              <select value={draft.clickGrid} onChange={(e) => set('clickGrid', e.target.value as ClickGrid)}>
                {CLICK_GRIDS.map((g) => (
                  <option key={g} value={g}>
                    {CLICK_GRID_LABEL[g]}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted small">
              The stroke sound comes with the theme (top right). Turn up “Preview” in the header to hear every note when
              it is due.
            </p>
          </section>
          <section className="settings-section">
            <h2>Latency calibration</h2>
            <p className="muted small">
              Compensates the delay between your stroke and the game. Measure it once per setup; the values are filled in
              for you.
            </p>
            <div className="buttons">
              <button onClick={onOpenCalibration}>Measure latency</button>
            </div>
            <NumberField label="Keyboard / touch" hint="Subtracted from the time of every key press and tap." unit="ms" value={draft.calibrationMs.keyboard} onChange={(v) => set('calibrationMs', { ...draft.calibrationMs, keyboard: v })} />
            <NumberField label="MIDI" hint="Subtracted from the time of every pad stroke." unit="ms" value={draft.calibrationMs.midi} onChange={(v) => set('calibrationMs', { ...draft.calibrationMs, midi: v })} />
          </section>
          <section className="settings-section">
            <h2>Reset</h2>
            <p className="muted small">Puts every setting back to its default. Scores, patterns and songs are kept.</p>
            <div className="buttons">
              <button className="danger" disabled={saving} onClick={reset}>
                Reset settings
              </button>
            </div>
          </section>
        </div>
      </div>

      {actions}
    </div>
  );
}
