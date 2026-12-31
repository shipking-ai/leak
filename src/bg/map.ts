// Level Nine rooftop: collision, breakable props and spawn points. Shared by the simulation and the 3D scene, so
// what you see is what you hit. Units are metres; the roof surface is y = 0 and the street is far below.
/** h is the height of the top, b the height of the foot. `wall` marks a stretch of parapet that a thrown body can break. */
export interface Solid { x0: number; x1: number; z0: number; z1: number; h: number; b?: number; mat: 'concrete' | 'brick' | 'metal' | 'parapet' | 'planter' | 'prop'; wall?: number; }
export type PropKind = 'crate' | 'barrel' | 'drum' | 'gas' | 'ac' | 'barrier' | 'bin' | 'generator' | 'utility' | 'bags';
export interface PropDef { k: PropKind; x: number; z: number; yaw: number; y?: number; }

export const HALF = { x: 18, z: 14 };
const T = 0.45;
export const PH = 1.05;
export const GAP = { x0: -3.2, x1: 3.4 };
/** The garden roof across the alley, one storey down. */
export const LOW = { x0: -13, x1: 13, z0: 19.6, z1: 35, y: -2.4 };
/** Steel walkway dropped through the broken parapet. */
export const RAMP = { x0: -1.25, x1: 1.45, z0: 13.9, z1: 20.3, y0: 0, y1: LOW.y };
/** Extractor fans that throw anyone who steps on them to a fixed landing spot. */
export const PADS = [
  { x: -7.5, z: 11, y: 0, r: 0.95, to: [-5.6, 24, LOW.y], vy: 15 },
  { x: 9.8, z: 22.4, y: LOW.y, r: 0.95, to: [8.4, 3.4, 0], vy: 18.5 },
  { x: 5.6, z: -10.9, y: 0, r: 0.95, to: [12.4, -11.3, 3.1], vy: 17 },
] as const;
/** Tower crane between the roofs: the ball swings along x, right across the walkway. */
export const CRANE = { x: 0.1, y: 19, z: 17.1, len: 18.9, r: 1.15, rest: 0.85, every: 1800, warn: 130, half: 130, passes: 3 };
/** Where supplies land. The two marked centre get the best one. */
export const SPOTS: { x: number; z: number; centre?: boolean }[] = [{ x: 0, z: 0, centre: true }, { x: 0, z: 27.6, centre: true }, { x: -12.2, z: 0 }, { x: 12.4, z: -11.4 }, { x: 13.5, z: 7.5 }, { x: -9.8, z: 31.6 }, { x: 7.5, z: 29.5 }, { x: -14.4, z: -10.6 }];

let walls = 0;
/** A parapet run cut into stretches of about five metres, each of which can be knocked out. */
function run(x0: number, x1: number, z0: number, z1: number, b: number): Solid[] {
  const along = x1 - x0 > z1 - z0, len = along ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 5)), out: Solid[] = [];
  for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n; out.push({ x0: along ? x0 + len * a : x0, x1: along ? x0 + len * c : x1, z0: along ? z0 : z0 + len * a, z1: along ? z1 : z0 + len * c, h: b + PH, b, mat: 'parapet', wall: walls++ }); }
  return out;
}
export const SOLIDS: Solid[] = [
  // parapets, with a stretch of the south side already smashed out
  ...run(-HALF.x - T, HALF.x + T, -HALF.z - T, -HALF.z, 0), ...run(-HALF.x - T, GAP.x0, HALF.z, HALF.z + T, 0), ...run(GAP.x1, HALF.x + T, HALF.z, HALF.z + T, 0), ...run(-HALF.x - T, -HALF.x, -HALF.z, HALF.z, 0), ...run(HALF.x, HALF.x + T, -HALF.z, HALF.z, 0),
  ...run(LOW.x0 - T, LOW.x0, LOW.z0, LOW.z1, LOW.y), ...run(LOW.x1, LOW.x1 + T, LOW.z0, LOW.z1, LOW.y), ...run(LOW.x0 - T, LOW.x1 + T, LOW.z1, LOW.z1 + T, LOW.y),
  // garden roof: potting shed with a step, and the raised bar terrace
  { x0: -12, x1: -7.4, z0: 29.6, z1: 33.6, h: 0.2, b: LOW.y, mat: 'brick' },
  { x0: -7.4, x1: -5.6, z0: 30.4, z1: 32.8, h: -1.2, b: LOW.y, mat: 'concrete' },
  { x0: 4.4, x1: 10.6, z0: 26.6, z1: 32.4, h: -1.5, b: LOW.y, mat: 'concrete' },
  // planters, benches and the coffee cart
  { x0: 12.1, x1: 13, z0: 26.6, z1: 31.8, h: -1.85, b: LOW.y, mat: 'planter' }, { x0: -13, x1: -12.1, z0: 25.6, z1: 29.2, h: -1.85, b: LOW.y, mat: 'planter' }, { x0: -3.6, x1: 0, z0: 34.1, z1: 35, h: -1.85, b: LOW.y, mat: 'planter' }, { x0: 5.2, x1: 10.2, z0: 34.1, z1: 35, h: -1.85, b: LOW.y, mat: 'planter' }, { x0: 1.9, x1: 5.4, z0: 20.2, z1: 20.95, h: -1.85, b: LOW.y, mat: 'planter' },
  { x0: 8.9, x1: 10.1, z0: 28.4, z1: 30.6, h: 0.2, b: -1.5, mat: 'prop' }, { x0: 0.6, x1: 1.8, z0: 33.7, z1: 34.1, h: -1.95, b: LOW.y, mat: 'prop' }, { x0: -12.4, x1: -12, z0: 22.3, z1: 23.5, h: -1.95, b: LOW.y, mat: 'prop' },
  // stairhouse and the step beside it
  { x0: 9.5, x1: 15.6, z0: -12.6, z1: -7.4, h: 3.1, mat: 'brick' },
  { x0: 7.3, x1: 9.5, z0: -12.6, z1: -9.2, h: 1.35, mat: 'concrete' },
  // plant deck on the west side
  { x0: -16.2, x1: -10.6, z0: -5.2, z1: 4.6, h: 1.1, mat: 'concrete' },
  // lift motor housing
  { x0: 11.8, x1: 15.2, z0: 5.4, z1: 9.6, h: 2.1, mat: 'metal' },
  { x0: 10.2, x1: 11.8, z0: 6.2, z1: 8.8, h: 1.0, mat: 'concrete' },
];
/** Round water tank on the south-west corner. */
export const TANK = { x: -13.2, z: 9.8, r: 1.75, h: 3.4 };

