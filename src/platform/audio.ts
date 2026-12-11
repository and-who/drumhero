import type { ComboDrone } from '../core/combo';
import type { IAudioEngine } from '../core/contracts';
import { DEFAULT_HIT_SOUND } from '../core/hitSounds';
import type { Hand, HitSound, ScheduledClick, ScheduledNote, Settings } from '../core/model';

const CLICK_SPECS: Record<ScheduledClick['kind'], { freq: number; gain: number }> = {
  downbeat: { freq: 1760, gain: 1 },
  beat: { freq: 1320, gain: 0.7 },
  subdivision: { freq: 990, gain: 0.3 },
};

/** Short sine blip with a fast attack and exponential decay, rendered once into a buffer. */
function makeBlip(ctx: AudioContext, freq: number, gain: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.04);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const attack = Math.floor(sr * 0.001);
  for (let i = 0; i < len; i++) {
    const env = i < attack ? i / attack : Math.exp(-(i - attack) / (sr * 0.008));
    d[i] = gain * env * Math.sin((2 * Math.PI * freq * i) / sr);
  }
  return buf;
}

/** Decaying white noise burst (the body of the stroke sounds). `decay` is the time constant in s. */
function makeNoiseBurst(ctx: AudioContext, decay: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * Math.min(0.5, decay * 5));
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * decay));
  return buf;
}

/** Decaying sine whose pitch falls from `from` to `to` Hz (drum body), plus optional partials. */
function makeTone(ctx: AudioContext, tone: ToneSpec): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * Math.min(0.6, tone.decay * 5));
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const attack = Math.floor(sr * 0.001);
  const partials = tone.partials ?? [1];
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (tone.to + (tone.from - tone.to) * Math.exp(-t / 0.03))) / sr;
    const env = i < attack ? i / attack : Math.exp(-(i - attack) / (sr * tone.decay));
    let v = 0;
    partials.forEach((ratio, k) => (v += Math.sin(phase * ratio) / (k + 1)));
    d[i] = tone.gain * env * v;
  }
  return buf;
}

/**
 * Impulse response of the combo reverb: stereo noise decaying over `seconds`, with a few ms of
 * pre-delay so the dry stroke stays in front.
 */
function makeReverbImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const preDelay = Math.floor(sr * 0.012);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = preDelay; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

const REVERB_SECONDS = 1.8;
/** The drone sits in a much longer hall than the strokes. */
const DRONE_REVERB_SECONDS = 6;

/**
 * Combo drone voices (an open A chord, see core/combo.ts): frequency, oscillator type and level.
 * Each voice is two oscillators detuned against each other, so it beats slowly.
 */
const DRONE_VOICES: ReadonlyArray<{ freq: number; type: OscillatorType; gain: number }> = [
  { freq: 55, type: 'sawtooth', gain: 0.09 },
  { freq: 82.41, type: 'sawtooth', gain: 0.06 },
  { freq: 110, type: 'sawtooth', gain: 0.05 },
  { freq: 659.26, type: 'triangle', gain: 0.035 },
];
const DRONE_DETUNE_CENTS = 7;
/** Lowpass of the drone: closed at brightness 0, open at 1; a slow LFO sweeps it. */
const DRONE_FILTER = { closed: 160, open: 2400, lfoHz: 0.07, lfoDepth: 120 };
/** Time constants in s: voices swell in slowly and fall back faster (a miss), a stopped run fades out. */
const DRONE_SWELL_SEC = 2;
const DRONE_FALL_SEC = 0.8;
const DRONE_RELEASE_SEC = 1.2;
/** Dry share of the drone; it goes fully into the hall on top. */
const DRONE_DRY = 0.35;

/**
 * Second stage of the drone: a sitar-like string on the fifth (E4), plucked on every downbeat.
 * A second, quieter string an octave up rings along like a sympathetic string.
 */
const SITAR = { freq: 329.63, seconds: 4, gain: 0.35, dry: 0.4 };

/**
 * Plucked string (Karplus-Strong) with `t60` seconds of decay. Little damping keeps it bright, and
 * a one-sided soft limit imitates the buzzing bridge of a sitar: strong while the string swings
 * wide, fading with it.
 */
