/**
 * LEAK procedural audio engine.
 *
 * Every sound is synthesised in Web Audio with layered voices, saturation, a
 * generated room impulse response, a master limiter and per-hit variation.
 * Any named event can later be replaced by a decoded sample without changing
 * game code: audio.registerSample('hit_heavy', '/sounds/hit_heavy.webm').
 */

import { Music } from './music';

export type SoundEvent =
  | 'hit_light'
  | 'hit_medium'
  | 'hit_heavy'
  | 'slam'
  | 'launch'
  | 'whoosh_light'
  | 'whoosh_heavy'
  | 'dash'
  | 'block'
  | 'parry'
  | 'breaker'
  | 'awaken'
  | 'ko'
  | 'lightning'
  | 'round_start'
  | 'round_end'
  | 'ui_click'
  | 'ui_back'
  | 'ui_confirm'
  | 'land'
  | 'getup'
  | 'thunder'
  | 'combo'
  | 'shatter'
  | 'cipher_rewrite'
  | 'cipher_echo'
  | 'cipher_dive'
  | 'cipher_slash'
  | 'horn'
  | 'fan'
  | 'rubble'
  | 'pickup';

export interface PlayOptions {
  power?: number;
  pan?: number;
  char?: 'rook' | 'cable' | 'blastforge' | 'cipher' | 'bloodking' | 'voltstrike' | 'halfsword' | 'coldforge' | 'epochus' | 'lavaeyes' | 'skullbash' | 'shipking' | 'wockee' | 'cassian' | 'silhouette' | 'widow' | 'vex' | 'gunner' | 'echo' | 'marcus' | 'reflect' | 'gravity' | 'voidbane' | 'spinover' | 'og' | 'au' | 'sup' | 'f88' | 'f666' | 'robo' | 'prime' | 'weak' | 'atomic' | 'oblivion' | 'ante' | 'farid' | 'architect' | 'prism';
}

type AnyAudioContext = AudioContext;

interface ReverbSetting {
  wet: number;
  tail: number;
}
const REVERB: Record<SoundEvent, ReverbSetting> = {
  hit_light: { wet: 0.16, tail: 0.18 },
  hit_medium: { wet: 0.22, tail: 0.25 },
  hit_heavy: { wet: 0.32, tail: 0.45 },
  slam: { wet: 0.4, tail: 0.8 },
  launch: { wet: 0.26, tail: 0.3 },
  whoosh_light: { wet: 0.1, tail: 0.12 },
  whoosh_heavy: { wet: 0.16, tail: 0.2 },
  dash: { wet: 0.1, tail: 0.12 },
  block: { wet: 0.18, tail: 0.18 },
  parry: { wet: 0.5, tail: 0.7 },
  breaker: { wet: 0.32, tail: 0.45 },
  awaken: { wet: 0.45, tail: 1.0 },
  ko: { wet: 0.5, tail: 1.0 },
  lightning: { wet: 0.3, tail: 0.45 },
  round_start: { wet: 0.28, tail: 0.45 },
  round_end: { wet: 0.32, tail: 0.6 },
  ui_click: { wet: 0.07, tail: 0.08 },
  ui_back: { wet: 0.07, tail: 0.08 },
  ui_confirm: { wet: 0.16, tail: 0.25 },
  land: { wet: 0.16, tail: 0.2 },
  getup: { wet: 0.1, tail: 0.15 },
  thunder: { wet: 0.42, tail: 0.9 },
  combo: { wet: 0.14, tail: 0.12 },
  shatter: { wet: 0.3, tail: 0.35 },
  cipher_rewrite: { wet: 0.34, tail: 0.4 },
  cipher_echo: { wet: 0.36, tail: 0.45 },
  cipher_dive: { wet: 0.26, tail: 0.35 },
  cipher_slash: { wet: 0.16, tail: 0.2 },
  horn: { wet: 0.5, tail: 1.2 },
  fan: { wet: 0.2, tail: 0.3 },
  rubble: { wet: 0.4, tail: 0.8 },
  pickup: { wet: 0.2, tail: 0.3 },
};

interface SampleEntry {
  url: string;
  buffer: AudioBuffer | null;
  loading: boolean;
  failed: boolean;
}

interface Voice {
  input: GainNode;
  nodes: AudioNode[];
  cleanup: () => void;
}

interface NoiseOpts {
  type: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
  gain: number;
  attack?: number;
  hold?: number;
  /** Optional linear swell before the main attack, useful for risers. */
  swellTo?: number;
  /** Skip the trailing decay and cut at dur instead. */
  cut?: boolean;
}

interface ToneOpts {
  gain: number;
  attack?: number;
  hold?: number;
  swellTo?: number;
  slideCurve?: 'exp' | 'lin';
  filter?: { type: BiquadFilterType; f0: number; f1?: number; q?: number };
  vibrato?: { rate: number; depth: number };
  curve?: WaveShaperNode;
}

