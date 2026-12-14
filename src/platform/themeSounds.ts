// Sounds of the themes: every theme brings one stroke sound for all inputs, a combo drone, the
// plucked tone on the fifth that joins the drone in its second stage and the held third of its
// third stage (see core/combo.ts). All of them are synthesized; buffers are rendered once per theme.
import type { ThemeId } from '../core/model';

interface NoiseSpec {
  filter: BiquadFilterType;
  freq: number;
  q: number;
  /** Time constant of the decay in s. */
  decay: number;
  gain: number;
  /** Fade-in in s (a brush swishes in); default 0. */
  attack?: number;
  /** Bursts a few ms apart (a clap); default 1. */
  bursts?: number;
  /** Hard cut after this many s (a gated snare); default none. */
  gate?: number;
}

export interface ToneSpec {
  from: number;
  to: number;
  decay: number;
  gain: number;
  /** Frequency ratios of extra partials (1 = fundamental); default [1]. */
  partials?: number[];
  /** Square instead of sine (8 bit); default sine. */
  square?: boolean;
}

/**
 * Stroke sound: filtered noise and/or a pitched body. `reverb` is a fixed send into the stroke
 * reverb; the combo reverb only raises it. Kept quiet and short so hours of practice do not tire.
 */
export interface DrumSpec {
  noise?: NoiseSpec;
  tone?: ToneSpec;
  reverb?: number;
}

/**
 * Combo drone of an open A chord (root A1, fifth E2, octave A2, shimmer E5): oscillator type and
 * level per voice, detune of the two oscillators per voice, lowpass and an optional waveshaper.
 */
export interface DroneSpec {
  voices: ReadonlyArray<{ type: OscillatorType; gain: number }>;
  detuneCents: number;
  /** Lowpass: closed at brightness 0, open at 1; a slow LFO sweeps it. */
  filter: { closed: number; open: number; q: number; lfoHz: number; lfoDepth: number };
  /** Overdrive before the lowpass (guitar amp), 0 = clean. */
  drive?: number;
  /** Amplitude steps of a bit crusher after the overdrive, 0 = off. */
  crush?: number;
}

/** Plucked tone on the fifth, played on every downbeat in the second drone stage. */
export type PluckSpec =
  /**
   * Karplus-Strong string ringing for `t60` s: `damping` 0..1 dulls it, `buzz` adds a sitar bridge,
   * `drive` an amp, `octave` a quieter string an octave up.
   */
  | { kind: 'string'; freq: number; seconds: number; t60: number; damping: number; buzz?: boolean; drive?: number; octave?: number }
  /** Additive, slightly inharmonic partials (bell, vibraphone). `tremolo` in Hz. */
  | { kind: 'bell'; freq: number; seconds: number; partials: ReadonlyArray<{ ratio: number; gain: number; decay: number }>; tremolo?: number }
  /**
   * Synth note through a resonant lowpass that closes from `cutoff` to `cutoffEnd`. `notes` are
   * frequency ratios played one after another every `step` s (arpeggio); `echo` adds delay taps.
   */
  | {
      kind: 'synth';
      freq: number;
      seconds: number;
      wave: 'saw' | 'square';
      cutoff: number;
      cutoffEnd: number;
      resonance: number;
      decay: number;
      notes?: number[];
      step?: number;
      echo?: { delay: number; feedback: number; taps: number };
    };

/**
 * Held major third (C♯4) of the third drone stage, its own instrument per theme: two oscillators
 * `detuneCents` apart with a vibrato, through a lowpass, a little dry and fully into the hall.
 * Kept subtle under the drone.
 */
export interface ThirdSpec {
  type: OscillatorType;
  gain: number;
  detuneCents: number;
  vibrato: { hz: number; cents: number };
  cutoff: number;
  dry: number;
}

export interface ThemeSound {
  drum: DrumSpec;
  drone: DroneSpec;
  pluck: PluckSpec & { gain: number; dry: number };
  third: ThirdSpec;
}

/** Frequency of the held third: C♯4, the major third of the A chord an octave above the drone. */
export const THIRD_FREQ = 277.18;

/** Frequencies of the drone voices: root, fifth, octave, shimmer (the order of core/combo.ts). */
export const DRONE_FREQS = [55, 82.41, 110, 659.26];