function pluckString(d: Float32Array, sr: number, freq: number, t60: number, gain: number): void {
  const period = Math.round(sr / freq);
  const line = new Float32Array(period);
  for (let i = 0; i < period; i++) line[i] = Math.random() * 2 - 1;
  const loss = Math.pow(10, -3 / (sr * t60));
  for (let i = 0; i < d.length; i++) {
    const k = i % period;
    const x = line[k];
    line[k] = loss * (0.65 * x + 0.35 * line[(k + 1) % period]);
    const buzz = x > 0.25 ? 0.25 + (x - 0.25) * 0.3 : x;
    d[i] += gain * buzz;
  }
}

function makeSitarPluck(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(sr * SITAR.seconds), sr);
  const d = buf.getChannelData(0);
  pluckString(d, sr, SITAR.freq, SITAR.seconds * 0.8, 1);
  pluckString(d, sr, SITAR.freq * 2, SITAR.seconds * 0.6, 0.3);
  // The one-sided buzz shifts the string off zero; a DC blocker removes the thump that would cause.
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
  return buf;
}

interface Drone {
  oscillators: OscillatorNode[];
  voices: GainNode[];
  filter: BiquadFilterNode;
  out: GainNode;
  /** Input of the plucked string: dry into `out`'s dry path and fully into the hall, past the lowpass. */
  sitarIn: GainNode;
  /** Every other node, disconnected once the drone has stopped. */
  nodes: AudioNode[];
  last: ComboDrone;
}

interface NoiseSpec {
  filter: BiquadFilterType;
  freq: number;
  q: number;
  /** Time constant of the decay in s. */
  decay: number;
  gain: number;
}

interface ToneSpec {
  from: number;
  to: number;
  decay: number;
  gain: number;
  /** Frequency ratios of extra partials (1 = fundamental); default [1]. */
  partials?: number[];
}

/**
 * Recipes of the stroke sounds: filtered noise (snares, hi-hat) and/or a pitched body (toms, bass).
 * `reverb` is a fixed send into the stroke reverb; the combo reverb only raises it.
 */
const HIT_SPECS: Record<HitSound, { noise?: NoiseSpec; tone?: ToneSpec; reverb?: number }> = {
  // Soft, low dayan stroke close to a tom: few partials, a faint finger click and a little hall.
  tabla: {
    noise: { filter: 'bandpass', freq: 1800, q: 1, decay: 0.005, gain: 0.12 },
    tone: { from: 230, to: 165, decay: 0.14, gain: 0.35, partials: [1, 2, 3] },
    reverb: 0.3,
  },
  snare1: { noise: { filter: 'bandpass', freq: 1800, q: 0.7, decay: 0.03, gain: 1 } },
  snare2: {
    noise: { filter: 'highpass', freq: 2500, q: 0.7, decay: 0.02, gain: 1 },
    tone: { from: 340, to: 260, decay: 0.03, gain: 0.45 },
  },
  snare3: {
    noise: { filter: 'bandpass', freq: 1100, q: 0.6, decay: 0.05, gain: 0.9 },
    tone: { from: 230, to: 170, decay: 0.06, gain: 0.6 },
  },
  tom: {
    noise: { filter: 'lowpass', freq: 1500, q: 0.7, decay: 0.01, gain: 0.3 },
    tone: { from: 210, to: 120, decay: 0.12, gain: 0.9 },
  },
  kick: {
    noise: { filter: 'lowpass', freq: 900, q: 0.7, decay: 0.005, gain: 0.5 },
    tone: { from: 150, to: 45, decay: 0.15, gain: 1 },
  },
  hihat: { noise: { filter: 'highpass', freq: 7000, q: 0.7, decay: 0.015, gain: 0.8 } },
};

/** Preview of a note: a short woodblock-like tok, clearly apart from the stroke sounds and the click. */
const PREVIEW_TONE: ToneSpec = { from: 820, to: 780, decay: 0.025, gain: 0.7, partials: [1, 2.1] };
const PREVIEW_PAN: Record<Hand, number> = { L: -0.5, R: 0.5 };

