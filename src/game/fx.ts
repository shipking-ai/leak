// Particles, slashes, shockwaves, ambient weather and storm lightning. All visuals are code generated.
import { Renderer } from '../engine/renderer';
import { TAU, Vec3, Vec4, clamp01, hash1 } from '../engine/math';
import { MatchState } from '../sim';

interface Particle {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; s0: number; s1: number;
  r: number; g: number; b: number; a: number; grav: number; drag: number; add: boolean;
}
interface Arc { x: number; y: number; z: number; dir: number; tilt: number; radius: number; r0: number; width: number; life: number; max: number; col: Vec3; }
interface Ring { x: number; z: number; y: number; r0: number; r1: number; w: number; life: number; max: number; col: Vec3; alpha: number; }
interface SkyBolt { pts: Vec3[]; branches: Vec3[][]; life: number; max: number; }

const P_MAX = 1400;

export class FX {
  particles: Particle[] = [];
  arcs: Arc[] = [];
  rings: Ring[] = [];
  skyFlash = 0;
  lightningTimer = 3.2;
  skyBolts: SkyBolt[] = [];
  onLightning: (() => void) | null = null;
  private buf = new Float32Array(P_MAX * 8);
  private rngState = 0x5eed1234;
  private rnd(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }
  private rr(a: number, b: number) { return a + (b - a) * this.rnd(); }

  reset() { this.particles.length = 0; this.arcs.length = 0; this.rings.length = 0; this.skyBolts.length = 0; }

  addP(p: Partial<Particle> & { x: number; y: number; z: number }) {
    if (this.particles.length >= P_MAX) return;
    this.particles.push({
      vx: 0, vy: 0, vz: 0, s0: 0.2, s1: 0.05, r: 1, g: 1, b: 1, a: 1, grav: 0, drag: 0.98, add: false, ...p,
      max: p.life ?? p.max ?? 0.5, life: p.life ?? p.max ?? 0.5,
    } as Particle);
  }

