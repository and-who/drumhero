// Challenge mode: the run moves on to the next pattern (stage) and then to a higher tempo while the
// player holds a good accuracy; otherwise it stays on the level. Bars are planned one by one
// while playing; a planned bar never changes. Every change of stage is led in by a solo bar.
// Pure TypeScript: no React, no browser APIs.
import { soloPattern } from './composedSong';
import { SOLO_PART_ID, type BarPlan, type ChallengeResult, type ChallengeSettings, type Pattern } from './model';
import { beatsPerBar } from './patternEditor';

export const CHALLENGE_MIN_BPM = 20;
export const CHALLENGE_MAX_BPM = 300;
/** A level change starts at least this many bars after the bar that decided it, so it can be announced. */
export const ANNOUNCE_BARS = 2;
/** Level up from a mean 90 % accuracy over 4 bars; the tempo rises 5 BPM per level. */
export const CHALLENGE_SETTINGS: ChallengeSettings = { upAccuracy: 90, holdBars: 4, stepBpm: 5 };

const EPS = 1e-6;

/**
 * The stages of a challenge: one per part of a composed song (in song order, repeats and solos left
 * out; the challenge adds its own solos), otherwise the pattern itself. A part's stage has the id of
 * the part's pattern, so what the player passes in a song also counts for that pattern.
 */
export function challengeStages(pattern: Pattern): Pattern[] {
  const sections = pattern.sections;
  if (!sections) return [pattern];
  const stages: Pattern[] = [];
  sections.forEach((s, i) => {
    if (s.repeat !== 0 || s.patternId === SOLO_PART_ID) return;
    const end = sections[i + 1]?.at ?? pattern.lengthBeats;
    stages.push({
      formatVersion: 1,
      id: s.patternId ?? `${pattern.id}#${stages.length}`,
      name: s.name,
      timeSignature: pattern.timeSignature,
      lengthBeats: end - s.at,
      subdivision: pattern.subdivision,
      notes: pattern.notes.filter((n) => n.at >= s.at - EPS && n.at < end - EPS).map((n) => ({ ...n, at: n.at - s.at })),
    });
  });
  return stages;
}

/** Bars of one pattern cycle; 1 for patterns that do not fill whole bars (they may change at any bar). */
function cycleBars(pattern: Pattern): number {
  const bars = pattern.lengthBeats / beatsPerBar(pattern.timeSignature);
  return Math.abs(bars - Math.round(bars)) < EPS && bars >= 1 ? Math.round(bars) : 1;
}

const clampBpm = (bpm: number) => Math.max(CHALLENGE_MIN_BPM, Math.min(CHALLENGE_MAX_BPM, bpm));

interface Level {
  stage: number;
  bpm: number;
}

/** A level the player passed: they held the accuracy on it, which moves the challenge up. */
export interface ChallengePass extends Level {
  /** The stage's pattern. */
  pattern: Pattern;
}

export class Challenge {
  private readonly stages: readonly Pattern[];
  private startBpm: number;
  private readonly settings: ChallengeSettings;
  private readonly bars: BarPlan[] = [];
  /** Accuracies of the bars played on the current level since it started (rests left out). */
  private window: number[] = [];
  /** Level decided but not planned yet, and the first bar it may start at. */
  private next: (Level & { from: number }) | null = null;
  /** Highest level passed. */
  private best: Level | null = null;
  /** Highest tempo each stage pattern was passed at, by pattern id. */
  private readonly patternBest = new Map<string, number>();

  constructor(stages: readonly Pattern[], startBpm: number, settings: ChallengeSettings) {
    if (stages.length === 0) throw new Error('A challenge needs at least one stage');
    this.stages = stages;
    this.startBpm = clampBpm(startBpm);
    this.settings = settings;
  }

  /** What bar `bar` plays; plans every bar up to it. */
  plan(bar: number): BarPlan {
    const b = Math.max(0, Math.floor(bar));
    while (this.bars.length <= b) this.bars.push(this.planNext(this.bars.length));
    return this.bars[b];
  }

