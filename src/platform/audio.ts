import type { IAudioEngine } from '../core/contracts';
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

/** Recipes of the stroke sounds: filtered noise (snares, hi-hat) and/or a pitched body (toms, bass). */
const HIT_SPECS: Record<HitSound, { noise?: NoiseSpec; tone?: ToneSpec }> = {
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

  playHit(accent: boolean, sound: HitSound = 'snare1'): void {
    const ctx = this.ctx;
    const bufs = this.hitBuffers[sound];
    const spec = HIT_SPECS[sound];
    if (!ctx || !bufs || !this.hitGain) return;
    const g = ctx.createGain();
    g.gain.value = accent ? 1 : 0.45;
    g.connect(this.hitGain);
    const nodes: AudioNode[] = [g];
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
