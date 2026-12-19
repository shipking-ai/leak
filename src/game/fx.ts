// Screen-filling battleground VFX: shockwave rings and domes, beams, light pillars, ground cracks,
// dust clouds, flying debris, sparks and storm lightning. All visuals are code generated.
import { RenderAPI } from '../engine/renderApi';
import { TAU, Vec3, Vec4, clamp01, hash1 } from '../engine/math';
import { MatchState } from '../sim';

interface Particle {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; s0: number; s1: number;
  r: number; g: number; b: number; a: number; grav: number; drag: number; add: boolean;
}
interface Arc { x: number; y: number; z: number; dir: number; tilt: number; radius: number; r0: number; width: number; life: number; max: number; col: Vec3; }
interface Ring { x: number; z: number; y: number; r0: number; r1: number; w: number; life: number; max: number; col: Vec3; alpha: number; tall?: number; }
interface SkyBolt { pts: Vec3[]; branches: Vec3[][]; life: number; max: number; }
interface Beam { x: number; y: number; z: number; dir: number; len: number; width: number; life: number; max: number; col: Vec3; }
interface Pillar { x: number; z: number; r: number; h: number; life: number; max: number; col: Vec3; }
interface Crack { x: number; z: number; seed: number; life: number; max: number; r: number; col: Vec3; power: number; }

const P_MAX = 2600;
const DUST_LIGHT: Vec3 = [0.66, 0.64, 0.61];
const DUST_WARM: Vec3 = [0.58, 0.52, 0.44];
const STONE: Vec3[] = [[0.32, 0.31, 0.33], [0.46, 0.44, 0.42], [0.24, 0.23, 0.25], [0.52, 0.43, 0.33]];
const INK: Vec3[] = [[0.06, 0.02, 0.13], [0.035, 0.012, 0.08], [0.10, 0.04, 0.20]];

export class FX {
  particles: Particle[] = [];
  arcs: Arc[] = [];
  rings: Ring[] = [];
  beams: Beam[] = [];
  pillars: Pillar[] = [];
  cracks: Crack[] = [];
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

  reset() {
    this.particles.length = 0; this.arcs.length = 0; this.rings.length = 0; this.skyBolts.length = 0;
    this.beams.length = 0; this.pillars.length = 0; this.cracks.length = 0;
  }

  addP(p: Partial<Particle> & { x: number; y: number; z: number }) {
    if (this.particles.length >= P_MAX) return;
    this.particles.push({
      vx: 0, vy: 0, vz: 0, s0: 0.2, s1: 0.05, r: 1, g: 1, b: 1, a: 1, grav: 0, drag: 0.98, add: false, ...p,
      max: p.life ?? p.max ?? 0.5, life: p.life ?? p.max ?? 0.5,
    } as Particle);
  }

  // ---------- building blocks ----------
  private dust(x: number, z: number, scale: number, col: Vec3, count: number, spread = 2.4) {
    for (let i = 0; i < count; i++) {
      const ang = this.rr(0, TAU), rad = this.rr(0.1, spread * 0.55);
      const life = this.rr(0.7, 1.9);
      this.addP({
        x: x + Math.cos(ang) * rad, y: this.rr(0.15, 0.85) * scale, z: z + Math.sin(ang) * rad * 0.45 + 0.25,
        vx: Math.cos(ang) * this.rr(0.5, 3.2) * scale, vy: this.rr(0.5, 2.6) * scale, vz: Math.sin(ang) * this.rr(0.2, 1.6) * scale + 0.4,
        life, s0: this.rr(0.55, 1.15) * scale, s1: this.rr(1.9, 3.4) * scale,
        r: col[0] * this.rr(0.88, 1.08), g: col[1] * this.rr(0.88, 1.08), b: col[2] * this.rr(0.88, 1.08),
        a: 0.40, grav: 0.35, drag: 0.93, add: false,
      });
    }
  }
  private chunks(x: number, z: number, scale: number, count: number, palette: Vec3[], speed = 1, dir = 0) {
    for (let i = 0; i < count; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(2.5, 12.5) * scale * speed;
      const c = palette[i % palette.length];
      const size = this.rr(0.10, 0.36) * (0.65 + 0.55 * scale);
      this.addP({
        x: x + this.rr(-0.5, 0.5), y: this.rr(0.1, 0.55), z: z + this.rr(-0.25, 0.45),
        vx: Math.cos(ang) * sp + dir * this.rr(0, 4) * speed, vy: this.rr(4.5, 14) * Math.sqrt(scale) * speed, vz: Math.sin(ang) * sp * 0.45 + this.rr(-1, 2.4),
        life: this.rr(0.8, 1.7), s0: size, s1: size * 0.72,
        r: c[0] * this.rr(0.85, 1.12), g: c[1] * this.rr(0.85, 1.12), b: c[2] * this.rr(0.85, 1.12),
        a: 0.96, grav: -24, drag: 0.985, add: false,
      });
    }
  }
  private addCrack(x: number, z: number, col: Vec3, power: number) {
    if (this.cracks.length > 20) this.cracks.splice(0, 4);
    const life = 4.8 + power * 2.2;
    this.cracks.push({ x, z: Math.max(-2.4, Math.min(2.4, z)), seed: this.rr(0, 100), life, max: life, r: 2.8 + power * 2.9, col, power });
  }
  private addBeam(x: number, y: number, z: number, dir: number, len: number, width: number, life: number, col: Vec3) {
    this.beams.push({ x, y, z, dir, len, width, life, max: life, col });
  }
  private addPillar(x: number, z: number, r: number, h: number, life: number, col: Vec3) {
    this.pillars.push({ x, z, r, h, life, max: life, col });
  }
  private burst(x: number, y: number, z: number, col: Vec3, size: number, life: number) {
    this.addP({ x, y, z, life, s0: size, s1: size * 0.22, r: col[0], g: col[1], b: col[2], a: 0, add: true, drag: 0.86 });
  }
  private sparks(x: number, y: number, z: number, col: Vec3, count: number, sMin: number, sMax: number, enh: number, grav = -14) {
    for (let i = 0; i < count; i++) {
      const ang = this.rr(-1.05, 1.05), sp = this.rr(sMin, sMax) * enh;
      const vx = Math.cos(ang) * sp + this.rr(-2.5, 2.5);
      const vy = Math.sin(ang) * sp + this.rr(0.5, 5);
      this.addP({
        x, y, z: z + this.rr(0, 0.3), vx, vy, vz: this.rr(-2.5, 3.5),
        life: this.rr(0.22, 0.72), s0: this.rr(0.07, 0.23), s1: 0.014,
        r: col[0] * 1.12, g: col[1] * 1.12, b: col[2] * 1.28, a: 0, grav, drag: 0.968, add: true,
      });
    }
  }

