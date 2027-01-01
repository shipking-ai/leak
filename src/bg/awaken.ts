// What every fighter turns into when they awaken: four new moves each, with fresh cooldowns, for as long as it lasts.
// Same rules as skills.ts (frame data at 60 Hz). KEYS animates them and LOOKS says where their element shows up.
import type { Key } from '../game/anim';
import type { CharId } from '../game/moves';
import type { Blast, HitDef, Shot, Skill } from './skills';

const h = (at: number, fwd: number, r: number, dmg: number, stun: number, kb: number, up: number, w: number, o: Partial<HitDef> = {}): HitDef => ({ at, fwd, r, dmg, stun, kb, up, w, ...o });
type Bk = Blast['kind'];
/** A march of blasts straight ahead. */
const line = (n: number, at: number, gap: number, f0: number, df: number, r: number, dmg: number, kind: Bk, o: Partial<Blast> = {}): Blast[] => Array.from({ length: n }, (_, i) => ({ at: at + i * gap, fwd: f0 + i * df, side: 0, r, dmg, stun: 32, kb: 5, up: 6, kind, ...o }));
/** Blasts standing in a circle round the fighter. */
const round = (n: number, at: number, gap: number, R: number, r: number, dmg: number, kind: Bk, o: Partial<Blast> = {}): Blast[] => Array.from({ length: n }, (_, i) => ({ at: at + i * gap, fwd: Math.cos((i / n) * 6.283) * R, side: Math.sin((i / n) * 6.283) * R, r, dmg, stun: 32, kb: 7, up: 8, kind, ...o }));
/** Blasts that come down on whoever is near. */
const rings = (n: number, at: number, gap: number, kind: Bk, dmg: number, r = 2, o: Partial<Blast> = {}): Blast[] => Array.from({ length: n }, (_, i) => round(5 + i * 2, at + i * gap, 0, 2.4 + i * 2.3, r, dmg, kind, { kb: 9, up: 11, brk: true, ...o })).flat();
const rain = (n: number, at: number, gap: number, r: number, dmg: number, kind: Bk, o: Partial<Blast> = {}): Blast[] => Array.from({ length: n }, (_, i) => ({ at: at + i * gap, fwd: 3 + (i % 3) * 1.3, side: [0, 2, -2][i % 3], r, dmg, stun: 34, kb: 3, up: 5, seek: true, brk: true, kind, ...o }));
const fan = (n: number, at: number, gap: number, spread: number, s: Omit<Shot, 'at' | 'yaw'>): Shot[] => Array.from({ length: n }, (_, i) => ({ ...s, at: at + i * gap, yaw: n < 2 ? 0 : (i / (n - 1) - 0.5) * spread }));

