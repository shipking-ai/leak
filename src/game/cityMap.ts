// Layout of the walkable district: a plaza, a ring of streets, twelve blocks and a closed outer edge. Everything that
// needs to know where the walls are (player, walkers, camera, 3D scene) reads it from here. Metres, plaza at 0, 0.
export interface Box { x0: number; x1: number; z0: number; z1: number }
export interface Building extends Box { floors: number; tone: number; faces: string }
/** Walkable limits; the outer row of buildings starts here. */
export const CITY = { x: 75, z: 72 };
export const PLAZA = { x: 24, z: 21 };

let seed = 90210; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const BLOCKS: Box[] = []; export const BUILDINGS: Building[] = [];
for (const sz of [-1, 1]) for (const [a, b] of [[-63, -36], [-33, -6], [6, 33], [36, 63]]) BLOCKS.push({ x0: a, x1: b, z0: sz < 0 ? -60 : 33, z1: sz < 0 ? -33 : 60 });
for (const sx of [-1, 1]) for (const [a, b] of [[-30, -6], [6, 30]]) BLOCKS.push({ x0: sx < 0 ? -63 : 36, x1: sx < 0 ? -36 : 63, z0: a, z1: b });
for (const b of BLOCKS) { // two buildings a block, never the same height
  const cut = b.x0 + (rnd() < 0.5 ? 12 : 15), f = 3 + Math.floor(rnd() * 3), g = f + (rnd() < 0.5 && f > 3 ? -1 : 1 + Math.floor(rnd() * 2));
  BUILDINGS.push({ ...b, x1: cut, floors: f, tone: Math.floor(rnd() * 6), faces: 'nsw' }, { ...b, x0: cut, floors: g, tone: Math.floor(rnd() * 6), faces: 'nse' });
}
const edge = (from: number, to: number, put: (a: number, b: number) => Box, faces: string) => { let a = from; while (a < to) { let n = 5 + Math.floor(rnd() * 5); if (to - a - n * 3 < 12) n = (to - a) / 3; BUILDINGS.push({ ...put(a, a + n * 3), floors: 4 + Math.floor(rnd() * 5), tone: Math.floor(rnd() * 6), faces }); a += n * 3; } };
edge(-87, 87, (a, b) => ({ x0: a, x1: b, z0: -CITY.z - 12, z1: -CITY.z }), 's'); edge(-87, 87, (a, b) => ({ x0: a, x1: b, z0: CITY.z, z1: CITY.z + 12 }), 'n');
edge(-72, 72, (a, b) => ({ x0: -CITY.x - 12, x1: -CITY.x, z0: a, z1: b }), 'e'); edge(-72, 72, (a, b) => ({ x0: CITY.x, x1: CITY.x + 12, z0: a, z1: b }), 'w');

