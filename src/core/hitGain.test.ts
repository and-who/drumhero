import { describe, expect, it } from 'vitest';
import { DEFAULT_HIT_GAIN, MIN_HIT_GAIN, hitGain } from './hitGain';

describe('hitGain', () => {
  it('maps full velocity to full gain and zero to the floor', () => {
    expect(hitGain(1)).toBe(1);
    expect(hitGain(0)).toBe(MIN_HIT_GAIN);
  });

  it('rises continuously with velocity', () => {
    const gains = [0.1, 0.3, 0.5, 0.7, 0.9].map(hitGain);
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeGreaterThan(gains[i - 1]);
  });

  it('keeps soft strokes quieter than a linear curve', () => {
    expect(hitGain(0.5)).toBeLessThan(MIN_HIT_GAIN + (1 - MIN_HIT_GAIN) * 0.5);
  });

  it('clamps out-of-range velocities', () => {
    expect(hitGain(1.5)).toBe(1);
    expect(hitGain(-1)).toBe(MIN_HIT_GAIN);
  });

  it('uses a medium gain without velocity', () => {
    expect(hitGain(null)).toBe(DEFAULT_HIT_GAIN);
  });
});
