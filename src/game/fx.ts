// Screen-filling battleground VFX: shockwave rings and domes, beams, light pillars, ground cracks,
// dust clouds, flying debris, sparks and storm lightning. All visuals are code generated.
import { RenderAPI } from '../engine/renderApi';
import { TAU, Vec3, Vec4, clamp01, hash1 } from '../engine/math';
import { MatchState } from '../sim';
import { MOVES, MoveId } from './moves';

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
const FORGE_ROCK: Vec3[] = [[0.16, 0.1, 0.08], [0.3, 0.16, 0.1], [0.45, 0.2, 0.08], [0.85, 0.36, 0.1]];
const FORGE_ORANGE: Vec3 = [1.35, 0.55, 0.14];
const FORGE_HOT: Vec3 = [1.75, 1.0, 0.3];
// CIPHER: P1 green code glass, P2 magenta mirror.
const CIPHER_G: Vec3 = [0.36, 1.7, 0.78];
const CIPHER_GH: Vec3 = [0.86, 2.2, 1.3];
const CIPHER_M: Vec3 = [1.8, 0.36, 1.45];
const CIPHER_MH: Vec3 = [2.2, 0.82, 1.95];
const cipherCols = (side = 0): { pal: Vec3; hot: Vec3 } => side === 1 ? { pal: CIPHER_M, hot: CIPHER_MH } : { pal: CIPHER_G, hot: CIPHER_GH };
const CIPHER_DEBRIS: Vec3[] = [[0.04, 0.14, 0.09], [0.1, 0.36, 0.2], [0.4, 1.15, 0.62], [0.75, 1.8, 1.05]];
const CIPHER_DEBRIS_M: Vec3[] = [[0.13, 0.03, 0.11], [0.36, 0.09, 0.3], [1.15, 0.35, 0.9], [1.8, 0.72, 1.55]];
const palOf = (char: number, side = 0): Vec3 => char === 0 ? [0.78, 0.36, 1.65] : char === 1 ? [0.66, 1.0, 1.95] : char === 2 ? FORGE_ORANGE : cipherCols(side).hot;
interface PatchView { x: number; r: number; ticks: number; max: number; hot: boolean; }
interface ShardFly { x0: number; x1: number; y1: number; side: 0 | 1; life: number; max: number; }

export class FX {
  particles: Particle[] = [];
  arcs: Arc[] = [];
  rings: Ring[] = [];
  beams: Beam[] = [];
  pillars: Pillar[] = [];
  cracks: Crack[] = [];
  patches: PatchView[] = [];
  shards: ShardFly[] = [];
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
    this.beams.length = 0; this.pillars.length = 0; this.cracks.length = 0; this.patches.length = 0; this.shards.length = 0;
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
        life, s0: this.rr(0.4, 0.85) * scale, s1: this.rr(1.2, 2.1) * scale,
        r: col[0] * this.rr(0.88, 1.08), g: col[1] * this.rr(0.88, 1.08), b: col[2] * this.rr(0.88, 1.08),
        a: 0.22, grav: 0.35, drag: 0.93, add: false,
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
  private sparks(x: number, y: number, z: number, col: Vec3, count: number, sMin: number, sMax: number, enh: number, grav = -14, sizeK = 1) {
    for (let i = 0; i < count; i++) {
      const ang = this.rr(-1.05, 1.05), sp = this.rr(sMin, sMax) * enh;
      const vx = Math.cos(ang) * sp + this.rr(-2.5, 2.5);
      const vy = Math.sin(ang) * sp + this.rr(0.5, 5);
      this.addP({
        x, y, z: z + this.rr(0, 0.3), vx, vy, vz: this.rr(-2.5, 3.5),
        life: this.rr(0.22, 0.72), s0: this.rr(0.07, 0.23) * sizeK, s1: 0.014 * Math.max(0.6, sizeK),
        r: col[0] * 1.12, g: col[1] * 1.12, b: col[2] * 1.28, a: 0, grav, drag: 0.968, add: true,
      });
    }
  }

  // ---------- high level effects ----------
  // Wind-up tell: a ring closes on the attacker and motes gather at the striking point, so players can
  // read the move that is coming (small for jabs, bright for the finisher and heavy).
  windup(x: number, z: number, dir: number, char: number, move: MoveId, awakened: boolean, startupSec: number, side = 0) {
    const pal: Vec3 = char === 0 ? [0.72, 0.32, 1.55] : char === 1 ? [0.5, 0.86, 1.75] : char === 2 ? [1.15, 0.42, 0.1] : cipherCols(side).hot;
    const enh = awakened ? 1.18 : 1;
    const heavy = move === 'heavy';
    const fin = move === 'light3';
    const lite = move === 'light1';
    const life = clamp01(startupSec / 0.55) * 0.5 + 0.14;
    this.rings.push({
      x, z, y: 0.04, r0: (heavy ? 1.6 : fin ? 1.15 : 0.8) * enh, r1: heavy ? 0.42 : fin ? 0.5 : 0.34,
      w: heavy ? 0.13 : fin ? 0.09 : 0.055, life, max: life, col: pal, alpha: lite ? 0.18 : heavy ? 0.34 : 0.26, tall: heavy ? 0.8 : fin ? 0.45 : 0.12,
    });
    const count = heavy ? (char === 1 ? 22 : char === 2 ? 18 : 22) : fin ? 12 : move === 'light2' ? 8 : 4;
    const gx = x + dir * (heavy ? 0.85 : fin ? 0.7 : 0.5), gy = char === 0 ? 1.3 : char === 1 ? 1.12 : 1.2;
    for (let i = 0; i < count; i++) {
      const ang = this.rr(0, TAU), rad = this.rr(0.5, heavy ? 1.5 : 0.95);
      const li = this.rr(0.18, 0.42);
      const sx = gx + Math.cos(ang) * rad, sy = gy + this.rr(-0.55, 0.7), sz = z + Math.sin(ang) * rad * 0.5;
      this.addP({
        x: sx, y: Math.max(0.12, sy), z: sz, vx: (gx - sx) / li, vy: (gy - Math.max(0.12, sy)) / li, vz: (z - sz) / li,
        life: li, s0: this.rr(0.05, 0.12) * enh, s1: 0.012, r: pal[0] * 1.25, g: pal[1] * 1.25, b: pal[2] * 1.4, a: 0, grav: 0, drag: 0.99, add: true,
      });
    }
  }

