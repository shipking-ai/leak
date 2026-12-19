// Bright daytime city plaza arena with breakable street props and physics debris chunks.
// Code-only geometry; no textures or models.
import { RenderAPI } from '../engine/renderApi';
import { Vec3 } from '../engine/math';

type PropKind = 'crate' | 'barrier' | 'car' | 'tree' | 'lamp' | 'pillar';

interface PropSpec {
  kind: PropKind;
  x: number; y: number; z: number;
  hx: number; hy: number; hz: number;
  color: Vec3; accent: Vec3;
  seed: number;
}
interface Debris {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number; wx: number; wy: number; wz: number;
  sx: number; sy: number; sz: number; r: number; g: number; b: number;
  life: number; max: number;
}
export interface RagHit { x: number; vx: number; z: number; }

const MAX_DEBRIS = 340;
let props: PropSpec[] = [];
let alive: boolean[] = [];
let debris: Debris[] = [];
let layoutBuilt = false;

let rngS = 0x51ee7;
function rnd(): number { rngS = (rngS * 1664525 + 1013904223) >>> 0; return rngS / 4294967296; }
function rr(a: number, b: number): number { return a + (b - a) * rnd(); }

function buildLayout() {
  layoutBuilt = true;
  props = [];
  const crateCols: Vec3[] = [[0.64, 0.43, 0.20], [0.72, 0.52, 0.27], [0.56, 0.38, 0.19]];
  const addCrate = (x: number, z: number, layer: number, ci: number) => {
    props.push({ kind: 'crate', x, y: layer * 0.9, z, hx: 0.45, hy: 0.45, hz: 0.45, color: crateCols[ci % 3], accent: [0.30, 0.19, 0.09], seed: rr(0, 100) });
  };
  const crates: [number, number, number][] = [
    [-6.9, -2.35, 0], [-6.0, -2.35, 0], [-6.45, -2.35, 1],
    [6.4, -2.35, 0], [7.3, -2.35, 0], [6.85, -2.35, 1],
    [-2.55, -2.45, 0], [2.5, -2.5, 0], [2.5, -2.5, 1],
    [-9.4, -3.1, 0], [9.6, -3.1, 0], [-9.4, -3.1, 1],
    [-4.5, -3.35, 0], [4.5, -3.4, 0],
  ];
  crates.forEach((c, i) => addCrate(c[0], c[1], c[2], i));
  const addBarrier = (x: number, z: number) => props.push({ kind: 'barrier', x, y: 0, z, hx: 1.0, hy: 0.5, hz: 0.28, color: [0.86, 0.33, 0.09], accent: [0.90, 0.88, 0.82], seed: rr(0, 100) });
  addBarrier(-7.9, -3.7); addBarrier(8.0, -3.75);
  addBarrier(-11.15, -1.3); addBarrier(11.2, -1.2);
  addBarrier(-11.15, 1.4); addBarrier(11.2, 1.5);
  props.push({ kind: 'car', x: -8.2, y: 0.16, z: -5.55, hx: 1.85, hy: 0.78, hz: 0.92, color: [0.78, 0.15, 0.13], accent: [0.10, 0.11, 0.14], seed: 3 });
  props.push({ kind: 'car', x: 8.6, y: 0.16, z: -5.65, hx: 1.85, hy: 0.78, hz: 0.92, color: [0.14, 0.42, 0.80], accent: [0.10, 0.11, 0.14], seed: 7 });
  for (const [tx, tz] of [[-3.6, -4.45], [3.7, -4.55], [11.9, -4.55], [-12.0, -4.55]] as [number, number][]) {
    props.push({ kind: 'tree', x: tx, y: 0.16, z: tz, hx: 0.72, hy: 1.1, hz: 0.62, color: [0.17, 0.58, 0.21], accent: [0.52, 0.50, 0.46], seed: rr(0, 100) });
  }
  for (const lx of [-6.6, 6.7]) props.push({ kind: 'lamp', x: lx, y: 0.16, z: -4.75, hx: 0.26, hy: 2.1, hz: 0.3, color: [0.17, 0.19, 0.24], accent: [1.0, 0.88, 0.62], seed: lx });
  for (const [px2, pz2] of [[-13.3, -1.6], [13.4, -1.5], [-13.3, 1.2], [13.4, 1.3]] as [number, number][]) {
    props.push({ kind: 'pillar', x: px2, y: 0.16, z: pz2, hx: 0.42, hy: 1.5, hz: 0.42, color: [0.62, 0.62, 0.64], accent: [0.48, 0.48, 0.50], seed: px2 + pz2 });
  }
  alive = props.map(() => true);
}

export function resetArena() {
  if (!layoutBuilt) buildLayout();
  alive = props.map(() => true);
  debris = [];
}

export function arenaPropsAlive(): number {
  let n = 0;
  for (const a of alive) if (a) n++;
  return n;
}

