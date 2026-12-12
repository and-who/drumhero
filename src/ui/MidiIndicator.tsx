// Header indicator: "MIDI" in outline while no device is attached, filled with a ring once one is.
// Clicking it opens the MIDI pad settings.
import { useEffect, useState } from 'react';
import { watchMidiStatus, type MidiStatus } from '../platform/midi';

function describe(status: MidiStatus): string {
  switch (status.kind) {
    case 'unsupported':
      return 'Web MIDI is not supported in this browser (use Chrome or Edge)';
    case 'no-access':
      return 'MIDI access not granted yet';
    case 'disconnected':
      return 'No MIDI device connected';
    case 'connected':
      return `MIDI connected: ${status.names.join(', ')}`;
  }
}

export function MidiIndicator({ onOpen }: { onOpen: () => void }) {
  const [status, setStatus] = useState<MidiStatus>({ kind: 'no-access' });
  useEffect(() => watchMidiStatus(setStatus), []);
  const connected = status.kind === 'connected';
  const label = `${describe(status)} – open MIDI pad settings`;
  return (
    <button
      type="button"
      className={connected ? 'midi-indicator connected' : 'midi-indicator'}
      title={label}
      aria-label={label}
      onClick={onOpen}
    >
      <span className="midi-glyphs" data-label="MIDI">
        MIDI
      </span>
    </button>
  );
}
