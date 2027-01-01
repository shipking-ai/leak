// Level Nine rooftop: collision, breakable props and spawn points. Shared by the simulation and the 3D scene, so
// what you see is what you hit. Units are metres; the roof surface is y = 0 and the street is far below.
import { CITY, SOLID as CITY_SOLID } from '../game/cityMap';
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
function run(x0: number, x1: number, z0: number, z1: number, b: number, up = PH): Solid[] {
  const along = x1 - x0 > z1 - z0, len = along ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 5)), out: Solid[] = [];
  for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n; out.push({ x0: along ? x0 + len * a : x0, x1: along ? x0 + len * c : x1, z0: along ? z0 : z0 + len * a, z1: along ? z1 : z0 + len * c, h: b + up, b, mat: 'parapet', wall: walls++ }); }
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

// ------------------------------------------------------------------ the maps
/** Somewhere to stand: a slab with its top at y. Slabs with the same zone are joined up. */
export interface Plate { x0: number; x1: number; z0: number; z1: number; y: number; zone: number; /** a bridge: thin, so bodies fall past it instead of off a wall */ thin?: boolean; }
export interface Ramp { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; }
export interface Pad { x: number; z: number; y: number; r: number; to: readonly [number, number, number]; vy: number; }
/** How bots get from one zone to the other. `walk` is the centre line of a bridge with a safe point past each end; `pad` is a one-way fan. */
export interface Link { a: number; b: number; walk?: { x0: number; z0: number; x1: number; z1: number; a: [number, number]; b: [number, number] }; pad?: number; }
export type MapId = 'roof' | 'freight' | 'station' | 'plaza';
export interface ArenaMap {
  id: MapId; name: string; line: string;
  /** words for the feed and the results */
  off: string; won: string; takes: string; leave: string; go: string;
  plates: Plate[]; holes: { x0: number; x1: number; z0: number; z1: number }[]; ramps: Ramp[]; rounds: { x: number; z: number; r: number; h: number }[];
  pads: readonly Pad[]; spots: { x: number; z: number; centre?: boolean }[]; solids: Solid[]; props: PropDef[]; spawns: [number, number][];
  /** a safe middle for each zone */
  hubs: [number, number][]; links: Link[];
  /** how high up people drop in from, and for a moving train, how fast the ground takes whoever falls off */
  drop: number; tow?: number;
  hazard: { kind: 'crane' | 'gantry' | 'train' | 'none'; name: string; every: number; warn: number };
  /** boxes the camera stays out of besides the solids: x0, x1, y0, y1, z0, z1 */
  blocks: [number, number, number, number, number, number][];
  rain: boolean;
}
const LEVEL9: ArenaMap = {
  id: 'roof', name: 'Level Nine', line: 'Two roofs, a wrecking ball and a long way down.', off: 'off the roof', won: 'The roof is yours', takes: 'takes the roof', leave: 'Leave the roof', go: 'Climbing to the roof',
  plates: [{ x0: -HALF.x - T, x1: HALF.x + T, z0: -HALF.z - T, z1: HALF.z + T, y: 0, zone: 0 }, { x0: LOW.x0 - T, x1: LOW.x1 + T, z0: LOW.z0, z1: LOW.z1 + T, y: LOW.y, zone: 1 }],
  holes: [{ x0: GAP.x0, x1: GAP.x1, z0: HALF.z, z1: HALF.z + T + 0.01 }], ramps: [RAMP], rounds: [TANK], pads: PADS, spots: SPOTS, solids: SOLIDS, props: PROPS, spawns: SPAWNS, hubs: [[0, 0], [0, 27]],
  links: [{ a: 0, b: 1, walk: { x0: 0.1, z0: 13.4, x1: 0.1, z1: 20.7, a: [0.1, 12], b: [0.1, 22] } }, { a: 0, b: 1, pad: 0 }, { a: 1, b: 0, pad: 1 }],
  drop: 13, hazard: { kind: 'crane', name: 'Crane', every: CRANE.every, warn: CRANE.warn },
  blocks: [[-9.4, 4.2, -60, 7.6, -40, -13.8], [-60, -1.7, -60, -0.1, 13.6, 14.6], [1.9, 60, -60, -0.1, 13.6, 14.6], [-60, 60, -60, LOW.y + 0.25, LOW.z0, 60]], rain: true,
};

