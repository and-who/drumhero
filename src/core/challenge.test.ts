import { describe, expect, it } from 'vitest';
import { ANNOUNCE_BARS, CHALLENGE_MAX_BPM, Challenge, challengeStages } from './challenge';
import { buildSongPattern } from './composedSong';
import { SOLO_PART_ID, type ChallengeSettings, type Pattern } from './model';
import { RUDIMENTS } from './rudiments';

const byId = (id: string) => RUDIMENTS.find((p) => p.id === id) as Pattern;
const single = byId('single-stroke-roll');
const paradiddle = byId('single-paradiddle');
const whole = byId('whole-notes'); // two bars
const settings: ChallengeSettings = { upAccuracy: 90, holdBars: 2, stepBpm: 5 };

/** Plays bars in order from `from` with the given accuracies; returns the next bar. */
function play(c: Challenge, from: number, accuracies: Array<number | null>): number {
  accuracies.forEach((a, i) => {
    c.plan(from + i + 1); // the session plans ahead while a bar is playing
    c.barPlayed(from + i, a);
  });
  return from + accuracies.length;
}

const level = (c: Challenge, bar: number) => {
  const p = c.plan(bar);
  return [p.stage, p.bpm];
};

describe('challengeStages', () => {
  it('uses a plain pattern as the only stage', () => {
    expect(challengeStages(single)).toEqual([single]);
  });

  it('makes one stage per song part, without repeats', () => {
    const built = buildSongPattern(
      { id: 'composed-s', name: 'S', parts: [{ patternId: 'single-stroke-roll', repeats: 3 }, { patternId: 'single-paradiddle', repeats: 1 }] },
      (id) => RUDIMENTS.find((p) => p.id === id),
    );
    if (!built.ok) throw new Error('song');
    const stages = challengeStages(built.pattern);
    expect(stages.map((s) => [s.name, s.lengthBeats, s.notes.length])).toEqual([
      ['Single Stroke Roll', 4, 16],
      ['Single Paradiddle', 4, 16],
    ]);
    expect(stages[1].notes[0]).toMatchObject({ at: 0, hand: 'R', accent: true });
    expect(stages[1].sections).toBeUndefined();
  });
});