const RESUME_TIMEOUT_MS = 1500;

/**
 * Wraps one AudioContext; its clock is the shared time base.
 * Before resume() the engine is silent and now() returns 0.
 */
export class AudioEngine implements IAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private clickGain: GainNode | null = null;
  private hitGain: GainNode | null = null;
  /** Combo reverb: strokes send into it by their own amount, its output joins the stroke volume. */
  private reverb: ConvolverNode | null = null;
  private droneReverb: ConvolverNode | null = null;
  private drone: Drone | null = null;
  private sitarBuffer: AudioBuffer | null = null;
  private musicGain: GainNode | null = null;
  private previewGain: GainNode | null = null;
  private previewPan: Partial<Record<Hand, StereoPannerNode>> = {};
  private music: AudioBufferSourceNode | null = null;
  private clickBuffers: Partial<Record<ScheduledClick['kind'], AudioBuffer>> = {};
  private hitBuffers: Partial<Record<HitSound, { noise?: AudioBuffer; tone?: AudioBuffer }>> = {};
  private previewBuffer: AudioBuffer | null = null;
  private scheduled = new Set<AudioBufferSourceNode>();
  private volumes: Settings['volumes'] = { master: 1, click: 0.7, hit: 0.6, music: 0.8, preview: 0 };

  async resume(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'running') return;
    // Without a click or key press on the page (MIDI does not count) the browser keeps the context
    // suspended and resume() never settles; fail instead of hanging.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const blocked = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('The browser blocks sound until you click or press a key on the page once.')),
        RESUME_TIMEOUT_MS,
      );
    });
    try {
      await Promise.race([ctx.resume(), blocked]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Creates the AudioContext and its nodes once. It may start suspended until resume(). */
  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.masterGain = ctx.createGain();
      this.masterGain.connect(ctx.destination);
      this.clickGain = ctx.createGain();
      this.hitGain = ctx.createGain();
      this.musicGain = ctx.createGain();
      this.previewGain = ctx.createGain();
      this.clickGain.connect(this.masterGain);
      this.hitGain.connect(this.masterGain);
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = makeReverbImpulse(ctx, REVERB_SECONDS);
      this.reverb.connect(this.hitGain);
      this.droneReverb = ctx.createConvolver();
      this.droneReverb.buffer = makeReverbImpulse(ctx, DRONE_REVERB_SECONDS);
      this.droneReverb.connect(this.hitGain);
      this.musicGain.connect(this.masterGain);
      this.previewGain.connect(this.masterGain);
      for (const hand of ['L', 'R'] as const) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = PREVIEW_PAN[hand];
        pan.connect(this.previewGain);
        this.previewPan[hand] = pan;
      }
      this.setVolumes(this.volumes);
      for (const kind of Object.keys(CLICK_SPECS) as ScheduledClick['kind'][]) {
        this.clickBuffers[kind] = makeBlip(ctx, CLICK_SPECS[kind].freq, CLICK_SPECS[kind].gain);
      }
      for (const [id, spec] of Object.entries(HIT_SPECS) as Array<[HitSound, (typeof HIT_SPECS)[HitSound]]>) {
        this.hitBuffers[id] = {
          ...(spec.noise ? { noise: makeNoiseBurst(ctx, spec.noise.decay) } : {}),
          ...(spec.tone ? { tone: makeTone(ctx, spec.tone) } : {}),
        };
      }
      this.previewBuffer = makeTone(ctx, PREVIEW_TONE);
      this.sitarBuffer = makeSitarPluck(ctx);
    }
    return this.ctx;
  }

  now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /**
   * Maps a performance.now() timestamp to the context time that was audible at that moment
   * (via getOutputTimestamp), so output latency is already accounted for.
   */
  perfToAudioTime(perfTimeMs: number): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime && ts.performanceTime) {
      return ts.contextTime + (perfTimeMs - ts.performanceTime) / 1000;
    }
    // Fallback: estimate the audible time from currentTime minus the reported output latency.
    return ctx.currentTime - this.outputLatency() - (performance.now() - perfTimeMs) / 1000;
  }

  outputLatency(): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    return (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0);
  }

  scheduleClick(click: ScheduledClick): void {
    const ctx = this.ctx;
    const buf = this.clickBuffers[click.kind];
    if (!ctx || !buf || !this.clickGain) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.clickGain);
    src.onended = () => {
      this.scheduled.delete(src);
      src.disconnect();
    };
    this.scheduled.add(src);
    src.start(Math.max(click.time, ctx.currentTime));
  }

  playHit(accent: boolean, sound: HitSound = DEFAULT_HIT_SOUND, reverb = 0): void {
    const ctx = this.ctx;
    const bufs = this.hitBuffers[sound];
    const spec = HIT_SPECS[sound];
    if (!ctx || !bufs || !this.hitGain) return;
    const g = ctx.createGain();
    g.gain.value = accent ? 1 : 0.45;
    g.connect(this.hitGain);
    const nodes: AudioNode[] = [g];
    const send = Math.max(reverb, spec.reverb ?? 0);
    if (send > 0 && this.reverb) {
      // The send only feeds the stroke in; the tail keeps ringing in the convolver after it ends.
      const sendGain = ctx.createGain();
      sendGain.gain.value = send;
      g.connect(sendGain).connect(this.reverb);
      nodes.push(sendGain);
    }
    let pending = 0;
    const play = (src: AudioBufferSourceNode, ...chain: AudioNode[]) => {
      pending++;
      let node: AudioNode = src;
      for (const n of chain) node = node.connect(n);
      node.connect(g);
      nodes.push(src, ...chain);
      src.onended = () => {
        if (--pending === 0) for (const n of nodes) n.disconnect();
      };
      src.start();
    };
    if (bufs.noise && spec.noise) {
      const src = ctx.createBufferSource();
      src.buffer = bufs.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = spec.noise.filter;
      filter.frequency.value = spec.noise.freq;
      filter.Q.value = spec.noise.q;
      const level = ctx.createGain();
      level.gain.value = spec.noise.gain;
      play(src, filter, level);
    }
    if (bufs.tone) {
      const src = ctx.createBufferSource();
      src.buffer = bufs.tone;
      play(src);
    }
  }

  setDrone(drone: ComboDrone): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const silent = drone.voices.every((v) => v === 0);
    if (!this.drone) {
      if (silent) return;
      this.drone = this.startDrone(ctx);
    }
    const d = this.drone;
    const last = d.last;
    if (last.brightness === drone.brightness && last.sitar === drone.sitar && last.voices.every((v, i) => v === drone.voices[i])) {
      return;
    }
    d.last = drone;
    const t = ctx.currentTime;
    d.voices.forEach((g, i) => {
      const to = drone.voices[i] ?? 0;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(DRONE_VOICES[i].gain * to, t, to >= (last.voices[i] ?? 0) ? DRONE_SWELL_SEC : DRONE_FALL_SEC);
    });
    const freq = DRONE_FILTER.closed * Math.pow(DRONE_FILTER.open / DRONE_FILTER.closed, drone.brightness);
    d.filter.frequency.cancelScheduledValues(t);
    d.filter.frequency.setTargetAtTime(freq, t, drone.brightness >= last.brightness ? DRONE_SWELL_SEC : DRONE_FALL_SEC);
  }

  scheduleDronePluck(time: number): void {
    const ctx = this.ctx;
    const d = this.drone;
    if (!ctx || !d || !this.sitarBuffer || d.last.sitar === 0) return;
    const src = ctx.createBufferSource();
    src.buffer = this.sitarBuffer;
    const g = ctx.createGain();
    g.gain.value = SITAR.gain * d.last.sitar;
    src.connect(g).connect(d.sitarIn);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
    };
    // Plucks still ahead die with the drone's nodes when it is released.
    src.start(Math.max(time, ctx.currentTime));
  }

  /** Builds the drone silent: voices → lowpass (swept by an LFO) → dry and into the long hall. */
  private startDrone(ctx: AudioContext): Drone {
    const out = ctx.createGain();
    out.gain.value = 1;
    const dry = ctx.createGain();
    dry.gain.value = DRONE_DRY;
    out.connect(dry).connect(this.hitGain!);
    if (this.droneReverb) out.connect(this.droneReverb);
    // The string skips the lowpass and goes into the hall with only a little of it dry.
    const sitarIn = ctx.createGain();
    const sitarDry = ctx.createGain();
    sitarDry.gain.value = SITAR.dry;
    sitarIn.connect(sitarDry).connect(this.hitGain!);
    if (this.droneReverb) sitarIn.connect(this.droneReverb);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = DRONE_FILTER.closed;
    filter.Q.value = 2;
    filter.connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = DRONE_FILTER.lfoHz;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = DRONE_FILTER.lfoDepth;
    lfo.connect(lfoDepth).connect(filter.frequency);
    const oscillators: OscillatorNode[] = [lfo];
    const voices = DRONE_VOICES.map((v) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(filter);
      for (const detune of [-DRONE_DETUNE_CENTS, DRONE_DETUNE_CENTS]) {
        const osc = ctx.createOscillator();
        osc.type = v.type;
        osc.frequency.value = v.freq;
        osc.detune.value = detune;
        osc.connect(g);
        oscillators.push(osc);
      }
      return g;
    });
    for (const osc of oscillators) osc.start();
    const nodes = [...oscillators, ...voices, lfoDepth, filter, out, dry, sitarIn, sitarDry];
    return { oscillators, voices, filter, out, sitarIn, nodes, last: { voices: voices.map(() => 0), brightness: 0, sitar: 0 } };
  }

  /** Fades the drone out and stops it once it is inaudible; the hall rings on by itself. */
  private releaseDrone(): void {
    const ctx = this.ctx;
    const d = this.drone;
    if (!ctx || !d) return;
    this.drone = null;
    const t = ctx.currentTime;
    for (const g of [d.out, d.sitarIn]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, DRONE_RELEASE_SEC);
    }
    const end = t + DRONE_RELEASE_SEC * 6;
    for (const osc of d.oscillators) osc.stop(end);
    d.oscillators[0].onended = () => {
      for (const n of d.nodes) n.disconnect();
    };
  }

  schedulePreview(note: ScheduledNote): void {
    const ctx = this.ctx;
    const pan = this.previewPan[note.hand];
    if (!ctx || !this.previewBuffer || !pan) return;
    const src = ctx.createBufferSource();
    src.buffer = this.previewBuffer;
    const g = ctx.createGain();
    g.gain.value = note.accent ? 1 : 0.55;
    src.connect(g).connect(pan);
    src.onended = () => {
      this.scheduled.delete(src);
      src.disconnect();
      g.disconnect();
    };
    this.scheduled.add(src);
    src.start(Math.max(note.time, ctx.currentTime));
  }

  setVolumes(v: Settings['volumes']): void {
    this.volumes = { ...v };
    if (this.masterGain) this.masterGain.gain.value = v.master;
    if (this.clickGain) this.clickGain.gain.value = v.click;
    if (this.hitGain) this.hitGain.gain.value = v.hit;
    if (this.musicGain) this.musicGain.gain.value = v.music;
    if (this.previewGain) this.previewGain.gain.value = v.preview;
  }

  /** Decodes on the shared context; decoding works while the context is still suspended. */
  decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.ensureContext().decodeAudioData(data);
  }

  playMusic(buffer: AudioBuffer, when: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    this.stopMusic();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.musicGain);
    src.onended = () => {
      if (this.music === src) this.music = null;
      src.disconnect();
    };
    this.music = src;
    // Too late for the requested start: start now, skipping what should already have played.
    const startAt = Math.max(when, ctx.currentTime);
    const offset = startAt - when;
    if (offset < buffer.duration) src.start(startAt, offset);
  }

  private stopMusic(): void {
    const src = this.music;
    if (!src) return;
    this.music = null;
    src.onended = null;
    try {
      src.stop();
    } catch {
      // never started
    }
    src.disconnect();
  }

  cancelScheduled(): void {
    this.stopMusic();
    this.releaseDrone();
    for (const src of this.scheduled) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        // already stopped
      }
      src.disconnect();
    }
    this.scheduled.clear();
  }
}