  // Release swing: the visible strike trail (fires on the active frame even when the move whiffs).
  strike(x: number, y: number, z: number, dir: number, char: number, move: MoveId, awakened: boolean, side = 0) {
    const pal: Vec3 = palOf(char, side);
    const enh = awakened ? 1.18 : 1;
    if (char === 3 && move === 'heavy') {
      // CIPHER Rewrite Step release: three glass shard cuts and stacked glitch bars at the arrival point.
      this.cipherSlash(x, y, z, dir, side as 0 | 1, awakened);
      return;
    }
    if (move === 'light1') {
      this.addBeam(x - dir * 0.8, y, z + 0.12, dir, 1.05 * enh, 0.09, 0.12, pal);
      this.arcs.push({ x: x - dir * 0.5, y, z: z + 0.14, dir, tilt: dir * 0.12, radius: 0.62 * enh, r0: 0.5, width: 0.07, life: 0.13, max: 0.13, col: pal });
      for (let i = 0; i < 7; i++) {
        const a = this.rr(-0.5, 0.5), sp = this.rr(3, 9);
        this.addP({ x: x - dir * 0.3, y: y + this.rr(-0.2, 0.25), z: z + this.rr(0, 0.2), vx: dir * Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: this.rr(-0.5, 1), life: this.rr(0.12, 0.26), s0: this.rr(0.04, 0.09), s1: 0.01, r: pal[0] * 1.1, g: pal[1] * 1.1, b: pal[2] * 1.25, a: 0, grav: -4, drag: 0.95, add: true });
      }
    } else if (move === 'light2') {
      this.addBeam(x - dir * 0.95, y, z + 0.12, dir, 1.35 * enh, 0.11, 0.14, pal);
      this.arcs.push({ x: x - dir * 0.6, y, z: z + 0.14, dir, tilt: dir * 0.7, radius: 0.92 * enh, r0: 0.55, width: 0.1, life: 0.16, max: 0.16, col: pal });
      this.arcs.push({ x: x - dir * 0.6, y, z: z + 0.12, dir, tilt: -dir * 0.45, radius: 0.72 * enh, r0: 0.5, width: 0.07, life: 0.13, max: 0.13, col: pal });
      this.rings.push({ x: x - dir * 0.2, z: 0.3, y: 0.04, r0: 0.2, r1: 1.15 * enh, w: 0.07, life: 0.2, max: 0.2, col: pal, alpha: 0.22, tall: 0.35 });
      for (let i = 0; i < 12; i++) {
        const a = this.rr(-0.7, 0.7), sp = this.rr(4, 13);
        this.addP({ x: x - dir * 0.4, y: y + this.rr(-0.25, 0.3), z: z + this.rr(0, 0.2), vx: dir * Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: this.rr(-0.8, 1.2), life: this.rr(0.14, 0.32), s0: this.rr(0.04, 0.11), s1: 0.01, r: pal[0] * 1.12, g: pal[1] * 1.12, b: pal[2] * 1.28, a: 0, grav: -5, drag: 0.95, add: true });
      }
    } else if (move === 'light3') {
      this.addBeam(x - dir * 1.2, y, z + 0.14, dir, 1.85 * enh, 0.17, 0.18, pal);
      for (let i = 0; i < 3; i++) this.arcs.push({ x: x - dir * 0.75, y: y + (i - 1) * 0.16, z: z + 0.14, dir, tilt: dir * 0.2 + (i - 1) * 0.5, radius: (1.05 + i * 0.14) * enh, r0: 0.55, width: 0.11, life: 0.2, max: 0.2, col: pal });
      this.rings.push({ x: x - dir * 0.3, z: 0.3, y: 0.04, r0: 0.25, r1: 2.0 * enh, w: 0.13, life: 0.3, max: 0.3, col: pal, alpha: 0.32, tall: 0.75 });
      this.dust(x - dir * 0.3, 0.3, 0.45, DUST_LIGHT, 3);
      this.chunks(x - dir * 0.2, 0.3, 0.65, 4, char === 0 ? INK : STONE, 0.85, dir);
      for (let i = 0; i < 16; i++) {
        const a = this.rr(-0.8, 0.8), sp = this.rr(5, 16);
        this.addP({ x: x - dir * 0.5, y: y + this.rr(-0.3, 0.35), z: z + this.rr(0, 0.25), vx: dir * Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: this.rr(-1, 1.5), life: this.rr(0.16, 0.4), s0: this.rr(0.05, 0.14), s1: 0.01, r: pal[0] * 1.15, g: pal[1] * 1.15, b: pal[2] * 1.3, a: 0, grav: -6, drag: 0.95, add: true });
      }
    } else if (move === 'heavy') {
      if (char === 0) {
        this.addBeam(x - dir * 1.5, y, z + 0.18, dir, 2.2 * enh, 0.24 * enh, 0.2, pal);
        for (let i = 0; i < 3; i++) this.arcs.push({ x: x - dir * 0.8, y: y + this.rr(-0.2, 0.3), z: z + 0.16 + i * 0.02, dir, tilt: dir * this.rr(-0.35, 0.45) + (i - 1) * 0.2, radius: this.rr(0.95, 1.35) * enh, r0: 0.5, width: 0.14, life: 0.22, max: 0.22, col: pal });
      } else if (char === 1) {
        // Cable: the arms drive down into the ground; a small compress ring marks the release before the slam
        this.rings.push({ x: x - dir * 0.45, z: 0.3, y: 0.03, r0: 0.4, r1: 2.1 * enh, w: 0.16, life: 0.26, max: 0.26, col: pal, alpha: 0.3, tall: 0.9 });
        this.arcs.push({ x: x - dir * 0.5, y: 0.95, z: z + 0.15, dir, tilt: dir * 0.15, radius: 1.15 * enh, r0: 0.6, width: 0.16, life: 0.2, max: 0.2, col: pal });
        this.dust(x - dir * 0.45, 0.3, 0.6, DUST_WARM, 4);
        this.chunks(x - dir * 0.45, 0.3, 0.8, 5, STONE, 0.9, dir);
      } else {
        // Blastforge: both gauntlets slam down; a hot compress ring and embers mark the release
        this.rings.push({ x: x - dir * 0.5, z: 0.3, y: 0.03, r0: 0.4, r1: 2.0 * enh, w: 0.17, life: 0.28, max: 0.28, col: FORGE_ORANGE, alpha: 0.36, tall: 0.8 });
        this.rings.push({ x: x - dir * 0.5, z: 0.3, y: 0.03, r0: 0.25, r1: 1.1 * enh, w: 0.12, life: 0.22, max: 0.22, col: FORGE_HOT, alpha: 0.34, tall: 0.35 });
        this.arcs.push({ x: x - dir * 0.5, y: 0.9, z: z + 0.15, dir, tilt: dir * 0.15, radius: 1.1 * enh, r0: 0.6, width: 0.16, life: 0.22, max: 0.22, col: FORGE_HOT });
        this.dust(x - dir * 0.45, 0.3, 0.65, DUST_WARM, 4);
        this.chunks(x - dir * 0.45, 0.3, 0.8, 6, FORGE_ROCK, 0.9, dir);
      }
      for (let i = 0; i < 22; i++) {
        const a = this.rr(-0.9, 0.9), sp = this.rr(6, 19);
        this.addP({ x: x - dir * 0.6, y: y + this.rr(-0.35, 0.4), z: z + this.rr(0, 0.3), vx: dir * Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: this.rr(-1.2, 1.8), life: this.rr(0.18, 0.45), s0: this.rr(0.05, 0.15), s1: 0.01, r: pal[0] * 1.15, g: pal[1] * 1.15, b: pal[2] * 1.3, a: 0, grav: -7, drag: 0.95, add: true });
      }
    }
  }