  // ---------- high level effects ----------
  hit(x: number, y: number, z: number, dir: number, heavy: boolean, char: number, awakened: boolean, combo: number) {
    const enh = awakened ? 1.25 : 1;
    const core: Vec3 = char === 0 ? [1.9, 0.95, 3.4] : [1.5, 2.2, 3.3];
    const sparkCol: Vec3 = char === 0 ? [0.78, 0.36, 1.65] : [0.66, 1.0, 1.95];
    const inkCol: Vec3 = char === 0 ? [0.035, 0.01, 0.085] : [0.11, 0.035, 0.02];
    // large core flash (kept saturated so the arena stays readable under it)
    this.burst(x, y, z, [core[0] * 0.66, core[1] * 0.66, core[2] * 0.66], (heavy ? 1.38 : 1.0) * enh, heavy ? 0.24 : 0.15);
    this.addP({ x, y, z: z + 0.12, life: 0.09, s0: (heavy ? 0.66 : 0.46) * enh, s1: 0.14, r: 1.6, g: 1.6, b: 2.0, a: 0, add: true, drag: 0.8 });
    // ink blobs with glow rim
    const inkN = char === 0 ? (heavy ? 24 : 8) : heavy ? 10 : 4;
    for (let i = 0; i < inkN; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(1.6, heavy ? 12 : 6.5);
      const vx = Math.cos(ang) * sp * 0.65 + dir * this.rr(1, heavy ? 9 : 5);
      const vy = this.rr(0.5, heavy ? 10 : 5.6);
      const life = this.rr(0.4, heavy ? 1.05 : 0.75);
      const size = this.rr(0.16, heavy ? 0.72 : 0.4) * (char === 0 ? 1 : 0.72);
      this.addP({ x: x + this.rr(-0.3, 0.3), y: y + this.rr(-0.3, 0.3), z: z + this.rr(-0.1, 0.3), vx, vy, vz: this.rr(-1.5, 2.4), life, s0: size, s1: size * 1.8, r: inkCol[0], g: inkCol[1], b: inkCol[2], a: 0.9, grav: -12, drag: 0.975, add: false });
      if (char === 0) this.addP({ x, y, z: z + 0.12, vx: vx * 0.8, vy: vy * 0.8, vz: 0, life: life * 0.6, s0: size * 0.8, s1: size * 0.15, r: sparkCol[0] * 0.5, g: sparkCol[1] * 0.5, b: sparkCol[2] * 0.62, a: 0, grav: -7, drag: 0.96, add: true });
    }
    // bright sparks
    this.sparks(x, y, z, sparkCol, heavy ? 62 : 34 + Math.min(18, combo * 3), heavy ? 7 : 5, heavy ? 27 : 19, enh);
    // energy crescents
    const arcs = heavy ? 3 : 2 + (combo >= 3 ? 1 : 0);
    for (let i = 0; i < arcs; i++) {
      this.arcs.push({
        x: x - dir * 0.15, y: y + (i - (arcs - 1) / 2) * 0.2, z: z + 0.12 + i * 0.02, dir,
        tilt: dir * this.rr(-0.5, 0.5) + (i - 1) * 0.32,
        radius: (heavy ? this.rr(0.8, 1.4) : this.rr(0.9, 1.5)) * enh,
        r0: 0.7, width: heavy ? 0.16 : 0.14, life: heavy ? 0.23 : 0.2, max: heavy ? 0.23 : 0.2, col: sparkCol,
      });
    }
    if (heavy) {
      // long slash beam across the screen
      this.addBeam(x - dir * 0.3, y, z + 0.2, dir, 4.0 * enh, 0.52 * enh, 0.22, sparkCol);
      // stacked shockwave dome
      for (let i = 0; i < 3; i++) {
        this.rings.push({ x, z: 0.3, y: 0.03 + i * 0.02, r0: 0.5, r1: (2.4 + i * 0.7) * enh, w: 0.22 - i * 0.035, life: 0.5 + i * 0.14, max: 0.5 + i * 0.14, col: sparkCol, alpha: 0.3 - i * 0.06, tall: 1.0 });
      }
      this.burst(x, y + 0.2, z + 0.4, [sparkCol[0] * 0.46, sparkCol[1] * 0.46, sparkCol[2] * 0.5], 1.0 * enh, 0.24);
      this.dust(x, 0.4, 1.35, char === 0 ? DUST_LIGHT : DUST_WARM, 14);
      this.chunks(x, 0.4, 1.15, 16, char === 0 ? INK : STONE, 1.05, dir);
      this.addCrack(x, 0.5, sparkCol, 0.95);
    } else if (combo >= 3) {
      this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.35, r1: 3.4 * enh, w: 0.26, life: 0.42, max: 0.42, col: sparkCol, alpha: 0.85, tall: 1.2 });
      this.dust(x, 0.4, 0.8, DUST_LIGHT, 5);
    }
  }

  block(x: number, y: number, z: number, dir: number, heavy: boolean) {
    const cols: Vec3[] = [[0.65, 0.85, 1.5], [1.4, 1.0, 0.45]];
    for (let i = 0; i < (heavy ? 30 : 15); i++) {
      const c = cols[i % 2];
      const a = this.rr(-1, 1), sp = this.rr(3, heavy ? 14 : 8.5);
      this.addP({ x, y, z: z + 0.2, vx: -dir * Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, vz: this.rr(0, 2), life: this.rr(0.14, 0.36), s0: this.rr(0.06, 0.15), s1: 0.012, r: c[0] * 1.05, g: c[1] * 1.05, b: c[2] * 1.05, a: 0, grav: -12, drag: 0.96, add: true });
    }
    this.burst(x, y, z + 0.15, [0.9, 1.1, 1.7], heavy ? 1.25 : 0.9, 0.12);
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.2, r1: heavy ? 2.4 : 1.5, w: 0.16, life: 0.26, max: 0.26, col: [0.5, 0.8, 1.5], alpha: 0.75, tall: heavy ? 1.0 : 0.4 });
  }

  parry(x: number, y: number, z: number) {
    this.burst(x, y, z + 0.2, [1.8, 1.55, 2.35], 2.0, 0.22);
    for (let i = 0; i < 48; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(5, 20);
      const c: Vec3 = i % 3 === 0 ? [1.0, 0.9, 1.7] : [1.5, 1.2, 0.45];
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 3), life: this.rr(0.22, 0.6), s0: this.rr(0.07, 0.19), s1: 0.012, r: c[0] * 1.1, g: c[1] * 1.1, b: c[2] * 1.2, a: 0, grav: -5, drag: 0.955, add: true });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y, z: z + 0.2, dir: i === 1 ? -1 : 1, tilt: this.rr(-0.8, 0.8), radius: this.rr(1.3, 2.6), r0: 0.9, width: 0.36, life: 0.4, max: 0.4, col: [1.5, 1.3, 2.4] });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.25, r1: 4.4, w: 0.36, life: 0.46, max: 0.46, col: [1.6, 1.4, 2.2], alpha: 1, tall: 1.8 });
    this.skyFlash = Math.max(this.skyFlash, 0.45);
  }

  dash(x: number, y: number, z: number, dir: number, char: number) {
    const col: Vec3 = char === 0 ? [0.62, 0.28, 1.4] : [0.38, 0.72, 1.5];
    for (let i = 0; i < 22; i++) {
      this.addP({ x: x - dir * this.rr(0.1, 1.2), y: y + this.rr(0.15, 1.85), z: z + this.rr(-0.3, 0.4), vx: -dir * this.rr(1, 5), vy: this.rr(-0.5, 1.2), vz: 0, life: this.rr(0.22, 0.55), s0: this.rr(0.14, 0.46), s1: 0.03, r: col[0] * 0.75, g: col[1] * 0.75, b: col[2] * 0.85, a: 0, drag: 0.94, add: true });
    }
    this.rings.push({ x, z: 0.2, y: 0.03, r0: 0.15, r1: 1.7, w: 0.12, life: 0.3, max: 0.3, col, alpha: 0.7, tall: 0.7 });
    this.dust(x - dir * 0.4, 0.25, 0.7, DUST_LIGHT, 4);
  }

  slam(x: number, z: number, char: number, dir: number, awakened: boolean) {
    const pal: Vec3 = char === 1 ? [0.62, 0.95, 1.85] : [0.66, 0.3, 1.55];
    const ink: Vec3 = char === 1 ? [0.1, 0.03, 0.025] : [0.025, 0.008, 0.07];
    const enh = awakened ? 1.28 : 1;
    // stacked shockwave rings that fill the arena
    for (let i = 0; i < 4; i++) {
      this.rings.push({ x, z, y: 0.03 + i * 0.014, r0: 0.4 + i * 0.3, r1: (3.4 + i * 0.7) * enh, w: 0.24 - i * 0.04, life: 0.58 + i * 0.16, max: 0.58 + i * 0.16, col: pal, alpha: 0.38 - i * 0.07, tall: 1.5 });
    }
    // central pillar of energy + giant flash
    this.addPillar(x, z + 0.15, 0.32 * enh, 9 * enh, 0.5, pal);
    this.burst(x, 0.75, z + 0.25, [pal[0] * 0.55, pal[1] * 0.55, pal[2] * 0.6], 1.25 * enh, 0.26);
    this.addP({ x, y: 0.35, z: z + 0.35, life: 0.13, s0: 0.85, s1: 0.2, r: 1.3, g: 1.4, b: 1.7, a: 0, add: true, drag: 0.8 });
    // flying chunks, sparks and dust
    this.chunks(x, z + 0.25, 1.6, 58, char === 1 ? STONE : INK, 1.15, 0);
    for (let i = 0; i < 62; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(4, 22) * enh;
      this.addP({ x, y: 0.3, z: z + 0.3, vx: -dir * this.rr(0, 12) * Math.cos(ang) + this.rr(-4, 4), vy: this.rr(5, 21) * enh, vz: this.rr(-2.5, 3.5), life: this.rr(0.3, 0.8), s0: this.rr(0.07, 0.23), s1: 0.012, r: pal[0] * 1.18, g: pal[1] * 1.18, b: pal[2] * 1.3, a: 0, grav: -20, drag: 0.965, add: true });
    }
    for (let i = 0; i < 30; i++) {
      this.addP({ x: x + this.rr(-1.6, 1.6), y: 0.1, z: this.rr(0, 0.5), vx: this.rr(-3, 3), vy: this.rr(8, 22) * enh, vz: this.rr(-1, 2.5), life: this.rr(0.4, 0.95), s0: this.rr(0.09, 0.22), s1: 0.012, r: pal[0] * 1.3, g: pal[1] * 1.3, b: pal[2] * 1.4, a: 0, grav: -17, drag: 0.97, add: true });
    }
    this.dust(x, z + 0.4, 2.1, char === 1 ? DUST_LIGHT : DUST_LIGHT, 26, 5.2);
    this.addCrack(x, z + 0.4, pal, 1.5);
    // identity flourish: radial storm bolts for Cable, shadow waves for Rook
    if (char === 1) {
      for (let i = 0; i < 11; i++) {
        const ang = -Math.PI + i * (Math.PI / 10);
        const reach = (5.2 + (i % 3) * 1.5) * enh;
        const ex = x + Math.cos(ang) * reach, ez = 0.2 + Math.abs(Math.sin(ang)) * 1.1;
        const pts: Vec3[] = [];
        const seed = i * 7.3 + Math.floor(this.rnd() * 10);
        for (let k = 0; k < 9; k++) {
          const u = k / 8;
          const jx = (hash1(seed + k * 3.1 + Math.floor(performance.now() * 0.02)) - 0.5) * 0.9 * Math.sin(u * Math.PI);
          pts.push([x + (ex - x) * u + jx, 0.12 + Math.sin(u * Math.PI) * (0.5 + (i % 3) * 0.55) + jx * 0.5, 0.3 + (ez - 0.2) * u]);
        }
        this.skyBolts.push({ pts, branches: [], life: 0.3, max: 0.3 });
      }
      this.triggerLightning(true);
    } else {
      for (let i = 0; i < 8; i++) {
        this.arcs.push({ x: x + this.rr(-1.2, 1.2), y: 0.8 + this.rr(0, 1.2), z: 0.4, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.2, 1.2), radius: this.rr(2.4, 4.8) * enh, r0: 0.5, width: 0.62, life: 0.72, max: 0.72, col: pal });
      }
      for (let i = 0; i < 3; i++) this.addPillar(x + (i - 1) * 0.8, 0.4 + i * 0.15, 0.55, 12 * enh, 0.5 + i * 0.08, [0.42, 0.16, 1.05]);
    }
    this.skyFlash = Math.max(this.skyFlash, 0.55);
  }

  awaken(x: number, y: number, char: number) {
    const pal: Vec3 = char === 0 ? [0.78, 0.34, 1.75] : [0.58, 0.94, 1.85];
    // towering light pillar + ground shock rings
    this.addPillar(x, 0.2, 0.4, 11, 0.9, pal);
    this.addPillar(x, 0.2, 0.15, 12, 0.8, [pal[0] * 1.1, pal[1] * 1.05, pal[2] * 1.1]);
    this.burst(x, 1.25, 0.3, [pal[0] * 0.5, pal[1] * 0.5, pal[2] * 0.56], 0.95, 0.32);
    for (let i = 0; i < 4; i++) this.rings.push({ x, z: 0.1, y: 0.04 + i * 0.02, r0: 0.3, r1: 3.2 + i * 0.8, w: 0.24 - i * 0.035, life: 0.68 + i * 0.16, max: 0.68 + i * 0.16, col: pal, alpha: 0.52 - i * 0.1, tall: 1.7 });
    for (let i = 0; i < 150; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(1.2, 8.5), h = this.rr(0.2, 3.2);
      this.addP({ x: x + Math.cos(ang) * 0.5, y: h, z: 0.25 + Math.sin(ang) * 0.35, vx: Math.cos(ang) * sp * 0.6, vy: this.rr(3, 16), vz: Math.sin(ang) * sp * 0.35, life: this.rr(0.5, 1.5), s0: this.rr(0.07, 0.26), s1: 0.02, r: pal[0] * 1.25, g: pal[1] * 1.25, b: pal[2] * 1.4, a: 0, grav: this.rr(-3, 3), drag: 0.965, add: true });
    }
    for (let i = 0; i < 7; i++) this.arcs.push({ x, y: 1.2, z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.3, 1.3), radius: this.rr(1.5, 2.8), r0: 0.6, width: 0.22, life: 0.7, max: 0.7, col: pal });
    this.dust(x, 0.35, 1.7, DUST_LIGHT, 16, 4.2);
    this.chunks(x, 0.35, 1.3, 14, char === 0 ? INK : STONE, 0.95, 0);
    this.addCrack(x, 0.3, pal, 1.1);
    this.skyFlash = Math.max(this.skyFlash, char === 1 ? 0.85 : 0.35);
  }

  breaker(x: number, y: number, z: number) {
    const pal: Vec3 = [1.2, 0.85, 1.9];
    this.rings.push({ x, z: 0.2, y: 0.04, r0: 0.2, r1: 3.2, w: 0.24, life: 0.4, max: 0.4, col: pal, alpha: 0.62, tall: 1.3 });
    this.burst(x, y, z + 0.2, [1.4, 1.2, 1.9], 1.35, 0.22);
    for (let i = 0; i < 44; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(5, 18);
      this.addP({ x, y, z: z + 0.2, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 2), life: this.rr(0.22, 0.55), s0: this.rr(0.07, 0.18), s1: 0.012, r: 1.25, g: 0.95, b: 1.65, a: 0, drag: 0.955, add: true });
    }
    for (let i = 0; i < 3; i++) this.arcs.push({ x, y, z: 0.3, dir: i === 1 ? -1 : 1, tilt: 0.3 - i * 0.5, radius: 2.0, r0: 0.7, width: 0.34, life: 0.32, max: 0.32, col: pal });
    this.dust(x, 0.3, 0.9, DUST_LIGHT, 6);
  }

  ko(x: number, y: number, z: number, attackerChar: number) {
    const pal: Vec3 = attackerChar === 0 ? [0.78, 0.34, 1.75] : [0.62, 0.95, 1.85];
    this.burst(x, y, z + 0.2, [pal[0] * 0.8, pal[1] * 0.8, pal[2] * 0.88], 2.5, 0.4);
    this.addP({ x, y, z: z + 0.3, life: 0.18, s0: 1.15, s1: 0.2, r: 1.7, g: 1.7, b: 2.1, a: 0, add: true, drag: 0.82 });
    for (let i = 0; i < 4; i++) this.rings.push({ x, z: 0.3, y: 0.04 + i * 0.02, r0: 0.5, r1: 4.6 + i * 1.1, w: 0.3 - i * 0.05, life: 0.6 + i * 0.16, max: 0.6 + i * 0.16, col: pal, alpha: 0.52 - i * 0.09, tall: 2.0 });
    for (let i = 0; i < 140; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(4, 24);
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 2.5, vz: this.rr(-3, 3), life: this.rr(0.35, 1.1), s0: this.rr(0.07, 0.24), s1: 0.012, r: pal[0] * 1.1, g: pal[1] * 1.1, b: pal[2] * 1.25, a: 0, grav: -8, drag: 0.965, add: true });
    }
    for (let i = 0; i < 8; i++) this.arcs.push({ x, y, z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.2, 1.2), radius: this.rr(2.6, 4.8), r0: 0.6, width: 0.55, life: 0.85, max: 0.85, col: pal });
    this.dust(x, 0.4, 1.9, DUST_LIGHT, 22, 5);
    this.chunks(x, 0.4, 1.5, 26, attackerChar === 0 ? INK : STONE, 1.15, 0);
    this.addCrack(x, 0.45, pal, 1.3);
  }

  tendrilLaunch(x: number, y: number, dir: number, awakened: boolean) {
    const pal: Vec3 = [0.7, 0.31, 1.6];
    const enh = awakened ? 1.3 : 1;
    this.addBeam(x - dir * 0.2, y, 0.35, dir, 4.2 * enh, 0.55 * enh, 0.3, pal);
    for (let i = 0; i < 3; i++) {
      this.arcs.push({ x, y: y + this.rr(-0.2, 0.35), z: 0.3 + i * 0.03, dir, tilt: dir * this.rr(-0.35, 0.45) + (i - 1) * 0.13, radius: this.rr(1.0, 1.7) * enh, r0: 0.4, width: 0.16, life: 0.42, max: 0.42, col: pal });
    }
    for (let i = 0; i < 46; i++) {
      const sp = this.rr(4, 17) * enh;
      const isInk = i % 2 === 0;
      this.addP({ x: x - dir * 0.2, y: y + this.rr(-0.4, 0.5), z: this.rr(0, 0.45), vx: dir * sp, vy: this.rr(-1, 7), vz: this.rr(-1, 2.6), life: this.rr(0.32, 0.9), s0: isInk ? this.rr(0.2, 0.6) : this.rr(0.07, 0.22), s1: isInk ? 0.5 : 0.012, r: isInk ? 0.035 : pal[0] * 1.2, g: isInk ? 0.01 : pal[1] * 1.2, b: isInk ? 0.09 : pal[2] * 1.3, a: isInk ? 0.9 : 0, grav: -8, drag: 0.97, add: !isInk });
    }
    this.rings.push({ x: x + dir * 1.2, z: 0.3, y: 0.03, r0: 0.2, r1: 3.4 * enh, w: 0.24, life: 0.4, max: 0.4, col: pal, alpha: 0.55, tall: 1.4 });
    this.burst(x + dir * 0.6, y, 0.35, [1.0, 0.5, 1.8], 1.15 * enh, 0.2);
    this.dust(x + dir * 1.2, 0.35, 1.2, DUST_LIGHT, 10);
    this.chunks(x + dir * 1.0, 0.35, 1.0, 8, INK, 0.95, dir);
    this.addCrack(x + dir * 1.0, 0.4, pal, 0.75);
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
    for (let i = this.beams.length - 1; i >= 0; i--) { this.beams[i].life -= dt; if (this.beams[i].life <= 0) this.beams.splice(i, 1); }
    for (let i = this.pillars.length - 1; i >= 0; i--) { this.pillars[i].life -= dt; if (this.pillars[i].life <= 0) this.pillars.splice(i, 1); }
    for (let i = this.cracks.length - 1; i >= 0; i--) { this.cracks[i].life -= dt; if (this.cracks[i].life <= 0) this.cracks.splice(i, 1); }
    if (dt <= 0.0001) return;

    // ambient city specks drifting through the plaza
    if (this.rnd() < dt * 14) {
      const side = this.rnd() < 0.5 ? -1 : 1;
      const emberCol: Vec3 = this.rnd() < 0.5 ? [1.3, 0.62, 0.22] : [0.50, 0.34, 1.15];
      this.addP({ x: side * this.rr(5.2, 11.0), y: this.rr(0.1, 2.2), z: this.rr(-3.6, 1.5), vx: this.rr(-0.4, 0.4), vy: this.rr(0.3, 1.1), vz: this.rr(-0.1, 0.25), life: this.rr(1.3, 2.8), s0: this.rr(0.035, 0.09), s1: 0.01, r: emberCol[0] * 1.1, g: emberCol[1] * 1.1, b: emberCol[2] * 1.2, a: 0, drag: 0.999, add: true });
    }
    if (!st) return;
    for (let i = 0; i < 2; i++) {
      const f = st.f[i];
      if (f.rag) {
        // ragdoll skid dust: kicks up a trail while the body flies and tumbles
        if (Math.abs(f.vx) > 3 && this.rnd() < dt * 40) {
          const j = f.rag.joints.pelvis;
          this.dust(j[0], Math.max(-1.4, Math.min(1.4, j[2])), 0.55, DUST_LIGHT, 1, 1.0);
          if (j[1] < 0.5 && this.rnd() < dt * 70) this.dust(j[0], j[2], 0.75, DUST_LIGHT, 1, 1.4);
        }
        continue;
      }
      const awakened = f.awakenTicks > 0;
      const pal: Vec3 = f.char === 0 ? [0.72, 0.32, 1.55] : [0.5, 0.86, 1.75];
      if (awakened && this.rnd() < dt * 55) {
        const ang = this.rnd() * TAU, rad = this.rr(0.35, 1.05);
        this.addP({ x: f.x + Math.cos(ang) * rad, y: this.rr(0.08, 0.8), z: this.rr(-0.15, 0.5), vx: this.rr(-0.5, 0.5), vy: this.rr(1.6, 4.4), vz: this.rr(-0.3, 0.3), life: this.rr(0.5, 1.3), s0: this.rr(0.07, 0.2), s1: 0.018, r: pal[0] * 1.9, g: pal[1] * 1.9, b: pal[2] * 2.1, a: 0, grav: 0.6, drag: 0.975, add: true });
      }
      if (f.state === 'dash' && this.rnd() < dt * 120) {
        this.addP({ x: f.x - f.facing * this.rr(0.0, 0.55), y: this.rr(0.3, 1.9), z: this.rr(-0.2, 0.35), vx: -f.facing * this.rr(0.4, 2.2), vy: this.rr(-0.2, 0.6), vz: 0, life: this.rr(0.2, 0.42), s0: this.rr(0.18, 0.52), s1: 0.04, r: pal[0] * 0.85, g: pal[1] * 0.85, b: pal[2] * 0.95, a: 0, drag: 0.94, add: true });
      }
      if (fawakenedJump(f.awakenTicks) && this.rnd() < dt * 30) {
        this.addP({ x: f.x + this.rr(-0.6, 0.6), y: this.rr(0.1, 2.2), z: this.rr(0, 0.45), vx: this.rr(-0.2, 0.2), vy: this.rr(0.5, 1.4), vz: 0, life: this.rr(0.45, 1.1), s0: this.rr(0.05, 0.12), s1: 0.012, r: pal[0] * 1.2, g: pal[1] * 1.2, b: pal[2] * 1.3, a: 0, drag: 0.98, add: true });
      }
    }
  }

  // adds transient ribbons and fills the particle buffer; returns particle instance count
  render(R: RenderAPI, particleBuf: Float32Array, time: number): number {
    // ground cracks (dark fissures with a hot energy seam)
    for (const ck of this.cracks) {
      const u = 1 - ck.life / ck.max;
      const a = Math.min(1, (1 - u) * 2.4) * Math.min(1, u * 16);
      const glow = Math.max(0, 1 - u * 2.6);
      const spokes = 6 + Math.round(ck.power * 2);
      for (let s = 0; s < spokes; s++) {
        const base = ck.seed + s * (TAU / spokes) + (hash1(ck.seed + s * 1.7) - 0.5) * 0.55;
        const len = ck.r * (0.6 + 0.45 * hash1(ck.seed * 1.3 + s * 5.1));
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        const gpts: Vec3[] = [], gcols: Vec4[] = [], gw: number[] = [];
        const K = 6;
        for (let k = 0; k <= K; k++) {
          const t = k / K;
          const ang = base + (hash1(ck.seed + s * 3.3 + k * 2.1) - 0.5) * 0.5 * t;
          const rr2 = len * t;
          const px = ck.x + Math.cos(ang) * rr2, pz = ck.z + Math.sin(ang) * rr2 * 0.62;
          const w = (0.05 + 0.15 * ck.power) * (1 - t * 0.82);
          pts.push([px, 0.022, pz]); widths.push(w * 2);
          cols.push([0.012 * a, 0.012 * a, 0.022 * a, 0.94 * a]);
          gpts.push([px, 0.03, pz]); gw.push(w * 0.9);
          gcols.push([ck.col[0] * 1.6 * glow * a, ck.col[1] * 1.6 * glow * a, ck.col[2] * 1.8 * glow * a, 0.85]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: false });
        if (glow > 0.02) R.ribbon({ pts: gpts, widths: gw, colors: gcols, additive: true });
      }
    }
    // shockwave rings and domes
    for (const rg of this.rings) {
      const u = 1 - rg.life / rg.max;
      const e = 1 - Math.pow(1 - clamp01(u), 2.2);
      const rad = rg.r0 + (rg.r1 - rg.r0) * e;
      const alpha = Math.pow(1 - clamp01(u), 1.4) * rg.alpha;
      const N = 44;
      const layers = rg.tall ? 3 : 1;
      for (let L = 0; L < layers; L++) {
        const lf = L / Math.max(1, layers - 1);
        const yy = rg.y + (rg.tall ?? 0) * lf * 1.25 * (0.35 + 0.65 * e);
        const radL = rad * (1 - 0.62 * lf * lf) * (layers > 1 && L > 0 ? 1 : 1);
        const aL = alpha * (L === 0 ? 0.9 : 0.34 * (1 - lf * 0.7));
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * TAU;
          pts.push([rg.x + Math.cos(a) * radL, yy, rg.z + Math.sin(a) * radL * 0.72]);
          widths.push(rg.w * (0.55 + 0.45 * Math.sin(a * 3 + time * 4) ** 2) * (L === 0 ? 1 : 0.68));
          cols.push([rg.col[0] * 0.8 * aL, rg.col[1] * 0.8 * aL, rg.col[2] * 0.9 * aL, 0.95]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: true });
        if (L === 0) {
          const pts2: Vec3[] = [], cols2: Vec4[] = [];
          const rad2 = Math.max(0.02, rad - rg.w * 1.4);
          for (let i = 0; i <= N; i++) {
            const a = (i / N) * TAU;
            pts2.push([rg.x + Math.cos(a) * rad2, rg.y + 0.012, rg.z + Math.sin(a) * rad2 * 0.72]);
            cols2.push([rg.col[0] * 0.5 * alpha, rg.col[1] * 0.5 * alpha, rg.col[2] * 0.62 * alpha, 0.9]);
          }
          R.ribbon({ pts: pts2, widths: widths.map((w) => w * 0.55), colors: cols2, additive: true });
        }
      }
    }
    // horizontal slash beams
    for (const bm of this.beams) {
      const u = 1 - bm.life / bm.max;
      const grow = 1 - Math.pow(1 - clamp01(u), 2.6);
      const alpha = Math.pow(1 - clamp01(u), 1.1) * clamp01(u * 12);
      const len = bm.len * (0.35 + 0.65 * grow);
      for (let layer = 0; layer < 3; layer++) {
        const lw = bm.width * (layer === 0 ? 1.15 : layer === 1 ? 0.62 : 0.26);
        const lcol: Vec3 = layer === 2 ? [bm.col[0] * 1.25 + 0.18, bm.col[1] * 1.25 + 0.18, bm.col[2] * 1.25 + 0.18] : bm.col;
        const la = alpha * (layer === 0 ? 0.1 : layer === 1 ? 0.24 : 0.34);
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        const K = 12;
        for (let k = 0; k <= K; k++) {
          const t = k / K;
          const w = lw * Math.pow(Math.sin(Math.min(1, t * 1.08) * Math.PI * 0.5), 0.6) * (1 - 0.72 * t * t);
          pts.push([bm.x + bm.dir * len * t, bm.y + Math.sin(t * 6.0 + time * 18) * 0.06 * (1 - t), bm.z + 0.05 + layer * 0.03]);
          widths.push(Math.max(0.02, w));
          cols.push([lcol[0] * 1.0 * la, lcol[1] * 1.0 * la, lcol[2] * 1.12 * la, 0.95]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: true });
      }
    }
    // vertical light pillars
    for (const pl of this.pillars) {
      const u = 1 - pl.life / pl.max;
      const grow = 1 - Math.pow(1 - clamp01(u), 3.0);
      const alpha = Math.pow(1 - clamp01(u), 1.2) * clamp01(u * 14);
      const h = pl.h * grow;
      for (let plane = 0; plane < 2; plane++) {
        for (let layer = 0; layer < 2; layer++) {
          const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
          const r0 = pl.r * (layer === 0 ? 1.2 : 0.46);
          const col: Vec3 = layer === 0 ? pl.col : [pl.col[0] * 1.15 + 0.08, pl.col[1] * 1.15 + 0.08, pl.col[2] * 1.15 + 0.12];
          const la = alpha * (layer === 0 ? 0.09 : 0.2);
          const K = 8;
          for (let k = 0; k <= K; k++) {
            const t = k / K;
            const w = r0 * (1.15 - 0.55 * t + 0.25 * Math.sin(t * 9 + time * 14));
            const ox = plane === 0 ? w : 0, oz = plane === 0 ? 0 : w * 0.8;
            pts.push([pl.x + ox, 0.05 + h * t, pl.z + oz]);
            widths.push(Math.max(0.04, w * 1.15));
            cols.push([col[0] * la, col[1] * la, col[2] * 1.12 * la, 0.95]);
          }
          R.ribbon({ pts, widths, colors: cols, additive: true });
        }
      }
    }
    // slash arcs
    for (const ar of this.arcs) {
      const u = 1 - ar.life / ar.max;
      const grow = 1 - Math.pow(1 - u, 2.4);
      const alpha = Math.pow(1 - clamp01(u), 1.25) * clamp01(u * 10);
      const rad = ar.radius * (0.68 + 0.42 * grow);
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const N = 16;
      const span = 1.95;
      for (let i = 0; i <= N; i++) {
        const uu = i / N;
        const ang = (-span / 2 + span * uu) * ar.dir + ar.tilt;
        const taper = Math.sin(uu * Math.PI);
        const r = rad * (0.9 + 0.14 * Math.sin(uu * Math.PI));
        pts.push([ar.x + ar.dir * Math.cos(ang) * r * 0.72 + ar.r0 * ar.dir * (1 - grow) * -0.4, ar.y + Math.sin(ang) * r * 0.86, ar.z + 0.1]);
        widths.push(ar.width * (0.2 + 0.72 * taper) * (1 - u * 0.55));
        cols.push([ar.col[0] * 0.17 * alpha * taper, ar.col[1] * 0.17 * alpha * taper, ar.col[2] * 0.21 * alpha * taper, 0.95]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
      const pts2 = pts.map((p) => [p[0], p[1] + 0.01, p[2] + 0.02] as Vec3);
      R.ribbon({ pts: pts2, widths: widths.map((w) => w * 0.32), colors: cols.map((c) => [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1, 0.95] as Vec4), additive: true });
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
      drawPts(b.pts, 0.42);
      for (const br of b.branches) drawPts(br, 0.22);
    }
    // particles -> buffer
    let n = 0;
    for (const p of this.particles) {
      if (n >= P_MAX) break;
      const u = clamp01(p.life / p.max);
      const fade = Math.pow(u, 0.75);
      const size = (p.s0 + (p.s1 - p.s0) * (1 - u)) * (p.add ? 0.82 : 1);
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
