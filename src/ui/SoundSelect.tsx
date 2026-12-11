// Picker for a stroke sound. Choosing a sound plays it once so it can be heard right away.
import { HIT_SOUNDS } from '../core/hitSounds';
import type { HitSound } from '../core/model';
import type { AudioEngine } from '../platform/audio';

interface Props {
  value: HitSound;
  label: string;
  audio: AudioEngine;
  onChange: (sound: HitSound) => void;
}

export function SoundSelect({ value, label, audio, onChange }: Props) {
  return (
    <select
      className="sound-select"
      aria-label={label}
      value={value}
      onChange={(e) => {
        const sound = e.target.value as HitSound;
        onChange(sound);
        // The change is a user gesture, so the audio context may start here.
        audio.resume().then(
          () => audio.playHit(true, sound),
          () => {},
        );
      }}
    >
      {HIT_SOUNDS.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}
