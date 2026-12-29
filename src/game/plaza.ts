// Rain City plaza arena: wet stone slabs, neon storefronts, dark brick towers, breakable street
// props with physics debris. Geometry is instanced by the renderer's procedural PBR buckets, so the
// dense dressing costs only a few draw calls. All coordinates of breakable props match the old
// plaza so hit reactions, prop smashing and roam bounds behave exactly as before.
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

// ------------------------------------------------------------------ breakable prop visuals
function drawProp(r: RenderAPI, p: PropSpec, t: number) {
  if (p.kind === 'crate') {
    const s = 0.88, y = p.y + 0.45;
    // wet timber crate body with steel corner straps and diagonal brace
    r.cube([p.x, y, p.z], [s, s, s], { color: [0.54, 0.38, 0.24], mat: 'wood' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      r.cube([p.x + sx * 0.41, y, p.z + sz * 0.41], [0.085, s + 0.02, 0.085], { color: [0.36, 0.25, 0.16], mat: 'wood' });
      r.cube([p.x + sx * 0.42, y + 0.39, p.z + sz * 0.42], [0.11, 0.085, 0.11], { color: [0.34, 0.37, 0.42], mat: 'metal' });
      r.cube([p.x + sx * 0.42, y - 0.39, p.z + sz * 0.42], [0.11, 0.085, 0.11], { color: [0.34, 0.37, 0.42], mat: 'metal' });
    }
    for (const sy of [-1, 1]) {
      r.cube([p.x, y + sy * 0.39, p.z + 0.445], [s, 0.1, 0.028], { color: [0.4, 0.28, 0.18], mat: 'wood' });
      r.cube([p.x, y + sy * 0.39, p.z - 0.445], [s, 0.1, 0.028], { color: [0.4, 0.28, 0.18], mat: 'wood' });
    }
    r.cube([p.x, y, p.z + 0.452], [1.08, 0.09, 0.03], { color: [0.4, 0.28, 0.18], mat: 'wood', rot: [0, 0, 0.78] });
    r.cube([p.x, y, p.z - 0.452], [1.08, 0.09, 0.03], { color: [0.4, 0.28, 0.18], mat: 'wood', rot: [0, 0, -0.78] });
  } else if (p.kind === 'barrier') {
    // jersey-style traffic barrier: wet orange plastic body, reflective bands, rubber feet
    const y0 = p.y;
    r.cube([p.x, y0 + 0.2, p.z], [2.0, 0.34, 0.52], { color: p.color, mat: 'paint', gloss: 0.45 });
    r.cube([p.x, y0 + 0.62, p.z], [1.88, 0.5, 0.3], { color: p.color, mat: 'paint', gloss: 0.45 });
    r.cube([p.x, y0 + 0.9, p.z], [1.96, 0.1, 0.36], { color: [0.42, 0.44, 0.48], mat: 'rubber' });
    for (const ox of [-0.62, 0, 0.62]) {
      r.cube([p.x + ox, y0 + 0.64, p.z + 0.158], [0.3, 0.34, 0.022], { color: [0.86, 0.87, 0.9], mat: 'paint' });
    }
    for (const ox of [-0.82, 0.82]) r.cube([p.x + ox, y0 + 0.05, p.z], [0.34, 0.1, 0.62], { color: [0.1, 0.11, 0.13], mat: 'rubber' });
    // amber warning beacon on top
    r.sphere([p.x - 0.72, y0 + 0.99, p.z], [0.11, 0.08, 0.11], { color: [1.6, 0.55, 0.12], matId: 1, intensity: 0.7 + 0.35 * Math.sin(t * 3.0 + p.seed) });
  } else if (p.kind === 'car') {
    const y0 = p.y, c: Vec3 = [p.color[0] * 0.78, p.color[1] * 0.78, p.color[2] * 0.78];
    // lower body, wet clearcoat paint
    r.cube([p.x, y0 + 0.5, p.z], [3.26, 0.5, 1.56], { color: c, mat: 'paint', gloss: 0.8 });
    r.cube([p.x, y0 + 0.24, p.z], [3.4, 0.2, 1.62], { color: [0.08, 0.085, 0.1], mat: 'rubber' });
    r.cube([p.x + 0.04, y0 + 0.82, p.z], [3.06, 0.2, 1.46], { color: c, mat: 'paint', gloss: 0.8 });
    // cabin glass + roof
    r.cube([p.x - 0.16, y0 + 1.13, p.z], [1.72, 0.5, 1.34], { color: [0.035, 0.05, 0.08], mat: 'glass' });
    r.cube([p.x - 0.2, y0 + 1.42, p.z], [1.5, 0.1, 1.28], { color: c, mat: 'paint', gloss: 0.8 });
    for (const wx of [-1.02, 1.02]) for (const wz of [-0.74, 0.74]) {
      r.sphere([p.x + wx, y0 + 0.35, p.z + wz], [0.7, 0.7, 0.28], { color: [0.022, 0.024, 0.03], mat: 'rubber' });
      r.sphere([p.x + wx, y0 + 0.35, p.z + wz * 1.08], [0.36, 0.36, 0.1], { color: [0.5, 0.53, 0.59], mat: 'metal' });
    }
    // headlamps and tail lights (emissive lenses)
    for (const lz of [-0.5, 0.5]) {
      r.cube([p.x + 1.64, y0 + 0.62, p.z + lz], [0.05, 0.13, 0.3], { color: [1.8, 1.6, 1.25], matId: 1, intensity: 1.6 });
      r.cube([p.x - 1.64, y0 + 0.64, p.z + lz], [0.05, 0.11, 0.28], { color: [1.6, 0.12, 0.08], matId: 1, intensity: 1.2 });
    }
    // windscreen / rear glass panes
    r.cube([p.x + 0.72, y0 + 1.14, p.z], [0.06, 0.44, 1.22], { color: [0.04, 0.055, 0.085], mat: 'glass', rot: [0, 0, -0.35] });
    r.cube([p.x - 1.04, y0 + 1.14, p.z], [0.06, 0.44, 1.22], { color: [0.04, 0.055, 0.085], mat: 'glass', rot: [0, 0, 0.35] });
    r.cube([p.x + 1.56, y0 + 0.38, p.z], [0.14, 0.16, 1.58], { color: [0.1, 0.11, 0.13], mat: 'darkmetal' });
  } else if (p.kind === 'tree') {
    // street planter with dark rain-soaked foliage and warm fairy lights
    r.cube([p.x, p.y + 0.26, p.z], [1.42, 0.52, 1.2], { color: [0.5, 0.5, 0.54], mat: 'stone' });
    r.cube([p.x, p.y + 0.545, p.z], [1.28, 0.07, 1.06], { color: [0.24, 0.19, 0.15], mat: 'wood' });
    r.cube([p.x, p.y + 0.59, p.z], [1.16, 0.05, 0.94], { color: [0.07, 0.06, 0.05], mat: 'rubber' });
    r.capsule([p.x, p.y + 0.58, p.z], [p.x, p.y + 1.85, p.z], 0.12, { color: [0.36, 0.28, 0.21], mat: 'wood' });
    const sway = Math.sin(t * 0.9 + p.seed) * 0.045;
    const leafA: Vec3 = [0.3, 0.4, 0.25], leafB: Vec3 = [0.22, 0.31, 0.21];
    const blobs: [Vec3, Vec3][] = [
      [[0, 2.28, 0], [0.96, 0.8, 0.9]], [[0.52, 2.05, 0.2], [0.62, 0.6, 0.62]], [[-0.5, 2.14, -0.16], [0.66, 0.6, 0.64]],
      [[0.18, 2.62, 0.3], [0.58, 0.52, 0.6]], [[-0.28, 2.56, -0.3], [0.56, 0.52, 0.58]], [[0.62, 2.5, -0.28], [0.46, 0.44, 0.48]],
      [[-0.62, 2.0, 0.32], [0.44, 0.42, 0.44]], [[0.05, 2.1, 0.56], [0.48, 0.44, 0.46]],
    ];
    blobs.forEach(([o, s], i) => r.sphere([p.x + o[0] + sway * (0.6 + i * 0.16), p.y + o[1], p.z + o[2]], s, { color: i % 2 ? leafA : leafB, mat: 'leaf' }));
    for (let k = 0; k < 7; k++) {
      const a = p.seed + k * 1.7;
      r.sphere([p.x + Math.cos(a) * (0.35 + 0.1 * (k % 3)) + sway, p.y + 1.95 + (k % 4) * 0.24, p.z + Math.sin(a) * 0.4], 0.055, { color: [1.9, 1.25, 0.55], matId: 1, intensity: 1.3 + 0.35 * Math.sin(t * 2.2 + k + p.seed) });
    }
  } else if (p.kind === 'lamp') {
    // cast-iron street lamp with a glowing warm lantern
    r.cube([p.x, p.y + 0.2, p.z], [0.52, 0.4, 0.52], { color: [0.3, 0.32, 0.36], mat: 'darkmetal' });
    r.capsule([p.x, p.y + 0.36, p.z], [p.x, p.y + 3.86, p.z], 0.075, { color: [0.26, 0.29, 0.34], mat: 'darkmetal' });
    for (const by of [0.9, 1.7]) r.cube([p.x, p.y + by, p.z], [0.17, 0.08, 0.17], { color: [0.3, 0.32, 0.36], mat: 'darkmetal' });
    r.cube([p.x, p.y + 3.9, p.z + 0.42], [0.1, 0.09, 0.95], { color: [0.24, 0.27, 0.32], mat: 'darkmetal' });
    r.cube([p.x, p.y + 3.76, p.z + 0.82], [0.38, 0.1, 0.5], { color: [0.2, 0.23, 0.28], mat: 'darkmetal' });
    const fl = 0.88 + 0.12 * Math.sin(t * 2.1 + p.seed);
    r.cube([p.x, p.y + 3.66, p.z + 0.82], [0.3, 0.14, 0.4], { color: [1.65, 1.1, 0.52], matId: 1, intensity: 1.7 * fl });
    r.sphere([p.x, p.y + 3.62, p.z + 0.82], [0.42, 0.14, 0.5], { color: [1.6, 1.0, 0.45], matId: 1, intensity: 0.3 * fl });
  } else {
    // stone bollard pillar with metal cap and neon inlay
    r.cube([p.x, p.y + 1.42, p.z], [0.72, 2.84, 0.72], { color: [0.5, 0.52, 0.56], mat: 'stone' });
    r.cube([p.x, p.y + 0.13, p.z], [0.94, 0.26, 0.94], { color: [0.4, 0.42, 0.46], mat: 'stone' });
    r.cube([p.x, p.y + 2.86, p.z], [0.88, 0.14, 0.88], { color: [0.32, 0.35, 0.4], mat: 'darkmetal' });
    r.sphere([p.x, p.y + 3.0, p.z], [0.36, 0.12, 0.36], { color: [0.22, 0.24, 0.28], mat: 'darkmetal' });
    r.cube([p.x, p.y + 1.6, p.z + 0.37], [0.07, 1.1, 0.02], { color: [0.15, 0.75, 1.25], matId: 1, intensity: 1.4 });
  }
}

// ------------------------------------------------------------------ small local helpers
const F = (v: number): Vec3 => [v, v, v];

function windowRow(r: RenderAPI, x0: number, x1: number, cols: number, y: number, z: number, warm: boolean, seed: number, w = 1.05, h = 1.22) {
  for (let i = 0; i < cols; i++) {
    const wx = x0 + ((i + 0.5) / cols) * (x1 - x0);
    const hsh = ((Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1 + 1) % 1;
    const lit = hsh > 0.44;
    // stone surround, glass, sill, mullions
    r.cube([wx, y, z - 0.02], [w + 0.2, h + 0.22, 0.14], { color: [0.4, 0.42, 0.46], mat: 'concrete' });
    r.cube([wx, y, z + 0.055], [w, h, 0.06], lit
      ? { color: warm ? [1.22, 0.8, 0.45] : [0.48, 0.76, 1.12], matId: 1, intensity: 0.62 + hsh * 0.5 }
      : { color: [0.16, 0.2, 0.27], mat: 'glass' });
    r.cube([wx, y, z + 0.085], [0.055, h, 0.03], { color: [0.14, 0.16, 0.2], mat: 'darkmetal' });
    r.cube([wx, y + 0.08, z + 0.085], [w, 0.045, 0.03], { color: [0.14, 0.16, 0.2], mat: 'darkmetal' });
    r.cube([wx, y - h / 2 - 0.14, z + 0.11], [w + 0.32, 0.1, 0.3], { color: [0.48, 0.5, 0.54], mat: 'stone' });
    if (hsh > 0.8) r.cube([wx + 0.1, y - h / 2 - 0.36, z + 0.18], [0.56, 0.34, 0.28], { color: [0.34, 0.37, 0.42], mat: 'darkmetal' });
  }
}

function bladeSign(r: RenderAPI, x: number, y: number, z: number, w: number, h: number, colA: Vec3, colB: Vec3, flipped = false) {
  r.cube([x, y, z - 0.16], [w, h, 0.18], { color: [0.12, 0.14, 0.18], mat: 'darkmetal' });
  r.cube([x, y, z - 0.06], [w + 0.08, 0.06, 0.06], { color: [0.3, 0.33, 0.38], mat: 'metal' });
  const glyphs = Math.max(2, Math.floor(h / 1.35));
  for (let g = 0; g < glyphs; g++) {
    const gy = y + h * 0.5 - 0.72 - g * ((h - 1.1) / Math.max(1, glyphs - 1 || 1));
    const col = g % 2 === 0 ? colA : colB;
    const s = flipped ? -1 : 1;
    r.cube([x, gy, z + 0.04], [0.12, 0.82, 0.05], { color: col, matId: 1, intensity: 2.2 });
    r.cube([x - 0.2 * s, gy + 0.26, z + 0.04], [0.42, 0.11, 0.05], { color: col, matId: 1, intensity: 2.2 });
    r.cube([x + 0.19 * s, gy - 0.2, z + 0.04], [0.34, 0.11, 0.05], { color: col, matId: 1, intensity: 2.2 });
    r.cube([x + 0.21 * s, gy + 0.08, z + 0.04], [0.1, 0.3, 0.05], { color: col, matId: 1, intensity: 2.2 });
    r.cube([x - 0.19 * s, gy - 0.06, z + 0.04], [0.1, 0.36, 0.05], { color: col, matId: 1, intensity: 2.2 });
  }
  r.cube([x, y + h * 0.5 + 0.04, z - 0.05], [w + 0.14, 0.08, 0.3], { color: [0.28, 0.31, 0.36], mat: 'darkmetal' });
}

function glassShop(r: RenderAPI, x0: number, x1: number, y0: number, y1: number, z: number, warm: boolean, glow: number, bays: number, seed: number) {
  const w = x1 - x0, h = y1 - y0, cy = (y0 + y1) / 2, cx = (x0 + x1) / 2;
  r.cube([cx, cy, z - 0.05], [w + 0.34, h + 0.3, 0.16], { color: [0.26, 0.29, 0.34], mat: 'darkmetal' });
  // interior light panels, dark silhouettes below, transom glass at the top
  const bayW = w / bays;
  for (let i = 0; i < bays; i++) {
    const bx = x0 + (i + 0.5) * bayW;
    const hsh = ((Math.sin((i + 3) * 7.13 + seed * 3.7) * 9319.7) % 1 + 1) % 1;
    const col: Vec3 = warm ? [0.72 + 0.2 * hsh, 0.34 + 0.11 * hsh, 0.12 + 0.06 * hsh] : [0.12 + 0.07 * hsh, 0.28 + 0.1 * hsh, 0.46 + 0.12 * hsh];
    // back wall of the shop interior, framed by dark display base and transom glass
    r.cube([bx, y0 + h * 0.5, z + 0.02], [bayW - 0.14, h * 0.56, 0.05], { color: col, matId: 1, intensity: glow * 0.44 + hsh * 0.08 });
    r.cube([bx, y0 + h * 0.11, z + 0.05], [bayW - 0.2, h * 0.22, 0.05], { color: [0.07, 0.06, 0.07], mat: 'darkmetal' });
    r.cube([bx, y1 - h * 0.1, z + 0.04], [bayW - 0.14, h * 0.2, 0.05], { color: [0.05, 0.075, 0.11], mat: 'glass' });
    // warm strip-light / sign inside each bay
    r.cube([bx, y0 + h * 0.77, z + 0.064], [bayW * 0.62, 0.05, 0.03], { color: warm ? [1.8, 1.22, 0.66] : [0.65, 1.25, 1.75], matId: 1, intensity: 1.5 });
    // shelves, bottles and interior silhouettes
    for (let k = 0; k < 3; k++) r.cube([bx - bayW * 0.3 + k * bayW * 0.3, y0 + h * 0.43, z + 0.075], [bayW * 0.12, h * 0.36, 0.03], { color: [0.1, 0.08, 0.07], mat: 'wood' });
    r.cube([bx + bayW * 0.16, y0 + h * 0.3, z + 0.07], [bayW * 0.22, 0.09, 0.04], { color: warm ? [1.25, 0.85, 0.5] : [0.5, 0.95, 1.3], matId: 1, intensity: 1.1 });
  }
  // mullions
  for (let i = 0; i <= bays; i++) r.cube([x0 + i * bayW, cy, z + 0.08], [0.09, h + 0.06, 0.1], { color: [0.2, 0.23, 0.28], mat: 'darkmetal' });
  r.cube([cx, y1 - h * 0.18, z + 0.08], [w + 0.08, 0.07, 0.1], { color: [0.2, 0.23, 0.28], mat: 'darkmetal' });
  r.cube([cx, y0 - 0.08, z + 0.14], [w + 0.42, 0.16, 0.4], { color: [0.36, 0.38, 0.43], mat: 'stone' });
}

export function buildPlaza(r: RenderAPI, a: { time: number; lightning: number }) {
  if (!layoutBuilt) buildLayout();
  const t = a.time;

  // ============================================================ GROUND DRESSING
  // raised pavements, wet curbs, steel drain grates
  r.cube([0, 0.085, -5.95], [36, 0.17, 3.35], { color: [0.32, 0.34, 0.39], mat: 'concrete' });
  r.cube([0, 0.11, -4.24], [36, 0.22, 0.18], { color: [0.4, 0.42, 0.47], mat: 'stone' });
  for (const sx of [-1, 1]) {
    r.cube([sx * 14.7, 0.065, 1.6], [3.2, 0.13, 22.5], { color: [0.3, 0.32, 0.37], mat: 'concrete' });
    r.cube([sx * 13.06, 0.09, 1.6], [0.18, 0.2, 22.5], { color: [0.4, 0.42, 0.47], mat: 'stone' });
    for (let k = 0; k < 8; k++) r.cube([sx * 13.55, 0.012, -3.6 + k * 1.9], [0.72, 0.02, 0.42], { color: [0.16, 0.18, 0.22], mat: 'darkmetal' });
  }
  for (const gx of [-4.4, 0.2, 4.9]) r.cube([gx, 0.014, -4.75], [0.9, 0.02, 0.44], { color: [0.16, 0.18, 0.22], mat: 'darkmetal' });
  // steel tram rails in the roam street
  for (const rz of [8.4, 9.86]) {
    r.cube([0, 0.012, rz], [30, 0.02, 0.09], { color: [0.5, 0.53, 0.58], mat: 'metal' });
  }
  for (let k = 0; k < 18; k++) r.cube([-14 + k * 1.65, 0.01, 9.13], [0.22, 0.03, 2.0], { color: [0.2, 0.16, 0.13], mat: 'wood' });

  // ============================================================ CENTRE STOREFRONT BLOCK (z ~ -10.4 .. -7.6)
  r.cube([-0.4, 6.2, -10.4], [13.4, 12.4, 5.6], { color: [0.64, 0.6, 0.68], mat: 'brick' });
  r.cube([-0.4, 3.42, -7.56], [13.62, 0.26, 0.16], { color: [0.52, 0.54, 0.6], mat: 'stone' });
  r.cube([-0.4, 6.86, -7.56], [13.62, 0.18, 0.14], { color: [0.46, 0.48, 0.54], mat: 'stone' });
  r.cube([-0.4, 12.5, -10.4], [13.9, 0.42, 6.0], { color: [0.4, 0.42, 0.48], mat: 'concrete' });
  r.cube([-0.4, 13.1, -10.4], [9.6, 0.8, 4.2], { color: [0.36, 0.38, 0.44], mat: 'concrete' });
  // corner pilasters
  for (const px of [-6.95, 6.15]) {
    r.cube([px, 1.72, -7.48], [0.44, 3.3, 0.32], { color: [0.5, 0.52, 0.58], mat: 'stone' });
    r.cube([px, 3.28, -7.4], [0.58, 0.22, 0.46], { color: [0.56, 0.58, 0.64], mat: 'stone' });
  }
  // warm shop glazing (5 bays) + central glass door with a cyan OPEN strip
  glassShop(r, -6.45, 5.65, 0.32, 2.95, -7.52, true, 0.52, 5, 2.4);
  r.cube([0.2, 1.2, -7.42], [0.86, 2.1, 0.08], { color: [0.05, 0.08, 0.12], mat: 'glass' });
  r.cube([0.2, 2.38, -7.36], [0.78, 0.06, 0.05], { color: [0.2, 1.35, 1.9], matId: 1, intensity: 2.2 });
  r.cube([0.2, 2.13, -7.36], [0.34, 0.2, 0.05], { color: [1.0, 0.5, 0.2], matId: 1, intensity: 0.6 });
  // dark-red canvas awning with a warm under-strip
  r.cube([-0.4, 3.22, -6.9], [12.3, 0.07, 1.55], { color: [0.34, 0.075, 0.09], mat: 'paint', rot: [-0.16, 0, 0] });
  r.cube([-0.4, 3.08, -6.17], [12.3, 0.22, 0.07], { color: [0.3, 0.065, 0.08], mat: 'paint' });
  for (let i = 0; i < 13; i++) r.cube([-6.5 + i * 1.0, 3.34, -6.88], [0.14, 0.09, 1.5], { color: [0.7, 0.62, 0.52], mat: 'paint', rot: [-0.16, 0, 0] });
  r.cube([-0.4, 3.16, -6.62], [11.9, 0.03, 0.06], { color: [1.7, 0.95, 0.46], matId: 1, intensity: 0.9 });
  for (let i = 0; i < 8; i++) r.sphere([-5.6 + i * 1.6, 3.05, -6.6], 0.075, { color: [2.0, 1.2, 0.58], matId: 1, intensity: 1.5 + 0.15 * Math.sin(t * 2 + i) });

  // hero LEAK neon sign on a dark steel board
  const sgY = 5.42, sgZ = -7.4;
  r.cube([-0.4, sgY, sgZ - 0.2], [9.7, 2.46, 0.26], { color: [0.11, 0.13, 0.18], mat: 'darkmetal' });
  r.cube([-0.4, sgY + 1.24, sgZ - 0.12], [9.86, 0.1, 0.34], { color: [0.32, 0.35, 0.4], mat: 'metal' });
  r.cube([-0.4, sgY - 1.24, sgZ - 0.12], [9.86, 0.1, 0.34], { color: [0.32, 0.35, 0.4], mat: 'metal' });
  for (const sx of [-4.4, 3.6]) r.cube([-0.4 + sx, sgY + 0.7, sgZ - 0.28], [0.08, 1.0, 0.1], { color: [0.22, 0.24, 0.28], mat: 'darkmetal' });
  const pink: Vec3 = [1.85, 0.2, 0.82], cyan: Vec3 = [0.18, 1.12, 1.85], pale: Vec3 = [1.35, 1.18, 1.55];
  const bar = (x: number, y: number, w: number, h: number, col: Vec3, rotZ = 0, z = sgZ) => {
    r.cube([x, y, z], [w, h, 0.07], { color: col, matId: 1, intensity: 2.3, rot: [0, 0, rotZ] });
    r.cube([x, y, z - 0.07], [w + 0.07, h + 0.07, 0.05], { color: col, matId: 1, intensity: 0.42, rot: [0, 0, rotZ] });
  };
  const ox = -0.4;
  bar(ox - 3.45, sgY, 0.34, 1.55, pink); bar(ox - 2.85, sgY - 0.62, 1.1, 0.32, pink);
  bar(ox - 1.55, sgY, 0.34, 1.55, pale); bar(ox - 1.0, sgY + 0.63, 0.95, 0.32, pale); bar(ox - 1.06, sgY, 0.78, 0.3, pale); bar(ox - 1.0, sgY - 0.63, 0.95, 0.32, pale);
  bar(ox + 0.15, sgY, 0.36, 1.55, cyan); bar(ox + 1.35, sgY, 0.36, 1.55, cyan); bar(ox + 0.75, sgY + 0.63, 1.5, 0.34, cyan); bar(ox + 0.75, sgY - 0.08, 1.26, 0.3, cyan);
  bar(ox + 2.25, sgY, 0.34, 1.55, pink); bar(ox + 2.86, sgY + 0.42, 0.34, 1.02, pink, -0.62); bar(ox + 2.86, sgY - 0.42, 0.34, 1.02, pink, 0.62);
  r.cube([ox, sgY - 1.08, sgZ], [8.8, 0.1, 0.06], { color: [1.5, 1.1, 1.8], matId: 1, intensity: 1.3 });
  // neon border tubes
  r.cube([-0.4, sgY + 1.09, sgZ + 0.02], [9.1, 0.035, 0.04], { color: [0.22, 1.2, 1.9], matId: 1, intensity: 1.1 });
  r.cube([-0.4, sgY - 1.09, sgZ + 0.02], [9.1, 0.035, 0.04], { color: [1.7, 0.22, 1.05], matId: 1, intensity: 1.1 });

  // upper storeys: tall rain-streaked windows with warm/cool lit rooms
  windowRow(r, -6.3, 5.5, 6, 8.25, -7.58, true, 1.3, 1.18, 1.42);
  windowRow(r, -6.3, 5.5, 6, 10.5, -7.58, true, 4.1, 1.18, 1.42);
  // fire escape along the right-hand windows
  for (const fy of [7.5, 9.7]) {
    r.cube([4.7, fy - 0.7, -7.12], [2.6, 0.07, 0.82], { color: [0.2, 0.22, 0.27], mat: 'darkmetal' });
    r.capsule([3.42, fy - 0.18, -6.74], [5.98, fy - 0.18, -6.74], 0.03, { color: [0.22, 0.24, 0.28], mat: 'metal' });
    r.capsule([3.42, fy + 0.1, -6.74], [5.98, fy + 0.1, -6.74], 0.022, { color: [0.22, 0.24, 0.28], mat: 'metal' });
    for (let k = 0; k < 7; k++) r.capsule([3.42 + k * 0.427, fy - 0.66, -6.74], [3.42 + k * 0.427, fy - 0.14, -6.74], 0.02, { color: [0.2, 0.22, 0.26], mat: 'metal' });
  }
  r.cube([5.25, 8.35, -7.05], [0.5, 2.3, 0.06], { color: [0.18, 0.2, 0.24], mat: 'darkmetal', rot: [0, 0, -0.3] });
  // drainpipes and wall conduit
  for (const px of [-6.86, 6.06]) {
    r.capsule([px, 0.25, -7.44], [px, 12.3, -7.44], 0.055, { color: [0.26, 0.29, 0.34], mat: 'darkmetal' });
    for (const by of [1.2, 3.9, 6.7, 9.4, 11.8]) r.cube([px, by, -7.46], [0.2, 0.09, 0.18], { color: [0.22, 0.24, 0.28], mat: 'darkmetal' });
  }
  r.capsule([2.85, 3.4, -7.45], [2.85, 7.5, -7.45], 0.04, { color: [0.22, 0.25, 0.3], mat: 'metal' });
  r.cube([2.0, 9.0, -7.35], [0.95, 0.62, 0.5], { color: [0.36, 0.39, 0.44], mat: 'darkmetal' });
  r.cube([2.0, 9.0, -7.09], [0.62, 0.05, 0.04], { color: [0.16, 0.18, 0.22], mat: 'metal' });
  // roof silhouette: AC boxes, tank and mast
  r.cube([2.8, 13.75, -9.9], [2.2, 1.2, 1.8], { color: [0.34, 0.37, 0.42], mat: 'darkmetal' });
  r.cube([-3.6, 13.95, -10.2], [2.4, 1.6, 2.2], { color: [0.32, 0.34, 0.4], mat: 'darkmetal' });
  r.capsule([-4.6, 14.9, -10.2], [1.0, 14.9, -10.2], 0.7, { color: [0.3, 0.32, 0.38], mat: 'metal' });
  r.capsule([-0.4, 13.6, -9.6], [-0.4, 18.6, -9.6], 0.07, { color: [0.24, 0.26, 0.3], mat: 'darkmetal' });
  r.sphere([-0.4, 18.66, -9.6], 0.16, { color: [2.2, 0.2, 0.14], matId: 1, intensity: 1.8 + 0.8 * Math.sin(t * 2.0) });

  // ============================================================ FLANKING TOWERS
  // left: blue-grey brick, cyan shop + blade sign
  r.cube([-12.8, 8.2, -9.8], [8.6, 16.0, 5.8], { color: [0.52, 0.56, 0.64], mat: 'brick' });
  r.cube([-12.8, 16.3, -9.8], [9.1, 0.42, 6.2], { color: [0.42, 0.44, 0.5], mat: 'concrete' });
  r.cube([-12.8, 3.3, -6.9], [8.9, 0.22, 0.18], { color: [0.48, 0.5, 0.56], mat: 'stone' });
  glassShop(r, -16.2, -9.4, 0.34, 2.9, -6.86, false, 0.55, 3, 5.1);
  r.cube([-12.8, 3.22, -6.22], [7.9, 0.07, 1.35], { color: [0.06, 0.25, 0.36], mat: 'paint', rot: [-0.15, 0, 0] });
  r.cube([-12.8, 3.06, -5.6], [7.9, 0.2, 0.07], { color: [0.055, 0.22, 0.32], mat: 'paint' });
  r.cube([-12.8, 3.15, -6.05], [7.5, 0.03, 0.05], { color: [0.45, 1.5, 2.0], matId: 1, intensity: 1.7 });
  windowRow(r, -16.4, -9.2, 4, 5.0, -6.9, false, 2.2, 1.02, 1.22);
  windowRow(r, -16.4, -9.2, 4, 7.25, -6.9, false, 7.4, 1.02, 1.22);
  windowRow(r, -16.4, -9.2, 4, 9.5, -6.9, true, 3.9, 1.02, 1.22);
  windowRow(r, -16.4, -9.2, 4, 11.75, -6.9, true, 9.2, 1.02, 1.22);
  bladeSign(r, -9.12, 8.3, -6.6, 0.92, 4.9, cyan, pale);
  for (const py of [5.4, 8.4]) r.capsule([-8.6, py, -6.55], [-8.88, py, -6.62], 0.045, { color: [0.22, 0.25, 0.3], mat: 'darkmetal' });

  // right: warm umber brick, amber-orange shop + pink blade sign
  r.cube([13.0, 7.4, -9.9], [8.6, 14.4, 5.8], { color: [0.68, 0.55, 0.48], mat: 'brick' });
  r.cube([13.0, 14.7, -9.9], [9.1, 0.42, 6.2], { color: [0.42, 0.44, 0.5], mat: 'concrete' });
  r.cube([13.0, 3.3, -7.0], [8.9, 0.22, 0.18], { color: [0.48, 0.5, 0.56], mat: 'stone' });
  glassShop(r, 9.6, 16.4, 0.34, 2.9, -6.96, true, 0.58, 3, 8.6);
  r.cube([13.0, 3.22, -6.32], [7.9, 0.07, 1.35], { color: [0.4, 0.13, 0.06], mat: 'paint', rot: [-0.15, 0, 0] });
  r.cube([13.0, 3.06, -5.7], [7.9, 0.2, 0.07], { color: [0.36, 0.11, 0.05], mat: 'paint' });
  r.cube([13.0, 3.15, -6.15], [7.5, 0.03, 0.05], { color: [1.8, 0.85, 0.36], matId: 1, intensity: 1.9 });
  windowRow(r, 9.6, 16.4, 4, 5.0, -7.0, true, 1.9, 1.02, 1.22);
  windowRow(r, 9.6, 16.4, 4, 7.25, -7.0, true, 5.5, 1.02, 1.22);
  windowRow(r, 9.6, 16.4, 4, 9.5, -7.0, false, 2.7, 1.02, 1.22);
  windowRow(r, 9.6, 16.4, 4, 11.75, -7.0, true, 6.1, 1.02, 1.22);
  bladeSign(r, 8.72, 9.2, -6.7, 0.96, 5.2, pink, [1.35, 0.72, 0.24], true);

  // ============================================================ ENCLOSING SIDE BUILDINGS + NORTH ROW
  r.cube([-19.5, 6.4, 1.2], [6.4, 12.8, 23], { color: [0.5, 0.54, 0.62], mat: 'brick' });
  r.cube([-19.5, 13.0, 1.2], [6.8, 0.4, 23.4], { color: [0.38, 0.4, 0.46], mat: 'concrete' });
  r.cube([19.8, 7.2, 1.2], [6.4, 14.4, 23], { color: [0.6, 0.52, 0.48], mat: 'brick' });
  r.cube([19.8, 14.6, 1.2], [6.8, 0.4, 23.4], { color: [0.38, 0.4, 0.46], mat: 'concrete' });
  for (const sx of [-1, 1]) {
    const wx = sx * 16.38;
    for (let rrow = 0; rrow < 3; rrow++) for (let k = 0; k < 8; k++) {
      const z = -8.2 + k * 2.65, y = 5.1 + rrow * 2.4;
      const lit = Math.sin(k * 4.7 + rrow * 3.1 + sx) > 0.1;
      r.cube([wx - sx * 0.02, y, z], [0.12, 1.42, 1.18], { color: [0.36, 0.38, 0.44], mat: 'concrete' });
      r.cube([wx - sx * 0.1, y, z], [0.05, 1.16, 0.95], lit ? { color: k % 3 ? [1.1, 0.72, 0.4] : [0.42, 0.68, 1.0], matId: 1, intensity: 0.5 + 0.35 * Math.abs(Math.sin(k * 2.2 + rrow)) } : { color: [0.15, 0.19, 0.26], mat: 'glass' });
      r.cube([wx - sx * 0.11, y, z], [0.05, 1.16, 0.055], { color: [0.14, 0.16, 0.2], mat: 'darkmetal' });
    }
    // street-level shops under the side buildings
    for (let k = 0; k < 4; k++) {
      const z = -4.4 + k * 4.6;
      const glowCol: Vec3 = k % 2 ? [0.24, 0.5, 0.74] : [0.86, 0.52, 0.26];
      r.cube([wx - sx * 0.12, 1.5, z], [0.06, 2.2, 3.3], { color: glowCol, matId: 1, intensity: 0.45 + 0.14 * (k % 2) });
      for (const oz of [-1.7, 0, 1.7]) r.cube([wx - sx * 0.17, 1.5, z + oz], [0.07, 2.45, 0.12], { color: [0.2, 0.23, 0.28], mat: 'darkmetal' });
      r.cube([wx - sx * 0.7, 2.95, z], [1.4, 0.1, 3.4], { color: k % 2 ? [0.42, 0.13, 0.12] : [0.08, 0.24, 0.34], mat: 'paint', rot: [0, 0, sx * -0.14] });
      r.cube([wx - sx * 0.24, 4.25, z], [0.12, 0.72, 2.6], { color: [0.1, 0.12, 0.16], mat: 'darkmetal' });
      r.cube([wx - sx * 0.31, 4.25, z], [0.05, 0.26, 1.9], { color: k % 2 ? [1.6, 0.24, 0.95] : [0.22, 1.15, 1.8], matId: 1, intensity: 1.5 });
    }
  }
  // north row (behind the roam camera): dark facade wall with shopfronts
  r.cube([0, 9.0, 21.4], [72, 18, 6], { color: [0.62, 0.6, 0.66], mat: 'brick' });
  r.cube([0, 4.3, 18.24], [72, 0.3, 0.3], { color: [0.36, 0.38, 0.44], mat: 'stone' });
  for (let k = 0; k < 9; k++) {
    const sx = -44 + k * 11;
    const col: Vec3 = k % 3 === 0 ? [0.44, 0.1, 0.1] : k % 3 === 1 ? [0.06, 0.22, 0.34] : [0.42, 0.25, 0.06];
    const warm = k % 2 === 0;
    r.cube([sx, 1.55, 18.12], [7.4, 2.45, 0.1], { color: warm ? [0.86, 0.52, 0.26] : [0.24, 0.48, 0.7], matId: 1, intensity: 0.52 });
    for (const ox of [-2.45, -0.82, 0.82, 2.45]) r.cube([sx + ox, 1.55, 18.04], [0.14, 2.6, 0.12], { color: [0.16, 0.18, 0.22], mat: 'darkmetal' });
    r.cube([sx, 3.0, 17.55], [8.2, 0.1, 1.15], { color: col, mat: 'paint', rot: [0.16, 0, 0] });
    r.cube([sx, 4.5, 18.02], [6.2, 1.1, 0.16], { color: [0.11, 0.13, 0.17], mat: 'darkmetal' });
    r.cube([sx, 4.5, 17.92], [4.6, 0.26, 0.06], { color: k % 2 ? [1.7, 0.26, 0.8] : [0.22, 1.25, 1.85], matId: 1, intensity: 1.6 });
    windowRow(r, sx - 4.2, sx + 4.2, 3, 7.0, 18.34, warm, k * 1.7 + 0.6, 1.3, 1.5);
    windowRow(r, sx - 4.2, sx + 4.2, 3, 9.8, 18.34, !warm, k * 2.3 + 1.6, 1.3, 1.5);
    windowRow(r, sx - 4.2, sx + 4.2, 3, 12.6, 18.34, warm, k * 3.1 + 2.6, 1.3, 1.5);
  }

  // ============================================================ FAR SKYLINE (lit towers, beacons, neon strips)
  let seed = 9917;
  const rnd2 = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const towers: { x: number; z: number; w: number; h: number; d: number; tone: number }[] = [];
  towers.push({ x: -0.4, z: -19.5, w: 12.5, h: 17.5, d: 6, tone: 0.4 });
  towers.push({ x: -20.5, z: -24, w: 7.6, h: 26, d: 7, tone: 0.3 });
  towers.push({ x: 21.0, z: -25.5, w: 7.2, h: 22, d: 7, tone: 0.5 });
  towers.push({ x: -31, z: -21, w: 6.4, h: 21, d: 6, tone: 0.2 });
  towers.push({ x: 32.5, z: -22, w: 6.6, h: 22, d: 6, tone: 0.3 });
  towers.push({ x: -43, z: -33, w: 8.6, h: 32, d: 7, tone: 0.2 });
  towers.push({ x: 45, z: -35, w: 8.2, h: 28, d: 7, tone: 0.5 });
  for (let i = 0; i < 20; i++) {
    const x = (rnd2() * 2 - 1) * 58;
    if (Math.abs(x) < 7) continue;
    towers.push({ x, z: -34 - rnd2() * 26, w: 4.2 + rnd2() * 4.6, h: 15 + rnd2() * 16, d: 5 + rnd2() * 4, tone: rnd2() });
  }
  // towers behind the camera / past the north row so orbits and reflections keep a city wall
  towers.push({ x: -22, z: 27, w: 8.5, h: 24, d: 7, tone: 0.3 });
  towers.push({ x: 23, z: 29, w: 9.5, h: 28, d: 7, tone: 0.5 });
  towers.push({ x: 2, z: 34, w: 10, h: 30, d: 7, tone: 0.4 });
  towers.push({ x: -45, z: 8, w: 8, h: 26, d: 22, tone: 0.25 });
  towers.push({ x: 46, z: 8, w: 8, h: 24, d: 22, tone: 0.45 });
  for (const tw of towers) {
    const baseY = -0.4;
    r.cube([tw.x, tw.h / 2 + baseY, tw.z], [tw.w, tw.h, tw.d], { color: F(0.5), emissive: [1, 1, 1], matId: 3, seed: tw.x * 1.3 + tw.z });
    // parapet + rooftop crown
    r.cube([tw.x, tw.h + baseY + 0.12, tw.z], [tw.w + 0.3, 0.26, tw.d + 0.3], { color: [0.2, 0.22, 0.27], mat: 'concrete' });
    if (tw.tone > 0.33) {
      const ch = 0.8 + tw.tone * 1.7;
      r.cube([tw.x + tw.w * 0.12, tw.h + baseY + 0.25 + ch / 2, tw.z], [tw.w * 0.42, ch, tw.d * 0.5], { color: [0.22, 0.24, 0.29], mat: 'darkmetal' });
      r.capsule([tw.x - tw.w * 0.28, tw.h + baseY + 0.2, tw.z], [tw.x - tw.w * 0.28, tw.h + baseY + 2.6 + tw.tone * 3.4, tw.z], 0.075, { color: [0.18, 0.2, 0.24], mat: 'darkmetal' });
      const b = 0.55 + 0.45 * Math.sin(t * 2.0 + tw.x * 0.7);
      r.sphere([tw.x - tw.w * 0.28, tw.h + baseY + 2.66 + tw.tone * 3.4, tw.z], 0.24, { color: [2.2, 0.18, 0.12], matId: 1, intensity: 2.2 * b });
    }
    if (tw.z < -15 && tw.tone > 0.45) {
      const cx = tw.x + tw.w / 2 - 0.15;
      const col: Vec3 = tw.tone > 0.7 ? [1.75, 0.24, 0.95] : [0.2, 1.2, 1.85];
      r.cube([cx, tw.h * 0.55, tw.z + tw.d / 2 + 0.06], [0.18, tw.h * 0.46, 0.08], { color: col, matId: 1, intensity: 1.5 });
      r.cube([tw.x, tw.h * 0.72, tw.z + tw.d / 2 + 0.05], [tw.w * 0.72, 0.12, 0.07], { color: col, matId: 1, intensity: 1.2 });
    }
  }
  // low glimmer buildings behind camera and to the sides
  for (let i = 0; i < 6; i++) {
    const x = -50 + i * 19 + (i % 2 ? 3 : 0);
    r.cube([x, 4.2, 29 + (i % 3) * 3], [11, 8.4 + (i % 3) * 2.2, 6], { color: F(0.4), emissive: [1, 1, 1], matId: 3, seed: 40 + i * 3.3 });
  }

  // ============================================================ OVERHEAD: festoon lights, sagging cables
  for (let i = 0; i < 12; i++) {
    const u = i / 11, x = -14.5 + u * 29, sag = Math.sin(u * Math.PI) * 0.9;
    if (i > 0) {
      const xu = -14.5 + ((i - 1) / 11) * 29, su = Math.sin(((i - 1) / 11) * Math.PI) * 0.9;
      r.capsule([xu, 7.5 - su, -6.2], [x, 7.5 - sag, -6.2], 0.022, { color: [0.12, 0.13, 0.16], mat: 'rubber' });
    }
    const c: Vec3 = i % 3 === 0 ? [2.3, 0.85, 1.55] : i % 3 === 1 ? [0.8, 1.75, 2.2] : [2.3, 1.65, 0.85];
    r.sphere([x, 7.34 - sag, -6.2], 0.13, { color: c, matId: 1, intensity: 2.2 + 0.35 * Math.sin(t * 2.2 + i * 1.3) });
  }
  for (const [x0, y0, z0, x1, y1, z1] of [[-8.6, 11.4, -6.6, 8.7, 11.8, -6.7], [-13, 13.2, -6.8, 13.4, 12.6, -6.9]] as [number, number, number, number, number, number][]) {
    const mid: Vec3 = [(x0 + x1) / 2, (y0 + y1) / 2 - 0.9, (z0 + z1) / 2];
    r.capsule([x0, y0, z0], mid, 0.028, { color: [0.08, 0.09, 0.11], mat: 'rubber' });
    r.capsule(mid, [x1, y1, z1], 0.028, { color: [0.08, 0.09, 0.11], mat: 'rubber' });
  }

  // ============================================================ ROAM DISTRICT DRESSING (z 4.5 .. 17)
  // zebra crossing + lane paint
  for (let i = 0; i < 13; i++) r.cube([-12.2 + i * 2.03, 0.012, 14.2], [0.64, 0.016, 2.2], { color: [0.72, 0.74, 0.78], mat: 'paint' });
  for (let i = 0; i < 7; i++) r.cube([-13.4 + i * 4.45, 0.012, 11.2], [2.15, 0.016, 0.13], { color: [0.8, 0.62, 0.16], mat: 'paint' });
  for (const sz of [6.0, 16.6]) r.cube([0, 0.012, sz], [29.6, 0.016, 0.12], { color: [0.62, 0.64, 0.68], mat: 'paint' });
  // planters with dark rain-soaked shrubs and stone rims
  const planter = (px: number, pz: number, sd: number) => {
    r.cube([px, 0.3, pz], [2.6, 0.6, 1.3], { color: [0.52, 0.54, 0.58], mat: 'stone' });
    r.cube([px, 0.62, pz], [2.42, 0.07, 1.12], { color: [0.2, 0.16, 0.12], mat: 'wood' });
    r.cube([px, 0.66, pz], [2.2, 0.05, 0.9], { color: [0.06, 0.055, 0.05], mat: 'rubber' });
    r.capsule([px, 0.64, pz], [px, 2.15, pz], 0.11, { color: [0.34, 0.27, 0.2], mat: 'wood' });
    const sw = Math.sin(t * 0.8 + sd) * 0.04;
    r.sphere([px + sw, 2.65, pz], [1.3, 1.12, 1.12], { color: [0.3, 0.4, 0.28], mat: 'leaf' });
    r.sphere([px + 0.62 + sw, 2.34, pz + 0.22], [0.82, 0.78, 0.8], { color: [0.36, 0.46, 0.3], mat: 'leaf' });
    r.sphere([px - 0.58 + sw, 2.9, pz - 0.16], [0.78, 0.7, 0.76], { color: [0.34, 0.44, 0.3], mat: 'leaf' });
    for (let k = 0; k < 6; k++) r.sphere([px + Math.cos(k * 1.9 + sd) * (0.35 + (k % 3) * 0.25) + sw, 2.06 + (k % 3) * 0.24, pz + Math.sin(k * 2.3 + sd) * 0.42], 0.07, { color: k % 2 ? [2.0, 1.2, 0.55] : [1.7, 0.9, 1.4], matId: 1, intensity: 1.6 });
  };
  planter(-9.4, 4.9, 1.1); planter(9.4, 4.9, 2.6); planter(-9.6, 14.2, 4.0); planter(9.6, 14.2, 5.3);
  // timber benches
  const bench = (bx: number, bz: number, rot = 0) => {
    const along = (ox: number, oy: number, w: number, h: number, d: number, col: Vec3, mat: 'wood' | 'darkmetal', off = 0) => {
      const c = Math.cos(rot), sn = Math.sin(rot);
      r.cube([bx + ox * c - off * sn, oy, bz + ox * sn + off * c], [w, h, d], { color: col, mat, rot: [0, rot, 0] });
    };
    const wood: Vec3 = [0.56, 0.4, 0.26]; const m: Vec3 = [0.26, 0.29, 0.34];
    along(0, 0.48, 2.1, 0.08, 0.56, wood, 'wood');
    along(0, 0.86, 2.1, 0.34, 0.07, wood, 'wood', -0.28);
    for (const ox of [-0.88, 0.88]) { along(ox, 0.24, 0.09, 0.48, 0.52, m, 'darkmetal'); along(ox, 0.72, 0.08, 0.5, 0.08, m, 'darkmetal', -0.27); }
    along(0, 0.32, 1.9, 0.07, 0.07, m, 'darkmetal', -0.02);
  };
  bench(-6.6, 4.9, 0); bench(6.6, 4.9, 0); bench(-6.4, 14.2, Math.PI); bench(6.4, 14.2, Math.PI);
  // tall street lamps around the roam plaza (warm light pools)
  const lampPost = (lx: number, lz: number) => {
    r.cube([lx, 0.22, lz], [0.46, 0.44, 0.46], { color: [0.3, 0.33, 0.38], mat: 'darkmetal' });
    r.capsule([lx, 0.4, lz], [lx, 4.6, lz], 0.08, { color: [0.24, 0.27, 0.32], mat: 'darkmetal' });
    r.capsule([lx, 4.6, lz], [lx + (lx > 0 ? -0.75 : 0.75), 4.8, lz - 0.3], 0.06, { color: [0.24, 0.27, 0.32], mat: 'darkmetal' });
    const hx = lx + (lx > 0 ? -0.78 : 0.78);
    r.cube([hx, 4.7, lz - 0.3], [0.5, 0.1, 0.36], { color: [0.2, 0.23, 0.27], mat: 'darkmetal' });
    r.cube([hx, 4.58, lz - 0.3], [0.42, 0.12, 0.28], { color: [1.6, 1.06, 0.52], matId: 1, intensity: 1.7 });
    r.sphere([hx, 4.52, lz - 0.3], [0.62, 0.2, 0.5], { color: [1.5, 0.95, 0.42], matId: 1, intensity: 0.32 });
  };
  for (const [lx, lz] of [[-13.6, 6.6], [13.6, 6.6], [-13.6, 12.6], [13.6, 12.6], [-3.8, 16.2], [3.8, 16.2]] as [number, number][]) lampPost(lx, lz);
  // bollards along the north lane
  for (let i = 0; i < 15; i++) {
    if (i === 7) continue;
    const bx = -14 + i * 2.0;
    r.capsule([bx, 0.06, 15.7], [bx, 0.72, 15.7], 0.085, { color: [0.34, 0.37, 0.42], mat: 'darkmetal' });
    r.sphere([bx, 0.76, 15.7], 0.18, { color: [0.75, 0.77, 0.8], mat: 'metal' });
    r.cube([bx, 0.55, 15.7], [0.19, 0.05, 0.19], { color: [2.2, 1.3, 0.5], matId: 1, intensity: 1.2 });
  }
  // dark stone fountain with wet water and a cyan core sculpture
  r.capsule([-11.6, 0.04, 9.4], [-11.6, 0.5, 9.4], 1.5, { color: [0.5, 0.52, 0.56], mat: 'stone' });
  r.capsule([-11.6, 0.5, 9.4], [-11.6, 0.6, 9.4], 1.28, { color: [0.06, 0.2, 0.3], mat: 'glass' });
  r.sphere([-11.6, 0.615, 9.4], [2.48, 0.03, 2.48], { color: [0.12, 0.46, 0.72], matId: 1, intensity: 0.75 });
  r.cube([-11.6, 1.3, 9.4], [0.46, 1.5, 0.46], { color: [0.32, 0.35, 0.4], mat: 'darkmetal' });
  const glowF = 0.8 + 0.2 * Math.sin(t * 2.2);
  r.sphere([-11.6, 2.42, 9.4], 0.82, { color: [0.45, 0.95, 1.45], matId: 1, intensity: 1.9 * glowF });
  for (let k = 0; k < 3; k++) {
    const an = t * 0.5 + k * 2.094;
    r.sphere([-11.6 + Math.cos(an) * 0.78, 2.42 + Math.sin(t * 1.7 + k) * 0.16, 9.4 + Math.sin(an) * 0.78], 0.22, { color: k === 0 ? [1.5, 0.55, 2.0] : [0.5, 1.25, 2.0], matId: 1, intensity: 2.0 });
  }

  // ============================================================ STREET FURNITURE / NON-BREAKABLE SET DRESSING
  // covered pallets, barrier stacks, traffic cones near the pavement
  for (const [px, pz, c] of [[-10.9, -5.1, [0.2, 0.3, 0.42]], [10.95, -5.2, [0.3, 0.32, 0.36]]] as [number, number, Vec3][]) {
    r.cube([px, 0.52, pz], [1.6, 0.78, 1.05], { color: c, mat: 'paint' });
    r.cube([px, 0.93, pz], [1.68, 0.07, 1.12], { color: [0.14, 0.17, 0.22], mat: 'rubber' });
    for (const ox of [-0.5, 0.5]) r.cube([px + ox, 0.2, pz + 0.55], [0.16, 0.4, 0.12], { color: [0.3, 0.32, 0.36], mat: 'darkmetal' });
  }
  const cone = (cx: number, cz: number) => {
    r.cube([cx, 0.03, cz], [0.42, 0.06, 0.42], { color: [0.12, 0.13, 0.15], mat: 'rubber' });
    r.cone([cx, 0.06, cz], [cx, 0.66, cz], 0.19, { color: [0.9, 0.36, 0.08], mat: 'paint' });
    r.capsule([cx, 0.28, cz], [cx, 0.4, cz], 0.13, { color: [0.86, 0.87, 0.9], mat: 'paint' });
  };
  cone(-5.2, -4.45); cone(4.6, -4.5); cone(11.9, -4.3); cone(-12.2, 4.9);
  // hydrant
  r.capsule([-9.6, 0.16, -4.9], [-9.6, 0.72, -4.9], 0.11, { color: [0.62, 0.14, 0.1], mat: 'metal' });
  r.capsule([-9.82, 0.56, -4.9], [-9.38, 0.56, -4.9], 0.055, { color: [0.55, 0.12, 0.09], mat: 'metal' });
  r.sphere([-9.6, 0.78, -4.9], 0.2, { color: [0.6, 0.14, 0.1], mat: 'metal' });
  // stacked steel drums left/right of the shopfront
  for (const [dx, dz, c] of [[-8.45, -6.1, [0.2, 0.34, 0.46]], [-8.0, -6.35, [0.5, 0.26, 0.1]], [8.3, -6.2, [0.2, 0.3, 0.36]]] as [number, number, Vec3][]) {
    r.capsule([dx, 0.18, dz], [dx, 1.06, dz], 0.31, { color: c, mat: 'metal' });
    for (const ry of [0.42, 0.8]) r.capsule([dx, ry, dz], [dx, ry + 0.04, dz], 0.325, { color: [0.2, 0.22, 0.26], mat: 'darkmetal' });
  }
  // refuse bags + boxes by the left shop
  for (let k = 0; k < 3; k++) r.sphere([-15.4 + k * 0.55, 0.38, -5.0 + (k % 2) * 0.3], [0.62, 0.56, 0.58], { color: [0.08, 0.09, 0.11], mat: 'rubber' });

  // ============================================================ BREAKABLE PROPS + DEBRIS
  for (let i = 0; i < props.length; i++) if (alive[i]) drawProp(r, props[i], t);
  for (const d of debris) {
    const fade = Math.min(1, d.life / 0.8);
    const s = fade < 1 ? 0.4 + 0.6 * fade : 1;
    r.cube([d.x, d.y, d.z], [d.sx * s, d.sy * s, d.sz * s], { color: [d.r, d.g, d.b], mat: 'wood', rot: [d.rx, d.ry, d.rz] });
  }
}
