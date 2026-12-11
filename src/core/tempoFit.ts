import type { Judgement, ScheduledNote, TempoSummary } from './model';

/**
 * Tempo measurement independent of the pattern: every judged stroke is a pair (note time, offset).
 * A line through the offsets over time separates three things:
 * - the slope: the offsets grow when the player is slower than the click, shrink when faster (tempo),
 * - the intercept: a constant early/late offset (also latency) that does not change the tempo,
 * - the residuals: how evenly the strokes fall around the player's own tempo (jitter).
 */
export interface TimingPoint {
  /** Note time on the clock (s). */
  time: number;
  /** hit.time - note.time in ms. */
  offsetMs: number;
  /** Set tempo of the note. */
  bpm: number;
}

export interface TempoFit {
  /** Played tempo relative to the set tempo in % (positive = faster/rushing, negative = slower/dragging). */
  deviationPct: number;
  /** Offset of the fitted line at the newest point in ms (negative = early). */
  offsetMs: number;
  /** Standard deviation of the strokes around the fitted line in ms. */
  jitterMs: number;
  count: number;
}

/** A sample of the running tempo for the live graph. */
export interface TempoSample {
  time: number;
  deviationPct: number;
}

/** Running tempo during a run: the points of the window, the latest fit and the curve so far. */
export interface TempoTrack {
  points: TimingPoint[];
  current: TempoFit | null;
  curve: TempoSample[];
}

/** The running fit looks back this many beats (about two bars of 4/4). */
export const TEMPO_WINDOW_BEATS = 8;
/** A fit needs this many strokes spread over at least this many beats, or the slope is mostly noise. */
const MIN_POINTS = 6;
const MIN_SPAN_BEATS = 2;
/** Strokes farther from the line than this many standard deviations are dropped once (e.g. a hit matched to the wrong note). */
const OUTLIER_SIGMA = 2.5;
/** The live curve gets at most one sample per this many beats, and keeps this many. */
const CURVE_STEP_BEATS = 0.5;
const CURVE_MAX = 96;

/** The timing point of a judgement, or null if it has no stroke (miss without hit). */
export function timingPoint(j: Judgement, note: ScheduledNote | undefined): TimingPoint | null {
  if (j.offsetMs === null || !note) return null;
  return { time: note.time, offsetMs: j.offsetMs, bpm: note.bpm };
}

/**
 * Least-squares line through offset over time, refitted once without outliers. Null with too few
 * points or a too short span.
 */
export function fitTempo(points: readonly TimingPoint[]): TempoFit | null {
  const first = lineFit(points);
  if (!first) return null;
  const limit = OUTLIER_SIGMA * first.jitterMs;
  if (limit <= 0) return toFit(first, points);
  const kept = points.filter((p) => Math.abs(p.offsetMs - first.at(p.time)) <= limit);
  const second = kept.length < points.length ? lineFit(kept) : null;
  return second ? toFit(second, kept) : toFit(first, points);
}

export function emptyTempoTrack(): TempoTrack {
  return { points: [], current: null, curve: [] };
}

/** Adds a stroke, drops points that left the window and refits; samples the curve every half beat. */
export function updateTempoTrack(track: TempoTrack, p: TimingPoint): TempoTrack {
  const beatSec = 60 / p.bpm;
  const from = p.time - TEMPO_WINDOW_BEATS * beatSec;
  // A jump back (practice from an earlier bar) starts a new window.
  const points = [...track.points.filter((q) => q.time >= from && q.time <= p.time), p];
  const current = fitTempo(points);
  let curve = track.curve;
  const last = curve[curve.length - 1];
  if (current && (!last || p.time - last.time >= CURVE_STEP_BEATS * beatSec || p.time < last.time)) {
    curve = [...curve, { time: p.time, deviationPct: current.deviationPct }].slice(-CURVE_MAX);
  }
  return { points, current, curve };
}

/**
 * Running tempo over a whole run, one sample per stroke once the window holds enough strokes. Unlike
 * the live curve it is neither thinned out nor capped, for the result graph.
 */
export function tempoCurve(points: readonly TimingPoint[]): TempoSample[] {
  const sorted = [...points].sort((a, b) => a.time - b.time);
  const curve: TempoSample[] = [];
  let track = emptyTempoTrack();
  for (const p of sorted) {
    track = updateTempoTrack(track, p);
    if (track.current) curve.push({ time: p.time, deviationPct: track.current.deviationPct });
  }
  return curve;
}

/** Tempo of a whole run: the fit over all strokes plus the range of the running fit. Null without enough strokes. */
export function summarizeTempo(points: readonly TimingPoint[]): TempoSummary | null {
  const overall = fitTempo([...points].sort((a, b) => a.time - b.time));
  if (!overall) return null;
  const curve = tempoCurve(points);
  const devs = curve.map((s) => s.deviationPct);
  return {
    deviationPct: overall.deviationPct,
    offsetMs: overall.offsetMs,
    jitterMs: overall.jitterMs,
    count: overall.count,
    minDeviationPct: devs.length > 0 ? Math.min(...devs) : null,
    maxDeviationPct: devs.length > 0 ? Math.max(...devs) : null,
  };
}

interface Line {
  /** ms of offset per s of clock time. */
  slope: number;
  at: (time: number) => number;
  jitterMs: number;
}

function lineFit(points: readonly TimingPoint[]): Line | null {
  const n = points.length;
  if (n < MIN_POINTS) return null;
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const p of points) {
    tMin = Math.min(tMin, p.time);
    tMax = Math.max(tMax, p.time);
  }
  const beatSec = 60 / points[n - 1].bpm;
  if (tMax - tMin < MIN_SPAN_BEATS * beatSec) return null;
  // Centered on the mean time: clock times are large, the slope is tiny.
  const tMean = points.reduce((a, p) => a + p.time, 0) / n;
  const oMean = points.reduce((a, p) => a + p.offsetMs, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.time - tMean) ** 2;
    sxy += (p.time - tMean) * (p.offsetMs - oMean);
  }
  const slope = sxy / sxx;
  const at = (time: number) => oMean + slope * (time - tMean);
  const sse = points.reduce((a, p) => a + (p.offsetMs - at(p.time)) ** 2, 0);
  return { slope, at, jitterMs: Math.sqrt(sse / Math.max(1, n - 2)) };
}

function toFit(line: Line, points: readonly TimingPoint[]): TempoFit {
  const newest = points.reduce((a, p) => Math.max(a, p.time), -Infinity);
  // Strokes are (1 + slope/1000) times as far apart as the notes, so the tempo is the inverse.
  return {
    deviationPct: (1 / (1 + line.slope / 1000) - 1) * 100,
    offsetMs: line.at(newest),
    jitterMs: line.jitterMs,
    count: points.length,
  };
}
