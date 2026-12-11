import type { InputAdapter, RawHit } from '../core/contracts';
import type { Hand } from '../core/model';

/** Attribute that marks a touch pad element; its value is the hand ('L' or 'R'). */
export const TOUCH_HAND_ATTR = 'data-touch-hand';

/**
 * Listens on window pointerdown (capture phase) for presses on touch pads, i.e. elements carrying
 * TOUCH_HAND_ATTR. Every finger fires its own pointerdown, so both hands can hit at once. Uses event.timeStamp.
 */
export class TouchAdapter implements InputAdapter {
  readonly kind = 'touch' as const;
  readonly handAware = true;
  private onDown: ((e: PointerEvent) => void) | null = null;

  async start(onHit: (hit: RawHit) => void): Promise<void> {
    this.stop();
    this.onDown = (e) => {
      const pad = e.target instanceof Element ? e.target.closest(`[${TOUCH_HAND_ATTR}]`) : null;
      const value = pad?.getAttribute(TOUCH_HAND_ATTR);
      const hand: Hand | null = value === 'L' || value === 'R' ? value : null;
      if (!hand) return;
      e.preventDefault();
      onHit({ hand, perfTimeMs: e.timeStamp, velocity: null });
    };
    window.addEventListener('pointerdown', this.onDown, { capture: true });
  }

  stop(): void {
    if (this.onDown) window.removeEventListener('pointerdown', this.onDown, { capture: true });
    this.onDown = null;
  }
}