const E4 = 329.63;

const SAW_DRONE: DroneSpec['voices'] = [
  { type: 'sawtooth', gain: 0.09 },
  { type: 'sawtooth', gain: 0.06 },
  { type: 'sawtooth', gain: 0.05 },
  { type: 'triangle', gain: 0.035 },
];

export const THEME_SOUNDS: Record<ThemeId, ThemeSound> = {
  jungle: {
    // Open conga: a round, low body with a short palm slap and a little room.
    drum: {
      noise: { filter: 'bandpass', freq: 2500, q: 1, decay: 0.006, gain: 0.2 },
      tone: { from: 260, to: 210, decay: 0.09, gain: 0.4, partials: [1, 1.5] },
      reverb: 0.15,
    },
    // Warm, soft chord of sines and triangles.
    drone: {
      voices: [
        { type: 'triangle', gain: 0.1 },
        { type: 'sine', gain: 0.08 },
        { type: 'triangle', gain: 0.05 },
        { type: 'sine', gain: 0.025 },
      ],
      detuneCents: 5,
      filter: { closed: 200, open: 1800, q: 0.8, lfoHz: 0.08, lfoDepth: 80 },
    },
    // Marimba: wooden bar, the fourth partial dies fast.
    pluck: {
      kind: 'bell', freq: E4, seconds: 1.5,
      partials: [
        { ratio: 1, gain: 1, decay: 0.6 },
        { ratio: 4, gain: 0.3, decay: 0.08 },
        { ratio: 10, gain: 0.06, decay: 0.03 },
      ],
      gain: 0.32, dry: 0.6,
    },
    // Wooden flute.
    third: { type: 'triangle', gain: 0.035, detuneCents: 3, vibrato: { hz: 4.5, cents: 14 }, cutoff: 1800, dry: 0.45 },
  },
  studio: {
    // Acoustic snare in a dry studio room.
    drum: {
      noise: { filter: 'bandpass', freq: 1900, q: 0.9, decay: 0.04, gain: 0.45 },
      tone: { from: 240, to: 190, decay: 0.04, gain: 0.3 },
      reverb: 0.12,
    },
    // Guitar through a slightly overdriven tube amp.
    drone: {
      voices: [
        { type: 'sawtooth', gain: 0.08 },
        { type: 'triangle', gain: 0.06 },
        { type: 'sawtooth', gain: 0.04 },
        { type: 'sine', gain: 0.025 },
      ],
      detuneCents: 8,
      filter: { closed: 250, open: 2400, q: 0.9, lfoHz: 0.08, lfoDepth: 100 },
      drive: 3,
    },
    // Electric guitar, a little crunchy.
    pluck: { kind: 'string', freq: E4 / 2, seconds: 2, t60: 1.2, damping: 0.5, drive: 2, gain: 0.32, dry: 0.6 },
    // Organ stop with a slow rotary speaker.
    third: { type: 'triangle', gain: 0.03, detuneCents: 4, vibrato: { hz: 6, cents: 6 }, cutoff: 2200, dry: 0.5 },
  },
  neon: {
    // Drum machine clap.
    drum: { noise: { filter: 'bandpass', freq: 1200, q: 1.4, decay: 0.02, gain: 0.5, bursts: 3 }, reverb: 0.15 },
    // Resonant saw synth with a sweeping filter.
    drone: { voices: SAW_DRONE, detuneCents: 16, filter: { closed: 120, open: 2600, q: 7, lfoHz: 0.3, lfoDepth: 350 } },
    // Synth pluck jumping an octave, into a delay.
    pluck: {
      kind: 'synth', freq: E4, seconds: 2, wave: 'saw', cutoff: 4000, cutoffEnd: 400, resonance: 0.7, decay: 0.18,
      notes: [1, 2], step: 0.12,
      echo: { delay: 0.25, feedback: 0.4, taps: 4 },
      gain: 0.25, dry: 0.5,
    },
    // Detuned square pad.
    third: { type: 'square', gain: 0.02, detuneCents: 12, vibrato: { hz: 0.4, cents: 5 }, cutoff: 1800, dry: 0.4 },
  },
  atelier: {
    // Piccolo snare: high, tight, crisp snares, in a concert hall.
    drum: {
      noise: { filter: 'bandpass', freq: 4200, q: 1.1, decay: 0.018, gain: 0.45 },
      tone: { from: 520, to: 440, decay: 0.02, gain: 0.25 },
      reverb: 0.25,
    },
    // Brass section.
    drone: {
      voices: [
        { type: 'sawtooth', gain: 0.07 },
        { type: 'sawtooth', gain: 0.05 },
        { type: 'triangle', gain: 0.05 },
        { type: 'sine', gain: 0.02 },
      ],
      detuneCents: 6,
      filter: { closed: 180, open: 2000, q: 1.2, lfoHz: 0.05, lfoDepth: 60 },
    },
    // Glockenspiel with a metallic, cymbal-like shimmer.
    pluck: {
      kind: 'bell', freq: E4 * 2, seconds: 3,
      partials: [
        { ratio: 1, gain: 1, decay: 1 },
        { ratio: 2.76, gain: 0.5, decay: 0.6 },
        { ratio: 5.4, gain: 0.25, decay: 0.3 },
        { ratio: 8.9, gain: 0.12, decay: 0.12 },
      ],
      gain: 0.22, dry: 0.4,
    },
    // French horn.
    third: { type: 'sawtooth', gain: 0.02, detuneCents: 5, vibrato: { hz: 4.8, cents: 7 }, cutoff: 1300, dry: 0.4 },
  },
  lounge: {
    // Brush swish with a faint rim click.
    drum: {
      noise: { filter: 'bandpass', freq: 4500, q: 0.5, decay: 0.07, gain: 0.3, attack: 0.02 },
      tone: { from: 600, to: 560, decay: 0.01, gain: 0.06 },
      reverb: 0.2,
    },
    // Soft Rhodes chord.
    drone: {
      voices: [
        { type: 'sine', gain: 0.11 },
        { type: 'sine', gain: 0.07 },
        { type: 'triangle', gain: 0.06 },
        { type: 'sine', gain: 0.02 },
      ],
      detuneCents: 5,
      filter: { closed: 250, open: 2000, q: 0.6, lfoHz: 0.08, lfoDepth: 50 },
    },
    // Vibraphone with a slow motor.
    pluck: {
      kind: 'bell', freq: E4, seconds: 3.5,
      partials: [
        { ratio: 1, gain: 1, decay: 2 },
        { ratio: 4, gain: 0.2, decay: 0.4 },
        { ratio: 10, gain: 0.05, decay: 0.1 },
      ],
      tremolo: 3.5,
      gain: 0.3, dry: 0.4,
    },
    // Muted trumpet, soft and close.
    third: { type: 'sine', gain: 0.035, detuneCents: 6, vibrato: { hz: 4, cents: 8 }, cutoff: 2500, dry: 0.35 },
  },
  techno: {
    // Short, dry 909-like rim click.
    drum: {
      noise: { filter: 'bandpass', freq: 3200, q: 2, decay: 0.006, gain: 0.35 },
      tone: { from: 1700, to: 1650, decay: 0.012, gain: 0.3, partials: [1, 1.48] },
    },
    drone: { voices: SAW_DRONE, detuneCents: 12, filter: { closed: 140, open: 2000, q: 6, lfoHz: 0.25, lfoDepth: 300 } },
    pluck: {
      kind: 'synth', freq: E4 / 2, seconds: 1.2, wave: 'saw', cutoff: 2400, cutoffEnd: 300, resonance: 0.85, decay: 0.25,
      gain: 0.3, dry: 0.5,
    },
    // Soft square pad.
    third: { type: 'square', gain: 0.025, detuneCents: 8, vibrato: { hz: 0.3, cents: 4 }, cutoff: 1100, dry: 0.4 },
  },
  metal: {
    // Tight snare: short noise over a high body.
    drum: {
      noise: { filter: 'bandpass', freq: 2200, q: 0.8, decay: 0.025, gain: 0.5 },
      tone: { from: 320, to: 240, decay: 0.03, gain: 0.3 },
    },
    // Distorted power chord.
    drone: {
      voices: [
        { type: 'sawtooth', gain: 0.09 },
        { type: 'sawtooth', gain: 0.07 },
        { type: 'sawtooth', gain: 0.05 },
        { type: 'square', gain: 0.015 },
      ],
      detuneCents: 9,
      filter: { closed: 300, open: 3000, q: 1.5, lfoHz: 0.05, lfoDepth: 100 },
      drive: 12,
    },
    // Palm-muted, distorted guitar chug.
    pluck: { kind: 'string', freq: E4 / 2, seconds: 1, t60: 0.25, damping: 1, drive: 10, gain: 0.3, dry: 0.6 },
    // Lead guitar holding the note with a wide vibrato.
    third: { type: 'sawtooth', gain: 0.022, detuneCents: 5, vibrato: { hz: 5.5, cents: 18 }, cutoff: 2200, dry: 0.5 },
  },
  pop: {
    // Soft clap/snap with a short room.
    drum: { noise: { filter: 'bandpass', freq: 1400, q: 1.2, decay: 0.018, gain: 0.45, bursts: 3 }, reverb: 0.25 },
    // Dark, wide detuned pad.
    drone: {
      voices: [
        { type: 'sawtooth', gain: 0.07 },
        { type: 'sawtooth', gain: 0.05 },
        { type: 'triangle', gain: 0.06 },
        { type: 'sine', gain: 0.03 },
      ],
      detuneCents: 18,
      filter: { closed: 120, open: 1400, q: 1, lfoHz: 0.04, lfoDepth: 80 },
    },
    // Glassy bell.
    pluck: {
      kind: 'bell', freq: E4 * 2, seconds: 3,
      partials: [
        { ratio: 1, gain: 1, decay: 1.2 },
        { ratio: 2.76, gain: 0.4, decay: 0.5 },
        { ratio: 5.4, gain: 0.2, decay: 0.2 },
      ],
      gain: 0.25, dry: 0.4,
    },
    // String section.
    third: { type: 'sawtooth', gain: 0.025, detuneCents: 15, vibrato: { hz: 4.5, cents: 6 }, cutoff: 1600, dry: 0.4 },
  },
  jazz: {
    // Brush: noise that swishes in and out.
    drum: { noise: { filter: 'bandpass', freq: 3500, q: 0.6, decay: 0.05, gain: 0.35, attack: 0.012 } },
    // Warm Rhodes-like chord: sines with a little triangle.
    drone: {
      voices: [
        { type: 'sine', gain: 0.12 },
        { type: 'triangle', gain: 0.07 },
        { type: 'sine', gain: 0.07 },
        { type: 'sine', gain: 0.025 },
      ],
      detuneCents: 4,
      filter: { closed: 300, open: 2500, q: 0.7, lfoHz: 0.1, lfoDepth: 60 },
    },
    // Vibraphone: nearly pure partials with a motor tremolo.
    pluck: {
      kind: 'bell', freq: E4 * 2, seconds: 3,
      partials: [
        { ratio: 1, gain: 1, decay: 1.5 },
        { ratio: 4, gain: 0.25, decay: 0.3 },
        { ratio: 10, gain: 0.08, decay: 0.08 },
      ],
      tremolo: 5,
      gain: 0.3, dry: 0.5,
    },
    // Flute-like sine with a gentle vibrato.
    third: { type: 'sine', gain: 0.04, detuneCents: 3, vibrato: { hz: 5, cents: 12 }, cutoff: 3000, dry: 0.5 },
  },
  psychedelic: {
    // Soft, low dayan stroke close to a tom: few partials, a faint finger click and a little hall.
    drum: {
      noise: { filter: 'bandpass', freq: 1800, q: 1, decay: 0.005, gain: 0.12 },
      tone: { from: 230, to: 165, decay: 0.14, gain: 0.35, partials: [1, 2, 3] },
      reverb: 0.3,
    },
    // Tanpura-like drone.
    drone: { voices: SAW_DRONE, detuneCents: 7, filter: { closed: 160, open: 2400, q: 2, lfoHz: 0.07, lfoDepth: 120 } },
    // Sitar with a buzzing bridge and a sympathetic string an octave up.
    pluck: { kind: 'string', freq: E4, seconds: 4, t60: 3.2, damping: 0.7, buzz: true, octave: 0.3, gain: 0.35, dry: 0.4 },
    // Bansuri: a breathy flute with a deep, slow vibrato.
    third: { type: 'triangle', gain: 0.035, detuneCents: 4, vibrato: { hz: 4, cents: 25 }, cutoff: 2000, dry: 0.4 },
  },
  synthwave: {
    // Short gated snare in a big room.
    drum: {
      noise: { filter: 'bandpass', freq: 1600, q: 0.7, decay: 0.08, gain: 0.35, gate: 0.07 },
      tone: { from: 260, to: 200, decay: 0.03, gain: 0.2 },
      reverb: 0.2,
    },
    // Lush 80s poly synth: wide saws.
    drone: { voices: SAW_DRONE, detuneCents: 22, filter: { closed: 200, open: 3200, q: 1, lfoHz: 0.15, lfoDepth: 200 } },
    pluck: {
      kind: 'synth', freq: E4, seconds: 2.5, wave: 'saw', cutoff: 3000, cutoffEnd: 600, resonance: 0.3, decay: 0.3,
      echo: { delay: 0.32, feedback: 0.45, taps: 5 },
      gain: 0.25, dry: 0.5,
    },
    // Square lead with a light vibrato.
    third: { type: 'square', gain: 0.02, detuneCents: 10, vibrato: { hz: 5, cents: 10 }, cutoff: 2400, dry: 0.4 },
  },
  reggae: {
    // Rimshot: bright click on a short ring.
    drum: {
      noise: { filter: 'highpass', freq: 3000, q: 0.7, decay: 0.006, gain: 0.3 },
      tone: { from: 520, to: 480, decay: 0.035, gain: 0.3, partials: [1, 2.3] },
    },
    // Organ: square and sine stops.
    drone: {
      voices: [
        { type: 'square', gain: 0.05 },
        { type: 'square', gain: 0.04 },
        { type: 'sine', gain: 0.08 },
        { type: 'sine', gain: 0.03 },
      ],
      detuneCents: 3,
      filter: { closed: 250, open: 2200, q: 0.7, lfoHz: 6, lfoDepth: 40 },
    },
    // Dub pluck into a long delay.
    pluck: {
      kind: 'synth', freq: E4, seconds: 3, wave: 'square', cutoff: 1500, cutoffEnd: 400, resonance: 0.5, decay: 0.12,
      echo: { delay: 0.375, feedback: 0.6, taps: 6 },
      gain: 0.25, dry: 0.55,
    },
    // Organ stop through a fast rotary speaker.
    third: { type: 'triangle', gain: 0.035, detuneCents: 3, vibrato: { hz: 6.5, cents: 8 }, cutoff: 2500, dry: 0.55 },
  },
  punk: {
    // Raw, short snare.
    drum: {
      noise: { filter: 'highpass', freq: 1500, q: 0.7, decay: 0.02, gain: 0.5 },
      tone: { from: 300, to: 220, decay: 0.025, gain: 0.25 },
    },
    // Overdriven guitar, rawer and less heavy than metal.
    drone: {
      voices: [
        { type: 'sawtooth', gain: 0.08 },
        { type: 'square', gain: 0.04 },
        { type: 'sawtooth', gain: 0.04 },
        { type: 'triangle', gain: 0.02 },
      ],
      detuneCents: 14,
      filter: { closed: 400, open: 3500, q: 1, lfoHz: 0.1, lfoDepth: 150 },
      drive: 5,
    },
    // Overdriven bass.
    pluck: { kind: 'string', freq: E4 / 4, seconds: 1.5, t60: 0.9, damping: 0.6, drive: 4, gain: 0.35, dry: 0.7 },
    // Clean guitar feeding back on the note.
    third: { type: 'sawtooth', gain: 0.02, detuneCents: 6, vibrato: { hz: 3, cents: 5 }, cutoff: 1500, dry: 0.6 },
  },
  chiptune: {
    // 8-bit: a square blip with a noise tick.
    drum: {
      noise: { filter: 'highpass', freq: 4000, q: 0.7, decay: 0.008, gain: 0.25 },
      tone: { from: 900, to: 220, decay: 0.03, gain: 0.15, square: true },
    },
    // Bit-crushed pulse waves.
    drone: {
      voices: [
        { type: 'square', gain: 0.06 },
        { type: 'square', gain: 0.04 },
        { type: 'triangle', gain: 0.07 },
        { type: 'square', gain: 0.015 },
      ],
      detuneCents: 0,
      filter: { closed: 400, open: 6000, q: 0.5, lfoHz: 0.1, lfoDepth: 100 },
      crush: 6,
    },
    // Square arpeggio on the fifth: E, B, E an octave up.
    pluck: {
      kind: 'synth', freq: E4 * 2, seconds: 0.8, wave: 'square', cutoff: 5000, cutoffEnd: 3000, resonance: 0.2, decay: 0.3,
      notes: [1, 1.5, 2], step: 0.06,
      gain: 0.12, dry: 0.7,
    },
    // 8-bit lead with a fast vibrato.
    third: { type: 'square', gain: 0.018, detuneCents: 0, vibrato: { hz: 6, cents: 30 }, cutoff: 6000, dry: 0.7 },
  },
};

