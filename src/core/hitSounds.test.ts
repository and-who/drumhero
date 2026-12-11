import { describe, expect, it } from 'vitest';
import { hitSoundFor, normalizeSounds, padSound, setPadSound, type SoundConfig } from './hitSounds';
import { DEFAULT_SETTINGS } from './model';

const defaults: SoundConfig = DEFAULT_SETTINGS.sounds;

describe('hitSoundFor', () => {
  it('sounds like a snare without any assignment', () => {
    expect(hitSoundFor(defaults, 'keyboard', 'L')).toBe('snare1');
    expect(hitSoundFor(defaults, 'midi', null, 38)).toBe('snare1');
    expect(hitSoundFor(defaults, 'mic', null)).toBe('snare1');
  });

  it('picks the sound by key, pad and microphone', () => {
    const cfg: SoundConfig = { keyboardLeft: 'hihat', keyboardRight: 'kick', mic: 'tom', pads: [{ note: 36, sound: 'kick' }] };
    expect(hitSoundFor(cfg, 'keyboard', 'L')).toBe('hihat');
    expect(hitSoundFor(cfg, 'keyboard', 'R')).toBe('kick');
    expect(hitSoundFor(cfg, 'mic', null)).toBe('tom');
    expect(hitSoundFor(cfg, 'midi', 'L', 36)).toBe('kick');
    expect(hitSoundFor(cfg, 'midi', 'L', 38)).toBe('snare1');
    expect(hitSoundFor(cfg, 'midi', null)).toBe('snare1');
  });
});

describe('setPadSound', () => {
  it('keeps one sorted entry per pad and drops entries set back to the default', () => {
    let cfg = setPadSound(defaults, 42, 'hihat');
    cfg = setPadSound(cfg, 36, 'kick');
    cfg = setPadSound(cfg, 42, 'snare2');
    expect(cfg.pads).toEqual([
      { note: 36, sound: 'kick' },
      { note: 42, sound: 'snare2' },
    ]);
    cfg = setPadSound(cfg, 36, 'snare1');
    expect(cfg.pads).toEqual([{ note: 42, sound: 'snare2' }]);
    expect(padSound(cfg, 36)).toBe('snare1');
  });
});

describe('normalizeSounds', () => {
  it('fills in defaults for missing settings', () => {
    expect(normalizeSounds(undefined)).toEqual(defaults);
  });

  it('keeps valid entries and drops unknown sounds and notes', () => {
    const cfg = normalizeSounds({
      keyboardLeft: 'kick',
      keyboardRight: 'cowbell',
      pads: [{ note: 50, sound: 'tom' }, { note: 200, sound: 'tom' }, { note: 38, sound: 'nope' }, null],
    });
    expect(cfg).toEqual({ keyboardLeft: 'kick', keyboardRight: 'snare1', mic: 'snare1', pads: [{ note: 50, sound: 'tom' }] });
  });
});
