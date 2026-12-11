// Song analysis: turns decoded audio into a playable song level.
// Pure TypeScript: no React, no browser APIs. Input is mono PCM, output is a Pattern on a fitted beat grid.
//
// Pipeline:
//   1. onsetEnvelope: spectral flux (log magnitude, band-weighted towards kick and snare/hi-hat).
//   2. pickOnsets:    adaptive-threshold peak picking on the envelope.
//   3. estimateTempo: autocorrelation of the envelope, weighted towards common tempi.
//   4. fitGrid:       least-squares fit of a 16th-note grid to the onsets (accurate tempo, no drift).
//   5. buildSongPattern: quantized notes, alternating sticking, accents from onset strength.
import type { Hand, Pattern, PatternNote } from './model';

export const SONG_ID_PREFIX = 'song-';

/** Grid steps per beat used for songs (16th notes). */
export const SONG_SUBDIVISION = 4;
const BEATS_PER_BAR = 4;

const FRAME_SIZE = 1024;
const HOP_SIZE = 256;
const MIN_BPM = 60;
const MAX_BPM = 200;
/** Tempo prior: log-normal weight centered here (most popular music sits around it). */
const PRIOR_BPM = 120;
const PRIOR_OCTAVE_WIDTH = 1;
/** Onsets closer than this are merged (flams in the audio are not separate notes). */
const MIN_ONSET_GAP_SEC = 0.06;
/** Initial window of the grid fit; it doubles until it covers the whole song. */
const FIT_WINDOW_SEC = 8;
/**
 * An onset is an accent if it is this much louder than the median one (works for sparse drum tracks)
 * or its onset strength stands out this much (works in a full mix, where loudness barely changes).
 */
const ACCENT_LOUDNESS_RATIO = 1.4;
const ACCENT_STRENGTH_RATIO = 1.7;

export interface OnsetEnvelope {
  /** Onset strength per frame, >= 0. */
  values: Float32Array;
  /** RMS amplitude per frame (loudness, for accents). */
  energy: Float32Array;
  /** Seconds per frame. */
  hopSec: number;
  /** Time of frame 0's center relative to the audio start. */
  offsetSec: number;
}

export interface Onset {
  time: number;
  /** Onset strength relative to the strongest onset, 0..1. */
  strength: number;
  /** Peak RMS amplitude right after the onset. */
  loudness: number;
}

export interface BeatGrid {
  bpm: number;
  /** Time of grid step 0 (some 16th position), in seconds. */
  phaseSec: number;
  /** Seconds per grid step (16th note). */
  stepSec: number;
}

export interface AnalysisOptions {
  /** 0..1, higher finds more (and weaker) onsets. Default 0.5. */
  sensitivity?: number;
  /** Overrides the detected tempo (e.g. after the player picked double/half time). */
  bpm?: number;
}

export interface SongAnalysis {
  bpm: number;
  /** Audio time (s) of pattern beat 0, the first downbeat at or before the first onset. */
  firstBeatSec: number;
  pattern: Pattern;
  onsetCount: number;
  bars: number;
}

/** Averages all channels into one and downsamples by an integer factor (box filter). */
export function mixDown(channels: readonly Float32Array[], factor = 1): Float32Array {
  const len = Math.floor((channels[0]?.length ?? 0) / factor);
  const out = new Float32Array(len);
  const scale = 1 / (channels.length * factor);
  for (const ch of channels) {
    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (let k = 0; k < factor; k++) sum += ch[i * factor + k];
      out[i] += sum * scale;
    }
  }
  return out;
}