/** Decaying noise burst (the body of the stroke sounds), shaped by attack, bursts and gate. */
export function makeNoiseBurst(ctx: BaseAudioContext, spec: NoiseSpec): AudioBuffer {
  const sr = ctx.sampleRate;
  const bursts = spec.bursts ?? 1;
  const burstGap = 0.009;
  const end = Math.min(spec.gate ?? Infinity, 0.5, spec.decay * 5 + (bursts - 1) * burstGap + (spec.attack ?? 0));
  const len = Math.floor(sr * end);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const attack = (spec.attack ?? 0) * sr;
  for (let i = 0; i < len; i++) {
    let env = 0;
    for (let b = 0; b < bursts; b++) {
      const j = i - b * burstGap * sr;
      // Earlier bursts of a clap are shorter and quieter than the last one.
      const decay = b === bursts - 1 ? spec.decay : spec.decay * 0.3;
      if (j >= 0) env += Math.exp(-j / (sr * decay)) * (b === bursts - 1 ? 1 : 0.6);
    }
    if (attack > 0 && i < attack) env *= i / attack;
    d[i] = (Math.random() * 2 - 1) * env;
  }
  // A gate cuts hard, but a 2 ms fade keeps it from clicking.
  if (spec.gate !== undefined) {
    const fade = Math.min(len, Math.floor(sr * 0.002));
    for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
  }
  return buf;
}