type Set4 = [Skill, Skill, Skill, Skill];
export const AWK: Partial<Record<CharId, Set4>> = {
  0: [ // ROOK: the shadow stops being an arm
    { id: 'aw0a', name: 'Six Hands', dur: 66, cd: 360, range: 7, hits: [h(12, 1, 1.1, 2.4, 24, 0.4, 0, 0.35, { to: 42, every: 5, len: 5.6 }), h(49, 1, 1.4, 9, 34, 15, 6, 1.2, { to: 52, len: 6.2, brk: true })] },
    { id: 'aw0b', name: 'Undergrowth', dur: 62, cd: 420, range: 11, blasts: line(6, 17, 3, 1.8, 1.7, 1.5, 7, 'shadow', { brk: true, up: 9 }) },
    { id: 'aw0c', name: 'Step Into Me', dur: 58, cd: 420, range: 11, inv: [4, 26], blink: { a: 7, b: 22, how: 'under' }, hits: [h(25, 0, 2.6, 16, 34, 6, 14, 1.3, { to: 29, radial: true, brk: true })] },
    { id: 'aw0d', name: 'Nobody Leaves', dur: 86, cd: 600, range: 7, armor: [0, 62], hits: [h(16, 0, 7, 2, 24, -6, 0, 0.3, { to: 52, every: 9, radial: true, brk: true }), h(62, 0, 4.4, 18, 42, 17, 8, 1.5, { to: 66, radial: true, brk: true })] },
  ],
  1: [ // CABLE: the whole grid, through two hands
    { id: 'aw1a', name: 'High Voltage', dur: 52, cd: 360, range: 10, hits: [h(17, 1, 1.1, 15, 48, 5, 3, 1.1, { to: 22, len: 9.4, brk: true, chain: 3 })] },
    { id: 'aw1b', name: 'Dropped Line', dur: 74, cd: 480, range: 9, leap: { at: 10, air: 30, h: 4 }, land: h(0, 0, 4.8, 21, 38, 8, 12, 1.5, { radial: true, brk: true, otg: true }) },
    { id: 'aw1c', name: 'Substation', dur: 72, cd: 540, range: 6, armor: [0, 50], blasts: round(8, 20, 3, 3, 1.7, 8, 'bolt', { brk: true }) },
    { id: 'aw1d', name: 'Lights Out', dur: 54, cd: 540, range: 5, armor: [3, 24], go: [[5, 20, 15]], hits: [h(8, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 20, grab: true, brk: true })], grab: { dur: 78, rel: 50, dmg: 20, kb: 16, up: 9, tick: [7, 1.6], path: [[0, 0.85, 0.1], [14, 0.8, 0.9], [44, 0.8, 1.0], [50, 1.1, 0.5]], chain: 2 } },
  ],
  2: [ // BLASTFORGE: every door open
    { id: 'aw2a', name: 'Slag Storm', dur: 50, cd: 0, range: 15, shots: fan(5, 12, 4, 0.5, { speed: 24, r: 0.6, life: 70, dmg: 8, stun: 26, kb: 8, up: 5, boom: 2.2, kind: 'slag' }) },
    { id: 'aw2b', name: 'Pour', dur: 70, cd: 420, range: 12, armor: [0, 56], blasts: line(7, 20, 4, 2, 1.55, 1.7, 7, 'lava', { brk: true, up: 8 }) },
    { id: 'aw2c', name: 'Furnace Door', dur: 74, cd: 480, range: 6, armor: [0, 60], hits: [h(18, 1.4, 1.9, 3, 26, 1, 0, 0.5, { to: 50, every: 6, len: 4.4, brk: true }), h(56, 1.4, 2.2, 10, 36, 18, 7, 1.3, { to: 59, len: 4.6, brk: true })] },
    { id: 'aw2d', name: 'Falling Forge', dur: 84, cd: 600, range: 10, leap: { at: 14, air: 34, h: 5.5 }, land: h(0, 0, 5.6, 26, 42, 12, 11, 1.6, { radial: true, brk: true, otg: true }) },
  ],
  3: [ // CIPHER: in pieces, and all of them sharp
    { id: 'aw3a', name: 'All My Pieces', dur: 54, cd: 360, range: 13, shots: fan(9, 12, 2, 1.1, { speed: 25, r: 0.5, life: 50, dmg: 5, stun: 24, kb: 4, up: 2, kind: 'shard' }) },
    { id: 'aw3b', name: 'Through the Pane', dur: 50, cd: 360, range: 10, inv: [4, 24], blink: { a: 8, b: 16, how: 'through' }, hits: [h(18, -3.2, 1.7, 17, 40, 6, 5, 1.2, { to: 23, len: 5, brk: true })] },
    { id: 'aw3c', name: 'Cut Glass Floor', dur: 66, cd: 480, range: 7, blasts: [...round(6, 18, 2, 2.2, 1.5, 6, 'glass', { brk: true }), ...round(9, 32, 2, 4.6, 1.5, 7, 'glass', { brk: true })] },
    { id: 'aw3d', name: 'Kaleidoscope', dur: 78, cd: 540, range: 5, inv: [6, 52], hits: [h(10, 0, 3.4, 2.6, 24, -1, 0, 0.35, { to: 50, every: 5, radial: true, brk: true }), h(58, 0, 3.8, 11, 38, 16, 7, 1.4, { to: 61, radial: true, brk: true })] },
  ],
  4: [ // BLOOD KING: the crown is not for show
    { id: 'aw4a', name: 'Red Rain', dur: 66, cd: 420, range: 11, blasts: rain(6, 20, 5, 1.8, 8, 'blood') },
    { id: 'aw4b', name: 'Bloodline', dur: 60, cd: 420, range: 9, hits: [h(16, 1, 1, 4, 32, 0, 0, 0.5, { to: 26, every: 5, len: 8, pull: true, leech: 0.6 }), h(36, 1, 1.7, 14, 36, 14, 8, 1.3, { to: 40, leech: 0.6, brk: true })] },
    { id: 'aw4c', name: 'Throne Room', dur: 72, cd: 540, range: 6, armor: [0, 52], blasts: [...round(6, 20, 1, 2.4, 1.7, 8, 'blood', { brk: true }), ...round(8, 34, 1, 4.6, 1.8, 10, 'blood', { brk: true, up: 11 })] },
    { id: 'aw4d', name: 'Kneel', dur: 54, cd: 600, range: 5, armor: [3, 22], go: [[5, 18, 14]], hits: [h(8, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 18, grab: true, brk: true })], grab: { dur: 84, rel: 58, dmg: 24, kb: 8, up: 11, tick: [9, 2], leech: 0.6, path: [[0, 0.9, 0.1], [12, 0.85, -0.15], [46, 0.85, -0.15], [54, 0.9, 1.0], [58, 1, 0.9]] } },
  ],
  5: [ // VOLTSTRIKE: the storm stops waiting for him to point
    { id: 'aw5a', name: 'Forked Sky', dur: 60, cd: 360, range: 13, blasts: rain(6, 16, 5, 1.7, 9, 'bolt') },
    { id: 'aw5b', name: 'Railrunner', dur: 54, cd: 360, range: 11, inv: [5, 30], go: [[6, 28, 27]], hits: [h(7, 0.5, 1.7, 9, 38, 4, 7, 1, { to: 28, every: 11, brk: true, chain: 2 })] },
    { id: 'aw5c', name: 'Three Suns', dur: 60, cd: 480, range: 13, shots: fan(3, 16, 7, 0.7, { speed: 7.5, r: 1, life: 110, dmg: 4, stun: 24, kb: 1, up: 0, every: 14, kind: 'orb', chain: 1 }) },
    { id: 'aw5d', name: 'Storm Cage', dur: 86, cd: 600, range: 7, armor: [0, 64], hits: [h(16, 0, 6, 2.4, 26, -4, 0, 0.3, { to: 54, every: 8, radial: true, brk: true }), h(64, 0, 5.4, 18, 42, 12, 13, 1.5, { to: 68, radial: true, brk: true, chain: 2 })] },
  ],
  6: [ // HALF SWORD with a whole sword, and nobody else's power in it
    { id: 'aw6a', name: 'Long Cut', dur: 60, cd: 360, range: 14, shots: fan(3, 15, 11, 0.12, { speed: 23, r: 1, life: 54, dmg: 9, stun: 30, kb: 6, up: 3, brk: true, kind: 'edge' }) },
    { id: 'aw6b', name: 'Straight Through', dur: 50, cd: 360, range: 10, inv: [5, 24], blink: { a: 10, b: 17, how: 'through' }, hits: [h(19, -3.4, 1.7, 18, 42, 5, 6, 1.3, { to: 24, len: 5.4, brk: true })] },
    { id: 'aw6c', name: 'Full Circle', dur: 70, cd: 480, range: 5, go: [[10, 46, 5]], hits: [h(11, 0, 3.4, 4, 26, 1.5, 0, 0.5, { to: 46, every: 9, radial: true, brk: true }), h(53, 0.4, 3.8, 12, 36, 17, 7, 1.3, { to: 56, radial: true, brk: true })] },
    { id: 'aw6d', name: 'Buried to the Hilt', dur: 78, cd: 540, range: 9, leap: { at: 12, air: 30, h: 4.4 }, land: h(0, 1, 4.2, 25, 42, 9, 12, 1.6, { radial: true, brk: true, otg: true }), blasts: line(4, 46, 3, 3, 1.6, 1.5, 5, 'star', { brk: true }) },
  ],
  7: [ // COLDFORGE: the weather, not the smith
    { id: 'aw7a', name: 'Hailstorm', dur: 64, cd: 360, range: 13, shots: fan(10, 12, 3, 0.55, { speed: 24, r: 0.55, life: 56, dmg: 4.5, stun: 22, kb: 3, up: 1, kind: 'ice' }) },
    { id: 'aw7b', name: 'Avalanche', dur: 72, cd: 480, range: 12, armor: [0, 54], blasts: line(7, 19, 3, 2, 1.6, 1.9, 7, 'ice', { brk: true, up: 9 }) },
    { id: 'aw7c', name: 'Cold Front', dur: 70, cd: 600, range: 6, hits: [h(22, 0, 6.4, 8, 90, 0, 0, 0.9, { to: 28, radial: true, brk: true, ice: true })] },
    { id: 'aw7d', name: 'Iceberg', dur: 82, cd: 600, range: 9, leap: { at: 14, air: 32, h: 5 }, land: h(0, 0, 5.2, 25, 42, 12, 11, 1.6, { radial: true, brk: true, otg: true }) },
  ],
  8: [ // EPOCHUS: done holding back
    { id: 'aw8a', name: 'Falling Sky', dur: 72, cd: 420, range: 14, blasts: rain(8, 18, 5, 2, 8, 'star') },
    { id: 'aw8b', name: 'Three Moons', dur: 64, cd: 480, range: 13, shots: fan(3, 18, 8, 0.8, { speed: 6.5, r: 1.1, life: 110, dmg: 4, stun: 26, kb: 1, up: 0, every: 12, draw: 4, kind: 'void' }) },
    { id: 'aw8c', name: 'Ten Times Heavier', dur: 84, cd: 600, range: 8, armor: [0, 64], hits: [h(16, 0, 8, 2.4, 28, -3, 0, 0.3, { to: 54, every: 9, radial: true, brk: true, otg: true }), h(63, 0, 8, 19, 46, 2, 16, 1.5, { to: 67, radial: true, brk: true, otg: true })] },
    { id: 'aw8d', name: 'Somewhere Else', dur: 56, cd: 420, range: 12, inv: [4, 30], blink: { a: 8, b: 22, how: 'under' }, hits: [h(26, 0, 3.4, 21, 40, 14, 9, 1.5, { to: 30, radial: true, brk: true })] },
  ],
  9: [ // LAVA EYES: both eyes, all the way open
    { id: 'aw9a', name: 'Wide Awake', dur: 70, cd: 420, range: 12, hits: [h(16, 1, 1.1, 3.2, 26, 0.6, 0, 0.5, { to: 46, every: 5, len: 11, brk: true }), h(51, 1, 1.4, 9, 36, 15, 7, 1.3, { to: 55, len: 11, brk: true })] },
    { id: 'aw9b', name: 'Boil Over', dur: 70, cd: 480, range: 7, blasts: [...round(6, 18, 1, 2.3, 1.6, 7, 'lava', { brk: true }), ...round(9, 32, 1, 4.6, 1.7, 9, 'lava', { brk: true, up: 10 })] },
    { id: 'aw9c', name: 'Graduation', dur: 84, cd: 420, range: 5, go: [[5, 58, 5]], hits: [h(9, 1.1, 1.3, 2.6, 24, 0.6, 0, 0.35, { to: 54, every: 5 }), h(62, 1.3, 1.7, 12, 38, 18, 7, 1.4, { to: 65, brk: true })] },
    { id: 'aw9d', name: 'The Vault', dur: 78, cd: 540, range: 10, leap: { at: 12, air: 30, h: 4.8 }, land: h(0, 0, 4.8, 23, 42, 10, 12, 1.5, { radial: true, brk: true, otg: true }) },
  ],
  10: [ // SKULL BASH: the dragons do not need him to throw them any more
    { id: 'aw10a', name: 'Pack of Dragons', dur: 66, cd: 420, range: 14, shots: fan(4, 16, 7, 0.9, { speed: 15, r: 1.05, life: 70, dmg: 9, stun: 30, kb: 9, up: 7, boom: 2.4, kind: 'drake' }) },
    { id: 'aw10b', name: 'Headlong', dur: 62, cd: 420, range: 11, armor: [3, 40], go: [[10, 36, 20]], hits: [h(11, 0.9, 1.6, 7, 34, 8, 4, 0.9, { to: 36, every: 8, brk: true }), h(40, 1, 2.2, 14, 38, 20, 8, 1.5, { to: 43, brk: true })] },
    { id: 'aw10c', name: 'Nest', dur: 78, cd: 540, range: 7, armor: [0, 60], blasts: [...round(6, 22, 2, 2.4, 1.8, 8, 'drake', { brk: true }), ...round(8, 40, 1, 4.8, 1.9, 10, 'drake', { brk: true, up: 11 })] },
    { id: 'aw10d', name: 'Extinction', dur: 92, cd: 660, range: 10, armor: [0, 60], leap: { at: 16, air: 36, h: 5.6 }, land: h(0, 0, 6.2, 31, 46, 14, 12, 1.6, { radial: true, brk: true, otg: true }) },
  ],
  11: [ // SHIP KING: the sea comes up to meet him
    { id: 'aw11a', name: 'Man the Guns', dur: 74, cd: 360, range: 14, armor: [0, 70], blasts: rain(18, 12, 3, 2.6, 15, 'sea', { up: 9 }) },
    { id: 'aw11b', name: 'Ramming Speed', dur: 62, cd: 330, range: 16, inv: [4, 42], go: [[10, 38, 27]], hits: [h(11, 1, 2.4, 9, 36, 10, 6, 1, { to: 38, every: 7, brk: true }), h(40, 1.4, 3.4, 30, 46, 27, 11, 1.7, { to: 44, brk: true, otg: true })] },
    { id: 'aw11c', name: 'Maelstrom', dur: 92, cd: 480, range: 14, armor: [0, 92], hits: [h(10, 0, 13, 3, 28, -10, 0, 0.3, { to: 58, every: 7, radial: true, brk: true }), h(66, 0, 8.5, 44, 56, 16, 22, 1.7, { to: 71, radial: true, brk: true, otg: true })] },
    { id: 'aw11d', name: 'Kraken', dur: 88, cd: 540, range: 12, armor: [0, 80], blasts: [...round(6, 20, 1, 3, 2.2, 13, 'sea', { brk: true, up: 13 }), ...round(9, 34, 1, 6.2, 2.4, 17, 'sea', { brk: true, up: 15 }), ...round(12, 50, 1, 9.6, 2.6, 21, 'sea', { brk: true, up: 17 })] },
  ],
  12: [ // WOCKEE: eclipse
    { id: 'aw12a', name: 'Every Second', dur: 70, cd: 300, range: 9, armor: [0, 62], hits: [h(10, 1, 2.2, 3.4, 26, 0.5, 0, 0.35, { to: 46, every: 3, len: 7, brk: true }), h(54, 1, 2.6, 24, 46, 22, 9, 1.6, { to: 58, len: 8, brk: true, otg: true })] },
    { id: 'aw12b', name: 'Shooting Stars', dur: 78, cd: 360, range: 15, armor: [0, 74], blasts: rain(22, 12, 2, 2.4, 13, 'moon', { up: 8 }) },
    { id: 'aw12c', name: 'Blackout', dur: 92, cd: 480, range: 14, armor: [0, 92], hits: [h(10, 0, 14, 3, 30, -11, 0, 0.3, { to: 58, every: 7, radial: true, brk: true }), h(66, 0, 9, 46, 56, 18, 20, 1.7, { to: 71, radial: true, brk: true, otg: true })] },
    { id: 'aw12d', name: 'Half a Moon', dur: 76, cd: 480, range: 18, armor: [0, 60], shots: [{ at: 26, yaw: 0, speed: 24, r: 3.4, life: 60, every: 6, dmg: 14, stun: 36, kb: 9, up: 8, brk: true, kind: 'moon' }, { at: 38, yaw: 0, speed: 28, r: 3.4, life: 60, every: 6, dmg: 14, stun: 36, kb: 12, up: 10, brk: true, kind: 'moon' }] },
  ],
  13: [ // CASSIAN: the jacket comes off
    { id: 'aw13a', name: 'Empty the Magazine', dur: 66, cd: 360, range: 14, shots: fan(10, 12, 4, 0.3, { speed: 46, r: 0.6, life: 26, dmg: 4, stun: 26, kb: 2.5, up: 0, brk: true, kind: 'bullet' }) },
    { id: 'aw13b', name: 'Power Lines', dur: 68, cd: 480, range: 11, blasts: rain(6, 22, 5, 1.8, 8, 'bolt') },
    { id: 'aw13c', name: 'Seven-Second Window', dur: 54, cd: 420, range: 11, inv: [4, 28], blink: { a: 8, b: 20, how: 'through' }, hits: [h(23, 0, 2.5, 18, 42, 10, 8, 1.3, { to: 27, radial: true, brk: true })] },
    { id: 'aw13d', name: 'Autopsy', dur: 88, cd: 540, range: 5, go: [[5, 58, 5]], hits: [h(9, 1.1, 1.4, 2.8, 24, 0.6, 0, 0.35, { to: 54, every: 5, brk: true }), h(64, 1.3, 1.8, 13, 40, 18, 7, 1.5, { to: 67, brk: true })] },
  ],
  14: [ // SILHOUETTE: more of her than there should be
    { id: 'aw14a', name: 'Five of Her', dur: 74, cd: 360, range: 6, inv: [6, 44], hits: [h(12, 0, 3.8, 3.2, 26, -0.5, 0, 0.4, { to: 46, every: 6, radial: true, brk: true }), h(54, 0, 4, 12, 38, 15, 7, 1.4, { to: 57, radial: true, brk: true })] },
    { id: 'aw14b', name: 'Crossing', dur: 54, cd: 360, range: 14, shots: [-0.16, 0.16, 0].map((yaw, i) => ({ at: 14 + i * 8, yaw, speed: 24, r: 1.1, life: 48, dmg: 8, stun: 30, kb: 6, up: 3, brk: true, kind: 'edge' as const })) },
    { id: 'aw14c', name: 'Behind You', dur: 54, cd: 360, range: 12, inv: [4, 26], blink: { a: 7, b: 20, how: 'under' }, hits: [h(23, 0.4, 2.3, 18, 44, 5, 12, 1.3, { to: 27, brk: true })] },
    { id: 'aw14d', name: 'Nightfall', dur: 82, cd: 540, range: 8, armor: [0, 62], hits: [h(18, 0, 7.4, 2, 26, -7, 0, 0.3, { to: 50, every: 8, radial: true, brk: true })], blasts: round(9, 60, 1, 3.6, 2.1, 11, 'shadow', { brk: true, up: 11 }) },
  ],
  15: [ // THE WIDOW: everybody in the building is in the web
    { id: 'aw15a', name: 'The Whole Web', dur: 84, cd: 480, range: 9, armor: [0, 66], hits: [h(16, 0, 9, 2.4, 30, -3.5, 0, 0.3, { to: 50, every: 8, radial: true, brk: true }), h(62, 0, 4.4, 17, 42, 15, 10, 1.5, { to: 66, radial: true, brk: true })] },
    { id: 'aw15b', name: 'Chandelier', dur: 66, cd: 420, range: 12, blasts: rain(7, 20, 4, 1.8, 7, 'ice') },
    { id: 'aw15c', name: 'Severance', dur: 54, cd: 540, range: 5, armor: [3, 22], go: [[5, 18, 14]], hits: [h(8, 0.9, 1.3, 3, 30, 0, 0, 0.4, { to: 18, grab: true, brk: true })], grab: { dur: 84, rel: 58, dmg: 22, kb: 14, up: 10, tick: [8, 2], leech: 0.5, path: [[0, 0.95, 0.1], [14, 1, 0.8], [50, 1, 0.95], [58, 1.1, 0.5]] } },
    { id: 'aw15d', name: 'Purge', dur: 74, cd: 540, range: 8, armor: [0, 56], blasts: [...round(6, 22, 1, 2.4, 1.8, 8, 'lava', { brk: true }), ...round(9, 36, 1, 5, 1.9, 10, 'lava', { brk: true, up: 11 })] },
  ],
  16: [ // VEX: she has been chewing this piece all night
    { id: 'aw16a', name: 'Sugar Rush', dur: 80, cd: 360, range: 7, inv: [4, 14], go: [[4, 56, 8]], hits: [h(8, 1, 1.6, 2.3, 24, 0.5, 0, 0.3, { to: 54, every: 4, brk: true }), h(60, 1.2, 2.2, 12, 38, 17, 8, 1.4, { to: 64, brk: true })] },
    { id: 'aw16b', name: 'Biggest Bubble', dur: 58, cd: 480, range: 12, shots: [{ at: 26, speed: 8, r: 1.9, life: 90, dmg: 24, stun: 60, kb: 9, up: 13, boom: 4.4, brk: true, kind: 'gum' }] },
    { id: 'aw16c', name: 'Trojan Horse', dur: 54, cd: 420, range: 12, inv: [4, 26], blink: { a: 7, b: 19, how: 'under' }, hits: [h(22, 0.3, 2.4, 19, 46, 6, 13, 1.4, { to: 26, brk: true })] },
    { id: 'aw16d', name: 'Three Dozen Knives', dur: 74, cd: 540, range: 12, inv: [3, 14], shots: [0, 1, 2].flatMap((k) => fan(7, 14 + k * 12, 0, 0.7 + k * 0.25, { speed: 32, r: 0.6, life: 34, dmg: 3.6, stun: 26, kb: 2.5, up: 1, brk: true, kind: 'knife' })) },
  ],
  17: [ // GUNNER: he has opened the crate
    { id: 'aw17a', name: 'Belt Fed', dur: 86, cd: 420, range: 14, armor: [0, 76], shots: fan(14, 14, 4, 0.34, { speed: 48, r: 0.65, life: 26, dmg: 4, stun: 26, kb: 3, up: 0, brk: true, kind: 'bullet' }) },
    { id: 'aw17b', name: 'Danger Close', dur: 78, cd: 480, range: 9, armor: [0, 60], blasts: [...round(5, 24, 1, 2.7, 2, 9, 'fire', { brk: true, up: 9 }), ...round(8, 42, 1, 5.4, 2.1, 10, 'fire', { brk: true, up: 10 })] },
    { id: 'aw17c', name: 'Through the Wall', dur: 78, cd: 540, range: 20, armor: [0, 46], go: [[39, 50, -9]], shots: [{ at: 38, speed: 70, r: 1.3, life: 28, dmg: 20, stun: 48, kb: 24, up: 8, every: 9, brk: true, kind: 'round' }] },
    { id: 'aw17d', name: 'Fence Post', dur: 72, cd: 420, range: 5.5, armor: [0, 52], go: [[8, 44, 7]], hits: [h(16, 0.4, 3, 9, 30, 1, 0, 1, { to: 21, radial: true, brk: true }), h(30, 0.4, 3, 9, 30, 1, 0, 1, { to: 35, radial: true, brk: true }), h(48, 1, 3, 15, 42, 20, 9, 1.6, { to: 53, radial: true, brk: true })] },
  ],
  18: [ // ECHO: every line she has laid goes tight at once
    { id: 'aw18a', name: 'Whole Spool', dur: 66, cd: 360, range: 12, armor: [0, 40], hits: [h(15, 1, 1.3, 5, 36, 0, 0, 0.6, { to: 21, len: 12.5, pull: true, brk: true }), h(30, 0.8, 2.6, 5, 28, 0, 0, 0.5, { to: 42, every: 6, brk: true }), h(48, 1, 2.6, 13, 42, 18, 9, 1.5, { to: 53, brk: true })] },
    { id: 'aw18b', name: 'Minefield', dur: 66, cd: 480, range: 10, inv: [3, 14], blasts: [...line(4, 20, 4, 2.4, 2, 2, 7, 'wire', { brk: true, up: 9 }), ...round(6, 40, 1, 4.6, 2, 8, 'wire', { brk: true, up: 10 })] },
    { id: 'aw18c', name: 'Three Continents', dur: 60, cd: 420, range: 15, inv: [4, 32], blink: { a: 7, b: 23, how: 'under' }, hits: [h(27, 0.3, 2.5, 19, 48, 7, 13, 1.5, { to: 31, brk: true })] },
    { id: 'aw18d', name: 'Under the Waterfall', dur: 84, cd: 540, range: 11, inv: [6, 20], leap: { at: 9, air: 34, h: 6 }, land: h(0, 0.3, 4.6, 24, 48, 15, 13, 1.7, { radial: true, brk: true }) },
  ],
  19: [ // MARCUS: he has taken the coat off
    { id: 'aw19a', name: 'Second Lesson', dur: 64, cd: 330, range: 9, armor: [0, 46], go: [[7, 15, 30], [26, 34, 30]], hits: [h(11, 1, 1.9, 10, 40, 2, 0, 1.2, { to: 16, brk: true }), h(30, 1.1, 2.1, 17, 44, 20, 7, 1.6, { to: 35, brk: true })] },
    { id: 'aw19b', name: 'Muscle Memory', dur: 86, cd: 480, range: 6.5, armor: [0, 72], go: [[5, 60, 7]], hits: [h(9, 1, 1.9, 3.6, 26, 0.4, 0, 0.5, { to: 58, every: 6, brk: true }), h(66, 1.1, 2.3, 13, 44, 22, 9, 1.7, { to: 71, brk: true })] },
    { id: 'aw19c', name: 'Dead Man Walking', dur: 62, cd: 420, range: 14, inv: [3, 30], blink: { a: 6, b: 22, how: 'under' }, hits: [h(26, 0.5, 2.3, 22, 52, 9, 4, 1.7, { to: 30, brk: true })] },
    { id: 'aw19d', name: 'Shallow Grave', dur: 76, cd: 540, range: 7, armor: [0, 56], go: [[10, 26, 11]], hits: [h(32, 0.4, 3.9, 23, 50, 8, 13, 1.8, { to: 38, radial: true, brk: true, otg: true })] },
  ],
  20: [ // REFLECT: the arm is doing it by itself now
    { id: 'aw20a', name: 'Two Hundred Eyes', dur: 76, cd: 390, range: 13, shots: [0, 1, 2].flatMap((n) => fan(7, 14 + n * 11, 0, 0.6 + n * 0.3, { speed: 28, r: 0.65, life: 38, dmg: 3.6, stun: 27, kb: 3, up: 1, brk: true, kind: 'mirror' })) },
    { id: 'aw20b', name: 'Every Door at Once', dur: 62, cd: 420, range: 14, inv: [4, 30], blink: { a: 7, b: 20, how: 'under' }, hits: [h(24, 0.5, 2.5, 19, 48, 17, 9, 1.6, { to: 29, brk: true })], blasts: round(5, 26, 0, 3, 2, 6, 'mirror', { brk: true }) },
    { id: 'aw20c', name: 'The Wall Looks Back', dur: 76, cd: 540, range: 10, armor: [0, 54], blasts: [...line(4, 22, 4, 2.4, 2.1, 2.2, 8, 'mirror', { brk: true, up: 8 }), ...round(8, 44, 1, 5, 2.1, 9, 'mirror', { brk: true, up: 11 })] },
    { id: 'aw20d', name: 'Seven More Years', dur: 72, cd: 540, range: 16, armor: [0, 40], shots: [{ at: 28, speed: 12, r: 2.4, life: 96, dmg: 8, stun: 32, kb: 2, up: 3, every: 8, brk: true, kind: 'mirror' }] },
  ],
  21: [ // GRAVITY KID: the training weights are off
    { id: 'aw21a', name: 'Whole City Block', dur: 74, cd: 390, range: 15, armor: [0, 44], shots: [{ at: 30, speed: 19, r: 2, life: 70, dmg: 26, stun: 46, kb: 15, up: 11, boom: 4.2, brk: true, kind: 'rock' }] },
    { id: 'aw21b', name: 'Ceiling, Floor', dur: 80, cd: 510, range: 8, armor: [0, 60], hits: [h(18, 0, 5.6, 6, 40, 0, 16, 1, { to: 22, radial: true, brk: true }), h(36, 0, 5.6, 6, 34, 0, -12, 1, { to: 40, radial: true, brk: true, otg: true }), h(56, 0, 6, 14, 46, 13, 14, 1.6, { to: 61, radial: true, brk: true, otg: true })] },
    { id: 'aw21c', name: 'Worse Landing', dur: 88, cd: 480, range: 14, inv: [5, 22], leap: { at: 9, air: 38, h: 11 }, land: h(0, 0.2, 5.6, 26, 50, 17, 14, 2, { radial: true, brk: true }) },
    { id: 'aw21d', name: 'Nobody Leaves', dur: 76, cd: 540, range: 11, armor: [0, 50], hits: [h(18, 0, 8.6, 2.6, 32, -7, 3, 0.1, { to: 46, every: 7, radial: true, brk: true })], blasts: round(7, 54, 0, 2.6, 2.4, 9, 'grav', { brk: true, up: 15 }) },
  ],
  22: [ // VOIDBANE: the hood is back and the scythe is open
    { id: 'aw22a', name: 'Cleanse Everything', dur: 72, cd: 360, range: 8, armor: [0, 52], go: [[8, 46, 8]], hits: [h(14, 0.1, 3.5, 7, 34, 2, 0, 0.9, { to: 18, radial: true, brk: true }), h(28, 0.1, 3.7, 7, 34, 2, 0, 0.9, { to: 32, radial: true, brk: true }), h(45, 0.1, 4.2, 14, 44, 17, 8, 1.6, { to: 50, radial: true, brk: true })] },
    { id: 'aw22b', name: 'No Substance', dur: 72, cd: 450, range: 14, shots: fan(3, 18, 7, 0.5, { speed: 18, r: 1.4, life: 60, dmg: 5, stun: 32, kb: 3, up: 2, every: 9, brk: true, kind: 'scythe' }) },
    { id: 'aw22c', name: 'This Season', dur: 62, cd: 420, range: 15, inv: [3, 32], blink: { a: 6, b: 21, how: 'under' }, hits: [h(25, 0.4, 2.8, 21, 50, 16, 9, 1.7, { to: 30, brk: true })], blasts: round(5, 30, 1, 3.2, 1.9, 5, 'reap', { brk: true }) },
    { id: 'aw22d', name: 'Harvest', dur: 84, cd: 540, range: 11, armor: [0, 60], blasts: [...line(5, 22, 4, 2, 2, 2.1, 6, 'reap', { brk: true, up: 9 }), ...round(8, 52, 1, 4.6, 2.1, 9, 'reap', { brk: true, up: 12 })] },
  ],
  23: [ // SPINOVER: he remembers all of it now
    { id: 'aw23a', name: 'Everything on the Menu', dur: 74, cd: 360, range: 14, shots: fan(10, 12, 4, 0.9, { speed: 32, r: 0.95, life: 36, dmg: 4, stun: 28, kb: 4, up: 2, brk: true, kind: 'gale' }) },
    { id: 'aw23b', name: 'Spin It All Over', dur: 78, cd: 450, range: 11, armor: [0, 60], go: [[7, 54, 16]], hits: [h(9, 0.2, 2.5, 3, 28, -1, 1, 0.1, { to: 50, every: 7, radial: true, brk: true }), h(56, 0.6, 3, 13, 44, 19, 11, 1.6, { to: 61, radial: true, brk: true })] },
    { id: 'aw23c', name: 'Triple Shift', dur: 64, cd: 390, range: 16, inv: [3, 40], blink: { a: 5, b: 15, how: 'under' }, hits: [h(18, 0.3, 2.3, 7, 30, 0, 0, 0.7, { to: 21, radial: true, brk: true }), h(28, 0.3, 2.4, 7, 30, 0, 0, 0.7, { to: 31, radial: true, brk: true }), h(40, 0.5, 2.6, 13, 44, 16, 11, 1.6, { to: 44, brk: true })] },
    { id: 'aw23d', name: 'Burning Sky', dur: 82, cd: 540, range: 12, armor: [0, 56], hits: [h(20, 0, 7, 2.6, 30, -7, 3, 0.1, { to: 48, every: 7, radial: true, brk: true })], blasts: rings(2, 56, 6, 'gust', 7) },
  ],
};