  hit(x: number, y: number, z: number, dir: number, heavy: boolean, char: number, awakened: boolean, combo: number, move: MoveId = 'light1', targetChar = 1, side = 0) {
    const enh = awakened ? 1.25 : 1;
    const cpal = cipherCols(side);
    const core: Vec3 = char === 0 ? [1.9, 0.95, 3.4] : char === 1 ? [1.5, 2.2, 3.3] : char === 2 ? [2.4, 1.0, 0.28] : [0.8, 2.4, 1.3];
    const sparkCol: Vec3 = char === 0 ? [0.78, 0.36, 1.65] : char === 1 ? [0.66, 1.0, 1.95] : char === 2 ? FORGE_ORANGE : cpal.hot;
    const inkCol: Vec3 = char === 0 ? [0.035, 0.01, 0.085] : char === 1 ? [0.11, 0.035, 0.02] : char === 2 ? [0.12, 0.045, 0.015] : [0.03, 0.1, 0.065];
    const targetDebris = targetChar === 0 ? INK : targetChar === 2 ? FORGE_ROCK : targetChar === 3 ? (side === 1 ? CIPHER_DEBRIS_M : CIPHER_DEBRIS) : STONE;
    const isHeavy = move === 'heavy' || heavy;
    const isFin = move === 'light3';
    const isMid = move === 'light2';
    // core flash (kept saturated so the arena stays readable under it)
    this.burst(x, y, z, [core[0] * 0.42, core[1] * 0.42, core[2] * 0.42], (isHeavy ? 0.56 : isFin ? 0.5 : isMid ? 0.5 : 0.42) * enh, isHeavy ? 0.16 : isFin ? 0.14 : 0.12);
    this.addP({ x, y, z: z + 0.12, life: 0.08, s0: (isHeavy ? 0.34 : isFin ? 0.3 : isMid ? 0.24 : 0.18) * enh, s1: 0.08, r: 1.15, g: 1.15, b: 1.45, a: 0, add: true, drag: 0.8 });
    // ink / stone chips with a glow rim
    const inkN = char === 0 ? (isHeavy ? 15 : isFin ? 11 : isMid ? 7 : 4) : char === 2 ? (isHeavy ? 13 : isFin ? 9 : isMid ? 6 : 3) : char === 3 ? (isHeavy ? 12 : isFin ? 9 : isMid ? 6 : 3) : (isHeavy ? 7 : isFin ? 6 : isMid ? 4 : 2);
    for (let i = 0; i < inkN; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(1.6, isHeavy ? 12 : isFin ? 9 : 6.5);
      const vx = Math.cos(ang) * sp * 0.65 + dir * this.rr(1, isHeavy ? 9 : isFin ? 7 : 5);
      const vy = this.rr(0.5, isHeavy ? 10 : isFin ? 8 : 5.6);
      const life = this.rr(0.4, isHeavy ? 1.05 : isFin ? 0.9 : 0.72);
      const size = this.rr(0.16, isHeavy ? 0.72 : isFin ? 0.52 : 0.36) * (char === 0 ? 1 : char === 2 ? 0.84 : char === 3 ? 0.8 : 0.72);
      this.addP({ x: x + this.rr(-0.3, 0.3), y: y + this.rr(-0.3, 0.3), z: z + this.rr(-0.1, 0.3), vx, vy, vz: this.rr(-1.5, 2.4), life, s0: size, s1: size * 1.8, r: inkCol[0], g: inkCol[1], b: inkCol[2], a: 0.9, grav: -12, drag: 0.975, add: false });
      if (char === 0) this.addP({ x, y, z: z + 0.12, vx: vx * 0.8, vy: vy * 0.8, vz: 0, life: life * 0.6, s0: size * 0.8, s1: size * 0.15, r: sparkCol[0] * 0.5, g: sparkCol[1] * 0.5, b: sparkCol[2] * 0.62, a: 0, grav: -7, drag: 0.96, add: true });
    }
    // bright sparks: each hit in the chain has its own count and speed
    const sparkN = isHeavy ? 40 : isFin ? 30 + Math.min(12, combo * 3) : isMid ? 22 + Math.min(12, combo * 3) : 14 + Math.min(10, combo * 2);
    const spMin = isHeavy ? 6 : isFin ? 6 : isMid ? 5 : 4, spMax = isHeavy ? 21 : isFin ? 20 : isMid ? 16 : 12;
    this.sparks(x, y, z, sparkCol, sparkN, spMin, spMax, enh, -14, isHeavy ? 0.62 : isFin ? 0.78 : 0.9);
    // energy crescents with a per-move angle
    const arcs = isHeavy ? 3 : isFin ? 3 : isMid ? 2 : 1;
    const tilts = move === 'light1' ? [dir * 0.12] : isMid ? [dir * 0.75, -dir * 0.55] : isFin ? [-0.62, 0, 0.62].map((v) => v + dir * 0.18) : [dir * -0.4, dir * 0.4, 0].map((v) => v + dir * this.rr(-0.25, 0.25));
    for (let i = 0; i < arcs; i++) {
      this.arcs.push({
        x: x - dir * 0.15, y: y + (i - (arcs - 1) / 2) * (isFin ? 0.16 : 0.2), z: z + 0.12 + i * 0.02, dir,
        tilt: (tilts[i] ?? 0) + (isMid ? 0 : dir * this.rr(-0.18, 0.18)),
        radius: (isHeavy ? this.rr(0.75, 1.2) : isFin ? this.rr(1.05, 1.45) : isMid ? this.rr(0.9, 1.2) : this.rr(0.65, 0.9)) * enh,
        r0: 0.7, width: isHeavy ? 0.13 : isFin ? 0.13 : isMid ? 0.11 : 0.085, life: isHeavy ? 0.2 : isFin ? 0.2 : isMid ? 0.17 : 0.13, max: isHeavy ? 0.2 : isFin ? 0.2 : isMid ? 0.17 : 0.13, col: sparkCol,
      });
    }
    if (isHeavy) {
      if (char === 0) {
        // Rook tendril launcher: a long slash beam, stacked dome and cracked floor
        this.addBeam(x - dir * 0.3, y, z + 0.2, dir, 2.4 * enh, 0.24 * enh, 0.18, sparkCol);
        for (let i = 0; i < 3; i++) this.rings.push({ x, z: 0.3, y: 0.03 + i * 0.02, r0: 0.5, r1: (1.9 + i * 0.5) * enh, w: 0.16 - i * 0.03, life: 0.42 + i * 0.12, max: 0.42 + i * 0.12, col: sparkCol, alpha: 0.17 - i * 0.04, tall: 0.8 });
        this.addCrack(x, 0.5, sparkCol, 0.95);
      } else if (char === 1) {
        // Cable ground slam: wide floor rings, a short energy pillar and stone debris
        for (let i = 0; i < 4; i++) this.rings.push({ x, z: 0.3, y: 0.03 + i * 0.015, r0: 0.5, r1: (2.0 + i * 0.5) * enh, w: 0.17 - i * 0.03, life: 0.45 + i * 0.12, max: 0.45 + i * 0.12, col: sparkCol, alpha: 0.18 - i * 0.04, tall: 0.9 });
        this.addPillar(x, 0.3, 0.16 * enh, 2.8 * enh, 0.3, sparkCol);
        this.addCrack(x, 0.5, sparkCol, 1.1);
      } else if (char === 2) {
        // Blastforge molten ground slam: molten floor rings, a hot vent and a wide cracked patch
        for (let i = 0; i < 4; i++) this.rings.push({ x, z: 0.3, y: 0.03 + i * 0.015, r0: 0.5, r1: (2.1 + i * 0.45) * enh, w: 0.17 - i * 0.03, life: 0.48 + i * 0.12, max: 0.48 + i * 0.12, col: i % 2 ? FORGE_HOT : sparkCol, alpha: 0.2 - i * 0.04, tall: 0.85 });
        this.addPillar(x, 0.3, 0.14 * enh, 2.0 * enh, 0.26, sparkCol);
        this.addCrack(x, 0.5, sparkCol, 1.2);
      } else {
        // CIPHER Rewrite Step / shard dive: stacked glass rings, a thin code pillar and a cracked floor
        for (let i = 0; i < 3; i++) this.rings.push({ x, z: 0.3, y: 0.03 + i * 0.015, r0: 0.4, r1: (1.9 + i * 0.5) * enh, w: 0.16 - i * 0.035, life: 0.4 + i * 0.11, max: 0.4 + i * 0.11, col: i % 2 ? cpal.hot : sparkCol, alpha: 0.22 - i * 0.04, tall: 0.85 });
        this.addPillar(x, 0.3, 0.11 * enh, 2.6 * enh, 0.24, cpal.hot);
        this.addCrack(x, 0.5, sparkCol, 1.0);
      }
      this.burst(x, y + 0.2, z + 0.4, [sparkCol[0] * 0.3, sparkCol[1] * 0.3, sparkCol[2] * 0.34], 0.34 * enh, 0.16);
      this.dust(x, 0.4, 0.85, char === 0 ? DUST_LIGHT : DUST_WARM, 5);
      this.chunks(x, 0.4, 1.15, 7, targetDebris, 1.0, dir);
    } else if (isFin) {
      this.addBeam(x - dir * 0.7, y, z + 0.16, dir, 1.7 * enh, 0.15 * enh, 0.17, sparkCol);
      this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.35, r1: 2.25 * enh, w: 0.18, life: 0.36, max: 0.36, col: sparkCol, alpha: 0.4, tall: 0.9 });
      this.dust(x, 0.4, 0.55, DUST_LIGHT, 4);
      this.chunks(x, 0.35, 0.7, 4, targetDebris, 0.85, dir);
    } else if (isMid) {
      this.addBeam(x - dir * 0.45, y + 0.1, z + 0.16, dir, 1.25 * enh, 0.12, 0.14, sparkCol);
      this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.25, r1: 1.35 * enh, w: 0.09, life: 0.24, max: 0.24, col: sparkCol, alpha: 0.24, tall: 0.4 });
      if (combo >= 2) this.dust(x, 0.4, 0.35, DUST_LIGHT, 2);
    } else {
      // light1: tight snap burst, no floor ring
      this.burst(x, y, z + 0.1, [sparkCol[0] * 0.24, sparkCol[1] * 0.24, sparkCol[2] * 0.28], 0.34 * enh, 0.1);
    }
  }

  block(x: number, y: number, z: number, dir: number, heavy: boolean) {
    const cols: Vec3[] = [[0.65, 0.85, 1.5], [1.4, 1.0, 0.45]];
    for (let i = 0; i < (heavy ? 30 : 15); i++) {
      const c = cols[i % 2];
      const a = this.rr(-1, 1), sp = this.rr(3, heavy ? 14 : 8.5);
      this.addP({ x, y, z: z + 0.2, vx: -dir * Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, vz: this.rr(0, 2), life: this.rr(0.14, 0.36), s0: this.rr(0.06, 0.15), s1: 0.012, r: c[0] * 1.05, g: c[1] * 1.05, b: c[2] * 1.05, a: 0, grav: -12, drag: 0.96, add: true });
    }
    this.burst(x, y, z + 0.15, [0.6, 0.75, 1.15], heavy ? 0.6 : 0.45, 0.12);
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.2, r1: heavy ? 1.7 : 1.1, w: 0.14, life: 0.26, max: 0.26, col: [0.5, 0.8, 1.5], alpha: 0.55, tall: heavy ? 0.8 : 0.35 });
  }

  // BLASTFORGE perfect parry: CORE FLARE — a brief molten ring that shoves the attacker back.
  coreFlare(x: number, y: number, z: number) {
    this.burst(x, y, 0.35, [1.5, 0.72, 0.22], 0.8, 0.2);
    for (let i = 0; i < 34; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(5, 18);
      const c: Vec3 = i % 3 === 0 ? FORGE_HOT : FORGE_ORANGE;
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 1.5, vz: this.rr(-2, 3), life: this.rr(0.2, 0.5), s0: this.rr(0.06, 0.17), s1: 0.012, r: c[0] * 1.1, g: c[1] * 1.1, b: c[2] * 1.1, a: 0, grav: -6, drag: 0.955, add: true });
    }
    for (let i = 0; i < 3; i++) this.arcs.push({ x, y, z: z + 0.2, dir: i === 1 ? -1 : 1, tilt: this.rr(-0.8, 0.8), radius: this.rr(1.1, 1.9), r0: 0.8, width: 0.19, life: 0.34, max: 0.34, col: i === 1 ? FORGE_ORANGE : FORGE_HOT });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.25, r1: 2.7, w: 0.22, life: 0.4, max: 0.4, col: FORGE_ORANGE, alpha: 0.62, tall: 1.2 });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.2, r1: 1.7, w: 0.13, life: 0.3, max: 0.3, col: FORGE_HOT, alpha: 0.46, tall: 0.5 });
    this.chunks(x, 0.3, 0.65, 8, FORGE_ROCK, 0.85, 0);
    this.skyFlash = Math.max(this.skyFlash, 0.3);
  }

  parry(x: number, y: number, z: number, char = 0, side = 0) {
    if (char === 2) { this.coreFlare(x, y, z); return; }
    if (char === 3) { this.cipherParry(x, y, z, side as 0 | 1); return; }
    this.burst(x, y, z + 0.2, [1.2, 1.05, 1.6], 0.9, 0.2);
    for (let i = 0; i < 48; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(5, 20);
      const c: Vec3 = i % 3 === 0 ? [1.0, 0.9, 1.7] : [1.5, 1.2, 0.45];
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 3), life: this.rr(0.22, 0.6), s0: this.rr(0.07, 0.19), s1: 0.012, r: c[0] * 1.1, g: c[1] * 1.1, b: c[2] * 1.2, a: 0, grav: -5, drag: 0.955, add: true });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y, z: z + 0.2, dir: i === 1 ? -1 : 1, tilt: this.rr(-0.8, 0.8), radius: this.rr(1.1, 2.0), r0: 0.9, width: 0.2, life: 0.36, max: 0.36, col: [1.2, 1.05, 1.7] });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.25, r1: 3.0, w: 0.24, life: 0.4, max: 0.4, col: [1.2, 1.05, 1.65], alpha: 0.6, tall: 1.4 });
    this.skyFlash = Math.max(this.skyFlash, 0.45);
  }

  dash(x: number, y: number, z: number, dir: number, char: number, side = 0) {
    const cpal = cipherCols(side);
    const col: Vec3 = char === 0 ? [0.62, 0.28, 1.4] : char === 1 ? [0.38, 0.72, 1.5] : char === 2 ? [1.15, 0.45, 0.1] : cpal.pal;
    const n = char === 2 ? 26 : 22;
    for (let i = 0; i < n; i++) {
      const hot = char === 2 && i % 3 === 0;
      this.addP({ x: x - dir * this.rr(0.1, 1.2), y: y + this.rr(0.15, 1.85), z: z + this.rr(-0.3, 0.4), vx: -dir * this.rr(1, 5), vy: this.rr(-0.5, 1.2), vz: 0, life: this.rr(0.22, 0.55), s0: this.rr(0.14, 0.46), s1: 0.03, r: (hot ? 1.6 : col[0]) * 0.85, g: (hot ? 0.85 : col[1]) * 0.85, b: (hot ? 0.22 : col[2]) * 0.9, a: 0, drag: 0.94, add: true });
    }
    this.rings.push({ x, z: 0.2, y: 0.03, r0: 0.15, r1: char === 2 ? 2.0 : 1.7, w: 0.12, life: 0.3, max: 0.3, col, alpha: 0.7, tall: 0.7 });
    this.dust(x - dir * 0.4, 0.25, 0.5, DUST_LIGHT, 3);
  }

  slam(x: number, z: number, char: number, dir: number, awakened: boolean) {
    const pal: Vec3 = char === 1 ? [0.62, 0.95, 1.85] : char === 2 ? FORGE_ORANGE : [0.66, 0.3, 1.55];
    const debris: Vec3[] = char === 1 ? STONE : char === 2 ? FORGE_ROCK : INK;
    const enh = awakened ? 1.28 : 1;
    // stacked shockwave rings that fill the arena
    for (let i = 0; i < 4; i++) {
      this.rings.push({ x, z, y: 0.03 + i * 0.014, r0: 0.4 + i * 0.2, r1: (2.6 + i * 0.5) * enh, w: 0.2 - i * 0.03, life: 0.5 + i * 0.14, max: 0.5 + i * 0.14, col: pal, alpha: 0.28 - i * 0.05, tall: 1.2 });
    }
    // central pillar of energy + flash
    this.addPillar(x, z + 0.15, 0.25 * enh, 6 * enh, 0.45, pal);
    this.burst(x, 0.75, z + 0.25, [pal[0] * 0.34, pal[1] * 0.34, pal[2] * 0.38], 0.55 * enh, 0.2);
    this.addP({ x, y: 0.35, z: z + 0.35, life: 0.11, s0: 0.42, s1: 0.12, r: 1.0, g: 1.05, b: 1.3, a: 0, add: true, drag: 0.8 });
    // flying chunks, sparks and dust
    this.chunks(x, z + 0.25, 1.6, 26, debris, 1.15, 0);
    for (let i = 0; i < 62; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(4, 22) * enh;
      this.addP({ x, y: 0.3, z: z + 0.3, vx: -dir * this.rr(0, 12) * Math.cos(ang) + this.rr(-4, 4), vy: this.rr(5, 21) * enh, vz: this.rr(-2.5, 3.5), life: this.rr(0.3, 0.8), s0: this.rr(0.07, 0.23), s1: 0.012, r: pal[0] * 1.18, g: pal[1] * 1.18, b: pal[2] * 1.3, a: 0, grav: -20, drag: 0.965, add: true });
    }
    for (let i = 0; i < 30; i++) {
      this.addP({ x: x + this.rr(-1.6, 1.6), y: 0.1, z: this.rr(0, 0.5), vx: this.rr(-3, 3), vy: this.rr(8, 22) * enh, vz: this.rr(-1, 2.5), life: this.rr(0.4, 0.95), s0: this.rr(0.09, 0.22), s1: 0.012, r: pal[0] * 1.3, g: pal[1] * 1.3, b: pal[2] * 1.4, a: 0, grav: -17, drag: 0.97, add: true });
    }
    this.dust(x, z + 0.4, 1.0, DUST_LIGHT, 9, 3.4);
    this.addCrack(x, z + 0.4, pal, 1.5);
    // identity flourish: radial storm bolts for Cable, shadow waves for Rook, flame waves for Blastforge
    if (char === 2) {
      for (let i = 0; i < 9; i++) this.arcs.push({ x: x + this.rr(-1.3, 1.3), y: 0.7 + this.rr(0, 1.5), z: 0.4, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.2, 1.2), radius: this.rr(1.7, 3.1) * enh, r0: 0.5, width: 0.3, life: 0.55, max: 0.55, col: i % 2 ? FORGE_HOT : FORGE_ORANGE });
      for (let i = 0; i < 2; i++) this.addPillar(x + (i - 0.5) * 0.9, 0.4 + i * 0.15, 0.26, 4.2 * enh, 0.42 + i * 0.07, [1.25, 0.5, 0.12]);
      for (let i = 0; i < 24; i++) {
        this.addP({ x: x + this.rr(-1.5, 1.5), y: 0.15, z: this.rr(0.1, 0.6), vx: this.rr(-2.5, 2.5), vy: this.rr(4, 13) * enh, vz: this.rr(-1, 2), life: this.rr(0.45, 1.1), s0: this.rr(0.06, 0.16), s1: 0.014, r: 1.6, g: 0.7 + this.rr(0, 0.35), b: 0.2, a: 0, grav: -4, drag: 0.97, add: true });
      }
    } else if (char === 1) {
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
        this.arcs.push({ x: x + this.rr(-1.2, 1.2), y: 0.8 + this.rr(0, 1.2), z: 0.4, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.2, 1.2), radius: this.rr(1.8, 3.4) * enh, r0: 0.5, width: 0.4, life: 0.62, max: 0.62, col: pal });
      }
      for (let i = 0; i < 3; i++) this.addPillar(x + (i - 1) * 0.8, 0.4 + i * 0.15, 0.36, 7 * enh, 0.45 + i * 0.07, [0.42, 0.16, 1.05]);
    }
    this.skyFlash = Math.max(this.skyFlash, 0.35);
  }

  // Falling gauntlet slam landing: small ground crack, ring and molten debris.
  jumpSlam(x: number, dir = 1) {
    this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.2, r1: 1.9, w: 0.16, life: 0.32, max: 0.32, col: FORGE_ORANGE, alpha: 0.42, tall: 0.55 });
    this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.15, r1: 1.1, w: 0.1, life: 0.24, max: 0.24, col: FORGE_HOT, alpha: 0.36, tall: 0.3 });
    this.burst(x, 0.5, 0.3, [1.35, 0.55, 0.14], 0.42, 0.16);
    this.sparks(x, 0.4, 0.3, FORGE_ORANGE, 18, 4, 13, 1, -14, 0.8);
    for (let i = 0; i < 3; i++) this.arcs.push({ x, y: 0.55, z: 0.35, dir: dir * (i % 2 ? -1 : 1), tilt: this.rr(-0.9, 0.9), radius: 0.7 + i * 0.18, r0: 0.6, width: 0.11, life: 0.2, max: 0.2, col: i % 2 ? FORGE_HOT : FORGE_ORANGE });
    this.dust(x, 0.35, 0.55, DUST_WARM, 4);
    this.chunks(x, 0.35, 0.7, 5, FORGE_ROCK, 0.8, dir);
    this.addCrack(x, 0.4, FORGE_ORANGE, 0.5);
  }

  // Small ember puff when a burning patch ticks on a fighter.
  burn(x: number, y: number) {
    for (let i = 0; i < 6; i++) this.addP({ x: x + this.rr(-0.25, 0.25), y: 0.1 + this.rr(0, 0.4), z: 0.25 + this.rr(-0.15, 0.2), vx: this.rr(-1.2, 1.2), vy: this.rr(2, 5.5), vz: this.rr(-0.5, 0.5), life: this.rr(0.25, 0.55), s0: this.rr(0.05, 0.12), s1: 0.012, r: 1.6, g: 0.7 + this.rr(0, 0.25), b: 0.16, a: 0, grav: -2, drag: 0.96, add: true });
  }

  awaken(x: number, y: number, char: number, dir = 0, side = 0) {
    const cpal = cipherCols(side);
    const pal: Vec3 = char === 0 ? [0.78, 0.34, 1.75] : char === 1 ? [0.58, 0.94, 1.85] : char === 2 ? [1.4, 0.55, 0.12] : cpal.hot;
    // towering light pillar (set behind the fighter's back so the body stays readable) + ground shock rings
    const px = x - dir * 0.72;
    this.addPillar(px, -0.45, 0.17, 7.2, 0.8, pal);
    this.addPillar(px, -0.45, 0.055, 7.2, 0.7, [pal[0] * 1.1, pal[1] * 1.05, pal[2] * 1.1]);
    this.burst(x, 1.25, 0.3, [pal[0] * 0.34, pal[1] * 0.34, pal[2] * 0.38], 0.5, 0.26);
    for (let i = 0; i < 4; i++) this.rings.push({ x, z: 0.1, y: 0.04 + i * 0.02, r0: 0.3, r1: 2.6 + i * 0.5, w: 0.2 - i * 0.03, life: 0.6 + i * 0.14, max: 0.6 + i * 0.14, col: pal, alpha: 0.36 - i * 0.07, tall: 1.3 });
    for (let i = 0; i < 52; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(1.2, 8.5), h = this.rr(0.2, 3.2);
      this.addP({ x: x + Math.cos(ang) * 0.55, y: h, z: 0.2 + Math.sin(ang) * 0.35, vx: Math.cos(ang) * sp * 0.6, vy: this.rr(3, 16), vz: Math.sin(ang) * sp * 0.35, life: this.rr(0.5, 1.4), s0: this.rr(0.05, 0.2), s1: 0.02, r: pal[0] * 1.25, g: pal[1] * 1.25, b: pal[2] * 1.4, a: 0, grav: this.rr(-3, 3), drag: 0.965, add: true });
    }
    if (char === 2) {
      // rising embers around the removed core
      for (let i = 0; i < 26; i++) this.addP({ x: x + this.rr(-1.2, 1.2), y: this.rr(0.1, 0.5), z: this.rr(0.05, 0.6), vx: this.rr(-0.6, 0.6), vy: this.rr(3, 9), vz: this.rr(-0.4, 0.5), life: this.rr(0.7, 1.6), s0: this.rr(0.05, 0.13), s1: 0.014, r: 1.7, g: 0.85, b: 0.22, a: 0, grav: 0.6, drag: 0.975, add: true });
    }
    if (char === 3) {
      // SHATTERED CODE: glass shards and square data bits burst outward from the coat
      this.sparks(x, 1.3, 0.35, cpal.hot, 38, 5, 20, 1.05, -9, 1.0);
      for (let i = 0; i < 3; i++) this.rings.push({ x, z: 0.2, y: 0.05 + i * 0.02, r0: 0.2, r1: 1.5 + i * 0.4, w: 0.1, life: 0.3 + i * 0.08, max: 0.3 + i * 0.08, col: i === 1 ? cpal.hot : pal, alpha: 0.34, tall: 1.0 });
      for (let i = 0; i < 16; i++) this.addP({ x: x + this.rr(-0.8, 0.8), y: this.rr(0.1, 2.0), z: this.rr(0.1, 0.5), vx: this.rr(-0.8, 0.8), vy: this.rr(2.5, 7), vz: this.rr(-0.3, 0.4), life: this.rr(0.5, 1.1), s0: this.rr(0.05, 0.12), s1: 0.012, r: cpal.hot[0], g: cpal.hot[1], b: cpal.hot[2], a: 0, grav: 0.4, drag: 0.975, add: true });
    }
    for (let i = 0; i < 5; i++) this.arcs.push({ x, y: 1.2, z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.3, 1.3), radius: this.rr(1.2, 2.1), r0: 0.6, width: 0.15, life: 0.62, max: 0.62, col: pal });
    this.dust(x, 0.35, 0.9, DUST_LIGHT, 5, 2.6);
    this.chunks(x + (char === 0 ? -0.35 : 0.35), 0.35, 1.0, 6, char === 0 ? INK : char === 2 ? FORGE_ROCK : char === 3 ? (side === 1 ? CIPHER_DEBRIS_M : CIPHER_DEBRIS) : STONE, 0.9, 0);
    this.addCrack(x, 0.3, pal, 1.1);
    this.skyFlash = Math.max(this.skyFlash, char === 1 ? 0.45 : 0.25);
  }

  breaker(x: number, y: number, z: number, char = 0, awakened = false, side = 0) {
    const cpal = cipherCols(side);
    const pal: Vec3 = char === 0 ? [1.05, 0.72, 2.0] : char === 1 ? [1.25, 0.9, 1.85] : char === 2 ? [1.6, 0.75, 0.2] : cpal.hot;
    const ink: Vec3[] = char === 0 ? INK : char === 1 ? STONE : char === 2 ? FORGE_ROCK : side === 1 ? CIPHER_DEBRIS_M : CIPHER_DEBRIS;
    const enh = awakened ? 1.2 : 1;
    this.rings.push({ x, z: 0.2, y: 0.04, r0: 0.2, r1: 2.8 * enh, w: 0.22, life: 0.4, max: 0.4, col: pal, alpha: 0.42, tall: 1.15 });
    this.rings.push({ x, z: 0.2, y: 0.02, r0: 0.35, r1: 1.7 * enh, w: 0.14, life: 0.3, max: 0.3, col: pal, alpha: 0.32, tall: 0.5 });
    this.burst(x, y, z + 0.2, [0.92, 0.78, 1.25], 0.66, 0.2);
    for (let i = 0; i < 54; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(5, 21);
      this.addP({ x, y, z: z + 0.2, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 2), life: this.rr(0.22, 0.6), s0: this.rr(0.07, 0.19), s1: 0.012, r: pal[0] * 1.1, g: pal[1] * 1.1, b: pal[2] * 1.05, a: 0, drag: 0.955, add: true });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y: y + (i - 1.5) * 0.14, z: 0.3, dir: i % 2 ? -1 : 1, tilt: 0.3 - i * 0.42, radius: 1.35 + i * 0.12, r0: 0.7, width: 0.19, life: 0.32, max: 0.32, col: pal });
    this.addBeam(x - 0.6, y, z + 0.2, 1, 1.3, 0.18, 0.16, pal);
    this.addBeam(x + 0.6, y, z + 0.2, -1, 1.3, 0.18, 0.16, pal);
    this.dust(x, 0.3, 0.7, char === 0 ? DUST_LIGHT : DUST_WARM, 5);
    this.chunks(x, 0.3, 0.9, 7, ink, 0.95, 0);
    this.addCrack(x, 0.3, pal, 0.65);
  }

  ko(x: number, y: number, z: number, attackerChar: number, side = 0) {
    const pal: Vec3 = attackerChar === 0 ? [0.78, 0.34, 1.75] : attackerChar === 1 ? [0.62, 0.95, 1.85] : attackerChar === 2 ? [1.45, 0.58, 0.14] : cipherCols(side).hot;
    this.burst(x, y, z + 0.2, [pal[0] * 0.45, pal[1] * 0.45, pal[2] * 0.5], 1.1, 0.32);
    this.addP({ x, y, z: z + 0.3, life: 0.16, s0: 0.5, s1: 0.12, r: 1.2, g: 1.2, b: 1.5, a: 0, add: true, drag: 0.82 });
    for (let i = 0; i < 4; i++) this.rings.push({ x, z: 0.3, y: 0.04 + i * 0.02, r0: 0.5, r1: 3.4 + i * 0.7, w: 0.24 - i * 0.04, life: 0.55 + i * 0.14, max: 0.55 + i * 0.14, col: pal, alpha: 0.34 - i * 0.06, tall: 1.5 });
    for (let i = 0; i < 70; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(4, 24);
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 2.5, vz: this.rr(-3, 3), life: this.rr(0.35, 1.1), s0: this.rr(0.07, 0.24), s1: 0.012, r: pal[0] * 1.1, g: pal[1] * 1.1, b: pal[2] * 1.25, a: 0, grav: -8, drag: 0.965, add: true });
    }
    for (let i = 0; i < 8; i++) this.arcs.push({ x, y, z: 0.35, dir: i % 2 ? 1 : -1, tilt: this.rr(-1.2, 1.2), radius: this.rr(1.8, 3.2), r0: 0.6, width: 0.34, life: 0.75, max: 0.75, col: pal });
    this.dust(x, 0.4, 1.1, DUST_LIGHT, 10, 3.4);
    this.chunks(x, 0.4, 1.5, 12, attackerChar === 0 ? INK : attackerChar === 2 ? FORGE_ROCK : attackerChar === 3 ? (side === 1 ? CIPHER_DEBRIS_M : CIPHER_DEBRIS) : STONE, 1.15, 0);
    this.addCrack(x, 0.45, pal, 1.3);
  }

  tendrilLaunch(x: number, y: number, dir: number, awakened: boolean) {
    const pal: Vec3 = [0.7, 0.31, 1.6];
    const enh = awakened ? 1.3 : 1;
    this.addBeam(x - dir * 0.2, y, 0.35, dir, 2.4 * enh, 0.3 * enh, 0.22, pal);
    for (let i = 0; i < 3; i++) {
      this.arcs.push({ x, y: y + this.rr(-0.2, 0.35), z: 0.3 + i * 0.03, dir, tilt: dir * this.rr(-0.35, 0.45) + (i - 1) * 0.13, radius: this.rr(0.8, 1.3) * enh, r0: 0.4, width: 0.13, life: 0.36, max: 0.36, col: pal });
    }
    for (let i = 0; i < 26; i++) {
      const sp = this.rr(4, 17) * enh;
      const isInk = i % 2 === 0;
      this.addP({ x: x - dir * 0.2, y: y + this.rr(-0.4, 0.5), z: this.rr(0, 0.45), vx: dir * sp, vy: this.rr(-1, 7), vz: this.rr(-1, 2.6), life: this.rr(0.32, 0.8), s0: isInk ? this.rr(0.14, 0.38) : this.rr(0.06, 0.18), s1: isInk ? 0.3 : 0.012, r: isInk ? 0.035 : pal[0] * 1.2, g: isInk ? 0.01 : pal[1] * 1.2, b: isInk ? 0.09 : pal[2] * 1.3, a: isInk ? 0.9 : 0, grav: -8, drag: 0.97, add: !isInk });
    }
    this.rings.push({ x: x + dir * 1.2, z: 0.3, y: 0.03, r0: 0.2, r1: 2.4 * enh, w: 0.2, life: 0.36, max: 0.36, col: pal, alpha: 0.4, tall: 1.0 });
    this.burst(x + dir * 0.6, y, 0.35, [0.66, 0.33, 1.2], 0.5 * enh, 0.16);
    this.dust(x + dir * 1.2, 0.35, 0.7, DUST_LIGHT, 3);
    this.chunks(x + dir * 1.0, 0.35, 1.0, 5, INK, 0.95, dir);
    this.addCrack(x + dir * 1.0, 0.4, pal, 0.75);
  }

  // CIPHER Rewrite Step: clean teleport pop at the old spot and the arrival spot, joined by a data streak.
  cipherRewrite(fromX: number, toX: number, side: 0 | 1 = 0) {
    const c = cipherCols(side);
    const d = toX - fromX;
    if (Math.abs(d) > 0.2) this.addBeam(Math.min(fromX, toX), 1.12, 0.32, d >= 0 ? 1 : -1, Math.abs(d), 0.2, 0.24, c.hot);
    for (const [x, s] of [[fromX, 1], [toX, 1.28]] as [number, number][]) {
      // slimmer pillars so the pop reads at the feet and waist without washing out the body
      this.addPillar(x, 0.28, 0.1 * s, 3.0 * s, 0.28, c.pal);
      this.addPillar(x, 0.28, 0.034 * s, 3.1 * s, 0.24, c.hot);
      this.rings.push({ x, z: 0.28, y: 0.04, r0: 0.2, r1: 1.7 * s, w: 0.13, life: 0.34, max: 0.34, col: c.hot, alpha: 0.42, tall: 1.5 });
      this.rings.push({ x, z: 0.28, y: 0.03, r0: 0.15, r1: 0.95 * s, w: 0.1, life: 0.26, max: 0.26, col: c.pal, alpha: 0.36, tall: 0.35 });
      // glitch bars: thin horizontal strips stacked up the body (were 8.5 cm thick and 1 m long)
      for (let k = 0; k < 4; k++) {
        const y = 0.6 + k * 0.4 + this.rr(-0.05, 0.05);
        const dir = (k % 2 === 0 ? 1 : -1) * (d >= 0 ? 1 : -1);
        this.addBeam(x - dir * 0.1, y, 0.34 + k * 0.012, dir, this.rr(0.28, 0.68), 0.038, 0.14 + k * 0.012, k % 2 ? c.hot : c.pal);
      }
      this.sparks(x, 1.15, 0.34, c.hot, 16, 4, 15, 1, -6, 0.85);
      this.burst(x, 1.2, 0.34, [c.hot[0] * 0.34, c.hot[1] * 0.34, c.hot[2] * 0.38], 0.55, 0.16);
    }
    this.skyFlash = Math.max(this.skyFlash, 0.2);
  }

  // CIPHER Rewrite Step release / light chain cut: three glass shard slashes and glitch bars.
  cipherSlash(x: number, y: number, z: number, dir: number, side: 0 | 1 = 0, awakened = false) {
    const c = cipherCols(side);
    const enh = awakened ? 1.22 : 1;
    this.addBeam(x - dir * 1.15 * enh, y, z + 0.16, dir, 1.9 * enh, 0.2 * enh, 0.2, c.hot);
    for (let i = 0; i < 3; i++) this.arcs.push({ x: x - dir * 0.35, y: y + (i - 1) * 0.2, z: z + 0.16 + i * 0.02, dir, tilt: dir * (0.15 + (i - 1) * 0.62), radius: (1.0 + i * 0.12) * enh, r0: 0.55, width: 0.14, life: 0.2, max: 0.2, col: i === 1 ? c.hot : c.pal });
    this.rings.push({ x: x - dir * 0.2, z: 0.3, y: 0.04, r0: 0.3, r1: 2.1 * enh, w: 0.13, life: 0.3, max: 0.3, col: c.pal, alpha: 0.34, tall: 0.9 });
    this.burst(x, y, z + 0.18, [c.hot[0] * 0.36, c.hot[1] * 0.36, c.hot[2] * 0.4], 0.42 * enh, 0.14);
    this.sparks(x - dir * 0.3, y, z + 0.2, c.hot, 24, 5, 17, enh, -8, 0.85);
    for (let k = 0; k < 4; k++) this.addBeam(x - dir * (0.9 + k * 0.3), y + (k - 1.5) * 0.26, z + 0.1, dir, 0.32 + (k % 2) * 0.26, 0.034, 0.11 + k * 0.015, c.pal);
  }

  // CIPHER echo shard: queued on the echo event; flies from the attacker to the victim, then bursts.
  cipherEcho(x0: number, x1: number, y: number, side: 0 | 1 = 0) {
    this.shards.push({ x0, x1, y1: y, side, life: 0.2, max: 0.2 });
  }
  private cipherEchoImpact(x: number, y: number, side: 0 | 1) {
    const c = cipherCols(side);
    this.burst(x, y, 0.36, [c.hot[0] * 0.4, c.hot[1] * 0.4, c.hot[2] * 0.44], 0.44, 0.16);
    this.sparks(x, y, 0.34, c.hot, 16, 4, 13, 1, -9, 0.7);
    this.arcs.push({ x, y, z: 0.36, dir: 1, tilt: 0.6, radius: 0.75, r0: 0.6, width: 0.11, life: 0.16, max: 0.16, col: c.hot });
    this.arcs.push({ x, y, z: 0.36, dir: -1, tilt: -0.6, radius: 0.62, r0: 0.6, width: 0.09, life: 0.14, max: 0.14, col: c.pal });
    this.rings.push({ x, z: 0.34, y: 0.03, r0: 0.2, r1: 1.15, w: 0.08, life: 0.22, max: 0.22, col: c.pal, alpha: 0.26, tall: 0.35 });
  }

  // CIPHER shard dive landing: glass shock rings, scattered shards, slashes and a small floor crack.
  cipherDive(x: number, dir: number, side: 0 | 1 = 0, awakened = false) {
    const c = cipherCols(side);
    const enh = awakened ? 1.2 : 1;
    this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.25, r1: 2.0 * enh, w: 0.16, life: 0.34, max: 0.34, col: c.pal, alpha: 0.42, tall: 0.65 });
    this.rings.push({ x, z: 0.3, y: 0.03, r0: 0.15, r1: 1.15 * enh, w: 0.1, life: 0.26, max: 0.26, col: c.hot, alpha: 0.36, tall: 0.3 });
    this.burst(x, 0.55, 0.3, [c.hot[0] * 0.36, c.hot[1] * 0.36, c.hot[2] * 0.4], 0.46 * enh, 0.16);
    this.sparks(x, 0.4, 0.3, c.hot, 22, 4, 14, 1, -14, 0.85);
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y: 0.6 + i * 0.1, z: 0.35, dir: dir * (i % 2 ? -1 : 1), tilt: this.rr(-1.0, 1.0), radius: 0.7 + i * 0.17, r0: 0.6, width: 0.12, life: 0.22, max: 0.22, col: i % 2 ? c.hot : c.pal });
    this.dust(x, 0.35, 0.5, DUST_LIGHT, 3);
    this.chunks(x, 0.35, 0.6, 4, side === 1 ? CIPHER_DEBRIS_M : CIPHER_DEBRIS, 0.8, dir);
    this.addCrack(x, 0.4, c.pal, 0.55);
  }

  // CIPHER perfect parry: NULL POINTER swaps places. Glass-bright ring, shard burst and a short pillar.
  cipherParry(x: number, y: number, z: number, side: 0 | 1 = 0) {
    const c = cipherCols(side);
    this.burst(x, y, z + 0.2, [c.hot[0] * 0.45, c.hot[1] * 0.45, c.hot[2] * 0.5], 0.95, 0.2);
    for (let i = 0; i < 44; i++) {
      const ang = this.rr(0, TAU), sp = this.rr(5, 19);
      const col = i % 3 === 0 ? c.hot : c.pal;
      this.addP({ x, y, z: z + 0.25, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: this.rr(-2, 3), life: this.rr(0.2, 0.55), s0: this.rr(0.06, 0.18), s1: 0.012, r: col[0] * 1.1, g: col[1] * 1.1, b: col[2] * 1.15, a: 0, grav: -5, drag: 0.955, add: true });
    }
    for (let i = 0; i < 4; i++) this.arcs.push({ x, y, z: z + 0.2, dir: i % 2 ? -1 : 1, tilt: this.rr(-0.9, 0.9), radius: this.rr(1.0, 1.9), r0: 0.9, width: 0.18, life: 0.34, max: 0.34, col: i === 0 ? c.hot : c.pal });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.25, r1: 2.7, w: 0.2, life: 0.4, max: 0.4, col: c.hot, alpha: 0.58, tall: 1.5 });
    this.rings.push({ x, z: 0.25, y: 0.03, r0: 0.2, r1: 1.5, w: 0.12, life: 0.3, max: 0.3, col: c.pal, alpha: 0.42, tall: 0.4 });
    this.addPillar(x, 0.25, 0.1, 4.2, 0.28, c.hot);
    this.skyFlash = Math.max(this.skyFlash, 0.32);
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
    // sync burning patch views straight from the authoritative state (works in every mode + online)
    this.patches.length = 0;
    if (st) {
      for (const f of st.f) {
        if (f.patchX != null && f.patchTicks > 0) this.patches.push({ x: f.patchX, r: f.patchR, ticks: f.patchTicks, max: 120, hot: f.awakenTicks > 0 });
      }
    }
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
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      if (sh.life <= 0) { this.cipherEchoImpact(sh.x1, sh.y1, sh.side); this.shards.splice(i, 1); }
    }
    if (dt <= 0.0001) return;

    // ambient city specks drifting through the plaza
    if (this.rnd() < dt * 14) {
      const side = this.rnd() < 0.5 ? -1 : 1;
      const emberCol: Vec3 = this.rnd() < 0.5 ? [1.3, 0.62, 0.22] : [0.50, 0.34, 1.15];
      this.addP({ x: side * this.rr(5.2, 11.0), y: this.rr(0.1, 2.2), z: this.rr(-3.6, 1.5), vx: this.rr(-0.4, 0.4), vy: this.rr(0.3, 1.1), vz: this.rr(-0.1, 0.25), life: this.rr(1.3, 2.8), s0: this.rr(0.035, 0.09), s1: 0.01, r: emberCol[0] * 1.1, g: emberCol[1] * 1.1, b: emberCol[2] * 1.2, a: 0, drag: 0.999, add: true });
    }
    if (!st) return;
    // burning patch embers
    for (const p of this.patches) {
      if (this.rnd() < dt * 24) {
        const a = this.rnd() * TAU, rad = p.r * this.rr(0.15, 0.85);
        this.addP({ x: p.x + Math.cos(a) * rad, y: 0.06, z: 0.3 + Math.sin(a) * rad * 0.6, vx: this.rr(-0.25, 0.25), vy: this.rr(1.2, 3.2), vz: this.rr(-0.2, 0.2), life: this.rr(0.35, 0.8), s0: this.rr(0.04, 0.1), s1: 0.012, r: 1.5, g: 0.62 + this.rr(0, 0.25), b: 0.14, a: 0, grav: 0.4, drag: 0.975, add: true });
      }
    }
    for (let i = 0; i < 2; i++) {
      const f = st.f[i];
      if (f.rag) {
        // ragdoll skid dust: kicks up a trail while the body flies and tumbles
        if (Math.abs(f.vx) > 3 && this.rnd() < dt * 22) {
          const j = f.rag.joints.pelvis;
          this.dust(j[0], Math.max(-1.4, Math.min(1.4, j[2])), 0.32, DUST_LIGHT, 1, 1.0);
          if (j[1] < 0.5 && this.rnd() < dt * 36) this.dust(j[0], j[2], 0.42, DUST_LIGHT, 1, 1.4);
        }
        continue;
      }
      const awakened = f.awakenTicks > 0;
      const pal: Vec3 = f.char === 0 ? [0.72, 0.32, 1.55] : f.char === 1 ? [0.5, 0.86, 1.75] : f.char === 2 ? [1.15, 0.5, 0.14] : cipherCols(i).pal;
      if (f.char === 3 && awakened && this.rnd() < dt * 46) {
        // SHATTERED CODE: square data bits and glass motes drift up around CIPHER
        this.addP({ x: f.x + this.rr(-0.9, 0.9), y: this.rr(0.05, 1.9), z: this.rr(-0.1, 0.5), vx: this.rr(-0.2, 0.2), vy: this.rr(0.8, 2.6), vz: this.rr(-0.1, 0.2), life: this.rr(0.4, 1.0), s0: this.rr(0.035, 0.085), s1: 0.01, r: pal[0] * 2.0, g: pal[1] * 2.0, b: pal[2] * 2.0, a: 0, grav: 0.3, drag: 0.985, add: true });
      }
      if (f.char === 2 && awakened && this.rnd() < dt * 30) {
        // CORE REMOVED: embers rise from the floor around the fighter
        this.addP({ x: f.x + this.rr(-1.1, 1.1), y: 0.08, z: this.rr(0.0, 0.55), vx: this.rr(-0.25, 0.25), vy: this.rr(1.4, 3.6), vz: this.rr(-0.15, 0.2), life: this.rr(0.6, 1.25), s0: this.rr(0.045, 0.11), s1: 0.012, r: 1.6, g: 0.68 + this.rr(0, 0.3), b: 0.16, a: 0, grav: 0.5, drag: 0.975, add: true });
      }
      if (awakened && this.rnd() < dt * 55) {
        const ang = this.rnd() * TAU, rad = this.rr(0.35, 1.05);
        this.addP({ x: f.x + Math.cos(ang) * rad, y: this.rr(0.08, 0.8), z: this.rr(-0.15, 0.5), vx: this.rr(-0.5, 0.5), vy: this.rr(1.6, 4.4), vz: this.rr(-0.3, 0.3), life: this.rr(0.5, 1.3), s0: this.rr(0.07, 0.2), s1: 0.018, r: pal[0] * 1.9, g: pal[1] * 1.9, b: pal[2] * 2.1, a: 0, grav: 0.6, drag: 0.975, add: true });
      }
      if (f.state === 'dash' && this.rnd() < dt * (f.char === 2 ? 170 : 120)) {
        const hot = f.char === 2 && this.rnd() < 0.45;
        this.addP({ x: f.x - f.facing * this.rr(0.0, 0.55), y: this.rr(0.3, 1.9), z: this.rr(-0.2, 0.35), vx: -f.facing * this.rr(0.4, 2.2), vy: this.rr(-0.2, 0.6), vz: 0, life: this.rr(0.2, 0.42), s0: this.rr(0.18, 0.52), s1: 0.04, r: (hot ? 1.65 : pal[0]) * 0.85, g: (hot ? 0.85 : pal[1]) * 0.85, b: (hot ? 0.22 : pal[2]) * 0.95, a: 0, drag: 0.94, add: true });
        // Awakened dash leaves a short burning trail on the floor (visual).
        if (f.char === 2 && awakened && this.rnd() < 0.16) {
          this.addP({ x: f.x - f.facing * this.rr(0.1, 0.5), y: 0.08, z: this.rr(0.05, 0.4), vx: -f.facing * this.rr(0.2, 0.9), vy: this.rr(0.8, 2.0), vz: 0, life: this.rr(0.55, 1.0), s0: this.rr(0.16, 0.34), s1: 0.03, r: 1.5, g: 0.65, b: 0.15, a: 0, grav: 0.4, drag: 0.95, add: true });
        }
      }
      if (fawakenedJump(f.awakenTicks) && this.rnd() < dt * 30) {
        this.addP({ x: f.x + this.rr(-0.6, 0.6), y: this.rr(0.1, 2.2), z: this.rr(0, 0.45), vx: this.rr(-0.2, 0.2), vy: this.rr(0.5, 1.4), vz: 0, life: this.rr(0.45, 1.1), s0: this.rr(0.05, 0.12), s1: 0.012, r: pal[0] * 1.2, g: pal[1] * 1.2, b: pal[2] * 1.3, a: 0, drag: 0.98, add: true });
      }
      // motion streak on the active frames of an attack (matches the visible strike)
      if (f.state === 'attack' && f.attack) {
        const mv = MOVES[f.char][f.attack];
        if (mv && f.attackTicks >= mv.startup && f.attackTicks < mv.startup + mv.active) {
          const sn = mv.id === 'heavy' ? 3 : mv.id === 'light3' ? 2 : 1;
          for (let k = 0; k < sn; k++) {
            this.addP({
              x: f.x + f.facing * (0.45 + this.rr(0, Math.max(0.2, mv.fxReach - 0.45))), y: this.rr(0.85, 1.5), z: this.rr(0.05, 0.45),
              vx: -f.facing * this.rr(0.5, 2.6), vy: this.rr(-0.3, 0.5), vz: 0, life: this.rr(0.12, 0.24), s0: this.rr(0.1, 0.24) * (mv.id === 'heavy' ? 1.35 : 1), s1: 0.02,
              r: pal[0] * 0.85, g: pal[1] * 0.85, b: pal[2] * 0.95, a: 0, drag: 0.94, add: true,
            });
          }
        }
      }
    }
  }

  // adds transient ribbons and fills the particle buffer; returns particle instance count
  render(R: RenderAPI, particleBuf: Float32Array, time: number): number {
    // BLASTFORGE burning patches: charred floor, molten rim and glowing cracks (readable on Plaza and Roof)
    for (const p of this.patches) {
      const zc = 0.3;
      const vis = Math.min(1, p.ticks / 12) * Math.min(1, (p.max - p.ticks) / 6 + 0.15);
      const pulse = 0.78 + 0.22 * Math.sin(time * 9 + p.x * 2.7);
      const a = vis * pulse;
      for (let k = 0; k < 2; k++) {
        const rad = p.r * (0.35 + k * 0.3);
        const N = 32; const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        for (let i = 0; i <= N; i++) {
          const ang = (i / N) * TAU;
          pts.push([p.x + Math.cos(ang) * rad, 0.018 + k * 0.002, zc + Math.sin(ang) * rad * 0.64]);
          widths.push(p.r * 0.52);
          cols.push([0.035 * a, 0.018 * a, 0.012 * a, 0.82 * a]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: false });
      }
      for (let s = 0; s < 7; s++) {
        const base = (s / 7) * TAU + (hash1(s * 3.7 + p.x) - 0.5) * 0.4;
        const len = p.r * (0.55 + 0.4 * hash1(s * 5.3 + p.x * 2));
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5, ang = base + (hash1(s * 7.1 + k * 2.3) - 0.5) * 0.35 * t, rr2 = len * t;
          pts.push([p.x + Math.cos(ang) * rr2, 0.028, zc + Math.sin(ang) * rr2 * 0.64]);
          widths.push((0.06 + 0.09 * (s % 2)) * (1 - t * 0.75));
          cols.push([1.45 * a, (0.55 + 0.35 * Math.sin(time * 7 + s)) * a, 0.14 * a, 0.9]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: true });
      }
      for (let k = 0; k < 2; k++) {
        const rad = p.r * (k === 0 ? 0.94 : 0.5);
        const N = 40; const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        for (let i = 0; i <= N; i++) {
          const ang = (i / N) * TAU;
          pts.push([p.x + Math.cos(ang) * rad, 0.04 + k * 0.006, zc + Math.sin(ang) * rad * 0.64]);
          widths.push(k === 0 ? 0.13 : 0.07);
          const w = 0.75 + 0.25 * Math.sin(ang * 5 + time * 8);
          cols.push([(k === 0 ? 1.5 : 1.7) * a * w, (k === 0 ? 0.55 : 0.9) * a * w, (k === 0 ? 0.12 : 0.28) * a * w, 0.95]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: true });
      }
    }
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
    // CIPHER echo shards: a glass blade flying from the attacker back to the victim with a tapering streak
    for (const sh of this.shards) {
      const u = clamp01(1 - sh.life / sh.max);
      const c = cipherCols(sh.side);
      const N = 9; const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [], gpts: Vec3[] = [], gw: number[] = [], gc: Vec4[] = [];
      for (let i = 0; i < N; i++) {
        const k = clamp01(u - (1 - i / (N - 1)) * 0.42);
        const x = sh.x0 + (sh.x1 - sh.x0) * k;
        const y = 1.25 + (sh.y1 - 1.25) * k + Math.sin(k * Math.PI) * 0.42;
        const z = 0.34 + Math.sin(k * Math.PI) * 0.2;
        const tip = i / (N - 1);
        pts.push([x, y, z]); widths.push(0.02 + 0.12 * tip * (0.35 + 0.65 * Math.sin(Math.min(1, u) * Math.PI)));
        cols.push([c.hot[0] * (0.4 + tip * 0.6), c.hot[1] * (0.4 + tip * 0.6), c.hot[2] * (0.45 + tip * 0.55), 0.95]);
        gpts.push([x, y, z + 0.01]); gw.push(0.2 + 0.24 * tip); gc.push([c.pal[0] * 0.3, c.pal[1] * 0.3, c.pal[2] * 0.34, 0.35]);
      }
      R.ribbon({ pts: gpts, widths: gw, colors: gc, additive: true });
      R.ribbon({ pts, widths, colors: cols, additive: true });
      R.sphere(pts[N - 1], [0.055, 0.17, 0.07], { color: c.hot, matId: 1, intensity: 2.1 });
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