  /**
   * Manual tempo change: the current level (or the one already decided) `delta` BPM faster, from the
   * first bar not planned yet (at the end of a pattern cycle). Returns the new tempo.
   */
  shiftTempo(delta: number): number {
    const level = this.next ?? this.bars[this.bars.length - 1];
    if (!level) {
      this.startBpm = clampBpm(this.startBpm + delta);
      return this.startBpm;
    }
    const bpm = clampBpm(level.bpm + delta);
    this.next = { stage: level.stage, bpm, from: Math.max(this.next?.from ?? 0, this.bars.length) };
    // The accuracy counts from the new tempo on.
    this.window = [];
    return bpm;
  }

  get plannedBars(): number {
    return this.bars.length;
  }

  get stageCount(): number {
    return this.stages.length;
  }

  /**
   * Reports a bar played to its end, in playing order; accuracy null = the bar had no notes.
   * Returns the level if this bar passed it (the accuracy was held), otherwise null. At the top
   * there is no level to move up to, but holding the accuracy still passes the level.
   */
  barPlayed(bar: number, accuracy: number | null): ChallengePass | null {
    const played = this.bars[bar];
    if (!played) return null;
    // A decided change is announced first; bars of an older level (e.g. replayed after a jump) don't count.
    const current = this.bars[this.bars.length - 1];
    if (this.next || accuracy === null || played.stage !== current.stage || played.bpm !== current.bpm) return null;

    const { holdBars, upAccuracy } = this.settings;
    this.window = [...this.window, accuracy].slice(-Math.max(1, holdBars));
    if (this.window.length < holdBars) return null;
    const mean = this.window.reduce((a, b) => a + b, 0) / this.window.length;
    if (mean < upAccuracy) return null;
    this.window = [];
    const level = this.levelUp(current);
    if (level) this.next = { ...level, from: bar + 1 + ANNOUNCE_BARS };
    return this.pass(current);
  }

  /** Highest level passed so far (by tempo, then stage); null before the first one is passed. */
  result(): ChallengeResult | null {
    const best = this.best;
    if (!best) return null;
    const patterns = [...this.patternBest].map(([patternId, maxBpm]) => ({ patternId, maxBpm }));
    return { stages: this.stages.length, maxStage: best.stage, maxBpm: best.bpm, patterns };
  }

  private pass(level: Level): ChallengePass {
    const best = this.best;
    if (!best || level.bpm > best.bpm || (level.bpm === best.bpm && level.stage > best.stage)) {
      this.best = { stage: level.stage, bpm: level.bpm };
    }
    const pattern = this.stages[level.stage];
    this.patternBest.set(pattern.id, Math.max(this.patternBest.get(pattern.id) ?? 0, level.bpm));
    return { stage: level.stage, bpm: level.bpm, pattern };
  }

  private planNext(bar: number): BarPlan {
    const prev = this.bars[bar - 1];
    if (!prev) return this.barPlan({ stage: 0, bpm: this.startBpm }, 0);
    const next = this.next;
    // Changes wait for the end of a pattern cycle (a two-bar pattern is played to its end).
    if (next && bar >= next.from && (bar - prev.startBar) % cycleBars(prev.pattern) === 0) {
      // A new stage is led in by one solo bar on the old level; the new level follows right after it.
      if (next.stage !== prev.stage && prev.pattern.id !== SOLO_PART_ID) return this.soloBar(prev, bar);
      this.next = null;
      return this.barPlan(next, next.stage === prev.stage ? prev.startBar : bar);
    }
    return prev;
  }

  /** A solo bar after `prev`: nothing to play or judge, so nothing is passed on it. */
  private soloBar(prev: BarPlan, bar: number): BarPlan {
    const pattern = soloPattern(prev.pattern.timeSignature);
    return { pattern, stage: prev.stage, bpm: prev.bpm, startBar: bar, name: pattern.name };
  }

  private barPlan(level: Level, startBar: number): BarPlan {
    const pattern = this.stages[level.stage];
    return { pattern, stage: level.stage, bpm: level.bpm, startBar, name: this.stages.length > 1 ? pattern.name : null };
  }

  /** Next stage at the same tempo; after the last stage the first one, faster. Null at the top. */
  private levelUp(cur: Level): Level | null {
    if (cur.stage < this.stages.length - 1) return { stage: cur.stage + 1, bpm: cur.bpm };
    if (cur.bpm >= CHALLENGE_MAX_BPM) return null;
    return { stage: 0, bpm: clampBpm(cur.bpm + this.settings.stepBpm) };
  }
}