  // ---------- high level effects ----------
  hit(x: number, y: number, z: number, dir: number, heavy: boolean, char: number, awakened: boolean, combo: number) {
    const enh = awakened ? 1.3 : 1;
    const count = heavy ? 46 : 20 + Math.min(10, combo * 2);
    const core: Vec3 = char === 0 ? [1.6, 0.75, 2.8] : [1.25, 1.7, 2.6];
    const sparkCol: Vec3 = char === 0 ? [0.72, 0.34, 1.55] : [0.62, 0.95, 1.85];
    const inkCol: Vec3 = char === 0 ? [0.035, 0.01, 0.085] : [0.11, 0.035, 0.02];
    // core flash
    this.addP({ x, y, z, life: heavy ? 0.2 : 0.12, s0: heavy ? 0.88 : 0.55, s1: 0.16, r: core[0] * 0.7, g: core[1] * 0.7, b: core[2] * 0.7, a: 0, add: true, drag: 0.9 });
    this.addP({ x, y, z: z + 0.1, life: 0.07, s0: heavy ? 0.48 : 0.28, s1: 0.1, r: 1.5, g: 1.5, b: 2.0, a: 0, add: true, drag: 0.8 });
    // ink blobs with glow rim
    const inkN = char === 0 ? (heavy ? 28 : 11) : heavy ? 10 : 4;
    for (let i = 0; i < inkN; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(1.2, heavy ? 9 : 5.6);
      const vx = Math.cos(ang) * sp * 0.65 + dir * this.rr(1, heavy ? 7 : 4);
      const vy = this.rr(0.5, heavy ? 8 : 5.2);
      const life = this.rr(0.35, heavy ? 0.95 : 0.7);
      const size = this.rr(0.14, heavy ? 0.55 : 0.34) * (char === 0 ? 1 : 0.7);
      this.addP({ x: x + this.rr(-0.25, 0.25), y: y + this.rr(-0.25, 0.25), z: z + this.rr(-0.1, 0.25), vx, vy, vz: this.rr(-1.5, 2.2), life, s0: size, s1: size * 1.8, r: inkCol[0], g: inkCol[1], b: inkCol[2], a: 0.9, grav: -11, drag: 0.975, add: false });
      if (char === 0) this.addP({ x, y, z: z + 0.12, vx: vx * 0.8, vy: vy * 0.8, vz: 0, life: life * 0.6, s0: size * 0.75, s1: size * 0.15, r: sparkCol[0] * 0.45, g: sparkCol[1] * 0.45, b: sparkCol[2] * 0.55, a: 0, grav: -7, drag: 0.96, add: true });
    }
    // bright sparks / lightning flecks
    for (let i = 0; i < count; i++) {
      const ang = this.rr(-0.9, 0.9), sp = this.rr(4, heavy ? 19 : 12) * enh;
      const vx = dir * Math.cos(ang) * sp + this.rr(-2, 2);
      const vy = Math.sin(ang) * sp + this.rr(0.5, 4);
      const life = this.rr(0.16, heavy ? 0.55 : 0.38);
      this.addP({ x, y, z: z + this.rr(0, 0.25), vx, vy, vz: this.rr(-2, 3), life, s0: this.rr(0.06, heavy ? 0.19 : 0.13), s1: 0.012, r: sparkCol[0] * 1.08, g: sparkCol[1] * 1.08, b: sparkCol[2] * 1.22, a: 0, grav: -14, drag: 0.965, add: true });
    }
    // energy crescents
    const arcs = heavy ? 4 : 2;
    for (let i = 0; i < arcs; i++) {
      this.arcs.push({ x: x - dir * 0.15, y: y + (i - (arcs - 1) / 2) * 0.16, z: z + 0.12 + i * 0.02, dir, tilt: dir * this.rr(-0.5, 0.5) + (i - 1) * 0.35, radius: (heavy ? this.rr(1.0, 1.65) : this.rr(0.62, 1.02)) * enh, r0: 0.62, width: heavy ? 0.19 : 0.13, life: heavy ? 0.3 : 0.22, max: heavy ? 0.3 : 0.22, col: sparkCol });
    }
    // ground dust ring for heavy or combo enders
    if (heavy || combo >= 3) {
      this.rings.push({ x, z: Math.max(-2, z), y: 0.025, r0: 0.35, r1: heavy ? 3.4 : 1.6, w: heavy ? 0.22 : 0.12, life: 0.42, max: 0.42, col: sparkCol, alpha: 0.85 });
    }
  }