/** One more move each that the game never mentions: hold block and press awaken with a full meter. It spends all of it. */
const sx = (c: number, name: string, dur: number, range: number, o: Partial<Skill>): Skill => ({ id: `sx${c}`, name, dur, cd: 0, range, armor: [0, dur - 8], ...o });
export const SECRET: Record<CharId, Skill> = {
  0: sx(0, 'Nobody Home', 78, 13, { inv: [4, 50], blink: { a: 7, b: 18, how: 'under' }, hits: [h(20, 0, 2.8, 3, 28, 0, 0, 0.3, { to: 46, every: 4, radial: true, brk: true }), h(54, 0, 4.2, 24, 48, 18, 12, 1.5, { to: 58, radial: true, brk: true, otg: true })], blasts: round(8, 55, 1, 4.6, 1.8, 8, 'shadow', { up: 10 }) }),
  1: sx(1, 'Brownout', 92, 13, { hits: [h(16, 0, 7, 8, 60, 0, 0, 0.6, { to: 20, radial: true, brk: true, chain: 3 })], blasts: [...rain(9, 30, 5, 2, 8, 'bolt'), ...round(6, 78, 0, 4, 2.2, 10, 'bolt', { up: 12 })] }),
  2: sx(2, 'Meltdown', 96, 9, { hits: [h(16, 0, 7, 3, 26, -8, 0, 0.3, { to: 40, every: 6, radial: true, brk: true }), h(54, 0, 6, 26, 52, 20, 16, 1.7, { to: 60, radial: true, brk: true, otg: true })], blasts: rings(3, 56, 8, 'fire', 9) }),
  3: sx(3, 'Kaleidoscope', 88, 12, { inv: [6, 30], shots: [14, 24, 34].flatMap((at, k) => Array.from({ length: 12 }, (_, i) => ({ at, yaw: (i / 12) * 6.283 + k * 0.17, speed: 17, r: 0.6, life: 46, dmg: 5, stun: 30, kb: 3, up: 3, kind: 'shard' as const }))), blasts: round(9, 58, 1, 4.4, 2, 9, 'glass', { brk: true, up: 12 }) }),
  4: sx(4, 'Tax Day', 92, 12, { hits: [h(12, 0, 12, 3, 30, -7, 0, 0.3, { to: 50, every: 8, radial: true, brk: true, leech: 1 }), h(58, 0, 6.5, 26, 52, 17, 15, 1.7, { to: 63, radial: true, brk: true, otg: true, leech: 1 })], blasts: rings(2, 59, 7, 'blood', 7) }),
  5: sx(5, 'Nine Lives of Thunder', 86, 14, { inv: [4, 24], hits: [h(12, 1, 2.4, 6, 40, 0, 0, 0.5, { to: 20, len: 9, brk: true, chain: 4 })], blasts: [...line(9, 26, 4, 1.6, 1.5, 2, 9, 'bolt', { brk: true, up: 9 }), ...line(1, 68, 0, 4, 0, 4, 20, 'bolt', { brk: true, up: 16, kb: 14 })] }),
  6: sx(6, 'The Other Half', 84, 15, { shots: [[14, 0.16], [24, -0.16], [38, 0]].map(([at, yaw], i) => ({ at, yaw, speed: 25, r: i === 2 ? 2.4 : 1.5, life: 44, every: 5, dmg: i === 2 ? 14 : 8, stun: 36, kb: 9, up: 8, brk: true, kind: 'edge' as const })), hits: [h(56, 1, 2.2, 22, 50, 20, 10, 1.6, { to: 60, len: 5, brk: true, otg: true })], go: [[50, 60, 16]] }),
  7: sx(7, 'Ice Age', 96, 11, { hits: [h(20, 0, 11, 8, 90, 0, 0, 0.6, { to: 24, radial: true, brk: true, ice: true }), h(70, 0, 10, 26, 54, 15, 14, 1.7, { to: 75, radial: true, brk: true, otg: true })], blasts: rings(3, 68, 4, 'ice', 6) }),
  8: sx(8, 'Heat Death', 104, 13, { hits: [h(10, 0, 14, 2, 30, -10, 0, 0.3, { to: 60, every: 8, radial: true, brk: true }), h(68, 0, 8, 24, 56, 18, 20, 1.7, { to: 73, radial: true, brk: true, otg: true })], blasts: rain(7, 70, 4, 2.4, 9, 'star', { up: 9 }) }),
  9: sx(9, 'Sea Level', 92, 10, { hits: [h(20, 0, 3.5, 12, 46, 8, 14, 1.2, { to: 24, radial: true, brk: true })], blasts: rings(4, 20, 11, 'lava', 10) }),
  10: sx(10, 'Both of Them', 90, 15, { shots: [18, 30, 42].flatMap((at) => [-0.3, 0.3].map((yaw) => ({ at, yaw, speed: 17, r: 1.3, life: 58, boom: 3, dmg: 13, stun: 44, kb: 13, up: 11, brk: true, kind: 'drake' as const }))), blasts: rings(2, 62, 8, 'drake', 9) }),
  11: sx(11, 'Davy Jones', 96, 14, { hits: [h(10, 0, 14, 2, 30, -7, 0, 0.3, { to: 42, every: 8, radial: true, brk: true }), h(50, 0, 8, 34, 56, 18, 22, 1.7, { to: 55, radial: true, brk: true, otg: true })], blasts: rings(4, 51, 7, 'sea', 11, 2.2) }),
  12: sx(12, 'Last Night on Earth', 100, 14, { inv: [0, 70], hits: [h(10, 0, 14, 2, 70, 0, 0, 0.2, { to: 14, radial: true, brk: true }), h(58, 0, 14, 40, 56, 16, 18, 1.7, { to: 63, radial: true, brk: true, otg: true })], shots: Array.from({ length: 8 }, (_, i) => ({ at: 58, yaw: (i / 8) * 6.283, speed: 20, r: 2, life: 50, every: 8, dmg: 9, stun: 34, kb: 9, up: 8, brk: true, kind: 'moon' as const })), blasts: rings(3, 62, 7, 'moon', 11, 2.1) }),
  13: sx(13, 'The Whole Crew', 104, 14, { hits: [h(84, 0, 6.4, 26, 50, 18, 13, 1.7, { to: 89, radial: true, brk: true, otg: true })], blasts: [...rain(8, 20, 5, 2, 6, 'bullet'), ...rain(2, 64, 6, 2.4, 12, 'bolt')] }),
  14: sx(14, 'You Were Never Here', 92, 14, { inv: [4, 74], blink: { a: 7, b: 18, how: 'under' }, hits: [h(21, 0, 5.4, 3.4, 30, -1, 0, 0.35, { to: 60, every: 5, radial: true, brk: true, otg: true }), h(70, 0, 6, 28, 50, 16, 12, 1.7, { to: 75, radial: true, brk: true, otg: true })] }),
  15: sx(15, 'Sixty Seconds', 108, 12, { hits: [h(18, 0, 8.5, 2.4, 30, -5, 0, 0.3, { to: 64, every: 8, radial: true, brk: true }), h(82, 0, 7.6, 30, 52, 20, 14, 1.8, { to: 88, radial: true, brk: true, otg: true })], blasts: rings(3, 78, 6, 'fire', 7) }),
  16: sx(16, 'The Order Is Real', 104, 13, { hits: [h(20, 0, 7, 2.6, 30, -5, 0, 0.3, { to: 62, every: 7, radial: true, brk: true }), h(80, 0, 6.6, 28, 52, 15, 16, 1.7, { to: 86, radial: true, brk: true, otg: true })], blasts: [...rain(3, 26, 12, 2, 7, 'gum'), ...rings(2, 80, 6, 'gum', 6)] }),
  17: sx(17, 'Everything in the Crate', 116, 15, { blasts: [...rain(7, 22, 6, 2.3, 6, 'fire'), ...rings(3, 78, 7, 'fire', 8, 2.2)], hits: [h(94, 0, 7.2, 26, 54, 22, 13, 1.8, { to: 100, radial: true, brk: true, otg: true })] }),
  18: sx(18, 'The Village Does Not Exist', 112, 14, { hits: [h(20, 0, 8, 3.6, 32, -6, 0, 0.1, { to: 66, every: 9, radial: true, brk: true }), h(88, 0, 7.2, 29, 54, 14, 17, 1.8, { to: 94, radial: true, brk: true, otg: true })], blasts: [...rain(4, 26, 9, 2, 6, 'wire'), ...rings(2, 88, 6, 'wire', 6)] }),
  19: sx(19, 'What I Never Taught Him', 110, 12, { inv: [3, 24], blink: { a: 7, b: 22, how: 'under' }, hits: [h(26, 0.6, 3.2, 4, 30, 0, 0, 0.5, { to: 62, every: 6, radial: true, brk: true }), h(84, 0.9, 4, 34, 58, 24, 10, 2, { to: 90, radial: true, brk: true, otg: true })] }),
  20: sx(20, 'The One in the Mirror', 116, 15, { blasts: [...rain(7, 22, 6, 2.2, 6, 'mirror'), ...rings(3, 78, 7, 'mirror', 8, 2.2)], hits: [h(94, 0, 7.6, 27, 54, 20, 14, 1.8, { to: 100, radial: true, brk: true, otg: true })] }),
  21: sx(21, 'Put It All Down', 116, 15, { hits: [h(20, 0, 8.4, 2.6, 34, -5, 3, 0.1, { to: 70, every: 10, radial: true, brk: true }), h(92, 0, 8, 32, 58, 14, 18, 2, { to: 98, radial: true, brk: true, otg: true })], blasts: rain(4, 30, 9, 2.4, 6, 'grav') }),
  22: sx(22, 'You Missed a Spot', 114, 14, { inv: [3, 22], blink: { a: 7, b: 20, how: 'under' }, hits: [h(24, 0.1, 4, 4, 32, 0, 0, 0.3, { to: 64, every: 8, radial: true, brk: true }), h(88, 0.2, 5.2, 32, 58, 20, 12, 2, { to: 94, radial: true, brk: true, otg: true })] }),
  23: sx(23, "Don't Trust the Waiter", 112, 16, { inv: [3, 30], blink: { a: 5, b: 16, how: 'under' }, hits: [h(20, 0.1, 3.4, 3.2, 28, 0, 1, 0.1, { to: 68, every: 6, radial: true, brk: true }), h(88, 0.3, 4.8, 30, 56, 26, 13, 1.9, { to: 94, radial: true, brk: true, otg: true })] }),
};