/** In-place radix-2 FFT. `re.length` must be a power of two. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const ang = (-2 * Math.PI) / size;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let start = 0; start < n; start += size) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/**
 * Drum-weighted spectral flux. Kick (< 150 Hz) and snare/hi-hat (> 2 kHz) bands count fully,
 * the mid range where vocals and most instruments live counts less.
 */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): OnsetEnvelope {
  const frames = Math.max(0, Math.floor((samples.length - FRAME_SIZE) / HOP_SIZE) + 1);
  const bins = FRAME_SIZE / 2;
  const window = new Float64Array(FRAME_SIZE);
  for (let i = 0; i < FRAME_SIZE; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME_SIZE);
  const weights = new Float64Array(bins);
  for (let b = 0; b < bins; b++) {
    const hz = (b * sampleRate) / FRAME_SIZE;
    weights[b] = hz < 30 ? 0 : hz < 150 ? 1 : hz < 2000 ? 0.4 : 1;
  }

  const values = new Float32Array(frames);
  const energy = new Float32Array(frames);
  const re = new Float64Array(FRAME_SIZE);
  const im = new Float64Array(FRAME_SIZE);
  let prev = new Float64Array(bins);
  let cur = new Float64Array(bins);
  for (let f = 0; f < frames; f++) {
    const start = f * HOP_SIZE;
    let sq = 0;
    for (let i = 0; i < FRAME_SIZE; i++) {
      const x = samples[start + i];
      sq += x * x;
      re[i] = x * window[i];
      im[i] = 0;
    }
    energy[f] = Math.sqrt(sq / FRAME_SIZE);
    fft(re, im);
    let flux = 0;
    for (let b = 0; b < bins; b++) {
      cur[b] = Math.log1p(100 * Math.hypot(re[b], im[b]));
      const d = cur[b] - prev[b];
      if (d > 0) flux += d * weights[b];
    }
    values[f] = f === 0 ? 0 : flux;
    [prev, cur] = [cur, prev];
  }
  return { values, energy, hopSec: HOP_SIZE / sampleRate, offsetSec: FRAME_SIZE / 2 / sampleRate };
}

/** Peak picking: local maxima above a moving mean + a sensitivity-dependent margin. */
export function pickOnsets(env: OnsetEnvelope, sensitivity = 0.5): Onset[] {
  const v = env.values;
  const n = v.length;
  if (n === 0) return [];
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, v[i]);
  if (max <= 0) return [];

  const localRadius = Math.max(1, Math.round(0.03 / env.hopSec));
  const meanRadius = Math.max(1, Math.round(0.1 / env.hopSec));
  const minGap = Math.max(1, Math.round(MIN_ONSET_GAP_SEC / env.hopSec));
  const s = Math.min(1, Math.max(0, sensitivity));
  // sensitivity 0 → margin 0.25·max, 1 → 0.01·max
  const margin = max * (0.25 * Math.pow(0.04, s));

  // Prefix sums for the moving mean.
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + v[i];

  const onsets: Onset[] = [];
  let last = -Infinity;
  for (let i = 1; i < n - 1; i++) {
    const x = v[i];
    let isPeak = true;
    for (let k = Math.max(0, i - localRadius); k <= Math.min(n - 1, i + localRadius) && isPeak; k++) {
      if (v[k] > x || (v[k] === x && k < i)) isPeak = false;
    }
    if (!isPeak) continue;
    const lo = Math.max(0, i - meanRadius);
    const hi = Math.min(n, i + meanRadius + 1);
    const mean = (prefix[hi] - prefix[lo]) / (hi - lo);
    if (x < mean + margin) continue;
    // Parabolic interpolation refines the peak position below the hop size.
    const a = v[i - 1];
    const c = v[i + 1];
    const denom = a - 2 * x + c;
    const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    const time = env.offsetSec + (i + shift) * env.hopSec;
    let loudness = 0;
    for (let k = i; k <= Math.min(n - 1, i + 2 * localRadius); k++) loudness = Math.max(loudness, env.energy[k]);
    const onset = { time, strength: x / max, loudness };
    if (i - last < minGap) {
      const prev = onsets[onsets.length - 1];
      if (prev && onset.strength > prev.strength) onsets[onsets.length - 1] = onset;
      continue;
    }
    onsets.push(onset);
    last = i;
  }
  return onsets;
}

