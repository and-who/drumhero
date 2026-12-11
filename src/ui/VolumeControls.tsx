// Compact volume sliders for the header and the game overlay. Changes apply immediately.
import type { Settings } from '../core/model';

type Volumes = Settings['volumes'];

const CHANNELS: Array<{ key: keyof Volumes; label: string; title: string }> = [
  { key: 'master', label: 'Master', title: 'Master volume' },
  { key: 'music', label: 'Song', title: 'Song (MP3) volume' },
  { key: 'hit', label: 'Hits', title: 'Hit sound volume (keyboard and MIDI)' },
  { key: 'click', label: 'Click', title: 'Metronome volume' },
  { key: 'preview', label: 'Preview', title: 'Preview volume: plays every note when it is due (0 = off)' },
];

export function VolumeControls({ volumes, onChange }: { volumes: Volumes; onChange: (v: Volumes) => void }) {
  return (
    <div className="volume-controls" role="group" aria-label="Volume">
      {CHANNELS.map((c) => (
        <label key={c.key} className="volume-control" title={`${c.title}: ${Math.round(volumes[c.key] * 100)} %`}>
          <span>{c.label}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volumes[c.key]}
            aria-label={c.title}
            onChange={(e) => onChange({ ...volumes, [c.key]: Number(e.target.value) })}
          />
        </label>
      ))}
    </div>
  );
}
