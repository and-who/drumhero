import { useEffect, useState } from 'react';
import { CLICK_GRIDS, CLICK_GRID_LABEL } from '../core/clickGrid';
import { gmDrumName } from '../core/midiPads';
import type { ClickGrid, Settings } from '../core/model';
import { NAV_ACTIONS, NAV_LABEL, NAV_SYMBOL, isPadNavConfigured } from '../core/padNav';
import type { AudioEngine } from '../platform/audio';
import { isMidiSupported, listMidiInputs } from '../platform/midi';
import { saveSettings } from '../platform/storage';
import { MidiPadsView } from './MidiPadsView';
import { SoundSelect } from './SoundSelect';

interface Props {
  settings: Settings;
  /** For playing a stroke sound when it is chosen. */
  audio: AudioEngine;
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

export function SettingsView({ settings, audio, onSaved, onCancel }: Props) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [capturing, setCapturing] = useState<'left' | 'right' | null>(null);
  const [padsOpen, setPadsOpen] = useState(false);
  const [midiInputs, setMidiInputs] = useState<Array<{ id: string; name: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  const save = async () => {
    setSaving(true);
    setError(null);
    // Volumes are set live in the header, so keep their current values instead of the draft's.
    const next: Settings = { ...draft, volumes: settings.volumes };
    try {
      await saveSettings(next);
      onSaved(next);
    } catch (err) {
      setError(`Could not save: ${String(err)}`);
      setSaving(false);
    }
  };

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));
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
          sounds={draft.sounds}
          audio={audio}
          inputName={inputName}
          onChange={(midi) => setDraft((d) => ({ ...d, midi }))}
          onSoundsChange={(sounds) => setDraft((d) => ({ ...d, sounds }))}
          onPadNavChange={(padNav) => setDraft((d) => ({ ...d, padNav }))}
          onBack={() => setPadsOpen(false)}
        />
        {actions}
      </div>
    );
  }

  return (
    <div className="panel panel-wide">
      <h1>Settings</h1>
      <p className="muted">Input, sound, timing and tempo. Changes apply after saving. Keyboard and MIDI are always both active.</p>

      <div className="settings-grid">
        <section className="settings-section">
          <h2>Keyboard</h2>
          {(['left', 'right'] as const).map((side) => {
            const soundKey = side === 'left' ? 'keyboardLeft' : 'keyboardRight';
            const label = side === 'left' ? 'Left hand' : 'Right hand';
            return (
              <div className="field" key={side}>
                <span>{label}</span>
                <span className="inline">
                  <button onClick={() => setCapturing(side)}>
                    {capturing === side ? 'Press a key… (Esc cancels)' : draft.keys[side]}
                  </button>
                  <SoundSelect
                    value={draft.sounds[soundKey]}
                    label={`Sound of the ${label.toLowerCase()} key`}
                    audio={audio}
                    onChange={(sound) => set('sounds', { ...draft.sounds, [soundKey]: sound })}
                  />
                </span>
              </div>
            );
          })}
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
                <button onClick={() => setPadsOpen(true)}>Test &amp; assign pads</button>
              </div>
            </>
          )}
        </section>
        <section className="settings-section">
          <h2>Sound</h2>
          <p className="muted">
            Volumes are set in the header bar. Each key and MIDI pad plays its own stroke sound (set next to
            the keys and under “Test &amp; assign pads”). Turn up “Preview” to hear every note when it is due.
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
          <NumberField label="Perfect" unit="± ms" min={1} value={draft.windows.perfectMs} onChange={(v) => set('windows', { ...draft.windows, perfectMs: v })} />
          <NumberField label="Good" unit="± ms" min={1} value={draft.windows.goodMs} onChange={(v) => set('windows', { ...draft.windows, goodMs: v })} />
          <NumberField label="Miss (ignore beyond)" unit="± ms" min={1} value={draft.windows.missMs} onChange={(v) => set('windows', { ...draft.windows, missMs: v })} />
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
          <h2>Calibration</h2>
          <NumberField label="Keyboard offset" unit="ms" value={draft.calibrationMs.keyboard} onChange={(v) => set('calibrationMs', { ...draft.calibrationMs, keyboard: v })} />
          <NumberField label="MIDI offset" unit="ms" value={draft.calibrationMs.midi} onChange={(v) => set('calibrationMs', { ...draft.calibrationMs, midi: v })} />
        </section>
      </div>

      {actions}
    </div>
  );
}
