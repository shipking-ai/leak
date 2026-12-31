// Soundtrack player. The five beats are our own, produced by scripts/music/make_beats.py. Each file carries a quarter
// second of wrapped audio at both ends, so looping on exact points stays seamless whatever padding a decoder leaves.
export interface Track { id: string; name: string; loop: number }
export const TRACKS: Track[] = [
  { id: 'construction', name: 'Construction Site', loop: 77.837846 }, { id: 'sundown', name: 'Sundown', loop: 77.837846 }, { id: 'moshpit', name: 'Moshpit', loop: 79.448277 },
  { id: 'twoam', name: '2 AM', loop: 82.285714 }, { id: 'frontstreet', name: 'Front Street', loop: 78.904104 }, { id: 'halo', name: 'Halo', loop: 53.333333 },
];
// Bump REV and rename the files whenever the beats are rendered again, so nobody hears a cached copy.
const REV = 3;
const PAD = 0.25, CALM = 5, ROUNDS = 2;
export type Scene = 'calm' | 'fight';

export class Music {
  onTrack: (name: string) => void = () => {};
  private ctx: AudioContext | null = null; private out: GainNode | null = null; private filter: BiquadFilterNode | null = null;
  private src: AudioBufferSourceNode | null = null; private srcGain: GainNode | null = null; private bufs = new Map<number, Promise<AudioBuffer>>(); private last: Scene | null = null;
  private track = CALM; private calm = CALM; private bag: number[] = []; private run = 0; private vol = 0.6; private low = false;
  get name() { return TRACKS[this.track].name; }
  get playing() { return !!this.src && this.vol > 0; }

  attach(ctx: AudioContext, bus: AudioNode) {
    if (this.out) return; this.ctx = ctx; this.out = ctx.createGain(); this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 20000; this.out.gain.value = 0; this.filter.connect(this.out); this.out.connect(bus); this.level(); if (this.last) void this.play(this.track);
  }
  /** The mellow beat plays in menus and on the street; fights shuffle the hard ones. */
  scene(s: Scene) { if (s === this.last) return; this.last = s; void this.play(s === 'calm' ? this.calm : this.draw()); }
  /** Skip to the next beat. A pick made outside a fight sticks. */
  next() { const t = (this.track + 1) % TRACKS.length; if (this.last !== 'fight') this.calm = t; void this.play(t); }
  volume(v: number) { this.vol = Math.min(1, Math.max(0, v)); this.level(); }
  /** Behind a wall while the game is paused or over. */
  duck(on: boolean) { if (on === this.low) return; this.low = on; if (this.ctx && this.filter) this.filter.frequency.setTargetAtTime(on ? 380 : 20000, this.ctx.currentTime, 0.12); this.level(); }

  private level() { if (this.ctx && this.out) this.out.gain.setTargetAtTime(this.vol * (this.low ? 0.5 : 0.7), this.ctx.currentTime, 0.1); }
  private draw() { if (!this.bag.length) { this.bag = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5); if (this.bag[4] === this.track) this.bag.reverse(); } return this.bag.pop()!; }
  private load(t: number): Promise<AudioBuffer> {
    let b = this.bufs.get(t); if (b) return b;
    b = fetch(`${import.meta.env.BASE_URL}assets/music/${TRACKS[t].id}-${REV}.mp3`).then((r) => { if (!r.ok) throw new Error(`music ${r.status}`); return r.arrayBuffer(); }).then((a) => new Promise<AudioBuffer>((ok, no) => { void this.ctx!.decodeAudioData(a, ok, no)?.catch?.(no); }));
    b.catch(() => this.bufs.delete(t)); this.bufs.set(t, b); for (const k of this.bufs.keys()) if (k !== t && k !== this.calm) this.bufs.delete(k); return b; // decoded audio is large: keep two at most
  }
  private async play(t: number) {
    this.track = t; this.onTrack(this.name); const run = ++this.run, c = this.ctx; if (!c || !this.filter) return; let b: AudioBuffer; try { b = await this.load(t); } catch { return; } if (run !== this.run) return;
    const at = c.currentTime + 0.05, L = TRACKS[t].loop, g = c.createGain(), s = c.createBufferSource(), old = this.src, og = this.srcGain; g.gain.setValueAtTime(old ? 0 : 1, at); if (old) g.gain.linearRampToValueAtTime(1, at + 0.5);
    if (old && og) { og.gain.setValueAtTime(1, at); og.gain.linearRampToValueAtTime(0, at + 0.7); old.onended = () => og.disconnect(); old.stop(at + 0.8); }
    s.buffer = b; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + L; s.connect(g); g.connect(this.filter); s.start(at, PAD); this.src = s; this.srcGain = g;
    window.setTimeout(() => { if (run === this.run && this.last === 'fight') void this.play(this.draw()); }, L * ROUNDS * 1000 - 300);
  }
}