function spawnDebris(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: Vec3, force: number, dir: number) {
  if (debris.length >= MAX_DEBRIS) debris.splice(0, 12);
  const out = x >= 0 ? 1 : -1;
  debris.push({
    x, y, z,
    vx: dir * force * rr(0.35, 0.95) + out * rr(0.5, force * 0.5) + rr(-1.5, 1.5),
    vy: rr(3.5, 8.5) + force * rr(0.15, 0.4),
    vz: rr(-2.2, 2.4),
    rx: rr(0, 6.28), ry: rr(0, 6.28), rz: rr(0, 6.28),
    wx: rr(-7, 7), wy: rr(-7, 7), wz: rr(-7, 7),
    sx, sy, sz, r: col[0] * rr(0.82, 1.1), g: col[1] * rr(0.82, 1.1), b: col[2] * rr(0.82, 1.1),
    life: rr(5.5, 8.5), max: 8.5,
  });
}

function smashOne(i: number, force: number, dir: number) {
  const p = props[i];
  if (!p || !alive[i]) return;
  alive[i] = false;
  const d = Math.min(1.25, force / 9);
  if (p.kind === 'crate') {
    for (let k = 0; k < 11; k++) spawnDebris(p.x + rr(-0.35, 0.35), p.y + 0.45 + rr(-0.3, 0.35), p.z + rr(-0.3, 0.3), rr(0.22, 0.42), rr(0.07, 0.16), rr(0.26, 0.55), k % 3 === 0 ? p.accent : p.color, force * d, dir);
  } else if (p.kind === 'barrier') {
    for (let k = 0; k < 12; k++) spawnDebris(p.x + rr(-0.85, 0.85), 0.25 + rr(0, 0.6), p.z + rr(-0.2, 0.2), rr(0.24, 0.62), rr(0.16, 0.36), rr(0.2, 0.38), k % 3 === 0 ? p.accent : p.color, force * d, dir);
  } else if (p.kind === 'car') {
    for (let k = 0; k < 26; k++) {
      const glass = k % 5 === 0;
      spawnDebris(p.x + rr(-1.6, 1.6), 0.35 + rr(0, 1.2), p.z + rr(-0.75, 0.75), rr(0.2, 0.58), rr(0.14, 0.34), rr(0.2, 0.5), glass ? [0.10, 0.16, 0.26] : (k % 7 === 0 ? p.accent : p.color), force * d * 1.15, dir);
    }
  } else if (p.kind === 'tree') {
    for (let k = 0; k < 10; k++) spawnDebris(p.x + rr(-0.65, 0.65), 0.8 + rr(0, 1.5), p.z + rr(-0.5, 0.5), rr(0.16, 0.44), rr(0.12, 0.42), rr(0.16, 0.44), k % 4 === 0 ? [0.28, 0.18, 0.10] : (k % 2 ? [0.20, 0.64, 0.24] : [0.13, 0.46, 0.18]), force * d, dir);
    for (let k = 0; k < 5; k++) spawnDebris(p.x + rr(-0.5, 0.5), 0.45, p.z + rr(-0.4, 0.4), rr(0.24, 0.46), rr(0.2, 0.36), rr(0.24, 0.44), p.accent, force * d, dir);
  } else if (p.kind === 'lamp') {
    for (let k = 0; k < 9; k++) spawnDebris(p.x + rr(-0.15, 0.15), 0.5 + rr(0, 3.4), p.z + rr(-0.4, 0.5), rr(0.12, 0.24), rr(0.4, 1.1), rr(0.12, 0.24), k === 0 ? p.accent : p.color, force * d, dir);
  } else {
    for (let k = 0; k < 12; k++) spawnDebris(p.x + rr(-0.35, 0.35), 0.3 + rr(0, 2.6), p.z + rr(-0.35, 0.35), rr(0.24, 0.5), rr(0.2, 0.44), rr(0.24, 0.48), k % 3 === 0 ? p.accent : p.color, force * d, dir);
  }
}

/** Break every alive prop within radius of x. Returns the number of props broken. */
export function smashProps(x: number, radius: number, force: number, dir: number): number {
  if (!layoutBuilt) buildLayout();
  let broken = 0;
  for (let i = 0; i < props.length; i++) {
    if (!alive[i]) continue;
    const p = props[i];
    if (Math.abs(p.x - x) <= p.hx + radius && p.z > -7.2) { smashOne(i, force, dir); broken++; }
  }
  return broken;
}

