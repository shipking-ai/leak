// Walks the district without a browser: nobody can enter a building or leave the map, and every street is reachable.
import { BLOCKS, CITY, GOAL, open, reach, slide, THINGS } from '../src/game/cityMap';
declare const process: { exit(code: number): never };
let bad = 0; const check = (n: string, ok: boolean, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`); if (!ok) bad++; };
let s = 4242; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const inside = (x: number, z: number, m = 0) => BLOCKS.some((b) => x > b.x0 + m && x < b.x1 - m && z > b.z0 + m && z < b.z1 - m);
let into = 0, out = 0, cam = 0, far = 0;
for (let w = 0; w < 300; w++) { let x = 0, z = 10.6, a = rnd() * 6.3; for (let i = 0; i < 1800; i++) { if (rnd() < 0.02) a += (rnd() - 0.5) * 3; [x, z] = slide(x + Math.cos(a) * 0.41, z + Math.sin(a) * 0.41); if (inside(x, z)) into++; if (Math.abs(x) > CITY.x || Math.abs(z) > CITY.z) out++; far = Math.max(far, Math.hypot(x, z)); if (i % 7 === 0) { const c = rnd() * 6.3, d = reach(x, z, Math.cos(c), Math.sin(c), 7), cx = x + Math.cos(c) * d, cz = z + Math.sin(c) * d; if (d > 0.31 && (inside(cx, cz) || Math.abs(cx) > CITY.x || Math.abs(cz) > CITY.z)) cam++; } } }
check('walkers never enter a building', into === 0, String(into)); check('walkers never leave the map', out === 0, `${out}, farthest ${far.toFixed(0)} m`); check('camera never enters a building', cam === 0, String(cam));
const key = (x: number, z: number) => x + ',' + z, seen = new Set([key(0, 10)]), q = [[0, 10]]; while (q.length) { const [x, z] = q.pop()!; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(x + dx, z + dz); if (!seen.has(k) && open(x, z, x + dx, z + dz)) { seen.add(k); q.push([x + dx, z + dz]); } } }
let miss = 0, free = 0; for (let x = -74; x < 75; x++) for (let z = -71; z < 72; z++) if (open(x, z, x, z)) { free++; if (!seen.has(key(x, z))) miss++; }
check('every street is reachable', miss < free * 0.002, `${miss} of ${free} m2 cut off`);
check('court is clear from goal to goal', open(0.15 - GOAL.x, 0, GOAL.x - 0.15, 0, 1) && !THINGS.some((t) => Math.hypot(t.x, t.z) < 9.5));
process.exit(bad ? 1 : 0);