/** Two goods trains side by side at full speed. Wagon floors are y = 0; the ballast is a metre and a half below. */
export const CARS = { a: { z0: -7, z1: -0.9, x: [[-27, -14.2], [-12.8, 0], [1.4, 14.2], [15.6, 28.4]] }, b: { z0: 0.9, z1: 7, x: [[-29, -16.2], [-14.8, -2], [-0.6, 12.2], [13.6, 26.4]] } } as const;
export const PLANKS = [-7.4, 7.6], PLANK_W = 1.5, BALLAST = -1.55;
/** The low bridge: its underside catches anyone standing on top of a container. */
export const BRIDGE = { under: 2.95, speed: 34, from: 78, w: 1.1 };
/** Goods wagons: side boards are breakable, containers are solid. */
const wagon = (i: number, train: 'a' | 'b', out: boolean): Solid[] => { const c = CARS[train], [x0, x1] = c.x[i], z = train === 'a' ? c.z0 : c.z1; return out ? run(x0, x1, train === 'a' ? z : z - 0.14, train === 'a' ? z + 0.14 : z, 0, 1.7) : []; };
/** Boards along the gap between the trains, open where a plank crosses. */
const inner = (i: number, train: 'a' | 'b'): Solid[] => { const c = CARS[train], z = train === 'a' ? c.z1 : c.z0; let x: number = c.x[i][0]; const o: Solid[] = []; for (const q of [...PLANKS, 99]) { const a = q - PLANK_W - 0.35, e = Math.min(a, c.x[i][1]); if (e - x > 1) o.push(...run(x, e, train === 'a' ? z - 0.14 : z, train === 'a' ? z : z + 0.14, 0, 1.25)); x = Math.max(x, Math.min(q + PLANK_W + 0.35, c.x[i][1])); } return o; };
const freightSolids = (): Solid[] => { walls = 0; const o: Solid[] = [...[0, 1, 2, 3].flatMap((i) => [...wagon(i, 'a', true), ...wagon(i, 'b', true)]), ...[0, 1, 2, 3].flatMap((i) => [...inner(i, 'a'), ...inner(i, 'b')]),
  // containers, each with something to climb next to it
  { x0: -12.3, x1: -6.2, z0: -6.8, z1: -4.36, h: 2.6, mat: 'metal' }, { x0: -5.9, x1: -4.7, z0: -6.6, z1: -5.2, h: 1.25, mat: 'concrete' },
  { x0: 16.2, x1: 22.3, z0: -4.4, z1: -1.96, h: 2.6, mat: 'metal' }, { x0: 22.5, x1: 23.7, z0: -4.1, z1: -2.7, h: 1.25, mat: 'concrete' },
  { x0: 0.1, x1: 6.2, z0: 4.36, z1: 6.8, h: 2.6, mat: 'metal' }, { x0: 6.2, x1: 12.0, z0: 4.36, z1: 6.8, h: 2.6, mat: 'metal' }, { x0: -0.5, x1: 0.1, z0: 4.9, z1: 6.3, h: 1.25, mat: 'concrete' }, { x0: 8.6, x1: 10, z0: 3.1, z1: 4.3, h: 1.25, mat: 'concrete' },
  { x0: -28.4, x1: -22.3, z0: 1.96, z1: 4.4, h: 2.6, mat: 'metal' }, { x0: -22.2, x1: -21, z0: 2.3, z1: 3.7, h: 1.25, mat: 'concrete' },
  // the engines close off the front
  { x0: 28.4, x1: 30.2, z0: -7, z1: -0.9, h: 4.4, b: -1.5, mat: 'brick' }, { x0: 26.4, x1: 28.2, z0: 0.9, z1: 7, h: 4.4, b: -1.5, mat: 'brick' },
]; return o; };
const train = (k: 'a' | 'b', zone: number): Plate[] => CARS[k].x.flatMap(([x0, x1], i): Plate[] => [{ x0, x1, z0: CARS[k].z0, z1: CARS[k].z1, y: 0, zone }, ...(i < 3 ? [{ x0: x1, x1: CARS[k].x[i + 1][0], z0: (CARS[k].z0 + CARS[k].z1) / 2 - 2.3, z1: (CARS[k].z0 + CARS[k].z1) / 2 + 2.3, y: 0, zone, thin: true }] : [])]);
const FREIGHT: ArenaMap = {
  id: 'freight', name: 'Night Freight', line: 'Two trains at full speed. Watch for the low bridge.', off: 'off the train', won: 'The train is yours', takes: 'takes the train', leave: 'Leave the train', go: 'Catching the train',
  plates: [...train('a', 0), ...train('b', 1), ...PLANKS.map((x) => ({ x0: x - PLANK_W, x1: x + PLANK_W, z0: -0.92, z1: 0.92, y: 0, zone: 2, thin: true }))], holes: [], ramps: [], rounds: [],
  pads: [{ x: 3.4, z: -4.4, y: 0, r: 0.95, to: [6.8, 5.6, 2.6], vy: 18 }, { x: -18, z: 4.6, y: 0, r: 0.95, to: [-9.2, -5.6, 2.6], vy: 18.5 }],
  spots: [{ x: -7.4, z: 0, centre: true }, { x: 7.6, z: 0, centre: true }, { x: -20.5, z: -4.4 }, { x: 11.4, z: -4 }, { x: 25.6, z: -5.2 }, { x: -9, z: 4.2 }, { x: 19, z: 4.4 }, { x: -25.5, z: 5.7 }, { x: 19.2, z: -3.2 }, { x: 4, z: 5.6 }],
  solids: freightSolids(),
  props: [p('crate', -24.8, -5.4, 0.2), p('crate', -23.7, -5.7, 1.1), p('crate', -24.3, -5.5, 0.6, 0.9), p('barrel', -16.2, -5.9, 0.4), p('drum', -17.1, -5.6, 1.3), p('crate', -2.4, -5.8, 0.3), p('gas', -1.2, -2.6, 0.5), p('generator', 11.8, -6, 0.1), p('barrel', 6.6, -5.9, 1.2), p('drum', 7.5, -6.1, 0.3), p('crate', 27.2, -2.8, 0.7), p('barrel', 24.9, -6.2, 0.7), p('utility', 16.4, -6.2, 0),
    p('crate', -13.4, 5.9, 0.3), p('crate', -12.3, 6.1, 1), p('drum', -4.2, 6, 0.2), p('barrel', -3.3, 5.7, 1.4), p('bags', -6.4, 2.6, 0.8), p('crate', 15, 5.9, 0.1), p('gas', 16.1, 6.1, 0.9), p('crate', 24.8, 2.9, 0.5), p('crate', 24.9, 4.1, 1.2), p('barrier', -19.7, 6.2, 0), p('crate', 10.4, 2.5, 0.4), p('ac', 19.6, -3.2, 1.57, 2.6), p('ac', -26.6, 3.2, 1.57, 2.6)],
  spawns: [[-19.5, -3.6], [6.5, -3.2], [-7, 4.4], [19, 4.4], [-3.4, -3.2], [3, 2.9], [13.2, -4.4], [25.8, -4.6], [-26.4, -3.6], [-20, 5.2], [10.6, 2.9]],
  hubs: [[-2, -3], [-1.2, 3], [0, 0]],
  links: PLANKS.map((x) => ({ a: 0, b: 1, walk: { x0: x, z0: -1.1, x1: x, z1: 1.1, a: [x, -2.2] as [number, number], b: [x, 2.2] as [number, number] } })),
  drop: 13, tow: 27, hazard: { kind: 'gantry', name: 'Low bridge', every: 1500, warn: 150 }, blocks: [], rain: true,
};