// ---- animation: each template lines its contact frames up with the hits above
const k = (f: number, c: string, t: number, e: Key['e'] = 'io', o: Partial<Key> = {}): Key => ({ f, c, t, e, ...o });
const low = { spine_01: [16, 0, 0], spine_02: [12, 0, 0] } as const, back = { spine_01: [-16, 0, 0], spine_02: [-14, 0, 0], Head: [10, 0, 0] } as const, coil = { spine_01: [8, -18, 0], spine_02: [6, -18, 0], Head: [0, 24, 0] } as const, open = { spine_01: [8, 14, 0], spine_02: [6, 16, 0], Head: [0, -16, 0] } as const;
/** Contact poses a string can be built from: clip, time of the hit, time of the wind-up. */
const P: Record<string, [string, number, number]> = { r: ['cross', 0.36, 0.2], l: ['jab_l', 0.44, 0.24], hk: ['hook', 0.29, 0.12], dk: ['dual_cross', 0.65, 0.4], kr: ['kick_round', 0.44, 0.14], ks: ['kick_side', 0.32, 0.12], up: ['dual_combo', 1.35, 1.02], sa: ['sword_a', 0.24, 0.1], sb: ['sword_b', 0.25, 0.1], sc: ['sword_c', 0.68, 0.45] };
function string(a: number, b: number, gap: number, seq: string, fin: string, at: number, dur: number, o: Partial<Key> = {}): Key[] {
  const q = seq.split(' '), out: Key[] = [k(0, P[q[0]][0], P[q[0]][2] * 0.6), k(a - 4, P[q[0]][0], P[q[0]][2], 'out', { add: coil })]; let i = 0;
  for (let f = a; f <= b; f += gap, i++) { const [c, t, w] = P[q[i % q.length]]; if (i) out.push(k(f - Math.min(3, gap / 2), c, w, 'out', o)); out.push(k(f, c, t, 'snap', { z: 0.14, y: i % 3 === 2 ? 0.06 : -0.02, add: i % 2 ? coil : open, ...o })); }
  const [c, t, w] = P[fin]; out.push(k(at - 6, c, w, 'out', { ...o, z: -0.12, y: -0.08, add: coil }), k(at, c, t, 'snap', { ...o, z: 0.3, add: open }), k(at + 9, c, t + 0.05, 'out', { ...o, z: 0.26, add: open }), k(dur, 'fight_idle', 0.2)); return out;
}
/** Gather it in both hands, then let it go. `rel` is when it leaves. */
const release = (rel: number, dur: number, end = rel + 20): Key[] => [k(0, 'power_up', 0.05), k(rel - 7, 'power_up', 0.38, 'out', { y: -0.14, z: -0.14, add: { spine_01: [20, 0, 0], spine_02: [12, 0, 0], Head: [-12, 0, 0] } }), k(rel, 'blast', 0.45, 'snap', { y: 0, z: 0.16, add: back }), k(end, 'blast', 0.5, 'lin', { z: 0.14, add: back }), k(dur, 'fight_idle', 0.2)];
/** Arms up, hang, and both fists into the floor. */
const floor = (at: number, dur: number): Key[] => [k(0, 'jump_land', 0.1), k(at - 9, 'overhead', 0.5, 'out', { y: 0.18, add: back }), k(at - 4, 'overhead', 0.52, 'hold', { y: 0.22, add: back }), k(at, 'ground_pound', 0.73, 'snap', { y: -0.1, add: low }), k(at + 18, 'ground_pound', 0.79, 'lin', { y: -0.1, add: low }), k(dur, 'fight_idle', 0.2)];
/** Rise off the ground with the arms open, then clench. */
const loom = (rise: number, at: number, dur: number): Key[] => [k(0, 'power_up', 0.05), k(rise - 6, 'power_up', 0.36, 'out', { y: -0.16, add: low }), k(rise + 4, 'levitate', 0.4, 'snap', { y: 0.45, add: back }), k(at - 9, 'levitate', 1.0, 'lin', { y: 0.6, add: back }), k(at - 3, 'power_up', 0.3, 'out', { y: 0.55, add: low }), k(at, 'power_burst', 0.5, 'snap', { y: 0.05, add: back }), k(at + 12, 'power_burst', 0.62, 'out', { add: back }), k(dur, 'fight_idle', 0.2)];
const jump = (at: number, air: number, dur: number, fl = 360): Key[] => { const e = at + air; return [k(0, 'jump_land', 0.1), k(at - 2, 'jump_land', 0.32, 'out', { y: -0.2, add: low }), k(at + 6, 'jump_air', 0.3, 'snap', { add: back }), k(e - 12, 'overhead', 0.5, 'io', { flip: fl, add: back }), k(e - 4, 'overhead', 0.55, 'hold', { flip: fl, add: back }), k(e, 'ground_pound', 0.73, 'snap', { flip: fl, y: -0.1, add: low }), k(e + 16, 'ground_pound', 0.79, 'lin', { flip: fl, y: -0.1, add: low }), k(dur, 'fight_idle', 0.2, 'io', { flip: fl })]; };
const vanish = (a: number, b: number, at: number, dur: number, fin = 'up'): Key[] => { const [c, t, w] = P[fin]; return [k(0, 'dash', 0.05), k(a, 'block', 0.4, 'out', { y: -0.26, add: low }), k(b, c, w, 'hold', { y: -0.26, add: low }), k(at, c, t, 'snap', { y: 0.08, z: 0.2, add: back }), k(at + 12, c, t + 0.06, 'out', { y: 0.02, z: 0.18, add: back }), k(dur, 'fight_idle', 0.2)]; };
const grabK = (at: number, dur: number): Key[] => [k(0, 'dash', 0.05), k(at - 2, 'hook', 0.1, 'out', { y: -0.08, add: coil }), k(at + 3, 'hook', 0.29, 'snap', { z: 0.3, add: open }), k(dur - 14, 'hook', 0.34, 'out', { z: 0.25 }), k(dur, 'fight_idle', 0.2)];
const holdK = (rel: number, dur: number, fin = 'dk'): Key[] => { const [c, t, w] = P[fin]; return [k(0, 'hook', 0.29), k(12, 'power_up', 0.34, 'out', { y: -0.04, add: back }), k(rel - 10, 'power_up', 0.42, 'lin', { y: 0.05, add: back }), k(rel - 5, c, w, 'out', { y: -0.1, add: coil }), k(rel, c, t, 'snap', { z: 0.25, add: open }), k(rel + 10, c, t + 0.05, 'out', { z: 0.2, add: open }), k(dur, 'fight_idle', 0.2)]; };
function spin(a: number, b: number, turns: number, at: number, dur: number, seq: string, fin: string): Key[] { const out = string(a, b, 9, seq, fin, at, dur); for (const q of out) q.spin = 360 * Math.round(Math.max(0, Math.min(1, (q.f - a) / (at - a))) * turns * 2) / 2; out[out.length - 1].spin = 360 * turns; return out; }
const ram = (a: number, b: number, at: number, dur: number): Key[] => { const o = { y: -0.12, z: 0.12, add: { spine_01: [34, 0, 0], spine_02: [24, 0, 0], Head: [24, 0, 0] } } as const, out: Key[] = [k(0, 'block', 0.3), k(a - 2, 'dash', 0.14, 'out', { ...o, z: -0.2 })]; for (let f = a; f < b; f += 24) out.push(k(f, 'run', 0, 'lin', o), k(Math.min(b, f + 23.9), 'run', 0.66, 'lin', o)); out.push(k(at, 'dual_cross', 0.65, 'snap', { z: 0.35, add: low }), k(at + 9, 'dual_cross', 0.7, 'out', { z: 0.3, add: low }), k(dur, 'fight_idle', 0.2)); return out; };