/** Decaying sine (or square) whose pitch falls from `from` to `to` Hz (drum body), plus partials. */
export function makeTone(ctx: BaseAudioContext, tone: ToneSpec): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * Math.min(0.6, tone.decay * 5));
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const attack = Math.floor(sr * 0.001);
  const partials = tone.partials ?? [1];
  const wave = tone.square ? (p: number) => (Math.sin(p) >= 0 ? 1 : -1) : Math.sin;
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (tone.to + (tone.from - tone.to) * Math.exp(-t / 0.03))) / sr;
    const env = i < attack ? i / attack : Math.exp(-(i - attack) / (sr * tone.decay));
    let v = 0;
    partials.forEach((ratio, k) => (v += wave(phase * ratio) / (k + 1)));
    d[i] = tone.gain * env * v;
  }
  return buf;
}

/**
 * Plucked string (Karplus-Strong) with `t60` seconds of decay. `damping` 0..1 averages neighbouring
 * samples more strongly (duller); `buzz` is a one-sided soft limit that imitates the buzzing bridge
 * of a sitar: strong while the string swings wide, fading with it.
 */
function pluckString(d: Float32Array, sr: number, freq: number, t60: number, gain: number, damping: number, buzz: boolean): void {
  const period = Math.round(sr / freq);
  const line = new Float32Array(period);
  for (let i = 0; i < period; i++) line[i] = Math.random() * 2 - 1;
  const loss = Math.pow(10, -3 / (sr * t60));
  const a = 1 - 0.5 * damping;
  for (let i = 0; i < d.length; i++) {
    const k = i % period;
    const x = line[k];
    line[k] = loss * (a * x + (1 - a) * line[(k + 1) % period]);
    d[i] += gain * (buzz && x > 0.25 ? 0.25 + (x - 0.25) * 0.3 : x);
  }
}