/** Tempo from the autocorrelation of the onset envelope, refined to 0.01 BPM. */
export function estimateTempo(env: OnsetEnvelope): number {
  const v = env.values;
  const n = v.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += v[i];
  mean /= Math.max(1, n);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = v[i] - mean;

  // Fractional lags: linear interpolation of the shifted signal.
  const acf = (lag: number): number => {
    const l0 = Math.floor(lag);
    const frac = lag - l0;
    let sum = 0;
    for (let i = 0; i + l0 + 1 < n; i++) sum += x[i] * (x[i + l0] * (1 - frac) + x[i + l0 + 1] * frac);
    return sum / (n - l0);
  };
  const score = (bpm: number): number => {
    const lag = 60 / bpm / env.hopSec;
    // Rewarding the half-beat and double-beat lags too makes the estimate robust against syncopation.
    const s = acf(lag) + 0.5 * acf(lag * 2) + 0.25 * acf(lag / 2);
    const octaves = Math.log2(bpm / PRIOR_BPM) / PRIOR_OCTAVE_WIDTH;
    return s * Math.exp(-0.5 * octaves * octaves);
  };

  let best = PRIOR_BPM;
  let bestScore = -Infinity;
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
    const s = score(bpm);
    if (s > bestScore) {
      bestScore = s;
      best = bpm;
    }
  }
  for (let bpm = best - 0.5; bpm <= best + 0.5; bpm += 0.01) {
    const s = score(bpm);
    if (s > bestScore) {
      bestScore = s;
      best = bpm;
    }
  }
  return best;
}

/**
 * Fits a 16th-note grid to the onsets: a comb search finds the phase, then a least-squares line
 * through (grid index, onset time) corrects tempo and phase so the grid does not drift over a song.
 */
export function fitGrid(onsets: readonly Onset[], bpm: number): BeatGrid {
  let stepSec = 60 / bpm / SONG_SUBDIVISION;
  if (onsets.length === 0) return { bpm, phaseSec: 0, stepSec };
  const origin = onsets[0].time;
  const end = onsets[onsets.length - 1].time;

  // Phase search on the first window: maximize the strength-weighted closeness of onsets to the grid.
  let windowSec = FIT_WINDOW_SEC;
  const candidates = 48;
  let phaseSec = 0;
  let bestScore = -Infinity;
  for (let c = 0; c < candidates; c++) {
    const phase = (c / candidates) * stepSec;
    let score = 0;
    for (const o of onsets) {
      if (o.time > origin + windowSec) break;
      const r = (o.time - phase) / stepSec;
      score += o.strength * Math.cos(2 * Math.PI * (r - Math.round(r)));
    }
    if (score > bestScore) {
      bestScore = score;
      phaseSec = phase;
    }
  }

  // Robust linear fit over a growing window, so a small tempo error cannot drift a whole step
  // before it is corrected. Only onsets close to the current grid take part.
  for (let iter = 0; iter < 20; iter++) {
    const k0 = Math.round((origin - phaseSec) / stepSec);
    let sw = 0, sk = 0, st = 0, skk = 0, skt = 0;
    for (const o of onsets) {
      if (o.time > origin + windowSec) break;
      const k = Math.round((o.time - phaseSec) / stepSec);
      if (Math.abs(o.time - (phaseSec + k * stepSec)) > stepSec / 4) continue;
      const kk = k - k0;
      const t = o.time - origin;
      const w = o.strength;
      sw += w;
      sk += w * kk;
      st += w * t;
      skk += w * kk * kk;
      skt += w * kk * t;
    }
    const det = sw * skk - sk * sk;
    if (sw === 0 || det <= 1e-12) break;
    const slope = (sw * skt - sk * st) / det;
    const intercept = (st - slope * sk) / sw;
    // Reject fits that would change the tempo by more than 2 %: the tempo estimate was wrong instead.
    if (Math.abs(slope / stepSec - 1) > 0.02) break;
    stepSec = slope;
    phaseSec = origin + intercept - k0 * stepSec;
    if (origin + windowSec >= end) {
      if (iter > 0 && windowSec === Infinity) break;
      windowSec = Infinity; // one more pass over everything
    } else {
      windowSec *= 2;
    }
  }
  phaseSec -= Math.floor(phaseSec / stepSec) * stepSec;
  return { bpm: 60 / (stepSec * SONG_SUBDIVISION), phaseSec, stepSec };
}

/**
 * Alternating sticking (R L R L …) that restarts on R after a rest of at least one beat,
 * so every phrase leads with the right hand. Audio cannot tell hands apart; this is the most
 * neutral choice and easy to follow.
 */