/** An underground station after closing. Platforms are y = 0, the track bed 1.15 m lower, and trains still run. */
export const STOP = { x: 23, z: 11.5, pit: 3.1, bed: -1.15, roof: 6.6, hall: 15.5, deck: 2.4 };
export const TRAIN = { speed: 27, len: 52, from: 92, half: 1.55, top: 2.05 };
const stationSolids = (): Solid[] => { walls = 0; const { x: X, z: Z, pit: P, bed, roof, hall, deck } = STOP, o: Solid[] = [
  // the shell, the two platforms, the ticket hall over the far end
  { x0: -X - 2, x1: X + 2, z0: -Z - 2, z1: -Z, h: roof + 9, b: bed, mat: 'brick' }, { x0: -X - 2, x1: X + 2, z0: Z, z1: Z + 2, h: roof + 9, b: bed, mat: 'brick' },
  { x0: -X - 2, x1: -X, z0: -Z, z1: -P, h: roof + 9, b: bed, mat: 'brick' }, { x0: -X - 2, x1: -X, z0: P, z1: Z, h: roof + 9, b: bed, mat: 'brick' }, { x0: X, x1: X + 2, z0: -Z, z1: -P, h: roof + 9, b: bed, mat: 'brick' }, { x0: X, x1: X + 2, z0: P, z1: Z, h: roof + 9, b: bed, mat: 'brick' },
  { x0: -X - 2, x1: -X - 0.6, z0: -P, z1: P, h: roof + 9, b: bed, mat: 'prop' }, { x0: X + 0.6, x1: X + 2, z0: -P, z1: P, h: roof + 9, b: bed, mat: 'prop' },
  { x0: -X, x1: X, z0: -Z, z1: -P, h: 0, b: bed, mat: 'concrete' }, { x0: -X, x1: X, z0: P, z1: Z, h: 0, b: bed, mat: 'concrete' },
  { x0: hall, x1: X, z0: -Z, z1: -P, h: deck, b: 0, mat: 'concrete' }, { x0: hall, x1: X, z0: P, z1: Z, h: deck, b: 0, mat: 'concrete' }, { x0: hall, x1: X, z0: -P, z1: P, h: deck, b: deck - 0.3, mat: 'concrete' },
  // ticket barriers and a shut kiosk on the concourse, a booth on each platform
  { x0: 20.4, x1: 22.6, z0: -10.9, z1: -8.2, h: deck + 2.6, b: deck, mat: 'metal' }, { x0: -16.4, x1: -12.6, z0: -11.5, z1: -9.3, h: 2.5, b: 0, mat: 'metal' }, { x0: -4.5, x1: -0.9, z0: 9.5, z1: 11.5, h: 2.5, b: 0, mat: 'metal' }, { x0: -0.9, x1: 0.4, z0: 10, z1: 11.5, h: 1.2, b: 0, mat: 'concrete' }, { x0: -12.6, x1: -11.3, z0: -11.5, z1: -10, h: 1.2, b: 0, mat: 'concrete' },
];
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const a = 5.6, b = 8.8; o.push({ x0: hall - 6.4 + i * 0.8, x1: hall, z0: s < 0 ? -b : a, z1: s < 0 ? -a : b, h: 0.3 * (i + 1), b: 0.3 * i, mat: 'planter' }); } // stairs
  for (const x of [-18, -12, -6, 0, 6]) for (const s of [-1, 1]) o.push({ x0: x - 0.38, x1: x + 0.38, z0: s * 5.2 - 0.38, z1: s * 5.2 + 0.38, h: roof + 9, b: 0, mat: 'parapet' }); // columns
  o.push(...run(hall, hall + 0.14, -P, P, deck), ...run(-10, -5, 8.9, 9.1, 0), ...run(1.6, 6.6, -9.1, -8.9, 0), ...run(-22, -17, 8.2, 8.4, 0), ...run(hall + 2.6, hall + 2.8, -7.4, 7.4, deck)); return o; };
