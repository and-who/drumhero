import type { ComboDrone } from '../core/combo';
import type { IAudioEngine } from '../core/contracts';
import type { Hand, ScheduledClick, ScheduledNote, Settings, ThemeId } from '../core/model';
import type { PreviewStroke } from '../core/preview';
import {
  DRONE_FREQS,
  THEME_SOUNDS,
  THIRD_FREQ,
  droneShaperCurve,
  makeNoiseBurst,
  makePluck,
  makeTone,
  type ThemeSound,
  type ThirdSpec,
  type ToneSpec,
} from './themeSounds';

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

/** Time constants in s: voices swell in slowly and fall back faster (a miss), a stopped run fades out. */
const DRONE_SWELL_SEC = 2;
const DRONE_FALL_SEC = 0.8;
const DRONE_RELEASE_SEC = 1.2;
/** Time constant in s of the click and preview fade with the combo (challenge runs). */
const GUIDE_FADE_SEC = 0.3;
/** Dry share of the drone; it goes fully into the hall on top. */
const DRONE_DRY = 0.35;

/** Combo echo: repeats get darker (lowpass) and each one quieter than the one before. */
const ECHO_CUTOFF = 2500;
const ECHO_FEEDBACK = 0.35;
const ECHO_PAN = 0.8;
const ECHO_MAX_DELAY_SEC = 1;

interface Drone {
  oscillators: OscillatorNode[];
  voices: GainNode[];
  filter: BiquadFilterNode;
  out: GainNode;
  /** Input of the plucked tone: a little dry and fully into the hall, past the lowpass. */
  pluckIn: GainNode;
  /** Level of the held third (third stage), past the drone's lowpass like the pluck. */
  third: GainNode;
  /** The theme the drone was started with; it keeps its sound until it is released. */
  sound: ThemeSound;
  pluck: AudioBuffer;
  /** Every other node, disconnected once the drone has stopped. */
  nodes: AudioNode[];
  last: ComboDrone;
}

/** Preview of a note: a short woodblock-like tok, clearly apart from the stroke sounds and the click. */
const PREVIEW_TONE: ToneSpec = { from: 820, to: 780, decay: 0.025, gain: 0.7, partials: [1, 2.1] };
const PREVIEW_PAN: Record<Hand, number> = { L: -0.5, R: 0.5 };

