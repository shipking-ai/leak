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
for (const s of [-1, 1]) {
  for (let v = -58; v < 60; v += 7 + rnd() * 8) { if (rnd() < 0.55 && Math.abs(v) < 62 && !(Math.abs(v) < 8)) put('car', v, s * 70.6 - s * 2.4, H + (rnd() - 0.5) * 0.05, 1.8, 4.4); }
  for (let v = -56; v < 58; v += 7 + rnd() * 9) if (rnd() < 0.5 && Math.abs(v) > 8) put('car', s * 71.2, v, (rnd() - 0.5) * 0.05, 1.8, 4.4);
  for (let v = -22; v < 23; v += 6 + rnd() * 5) if (!crossing(v) && rnd() < 0.7) put('car', v, s * 29.3, H + (rnd() - 0.5) * 0.05, 1.8, 4.4);
  for (let v = -19; v < 20; v += 6 + rnd() * 6) if (!crossing(v) && rnd() < 0.6) put('car', s * 32.3, v, (rnd() - 0.5) * 0.05, 1.8, 4.4);
  for (const t of [-1, 1]) {
    for (const x of [8, 22]) put('lamppost', t * x, s * 20.4, 0, 0.35, 0.35); put('lamppost', t * 23.4, s * 9, H, 0.35, 0.35);
    for (const x of [14, 29, 44, 58]) put('lamppost', t * x, s * 31, 0, 0.35, 0.35); for (const z of [12, 26]) put('lamppost', s * 34, t * z, H, 0.35, 0.35);
    for (const x of [10, 26, 42, 58]) put('lamppost', t * x, s * 69.8, 0, 0.35, 0.35); for (const z of [14, 34, 54]) put('lamppost', s * 72.8, t * z, H, 0.35, 0.35);
    for (const [dx, dz, y] of [[0, 0, 0], [2.7, 0, 0], [-1.5, 1.6, H], [4.2, 1.6, H]]) put('planter', t * (13 + dx), s * (13.5 + dz), y, 2.5, 0.95);
    put('bench', t * 13.4, s * 11.6, s > 0 ? Math.PI : 0, 1.7, 0.7); put('bench', t * 16, s * 11.6, s > 0 ? Math.PI : 0, 1.7, 0.7); put('bench', t * 21.6, s * 4, t > 0 ? -H : H, 1.7, 0.7);
    put('hydrant', t * 24.9, s * 34.4 - s * 3, 0, 0.6, 0.4); put('hydrant', t * 62, s * 62.1, 0, 0.6, 0.4);
    for (const x of [34.5, 34.2]) put(rnd() < 0.5 ? 'bags' : 'bin', t * x, s * (41 + rnd() * 14), rnd() * 6, 0.8, 0.8); put('crate', t * 34.9, s * 47, 0.2, 1, 1); put('bags', s * (44 + rnd() * 12), t * 31.8, rnd() * 6, 0.8, 0.8); put('bin', s * 50, t * 32, 0, 0.7, 0.7);
  }
}
put('cart', -9.5, 12.5, 0.5, 2.3, 1.4); put('sculpture', 0, -14.6, 0, 9.4, 1.2);

const SOLID: Box[] = [...BLOCKS, ...THINGS.map((t) => ({ x0: t.x - t.hx, x1: t.x + t.hx, z0: t.z - t.hz, z1: t.z + t.hz }))];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Move a body of radius r out of anything solid; it slides along walls instead of stopping. */
export function slide(x: number, z: number, r = 0.38): [number, number] {
  x = clamp(x, -CITY.x + r + 0.3, CITY.x - r - 0.3); z = clamp(z, -CITY.z + r + 0.3, CITY.z - r - 0.3);
  for (const b of SOLID) { if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r) continue; const l = x - (b.x0 - r), q = b.x1 + r - x, n = z - (b.z0 - r), s = b.z1 + r - z, m = Math.min(l, q, n, s); if (m === l) x = b.x0 - r; else if (m === q) x = b.x1 + r; else if (m === n) z = b.z0 - r; else z = b.z1 + r; }
  return [x, z];
}
/** Whether a straight walk between two points is free. */
export function open(x0: number, z0: number, x1: number, z1: number, r = 0.45): boolean {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 0.6)); for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n; if (Math.abs(x) > CITY.x - 0.6 || Math.abs(z) > CITY.z - 0.6) return false; for (const b of SOLID) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false; } return true;
}
/** How far the camera can pull back from a point before it meets a building. */
export function reach(x: number, z: number, dx: number, dz: number, want: number): number {
  for (let k = 0; k <= want; k += 0.2) { const cx = x + dx * k, cz = z + dz * k; if (Math.abs(cx) > CITY.x - 0.3 || Math.abs(cz) > CITY.z - 0.3 || BLOCKS.some((b) => cx > b.x0 - 0.3 && cx < b.x1 + 0.3 && cz > b.z0 - 0.3 && cz < b.z1 + 0.3)) return Math.max(0.3, k - 0.25); } return want;
}