describe('Challenge', () => {
  it('starts with the first stage at the start tempo', () => {
    const c = new Challenge([single, paradiddle], 80, settings);
    expect(c.plan(0)).toMatchObject({ pattern: single, stage: 0, bpm: 80, startBar: 0, name: 'Single Stroke Roll' });
    expect(new Challenge([single], 80, settings).plan(0).name).toBeNull();
  });

  it('moves to the next stage after holding the accuracy, announced in advance', () => {
    const c = new Challenge([single, paradiddle], 80, settings);
    play(c, 0, [95, 92]); // decided after bar 1
    const first = 1 + 1 + ANNOUNCE_BARS;
    expect(level(c, first - 1)).toEqual([0, 80]);
    expect(c.plan(first)).toMatchObject({ stage: 1, bpm: 80, startBar: first, name: 'Single Paradiddle' });
  });

  it('starts over faster after the last stage, and speeds up directly with a single stage', () => {
    const c = new Challenge([single, paradiddle], 80, settings);
    let bar = play(c, 0, [95, 95]);
    bar = play(c, bar, [null, null, 100, 100]); // bars 2-3 still stage 0 (announced), then stage 1
    expect(level(c, bar - 1)).toEqual([1, 80]);
    bar = play(c, bar, [100, 100, 100]);
    expect(level(c, bar + ANNOUNCE_BARS)).toEqual([0, 85]);

    const one = new Challenge([single], 80, settings);
    play(one, 0, [95, 95]);
    expect(one.plan(4)).toMatchObject({ stage: 0, bpm: 85, startBar: 0 });
  });

  it('stays on the level, never slower, as long as the accuracy is not held', () => {
    const c = new Challenge([single, paradiddle], 80, settings);
    const bar = play(c, 0, [85, 10, 0, 0, 88, 60, 89]);
    expect(level(c, bar)).toEqual([0, 80]);
    play(c, bar, [95, 91]); // the last bars count
    expect(level(c, bar + 2 + ANNOUNCE_BARS)).toEqual([1, 80]);
  });

  it('ignores bars played while a change is pending and bars of an older level', () => {
    const c = new Challenge([single], 80, settings);
    play(c, 0, [95, 95]); // change to 85 BPM from bar 4
    play(c, 2, [10, 10]); // still 80 BPM: neither counted nor deciding anything
    expect(level(c, 4)).toEqual([0, 85]);
    c.barPlayed(1, 10); // replayed after a jump back
    play(c, 4, [95]);
    c.plan(20);
    expect(level(c, 20)).toEqual([0, 85]);
  });

  it('changes only at the end of a pattern cycle', () => {
    const c = new Challenge([whole], 80, settings);
    play(c, 0, [95, 95]); // earliest bar 4, which starts a cycle
    expect(level(c, 4)).toEqual([0, 85]);
    const d = new Challenge([whole], 80, settings);
    play(d, 0, [null, 95, 95]); // earliest bar 5, the cycle ends after bar 5
    expect(level(d, 5)).toEqual([0, 80]);
    expect(level(d, 6)).toEqual([0, 85]);
  });

  it('keeps the tempo within bounds', () => {
    const top = new Challenge([single], CHALLENGE_MAX_BPM, settings);
    play(top, 0, [100, 100]);
    expect(level(top, 10)).toEqual([0, CHALLENGE_MAX_BPM]);
    expect(new Challenge([single], 5, settings).plan(0).bpm).toBe(20);
  });

  it('reports the highest level passed, by tempo then stage, and the tempo per stage pattern', () => {
    const c = new Challenge([single, paradiddle], 80, settings);
    play(c, 0, [60]);
    expect(c.result()).toBeNull(); // played, not passed
    let bar = play(c, 1, [95, 95, null, null]); // stage 0 passed with bars 1-2
    expect(c.result()).toMatchObject({ stages: 2, maxStage: 0, maxBpm: 80 });
    bar = play(c, bar, [95, 95, null, null]); // stage 1 passed
    bar = play(c, bar, [100]); // stage 0 at 85 BPM, played only
    expect(c.result()).toEqual({
      stages: 2,
      maxStage: 1,
      maxBpm: 80,
      patterns: [
        { patternId: single.id, maxBpm: 80 },
        { patternId: paradiddle.id, maxBpm: 80 },
      ],
    });
    play(c, bar, [100]);
    expect(c.result()).toMatchObject({ maxStage: 0, maxBpm: 85, patterns: [{ maxBpm: 85 }, { maxBpm: 80 }] });
  });

  it('returns the level a bar passed', () => {
    const c = new Challenge([single, paradiddle], 80, settings);
    c.plan(1);
    expect(c.barPlayed(0, 95)).toBeNull();
    c.plan(2);
    expect(c.barPlayed(1, 95)).toEqual({ stage: 0, bpm: 80, pattern: single });
    c.plan(3);
    expect(c.barPlayed(2, 100)).toBeNull(); // the change is pending
  });

  it('passes the top level without moving up', () => {
    const top = new Challenge([single], CHALLENGE_MAX_BPM, settings);
    let bar = play(top, 0, [60, 60]);
    expect(top.result()).toBeNull();
    bar = play(top, bar, [100, 100]);
    expect(top.result()).toMatchObject({ maxBpm: CHALLENGE_MAX_BPM });
    top.plan(bar + 1);
    expect(top.barPlayed(bar, 100)).toBeNull(); // counting starts over
    expect(top.barPlayed(bar + 1, 100)).toMatchObject({ bpm: CHALLENGE_MAX_BPM });
  });

  it('gives the stages of a song the ids of their patterns', () => {
    const built = buildSongPattern(
      { id: 'composed-s', name: 'S', parts: [{ patternId: single.id, repeats: 2 }, { patternId: paradiddle.id, repeats: 1 }, { patternId: single.id, repeats: 1 }] },
      (id) => RUDIMENTS.find((p) => p.id === id),
    );
    if (!built.ok) throw new Error('song');
    expect(challengeStages(built.pattern).map((s) => s.id)).toEqual([single.id, paradiddle.id, single.id]);
  });
});