export const PROP: Record<PropKind, { r: number; h: number; hp: number; boom?: boolean }> = {
  crate: { r: 0.55, h: 0.9, hp: 14 }, barrel: { r: 0.42, h: 0.95, hp: 18 }, drum: { r: 0.42, h: 0.95, hp: 10, boom: true }, gas: { r: 0.34, h: 0.75, hp: 6, boom: true },
  ac: { r: 0.62, h: 1.1, hp: 24 }, barrier: { r: 0.72, h: 1.05, hp: 40 }, bin: { r: 0.38, h: 1.0, hp: 8 }, generator: { r: 0.55, h: 0.75, hp: 20, boom: true }, utility: { r: 0.55, h: 1.3, hp: 26 }, bags: { r: 0.6, h: 0.45, hp: 16 },
};
const p = (k: PropKind, x: number, z: number, yaw = 0, y = 0): PropDef => ({ k, x, z, yaw, y });
export const PROPS: PropDef[] = [
  p('ac', -14.9, -3.6, 1.57, 1.1), p('ac', -14.9, -1.4, 1.57, 1.1), p('ac', -14.9, 0.8, 1.57, 1.1), p('utility', -11.6, 3.7, 0.2, 1.1),
  p('barrier', -6.2, -6.4, 0.5), p('barrier', -4.7, -7.0, 0.25), p('barrier', 6.4, 6.0, -0.6), p('barrier', 5.0, 7.0, -0.4),
  p('barrel', 7.9, -7.9, 0.4), p('barrel', 8.7, -8.4, 1.4), p('drum', 8.6, -7.4, 2.2), p('drum', -9.5, 5.6, 0.7), p('barrel', -9.6, 4.7, 1.7),
  p('crate', -8.0, -11.6, 0.2), p('crate', -9.2, -11.9, 1.2), p('crate', -8.7, -11.7, 0.8, 0.9), p('crate', 16.4, -4.6, 0.1), p('crate', 16.5, -3.4, 1.4),
  p('gas', 14.6, 4.7, 0.3), p('gas', 15.2, 4.6, 1.1), p('generator', 9.3, 7.4, 1.5), p('gas', -9.9, -4.3, 0.6),
  p('bin', 8.6, -12.9, 0.2), p('bin', 5.9, -13.1, 1.2), p('bags', 2.4, -12.9, 0.3), p('bags', -5.5, 12.7, 1.6), p('barrel', 4.7, 12.9, 0.5), p('bags', -16.9, 12.5, 0.9),
  p('ac', 13.4, -9.4, 0, 3.1), p('ac', 11.6, -9.4, 0, 3.1),
  p('crate', -4.2, 21.4, 0.3, LOW.y), p('crate', -11.6, 21.2, 1.1, LOW.y), p('barrel', -12.2, 24.6, 0.4, LOW.y), p('drum', 11.9, 25.2, 0.2, LOW.y), p('gas', 11.8, 33.4, 0.4, LOW.y), p('crate', 3.4, 33.6, 0.7, LOW.y), p('utility', -6.6, 34.1, 3.1, LOW.y), p('drum', -4.8, 33.4, 1.2, LOW.y), p('bin', 3.4, 26.0, 0.4, LOW.y), p('barrel', 5.2, 31.6, 0.6, -1.5), p('ac', -10.9, 32.4, 0, 0.2),
];
export const SPAWNS: [number, number][] = [[0, -5.5], [-6.5, 1.5], [6.5, 1], [0, 7.5], [-6, 9.5], [0, 24.4], [-13, -9.5], [2.2, -9.2], [-8, 26.4], [13.5, 1], [9, 24.6]];