export const KEYS: Record<string, Key[]> = {
  aw0a: string(12, 42, 5, 'r l hk', 'dk', 49, 66), aw0b: floor(17, 62), aw0c: vanish(7, 22, 25, 58), aw0d: loom(16, 62, 86),
  aw1a: release(17, 52, 30), aw1b: jump(10, 30, 74), aw1c: floor(20, 72), aw1d: grabK(8, 54), 'aw1d+': holdK(50, 78),
  aw2a: string(12, 28, 4, 'hk r', 'dk', 36, 50), aw2b: floor(20, 70), aw2c: release(18, 74, 58), aw2d: jump(14, 34, 84, 720),
  aw3a: [k(0, 'levitate', 0.3), k(10, 'dual_cross', 0.3, 'out', { y: 0.35, spin: -60 }), k(14, 'dual_cross', 0.65, 'snap', { y: 0.4, spin: 360 }), k(30, 'dual_cross', 0.72, 'out', { y: 0.3, spin: 720 }), k(54, 'levitate', 0.4, 'io', { spin: 720 })],
  aw3b: vanish(8, 16, 18, 50, 'dk'), aw3c: floor(18, 66), aw3d: spin(10, 50, 5, 58, 78, 'dk hk kr', 'dk'),
  aw4a: release(20, 66, 46), aw4b: [k(0, 'hook', 0.05), k(12, 'hook', 0.12, 'out', { z: -0.15, add: coil }), k(16, 'cross', 0.36, 'snap', { z: 0.2, add: open }), k(28, 'cross', 0.39, 'lin', { z: 0.15, add: open }), k(33, 'dual_combo', 1.02, 'out', { y: -0.16, add: low }), k(36, 'dual_combo', 1.35, 'snap', { y: 0.1, z: 0.2, add: back }), k(46, 'dual_combo', 1.42, 'out', { z: 0.2, add: back }), k(60, 'fight_idle', 0.2)], aw4c: floor(20, 72), aw4d: grabK(8, 54), 'aw4d+': holdK(58, 84, 'up'),
  aw5a: release(16, 60, 42), aw5b: ram(6, 28, 34, 54), aw5c: string(16, 30, 7, 'r l', 'r', 37, 60), aw5d: loom(16, 64, 86),
  aw6a: [k(0, 'sword_guard', 0.3), ...[15, 26, 37].flatMap((f, i) => { const [c, t, w] = P[['sa', 'sb', 'sc'][i]]; return [k(f - 5, c, w, 'out', { add: coil }), k(f, c, t, 'snap', { z: 0.2, add: open }), k(f + 4, c, t + 0.05, 'out', { z: 0.2, add: open })]; }), k(60, 'sword_idle', 0.2)],
  aw6b: [k(0, 'sword_guard', 0.3), k(9, 'sword_guard', 0.8, 'out', { y: -0.2, z: -0.16, add: coil }), k(17, 'sword_dash', 0.2, 'snap', { z: 0.3, add: low }), k(19, 'sword_c', 0.68, 'snap', { z: 0.4, add: open }), k(36, 'sword_c', 0.74, 'lin', { z: 0.4, add: open }), k(50, 'sword_idle', 0.2)],
  aw6c: spin(11, 46, 5, 53, 70, 'sa sb', 'sc'), aw6d: [k(0, 'jump_land', 0.1), k(10, 'jump_land', 0.32, 'out', { y: -0.2, add: low }), k(18, 'slam2h', 0.3, 'snap', { add: back }), k(36, 'slam2h', 0.5, 'io', { flip: 360, add: back }), k(42, 'slam2h', 1.06, 'snap', { flip: 360, y: -0.06, add: low }), k(60, 'slam2h', 1.14, 'lin', { flip: 360, y: -0.06, add: low }), k(78, 'sword_idle', 0.2, 'io', { flip: 360 })],
  aw7a: release(12, 64, 42), aw7b: floor(19, 72), aw7c: [k(0, 'power_up', 0.05), k(18, 'power_up', 0.4, 'out', { y: -0.16, add: low }), k(22, 'power_burst', 0.5, 'snap', { y: 0.12, add: back }), k(44, 'power_burst', 0.7, 'lin', { add: back }), k(70, 'fight_idle', 0.2)], aw7d: jump(14, 32, 82),
  aw8a: loom(12, 22, 72), aw8b: release(18, 64, 40), aw8c: loom(16, 63, 84), aw8d: vanish(8, 22, 26, 56, 'dk'),
  aw9a: [k(0, 'block', 0.4), k(12, 'foldarms', 0.4, 'out', { y: -0.06, add: low }), k(16, 'awaken', 0.5, 'snap', { z: 0.1, add: { spine_01: [14, 0, 0], spine_02: [10, 0, 0], Head: [6, 0, 0] } }), k(52, 'awaken', 0.56, 'lin', { z: 0.14, add: { spine_01: [22, 0, 0], spine_02: [14, 0, 0], Head: [8, 0, 0] } }), k(70, 'fight_idle', 0.2)],
  aw9b: floor(18, 70), aw9c: string(9, 54, 5, 'l r ks hk kr', 'kr', 62, 84), aw9d: jump(12, 30, 78, 720),
  aw10a: string(16, 37, 7, 'hk l', 'dk', 46, 66), aw10b: ram(10, 36, 40, 62), aw10c: floor(22, 78), aw10d: jump(16, 36, 92, 360),
  aw11a: release(12, 74, 52), aw11b: ram(10, 38, 40, 62), aw11c: loom(14, 66, 92), aw11d: floor(20, 88),
  aw12a: [k(0, 'sword_guard', 0.3), ...Array.from({ length: 9 }, (_, i) => 10 + i * 4).flatMap((f, i) => { const [c, t] = P[['sa', 'sb', 'sc'][i % 3]]; return [k(f, c, t, 'snap', { z: 0.2, add: i % 2 ? coil : open }), k(f + 2, c, t + 0.05, 'lin', { z: 0.2, add: open })]; }), k(49, 'sword_guard', 0.8, 'out', { y: -0.2, z: -0.2, add: coil }), k(54, 'sword_dash', 0.2, 'snap', { z: 0.5, add: low }), k(62, 'sword_dash', 0.26, 'lin', { z: 0.5, add: low }), k(70, 'sword_idle', 0.2)],
  aw12b: [k(0, 'sword_idle', 0.2), k(10, 'foldarms', 0.3, 'out', { add: { Head: [-14, 0, 0] } }), k(64, 'foldarms', 0.7, 'lin', { add: { Head: [-18, 0, 0] } }), k(78, 'sword_idle', 0.3)], aw12c: loom(14, 66, 92),
  aw12d: [k(0, 'sword_guard', 0.3), k(20, 'sword_guard', 0.8, 'out', { y: -0.22, z: -0.2, add: coil }), k(26, 'sword_c', 0.68, 'snap', { z: 0.4, add: open }), k(33, 'sword_b', 0.2, 'out', { z: 0.2, add: coil }), k(38, 'sword_b', 0.44, 'snap', { z: 0.4, add: open }), k(56, 'sword_b', 0.5, 'lin', { z: 0.4, add: open }), k(76, 'sword_idle', 0.2)],
  sx0: [...vanish(7, 18, 20, 48).slice(0, -1), ...string(24, 46, 4, 'r l hk kr', 'up', 54, 78).slice(2)], sx1: floor(18, 92), sx2: loom(14, 54, 96), sx3: spin(12, 50, 6, 58, 88, 'dk hk kr', 'dk'), sx4: loom(14, 58, 92), sx5: release(14, 86, 66),
  sx6: [k(0, 'sword_guard', 0.3), ...[14, 24, 38].flatMap((f, i) => { const [c, t, w] = P[['sa', 'sb', 'sc'][i]]; return [k(f - 6, c, w, 'out', { add: coil }), k(f, c, t, 'snap', { z: 0.2, add: open }), k(f + 4, c, t + 0.05, 'out', { z: 0.2, add: open })]; }), k(50, 'sword_guard', 0.8, 'out', { y: -0.2, z: -0.2, add: coil }), k(56, 'sword_dash', 0.2, 'snap', { z: 0.5, add: low }), k(66, 'sword_dash', 0.26, 'lin', { z: 0.5, add: low }), k(84, 'sword_idle', 0.2)],
  aw13a: [k(0, 'fight_idle', 0.2), k(10, 'cross', 0.36, 'out', {}), ...Array.from({ length: 10 }, (_, i) => i).flatMap((i) => [k(12 + i * 4, 'cross', 0.36, 'out', {}), k(14 + i * 4, 'cross', 0.35, 'snap', { z: -0.06, add: back })]), k(66, 'fight_idle', 0.2)],
  aw13b: release(21, 68), aw13c: vanish(8, 20, 23, 54, 'kr'), aw13d: string(9, 54, 5, 'l r ks hk kr', 'kr', 64, 88),
  aw14a: spin(12, 48, 3, 54, 74, 'sa dk sb', 'sc'), aw14b: string(14, 30, 8, 'sa dk sc', 'sc', 31, 54), aw14c: vanish(7, 20, 23, 54, 'up'), aw14d: loom(18, 60, 82),
  aw15a: loom(16, 62, 84), aw15b: release(19, 66), aw15c: grabK(8, 54), 'aw15c+': holdK(58, 84, 'dk'), aw15d: floor(22, 74),
  sx13: [k(0, 'fight_idle', 0.2), k(12, 'foldarms', 0.4, 'out', {}), k(18, 'jab_l', 0.44, 'snap', { add: back }), k(30, 'foldarms', 0.4, 'io', {}), k(74, 'foldarms', 0.8, 'lin', { add: { Head: [8, 0, 0] } }), k(84, 'block', 0.4, 'snap', { y: -0.16, add: low }), k(104, 'fight_idle', 0.2)],
  sx14: spin(21, 62, 4, 70, 92, 'sa dk sb', 'sc'), sx15: loom(16, 82, 108),
  aw16a: string(8, 56, 4, 'dk sa l sb', 'kr', 60, 80), aw16b: release(26, 58), aw16c: vanish(7, 19, 22, 54, 'up'), aw16d: [k(0, 'dash', 0.05), k(5, 'jump_air', 0.3, 'out', { flip: -120, y: 0.1, add: back }), k(12, 'dual_cross', 0.45, 'out', { flip: -360, add: coil }), ...[14, 26, 38].flatMap((f, i) => [k(f, 'dual_cross', i % 2 ? 0.39 : 0.65, 'snap', { flip: -360, spin: i * 360, z: 0.12, add: open }), k(f + 7, 'dual_cross', 0.45, 'out', { flip: -360, spin: i * 360 + 180, add: coil })]), k(74, 'fight_idle', 0.3, 'io', { flip: -360, spin: 1080 })],
  aw17a: [k(0, 'fight_idle', 0.2), k(11, 'cross', 0.36, 'out', { y: -0.1 }), ...Array.from({ length: 14 }, (_, i) => i).flatMap((i) => [k(14 + i * 4, 'cross', 0.36, 'out', { y: -0.1 }), k(16 + i * 4, 'cross', 0.35, 'snap', { y: -0.1, z: -0.09, add: back })]), k(86, 'fight_idle', 0.2)],
  aw17b: floor(24, 78), aw17c: [k(0, 'fight_idle', 0.2), k(14, 'cross', 0.3, 'out', { y: -0.16, add: open }), k(37, 'cross', 0.36, 'lin', { y: -0.18, add: open }), k(39, 'cross', 0.3, 'snap', { y: -0.1, z: -0.34, add: back }), k(52, 'cross', 0.34, 'out', { y: -0.06, z: -0.3, add: back }), k(78, 'fight_idle', 0.3)], aw17d: spin(16, 36, 2, 48, 72, 'hk sc', 'sc'),
  sx16: loom(18, 80, 104), sx17: [k(0, 'fight_idle', 0.2), k(12, 'power_up', 0.36, 'out', { y: -0.14, add: low }), ...[22, 34, 46, 58].flatMap((f, i) => [k(f, 'overhead', 0.62, 'snap', { z: 0.14, spin: i * 90, add: low }), k(f + 7, 'overhead', 0.5, 'out', { spin: i * 90 + 45, add: back })]), k(76, 'foldarms', 0.3, 'io', { spin: 360 }), k(92, 'foldarms', 0.5, 'lin', { spin: 360, add: { Head: [10, 0, 0] } }), k(95, 'block', 0.4, 'snap', { spin: 360, y: -0.14, add: low }), k(116, 'fight_idle', 0.2, 'io', { spin: 360 })],
  aw18a: [k(0, 'fight_idle', 0.2), k(9, 'cross', 0.14, 'out', { z: -0.1, add: coil }), k(15, 'cross', 0.36, 'snap', { z: 0.22, add: open }), k(26, 'power_up', 0.34, 'out', { y: -0.16, z: -0.2, add: back }), ...[30, 36, 42].flatMap((f, i) => [k(f, 'sword_a', 0.5, 'snap', { z: 0.1, spin: i * 360, add: open }), k(f + 3, 'sword_b', 0.26, 'out', { spin: i * 360 + 180, add: coil })]), k(48, 'sword_c', 0.68, 'snap', { z: 0.3, spin: 1080, add: open }), k(66, 'fight_idle', 0.3, 'io', { spin: 1080 })],
  aw18b: floor(20, 66), aw18c: vanish(7, 23, 27, 60, 'up'), aw18d: jump(9, 34, 84, 720),
  aw19a: [k(0, 'dash', 0.05), k(6, 'cross', 0.14, 'out', { y: -0.1, add: coil }), k(11, 'cross', 0.36, 'snap', { z: 0.34, y: -0.06, add: open }), k(22, 'hook', 0.1, 'out', { y: -0.1, spin: 180, add: coil }), k(30, 'hook', 0.29, 'snap', { z: 0.34, spin: 360, add: open }), k(46, 'hook', 0.34, 'out', { z: 0.26, spin: 360, add: open }), k(64, 'fight_idle', 0.3, 'io', { spin: 360 })],
  aw19b: string(9, 60, 6, 'l r hk r l hk', 'hk', 66, 86), aw19c: vanish(6, 22, 26, 62, 'hk'), aw19d: floor(32, 76),
  aw20a: [k(0, 'fight_idle', 0.2), ...[14, 25, 36].flatMap((f, i) => [k(f - 6, 'hook', 0.1, 'out', { spin: i * 360, add: coil }), k(f, 'blast', 0.45, 'snap', { spin: i * 360, z: 0.1, add: open })]), k(54, 'blast', 0.5, 'out', { spin: 720, add: back }), k(76, 'fight_idle', 0.2, 'io', { spin: 720 })],
  aw20b: vanish(7, 20, 24, 62, 'hk'), aw20c: floor(22, 76), aw20d: release(28, 72),
  sx18: loom(18, 88, 112), sx19: [k(0, 'fight_idle', 0.2), k(6, 'block', 0.4, 'out', { y: -0.2, add: low }), k(22, 'cross', 0.14, 'hold', { add: coil }), ...[26, 32, 38, 44, 50, 56, 62].flatMap((f, i) => [k(f, i % 2 ? 'hook' : 'cross', i % 2 ? 0.29 : 0.36, 'snap', { spin: i * 120, z: 0.16, add: open }), k(f + 3, i % 2 ? 'cross' : 'hook', 0.14, 'out', { spin: i * 120 + 60, add: coil })]), k(74, 'foldarms', 0.3, 'io', { spin: 720, add: { Head: [12, 0, 0] } }), k(81, 'cross', 0.14, 'out', { spin: 720, y: -0.14, add: coil }), k(84, 'cross', 0.36, 'snap', { spin: 720, z: 0.4, y: -0.08, add: open }), k(110, 'fight_idle', 0.2, 'io', { spin: 720 })], sx20: loom(16, 94, 116),
  aw21a: [k(0, 'power_up', 0.05), k(10, 'power_up', 0.34, 'out', { y: -0.24, add: low }), k(23, 'overhead', 0.5, 'out', { y: 0.4, z: -0.16, add: back }), k(30, 'overhead', 0.86, 'snap', { z: 0.4, y: -0.12, add: low }), k(46, 'overhead', 1.0, 'out', { z: 0.36, y: -0.16, add: low }), k(74, 'fight_idle', 0.3)],
  aw21b: [k(0, 'power_up', 0.05), k(12, 'power_up', 0.34, 'out', { y: -0.22, add: low }), k(18, 'awaken', 0.55, 'snap', { y: 0.2, add: back }), k(30, 'overhead', 0.5, 'out', { y: 0.34, add: back }), k(36, 'ground_pound', 0.73, 'snap', { y: -0.1, add: low }), k(48, 'power_up', 0.3, 'out', { y: -0.2, add: low }), k(56, 'awaken', 0.6, 'snap', { y: 0.4, spin: 360, add: back }), k(80, 'fight_idle', 0.3, 'io', { spin: 360 })],
  aw21c: jump(9, 38, 88, 720), aw21d: loom(16, 54, 76),
  aw22a: [k(0, 'sword_guard', 0.2), ...[14, 28, 45].flatMap((f, i) => [k(f - 7, 'swing2h', 0.24, 'out', { spin: i * 360 - 60, y: -0.16, add: coil }), k(f, 'swing2h', 0.6, 'snap', { spin: i * 360 + 180, z: 0.24, y: i === 2 ? 0.1 : -0.06, add: open }), k(f + 5, 'swing2h', 0.72, 'out', { spin: i * 360 + 290, z: 0.24, add: open })]), k(72, 'sword_idle', 0.3, 'io', { spin: 1080 })],
  aw22b: [k(0, 'sword_guard', 0.2), ...[18, 25, 32].flatMap((f, i) => [k(f - 4, i % 2 ? 'sword_a' : 'sword_b', 0.2, 'out', { spin: i * 180, add: coil }), k(f, i % 2 ? 'sword_a' : 'sword_b', i % 2 ? 0.5 : 0.44, 'snap', { spin: i * 180 + 90, z: 0.2, add: open })]), k(48, 'sword_c', 0.8, 'out', { spin: 360, add: back }), k(72, 'sword_idle', 0.3, 'io', { spin: 360 })],
  aw22c: vanish(6, 21, 25, 62, 'up'), aw22d: floor(22, 84),
  aw23a: [k(0, 'fight_idle', 0.2), ...Array.from({ length: 10 }, (_, i) => i).map((i) => k(12 + i * 4, i % 2 ? 'dual_cross' : 'hook', i % 2 ? 0.65 : 0.29, 'snap', { spin: i * 108, z: 0.12, y: i % 3 ? -0.06 : 0.14, add: i % 2 ? coil : open })), k(56, 'dual_cross', 0.72, 'out', { spin: 1080, y: -0.14, z: 0.24, add: low }), k(74, 'fight_idle', 0.2, 'io', { spin: 1080 })],
  aw23b: [k(0, 'dash', 0.05), k(6, 'block', 0.4, 'out', { y: -0.2, spin: -60, add: coil }), ...Array.from({ length: 8 }, (_, i) => i).map((i) => k(12 + i * 5, i % 2 ? 'dual_cross' : 'kick_round', i % 2 ? 0.65 : 0.44, 'lin', { spin: 270 * (i + 1), y: i % 2 ? -0.12 : 0.1, add: open })), k(56, 'kick_round', 0.44, 'snap', { spin: 2520, y: 0.3, z: 0.3, add: back }), k(78, 'fight_idle', 0.3, 'io', { spin: 2520 })],
  aw23c: [k(0, 'dash', 0.05), k(5, 'dash', 0.16, 'out', { y: -0.2, add: low }), k(15, 'hook', 0.1, 'hold', { add: coil }), k(18, 'hook', 0.29, 'snap', { spin: 180, z: 0.2, add: open }), k(28, 'dual_cross', 0.65, 'snap', { spin: 540, z: 0.2, add: open }), k(36, 'kick_front', 0.2, 'out', { spin: 720, add: back }), k(40, 'kick_front', 0.42, 'snap', { spin: 720, z: 0.3, y: 0.24, add: back }), k(64, 'fight_idle', 0.3, 'io', { spin: 720 })],
  aw23d: loom(16, 56, 82),
  sx21: loom(16, 92, 116), sx22: [k(0, 'sword_guard', 0.2), k(6, 'block', 0.4, 'out', { y: -0.24, add: low }), k(20, 'swing2h', 0.24, 'hold', { add: coil }), ...[24, 32, 40, 48, 56, 64].flatMap((f, i) => [k(f, 'swing2h', 0.6, 'snap', { spin: i * 360 + 120, z: 0.16, y: i % 2 ? 0.06 : -0.14, add: open }), k(f + 4, 'swing2h', 0.28, 'out', { spin: i * 360 + 300, add: coil })]), k(76, 'sword_guard', 0.5, 'io', { spin: 2160, y: 0.1, add: { Head: [14, 0, 0] } }), k(84, 'sword_c', 0.36, 'out', { spin: 2160, y: -0.2, add: coil }), k(88, 'sword_c', 0.7, 'snap', { spin: 2520, z: 0.4, y: -0.1, add: open }), k(114, 'sword_idle', 0.2, 'io', { spin: 2520 })],
  sx23: [k(0, 'dash', 0.05), k(5, 'block', 0.4, 'out', { y: -0.24, add: low }), ...Array.from({ length: 9 }, (_, i) => i).map((i) => k(20 + i * 6, i % 3 === 2 ? 'kick_round' : i % 2 ? 'dual_cross' : 'hook', i % 3 === 2 ? 0.44 : i % 2 ? 0.65 : 0.29, 'snap', { spin: i * 200, z: 0.16, y: i % 3 === 2 ? 0.2 : -0.08, add: i % 2 ? coil : open })), k(78, 'foldarms', 0.3, 'io', { spin: 1800, add: { Head: [8, 0, 0] } }), k(84, 'kick_round', 0.14, 'out', { spin: 1800, add: coil }), k(88, 'kick_round', 0.44, 'snap', { spin: 2160, z: 0.34, y: 0.16, add: open }), k(112, 'fight_idle', 0.2, 'io', { spin: 2160 })],
  sx7: floor(20, 96), sx8: loom(14, 68, 104), sx9: floor(20, 92), sx10: release(18, 90, 64), sx11: loom(14, 50, 96),
  sx12: [k(0, 'sword_idle', 0.2), k(10, 'foldarms', 0.3, 'out', { add: { Head: [-12, 0, 0] } }), k(44, 'foldarms', 0.5, 'lin', { add: { Head: [-16, 0, 0] } }), k(52, 'sword_guard', 0.8, 'io', { y: -0.1, add: coil }), k(58, 'sword_c', 0.68, 'snap', { spin: 720, z: 0.2, add: open }), k(70, 'sword_c', 0.74, 'lin', { spin: 720, z: 0.2, add: open }), k(100, 'sword_idle', 0.2, 'io', { spin: 720 })],
};

