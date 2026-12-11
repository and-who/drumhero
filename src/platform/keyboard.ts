import type { InputAdapter, RawHit } from '../core/contracts';
import type { Hand } from '../core/model';

/** Listens on window keydown (capture phase, ignores key repeat), uses event.timeStamp. */
export class KeyboardAdapter implements InputAdapter {
  readonly kind = 'keyboard' as const;
  readonly handAware = true;
  private onKey: ((e: KeyboardEvent) => void) | null = null;

  constructor(private readonly keys: { left: string; right: string }) {}

  async start(onHit: (hit: RawHit) => void): Promise<void> {
    this.stop();
    this.onKey = (e) => {
      const hand: Hand | null =
        e.code === this.keys.left ? 'L' : e.code === this.keys.right ? 'R' : null;
      if (!hand || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (e.repeat) return;
      onHit({ hand, perfTimeMs: e.timeStamp, velocity: null });
    };
    window.addEventListener('keydown', this.onKey, { capture: true });
  }

  stop(): void {
    if (this.onKey) window.removeEventListener('keydown', this.onKey, { capture: true });
    this.onKey = null;
  }
}