describe('Challenge.shiftTempo', () => {
  it('changes the start tempo before the first bar', () => {
    const c = new Challenge([single], 100, settings);
    expect(c.shiftTempo(-3)).toBe(97);
    expect(level(c, 0)).toEqual([0, 97]);
  });

  it('changes the level from the first bar not planned yet and restarts the accuracy window', () => {
    const c = new Challenge([single], 100, settings);
    let bar = play(c, 0, [95]); // bars 0..1 planned
    expect(c.shiftTempo(2)).toBe(102);
    expect(c.shiftTempo(1)).toBe(103);
    expect(level(c, 1)).toEqual([0, 100]);
    expect(level(c, 2)).toEqual([0, 103]);
    bar = play(c, bar, [95, 95]); // bar 1 at the old level does not count
    expect(c.result()).toBeNull();
    play(c, bar, [95]);
    expect(c.result()).toMatchObject({ maxBpm: 103 });
  });

  it('stays within the tempo limits', () => {
    const c = new Challenge([single], CHALLENGE_MAX_BPM, settings);
    expect(c.shiftTempo(5)).toBe(CHALLENGE_MAX_BPM);
  });
});

describe('solo stages', () => {
  const song = buildSongPattern(
    {
      id: 'composed-s',
      name: 'S',
      parts: [
        { patternId: 'single-stroke-roll', repeats: 1 },
        { patternId: SOLO_PART_ID, repeats: 1 },
        { patternId: 'single-paradiddle', repeats: 1 },
      ],
    },
    (id) => RUDIMENTS.find((p) => p.id === id),
  );
  if (!song.ok) throw new Error('song');
  const stages = challengeStages(song.pattern);

  it('makes a solo its own one-bar stage without notes', () => {
    expect(stages.map((s) => [s.id, s.name, s.lengthBeats, s.notes.length])).toEqual([
      ['single-stroke-roll', 'Single Stroke Roll', 4, 16],
      [SOLO_PART_ID, 'Solo', 4, 0],
      ['single-paradiddle', 'Single Paradiddle', 4, 16],
    ]);
  });

  it('moves on right after the solo bar, without passing it', () => {
    const c = new Challenge(stages, 80, settings);
    play(c, 0, [95, 92]); // stage 0 passed after bar 1
    const solo = 1 + 1 + ANNOUNCE_BARS;
    expect(c.plan(solo)).toMatchObject({ stage: 1, startBar: solo, name: 'Solo' });
    // The next level is already decided when the solo starts.
    expect(c.plan(solo + 1)).toMatchObject({ stage: 2, bpm: 80, startBar: solo + 1 });
    expect(c.barPlayed(solo, null)).toBeNull();
    expect(c.result()).toMatchObject({ maxStage: 0, maxBpm: 80, patterns: [{ patternId: 'single-stroke-roll', maxBpm: 80 }] });
  });

  it('moves on from a solo the challenge starts with', () => {
    const c = new Challenge([stages[1], stages[0]], 80, settings);
    expect(c.plan(0).stage).toBe(0);
    expect(c.plan(1)).toMatchObject({ stage: 1, bpm: 80, startBar: 1 });
  });

  it('goes faster after a solo that is the last stage', () => {
    const c = new Challenge([stages[0], stages[1]], 80, settings);
    play(c, 0, [95, 92]);
    const solo = 1 + 1 + ANNOUNCE_BARS;
    expect(c.plan(solo).stage).toBe(1);
    expect(c.plan(solo + 1)).toMatchObject({ stage: 0, bpm: 85 });
  });
});