/** Each stroke is detuned by a random amount up to this many cents, so repeated strokes sound less mechanical. */
const HIT_DETUNE_CENTS = 30;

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
  /** Combo echo: a 16th ping-pong delay, first repeat left, the next right. */
  private echoIn: GainNode | null = null;
  private echoDelays: DelayNode[] = [];
  private drone: Drone | null = null;
  private theme: ThemeId = 'techno';
  /** Rendered sounds per theme, built on first use. */
  private themeBuffers: Partial<Record<ThemeId, { noise?: AudioBuffer; tone?: AudioBuffer; pluck: AudioBuffer }>> = {};
  private previewGain: GainNode | null = null;
  private previewPan: Partial<Record<Hand, StereoPannerNode>> = {};
  private clickBuffers: Partial<Record<ScheduledClick['kind'], AudioBuffer>> = {};
  private previewBuffer: AudioBuffer | null = null;
  private scheduled = new Set<AudioBufferSourceNode>();
  private volumes: Settings['volumes'] = { master: 1, click: 0.7, hit: 0.6, preview: 0 };
  /** Factor on click and preview volume (see setGuideLevel). */
  private guideLevel = 1;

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
      this.previewGain = ctx.createGain();
      this.clickGain.connect(this.masterGain);
      this.hitGain.connect(this.masterGain);
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = makeReverbImpulse(ctx, REVERB_SECONDS);
      this.reverb.connect(this.hitGain);
      this.droneReverb = ctx.createConvolver();
      this.droneReverb.buffer = makeReverbImpulse(ctx, DRONE_REVERB_SECONDS);
      this.droneReverb.connect(this.hitGain);
      this.buildEcho(ctx, this.hitGain);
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

  /**
   * Echo for the strokes: input → lowpass → delay → left, → delay → right, and from there back into
   * the first delay, so the repeats alternate left and right and fade out.
   */
  private buildEcho(ctx: AudioContext, out: AudioNode): void {
    const input = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = ECHO_CUTOFF;
    const left = ctx.createDelay(ECHO_MAX_DELAY_SEC);
    const right = ctx.createDelay(ECHO_MAX_DELAY_SEC);
    const panLeft = ctx.createStereoPanner();
    panLeft.pan.value = -ECHO_PAN;
    const panRight = ctx.createStereoPanner();
    panRight.pan.value = ECHO_PAN;
    const feedback = ctx.createGain();
    feedback.gain.value = ECHO_FEEDBACK;
    const second = ctx.createGain();
    second.gain.value = ECHO_FEEDBACK;
    input.connect(tone).connect(left);
    left.connect(panLeft).connect(out);
    left.connect(second).connect(right);
    right.connect(panRight).connect(out);
    right.connect(feedback).connect(left);
    this.echoIn = input;
    this.echoDelays = [left, right];
  }

  setEchoTime(seconds: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = Math.max(0.01, Math.min(ECHO_MAX_DELAY_SEC, seconds));
    for (const d of this.echoDelays) {
      if (Math.abs(d.delayTime.value - t) < 1e-4) continue;
      d.delayTime.setTargetAtTime(t, ctx.currentTime, 0.05);
    }
  }

  setTheme(theme: ThemeId): void {
    this.theme = theme;
  }

  /** The rendered sounds of a theme; rendering takes a moment, so only once per theme. */
  private buffersOf(ctx: AudioContext, theme: ThemeId) {
    let bufs = this.themeBuffers[theme];
    if (!bufs) {
      const { drum, pluck } = THEME_SOUNDS[theme];
      bufs = {
        ...(drum.noise ? { noise: makeNoiseBurst(ctx, drum.noise) } : {}),
        ...(drum.tone ? { tone: makeTone(ctx, drum.tone) } : {}),
        pluck: makePluck(ctx, pluck),
      };
      this.themeBuffers[theme] = bufs;
    }
    return bufs;
  }

  playHit(gain: number, reverb = 0, echo = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.strike(ctx, gain, reverb, echo, ctx.currentTime, null);
  }

  scheduleStroke(stroke: PreviewStroke): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.strike(ctx, stroke.gain, 0, 0, Math.max(stroke.time, ctx.currentTime), PREVIEW_PAN[stroke.hand]);
  }

  /**
   * The theme's stroke sound at clock time `when`, optionally panned. Scheduled strokes (with a pan)
   * are stopped by cancelScheduled().
   */
  private strike(ctx: AudioContext, gain: number, reverb: number, echo: number, when: number, pan: number | null): void {
    if (!this.hitGain) return;
    const bufs = this.buffersOf(ctx, this.theme);
    const spec = THEME_SOUNDS[this.theme].drum;
    const g = ctx.createGain();
    g.gain.value = gain;
    const nodes: AudioNode[] = [g];
    if (pan === null) g.connect(this.hitGain);
    else {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      g.connect(panner).connect(this.hitGain);
      nodes.push(panner);
    }
    const send = Math.max(reverb, spec.reverb ?? 0);
    if (send > 0 && this.reverb) {
      // The send only feeds the stroke in; the tail keeps ringing in the convolver after it ends.
      const sendGain = ctx.createGain();
      sendGain.gain.value = send;
      g.connect(sendGain).connect(this.reverb);
      nodes.push(sendGain);
    }
    if (echo > 0 && this.echoIn) {
      const echoGain = ctx.createGain();
      echoGain.gain.value = echo;
      g.connect(echoGain).connect(this.echoIn);
      nodes.push(echoGain);
    }
    const detune = (Math.random() * 2 - 1) * HIT_DETUNE_CENTS;
    let pending = 0;
    const play = (src: AudioBufferSourceNode, ...chain: AudioNode[]) => {
      src.detune.value = detune;
      pending++;
      let node: AudioNode = src;
      for (const n of chain) node = node.connect(n);
      node.connect(g);
      nodes.push(src, ...chain);
      src.onended = () => {
        this.scheduled.delete(src);
        if (--pending === 0) for (const n of nodes) n.disconnect();
      };
      if (pan !== null) this.scheduled.add(src);
      src.start(when);
    };
    if (bufs.noise && spec.noise) {
      const src = ctx.createBufferSource();
      src.buffer = bufs.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = spec.noise.filter;
      // The filter follows the detune so the noise shifts along with the tone.
      filter.frequency.value = spec.noise.freq * 2 ** (detune / 1200);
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
    if (
      last.brightness === drone.brightness &&
      last.pluck === drone.pluck &&
      last.third === drone.third &&
      last.voices.every((v, i) => v === drone.voices[i])
    ) {
      return;
    }
    d.last = drone;
    const t = ctx.currentTime;
    d.voices.forEach((g, i) => {
      const to = drone.voices[i] ?? 0;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(d.sound.drone.voices[i].gain * to, t, to >= (last.voices[i] ?? 0) ? DRONE_SWELL_SEC : DRONE_FALL_SEC);
    });
    const { closed, open } = d.sound.drone.filter;
    const freq = closed * Math.pow(open / closed, drone.brightness);
    d.filter.frequency.cancelScheduledValues(t);
    d.filter.frequency.setTargetAtTime(freq, t, drone.brightness >= last.brightness ? DRONE_SWELL_SEC : DRONE_FALL_SEC);
    if (drone.third !== last.third) {
      d.third.gain.cancelScheduledValues(t);
      d.third.gain.setTargetAtTime(d.sound.third.gain * drone.third, t, drone.third > last.third ? DRONE_SWELL_SEC : DRONE_FALL_SEC);
    }
  }

  scheduleDronePluck(time: number): void {
    const ctx = this.ctx;
    const d = this.drone;
    if (!ctx || !d || d.last.pluck === 0) return;
    const src = ctx.createBufferSource();
    src.buffer = d.pluck;
    const g = ctx.createGain();
    g.gain.value = d.sound.pluck.gain * d.last.pluck;
    src.connect(g).connect(d.pluckIn);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
    };
    // Plucks still ahead die with the drone's nodes when it is released.
    src.start(Math.max(time, ctx.currentTime));
  }

  /**
   * Builds the drone of the current theme silent: voices → waveshaper (if the theme overdrives or
   * crushes) → lowpass (swept by an LFO) → dry and into the long hall.
   */
  private startDrone(ctx: AudioContext): Drone {
    const sound = THEME_SOUNDS[this.theme];
    const spec = sound.drone;
    const out = ctx.createGain();
    out.gain.value = 1;
    const dry = ctx.createGain();
    dry.gain.value = DRONE_DRY;
    out.connect(dry).connect(this.hitGain!);
    if (this.droneReverb) out.connect(this.droneReverb);
    // The plucked tone skips the lowpass and goes into the hall with only a little of it dry.
    const pluckIn = ctx.createGain();
    const pluckDry = ctx.createGain();
    pluckDry.gain.value = sound.pluck.dry;
    pluckIn.connect(pluckDry).connect(this.hitGain!);
    if (this.droneReverb) pluckIn.connect(this.droneReverb);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.filter.closed;
    filter.Q.value = spec.filter.q;
    filter.connect(out);
    const nodes: AudioNode[] = [filter, out, dry, pluckIn, pluckDry];
    let voiceOut: AudioNode = filter;
    if (spec.drive || spec.crush) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = droneShaperCurve(spec);
      shaper.oversample = '4x';
      shaper.connect(filter);
      nodes.push(shaper);
      voiceOut = shaper;
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = spec.filter.lfoHz;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = spec.filter.lfoDepth;
    lfo.connect(lfoDepth).connect(filter.frequency);
    nodes.push(lfoDepth);
    const oscillators: OscillatorNode[] = [lfo];
    const voices = spec.voices.map((v, i) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(voiceOut);
      for (const detune of [-spec.detuneCents, spec.detuneCents]) {
        const osc = ctx.createOscillator();
        osc.type = v.type;
        osc.frequency.value = DRONE_FREQS[i];
        osc.detune.value = detune;
        osc.connect(g);
        oscillators.push(osc);
      }
      return g;
    });
    const third = this.startThird(ctx, sound.third, oscillators, nodes);
    for (const osc of oscillators) osc.start();
    return {
      oscillators,
      voices,
      filter,
      out,
      pluckIn,
      third,
      sound,
      pluck: this.buffersOf(ctx, this.theme).pluck,
      nodes: [...oscillators, ...voices, ...nodes],
      last: { voices: voices.map(() => 0), brightness: 0, pluck: 0, third: 0 },
    };
  }

  /**
   * The held third, silent until the third stage: two detuned oscillators with a vibrato → its level
   * → its own lowpass → a little dry and fully into the hall. Adds its oscillators and nodes to the lists.
   */
  private startThird(ctx: AudioContext, spec: ThirdSpec, oscillators: OscillatorNode[], nodes: AudioNode[]): GainNode {
    const level = ctx.createGain();
    level.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = spec.cutoff;
    const dry = ctx.createGain();
    dry.gain.value = spec.dry;
    level.connect(tone).connect(dry).connect(this.hitGain!);
    if (this.droneReverb) tone.connect(this.droneReverb);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = spec.vibrato.hz;
    const depth = ctx.createGain();
    depth.gain.value = spec.vibrato.cents;
    vibrato.connect(depth);
    oscillators.push(vibrato);
    for (const detune of [-spec.detuneCents / 2, spec.detuneCents / 2]) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = THIRD_FREQ;
      osc.detune.value = detune;
      depth.connect(osc.detune);
      osc.connect(level);
      oscillators.push(osc);
    }
    nodes.push(level, tone, dry, depth);
    return level;
  }

  /** Fades the drone out and stops it once it is inaudible; the hall rings on by itself. */
  private releaseDrone(): void {
    const ctx = this.ctx;
    const d = this.drone;
    if (!ctx || !d) return;
    this.drone = null;
    const t = ctx.currentTime;
    for (const g of [d.out, d.pluckIn, d.third]) {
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

  setGuideLevel(level: number): void {
    if (level === this.guideLevel) return;
    this.guideLevel = level;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [node, volume] of [
      [this.clickGain, this.volumes.click],
      [this.previewGain, this.volumes.preview],
    ] as const) {
      if (!node) continue;
      node.gain.cancelScheduledValues(t);
      node.gain.setTargetAtTime(volume * level, t, GUIDE_FADE_SEC);
    }
  }

  setVolumes(v: Settings['volumes']): void {
    this.volumes = { ...v };
    if (this.masterGain) this.masterGain.gain.value = v.master;
    if (this.clickGain) {
      this.clickGain.gain.cancelScheduledValues(0);
      this.clickGain.gain.value = v.click * this.guideLevel;
    }
    if (this.hitGain) this.hitGain.gain.value = v.hit;
    if (this.previewGain) {
      this.previewGain.gain.cancelScheduledValues(0);
      this.previewGain.gain.value = v.preview * this.guideLevel;
    }
  }

  cancelScheduled(): void {
    this.releaseDrone();
    // onended stays: it fires on stop() too and disconnects the rest of each sound's nodes.
    for (const src of this.scheduled) {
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
