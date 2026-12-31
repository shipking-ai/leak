// Level Nine rooftop: collision, breakable props and spawn points. Shared by the simulation and the 3D scene, so
// what you see is what you hit. Units are metres; the roof surface is y = 0 and the street is far below.
export interface Solid { x0: number; x1: number; z0: number; z1: number; h: number; mat: 'concrete' | 'brick' | 'metal' | 'parapet'; }
export type PropKind = 'crate' | 'barrel' | 'drum' | 'gas' | 'ac' | 'barrier' | 'bin' | 'generator' | 'utility' | 'bags';
export interface PropDef { k: PropKind; x: number; z: number; yaw: number; y?: number; }

export const HALF = { x: 18, z: 14 };
const T = 0.45, PH = 1.05;
export const GAP = { x0: -3.2, x1: 3.4 };
export const SOLIDS: Solid[] = [
  // parapet, with a stretch of the south side already smashed out
  { x0: -HALF.x - T, x1: HALF.x + T, z0: -HALF.z - T, z1: -HALF.z, h: PH, mat: 'parapet' },
  { x0: -HALF.x - T, x1: GAP.x0, z0: HALF.z, z1: HALF.z + T, h: PH, mat: 'parapet' },
  { x0: GAP.x1, x1: HALF.x + T, z0: HALF.z, z1: HALF.z + T, h: PH, mat: 'parapet' },
  { x0: -HALF.x - T, x1: -HALF.x, z0: -HALF.z, z1: HALF.z, h: PH, mat: 'parapet' },
  { x0: HALF.x, x1: HALF.x + T, z0: -HALF.z, z1: HALF.z, h: PH, mat: 'parapet' },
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
];
export const SPAWNS: [number, number][] = [[0, -5.5], [-6.5, 1.5], [6.5, 1], [0, 7.5], [-6, 9.5], [13.5, 1], [-13, -9.5], [3.5, -10.5]];
