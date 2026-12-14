// Volume sliders: all four in a row for the game overlay, or a menu for the header. Changes apply immediately.
import type { Settings } from '../core/model';

type Volumes = Settings['volumes'];

interface Channel {
  key: keyof Volumes;
  label: string;
  title: string;
}

const CHANNELS: Channel[] = [
  { key: 'master', label: 'Master', title: 'Master volume' },
  { key: 'hit', label: 'Hits', title: 'Hit sound volume (keyboard and MIDI)' },
  { key: 'click', label: 'Click', title: 'Metronome volume' },
  { key: 'preview', label: 'Preview', title: 'Preview volume: plays every note when it is due (0 = off)' },
];

interface Props {
  volumes: Volumes;
  onChange: (v: Volumes) => void;
}

function VolumeSlider({ channel: c, label = c.label, volumes, onChange }: Props & { channel: Channel; label?: string }) {
  return (
    <label className="volume-control" title={`${c.title}: ${Math.round(volumes[c.key] * 100)} %`}>
      <span>{label}</span>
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
  );
}

export function VolumeControls(props: Props) {
  return (
    <div className="volume-controls" role="group" aria-label="Volume">
      {CHANNELS.map((c) => (
        <VolumeSlider key={c.key} channel={c} {...props} />
      ))}
    </div>
  );
}

/**
 * Header variant: only the master slider takes room; the other channels drop down below it while the
 * pointer is over it or one of its sliders has focus (clicked, dragged or tabbed to).
 */
export function VolumeMenu(props: Props) {
  const [master, ...channels] = CHANNELS;
  return (
    <div className="volume-menu" role="group" aria-label="Volume">
      <VolumeSlider channel={master} label="Volumes" {...props} />
      <div className="volume-menu-panel">
        {channels.map((c) => (
          <VolumeSlider key={c.key} channel={c} {...props} />
        ))}
      </div>
    </div>
  );
}