export function assignHands(steps: readonly number[]): Hand[] {
  const hands: Hand[] = [];
  let prev = -Infinity;
  let next: Hand = 'R';
  for (const k of steps) {
    if (k - prev >= SONG_SUBDIVISION) next = 'R';
    hands.push(next);
    next = next === 'R' ? 'L' : 'R';
    prev = k;
  }
  return hands;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Returns a predicate that tells accented onsets apart, relative to the song's typical onset. */
function accentDetector(onsets: readonly Onset[]): (o: Onset) => boolean {
  if (onsets.length < 4) return () => false;
  const loudness = median(onsets.map((o) => o.loudness)) * ACCENT_LOUDNESS_RATIO;
  const strength = median(onsets.map((o) => o.strength)) * ACCENT_STRENGTH_RATIO;
  return (o) => o.loudness >= loudness || o.strength >= strength;
}

/** Quantizes onsets to the grid and builds a single-cycle pattern that spans the whole song. */
export function buildSongPattern(
  onsets: readonly Onset[],
  grid: BeatGrid,
  meta: { id: string; name: string },
): { pattern: Pattern; firstBeatSec: number } {
  const barSteps = SONG_SUBDIVISION * BEATS_PER_BAR;
  const byStep = new Map<number, Onset>();
  for (const o of onsets) {
    const k = Math.round((o.time - grid.phaseSec) / grid.stepSec);
    const prev = byStep.get(k);
    if (!prev || o.strength > prev.strength) byStep.set(k, o);
  }
  const steps = [...byStep.keys()].sort((a, b) => a - b);

  // Downbeat: the beat position (of the four in a bar) where the strongest onsets fall.
  const beatScore = new Array<number>(BEATS_PER_BAR).fill(0);
  for (const k of steps) {
    if (k % SONG_SUBDIVISION === 0) {
      const beat = (((k / SONG_SUBDIVISION) % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR;
      beatScore[beat] += byStep.get(k)!.strength;
    }
  }
  const downbeat = beatScore.indexOf(Math.max(...beatScore)) * SONG_SUBDIVISION;
  const first = steps[0] ?? 0;
  // First bar start at or before the first onset.
  const originStep = first - ((((first - downbeat) % barSteps) + barSteps) % barSteps);

  const hands = assignHands(steps);
  const isAccent = accentDetector(steps.map((k) => byStep.get(k)!));
  const notes: PatternNote[] = steps.map((k, i) => {
    const note: PatternNote = { at: (k - originStep) / SONG_SUBDIVISION, hand: hands[i] };
    if (isAccent(byStep.get(k)!)) note.accent = true;
    return note;
  });
  const lastStep = (steps[steps.length - 1] ?? originStep) - originStep;
  const bars = Math.max(1, Math.floor(lastStep / barSteps) + 1);

  return {
    pattern: {
      formatVersion: 1,
      id: meta.id,
      name: meta.name,
      timeSignature: [BEATS_PER_BAR, 4],
      lengthBeats: bars * BEATS_PER_BAR,
      subdivision: SONG_SUBDIVISION,
      notes,
    },
    firstBeatSec: grid.phaseSec + originStep * grid.stepSec,
  };
}

/** Full analysis on a precomputed envelope (cheap, so options can be changed interactively). */
export function analyzeEnvelope(
  env: OnsetEnvelope,
  meta: { id: string; name: string },
  options: AnalysisOptions = {},
): SongAnalysis {
  const onsets = pickOnsets(env, options.sensitivity ?? 0.5);
  const bpm = options.bpm ?? estimateTempo(env);
  const grid = fitGrid(onsets, bpm);
  const { pattern, firstBeatSec } = buildSongPattern(onsets, grid, meta);
  return {
    bpm: grid.bpm,
    firstBeatSec,
    pattern,
    onsetCount: onsets.length,
    bars: pattern.lengthBeats / BEATS_PER_BAR,
  };
}

/** The first `bars` bars of a song pattern as a stand-alone pattern (for previews). */
export function songExcerpt(pattern: Pattern, bars: number): Pattern {
  const beatsPerBar = (pattern.timeSignature[0] * 4) / pattern.timeSignature[1];
  const lengthBeats = Math.min(pattern.lengthBeats, bars * beatsPerBar);
  return { ...pattern, lengthBeats, notes: pattern.notes.filter((n) => n.at < lengthBeats) };
}