/**
 * Two-pole resonant lowpass (state variable filter) whose cutoff follows `cutoffAt(i)`. The filter
 * is only stable while f + damping < 2, so damping is capped below that.
 */
function lowpass(d: Float32Array, sr: number, cutoffAt: (i: number) => number, resonance: number): void {
  let low = 0;
  let band = 0;
  for (let i = 0; i < d.length; i++) {
    const f = 2 * Math.sin((Math.PI * Math.min(cutoffAt(i), sr / 6)) / sr);
    const damp = Math.min(2 * (1 - 0.95 * resonance), 1.9 - f);
    low += f * band;
    const high = d[i] - low - damp * band;
    band += f * high;
    d[i] = low;
  }
}

function renderPluck(d: Float32Array, sr: number, spec: PluckSpec): void {
  if (spec.kind === 'string') {
    pluckString(d, sr, spec.freq, spec.t60, 1, spec.damping, spec.buzz ?? false);
    if (spec.octave) pluckString(d, sr, spec.freq * 2, spec.t60 * 0.75, spec.octave, spec.damping, spec.buzz ?? false);
    if (spec.drive) for (let i = 0; i < d.length; i++) d[i] = Math.tanh(spec.drive * d[i]);
  } else if (spec.kind === 'bell') {
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      let v = 0;
      for (const p of spec.partials) v += p.gain * Math.exp(-t / p.decay) * Math.sin(2 * Math.PI * spec.freq * p.ratio * t);
      if (spec.tremolo) v *= 1 - 0.3 * (0.5 + 0.5 * Math.sin(2 * Math.PI * spec.tremolo * t));
      d[i] = v;
    }
  } else {
    const notes = spec.notes ?? [1];
    const step = spec.step ?? Infinity;
    // Only the first (dry) note: the echo taps are added after the filter.
    const dryLen = Math.min(d.length, Math.floor(sr * Math.min(spec.seconds, spec.decay * 6)));
    let phase = 0;
    for (let i = 0; i < dryLen; i++) {
      const t = i / sr;
      const ratio = notes[Math.min(notes.length - 1, Math.floor(t / step))];
      phase = (phase + (spec.freq * ratio) / sr) % 1;
      const osc = spec.wave === 'saw' ? 2 * phase - 1 : phase < 0.5 ? 1 : -1;
      d[i] = osc * Math.exp(-t / spec.decay);
    }
    const sweep = spec.decay * 0.6;
    lowpass(d, sr, (i) => spec.cutoffEnd + (spec.cutoff - spec.cutoffEnd) * Math.exp(-i / sr / sweep), spec.resonance);
    if (spec.echo) {
      const delay = Math.floor(sr * spec.echo.delay);
      for (let tap = 1; tap <= spec.echo.taps; tap++) {
        const g = Math.pow(spec.echo.feedback, tap);
        for (let i = 0; i < dryLen && i + tap * delay < d.length; i++) d[i + tap * delay] += g * d[i];
      }
    }
  }
}