export interface Thing { k: string; x: number; z: number; yaw: number; hx: number; hz: number; tone: number }
export const THINGS: Thing[] = [];
const put = (k: string, x: number, z: number, yaw: number, w: number, d: number) => { const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); THINGS.push({ k, x, z, yaw, hx: (w * c + d * s) / 2, hz: (w * s + d * c) / 2, tone: rnd() }); };
const H = Math.PI / 2, crossing = (v: number) => Math.abs(v) < 9 || (Math.abs(v) > 30 && Math.abs(v) < 40);
/** Traffic keeps to the right, so parked cars face different ways on the two sides of a street. */
const park = (x: number, z: number, yaw: number) => { const q = rnd(); put(q < 0.5 ? 'sedan' : q < 0.85 ? 'hatch' : 'van', x + (rnd() - 0.5) * 0.25, z, yaw + (rnd() - 0.5) * 0.05, 1.85, 4.5); };
for (const s of [-1, 1]) {
  for (let v = -58; v < 60; v += 7 + rnd() * 8) if (rnd() < 0.5 && Math.abs(v) >= 8) park(v, s * 68.2, s > 0 ? H : -H);
  for (let v = -56; v < 58; v += 7 + rnd() * 9) if (rnd() < 0.45 && Math.abs(v) > 8) park(s * 71.2, v, s > 0 ? Math.PI : 0);
  for (let v = -22; v < 23; v += 6 + rnd() * 5) if (!crossing(v) && rnd() < 0.6) park(v, s * 29.3, s > 0 ? H : -H);
  for (let v = -19; v < 20; v += 6 + rnd() * 6) if (!crossing(v) && rnd() < 0.5) park(s * 32.3, v, s > 0 ? Math.PI : 0);
  for (const t of [-1, 1]) {
    for (const x of [8, 22]) put('lamppost', t * x, s * 20.4, 0, 0.35, 0.35); put('lamppost', t * 23.4, s * 9, H, 0.35, 0.35);
    for (const x of [14, 29, 44, 58]) put('lamppost', t * x, s * 31, 0, 0.35, 0.35); for (const z of [12, 26]) put('lamppost', s * 34, t * z, H, 0.35, 0.35);
    for (const x of [10, 26, 42, 58]) put('lamppost', t * x, s * 69.8, 0, 0.35, 0.35); for (const z of [14, 34, 54]) put('lamppost', s * 72.8, t * z, H, 0.35, 0.35);
    // trees stand between the lamps, never quite in line
    for (const x of [21, 37, 52]) if (rnd() < 0.8) put(rnd() < 0.5 ? 'treeA' : 'treeB', t * (x + rnd() * 2 - 1), s * 31.2, rnd() * 6, 0.45, 0.45); for (const z of [19]) if (rnd() < 0.8) put('treeA', s * 34.3, t * (z + rnd()), rnd() * 6, 0.45, 0.45);
    for (const x of [18, 34, 50]) if (rnd() < 0.7) put(rnd() < 0.5 ? 'treeA' : 'treeB', t * (x + rnd() * 2 - 1), s * 70, rnd() * 6, 0.45, 0.45);
    put('signal', t * 4.6, s * 23.1, s > 0 ? 0 : Math.PI, 0.3, 0.3);
    put('hydrant', t * 24.9, s * 34.4 - s * 3, 0, 0.6, 0.4); put('hydrant', t * 62, s * 62.1, 0, 0.6, 0.4);
    for (const x of [34.5, 34.2]) put(rnd() < 0.5 ? 'bags' : 'bin', t * x, s * (41 + rnd() * 14), rnd() * 6, 0.8, 0.8); put('crate', t * 34.9, s * 47, 0.2, 1, 1); put('bags', s * (44 + rnd() * 12), t * 31.8, rnd() * 6, 0.8, 0.8); put('bin', s * 50, t * 32, 0, 0.7, 0.7);
  }
  for (let x = -21; x < 22; x += 2.1) if (Math.abs(x) > 5.4 && Math.abs(Math.abs(x) - 8) > 0.7) put('bollard', x, s * 20.75, 0, 0.2, 0.2);
  for (let z = -18.9; z < 19; z += 2.1) if (Math.abs(z) > 4.5 && Math.abs(Math.abs(z) - 9) > 0.7) put('bollard', s * 23.75, z, 0, 0.2, 0.2);
}
// the square itself: set out by hand, because people never leave things in rows
for (const [k, x, z, y] of [['treeA', -19.6, -16.2, 0.4], ['treeB', -12.7, -17.6, 2], ['treeA', 13.4, -17.3, 4], ['treeB', 20.3, -14.9, 1], ['treeB', -20.4, 15.8, 3], ['treeA', 19.6, 16.7, 5], ['treeB', 12.3, 17.5, 0.7], ['treeA', -20.9, -5.2, 2.6], ['treeB', 20.9, 6.4, 1.8]] as const) put(k, x, z, y, 0.45, 0.45);
for (const [x, z, y] of [[-16.2, -16.6, Math.PI + 0.02], [16.9, -16.1, Math.PI - 0.12], [-19.2, -8.9, H + 0.06], [19.2, 2.6, -H], [19.1, 10.2, -H - 0.1], [16, 17.2, 0.05], [-17.6, 17.9, -0.08]]) put('bench', x, z, y + Math.PI, 1.7, 0.7);
for (const [x, z, y] of [[-8.9, -15.6, 0.1], [9.2, -15.2, -0.14], [-21.4, 2.2, H], [17.8, -9.4, 0.5], [13.6, 13.2, -0.35]]) put('planter', x, z, y, 2.5, 0.95);
for (const [x, z] of [[-14.6, 11.6], [-17.8, 13.4], [-13.6, 15.4]]) put('parasol', x, z, rnd() * 6, 0.55, 0.55);
for (const [x, z, y] of [[-14.5, 12.6, 1.3], [-17.7, 12.3, 1.8], [-12.5, 15.7, 0.1], [-15.7, 14.9, 1.5]]) put('cafe', x, z, y, 0.8, 1.7);
put('cart', -10.4, 13.4, 0.62, 2.3, 1.4); put('board', -11.6, 10.9, 0.5, 0.9, 0.7); put('bin', 17.4, 13.9, 1, 0.7, 0.7); put('bin', -11.2, -13.1, 0, 0.7, 0.7); put('statue', 0, -14.6, 0, 4.3, 4.3);