  block(x: number, y: number, z: number, dir: number, heavy: boolean) {
    const cols: Vec3[] = [[0.65, 0.85, 1.5], [1.4, 1.0, 0.45]];
    for (let i = 0; i < (heavy ? 20 : 11); i++) {
      const c = cols[i % 2];
      const a = this.rr(-1, 1), sp = this.rr(2.5, heavy ? 10 : 6.5);
      this.addP({ x, y, z: z + 0.2, vx: -dir * Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, vz: this.rr(0, 2), life: this.rr(0.12, 0.3), s0: this.rr(0.05, 0.12), s1: 0.01, r: c[0] * 1.05, g: c[1] * 1.05, b: c[2] * 1.05, a: 0, grav: -12, drag: 0.96, add: true });
    }
    this.addP({ x, y, z: z + 0.15, life: 0.1, s0: 0.7, s1: 0.15, r: 1.0, g: 1.25, b: 1.9, a: 0, add: true, drag: 0.9 });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.2, r1: 1.1, w: 0.09, life: 0.24, max: 0.24, col: [0.5, 0.8, 1.5], alpha: 0.7 });
  }

  parry(x: number, y: number, z: number) {
    this.addP({ x, y, z: z + 0.2, life: 0.22, s0: 1.5, s1: 0.2, r: 2.0, g: 1.75, b: 2.6, a: 0, add: true, drag: 0.88 });
    for (let i = 0; i < 34; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(4, 15);
      const c: Vec3 = i % 3 === 0 ? [1.0, 0.9, 1.7] : [1.5, 1.2, 0.45];
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 3), life: this.rr(0.2, 0.55), s0: this.rr(0.06, 0.16), s1: 0.012, r: c[0] * 1.1, g: c[1] * 1.1, b: c[2] * 1.2, a: 0, grav: -5, drag: 0.955, add: true });
    }
    for (let i = 0; i < 3; i++) this.arcs.push({ x, y, z: z + 0.2, dir: i === 1 ? -1 : 1, tilt: this.rr(-0.8, 0.8), radius: this.rr(0.85, 1.5), r0: 0.9, width: 0.22, life: 0.36, max: 0.36, col: [1.5, 1.3, 2.4] });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.25, r1: 2.8, w: 0.22, life: 0.42, max: 0.42, col: [1.6, 1.4, 2.2], alpha: 1 });
    this.skyFlash = Math.max(this.skyFlash, 0.45);
  }

  dash(x: number, y: number, z: number, dir: number, char: number) {
    const col: Vec3 = char === 0 ? [0.62, 0.28, 1.4] : [0.38, 0.72, 1.5];
    for (let i = 0; i < 12; i++) {
      this.addP({ x: x - dir * this.rr(0.1, 0.9), y: y + this.rr(0.2, 1.7), z: z + this.rr(-0.25, 0.35), vx: -dir * this.rr(1, 4), vy: this.rr(-0.4, 1), vz: 0, life: this.rr(0.2, 0.45), s0: this.rr(0.12, 0.35), s1: 0.02, r: col[0] * 0.7, g: col[1] * 0.7, b: col[2] * 0.8, a: 0, drag: 0.94, add: true });
    }
    this.rings.push({ x, z: 0.2, y: 0.03, r0: 0.15, r1: 1.0, w: 0.07, life: 0.28, max: 0.28, col, alpha: 0.6 });
  }

  slam(x: number, z: number, char: number, dir: number, awakened: boolean) {
    const pal: Vec3 = char === 1 ? [0.6, 0.92, 1.8] : [0.62, 0.28, 1.45];
    const ink: Vec3 = char === 1 ? [0.1, 0.03, 0.025] : [0.025, 0.008, 0.07];
    const enh = awakened ? 1.3 : 1;
    // triple shock rings
    for (let i = 0; i < 3; i++) {
      this.rings.push({ x, z, y: 0.03 + i * 0.012, r0: 0.4 + i * 0.25, r1: (4.6 + i * 1.15) * enh, w: 0.26 - i * 0.05, life: 0.52 + i * 0.16, max: 0.52 + i * 0.16, col: pal, alpha: 0.95 - i * 0.2 });
    }
    this.addP({ x, y: 0.6, z: 0.2, life: 0.28, s0: 2.3 * enh, s1: 0.35, r: pal[0] * 1.15, g: pal[1] * 1.15, b: pal[2] * 1.15, a: 0, add: true, drag: 0.86 });
    this.addP({ x, y: 0.3, z: 0.3, life: 0.13, s0: 1.2, s1: 0.25, r: 2.0, g: 2.1, b: 2.6, a: 0, add: true, drag: 0.8 });
    // chunks thrown outward
    for (let i = 0; i < 54; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(2.5, 13) * enh;
      const isInk = i % 3 !== 0;
      if (isInk) {
        const size = this.rr(0.16, 0.6);
        this.addP({ x: x + Math.cos(ang) * 0.3, y: 0.15, z: this.rr(-0.2, 0.5), vx: Math.cos(ang) * sp, vy: this.rr(2.5, 11) * enh, vz: Math.sin(ang) * sp * 0.4 + 1, life: this.rr(0.5, 1.1), s0: size, s1: size * 1.7, r: ink[0], g: ink[1], b: ink[2], a: 0.92, grav: -18, drag: 0.98, add: false });
      } else {
        this.addP({ x, y: 0.25, z: 0.3, vx: -dir * this.rr(0, 9) * Math.cos(ang) + this.rr(-3, 3), vy: this.rr(4, 15) * enh, vz: this.rr(-2, 3), life: this.rr(0.25, 0.65), s0: this.rr(0.06, 0.19), s1: 0.01, r: pal[0] * 1.15, g: pal[1] * 1.15, b: pal[2] * 1.25, a: 0, grav: -20, drag: 0.965, add: true });
      }
    }
    // upward spray
    for (let i = 0; i < 26; i++) {
      this.addP({ x: x + this.rr(-1.2, 1.2), y: 0.1, z: this.rr(0, 0.5), vx: this.rr(-2.5, 2.5), vy: this.rr(6, 17) * enh, vz: this.rr(-1, 2), life: this.rr(0.35, 0.8), s0: this.rr(0.07, 0.17), s1: 0.01, r: pal[0] * 1.3, g: pal[1] * 1.3, b: pal[2] * 1.4, a: 0, grav: -17, drag: 0.97, add: true });
    }
    // lightning tendrils for Cable, ink crescents for Rook
    if (char === 1) {
      for (let i = 0; i < 7; i++) {
        const ang = -Math.PI + i * (Math.PI / 6);
        const ex = x + Math.cos(ang) * (2.2 + (i % 2) * 0.9), ez = 0.2 + Math.abs(Math.sin(ang)) * 0.7;
        const pts: Vec3[] = [];
        const seed = i * 7.3 + Math.floor(this.rnd() * 10);
        for (let k = 0; k < 9; k++) {
          const u = k / 8;
          const jx = (hash1(seed + k * 3.1 + Math.floor(performance.now() * 0.02)) - 0.5) * 0.55 * Math.sin(u * Math.PI);
          pts.push([x + (ex - x) * u + jx, 0.12 + Math.sin(u * Math.PI) * (0.35 + (i % 3) * 0.28) + jx * 0.5, 0.3 + (ez - 0.2) * u]);
        }
        this.skyBolts.push({ pts, branches: [], life: 0.24, max: 0.24 });
      }
      this.triggerLightning(true);
    } else {
      for (let i = 0; i < 5; i++) {
        this.arcs.push({ x: x + this.rr(-0.8, 0.8), y: 0.6 + this.rr(0, 0.8), z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.0, 1.0), radius: this.rr(1.4, 2.8), r0: 0.4, width: 0.34, life: 0.6, max: 0.6, col: pal });
      }
    }
    this.skyFlash = Math.max(this.skyFlash, 0.55);
  }

  awaken(x: number, y: number, char: number) {
    const pal: Vec3 = char === 0 ? [0.75, 0.32, 1.7] : [0.55, 0.9, 1.8];
    this.addP({ x, y: 1.1, z: 0.3, life: 0.45, s0: 2.6, s1: 0.45, r: pal[0] * 1.2, g: pal[1] * 1.2, b: pal[2] * 1.3, a: 0, add: true, drag: 0.85 });
    for (let i = 0; i < 3; i++) this.rings.push({ x, z: 0.1, y: 0.04 + i * 0.02, r0: 0.3, r1: 4.2 + i * 1.1, w: 0.24, life: 0.65 + i * 0.12, max: 0.65 + i * 0.12, col: pal, alpha: 0.95 - i * 0.2 });
    for (let i = 0; i < 70; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(1.2, 6.5), h = this.rr(0.2, 2.4);
      this.addP({ x: x + Math.cos(ang) * 0.5, y: h, z: 0.25 + Math.sin(ang) * 0.35, vx: Math.cos(ang) * sp * 0.5, vy: this.rr(2.5, 11), vz: Math.sin(ang) * sp * 0.3, life: this.rr(0.45, 1.25), s0: this.rr(0.07, 0.22), s1: 0.02, r: pal[0] * 1.25, g: pal[1] * 1.25, b: pal[2] * 1.4, a: 0, grav: this.rr(-3, 3), drag: 0.965, add: true });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y: 1.2, z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.3, 1.3), radius: this.rr(1.5, 2.7), r0: 0.6, width: 0.22, life: 0.6, max: 0.6, col: pal });
    this.skyFlash = Math.max(this.skyFlash, char === 1 ? 0.85 : 0.35);
  }

  breaker(x: number, y: number, z: number) {
    const pal: Vec3 = [1.2, 0.85, 1.9];
    this.rings.push({ x, z: 0.2, y: 0.04, r0: 0.2, r1: 3.2, w: 0.22, life: 0.36, max: 0.36, col: pal, alpha: 0.95 });
    this.addP({ x, y, z: z + 0.2, life: 0.22, s0: 1.55, s1: 0.2, r: 1.85, g: 1.6, b: 2.5, a: 0, add: true, drag: 0.88 });
    for (let i = 0; i < 34; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(4, 14);
      this.addP({ x, y, z: z + 0.2, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 2), life: this.rr(0.2, 0.5), s0: this.rr(0.06, 0.16), s1: 0.012, r: 1.25, g: 0.95, b: 1.65, a: 0, drag: 0.955, add: true });
    }
    for (let i = 0; i < 2; i++) this.arcs.push({ x, y, z: 0.3, dir: i ? 1 : -1, tilt: 0.3 - i * 0.6, radius: 1.4, r0: 0.7, width: 0.22, life: 0.3, max: 0.3, col: pal });
  }

  ko(x: number, y: number, z: number, attackerChar: number) {
    const pal: Vec3 = attackerChar === 0 ? [0.75, 0.32, 1.7] : [0.6, 0.92, 1.8];
    this.addP({ x, y, z: z + 0.2, life: 0.42, s0: 2.0, s1: 0.35, r: pal[0] * 0.95, g: pal[1] * 0.95, b: pal[2] * 1.05, a: 0, add: true, drag: 0.86 });
    this.addP({ x, y, z: z + 0.3, life: 0.16, s0: 0.8, s1: 0.18, r: 1.5, g: 1.5, b: 2.0, a: 0, add: true, drag: 0.82 });
    for (let i = 0; i < 70; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(3, 16);
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 2, vz: this.rr(-3, 3), life: this.rr(0.3, 0.9), s0: this.rr(0.06, 0.19), s1: 0.01, r: pal[0] * 1.08, g: pal[1] * 1.08, b: pal[2] * 1.2, a: 0, grav: -8, drag: 0.965, add: true });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y, z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.1, 1.1), radius: this.rr(1.6, 2.9), r0: 0.6, width: 0.3, life: 0.75, max: 0.75, col: pal });
  }

  tendrilLaunch(x: number, y: number, dir: number, awakened: boolean) {
    const pal: Vec3 = [0.68, 0.3, 1.55];
    const enh = awakened ? 1.3 : 1;
    for (let i = 0; i < 5; i++) {
      this.arcs.push({ x, y: y + this.rr(-0.15, 0.35), z: 0.3 + i * 0.03, dir, tilt: dir * this.rr(-0.45, 0.6) + (i - 2) * 0.14, radius: this.rr(1.2, 2.2) * enh, r0: 0.35, width: 0.34, life: 0.46, max: 0.46, col: pal });
    }
    for (let i = 0; i < 34; i++) {
      const sp = this.rr(3, 13) * enh;
      const isInk = i % 2 === 0;
      this.addP({ x: x - dir * 0.2, y: y + this.rr(-0.3, 0.4), z: this.rr(0, 0.4), vx: dir * sp, vy: this.rr(-1, 6), vz: this.rr(-1, 2.5), life: this.rr(0.3, 0.8), s0: isInk ? this.rr(0.16, 0.42) : this.rr(0.06, 0.18), s1: isInk ? 0.4 : 0.01, r: isInk ? 0.035 : pal[0] * 1.2, g: isInk ? 0.01 : pal[1] * 1.2, b: isInk ? 0.09 : pal[2] * 1.3, a: isInk ? 0.9 : 0, grav: -8, drag: 0.97, add: !isInk });
    }
    this.rings.push({ x: x + dir * 1.2, z: 0.3, y: 0.03, r0: 0.2, r1: 2.2 * enh, w: 0.16, life: 0.36, max: 0.36, col: pal, alpha: 0.8 });
    this.addP({ x: x + dir * 0.6, y, z: 0.35, life: 0.2, s0: 1.15 * enh, s1: 0.2, r: 1.4, g: 0.72, b: 2.4, a: 0, add: true, drag: 0.88 });
  }

  triggerLightning(small = false) {
    this.skyFlash = Math.max(this.skyFlash, small ? 0.65 : 1.0);
    const baseX = this.rr(-20, 20), baseZ = this.rr(-27, -17);
    const top: Vec3 = [baseX + this.rr(-8, 8), 30, baseZ];
    const bottom: Vec3 = [baseX, 8 + this.rr(-2, 2), baseZ + this.rr(-2, 2)];
    const pts: Vec3[] = [];
    const N = 16;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      const j = Math.sin(u * Math.PI) * 0.8 + 0.2;
      pts.push([top[0] + (bottom[0] - top[0]) * u + (hash1(i * 7.1 + baseX) - 0.5) * 5.5 * j, 30 + (bottom[1] - 30) * u, baseZ + (hash1(i * 3.3 + baseX) - 0.5) * 2 * j]);
    }
    const branches: Vec3[][] = [];
    for (let b = 0; b < 2; b++) {
      const startI = 4 + b * 4;
      const s = pts[startI];
      const br: Vec3[] = [s];
      let cur: Vec3 = s;
      for (let k = 1; k < 5; k++) {
        cur = [cur[0] + (b === 0 ? 1 : -1) * this.rr(1, 2.3), cur[1] - this.rr(1.1, 2.2), cur[2] + this.rr(-0.4, 0.4)];
        br.push(cur);
      }
      branches.push(br);
    }
    this.skyBolts.push({ pts, branches, life: 0.22, max: 0.22 });
    if (this.onLightning) this.onLightning();
  }

  // ---------- per-frame update ----------
  update(dt: number, time: number, st: MatchState | null) {
    // sky flash decay
    this.skyFlash *= Math.exp(-dt * 5.2);
    if (this.skyFlash < 0.01) this.skyFlash = 0;
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0 && dt > 0.001) {
      this.triggerLightning();
      this.lightningTimer = 4.2 + this.rnd() * 6.5;
    }
    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); continue; }
      p.vy += p.grav * dt;
      const dr = Math.pow(p.drag, dt * 60);
      p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02 && p.grav < 0) { p.y = 0.02; p.vy *= -0.25; p.vx *= 0.7; p.vz *= 0.7; }
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) { this.arcs[i].life -= dt; if (this.arcs[i].life <= 0) this.arcs.splice(i, 1); }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].life -= dt; if (this.rings[i].life <= 0) this.rings.splice(i, 1); }
    for (let i = this.skyBolts.length - 1; i >= 0; i--) { this.skyBolts[i].life -= dt; if (this.skyBolts[i].life <= 0) this.skyBolts.splice(i, 1); }
    if (dt <= 0.0001) return;

    // ambient embers on the edges of the rooftop
    if (this.rnd() < dt * 16) {
      const side = this.rnd() < 0.5 ? -1 : 1;
      const emberCol: Vec3 = this.rnd() < 0.5 ? [1.4, 0.52, 0.14] : [0.45, 0.28, 1.15];
      this.addP({ x: side * this.rr(6.2, 11.0), y: this.rr(0.1, 1.8), z: this.rr(-3.6, 1.0), vx: this.rr(-0.35, 0.35), vy: this.rr(0.3, 1.0), vz: this.rr(-0.1, 0.2), life: this.rr(1.3, 2.8), s0: this.rr(0.035, 0.085), s1: 0.01, r: emberCol[0] * 1.1, g: emberCol[1] * 1.1, b: emberCol[2] * 1.2, a: 0, drag: 0.999, add: true });
    }
    if (!st) return;
    for (let i = 0; i < 2; i++) {
      const f = st.f[i];
      if (f.rag) continue;
      const awakened = f.awakenTicks > 0;
      const pal: Vec3 = f.char === 0 ? [0.72, 0.32, 1.55] : [0.5, 0.86, 1.75];
      if (awakened && this.rnd() < dt * 46) {
        const ang = this.rnd() * TAU, rad = this.rr(0.35, 0.95);
        this.addP({ x: f.x + Math.cos(ang) * rad, y: this.rr(0.08, 0.7), z: this.rr(-0.15, 0.45), vx: this.rr(-0.5, 0.5), vy: this.rr(1.4, 3.8), vz: this.rr(-0.3, 0.3), life: this.rr(0.5, 1.2), s0: this.rr(0.06, 0.16), s1: 0.015, r: pal[0] * 1.9, g: pal[1] * 1.9, b: pal[2] * 2.1, a: 0, grav: 0.6, drag: 0.975, add: true });
      }
      if (f.state === 'dash' && this.rnd() < dt * 110) {
        this.addP({ x: f.x - f.facing * this.rr(0.0, 0.5), y: this.rr(0.35, 1.85), z: this.rr(-0.2, 0.3), vx: -f.facing * this.rr(0.4, 2), vy: this.rr(-0.2, 0.5), vz: 0, life: this.rr(0.18, 0.36), s0: this.rr(0.16, 0.46), s1: 0.04, r: pal[0] * 0.85, g: pal[1] * 0.85, b: pal[2] * 0.95, a: 0, drag: 0.94, add: true });
      }
      if (fawakenedJump(f.awakenTicks) && this.rnd() < dt * 26) {
        this.addP({ x: f.x + this.rr(-0.5, 0.5), y: this.rr(0.1, 2.0), z: this.rr(0, 0.4), vx: this.rr(-0.2, 0.2), vy: this.rr(0.4, 1.2), vz: 0, life: this.rr(0.4, 1.0), s0: this.rr(0.04, 0.09), s1: 0.01, r: pal[0] * 1.2, g: pal[1] * 1.2, b: pal[2] * 1.3, a: 0, drag: 0.98, add: true });
      }
    }
  }

  // adds transient ribbons and fills the particle buffer; returns particle instance count
  render(R: Renderer, particleBuf: Float32Array, time: number): number {
    // rings
    for (const rg of this.rings) {
      const u = 1 - rg.life / rg.max;
      const e = 1 - Math.pow(1 - clamp01(u), 2.2);
      const rad = rg.r0 + (rg.r1 - rg.r0) * e;
      const alpha = Math.pow(1 - clamp01(u), 1.4) * rg.alpha;
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const N = 40;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * TAU;
        pts.push([rg.x + Math.cos(a) * rad, rg.y, rg.z + Math.sin(a) * rad * 0.72]);
        widths.push(rg.w * (0.5 + 0.5 * Math.sin(a * 3 + time * 4) ** 2));
        cols.push([rg.col[0] * 1.2 * alpha, rg.col[1] * 1.2 * alpha, rg.col[2] * 1.3 * alpha, 0.95]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
      // second inner ring for thickness
      const pts2: Vec3[] = [], cols2: Vec4[] = [];
      const rad2 = Math.max(0.02, rad - rg.w * 1.2);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * TAU;
        pts2.push([rg.x + Math.cos(a) * rad2, rg.y + 0.01, rg.z + Math.sin(a) * rad2 * 0.72]);
        cols2.push([rg.col[0] * 0.5 * alpha, rg.col[1] * 0.5 * alpha, rg.col[2] * 0.6 * alpha, 0.9]);
      }
      R.ribbon({ pts: pts2, widths: widths.map((w) => w * 0.6), colors: cols2, additive: true });
    }
    // slash arcs
    for (const ar of this.arcs) {
      const u = 1 - ar.life / ar.max;
      const grow = 1 - Math.pow(1 - u, 2.4);
      const alpha = Math.pow(1 - clamp01(u), 1.25) * clamp01(u * 10);
      const rad = ar.radius * (0.68 + 0.42 * grow);
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const N = 14;
      const span = 1.9;
      for (let i = 0; i <= N; i++) {
        const uu = i / N;
        const ang = (-span / 2 + span * uu) * ar.dir + ar.tilt;
        const taper = Math.sin(uu * Math.PI);
        const r = rad * (0.9 + 0.14 * Math.sin(uu * Math.PI));
        pts.push([ar.x + ar.dir * Math.cos(ang) * r * 0.72 + ar.r0 * ar.dir * (1 - grow) * -0.4, ar.y + Math.sin(ang) * r * 0.86, ar.z + 0.1]);
        widths.push(ar.width * (0.25 + 0.85 * taper) * (1 - u * 0.55));
        cols.push([ar.col[0] * 2.1 * alpha * taper, ar.col[1] * 2.1 * alpha * taper, ar.col[2] * 2.4 * alpha * taper, 0.95]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
      // bright thin core
      const pts2 = pts.map((p) => [p[0], p[1] + 0.01, p[2] + 0.02] as Vec3);
      R.ribbon({ pts: pts2, widths: widths.map((w) => w * 0.32), colors: cols.map((c) => [c[0] * 1.2, c[1] * 1.2, c[2] * 1.2, 0.95] as Vec4), additive: true });
    }
    // sky bolts
    for (const b of this.skyBolts) {
      const alpha = Math.pow(clamp01(b.life / b.max), 0.7);
      const drawPts = (line: Vec3[], w: number) => {
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        const gpts: Vec3[] = [], gcols: Vec4[] = [], gw: number[] = [];
        for (let i = 0; i < line.length; i++) {
          pts.push(line[i]); widths.push(w * (0.7 + 0.5 * Math.sin(i * 2.1)));
          cols.push([1.45 * alpha, 1.9 * alpha, 3.3 * alpha, 0.95]);
          gpts.push(line[i]); gw.push(w * 4.2);
          gcols.push([0.18 * alpha, 0.3 * alpha, 0.85 * alpha, 0.45]);
        }
        R.ribbon({ pts: gpts, widths: gw, colors: gcols, additive: true });
        R.ribbon({ pts, widths, colors: cols, additive: true });
      };
      drawPts(b.pts, 0.32);
      for (const br of b.branches) drawPts(br, 0.18);
    }
    // particles -> buffer
    let n = 0;
    for (const p of this.particles) {
      if (n >= P_MAX) break;
      const u = clamp01(p.life / p.max);
      const fade = Math.pow(u, 0.75);
      const size = p.s0 + (p.s1 - p.s0) * (1 - u);
      const o = n * 8;
      particleBuf[o] = p.x; particleBuf[o + 1] = p.y; particleBuf[o + 2] = p.z; particleBuf[o + 3] = size;
      if (p.add) {
        particleBuf[o + 4] = p.r * fade; particleBuf[o + 5] = p.g * fade; particleBuf[o + 6] = p.b * fade; particleBuf[o + 7] = 0;
      } else {
        const a = p.a * fade;
        particleBuf[o + 4] = p.r * a; particleBuf[o + 5] = p.g * a; particleBuf[o + 6] = p.b * a; particleBuf[o + 7] = a;
      }
      n++;
    }
    return n;
  }
}

function fawakenedJump(ticks: number): boolean { return ticks > 0 && ticks % 3 === 0; }
