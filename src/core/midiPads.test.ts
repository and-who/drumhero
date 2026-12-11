import { describe, expect, it } from 'vitest';
import { assignPad, isHandAware, migrateMidiSettings, padHand, type MidiConfig } from './midiPads';

const none: MidiConfig = { leftNotes: [], rightNotes: [], inputId: null };

describe('padHand', () => {
  it('accepts every pad without hands when nothing is assigned', () => {
    expect(padHand(none, 38)).toBeNull();
    expect(isHandAware(none)).toBe(false);
  });

  it('maps several pads per hand and ignores unassigned ones', () => {
    const cfg: MidiConfig = { leftNotes: [38, 40], rightNotes: [48, 50], inputId: null };
    expect([38, 40, 48, 50, 36].map((n) => padHand(cfg, n))).toEqual(['L', 'L', 'R', 'R', 'ignore']);
    expect(isHandAware(cfg)).toBe(true);
  });

  it('is not hand-aware with pads for one hand only', () => {
    expect(isHandAware({ ...none, leftNotes: [38] })).toBe(false);
  });
});

describe('assignPad', () => {
  it('moves a pad between hands and keeps lists sorted', () => {
    let cfg = assignPad(none, 50, 'L');
    cfg = assignPad(cfg, 38, 'L');
    expect(cfg.leftNotes).toEqual([38, 50]);
    cfg = assignPad(cfg, 50, 'R');
    expect(cfg).toMatchObject({ leftNotes: [38], rightNotes: [50] });
    cfg = assignPad(cfg, 38, null);
    expect(cfg).toMatchObject({ leftNotes: [], rightNotes: [50] });
  });
});

describe('migrateMidiSettings', () => {
  it('converts the single-pad format', () => {
    expect(migrateMidiSettings({ leftNote: 38, rightNote: 40, inputId: 'x' })).toEqual({
      leftNotes: [38],
      rightNotes: [40],
      inputId: 'x',
    });
    expect(migrateMidiSettings({ leftNote: 38, rightNote: null, inputId: null })).toMatchObject({ leftNotes: [38], rightNotes: [] });
  });

  it('drops a note that was used for both hands', () => {
    expect(migrateMidiSettings({ leftNote: 38, rightNote: 38, inputId: null })).toMatchObject({ leftNotes: [], rightNotes: [] });
  });

  it('keeps the new format, drops invalid lists and resolves overlaps (right wins)', () => {
    expect(migrateMidiSettings({ leftNotes: [38, 48], rightNotes: [48, 300], inputId: null })).toMatchObject({
      leftNotes: [38, 48],
      rightNotes: [],
    });
    expect(migrateMidiSettings({ leftNotes: [38, 48], rightNotes: [48], inputId: null })).toMatchObject({
      leftNotes: [38],
      rightNotes: [48],
    });
  });

  it('falls back to no assignment for garbage', () => {
    expect(migrateMidiSettings('nope')).toEqual(none);
  });
});