/** How high the top of a low thing is. Anything missing here is a wall as far as feet are concerned. */
const TOP: Record<string, number> = { bench: 0.62, bags: 0.8, bin: 1.02, crate: 0.48, bollard: 0.94, hydrant: 0.8, cafe: 0.86 };
export interface Solid extends Box { h: number; car?: Thing }
/** What the square keeps for people to play with. Yaw 0 faces south, towards the way in. */
export const MACHINE = { x: 6.4, z: -10.6 }, GOAL = { x: 8.45, half: 1.6, h: 1.95, deep: 0.95 };
export const SOLID: Solid[] = [...BLOCKS.map((b) => ({ ...b, h: 99 })), ...THINGS.map((t) => ({ x0: t.x - t.hx, x1: t.x + t.hx, z0: t.z - t.hz, z1: t.z + t.hz, h: t.k === 'sedan' || t.k === 'hatch' ? 1.42 : TOP[t.k] ?? 99, car: t.k === 'sedan' || t.k === 'hatch' ? t : undefined })),
  { x0: MACHINE.x - 0.55, x1: MACHINE.x + 0.55, z0: MACHINE.z - 0.5, z1: MACHINE.z + 0.4, h: 99 }, ...[-1, 1].map((s) => ({ x0: Math.min(s * (GOAL.x + GOAL.deep), s * (GOAL.x + GOAL.deep - 0.1)), x1: Math.max(s * (GOAL.x + GOAL.deep), s * (GOAL.x + GOAL.deep - 0.1)), z0: -GOAL.half, z1: GOAL.half, h: GOAL.h }))];
/** A car is lower over its bonnet and boot than over its roof. */
const top = (b: Solid, x: number, z: number) => { if (!b.car) return b.h; const t = b.car, along = (x - t.x) * Math.sin(t.yaw) + (z - t.z) * Math.cos(t.yaw); return Math.abs(along) < 1.15 ? 1.42 : 0.98; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const STEP = 0.28;
/** What is underfoot for somebody at height y. */
export function floor(x: number, z: number, y: number): number { let f = 0; for (const b of SOLID) if (b.h < 9 && x > b.x0 - 0.12 && x < b.x1 + 0.12 && z > b.z0 - 0.12 && z < b.z1 + 0.12) { const t = top(b, x, z); if (t <= y + STEP && t > f) f = t; } return f; }
/** Move a body of radius r out of anything solid; it slides along walls instead of stopping. Feet above a low thing clear it. */
export function slide(x: number, z: number, r = 0.38, y = 0): [number, number] {
  x = clamp(x, -CITY.x + r + 0.3, CITY.x - r - 0.3); z = clamp(z, -CITY.z + r + 0.3, CITY.z - r - 0.3);
  for (const b of SOLID) { if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r || (b.h < 9 && y + STEP > top(b, x, z))) continue; const l = x - (b.x0 - r), q = b.x1 + r - x, n = z - (b.z0 - r), s = b.z1 + r - z, m = Math.min(l, q, n, s); if (m === l) x = b.x0 - r; else if (m === q) x = b.x1 + r; else if (m === n) z = b.z0 - r; else z = b.z1 + r; }
  return [x, z];
}
/** Whether a straight walk between two points is free. */
export function open(x0: number, z0: number, x1: number, z1: number, r = 0.45): boolean {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 0.6)); for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n; if (Math.abs(x) > CITY.x - 0.6 || Math.abs(z) > CITY.z - 0.6) return false; for (const b of SOLID) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false; } return true;
}
const SIGHT: Box[] = [...BLOCKS, ...SOLID.filter((b) => b.x0 > -2.3 && b.x1 < 2.3 && b.h > 9)]; // the statue is big enough to end up inside
/** How far the camera can pull back from a point before it meets a building. */
export function reach(x: number, z: number, dx: number, dz: number, want: number): number {
  for (let k = 0; k <= want; k += 0.2) { const cx = x + dx * k, cz = z + dz * k; if (Math.abs(cx) > CITY.x - 0.3 || Math.abs(cz) > CITY.z - 0.3 || SIGHT.some((b) => cx > b.x0 - 0.3 && cx < b.x1 + 0.3 && cz > b.z0 - 0.3 && cz < b.z1 + 0.3)) return Math.max(0.3, k - 0.25); } return want;
}