const MAX_VOICES = 28;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export class AudioEngine {
  private ctx: AnyAudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private dryBus: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private wetBus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private satCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private volume = 0.85;
  private muted = false;
  private wantAmbience = false;
  private intensity = 0;
  private activeVoices = 0;
  private levelData: Float32Array<ArrayBuffer> | null = null;

  private samples = new Map<SoundEvent, SampleEntry>();
  private ambNodes: AudioNode[] = [];
  private intensityNodes: AudioNode[] = [];
  private ambGain: GainNode | null = null;
  private ambSources: AudioScheduledSourceNode[] = [];
  private intensityGain: GainNode | null = null;
  private graphReady = false;

  constructor() {
    // Graph creation is deferred to unlock() so browsers never warn about a
    // blocked AudioContext before the first gesture.
  }

  get unlocked(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Call from a real user gesture. Safe to call repeatedly. */
  async unlock(): Promise<void> {
    try {
      if (!this.ctx) {
        const w = window as unknown as {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        };
        const Ctor = w.AudioContext ?? w.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
        this.buildGraph();
      }
      if (this.ctx.state !== 'running') {
        await this.ctx.resume();
      }
      if (this.ctx.state === 'running') {
        if (!this.graphReady) this.buildGraph();
        this.startIntensityLayer();
        if (this.wantAmbience) this.startAmbience();
        if (this.dryBus) this.music.attach(this.ctx, this.dryBus);
        void this.loadPendingSamples();
      }
    } catch {
      // Audio is a progressive enhancement; the game still runs without it.
    }
  }

  private buildGraph(): void {
    const ctx = this.ctx;
    if (!ctx || this.graphReady) return;

    this.satCurve = this.makeSaturationCurve(2.4);

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 0.92;
    this.wetBus = ctx.createGain();
    this.wetBus.gain.value = 0.9;
    this.convolver = ctx.createConvolver();
    this.convolver.normalize = true;
    this.convolver.buffer = this.makeImpulse(1.45);

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.12;

    // Soft clipper after the limiter catches rare stacked peaks on mobile.
    const safety = ctx.createWaveShaper();
    safety.curve = this.makeSaturationCurve(1.25);
    safety.oversample = 'none';

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.6;
    this.levelData = new Float32Array(this.analyser.fftSize);

    this.dryBus.connect(this.limiter);
    this.wetBus.connect(this.limiter);
    this.convolver.connect(this.wetBus);
    this.limiter.connect(safety);
    safety.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.noiseBuf = this.makeNoiseBuffer(2.5);
    this.graphReady = true;
  }

  // ------------------------------------------------------------------ buffers

  private makeSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
    const n = 2049;
    const curve = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private makeNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.22 + white * 0.78;
      data[i] = white * 0.62 + last * 0.38;
    }
    return buf;
  }

  /** Decaying stereo noise with darker tail: a synthetic small concrete room. */
  private makeImpulse(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      let lp2 = 0;
      // A few early reflections give the room a size before the diffuse tail.
      const taps = [0.011, 0.019, 0.031, 0.047, 0.071].map((t) => ({
        at: Math.floor((t + ch * 0.0013) * rate),
        amp: 0.42 + Math.random() * 0.2,
      }));
      for (let i = 0; i < len; i++) {
        const p = i / len;
        const n = Math.random() * 2 - 1;
        // Cutoff falls through the tail; two one-poles keep it smooth.
        const k = 0.62 * Math.pow(0.16, p);
        lp += (n - lp) * k;
        lp2 += (lp - lp2) * k;
        const decay = Math.pow(1 - p, 2.3) * Math.exp(-p * 2.1);
        let v = lp2 * decay;
        for (const tap of taps) {
          if (i === tap.at) v += tap.amp * (ch === 0 ? 0.6 : 0.45);
        }
        // Stereo decorrelation with shared low end.
        data[i] = v * (ch === 0 ? 0.74 : 0.7);
      }
    }
    return buf;
  }

  // -------------------------------------------------------------------- voices

  private openVoice(duration: number, event: SoundEvent, opts: PlayOptions, dry = 1): Voice | null {
    const ctx = this.ctx;
    if (!ctx || !this.graphReady || !this.dryBus || !this.convolver || !this.satCurve) return null;
    if (this.activeVoices >= MAX_VOICES) return null;

    const input = ctx.createGain();
    input.gain.value = 1;

    const panner = ctx.createStereoPanner();
    const pan = clamp(opts.pan ?? 0, -1, 1);
    panner.pan.value = pan;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.satCurve;
    shaper.oversample = 'none';

    const dryGain = ctx.createGain();
    dryGain.gain.value = dry;

    const send = REVERB[event];
    const wetGain = ctx.createGain();
    wetGain.gain.value = send.wet;

    input.connect(panner);
    panner.connect(shaper);
    shaper.connect(dryGain);
    shaper.connect(wetGain);
    dryGain.connect(this.dryBus);
    wetGain.connect(this.convolver);

    this.activeVoices++;
    const nodes: AudioNode[] = [input, panner, shaper, dryGain, wetGain];
    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* node already disconnected */
        }
      }
    };
    const ms = Math.max(30, (duration + send.tail) * 1000 + 90);
    window.setTimeout(cleanup, ms);
    return { input, nodes, cleanup };
  }

  private noise(v: Voice, t: number, dur: number, o: NoiseOpts): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type;
    filter.frequency.setValueAtTime(Math.max(10, o.f0), t);
    if (o.f1 !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t + dur);
    }
    filter.Q.value = o.q ?? 0.9;
    const g = ctx.createGain();
    const attack = o.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, t);
    if (o.swellTo !== undefined) {
      g.gain.linearRampToValueAtTime(Math.max(0.0002, o.swellTo), t + dur * 0.82);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), t + dur);
      if (!o.cut) g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
    } else {
      g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), t + attack);
      if (o.hold && o.hold > 0) {
        g.gain.setValueAtTime(Math.max(0.0002, o.gain), t + attack + o.hold);
        if (!o.cut) g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      } else if (!o.cut) {
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      }
    }
    src.connect(filter);
    filter.connect(g);
    g.connect(v.input);
    const offset = Math.random() * 1.5;
    src.start(t, offset);
    src.stop(t + dur + 0.08);
    v.nodes.push(src, filter, g);
  }

  private tone(
    v: Voice,
    t: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    o: ToneOpts,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(12, f0), t);
    const curve = o.slideCurve ?? 'exp';
    if (Math.abs(f1 - f0) > 0.01) {
      if (curve === 'lin') osc.frequency.linearRampToValueAtTime(Math.max(12, f1), t + dur);
      else osc.frequency.exponentialRampToValueAtTime(Math.max(12, f1), t + dur);
    }
    let out: AudioNode = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter.type;
      f.frequency.setValueAtTime(Math.max(10, o.filter.f0), t);
      if (o.filter.f1 !== undefined) {
        f.frequency.exponentialRampToValueAtTime(Math.max(10, o.filter.f1), t + dur);
      }
      f.Q.value = o.filter.q ?? 0.8;
      out.connect(f);
      out = f;
      v.nodes.push(f);
    }
    if (o.curve) {
      // Caller-provided shaper (not currently shared with the voice chain).
      out.connect(o.curve);
      out = o.curve;
      v.nodes.push(o.curve);
    }
    const g = ctx.createGain();
    const attack = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    if (o.swellTo !== undefined) {
      g.gain.linearRampToValueAtTime(Math.max(0.0002, o.swellTo), t + dur * 0.82);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), t + dur * 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), t + attack);
      if (o.hold && o.hold > 0) g.gain.setValueAtTime(Math.max(0.0002, o.gain), t + attack + o.hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    out.connect(g);
    g.connect(v.input);
    v.nodes.push(osc, g);
    if (o.vibrato) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = o.vibrato.rate;
      const depth = ctx.createGain();
      depth.gain.value = o.vibrato.depth;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.03);
      v.nodes.push(lfo, depth);
    }
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  private crackle(v: Voice, t: number, span: number, count: number, gain: number): void {
    for (let i = 0; i < count; i++) {
      const at = t + Math.random() * span;
      const dur = 0.008 + Math.random() * 0.022;
      this.noise(v, at, dur, {
        type: 'highpass',
        f0: 2400 + Math.random() * 3600,
        gain: gain * (0.45 + Math.random() * 0.65),
        attack: 0.0006,
      });
    }
  }

  private sampleBelongs(event: SoundEvent): SampleEntry | null {
    const e = this.samples.get(event);
    return e && e.buffer ? e : null;
  }

  private playSample(entry: SampleEntry, event: SoundEvent, opts: PlayOptions): void {
    const ctx = this.ctx;
    if (!ctx || !entry.buffer) return;
    const varPitch = 1 + (Math.random() * 2 - 1) * 0.045;
    const rate = varPitch;
    const dur = entry.buffer.duration / rate;
    const v = this.openVoice(dur, event, opts, 0.95);
    if (!v) return;
    const src = ctx.createBufferSource();
    src.buffer = entry.buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    const t = ctx.currentTime + 0.005;
    const power = clamp(opts.power ?? 1, 0.2, 2);
    const peak = 0.92 * (0.86 + 0.14 * power) * (0.93 + Math.random() * 0.12);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.setValueAtTime(peak, Math.max(t + 0.005, t + dur - 0.02));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.005);
    src.connect(g);
    g.connect(v.input);
    src.start(t);
    src.stop(t + dur + 0.03);
    v.nodes.push(src, g);
  }

  // ------------------------------------------------------------------ playback

  play(event: SoundEvent, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.graphReady) return;
    if (this.muted) return;

    const sample = this.sampleBelongs(event);
    if (sample) {
      this.playSample(sample, event, opts);
      return;
    }

    const t = ctx.currentTime + 0.006;
    const power = clamp(opts.power ?? 1, 0.2, 2);
    const char = opts.char;
    const amp = 0.86 + 0.14 * power;

    switch (event) {
      case 'hit_light': {
        const v = this.openVoice(0.34, event, opts);
        if (!v) return;
        const p = this.pitch(0.07);
        const sub = 0.6 * amp * this.level(0.09);
        this.tone(v, t, 'sine', 142 * p, 54 * p, 0.15, { gain: sub, attack: 0.003 });
        this.tone(v, t, 'triangle', 290 * p, 120 * p, 0.055, { gain: 0.16 * amp, attack: 0.002 });
        this.noise(v, t, 0.038, { type: 'highpass', f0: 2100 * p, f1: 4300, gain: 0.4 * amp, attack: 0.001 });
        this.noise(v, t, 0.08, { type: 'bandpass', f0: 840 * p, f1: 480, q: 1.15, gain: 0.38 * amp });
        this.charColor(v, t, char, 'light', amp);
        break;
      }
      case 'hit_medium': {
        const v = this.openVoice(0.46, event, opts);
        if (!v) return;
        const p = this.pitch(0.065);
        this.tone(v, t, 'sine', 124 * p, 43 * p, 0.24, { gain: 0.86 * amp * this.level(0.08), attack: 0.003 });
        this.tone(v, t, 'triangle', 230 * p, 88 * p, 0.11, { gain: 0.24 * amp, attack: 0.003 });
        this.noise(v, t, 0.055, { type: 'highpass', f0: 1500 * p, f1: 3100, gain: 0.46 * amp, attack: 0.001 });
        this.noise(v, t, 0.13, { type: 'bandpass', f0: 640 * p, f1: 390, q: 1.05, gain: 0.52 * amp, hold: 0.012 });
        this.charColor(v, t, char, 'medium', amp);
        break;
      }
      case 'hit_heavy': {
        const v = this.openVoice(0.82, event, opts);
        if (!v) return;
        const p = this.pitch(0.06);
        this.tone(v, t, 'sine', 104 * p, 33 * p, 0.48, { gain: 1.04 * amp * this.level(0.06), attack: 0.004 });
        this.tone(v, t, 'sine', 58 * p, 31 * p, 0.62, { gain: 0.42 * amp, attack: 0.012 });
        this.tone(v, t, 'sawtooth', 132 * p, 48 * p, 0.18, {
          gain: 0.15 * amp,
          filter: { type: 'lowpass', f0: 900, f1: 220 },
        });
        this.noise(v, t, 0.095, { type: 'highpass', f0: 1150 * p, f1: 2600, gain: 0.6 * amp, attack: 0.001 });
        this.noise(v, t, 0.23, { type: 'bandpass', f0: 460 * p, f1: 235, q: 0.95, gain: 0.66 * amp, hold: 0.025 });
        this.crackle(v, t + 0.01, 0.11, 3, 0.15 * amp);
        this.charColor(v, t, char, 'heavy', amp);
        break;
      }
      case 'slam': {
        const v = this.openVoice(1.25, event, opts);
        if (!v) return;
        const p = this.pitch(0.035);
        this.tone(v, t, 'sine', 72 * p, 25 * p, 0.95, { gain: 1.12 * amp * this.level(0.05), attack: 0.006 });
        this.tone(v, t, 'triangle', 126 * p, 32 * p, 0.24, { gain: 0.5 * amp, attack: 0.004 });
        this.tone(v, t, 'sawtooth', 84 * p, 28 * p, 0.7, {
          gain: 0.26 * amp,
          filter: { type: 'lowpass', f0: 520, f1: 90 },
          attack: 0.01,
        });
        this.noise(v, t, 0.62, { type: 'lowpass', f0: 900, f1: 90, gain: 0.78 * amp, attack: 0.004, hold: 0.05 });
        this.noise(v, t, 0.12, { type: 'highpass', f0: 900, f1: 380, gain: 0.5 * amp, attack: 0.002 });
        this.noise(v, t + 0.09, 0.28, { type: 'bandpass', f0: 1700, f1: 650, q: 1.4, gain: 0.2 * amp, attack: 0.01 });
        this.crackle(v, t + 0.02, 0.25, 6, 0.14 * amp);
        this.echoBoom(v, t + 0.13, 0.42, 0.2 * amp);
        break;
      }
      case 'launch': {
        const v = this.openVoice(0.52, event, opts);
        if (!v) return;
        const p = this.pitch(0.05);
        this.noise(v, t, 0.28, { type: 'bandpass', f0: 260, f1: 1900, q: 1.3, gain: 0.48 * amp, attack: 0.025 });
        this.noise(v, t + 0.04, 0.22, { type: 'highpass', f0: 2400, f1: 5000, gain: 0.16 * amp, attack: 0.02 });
        this.tone(v, t, 'sine', 88 * p, 44 * p, 0.2, { gain: 0.62 * amp, attack: 0.004 });
        this.tone(v, t + 0.02, 'sawtooth', 110 * p, 330 * p, 0.22, {
          gain: 0.16 * amp,
          filter: { type: 'bandpass', f0: 420, f1: 1400, q: 2 },
          attack: 0.03,
        });
        this.charColor(v, t, char, 'medium', amp);
        break;
      }
      case 'whoosh_light': {
        const v = this.openVoice(0.24, event, opts);
        if (!v) return;
        this.noise(v, t, 0.13, { type: 'bandpass', f0: 750, f1: 1900, q: 1.6, gain: 0.17 * amp, swellTo: 0.27 * amp });
        this.noise(v, t + 0.06, 0.15, { type: 'bandpass', f0: 1900, f1: 700, q: 1.5, gain: 0.22 * amp, attack: 0.012 });
        this.noise(v, t, 0.17, { type: 'highpass', f0: 2800, f1: 1800, gain: 0.09 * amp, swellTo: 0.13 * amp });
        break;
      }
      case 'whoosh_heavy': {
        const v = this.openVoice(0.5, event, opts);
        if (!v) return;
        this.noise(v, t, 0.2, { type: 'bandpass', f0: 240, f1: 980, q: 1.35, gain: 0.22 * amp, swellTo: 0.42 * amp });
        this.noise(v, t + 0.17, 0.22, { type: 'bandpass', f0: 1000, f1: 240, q: 1.2, gain: 0.36 * amp, attack: 0.012 });
        this.noise(v, t, 0.32, { type: 'lowpass', f0: 300, f1: 700, gain: 0.24 * amp, swellTo: 0.36 * amp });
        break;
      }
      case 'dash': {
        const v = this.openVoice(0.24, event, opts);
        if (!v) return;
        this.noise(v, t, 0.15, { type: 'bandpass', f0: 600, f1: 3200, q: 1.8, gain: 0.26 * amp, swellTo: 0.34 * amp });
        this.noise(v, t + 0.05, 0.16, { type: 'highpass', f0: 3800, f1: 1600, gain: 0.14 * amp, attack: 0.018 });
        this.tone(v, t, 'sine', 95, 150, 0.14, { gain: 0.12 * amp, attack: 0.03, filter: { type: 'lowpass', f0: 500 } });
        break;
      }
      case 'block': {
        const v = this.openVoice(0.34, event, opts);
        if (!v) return;
        this.tone(v, t, 'sine', 128, 62, 0.11, { gain: 0.56 * amp, attack: 0.002 });
        this.noise(v, t, 0.04, { type: 'highpass', f0: 2600, gain: 0.24 * amp, attack: 0.001 });
        this.metalRing(v, t, [540, 811, 1215], 0.1, 0.085 * amp);
        this.charColor(v, t, char, 'light', amp * 0.8);
        break;
      }
      case 'parry': {
        const v = this.openVoice(0.95, event, opts);
        if (!v) return;
        this.tone(v, t, 'sine', 92, 58, 0.12, { gain: 0.42 * amp, attack: 0.002 });
        this.noise(v, t, 0.16, { type: 'highpass', f0: 4800, f1: 7200, gain: 0.16 * amp, attack: 0.002 });
        const notes = [1568, 2093, 2637, 3136];
        notes.forEach((f, i) => {
          const at = t + i * 0.042;
          this.tone(v, at, 'sine', f, f * 0.998, 0.55, { gain: 0.17 * amp, attack: 0.002 });
          this.tone(v, at, 'triangle', f * 2.01, f * 2, 0.28, { gain: 0.055 * amp, attack: 0.002 });
        });
        this.noise(v, t + 0.02, 0.4, { type: 'bandpass', f0: 5200, f1: 6500, q: 4, gain: 0.07 * amp, attack: 0.02 });
        break;
      }
      case 'breaker': {
        const v = this.openVoice(0.7, event, opts);
        if (!v) return;
        this.noise(v, t, 0.2, { type: 'bandpass', f0: 260, f1: 3400, q: 1.4, gain: 0.5 * amp, swellTo: 0.52 * amp });
        this.tone(v, t, 'sawtooth', 140, 720, 0.19, {
          gain: 0.16 * amp,
          swellTo: 0.2 * amp,
          filter: { type: 'lowpass', f0: 400, f1: 3800 },
        });
        const hitAt = t + 0.19;
        this.tone(v, hitAt, 'sine', 118, 36, 0.4, { gain: 1.0 * amp, attack: 0.003 });
        this.noise(v, hitAt, 0.12, { type: 'highpass', f0: 1400, f1: 3200, gain: 0.62 * amp, attack: 0.001 });
        this.noise(v, hitAt, 0.34, { type: 'bandpass', f0: 800, f1: 220, q: 1, gain: 0.5 * amp, hold: 0.02 });
        this.crackle(v, hitAt, 0.2, 5, 0.18 * amp);
        break;
      }
      case 'awaken': {
        const v = this.openVoice(2.3, event, opts);
        if (!v) return;
        // Sub-bass drop.
        this.tone(v, t, 'sine', 68, 23, 1.65, { gain: 1.0 * amp, attack: 0.01, hold: 0.12 });
        this.tone(v, t, 'triangle', 136, 46, 0.4, { gain: 0.34 * amp, attack: 0.006 });
        // Crash into the drop.
        this.noise(v, t + 0.02, 1.2, { type: 'lowpass', f0: 1400, f1: 110, gain: 0.7 * amp, attack: 0.004, hold: 0.06 });
        this.noise(v, t + 0.01, 0.2, { type: 'highpass', f0: 2000, f1: 6500, gain: 0.26 * amp, attack: 0.004 });
        // Rising choir-like detuned saw stack with vibrato.
        const choir = [110, 164.8, 220, 329.6, 440];
        choir.forEach((f, i) => {
          this.tone(v, t + 0.12, 'sawtooth', f * 0.5, f, 1.35, {
            gain: 0.07 * amp,
            attack: 0.5,
            hold: 0.2,
            swellTo: 0.085 * amp,
            filter: { type: 'lowpass', f0: 260, f1: 2400, q: 1.6 },
            vibrato: { rate: 4.6 + i * 0.31, depth: 3 + i },
          });
        });
        // Shimmer after the swell.
        [880, 1318.5, 1760, 2637].forEach((f, i) => {
          const at = t + 0.62 + i * 0.07;
          this.tone(v, at, 'sine', f, f, 0.95, { gain: 0.085 * amp, attack: 0.012 });
        });
        this.crackle(v, t + 0.3, 1.1, 9, 0.12 * amp);
        break;
      }
      case 'ko': {
        const v = this.openVoice(2.0, event, opts);
        if (!v) return;
        const p = this.pitch(0.03);
        this.tone(v, t, 'sine', 82 * p, 20 * p, 1.45, { gain: 1.15 * amp, attack: 0.005, hold: 0.08 });
        this.tone(v, t, 'triangle', 150 * p, 34 * p, 0.5, { gain: 0.46 * amp, attack: 0.004 });
        this.tone(v, t, 'sawtooth', 96 * p, 22 * p, 1.2, {
          gain: 0.24 * amp,
          filter: { type: 'lowpass', f0: 700, f1: 60 },
          attack: 0.01,
        });
        this.noise(v, t, 1.25, { type: 'lowpass', f0: 4600, f1: 150, gain: 0.62 * amp, attack: 0.004, hold: 0.09 });
        this.noise(v, t, 0.16, { type: 'highpass', f0: 900, f1: 2400, gain: 0.55 * amp, attack: 0.001 });
        this.metalRing(v, t + 0.02, [392, 587, 932], 0.7, 0.05 * amp);
        this.echoBoom(v, t + 0.32, 0.72, 0.22 * amp);
        break;
      }
      case 'lightning': {
        const v = this.openVoice(0.6, event, opts);
        if (!v) return;
        this.crackle(v, t, 0.22, 12, 0.32 * amp);
        this.noise(v, t, 0.055, { type: 'highpass', f0: 3200, f1: 6400, gain: 0.46 * amp, attack: 0.001 });
        this.tone(v, t, 'sawtooth', 1900 * this.pitch(0.15), 240, 0.13, {
          gain: 0.16 * amp,
          filter: { type: 'bandpass', f0: 2400, f1: 800, q: 1.2 },
          attack: 0.001,
        });
        this.tone(v, t, 'sine', 72, 44, 0.34, { gain: 0.32 * amp, attack: 0.015 });
        break;
      }
      case 'thunder': {
        const v = this.openVoice(2.1, event, opts);
        if (!v) return;
        this.crackle(v, t, 0.12, 5, 0.24 * amp);
        this.noise(v, t, 1.65, { type: 'lowpass', f0: 320, f1: 55, q: 0.8, gain: 0.6 * amp, attack: 0.35, hold: 0.25, swellTo: 0.68 * amp });
        this.tone(v, t, 'sine', 48, 26, 1.5, { gain: 0.42 * amp, attack: 0.2 });
        this.echoBoom(v, t + 0.55, 0.9, 0.2 * amp);
        break;
      }
      case 'round_start': {
        const v = this.openVoice(0.85, event, opts);
        if (!v) return;
        [329.6, 440, 659.3].forEach((f, i) => {
          const at = t + i * 0.09;
          this.tone(v, at, 'triangle', f, f, 0.55, { gain: 0.2 * amp, attack: 0.005 });
          this.tone(v, at, 'sine', f * 2, f * 2, 0.32, { gain: 0.06 * amp, attack: 0.003 });
        });
        this.noise(v, t, 0.5, { type: 'highpass', f0: 3500, f1: 6500, gain: 0.09 * amp, swellTo: 0.12 * amp });
        break;
      }
      case 'round_end': {
        const v = this.openVoice(1.35, event, opts);
        if (!v) return;
        [523.3, 392, 261.6].forEach((f, i) => {
          const at = t + i * 0.16;
          this.tone(v, at, 'triangle', f, f * 0.99, 0.85, { gain: 0.2 * amp, attack: 0.006 });
          this.tone(v, at, 'sine', f * 0.5, f * 0.5, 0.85, { gain: 0.16 * amp, attack: 0.01 });
        });
        this.tone(v, t, 'sine', 65, 40, 0.9, { gain: 0.4 * amp, attack: 0.03 });
        break;
      }
      case 'ui_click': {
        const v = this.openVoice(0.12, event, opts);
        if (!v) return;
        this.tone(v, t, 'triangle', 940, 720, 0.065, { gain: 0.15 * amp, attack: 0.002 });
        this.tone(v, t, 'sine', 1880, 1500, 0.04, { gain: 0.05 * amp, attack: 0.002 });
        break;
      }
      case 'ui_back': {
        const v = this.openVoice(0.16, event, opts);
        if (!v) return;
        this.tone(v, t, 'triangle', 620, 390, 0.09, { gain: 0.14 * amp, attack: 0.003 });
        break;
      }
      case 'ui_confirm': {
        const v = this.openVoice(0.45, event, opts);
        if (!v) return;
        [523.3, 784, 1046.5].forEach((f, i) => {
          this.tone(v, t + i * 0.055, 'triangle', f, f, 0.3, { gain: 0.14 * amp, attack: 0.003 });
          this.tone(v, t + i * 0.055, 'sine', f * 2, f * 2, 0.16, { gain: 0.04 * amp, attack: 0.003 });
        });
        break;
      }
      case 'land': {
        const v = this.openVoice(0.32, event, opts);
        if (!v) return;
        this.tone(v, t, 'sine', 124, 52, 0.16, { gain: 0.58 * amp, attack: 0.004 });
        this.noise(v, t, 0.1, { type: 'lowpass', f0: 700, f1: 260, gain: 0.3 * amp, attack: 0.003 });
        this.noise(v, t, 0.035, { type: 'highpass', f0: 2400, gain: 0.1 * amp, attack: 0.001 });
        break;
      }
      case 'getup': {
        const v = this.openVoice(0.34, event, opts);
        if (!v) return;
        this.noise(v, t, 0.22, { type: 'bandpass', f0: 520, f1: 1800, q: 1.1, gain: 0.2 * amp, swellTo: 0.26 * amp });
        this.noise(v, t + 0.05, 0.16, { type: 'highpass', f0: 2600, f1: 1200, gain: 0.07 * amp, attack: 0.02 });
        this.tone(v, t, 'sine', 160, 110, 0.14, { gain: 0.12 * amp, attack: 0.02 });
        break;
      }
      case 'combo': {
        const v = this.openVoice(0.2, event, opts);
        if (!v) return;
        const n = Math.max(0, opts.power ?? 0);
        const base = 1050 * Math.pow(1.06, Math.min(12, n));
        this.tone(v, t, 'sine', base, base * 0.99, 0.11, { gain: 0.15 * amp, attack: 0.002 });
        this.tone(v, t + 0.012, 'triangle', base * 1.5, base * 1.49, 0.09, { gain: 0.08 * amp, attack: 0.002 });
        break;
      }
      case 'shatter': {
        // A pane of glass: the crack, a spray of bright partials, and pieces still landing after.
        const v = this.openVoice(0.9, event, opts); if (!v) return;
        const p = this.pitch(0.08);
        this.noise(v, t, 0.05, { type: 'highpass', f0: 3200, f1: 5200, gain: 0.5 * amp, attack: 0.001 }); this.noise(v, t + 0.02, 0.34, { type: 'highpass', f0: 7200, f1: 4200, gain: 0.26 * amp, attack: 0.002 });
        this.tone(v, t, 'sine', 210 * p, 90 * p, 0.09, { gain: 0.34 * amp, attack: 0.001 });
        [2637, 3310, 4186, 5050, 6270].forEach((f, i) => this.tone(v, t + 0.01 + i * 0.027 + Math.random() * 0.02, 'sine', f * p, f * p * 0.994, 0.22 + Math.random() * 0.2, { gain: 0.06 * amp, attack: 0.001 }));
        this.crackle(v, t + 0.08, 0.5, 14, 0.13 * amp);
        break;
      }
      case 'cipher_rewrite': {
        // Rewrite Step: a bit-crushed digital chirp up, a hard noise snap, then a glassy arrival ping.
        const v = this.openVoice(0.62, event, opts);
        if (!v) return;
        this.tone(v, t, 'sawtooth', 260, 2100, 0.11, { gain: 0.2 * amp, attack: 0.004, filter: { type: 'bandpass', f0: 520, f1: 2600, q: 3.2 } });
        this.tone(v, t + 0.02, 'square', 1500, 340, 0.16, { gain: 0.1 * amp, attack: 0.003, filter: { type: 'highpass', f0: 600 } });
        this.noise(v, t + 0.09, 0.09, { type: 'highpass', f0: 2600, f1: 6400, gain: 0.34 * amp, attack: 0.001 });
        this.tone(v, t + 0.1, 'sine', 132, 42, 0.24, { gain: 0.6 * amp, attack: 0.003 });
        [1480, 2220, 2960].forEach((f, i) => this.tone(v, t + 0.11 + i * 0.018, 'sine', f, f * 0.985, 0.3 - i * 0.05, { gain: 0.075 * amp, attack: 0.002 }));
        this.crackle(v, t, 0.24, 9, 0.14 * amp);
        break;
      }
      case 'cipher_echo': {
        // Echo shard returning: a small glass chime with a bright ping and a shard tick.
        const v = this.openVoice(0.46, event, opts);
        if (!v) return;
        const p = this.pitch(0.06);
        [1568, 2349, 3136, 4698].forEach((f, i) => this.tone(v, t + i * 0.012, 'sine', f * p, f * p * 0.992, 0.32 - i * 0.055, { gain: (0.13 - i * 0.022) * amp, attack: 0.002 }));
        this.noise(v, t, 0.045, { type: 'highpass', f0: 5200, f1: 8200, gain: 0.16 * amp, attack: 0.001 });
        this.tone(v, t, 'triangle', 210, 120, 0.09, { gain: 0.16 * amp, attack: 0.002 });
        this.crackle(v, t + 0.01, 0.1, 3, 0.07 * amp);
        break;
      }
      case 'cipher_dive': {
        // Shard dive: a falling glass slash that ends in a short floor thump.
        const v = this.openVoice(0.55, event, opts);
        if (!v) return;
        const p = this.pitch(0.05);
        this.tone(v, t, 'sawtooth', 1650 * p, 380 * p, 0.16, { gain: 0.18 * amp, attack: 0.003, filter: { type: 'bandpass', f0: 2400, f1: 700, q: 2.4 } });
        this.noise(v, t, 0.17, { type: 'highpass', f0: 5200, f1: 1400, gain: 0.24 * amp, attack: 0.004 });
        this.tone(v, t + 0.12, 'sine', 92 * p, 44 * p, 0.24, { gain: 0.5 * amp, attack: 0.003 });
        this.noise(v, t + 0.12, 0.13, { type: 'lowpass', f0: 900, f1: 260, gain: 0.2 * amp, attack: 0.002 });
        this.crackle(v, t + 0.1, 0.2, 6, 0.12 * amp);
        break;
      }
      case 'horn': {
        // two blasts of a site air horn: a detuned reed pair, no melody
        const v = this.openVoice(1.7, event, opts); if (!v) return;
        for (const at of [0, 0.78]) { for (const f of [233, 294, 296.5]) this.tone(v, t + at, 'sawtooth', f * 0.97, f, 0.62, { gain: 0.11 * amp, attack: 0.03 }); this.noise(v, t + at, 0.6, { type: 'bandpass', f0: 900, f1: 800, q: 1.2, gain: 0.05 * amp, attack: 0.03 }); }
        break;
      }
      case 'fan': {
        const v = this.openVoice(0.8, event, opts); if (!v) return;
        this.noise(v, t, 0.7, { type: 'bandpass', f0: 300, f1: 1900, q: 0.8, gain: 0.55 * amp, attack: 0.03 }); this.tone(v, t, 'triangle', 90, 260, 0.45, { gain: 0.2 * amp, attack: 0.01 }); this.noise(v, t, 0.12, { type: 'lowpass', f0: 260, f1: 90, gain: 0.5 * amp });
        break;
      }
      case 'rubble': {
        const v = this.openVoice(1.5, event, opts); if (!v) return;
        this.tone(v, t, 'sine', 88, 32, 0.45, { gain: 0.7 * amp }); this.noise(v, t, 0.5, { type: 'lowpass', f0: 1500, f1: 160, gain: 0.7 * amp }); for (let i = 0; i < 9; i++) { const at = t + 0.08 + Math.random() * 0.85; this.noise(v, at, 0.07 + Math.random() * 0.06, { type: 'bandpass', f0: 500 + Math.random() * 1500, f1: 260, q: 2, gain: (0.34 - (at - t) * 0.25) * amp }); }
        break;
      }
      case 'pickup': {
        const v = this.openVoice(0.4, event, opts); if (!v) return;
        this.noise(v, t, 0.05, { type: 'highpass', f0: 2400, gain: 0.2 * amp }); this.tone(v, t, 'triangle', 392, 392, 0.12, { gain: 0.2 * amp }); this.tone(v, t + 0.07, 'triangle', 587, 587, 0.22, { gain: 0.22 * amp });
        break;
      }
      case 'cipher_slash': {
        // Rewrite Step release / light chain cut: fast glass whoosh.
        const v = this.openVoice(0.34, event, opts);
        if (!v) return;
        const p = this.pitch(0.08);
        this.noise(v, t, 0.11, { type: 'bandpass', f0: 3600 * p, f1: 1200 * p, q: 1.8, gain: 0.28 * amp, attack: 0.003 });
        this.tone(v, t, 'triangle', 1320 * p, 760 * p, 0.12, { gain: 0.12 * amp, attack: 0.002 });
        this.tone(v, t + 0.03, 'sine', 1980 * p, 1640 * p, 0.14, { gain: 0.06 * amp, attack: 0.002 });
        break;
      }
    }
  }

  // ------------------------------------------------------------ recipe helpers

  private pitch(amount: number): number {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  private level(amount: number): number {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  /** Rook hits are darker and tighter; Cable hits are snappier with live sparks. */
  private charColor(v: Voice, t: number, char: 'rook' | 'cable' | 'blastforge' | 'cipher' | 'bloodking' | 'voltstrike' | 'halfsword' | 'coldforge' | 'epochus' | 'lavaeyes' | 'skullbash' | 'shipking' | 'wockee' | 'cassian' | 'silhouette' | 'widow' | 'vex' | 'gunner' | 'echo' | 'marcus' | 'reflect' | 'gravity' | 'voidbane' | 'spinover' | 'og' | 'au' | 'sup' | 'f88' | 'f666' | 'robo' | 'prime' | 'weak' | 'atomic' | 'oblivion' | 'ante' | 'farid' | 'architect' | 'prism' | undefined, size: 'light' | 'medium' | 'heavy', amp: number): void {
    if (char === 'rook') {
      const mul = size === 'light' ? 0.4 : size === 'medium' ? 0.7 : 1;
      this.tone(v, t, 'triangle', 76, 46, 0.24 * mul + 0.08, { gain: 0.2 * amp * mul, attack: 0.01 });
      this.noise(v, t + 0.004, 0.12, { type: 'bandpass', f0: 310, f1: 160, q: 1.8, gain: 0.22 * amp * mul, attack: 0.006 });
    } else if (char === 'cable') {
      const count = size === 'light' ? 2 : size === 'medium' ? 3 : 6;
      this.crackle(v, t + 0.006, size === 'light' ? 0.06 : 0.11, count, 0.16 * amp);
      this.noise(v, t, 0.028, { type: 'bandpass', f0: 3100, f1: 4600, q: 2.4, gain: 0.2 * amp, attack: 0.001 });
    } else if (char === 'blastforge') {
      // Molten thump plus a short fire crackle so Blastforge hits read heavier than Rook, hotter than Cable.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.tone(v, t, 'sine', 92, 42, 0.22 * mul + 0.08, { gain: 0.26 * amp * mul, attack: 0.008 });
      this.noise(v, t + 0.003, 0.16, { type: 'bandpass', f0: 720, f1: 240, q: 0.9, gain: 0.24 * amp * mul, attack: 0.01 });
      const count = size === 'light' ? 2 : size === 'medium' ? 4 : 7;
      this.crackle(v, t + 0.01, size === 'light' ? 0.06 : 0.12, count, 0.11 * amp);
    } else if (char === 'bloodking') {
      // Mailed fist: a low thud, plate ringing off it, something wet underneath.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.tone(v, t, 'sine', 84, 36, 0.26 * mul + 0.08, { gain: 0.28 * amp * mul, attack: 0.006 });
      this.noise(v, t + 0.012, 0.13, { type: 'lowpass', f0: 1500, f1: 260, q: 3.2, gain: 0.2 * amp * mul, attack: 0.012 });
      this.metalRing(v, t, [610, 1130], 0.1 + 0.1 * mul, 0.035 * amp * mul);
    } else if (char === 'voltstrike') {
      // Whip crack first, then the arc: a tearing buzz that drops in pitch, sparks spitting after it.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.noise(v, t, 0.022, { type: 'highpass', f0: 3600, f1: 8200, gain: 0.34 * amp * mul, attack: 0.0008 });
      this.tone(v, t + 0.003, 'sawtooth', 460, 96, 0.1 + 0.12 * mul, { gain: 0.11 * amp * mul, attack: 0.002, filter: { type: 'bandpass', f0: 1500, q: 1.1 } });
      this.tone(v, t, 'sine', 118, 44, 0.16 + 0.12 * mul, { gain: 0.24 * amp * mul, attack: 0.004 });
      this.crackle(v, t + 0.02, size === 'light' ? 0.08 : 0.2, size === 'light' ? 3 : size === 'medium' ? 6 : 11, 0.17 * amp);
    } else if (char === 'halfsword') {
      // Steel first: a scrape up the edge, a thin ring, and a short breath of the power it drank.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.noise(v, t, 0.07, { type: 'bandpass', f0: 2600, f1: 6400, q: 1.6, gain: 0.26 * amp * mul, attack: 0.002 });
      this.metalRing(v, t + 0.004, [1480, 2230], 0.14 + 0.16 * mul, 0.03 * amp * mul);
      this.tone(v, t, 'triangle', 128, 62, 0.14 + 0.08 * mul, { gain: 0.2 * amp * mul, attack: 0.003 });
    } else if (char === 'coldforge') {
      // A plate-heavy thud, then ice letting go: dry high cracks with a dull glassy ring.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.tone(v, t, 'sine', 88, 38, 0.24 * mul + 0.08, { gain: 0.26 * amp * mul, attack: 0.006 });
      this.noise(v, t + 0.004, 0.05, { type: 'highpass', f0: 5200, f1: 3000, gain: 0.2 * amp * mul, attack: 0.001 });
      this.crackle(v, t + 0.012, size === 'light' ? 0.07 : 0.18, size === 'light' ? 3 : size === 'medium' ? 6 : 12, 0.14 * amp);
      this.tone(v, t + 0.006, 'sine', 2350, 2210, 0.16 + 0.1 * mul, { gain: 0.05 * amp * mul, attack: 0.001 });
    } else if (char === 'epochus') {
      // Felt more than heard: a sub drop that bends down and a hollow fifth hanging over it.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.tone(v, t, 'sine', 104, 27, 0.34 * mul + 0.12, { gain: 0.32 * amp * mul, attack: 0.005 });
      this.tone(v, t + 0.01, 'triangle', 293, 220, 0.22 + 0.2 * mul, { gain: 0.07 * amp * mul, attack: 0.02 });
      this.tone(v, t + 0.01, 'sine', 440, 330, 0.26 + 0.22 * mul, { gain: 0.05 * amp * mul, attack: 0.02 });
      this.noise(v, t, 0.1, { type: 'bandpass', f0: 900, f1: 180, q: 1.1, gain: 0.2 * amp * mul, attack: 0.004 });
    } else if (char === 'lavaeyes') {
      // A dry slap, then the hiss of something very hot landing on something that was not.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.75 : 1;
      this.tone(v, t, 'triangle', 168, 70, 0.12 + 0.06 * mul, { gain: 0.24 * amp * mul, attack: 0.002 });
      this.noise(v, t + 0.012, 0.16 + 0.24 * mul, { type: 'highpass', f0: 3000, f1: 6800, gain: 0.13 * amp * mul, attack: 0.012 });
      this.noise(v, t, 0.2 * mul + 0.06, { type: 'lowpass', f0: 720, f1: 160, gain: 0.24 * amp * mul, attack: 0.004 });
    } else if (char === 'cassian') {
      // A suppressor: mostly air, then the slide.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.noise(v, t, 0.05 + 0.04 * mul, { type: 'bandpass', f0: 1700, f1: 500, q: 0.8, gain: 0.5 * amp * mul, attack: 0.001 });
      this.tone(v, t, 'sine', 150, 48, 0.09 + 0.05 * mul, { gain: 0.34 * amp * mul, attack: 0.001 });
      this.tone(v, t + 0.055, 'square', 2300, 1700, 0.018, { gain: 0.05 * amp * mul, attack: 0.001 });
    } else if (char === 'gravity') {
      // Something heavy arriving from above.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sine', 176, 34, 0.18 + 0.14 * mul, { gain: 0.62 * amp * mul, attack: 0.001 });
      this.noise(v, t + 0.01, 0.12 + 0.1 * mul, { type: 'lowpass', f0: 900, f1: 220, q: 0.8, gain: 0.34 * amp * mul, attack: 0.002 });
    } else if (char === 'voidbane') {
      // A long edge, and the air closing up behind it.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.noise(v, t, 0.05 + 0.04 * mul, { type: 'bandpass', f0: 4600, f1: 1900, q: 2.4, gain: 0.34 * amp * mul, attack: 0.001 });
      this.tone(v, t + 0.01, 'sawtooth', 96, 58, 0.2 + 0.12 * mul, { gain: 0.16 * amp * mul, attack: 0.004 });
    } else if (char === 'spinover') {
      // A fan blade at full speed.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.noise(v, t, 0.06 + 0.05 * mul, { type: 'bandpass', f0: 2200, f1: 5200, q: 1.6, gain: 0.36 * amp * mul, attack: 0.001 });
      this.tone(v, t, 'triangle', 1400, 900, 0.07 + 0.04 * mul, { gain: 0.12 * amp * mul, attack: 0.001 });
    } else if (char === 'og') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sawtooth', 92, 38, 0.12 + 0.12 * mul, { gain: 0.42 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 1400, f1: 420, q: 1.4, gain: 0.4 * amp * mul, attack: 0.001 });
    } else if (char === 'au') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'triangle', 210, 110, 0.12 + 0.12 * mul, { gain: 0.44 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 2600, f1: 1200, q: 1.4, gain: 0.3 * amp * mul, attack: 0.001 });
    } else if (char === 'sup') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'triangle', 330, 160, 0.12 + 0.12 * mul, { gain: 0.34 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 3600, f1: 1500, q: 1.4, gain: 0.34 * amp * mul, attack: 0.001 });
    } else if (char === 'f88') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'triangle', 520, 210, 0.12 + 0.12 * mul, { gain: 0.3 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 5200, f1: 1800, q: 1.4, gain: 0.38 * amp * mul, attack: 0.001 });
    } else if (char === 'f666') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sawtooth', 78, 40, 0.12 + 0.12 * mul, { gain: 0.46 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 900, f1: 300, q: 1.4, gain: 0.42 * amp * mul, attack: 0.001 });
    } else if (char === 'robo') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'square', 240, 90, 0.12 + 0.12 * mul, { gain: 0.22 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 3200, f1: 900, q: 1.4, gain: 0.36 * amp * mul, attack: 0.001 });
    } else if (char === 'prime') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sine', 120, 26, 0.12 + 0.12 * mul, { gain: 0.72 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 500, f1: 140, q: 1.4, gain: 0.42 * amp * mul, attack: 0.001 });
    } else if (char === 'weak') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'triangle', 620, 420, 0.12 + 0.12 * mul, { gain: 0.2 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 3400, f1: 2200, q: 1.4, gain: 0.16 * amp * mul, attack: 0.001 });
    } else if (char === 'atomic') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'square', 70, 34, 0.12 + 0.12 * mul, { gain: 0.34 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 900, f1: 240, q: 1.4, gain: 0.44 * amp * mul, attack: 0.001 });
    } else if (char === 'oblivion') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sawtooth', 58, 26, 0.12 + 0.12 * mul, { gain: 0.44 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 420, f1: 120, q: 1.4, gain: 0.4 * amp * mul, attack: 0.001 });
    } else if (char === 'ante') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'triangle', 520, 880, 0.12 + 0.12 * mul, { gain: 0.24 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 4200, f1: 2400, q: 1.4, gain: 0.24 * amp * mul, attack: 0.001 });
    } else if (char === 'farid') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'square', 130, 52, 0.12 + 0.12 * mul, { gain: 0.3 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 2000, f1: 380, q: 1.4, gain: 0.46 * amp * mul, attack: 0.001 });
    } else if (char === 'architect') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'square', 980, 240, 0.12 + 0.12 * mul, { gain: 0.16 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 5200, f1: 1800, q: 1.4, gain: 0.3 * amp * mul, attack: 0.001 });
    } else if (char === 'prism') {
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sine', 1180, 1760, 0.12 + 0.12 * mul, { gain: 0.24 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.1 * mul, { type: 'bandpass', f0: 6200, f1: 3800, q: 1.4, gain: 0.2 * amp * mul, attack: 0.001 });
    } else if (char === 'echo') {
      // A wire going tight.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'triangle', 1900, 2600, 0.09 + 0.05 * mul, { gain: 0.17 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.03 + 0.03 * mul, { type: 'highpass', f0: 5200, f1: 3600, q: 0.8, gain: 0.3 * amp * mul, attack: 0.001 });
    } else if (char === 'marcus') {
      // Steel, short, and then the weight behind it.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.noise(v, t, 0.03, { type: 'bandpass', f0: 3400, f1: 2300, q: 3, gain: 0.34 * amp * mul, attack: 0.001 });
      this.tone(v, t + 0.006, 'sine', 128, 46, 0.11 + 0.08 * mul, { gain: 0.5 * amp * mul, attack: 0.001 });
    } else if (char === 'reflect') {
      // A pane going.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      for (let i = 0; i < 3; i++) this.tone(v, t + i * 0.021, 'sine', 2300 + i * 790, 1900 + i * 620, 0.12 + 0.1 * mul, { gain: 0.1 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.07 + 0.08 * mul, { type: 'highpass', f0: 6400, f1: 3900, q: 0.7, gain: 0.3 * amp * mul, attack: 0.001 });
    } else if (char === 'vex') {
      // Two clicks of a handle, and a bubble going.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      for (let i = 0; i < 2; i++) this.noise(v, t + i * 0.034, 0.014, { type: 'bandpass', f0: 4200, f1: 3000, q: 2.4, gain: 0.3 * amp * mul, attack: 0.001 });
      this.tone(v, t + 0.02, 'sine', 420, 1250, 0.045, { gain: 0.16 * amp * mul, attack: 0.002 });
    } else if (char === 'gunner') {
      // The barrel first, then the street hearing about it.
      const mul = size === 'light' ? 0.45 : size === 'medium' ? 0.8 : 1;
      this.noise(v, t, 0.05 + 0.05 * mul, { type: 'lowpass', f0: 5200, f1: 700, q: 0.7, gain: 0.62 * amp * mul, attack: 0.001 });
      this.tone(v, t, 'sine', 96, 30, 0.2 + 0.16 * mul, { gain: 0.6 * amp * mul, attack: 0.001 });
      this.noise(v, t + 0.05, 0.3 * mul + 0.06, { type: 'bandpass', f0: 520, f1: 140, q: 0.6, gain: 0.2 * amp * mul, attack: 0.01 });
    } else if (char === 'silhouette') {
      // Cloth first, steel second.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.noise(v, t, 0.1 + 0.06 * mul, { type: 'bandpass', f0: 700, f1: 2400, q: 0.9, gain: 0.26 * amp * mul, attack: 0.02 });
      for (const [f, g] of [[2960, 0.05], [4430, 0.03]]) this.tone(v, t + 0.03, 'sine', f, f * 0.985, 0.2 * mul + 0.08, { gain: g * amp * mul, attack: 0.001 });
    } else if (char === 'widow') {
      // A glass set down, and something with too many feet.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      for (const [f, g] of [[2093, 0.06], [3136, 0.04], [5274, 0.02]]) this.tone(v, t, 'sine', f, f, 0.3 * mul + 0.1, { gain: g * amp * mul, attack: 0.001 });
      for (let i = 0; i < 4; i++) this.noise(v, t + i * 0.022, 0.012, { type: 'highpass', f0: 3400, f1: 5200, q: 0.8, gain: 0.16 * amp * mul, attack: 0.001 });
    } else if (char === 'wockee') {
      // A wet finger on a glass, then the cut.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      for (const [f, g] of [[1244, 0.07], [1864, 0.05], [2793, 0.03]]) this.tone(v, t, 'sine', f, f * 1.004, 0.55 * mul + 0.2, { gain: g * amp * mul, attack: 0.002 });
      this.tone(v, t, 'sine', 96, 30, 0.3 * mul + 0.1, { gain: 0.32 * amp * mul, attack: 0.002 });
      this.noise(v, t, 0.07 + 0.05 * mul, { type: 'highpass', f0: 5200, f1: 9000, q: 0.7, gain: 0.22 * amp * mul, attack: 0.001 });
    } else if (char === 'shipking') {
      // Iron on a hull: a low bell with the sea closing over it.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sine', 82, 34, 0.34 * mul + 0.1, { gain: 0.34 * amp * mul, attack: 0.003 });
      for (const [f, g] of [[196, 0.1], [311, 0.07], [523, 0.04]]) this.tone(v, t + 0.004, 'sine', f, f * 0.985, 0.5 * mul + 0.16, { gain: g * amp * mul, attack: 0.002 });
      this.noise(v, t + 0.03, 0.26 + 0.34 * mul, { type: 'bandpass', f0: 1500, f1: 340, q: 0.7, gain: 0.24 * amp * mul, attack: 0.05 });
    } else if (char === 'skullbash') {
      // Bone on bone: a hollow double knock over a floor-heavy thud and a low growl.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      this.tone(v, t, 'sine', 96, 30, 0.3 * mul + 0.1, { gain: 0.34 * amp * mul, attack: 0.004 });
      for (const [d, f] of [[0, 620], [0.028, 470]]) { this.tone(v, t + d, 'triangle', f, f * 0.72, 0.05, { gain: 0.16 * amp * mul, attack: 0.001 }); this.noise(v, t + d, 0.035, { type: 'bandpass', f0: f * 2.4, f1: f * 1.6, q: 3, gain: 0.3 * amp * mul, attack: 0.001 }); }
      this.tone(v, t + 0.02, 'sawtooth', 74, 48, 0.22 * mul + 0.08, { gain: 0.06 * amp * mul, attack: 0.03 });
    } else if (char === 'cipher') {
      // Glassy crack and a short digital chirp so CIPHER hits read sharp and synthetic.
      const mul = size === 'light' ? 0.5 : size === 'medium' ? 0.8 : 1;
      const p = 1 + (Math.random() * 2 - 1) * 0.07;
      this.tone(v, t, 'sine', 1760 * p, 1480 * p, 0.12 + 0.05 * mul, { gain: 0.14 * amp * mul, attack: 0.001 });
      this.noise(v, t, 0.04, { type: 'highpass', f0: 4200, f1: 7600, gain: 0.22 * amp * mul, attack: 0.001 });
      this.tone(v, t, 'triangle', 190, 92, 0.14, { gain: 0.2 * amp * mul, attack: 0.004 });
      this.crackle(v, t + 0.006, size === 'light' ? 0.05 : 0.1, size === 'light' ? 2 : size === 'medium' ? 4 : 6, 0.1 * amp);
    }
  }

  private metalRing(v: Voice, t: number, freqs: number[], dur: number, gain: number): void {
    for (const f of freqs) {
      this.tone(v, t, 'square', f, f * 0.995, dur, {
        gain,
        attack: 0.001,
        filter: { type: 'bandpass', f0: f, q: 7 },
      });
      this.tone(v, t, 'sine', f * 1.503, f * 1.5, dur * 0.7, { gain: gain * 0.6, attack: 0.001 });
    }
  }

  private echoBoom(v: Voice, t: number, dur: number, gain: number): void {
    this.noise(v, t, dur, { type: 'lowpass', f0: 420, f1: 80, gain, attack: 0.05 });
    this.tone(v, t, 'sine', 52, 29, dur * 0.8, { gain: gain * 1.2, attack: 0.03 });
  }

  // -------------------------------------------------------------------- ambience

  private startIntensityLayer(): void {
    const ctx = this.ctx;
    if (!ctx || !this.graphReady || !this.dryBus || this.intensityGain) return;
    try {
      const gain = ctx.createGain();
      gain.gain.value = this.intensity * 0.075;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      filter.Q.value = 1.4;
      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 48;
      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 72.4;
      const pulse = ctx.createOscillator();
      pulse.type = 'sine';
      pulse.frequency.value = 1.8;
      const pulseGain = ctx.createGain();
      pulseGain.gain.value = 34;
      pulse.connect(pulseGain);
      pulseGain.connect(filter.frequency);
      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(this.dryBus);
      const t = ctx.currentTime;
      oscA.start(t);
      oscB.start(t);
      pulse.start(t);
      this.intensityGain = gain;
      this.intensityNodes.push(gain, filter, oscA, oscB, pulse, pulseGain);
    } catch {
      /* optional layer */
    }
  }

  /** 0..1 crossfade of the tension drone. */
  setIntensity(value: number): void {
    this.intensity = clamp(value, 0, 1);
    const ctx = this.ctx;
    if (ctx && this.intensityGain) {
      const t = ctx.currentTime;
      this.intensityGain.gain.cancelScheduledValues(t);
      this.intensityGain.gain.setTargetAtTime(this.music.playing ? 0 : this.intensity * 0.075, t, 0.25);
    }
  }

  // ----------------------------------------------------------------------- music

  readonly music = new Music();
  private rainLevel = 1; private rainNode: GainNode | null = null;
  /** Match the rain you hear to the rain you see. */
  setRain(level: number): void { if (level === this.rainLevel) return; this.rainLevel = level; if (this.ctx && this.rainNode) this.rainNode.gain.setTargetAtTime(level * 0.7, this.ctx.currentTime, 0.6); }

  private makeRainBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let hp = 0;
      let x1 = 0;
      let lp = 0;
      let lp2 = 0;
      // A slow gust envelope keeps the loop from sounding static.
      const gustRate = 0.13 + ch * 0.037;
      for (let i = 0; i < len; i++) {
        const p = i / len;
        const white = Math.random() * 2 - 1;
        hp = 0.93 * (hp + white - x1);
        x1 = white;
        lp += (hp - lp) * 0.34;
        lp2 += (lp - lp2) * 0.34;
        const gust = 0.78 + 0.2 * Math.sin(p * Math.PI * 2 * gustRate * seconds + ch * 1.7);
        data[i] = lp2 * 0.42 * gust;
      }
      // Discrete drops / pings on the wet concrete add near-field detail.
      const drops = Math.floor(seconds * 34);
      for (let d = 0; d < drops; d++) {
        const at = Math.floor(Math.random() * (len - 400));
        const freq = 900 + Math.random() * 2400;
        const amp = 0.03 + Math.random() * 0.08;
        const durLen = 90 + Math.floor(Math.random() * 160);
        for (let j = 0; j < durLen && at + j < len; j++) {
          const e = Math.exp(-j / (durLen * 0.22));
          data[at + j] += Math.sin((j / rate) * Math.PI * 2 * freq) * e * amp;
        }
      }
    }
    return buf;
  }

  /** Quiet rain bed plus distant city hum. Call after unlock. */
  private rail: { g: GainNode; s: AudioBufferSourceNode } | null = null;
  /** Riding a train: wheels over rail joints, a low rumble and wind. 0 stops it. */
  setRail(level: number): void {
    const ctx = this.ctx; if (!ctx || !this.dryBus || !this.graphReady) return;
    if (level <= 0) { const r = this.rail; this.rail = null; if (r) { r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); r.s.stop(ctx.currentTime + 1.2); } return; }
    if (this.rail) return; const sr = ctx.sampleRate, len = 1.56, n = Math.round(sr * len), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let low = 0, air = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; low += (w - low) * 0.012; air += (w - air) * 0.16; d[i] = low * 2.4 + air * 0.09; } const join = Math.round(sr * 0.06); for (let i = 0; i < join; i++) { const k = i / join; d[i] = d[i] * k + d[n - join + i] * (1 - k) * 0.6; }
      for (const [t, v] of [[0.1, 1], [0.2, 0.8], [0.88, 0.9], [0.98, 0.7]]) for (let i = 0, o = Math.round((t + c * 0.004) * sr); i < sr * 0.09 && o + i < n; i++) { const q = i / sr; d[o + i] += v * Math.exp(-q * 62) * (Math.sin(q * 2 * Math.PI * 118) * 0.5 + (Math.random() * 2 - 1) * 0.16 * Math.exp(-q * 90)); } }
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(0.2 * level, ctx.currentTime, 0.8); s.connect(g); g.connect(this.dryBus); s.start(); this.rail = { g, s };
  }

  setAmbience(on: boolean): void {
    this.wantAmbience = on;
    if (!this.ctx || !this.graphReady) return;
    if (on) this.startAmbience();
    else this.stopAmbience();
  }

  private startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.graphReady || !this.dryBus || this.ambGain || ctx.state !== 'running') return;
    try {
      const master = ctx.createGain();
      master.gain.value = 0.0001;
      const t = ctx.currentTime;
      master.gain.linearRampToValueAtTime(0.1, t + 1.6);

      // Rain bed.
      const rain = ctx.createBufferSource();
      rain.buffer = this.makeRainBuffer(4.0);
      rain.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5600;
      lp.Q.value = 0.4;
      const rainGain = ctx.createGain();
      rainGain.gain.value = this.rainLevel * 0.7;
      this.rainNode = rainGain;

      // Slow stereo sway for the rain bed.
      const sway = ctx.createOscillator();
      sway.type = 'sine';
      sway.frequency.value = 0.09;
      const swayGain = ctx.createGain();
      swayGain.gain.value = 0.07;
      sway.connect(swayGain);
      swayGain.connect(rainGain.gain);

      rain.connect(hp);
      hp.connect(lp);
      lp.connect(rainGain);
      rainGain.connect(master);

      // City hum: detuned low saws through a dark low-pass.
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 190;
      humFilter.Q.value = 0.9;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.2;
      const humA = ctx.createOscillator();
      humA.type = 'sawtooth';
      humA.frequency.value = 47.5;
      const humB = ctx.createOscillator();
      humB.type = 'triangle';
      humB.frequency.value = 71.7;
      const humC = ctx.createOscillator();
      humC.type = 'sawtooth';
      humC.frequency.value = 95.9;
      humA.connect(humFilter);
      humB.connect(humFilter);
      humC.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);
      const humLfo = ctx.createOscillator();
      humLfo.type = 'sine';
      humLfo.frequency.value = 0.06;
      const humLfoGain = ctx.createGain();
      humLfoGain.gain.value = 0.045;
      humLfo.connect(humLfoGain);
      humLfoGain.connect(humGain.gain);

      // Electrical buzz, very faint, for the rooftop neon.
      const buzz = ctx.createOscillator();
      buzz.type = 'square';
      buzz.frequency.value = 100;
      const buzzFilter = ctx.createBiquadFilter();
      buzzFilter.type = 'bandpass';
      buzzFilter.frequency.value = 100;
      buzzFilter.Q.value = 3;
      const buzzGain = ctx.createGain();
      buzzGain.gain.value = 0.012;
      buzz.connect(buzzFilter);
      buzzFilter.connect(buzzGain);
      buzzGain.connect(master);

      master.connect(this.dryBus);

      const start = t + 0.02;
      rain.start(start);
      sway.start(start);
      humA.start(start);
      humB.start(start);
      humC.start(start);
      humLfo.start(start);
      buzz.start(start);

      this.ambGain = master;
      this.ambSources = [rain, sway, humA, humB, humC, humLfo, buzz];
      this.ambNodes = [master, hp, lp, rainGain, swayGain, humFilter, humGain, humLfoGain, buzzFilter, buzzGain];
    } catch {
      /* ambience is optional */
    }
  }

  private stopAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambGain) return;
    const g = this.ambGain;
    const sources = this.ambSources;
    const nodes = this.ambNodes;
    this.ambGain = null;
    this.ambSources = [];
    this.ambNodes = [];
    const t = ctx.currentTime;
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.45);
    } catch {
      /* ignore */
    }
    window.setTimeout(() => {
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
        try {
          s.disconnect();
        } catch {
          /* ignore */
        }
      }
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 620);
  }

  // ---------------------------------------------------------------- samples

  /** Replace any named event with a recorded file, decoded automatically. */
  registerSample(event: SoundEvent, url: string): void {
    this.samples.set(event, { url, buffer: null, loading: false, failed: false });
    if (this.ctx && this.ctx.state === 'running') void this.loadSample(event);
  }

  private async loadPendingSamples(): Promise<void> {
    const jobs: Promise<void>[] = [];
    for (const event of this.samples.keys()) {
      const entry = this.samples.get(event);
      if (entry && !entry.buffer && !entry.loading && !entry.failed) jobs.push(this.loadSample(event));
    }
    await Promise.allSettled(jobs);
  }

  private async loadSample(event: SoundEvent): Promise<void> {
    const ctx = this.ctx;
    const entry = this.samples.get(event);
    if (!ctx || !entry || entry.loading || entry.buffer) return;
    entry.loading = true;
    try {
      const res = await fetch(entry.url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('sample fetch failed');
      const raw = await res.arrayBuffer();
      const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
        // Callback form works on older Safari, promise form on modern browsers.
        let settled = false;
        try {
          const maybe = ctx.decodeAudioData(
            raw,
            (b) => {
              if (!settled) {
                settled = true;
                resolve(b);
              }
            },
            (e) => {
              if (!settled) {
                settled = true;
                reject(e ?? new Error('decode failed'));
              }
            },
          );
          if (maybe && typeof (maybe as Promise<AudioBuffer>).then === 'function') {
            (maybe as Promise<AudioBuffer>).then(
              (b) => {
                if (!settled) {
                  settled = true;
                  resolve(b);
                }
              },
              (e) => {
                if (!settled) {
                  settled = true;
                  reject(e);
                }
              },
            );
          }
        } catch (e) {
          if (!settled) {
            settled = true;
            reject(e);
          }
        }
      });
      entry.buffer = decoded;
    } catch {
      entry.failed = true;
    } finally {
      entry.loading = false;
    }
  }

  // ----------------------------------------------------------------- controls

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  setVolume(v: number): void {
    this.volume = clamp(v, 0, 1);
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    const ctx = this.ctx;
    const g = this.masterGain;
    if (!ctx || !g) return;
    const target = this.muted ? 0 : this.volume;
    const t = ctx.currentTime;
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(target, t, 0.025);
    } catch {
      g.gain.value = target;
    }
  }

  /** Analyser RMS 0..1 for debug and automation. */
  getLevel(): number {
    const a = this.analyser;
    if (!a || !this.levelData || !this.ctx || this.ctx.state !== 'running') return 0;
    a.getFloatTimeDomainData(this.levelData);
    let sum = 0;
    for (let i = 0; i < this.levelData.length; i++) {
      const s = this.levelData[i];
      sum += s * s;
    }
    return clamp(Math.sqrt(sum / this.levelData.length), 0, 1);
  }
}

export const audio = new AudioEngine();