/** The pluck of a theme, rendered once, without DC offset and normalized to a peak of 1. */
export function makePluck(ctx: BaseAudioContext, spec: PluckSpec): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(sr * spec.seconds), sr);
  const d = buf.getChannelData(0);
  renderPluck(d, sr, spec);
  // A one-sided buzz or an asymmetric synth shifts the signal off zero; a DC blocker removes the thump.
  let prevIn = 0;
  let prevOut = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i];
    prevOut = x - prevIn + 0.995 * prevOut;
    prevIn = x;
    d[i] = prevOut;
  }
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) for (let i = 0; i < d.length; i++) d[i] /= peak;
  // Fade the last 20 ms so a cut-off tail does not click.
  const fade = Math.min(d.length, Math.floor(sr * 0.02));
  for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
  return buf;
}

/** Typical peak of the summed drone voices; the waveshaper keeps the level around it. */
const DRONE_PEAK = 0.25;

/** Transfer curve of the drone's waveshaper: tanh overdrive, then amplitude steps of a bit crusher. */
export function droneShaperCurve(spec: DroneSpec): Float32Array<ArrayBuffer> {
  const n = 4096;
  const curve = new Float32Array(n);
  const drive = spec.drive ?? 0;
  for (let i = 0; i < n; i++) {
    let x = (i / (n - 1)) * 2 - 1;
    if (drive > 0) x = (Math.tanh((drive * x) / DRONE_PEAK) / Math.tanh(drive)) * DRONE_PEAK;
    if (spec.crush) x = (Math.round((x / DRONE_PEAK) * spec.crush) / spec.crush) * DRONE_PEAK;
    curve[i] = x;
  }
  return curve;
}