/** When the element shows itself: [frame, what, size, how far ahead]. `hand` is the wind-up, `trail` the limbs that drag it. */
export interface Look { hand?: [number, number]; trail?: string[]; at?: [number, 'slam' | 'ring' | 'burst' | 'gust' | 'row' | 'hoop', number, number?][]; pull?: [number, number, number]; cone?: [number, number, number]; }
const arms = ['hand_l', 'hand_r'], legs = ['foot_l', 'foot_r'];
export const LOOKS: Record<string, Look> = {
  aw0a: { trail: arms, cone: [12, 50, 6], at: [[49, 'gust', 4, 3]] }, aw0b: { hand: [0, 15], at: [[17, 'slam', 2, 1]] }, aw0c: { hand: [0, 7], at: [[25, 'hoop', 5], [26, 'burst', 3]] }, aw0d: { pull: [10, 58, 7], at: [[62, 'slam', 4.4]] },
  aw1a: { hand: [0, 16], trail: arms, at: [[17, 'row', 9.4], [17, 'gust', 3, 1]] }, aw1b: { trail: arms, at: [[40, 'hoop', 9]] }, aw1c: { hand: [0, 18], at: [[20, 'slam', 2.6]] }, aw1d: { trail: ['hand_r'] }, 'aw1d+': { hand: [0, 48], at: [[14, 'hoop', 3], [28, 'hoop', 3.4], [42, 'hoop', 3.8], [50, 'gust', 4, 1]] },
  aw2a: { trail: arms, hand: [0, 30] }, aw2b: { hand: [0, 18], at: [[20, 'slam', 2.4, 1]] }, aw2c: { hand: [0, 17], cone: [18, 58, 5], at: [[56, 'gust', 5, 3]] }, aw2d: { trail: [...arms, ...legs], at: [[48, 'hoop', 11]] },
  aw3a: { trail: arms, hand: [0, 12], at: [[13, 'hoop', 4]] }, aw3b: { trail: arms, at: [[17, 'gust', 2.4, 0], [19, 'gust', 3, -3]] }, aw3c: { hand: [0, 16], at: [[18, 'slam', 2.2], [32, 'hoop', 9]] }, aw3d: { trail: [...arms, 'foot_r'], pull: [10, 54, 3.4], at: [[58, 'burst', 4], [58, 'hoop', 8]] },
  aw4a: { hand: [0, 20], at: [[20, 'hoop', 6]] }, aw4b: { trail: ['hand_r'], at: [[16, 'row', 8], [36, 'gust', 3.4, 1]] }, aw4c: { hand: [0, 18], at: [[20, 'slam', 2.6], [34, 'hoop', 9]] }, aw4d: { trail: ['hand_r'] }, 'aw4d+': { hand: [0, 54], at: [[58, 'slam', 2.6, 1]] },
  aw5a: { hand: [0, 16], at: [[16, 'hoop', 7]] }, aw5b: { trail: [...arms, ...legs], cone: [6, 28, 1.5] }, aw5c: { hand: [0, 34], trail: arms }, aw5d: { pull: [10, 60, 6], at: [[64, 'slam', 5], [64, 'burst', 4]] },
  aw6a: { trail: ['hand_r'], at: [[15, 'gust', 2.4, 1], [26, 'gust', 2.4, 1], [37, 'gust', 2.8, 1]] }, aw6b: { trail: ['hand_r'], at: [[17, 'gust', 2.2, 0], [19, 'gust', 3, -3]] }, aw6c: { trail: ['hand_r'], at: [[20, 'hoop', 6.4], [38, 'hoop', 6.8], [53, 'hoop', 8]] }, aw6d: { trail: ['hand_r'], hand: [0, 36], at: [[42, 'hoop', 8]] },
  aw7a: { hand: [0, 42] }, aw7b: { hand: [0, 17], at: [[19, 'slam', 2.4, 1]] }, aw7c: { pull: [2, 20, 5], at: [[22, 'slam', 4], [22, 'hoop', 13], [26, 'hoop', 9]] }, aw7d: { trail: arms, at: [[46, 'hoop', 11]] },
  aw8a: { hand: [0, 20], at: [[22, 'burst', 3], [22, 'hoop', 9]] }, aw8b: { hand: [0, 36] }, aw8c: { pull: [8, 60, 8], at: [[63, 'slam', 6], [63, 'hoop', 16]] }, aw8d: { hand: [0, 8], at: [[26, 'burst', 4], [26, 'hoop', 7]] },
  aw9a: { at: [[16, 'hoop', 4], [51, 'gust', 4, 1]] }, aw9b: { hand: [0, 16], at: [[18, 'slam', 2.4], [32, 'hoop', 9]] }, aw9c: { trail: [...arms, ...legs], cone: [9, 56, 1.6], at: [[62, 'gust', 4, 1]] }, aw9d: { trail: legs, at: [[42, 'hoop', 10]] },
  aw10a: { trail: arms, hand: [0, 38] }, aw10b: { trail: arms, cone: [10, 38, 2], at: [[40, 'gust', 5, 1], [40, 'slam', 2.4, 1]] }, aw10c: { hand: [0, 20], at: [[22, 'slam', 3], [40, 'hoop', 10]] }, aw10d: { trail: arms, hand: [0, 20], at: [[52, 'hoop', 13]] },
  aw11a: { hand: [0, 50], at: [[12, 'hoop', 12]] }, aw11b: { trail: arms, cone: [10, 40, 2.6], at: [[40, 'gust', 7, 2], [40, 'slam', 3.4, 1.4]] }, aw11c: { pull: [8, 62, 12], at: [[66, 'slam', 7], [66, 'hoop', 18]] }, aw11d: { hand: [0, 20], at: [[20, 'slam', 3.4], [34, 'hoop', 11], [50, 'hoop', 17]] },
  aw12a: { trail: ['hand_r'], cone: [10, 50, 6], at: [[54, 'gust', 6, 3]] }, aw12b: { hand: [0, 12], at: [[11, 'hoop', 10]] }, aw12c: { pull: [8, 62, 12], at: [[66, 'slam', 7], [66, 'hoop', 18]] }, aw12d: { hand: [0, 24], trail: ['hand_r'], at: [[26, 'gust', 5, 2], [38, 'gust', 5, 2]] },
  sx0: { trail: arms, at: [[20, 'hoop', 5], [54, 'slam', 4], [54, 'hoop', 11]] }, sx1: { hand: [0, 17], at: [[18, 'slam', 3], [18, 'hoop', 14], [78, 'hoop', 11]] }, sx2: { pull: [8, 50, 7], at: [[54, 'slam', 6], [54, 'hoop', 14]] }, sx3: { trail: arms, at: [[14, 'hoop', 7], [24, 'hoop', 8], [34, 'hoop', 9], [58, 'burst', 5]] }, sx4: { pull: [8, 54, 11], at: [[58, 'slam', 6], [58, 'hoop', 15]] }, sx5: { hand: [0, 13], at: [[14, 'row', 12], [68, 'slam', 4, 4], [68, 'hoop', 13]] }, sx6: { trail: ['hand_r'], at: [[38, 'gust', 4, 2], [56, 'gust', 6, 3]] },
  aw13a: { at: [[12, 'gust', 1.6, 1]] }, aw13b: { hand: [0, 20], at: [[22, 'hoop', 8]] }, aw13c: { trail: legs, at: [[23, 'gust', 3, 0], [23, 'slam', 2.2]] }, aw13d: { trail: [...arms, ...legs], cone: [9, 56, 1.4], at: [[64, 'gust', 4, 1]] },
  aw14a: { trail: arms, at: [[10, 'hoop', 6], [54, 'hoop', 9]] }, aw14b: { trail: arms, at: [[14, 'gust', 2, 1], [30, 'gust', 3, 1]] }, aw14c: { trail: arms, at: [[23, 'slam', 2.4, 0.4]] }, aw14d: { pull: [8, 56, 7], at: [[60, 'slam', 4.6], [60, 'hoop', 12]] },
  aw15a: { pull: [8, 58, 9], at: [[14, 'slam', 5], [62, 'slam', 4], [62, 'hoop', 11]] }, aw15b: { hand: [0, 18], at: [[20, 'hoop', 9]] }, aw15c: { trail: arms }, 'aw15c+': { hand: [0, 54], at: [[58, 'gust', 4, 1]] }, aw15d: { hand: [0, 20], at: [[22, 'slam', 3], [36, 'hoop', 11]] },
  sx13: { at: [[18, 'hoop', 12], [84, 'slam', 6], [84, 'hoop', 15]] }, sx14: { trail: arms, at: [[20, 'hoop', 11], [70, 'slam', 5], [70, 'hoop', 14]] }, sx15: { pull: [8, 74, 9], at: [[16, 'slam', 7], [82, 'slam', 7], [82, 'hoop', 18]] },
  aw16a: { trail: [...arms, ...legs], cone: [8, 56, 1.3], at: [[60, 'gust', 4, 1]] }, aw16b: { hand: [0, 24], at: [[26, 'hoop', 7]] }, aw16c: { trail: [...arms, ...legs], at: [[22, 'slam', 2.6, 0.4]] }, aw16d: { trail: arms, at: [[14, 'gust', 2, 1], [26, 'gust', 2.4, 1], [38, 'gust', 3, 1]] },
  aw17a: { at: [[14, 'gust', 1.8, 1]] }, aw17b: { hand: [0, 22], at: [[24, 'slam', 3.4], [42, 'hoop', 12]] }, aw17c: { at: [[14, 'hoop', 5], [38, 'slam', 2.6], [38, 'gust', 4, 1]] }, aw17d: { trail: arms, at: [[16, 'hoop', 7], [30, 'hoop', 7], [48, 'slam', 3.6], [48, 'hoop', 11]] },
  sx16: { pull: [8, 72, 8], at: [[18, 'slam', 5], [80, 'slam', 5], [80, 'hoop', 15]] }, sx17: { at: [[12, 'hoop', 10], [94, 'slam', 7], [94, 'hoop', 18]] },
  aw18a: { trail: arms, at: [[15, 'gust', 4, 1], [48, 'slam', 2.6, 1]] }, aw18b: { at: [[20, 'slam', 2.4], [40, 'hoop', 11]] }, aw18c: { trail: arms, at: [[27, 'slam', 2.8, 0.4]] }, aw18d: { at: [[9, 'gust', 2], [43, 'slam', 4.6], [43, 'hoop', 12]] },
  aw19a: { trail: arms, at: [[11, 'gust', 3, 1], [30, 'slam', 2.4, 1]] }, aw19b: { trail: arms, cone: [9, 58, 1.2], at: [[66, 'slam', 2.6, 1]] }, aw19c: { trail: arms, at: [[26, 'slam', 2.6, 0.6]] }, aw19d: { trail: arms, at: [[32, 'slam', 4.4, 0.6], [32, 'hoop', 11]] },
  aw20a: { hand: [0, 12], at: [[14, 'gust', 2, 1], [25, 'gust', 2.4, 1], [36, 'gust', 3, 1]] }, aw20b: { trail: arms, at: [[24, 'slam', 2.8, 0.6], [26, 'hoop', 8]] }, aw20c: { hand: [0, 20], at: [[22, 'slam', 3], [44, 'hoop', 12]] }, aw20d: { hand: [0, 26], at: [[28, 'hoop', 9], [28, 'gust', 4, 1]] },
  sx18: { pull: [8, 84, 9], at: [[18, 'slam', 4], [88, 'slam', 6], [88, 'hoop', 16]] }, sx19: { trail: arms, at: [[84, 'slam', 5, 1], [84, 'gust', 6, 1], [84, 'hoop', 14]] }, sx20: { pull: [8, 76, 8], at: [[16, 'hoop', 9], [94, 'slam', 7], [94, 'hoop', 18]] },
  aw21a: { hand: [0, 28], at: [[30, 'gust', 4, 1]] }, aw21b: { at: [[18, 'hoop', 10], [36, 'slam', 4.4], [56, 'slam', 5], [56, 'hoop', 13]] }, aw21c: { at: [[9, 'slam', 2.4], [47, 'slam', 5.6], [47, 'hoop', 14]] }, aw21d: { pull: [8, 52, 9], at: [[54, 'slam', 4.4], [54, 'hoop', 12]] },
  aw22a: { trail: arms, at: [[14, 'hoop', 7], [28, 'hoop', 8], [45, 'slam', 3.6, 0.4], [45, 'hoop', 10]] }, aw22b: { hand: [0, 16], trail: arms }, aw22c: { trail: arms, at: [[25, 'slam', 3, 0.6]] }, aw22d: { trail: arms, at: [[22, 'slam', 3], [52, 'hoop', 12]] },
  aw23a: { trail: arms, at: [[12, 'gust', 2, 1], [32, 'gust', 3, 1]] }, aw23b: { trail: [...arms, 'foot_r'], at: [[10, 'hoop', 5], [24, 'hoop', 6], [38, 'hoop', 7], [56, 'slam', 3.4, 0.6]] }, aw23c: { trail: [...arms, 'foot_r'], at: [[18, 'hoop', 5], [28, 'hoop', 6], [40, 'slam', 3, 0.6]] }, aw23d: { pull: [8, 54, 7], at: [[56, 'hoop', 13], [56, 'slam', 4.4]] },
  sx21: { pull: [8, 86, 9], at: [[92, 'slam', 7.4], [92, 'hoop', 18]] }, sx22: { trail: arms, at: [[88, 'slam', 5, 0.4], [88, 'hoop', 15], [88, 'gust', 5, 1]] }, sx23: { trail: [...arms, 'foot_r'], at: [[20, 'hoop', 7], [44, 'hoop', 8], [88, 'slam', 4.6, 0.6], [88, 'gust', 6, 1], [88, 'hoop', 14]] },
  sx7: { hand: [0, 18], at: [[20, 'slam', 3.4], [20, 'hoop', 20], [70, 'slam', 6], [70, 'hoop', 18]] }, sx8: { pull: [8, 64, 13], at: [[68, 'slam', 6], [68, 'hoop', 18]] }, sx9: { hand: [0, 18], at: [[20, 'slam', 4], [20, 'hoop', 9]] }, sx10: { hand: [0, 17], at: [[18, 'gust', 5, 2], [30, 'gust', 5, 2], [42, 'gust', 6, 2], [62, 'slam', 4]] }, sx11: { pull: [8, 46, 13], at: [[50, 'slam', 7], [50, 'hoop', 20]] }, sx12: { pull: [12, 54, 13], at: [[10, 'hoop', 22], [58, 'slam', 7], [58, 'hoop', 24]] },
};
