import type { InputAdapter, RawHit } from '../core/contracts';
import { isHandAware, padHand, type MidiConfig } from '../core/midiPads';

export function isMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

let accessPromise: Promise<MIDIAccess> | null = null;

/** Cached MIDIAccess; a failed request is not cached so the user can retry. */
function getAccess(): Promise<MIDIAccess> {
  if (!isMidiSupported()) return Promise.reject(new Error('Web MIDI is not supported'));
  if (!accessPromise) {
    accessPromise = navigator.requestMIDIAccess({ sysex: false });
    accessPromise.catch(() => (accessPromise = null));
  }
  return accessPromise;
}

/** Lists available MIDI inputs (requests access on first call). */
export async function listMidiInputs(): Promise<Array<{ id: string; name: string }>> {
  const access = await getAccess();
  return [...access.inputs.values()].map((i) => ({ id: i.id, name: i.name ?? i.id }));
}

/** Returns { note, velocity 0..1 } for note-on messages with velocity > 0, else null. */
function parseNoteOn(data: Uint8Array | null): { note: number; velocity: number } | null {
  if (!data || data.length < 3) return null;
  if ((data[0] & 0xf0) !== 0x90 || data[2] === 0) return null;
  return { note: data[1], velocity: data[2] / 127 };
}

/**
 * Subscribes to midimessage on all inputs (or only `inputId`), including inputs connected later.
 * Returns an unsubscribe function.
 */
function listen(
  access: MIDIAccess,
  inputId: string | null,
  handler: (e: MIDIMessageEvent) => void,
): () => void {
  const attached = new Set<MIDIInput>();
  const attach = () => {
    for (const input of access.inputs.values()) {
      if (attached.has(input) || (inputId !== null && input.id !== inputId)) continue;
      input.addEventListener('midimessage', handler);
      input.open().catch(() => {});
      attached.add(input);
    }
  };
  attach();
  access.addEventListener('statechange', attach);
  return () => {
    access.removeEventListener('statechange', attach);
    for (const input of attached) input.removeEventListener('midimessage', handler);
    attached.clear();
  };
}

/**
 * Note-on messages (velocity > 0), mapped to hands via core/midiPads (several pads per hand).
 * With no pads assigned every pad counts and handAware is false; otherwise unassigned pads are ignored.
 * inputId null = listen on all inputs. Uses MIDIMessageEvent.timeStamp.
 */
export class MidiAdapter implements InputAdapter {
  readonly kind = 'midi' as const;
  readonly handAware: boolean;
  private unlisten: (() => void) | null = null;
  private startId = 0;

  constructor(private readonly cfg: MidiConfig) {
    this.handAware = isHandAware(cfg);
  }

  async start(onHit: (hit: RawHit) => void): Promise<void> {
    this.stop();
    const id = ++this.startId;
    const access = await getAccess();
    if (id !== this.startId) return; // stop() was called meanwhile
    this.unlisten = listen(access, this.cfg.inputId, (e) => {
      const n = parseNoteOn(e.data);
      if (!n) return;
      const hand = padHand(this.cfg, n.note);
      if (hand === 'ignore') return;
      onHit({ hand: this.handAware ? hand : null, perfTimeMs: e.timeStamp, velocity: n.velocity, midiNote: n.note });
    });
  }

  stop(): void {
    this.startId++;
    this.unlisten?.();
    this.unlisten = null;
  }
}

/** A note-on seen by the pad monitor. */
export interface PadHit {
  note: number;
  /** Raw MIDI velocity 1..127. */
  velocity: number;
  inputName: string;
}

/**
 * Pad test / learn: reports every note-on on all inputs (or only `inputId`) until the returned
 * function is called.
 */
export async function monitorPads(inputId: string | null, onHit: (hit: PadHit) => void): Promise<() => void> {
  const access = await getAccess();
  return listen(access, inputId, (e) => {
    const n = parseNoteOn(e.data);
    if (!n) return;
    const input = e.currentTarget as MIDIInput | null;
    onHit({ note: n.note, velocity: e.data![2], inputName: input?.name ?? input?.id ?? 'MIDI' });
  });
}

/** Whether a MIDI device is attached; 'no-access' until the browser has granted MIDI access. */
export type MidiStatus =
  | { kind: 'unsupported' }
  | { kind: 'no-access' }
  | { kind: 'disconnected' }
  | { kind: 'connected'; names: string[] };

/**
 * Reports the MIDI status now and on every device or permission change, until the returned
 * function is called. Never prompts: access is only requested once it is already granted
 * (e.g. by a run or the pad screen).
 */
export function watchMidiStatus(onChange: (status: MidiStatus) => void): () => void {
  if (!isMidiSupported()) {
    onChange({ kind: 'unsupported' });
    return () => {};
  }
  let stopped = false;
  let access: MIDIAccess | null = null;
  let permission: PermissionStatus | null = null;

  const report = () => {
    if (stopped || !access) return;
    const names = [...access.inputs.values()].filter((i) => i.state === 'connected').map((i) => i.name ?? i.id);
    onChange(names.length > 0 ? { kind: 'connected', names } : { kind: 'disconnected' });
  };
  const attach = () => {
    if (access) return;
    getAccess().then(
      (a) => {
        if (stopped) return;
        access = a;
        a.addEventListener('statechange', report);
        report();
      },
      () => !stopped && onChange({ kind: 'no-access' }),
    );
  };
  const onPermission = () => {
    if (permission?.state === 'granted') attach();
    else if (!access) onChange({ kind: 'no-access' });
  };

  if (navigator.permissions) {
    navigator.permissions.query({ name: 'midi' as PermissionName }).then(
      (p) => {
        if (stopped) return;
        permission = p;
        p.addEventListener('change', onPermission);
        onPermission();
      },
      attach, // permission query unsupported: access may not need a prompt at all
    );
  } else {
    attach();
  }

  return () => {
    stopped = true;
    permission?.removeEventListener('change', onPermission);
    access?.removeEventListener('statechange', report);
  };
}