const LASTSTOP: ArenaMap = {
  id: 'station', name: 'Last Stop', line: 'No way to fall off. Get off the tracks when the lights turn red.', off: 'onto the tracks', won: 'The station is yours', takes: 'takes the station', leave: 'Leave the station', go: 'Heading underground',
  plates: [{ x0: -STOP.x - 2, x1: STOP.x + 2, z0: -STOP.z - 2, z1: STOP.z + 2, y: STOP.bed, zone: 0 }], holes: [], ramps: [], rounds: [],
  pads: [{ x: -20.6, z: -5.6, y: 0, r: 0.95, to: [-13.4, -10.2, 2.5], vy: 13.5 }, { x: -20.6, z: 5.4, y: 0, r: 0.95, to: [-15, -5.5, 0], vy: 13 }],
  spots: [{ x: -3, z: 0, centre: true }, { x: 18.6, z: 0, centre: true }, { x: -9, z: -7.4 }, { x: 3.5, z: -6.8 }, { x: -14.5, z: 7.2 }, { x: 3.6, z: 7.2 }, { x: 19.4, z: 9.2 }, { x: -14.5, z: -10.4 }],
  solids: stationSolids(),
  props: [p('bin', -17.2, -6.4, 0.2), p('bin', 1.1, -6.2, 1), p('bin', -6.8, 6.4, 0.4), p('bin', 5.1, 6.3, 0.8), p('bags', -10.3, -10.6, 0.3), p('bags', 7.9, 10.8, 1.2), p('utility', -19.6, -11, 0), p('utility', 7.4, -11, 0), p('utility', -12.2, 11, 3.14), p('crate', 12.4, -10.4, 0.2), p('crate', 13.5, -10.6, 1.3), p('crate', 12.9, -10.5, 0.7, 0.9), p('crate', 13.4, 10.5, 0.4), p('drum', 11.8, 10.7, 0.6), p('barrel', 14.6, 10.3, 1.1),
    p('barrier', -21.6, 1.7, 1.57, STOP.bed), p('barrier', -21.6, -1.7, 1.57, STOP.bed), p('barrel', 14.4, 2.5, 0.3, STOP.bed), p('bin', 22.2, 3.9, 0.3, STOP.deck), p('bin', 16.3, -4.4, 1.3, STOP.deck), p('generator', -8.8, -11, 0), p('gas', -7.9, -11, 0.5), p('barrier', 9.8, -4, 0), p('barrier', -9, 4, 0)],
  spawns: [[-4, -7], [-9, 6.4], [6.6, -7], [3, 6.4], [-16, -7], [-16, 6.4], [19.4, 4], [11, 4.4], [19.4, -5], [-20, -8.6], [9, 9.6]],
  hubs: [[-2, -7]], links: [], drop: 4.6, hazard: { kind: 'train', name: 'Train', every: 1620, warn: 170 }, blocks: [[-90, 90, STOP.roof - 0.25, 90, -90, 90]], rain: false,
};
/** The square downtown, with the same walls, cars and lamp posts people walk around when nobody is fighting. */
const SQUARE: ArenaMap = {
  id: 'plaza', name: 'The square', line: 'Everybody minds their own business until somebody gets hit.', off: 'out of the square', won: 'The square is yours', takes: 'takes the square', leave: 'Leave the square', go: 'Walking downtown',
  plates: [{ x0: -CITY.x - 2, x1: CITY.x + 2, z0: -CITY.z - 2, z1: CITY.z + 2, y: 0, zone: 0 }], holes: [], ramps: [], rounds: [], pads: [], spots: [], props: [],
  solids: [...CITY_SOLID.map((b): Solid => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, h: b.h, b: 0, mat: b.h > 50 && b.x1 - b.x0 > 3 ? 'brick' : 'planter' })),
    ...[-1, 1].flatMap((s): Solid[] => [{ x0: Math.min(s * CITY.x, s * (CITY.x + 2)), x1: Math.max(s * CITY.x, s * (CITY.x + 2)), z0: -CITY.z, z1: CITY.z, h: 99, b: 0, mat: 'brick' }, { x0: -CITY.x, x1: CITY.x, z0: Math.min(s * CITY.z, s * (CITY.z + 2)), z1: Math.max(s * CITY.z, s * (CITY.z + 2)), h: 99, b: 0, mat: 'brick' }])],
  spawns: [[0, 10.6], [-6, 4], [6, 4], [-4, -6], [5, -4], [-11, 2], [11.5, 1], [0, 16], [-8.5, 9], [9, 9.5], [0, -2]], hubs: [[0, 6]], links: [],
  drop: 13, hazard: { kind: 'none', name: '', every: 1e9, warn: 0 }, blocks: [], rain: true,
};
export const MAPS: Record<MapId, ArenaMap> = { roof: LEVEL9, freight: FREIGHT, station: LASTSTOP, plaza: SQUARE };
/** The maps a match can be on. */
export const MAP_IDS: readonly MapId[] = ['roof', 'freight', 'station'];
