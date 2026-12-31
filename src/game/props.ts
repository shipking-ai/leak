// Breakable street props for duels: layout, debris physics and smashing.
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
    for (let k = 0; k < 10; k++) spawnDebris(p.x + rr(-0.65, 0.65), 0.8 + rr(0, 1.5), p.z + rr(-0.5, 0.5), rr(0.16, 0.44), rr(0.12, 0.42), rr(0.16, 0.44), k % 4 === 0 ? [0.28, 0.18, 0.10] : (k % 2 ? [0.20, 0.40, 0.24] : [0.13, 0.30, 0.18]), force * d, dir);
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

/** Loose debris, drawn with the renderer's instanced boxes. */
export function drawDebris(r: RenderAPI) {
  for (const d of debris) {
    const k = Math.min(1, d.life / 0.6);
    r.cube([d.x, d.y, d.z], [d.sx * k, d.sy * k, d.sz * k], { color: [d.r, d.g, d.b], mat: 'wood', rot: [d.rx, d.ry, d.rz] });
  }
}
