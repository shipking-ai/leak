// Soundtrack player. The beats come from scripts/music/ (flips.py, and make_beats.py for Sundown). Each file carries a quarter second of wrapped audio
// at both ends, so looping on exact points stays seamless whatever padding a decoder leaves.
export interface Track { id: string; name: string; style: string; loop: number }
export const TRACKS: Track[] = [
  { id: 'nightshift', name: 'Night Shift', style: 'Trap', loop: 66.0 },
  { id: 'ghostride', name: 'Ghost Ride', style: 'Phonk', loop: 64.390249 },
  { id: 'sundown', name: 'Sundown', style: 'DMV crank', loop: 77.837846 },
  { id: 'cagematch', name: 'Cage Match', style: 'Rap metal', loop: 63.614467 },
  { id: 'southeast', name: 'Southeast', style: 'DMV crank', loop: 71.351361 },
  { id: 'nowitness', name: 'No Witness', style: 'Drill', loop: 74.36619 },
  { id: 'blownspeaker', name: 'Blown Speaker', style: 'Rage', loop: 68.129025 },
  { id: 'rooftopchase', name: 'Rooftop Chase', style: 'Drum and bass', loop: 61.395351 },
  { id: 'hearse', name: 'Hearse', style: 'Dark trap', loop: 77.647052 },
  { id: 'turnstile', name: 'Turnstile', style: 'Jersey club', loop: 72.328776 },
  { id: 'redzone', name: 'Red Zone', style: 'Rage', loop: 69.473673 },
  { id: 'twofaced', name: 'Two Faced', style: 'Trap', loop: 76.8 },
  { id: 'lasttrain', name: 'Last Train', style: 'UK garage', loop: 78.805964 },
  { id: 'slowrain', name: 'Slow Rain', style: 'Mellow', loop: 75.428571 },
];
// Bump REV and rename the files whenever the beats are rendered again, so nobody hears a cached copy.
const REV = 6;
const PAD = 0.25, CALM = TRACKS.findIndex((t) => t.id === 'slowrain'), STAY = 95; // seconds a beat holds in a fight before the next one
export type Scene = 'calm' | 'fight';

export class Music {
  onTrack: (name: string) => void = () => {};
  private ctx: AudioContext | null = null; private out: GainNode | null = null; private filter: BiquadFilterNode | null = null;
  private src: AudioBufferSourceNode | null = null; private srcGain: GainNode | null = null; private bufs = new Map<number, Promise<AudioBuffer>>(); private last: Scene | null = null;
  private track = CALM; private calm = CALM; private bag: number[] = []; private run = 0; private vol = 0.6; private low = false;
  get name() { return TRACKS[this.track].name; }
  get index() { return this.track; }
  get playing() { return !!this.src && this.vol > 0; }

  attach(ctx: AudioContext, bus: AudioNode) {
    if (this.out) return; this.ctx = ctx; this.out = ctx.createGain(); this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 20000; this.out.gain.value = 0; this.filter.connect(this.out); this.out.connect(bus); this.level(); if (this.last) void this.play(this.track);
  }
  /** The mellow beat plays in menus and on the street; fights shuffle the hard ones. */
  scene(s: Scene) { if (s === this.last) return; this.last = s; void this.play(s === 'calm' ? this.calm : this.draw()); }
  /** Skip to the next beat. A pick made outside a fight sticks. */
  next() { const t = (this.track + 1) % TRACKS.length; if (this.last !== 'fight') this.calm = t; void this.play(t); }
  /** Play one beat from the soundtrack list and keep it on in the menus. */
  pick(t: number) { if (!TRACKS[t]) return; if (this.last !== 'fight') this.calm = t; void this.play(t); }
  volume(v: number) { this.vol = Math.min(1, Math.max(0, v)); this.level(); }
  /** Behind a wall while the game is paused or over. */
  duck(on: boolean) { if (on === this.low) return; this.low = on; if (this.ctx && this.filter) this.filter.frequency.setTargetAtTime(on ? 380 : 20000, this.ctx.currentTime, 0.12); this.level(); }

  private level() { if (this.ctx && this.out) this.out.gain.setTargetAtTime(this.vol * (this.low ? 0.5 : 0.7), this.ctx.currentTime, 0.1); }
  private draw() { if (!this.bag.length) { this.bag = TRACKS.map((_, i) => i).filter((i) => i !== CALM).sort(() => Math.random() - 0.5); if (this.bag[this.bag.length - 1] === this.track) this.bag.reverse(); } return this.bag.pop()!; }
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
    window.setTimeout(() => { if (run === this.run && this.last === 'fight') void this.play(this.draw()); }, L * Math.max(1, Math.round(STAY / L)) * 1000 - 300);
  }
}