/** Advance debris physics and let fast ragdolls smash props they fly through. */
export function stepArena(dt: number, rags?: RagHit[]) {
  if (!layoutBuilt) return;
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    if (d.life <= 0) { debris.splice(i, 1); continue; }
    const rest = d.y <= d.sy * 0.5 + 0.005 && Math.abs(d.vy) < 0.6;
    if (!rest) {
      d.vy -= 22 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      const floor = d.sy * 0.5 + 0.012;
      if (d.y < floor) {
        d.y = floor;
        if (d.vy < -1.6) { d.vy = -d.vy * 0.32; d.vx *= 0.72; d.vz *= 0.72; d.wx *= 0.6; d.wy *= 0.6; d.wz *= 0.6; }
        else { d.vy = 0; d.vx *= 0.82; d.vz *= 0.82; d.wx *= 0.75; d.wy *= 0.75; d.wz *= 0.75; }
      }
      d.z = Math.max(-6.6, Math.min(3.2, d.z));
    }
  }
  if (!rags) return;
  for (const rg of rags) {
    if (Math.abs(rg.vx) < 4.2) continue;
    for (let i = 0; i < props.length; i++) {
      if (!alive[i]) continue;
      const p = props[i];
      if (p.y > 1.6) continue;
      if (Math.abs(p.x - rg.x) < p.hx + 0.75 && Math.abs(p.z - rg.z) < p.hz + 0.95 && p.z > -4.2) {
        smashOne(i, Math.min(11, 5 + Math.abs(rg.vx) * 0.7), rg.vx >= 0 ? 1 : -1);
      }
    }
  }
}

function drawProp(r: RenderAPI, p: PropSpec, t: number) {
  if (p.kind === 'crate') {
    const s = 0.88;
    r.cube([p.x, p.y + 0.45, p.z], [s, s, s], { color: p.color, gloss: 0.3, rim: 0.45 });
    // darker frame: corner posts and bands
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      r.cube([p.x + sx * 0.4, p.y + 0.45, p.z + sz * 0.4], [0.1, s + 0.02, 0.1], { color: p.accent, gloss: 0.25 });
    }
    for (const sy of [-1, 1]) {
      r.cube([p.x, p.y + 0.45 + sy * 0.38, p.z + 0.445], [s, 0.1, 0.03], { color: p.accent, gloss: 0.25 });
    }
    // diagonal brace on the camera-facing side
    r.cube([p.x, p.y + 0.45, p.z + 0.452], [1.08, 0.09, 0.028], { color: p.accent, gloss: 0.25, rot: [0, 0, 0.78] });
  } else if (p.kind === 'barrier') {
    r.cube([p.x, p.y + 0.46, p.z], [1.9, 0.82, 0.4], { color: p.color, gloss: 0.4, rim: 0.6 });
    r.cube([p.x, p.y + 0.93, p.z], [1.98, 0.14, 0.48], { color: p.accent, gloss: 0.45 });
    for (const ox of [-0.6, 0, 0.6]) {
      r.cube([p.x + ox, p.y + 0.46, p.z + 0.212], [0.26, 0.66, 0.02], { color: p.accent, gloss: 0.35, rot: [0, 0, 0.5] });
    }
    for (const ox of [-0.82, 0.82]) r.cube([p.x + ox, p.y + 0.05, p.z], [0.24, 0.1, 0.56], { color: p.accent, gloss: 0.4 });
  } else if (p.kind === 'car') {
    const y0 = p.y;
    r.cube([p.x, y0 + 0.55, p.z], [3.3, 0.7, 1.56], { color: p.color, gloss: 0.82, rim: 1.0 });
    r.cube([p.x, y0 + 0.24, p.z], [3.42, 0.2, 1.62], { color: p.accent, gloss: 0.4 });
    r.cube([p.x - 0.18, y0 + 1.08, p.z], [1.8, 0.6, 1.4], { color: [0.08, 0.13, 0.22], gloss: 0.95, rim: 1.0 });
    r.cube([p.x - 0.18, y0 + 1.42, p.z], [1.92, 0.14, 1.46], { color: p.color, gloss: 0.82 });
    r.cube([p.x - 0.18, y0 + 1.08, p.z + 0.71], [0.12, 0.56, 0.04], { color: p.color, gloss: 0.8 });
    for (const wx of [-1.02, 1.02]) for (const wz of [-0.72, 0.72]) {
      r.sphere([p.x + wx, y0 + 0.34, p.z + wz], [0.36, 0.36, 0.16], { color: [0.035, 0.035, 0.045], gloss: 0.25 });
      r.sphere([p.x + wx, y0 + 0.34, p.z + wz * 1.06], [0.17, 0.17, 0.05], { color: [0.62, 0.64, 0.68], gloss: 0.8 });
    }
    for (const lz of [-0.5, 0.5]) r.sphere([p.x + 1.66, y0 + 0.62, p.z + lz], [0.05, 0.14, 0.2], { color: [1.0, 0.94, 0.72], matId: 1, intensity: 0.7 });
  } else if (p.kind === 'tree') {
    r.cube([p.x, p.y + 0.28, p.z], [1.3, 0.56, 1.1], { color: p.accent, gloss: 0.3, rim: 0.5 });
    r.cube([p.x, p.y + 0.56, p.z], [1.14, 0.08, 0.94], { color: [0.20, 0.15, 0.10], gloss: 0.15 });
    r.capsule([p.x, p.y + 0.55, p.z], [p.x, p.y + 1.75, p.z], 0.14, { color: [0.30, 0.20, 0.11], gloss: 0.2 });
    const sway = Math.sin(t * 0.9 + p.seed) * 0.05;
    r.sphere([p.x + sway, p.y + 2.15, p.z], [0.95, 0.86, 0.9], { color: p.color, gloss: 0.15, rim: 0.8 });
    r.sphere([p.x + 0.5 + sway, p.y + 1.9, p.z + 0.25], [0.62, 0.6, 0.62], { color: [0.24, 0.68, 0.25], gloss: 0.15, rim: 0.7 });
    r.sphere([p.x - 0.46 + sway, p.y + 2.42, p.z - 0.15], [0.58, 0.54, 0.58], { color: [0.30, 0.74, 0.28], gloss: 0.15, rim: 0.7 });
  } else if (p.kind === 'lamp') {
    r.cube([p.x, p.y + 0.18, p.z], [0.48, 0.36, 0.48], { color: [0.22, 0.24, 0.28], gloss: 0.4 });
    r.capsule([p.x, p.y + 0.3, p.z], [p.x, p.y + 3.85, p.z], 0.09, { color: p.color, gloss: 0.75, rim: 0.9 });
    r.cube([p.x, p.y + 3.9, p.z + 0.48], [0.15, 0.13, 1.05], { color: p.color, gloss: 0.7 });
    r.cube([p.x, p.y + 3.76, p.z + 0.9], [0.34, 0.12, 0.5], { color: p.accent, matId: 1, intensity: 0.55 + 0.1 * Math.sin(t * 2.0 + p.seed) });
  } else {
    r.cube([p.x, p.y + 1.42, p.z], [0.78, 2.84, 0.78], { color: p.color, gloss: 0.35, rim: 0.7 });
    r.cube([p.x, p.y + 0.12, p.z], [0.96, 0.24, 0.96], { color: p.accent, gloss: 0.35 });
    r.cube([p.x, p.y + 2.9, p.z], [0.94, 0.2, 0.94], { color: p.accent, gloss: 0.35 });
  }
}

export function buildPlaza(r: RenderAPI, a: { time: number; lightning: number }) {
  if (!layoutBuilt) buildLayout();
  const t = a.time;
  // ---------- sidewalks and curbs ----------
  const walk: Vec3 = [0.50, 0.51, 0.54];
  const curb: Vec3 = [0.62, 0.63, 0.66];
  r.cube([0, 0.08, -5.6], [34, 0.17, 3.1], { color: walk, gloss: 0.3, rim: 0.4 });
  r.cube([0, 0.10, -4.07], [34, 0.22, 0.16], { color: curb, gloss: 0.4 });
  for (const sx of [-1, 1]) {
    r.cube([sx * 14.6, 0.08, 1.2], [3.4, 0.17, 21], { color: walk, gloss: 0.3, rim: 0.4 });
    r.cube([sx * 12.92, 0.10, 1.2], [0.16, 0.22, 21], { color: curb, gloss: 0.4 });
  }

  // ---------- centre building: bright concrete storefront block with LEAK sign ----------
  const bldA: Vec3 = [0.74, 0.74, 0.76];
  const trim: Vec3 = [0.86, 0.85, 0.82];
  const glass: Vec3 = [0.07, 0.12, 0.21];
  r.cube([-0.4, 6.4, -10.4], [13.2, 12.4, 5.6], { color: bldA, gloss: 0.25, rim: 0.5 });
  r.cube([-0.4, 12.7, -10.4], [13.8, 0.42, 6.0], { color: trim, gloss: 0.35 });
  // upper windows in a regular grid with white sills
  for (let row = 0; row < 4; row++) {
    const wy = 5.5 + row * 1.72;
    r.cube([-0.4, wy - 0.72, -7.56], [11.9, 0.10, 0.12], { color: trim, gloss: 0.4 });
    for (let col = 0; col < 7; col++) {
      const wx = -5.55 + col * 1.72;
      r.cube([wx, wy, -7.57], [1.05, 1.14, 0.10], { color: glass, gloss: 0.95, rim: 1.0 });
      r.cube([wx, wy, -7.60], [0.07, 1.14, 0.06], { color: trim, gloss: 0.5 });
    }
  }
  // ground floor shopfront glass + awning
  r.cube([-0.4, 1.55, -7.55], [11.2, 2.42, 0.12], { color: [0.06, 0.10, 0.17], gloss: 0.95, rim: 1.0 });
  for (let i = 0; i < 6; i++) r.cube([-5.0 + i * 1.82, 1.55, -7.48], [0.12, 2.42, 0.1], { color: trim, gloss: 0.5 });
  r.cube([-0.4, 2.86, -7.2], [11.9, 0.16, 1.15], { color: [0.82, 0.22, 0.24], gloss: 0.4 });
  for (let i = 0; i < 11; i++) r.cube([-5.65 + i * 1.05, 2.865, -7.2], [0.5, 0.175, 1.17], { color: [0.93, 0.90, 0.86], gloss: 0.4 });
  for (const px of [-6.3, 5.5]) r.capsule([px, 0.16, -6.75], [px, 2.86, -6.75], 0.065, { color: [0.16, 0.18, 0.22], gloss: 0.6 });
  // dark sign backboard + glowing LEAK letters
  const signZ = -7.50;
  r.cube([-0.4, 5.45, signZ - 0.16], [9.4, 2.34, 0.22], { color: [0.035, 0.040, 0.062], gloss: 0.5, rim: 0.8 });
  const pink: Vec3 = [4.4, 0.42, 1.9];
  const cyan: Vec3 = [0.34, 2.8, 4.2];
  const pale: Vec3 = [3.1, 2.6, 3.6];
  const gy = 5.48, gz = signZ;
  const bar = (x: number, y: number, w: number, h: number, col: Vec3, rotZ = 0) => {
    r.cube([x, y, gz], [w, h, 0.08], { color: col, matId: 1, intensity: 1.05, rot: [0, 0, rotZ] });
  };
  const ox = -0.4;
  // L
  bar(ox - 3.45, gy, 0.34, 1.55, pink); bar(ox - 2.85, gy - 0.62, 1.1, 0.32, pink);
  // E
  bar(ox - 1.55, gy, 0.34, 1.55, pale); bar(ox - 1.0, gy + 0.63, 0.95, 0.32, pale); bar(ox - 1.06, gy, 0.78, 0.3, pale); bar(ox - 1.0, gy - 0.63, 0.95, 0.32, pale);
  // A
  bar(ox + 0.15, gy, 0.36, 1.55, cyan); bar(ox + 1.35, gy, 0.36, 1.55, cyan); bar(ox + 0.75, gy + 0.63, 1.5, 0.34, cyan); bar(ox + 0.75, gy - 0.08, 1.26, 0.3, cyan);
  // K
  bar(ox + 2.25, gy, 0.34, 1.55, pink); bar(ox + 2.86, gy + 0.42, 0.34, 1.02, pink, -0.62); bar(ox + 2.86, gy - 0.42, 0.34, 1.02, pink, 0.62);
  r.cube([ox, gy - 1.08, gz], [8.8, 0.12, 0.07], { color: [3.0, 2.2, 3.6], matId: 1, intensity: 0.85 });

  // ---------- flanking buildings ----------
  const addGridWindows = (x0: number, x1: number, y: number, z: number, cols: number, w: number, h: number) => {
    for (let i = 0; i < cols; i++) {
      const wx = x0 + (i + 0.5) * (x1 - x0) / cols;
      r.cube([wx, y, z], [w, h, 0.1], { color: glass, gloss: 0.95, rim: 1.0 });
      r.cube([wx, y - h * 0.56, z + 0.02], [w + 0.18, 0.1, 0.14], { color: trim, gloss: 0.4 });
    }
  };
  // left tower (cool blue-grey)
  const bldL: Vec3 = [0.46, 0.56, 0.68];
  r.cube([-12.8, 8.2, -9.8], [8.6, 16.0, 5.8], { color: bldL, gloss: 0.3, rim: 0.6 });
  r.cube([-12.8, 16.3, -9.8], [9.1, 0.4, 6.2], { color: trim, gloss: 0.4 });
  for (let row = 0; row < 5; row++) addGridWindows(-16.2, -9.4, 4.8 + row * 2.15, -6.88, 4, 1.05, 1.25);
  r.cube([-12.8, 1.6, -6.88], [7.2, 2.5, 0.12], { color: [0.06, 0.1, 0.17], gloss: 0.95, rim: 1.0 });
  r.cube([-12.8, 2.95, -6.55], [7.8, 0.16, 1.0], { color: [0.10, 0.42, 0.64], gloss: 0.4 });
  // vertical neon glyph sign on its corner
  const vSign = (x: number, yTop: number, z: number, colA: Vec3, colB: Vec3) => {
    r.cube([x, yTop - 2.4, z - 0.16], [1.15, 5.4, 0.24], { color: [0.04, 0.045, 0.07], gloss: 0.45, rim: 0.8 });
    for (let g = 0; g < 3; g++) {
      const gy2 = yTop - 0.75 - g * 1.7;
      const col = g % 2 === 0 ? colA : colB;
      r.cube([x, gy2, z], [0.15, 0.95, 0.07], { color: col, matId: 1, intensity: 1.0 });
      r.cube([x - 0.24, gy2 + 0.3, z], [0.5, 0.15, 0.07], { color: col, matId: 1, intensity: 1.0 });
      r.cube([x + 0.22, gy2 - 0.24, z], [0.4, 0.15, 0.07], { color: col, matId: 1, intensity: 1.0 });
    }
  };
  vSign(-17.0, 12.6, -6.72, cyan, pale);
  // right tower (warm sand)
  const bldR: Vec3 = [0.76, 0.60, 0.44];
  r.cube([13.0, 7.4, -9.9], [8.6, 14.4, 5.8], { color: bldR, gloss: 0.3, rim: 0.6 });
  r.cube([13.0, 14.7, -9.9], [9.1, 0.4, 6.2], { color: trim, gloss: 0.4 });
  for (let row = 0; row < 4; row++) addGridWindows(9.6, 16.4, 4.9 + row * 2.2, -6.98, 4, 1.05, 1.25);
  r.cube([13.0, 1.6, -6.98], [7.2, 2.5, 0.12], { color: [0.06, 0.1, 0.17], gloss: 0.95, rim: 1.0 });
  r.cube([13.0, 2.95, -6.65], [7.8, 0.16, 1.0], { color: [0.86, 0.36, 0.14], gloss: 0.4 });
  vSign(17.2, 11.0, -6.82, pink, cyan);

  // ---------- enclosing side buildings and far skyline (grid facades) ----------
  r.cube([-19.2, 5.6, 0.8], [6.4, 11.2, 22], { color: [0.74, 0.68, 0.58], emissive: [1, 1, 1], matId: 3, grid: [8, 6, 0.05, 0.5], seed: 3.1 });
  r.cube([-19.2, 11.4, 0.8], [6.8, 0.4, 22.4], { color: trim, gloss: 0.3 });
  r.cube([19.5, 6.4, 0.8], [6.4, 12.8, 22], { color: [0.60, 0.67, 0.76], emissive: [1, 1, 1], matId: 3, grid: [8, 7, 0.05, 0.5], seed: 5.7 });
  r.cube([19.5, 13.0, 0.8], [6.8, 0.4, 22.4], { color: trim, gloss: 0.3 });
  // street-level shop awnings on the side rows facing the plaza
  for (const sx of [-1, 1]) {
    const wx = sx * 16.0;
    for (let k = 0; k < 3; k++) {
      const az = -3.6 + k * 4.2;
      r.cube([wx - sx * 0.55, 2.9, az], [1.3, 0.16, 3.2], { color: k % 2 ? [0.16, 0.50, 0.72] : [0.84, 0.34, 0.20], gloss: 0.4 });
      r.cube([wx - sx * 0.2, 1.4, az], [0.12, 2.3, 3.0], { color: glass, gloss: 0.95 });
    }
  }
  // far city towers behind the main row and behind the camera (reflections)
  let seed = 9917;
  const rnd2 = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 22; i++) {
    const x = (rnd2() * 2 - 1) * 52;
    const z = -24 - rnd2() * 26;
    const w = 5 + rnd2() * 4.5, h = 16 + rnd2() * 22 + Math.min(10, Math.abs(x) * 0.22);
    const d = 5 + rnd2() * 4;
    const tone = 0.58 + rnd2() * 0.22;
    r.cube([x, h / 2 - 1, z], [w, h, d], { color: [tone * 0.90, tone * 0.96, tone * 1.06], emissive: [1, 1, 1], matId: 3, grid: [Math.max(4, Math.round(w * 1.1)), Math.max(10, Math.round(h * 0.95)), 0.04, 0.4], seed: x * 1.3 + z });
  }
  for (let i = 0; i < 8; i++) {
    const x = -44 + i * 12.5;
    r.cube([x, 5.5, 20.5], [11, 11 + (i % 3) * 2.5, 7], { color: [0.62, 0.66, 0.72], emissive: [1, 1, 1], matId: 3, grid: [8, 7, 0.05, 0.4], seed: i * 2.1 });
  }

  // ---------- static street dressing ----------
  // overhead festoon lights across the plaza between the back buildings
  for (let i = 0; i < 9; i++) {
    const u = i / 8;
    const x = -16 + u * 32;
    const sag = Math.sin(u * Math.PI) * 1.1;
    if (i > 0) {
      const xu = -16 + ((i - 1) / 8) * 32, su = Math.sin(((i - 1) / 8) * Math.PI) * 1.1;
      r.capsule([xu, 8.6 - su, -6.9], [x, 8.6 - sag, -6.9], 0.025, { color: [0.14, 0.15, 0.18], gloss: 0.4 });
    }
    const c: Vec3 = i % 3 === 0 ? [1.0, 0.42, 0.72] : i % 3 === 1 ? [0.42, 0.85, 1.0] : [1.0, 0.82, 0.42];
    r.sphere([x, 8.5 - sag, -6.9], 0.13, { color: c, matId: 1, intensity: 1.25 + 0.25 * Math.sin(t * 2.4 + i) });
  }
  // bunting flags near the shopfront
  for (let i = 0; i < 7; i++) {
    const x = -5.4 + i * 1.66;
    const c: Vec3 = i % 2 ? [0.95, 0.30, 0.34] : [0.95, 0.92, 0.86];
    r.cube([x, 3.3, -6.55], [0.42, 0.5, 0.05], { color: c, gloss: 0.3, rot: [0, 0, 0.78] });
  }
  // big tarp-covered pallets near the sides
  r.cube([-10.8, 0.55, -4.7], [1.5, 0.8, 1.0], { color: [0.30, 0.42, 0.56], gloss: 0.35 });
  r.cube([10.9, 0.55, -4.8], [1.5, 0.8, 1.0], { color: [0.36, 0.48, 0.60], gloss: 0.35 });

  // ---------- roam district: street markings, planters, benches, lamps, fountain ----------
  // zebra crossing at the north end of the plaza
  for (let i = 0; i < 13; i++) {
    r.cube([-12.2 + i * 2.03, 0.012, 13.5], [0.62, 0.016, 2.1], { color: [0.84, 0.84, 0.80], gloss: 0.3 });
  }
  for (let i = 0; i < 7; i++) r.cube([-13.2 + i * 4.4, 0.012, 10.2], [2.1, 0.016, 0.13], { color: [0.86, 0.72, 0.22], gloss: 0.35 });
  // pedestrian lane border strips framing the open plaza
  for (const sz of [6.1, 16.0]) {
    r.cube([0, 0.012, sz], [29.4, 0.016, 0.12], { color: [0.82, 0.82, 0.84], gloss: 0.3 });
  }
  // timber benches with steel frames
  const bench = (bx: number, bz: number, rot = 0) => {
    const along = (ox: number, oy: number, w: number, h: number, d: number, col: Vec3, gloss: number, off = 0) => {
      const c = Math.cos(rot), sn = Math.sin(rot);
      r.cube([bx + ox * c - off * sn, oy, bz + ox * sn + off * c], [w, h, d], { color: col, gloss, rot: [0, rot, 0] });
    };
    const wood: Vec3 = [0.48, 0.30, 0.16]; const metal: Vec3 = [0.16, 0.18, 0.22];
    along(0, 0.48, 2.1, 0.08, 0.56, wood, 0.25);
    along(0, 0.86, 2.1, 0.34, 0.07, wood, 0.25, -0.28);
    for (const ox of [-0.88, 0.88]) { along(ox, 0.24, 0.09, 0.48, 0.52, metal, 0.6); along(ox, 0.72, 0.08, 0.5, 0.08, metal, 0.6, -0.27); }
    along(0, 0.32, 1.9, 0.07, 0.07, metal, 0.55, -0.02);
  };
  const planter = (px: number, pz: number, seed: number) => {
    r.cube([px, 0.32, pz], [2.5, 0.6, 1.25], { color: [0.48, 0.47, 0.45], gloss: 0.35, rim: 0.5 });
    r.cube([px, 0.635, pz], [2.32, 0.06, 1.07], { color: [0.17, 0.14, 0.10], gloss: 0.15 });
    r.capsule([px, 0.62, pz], [px, 2.25, pz], 0.12, { color: [0.31, 0.21, 0.12], gloss: 0.2 });
    const sw = Math.sin(t * 0.8 + seed) * 0.04;
    r.sphere([px + sw, 2.7, pz], [1.25, 1.1, 1.1], { color: [0.20, 0.60, 0.24], gloss: 0.15, rim: 0.6 });
    r.sphere([px + 0.62 + sw, 2.38, pz + 0.22], [0.8, 0.75, 0.8], { color: [0.28, 0.70, 0.27], gloss: 0.15, rim: 0.6 });
    r.sphere([px - 0.58 + sw, 2.95, pz - 0.16], [0.74, 0.68, 0.74], { color: [0.34, 0.76, 0.30], gloss: 0.15, rim: 0.6 });
    // small flowers
    for (let k = 0; k < 7; k++) r.sphere([px + Math.cos(k * 1.9 + seed) * (0.35 + (k % 3) * 0.25), 2.15 + (k % 3) * 0.22, pz + Math.sin(k * 2.3 + seed) * 0.42], 0.11, { color: k % 2 ? [0.96, 0.52, 0.68] : [0.98, 0.84, 0.34], matId: 0, gloss: 0.2 });
  };
  const lampPost = (lx: number, lz: number) => {
    r.cube([lx, 0.2, lz], [0.42, 0.4, 0.42], { color: [0.22, 0.24, 0.28], gloss: 0.4 });
    r.capsule([lx, 0.35, lz], [lx, 4.2, lz], 0.085, { color: [0.16, 0.18, 0.23], gloss: 0.75, rim: 0.8 });
    r.capsule([lx, 4.2, lz], [lx + (lx > 0 ? -0.7 : 0.7), 4.35, lz - 0.3], 0.07, { color: [0.16, 0.18, 0.23], gloss: 0.75 });
    r.sphere([lx + (lx > 0 ? -0.72 : 0.72), 4.28, lz - 0.3], [0.42, 0.2, 0.42], { color: [1.0, 0.86, 0.58], matId: 1, intensity: 0.75 });
  };
  planter(-9.4, 4.9, 1.1); planter(9.4, 4.9, 2.6); planter(-9.6, 14.2, 4.0); planter(9.6, 14.2, 5.3);
  bench(-6.6, 4.9, 0); bench(6.6, 4.9, 0); bench(-6.4, 14.2, Math.PI); bench(6.4, 14.2, Math.PI);
  for (const [lx, lz] of [[-13.6, 6.6], [13.6, 6.6], [-13.6, 12.6], [13.6, 12.6]] as [number, number][]) lampPost(lx, lz);
  // low bollards along the curb of the north lane
  for (let i = 0; i < 15; i++) {
    if (i === 7) continue;
    const bx = -14 + i * 2.0;
    r.capsule([bx, 0.02, 15.6], [bx, 0.62, 15.6], 0.09, { color: [0.26, 0.28, 0.33], gloss: 0.55 });
    r.sphere([bx, 0.66, 15.6], 0.19, { color: [0.92, 0.88, 0.70], gloss: 0.4 });
  }
  // central fountain / light sculpture behind the roam start point
  r.capsule([-11.6, 0.02, 9.4], [-11.6, 0.5, 9.4], 1.5, { color: [0.52, 0.52, 0.55], gloss: 0.4, rim: 0.6 });
  r.capsule([-11.6, 0.5, 9.4], [-11.6, 0.62, 9.4], 1.3, { color: [0.10, 0.34, 0.48], gloss: 0.95, rim: 1.0 });
  r.cube([-11.6, 1.2, 9.4], [0.5, 1.5, 0.5], { color: [0.42, 0.44, 0.48], gloss: 0.55 });
  const glow = 0.8 + 0.2 * Math.sin(t * 2.2);
  r.sphere([-11.6, 2.4, 9.4], 0.95, { color: [0.42, 0.85, 1.15], matId: 1, intensity: 0.9 * glow });
  for (let k = 0; k < 3; k++) {
    const a = t * 0.5 + k * 2.094;
    r.sphere([-11.6 + Math.cos(a) * 0.72, 2.4 + Math.sin(t * 1.7 + k) * 0.16, 9.4 + Math.sin(a) * 0.72], 0.24, { color: k === 0 ? [1.1, 0.5, 1.5] : [0.45, 0.95, 1.6], matId: 1, intensity: 1.1 });
  }
  // north shopfront dressing: awnings, glass doors and signs along the z=17 facade wall
  for (let k = 0; k < 8; k++) {
    const sx = -42 + k * 12;
    const col: Vec3 = k % 3 === 0 ? [0.86, 0.30, 0.26] : k % 3 === 1 ? [0.14, 0.46, 0.70] : [0.92, 0.62, 0.16];
    r.cube([sx, 3.0, 16.55], [8.2, 0.16, 1.0], { color: col, gloss: 0.35 });
    r.cube([sx, 1.45, 16.96], [6.6, 2.5, 0.1], { color: [0.07, 0.12, 0.22], gloss: 0.95, rim: 1.0 });
    for (const ox of [-2.2, 0, 2.2]) r.cube([sx + ox, 1.45, 16.9], [0.12, 2.5, 0.12], { color: [0.86, 0.85, 0.82], gloss: 0.45 });
    r.cube([sx, 4.4, 16.94], [6.0, 1.1, 0.14], { color: [0.05, 0.06, 0.10], gloss: 0.5, rim: 0.7 });
    r.cube([sx, 4.4, 16.84], [4.4, 0.28, 0.06], { color: k % 2 ? [2.4, 0.55, 1.2] : [0.4, 2.2, 2.8], matId: 1, intensity: 1.0 });
  }

  // ---------- breakable props ----------
  for (let i = 0; i < props.length; i++) if (alive[i]) drawProp(r, props[i], t);

  // ---------- physics debris chunks ----------
  for (const d of debris) {
    const fade = Math.min(1, d.life / 0.8);
    const s = fade < 1 ? 0.4 + 0.6 * fade : 1;
    r.cube([d.x, d.y, d.z], [d.sx * s, d.sy * s, d.sz * s], { color: [d.r, d.g, d.b], gloss: 0.22, rim: 0.5, rot: [d.rx, d.ry, d.rz] });
  }
}
