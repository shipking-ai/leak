// Key-pose choreography for every Battlegrounds move. Frames line up with the hit frames in skills.ts: a held coil,
// a two or three frame snap into contact, a hold on the extreme, then a slow way out.
import type { Key } from '../game/anim';
import type { StrikeDef } from '../game/characters';
import { STRIKES } from '../game/characters';
import type { CharId } from '../game/moves';

const k = (f: number, c: string, t: number, e: Key['e'] = 'io', o: Partial<Key> = {}): Key => ({ f, c, t, e, ...o });
const low = { spine_01: [14, 0, 0], spine_02: [10, 0, 0] } as const, back = { spine_01: [-16, 0, 0], spine_02: [-14, 0, 0], Head: [10, 0, 0] } as const;
const coilR = { spine_01: [6, -18, 0], spine_02: [6, -20, 0], Head: [0, 26, 0] } as const, openR = { spine_01: [8, 14, 0], spine_02: [6, 16, 0], Head: [0, -18, 0] } as const;

const flurry: Key[] = [k(0, 'cross', 0.1), k(8, 'cross', 0.18, 'out', { add: coilR })];
for (let i = 0; i < 8; i++) { const f = 11 + i * 6, r = i % 2 === 0; flurry.push(k(f, r ? 'cross' : 'jab_l', r ? 0.36 : 0.44, 'snap', { z: 0.12, y: i % 3 === 2 ? 0.05 : -0.02, add: r ? openR : { spine_02: [6, -14, 0], Head: [0, 10, 0] } })); if (i < 7) flurry.push(k(f + 3, r ? 'jab_l' : 'cross', r ? 0.24 : 0.2, 'out')); }
flurry.push(k(60, 'kick_round', 0.14, 'out', { spin: 0, y: 0 }), k(65, 'kick_round', 0.44, 'snap', { spin: 360, y: 0.22, z: 0.2 }), k(72, 'kick_round', 0.5, 'out', { spin: 360, y: 0.16, z: 0.2 }), k(88, 'kick_round', 1.1, 'io', { spin: 360 }));
const run = (a: number, b: number, o: Partial<Key>): Key[] => { const r: Key[] = []; for (let f = a; f < b; f += 26) { r.push(k(f, 'run', 0, 'lin', o), k(Math.min(b, f + 25.9), 'run', 0.66, 'lin', o)); } return r; };
const slices: Key[] = [k(0, 'levitate', 0.3), k(20, 'dual_cross', 0.22, 'out', { y: 0.35, spin: -40 })];
for (let i = 0; i < 11; i++) { const f = 28 + i * 6; slices.push(k(f, i % 2 ? 'dual_cross' : 'hook', i % 2 ? 0.65 : 0.29, 'snap', { spin: 180 * (i + 1), y: 0.3 + (i % 3) * 0.22, z: (i % 2 ? 1 : -1) * 0.5, x: Math.sin(i * 1.9) * 1.1 })); }
slices.push(k(104, 'nin_idle', 0.6, 'out', { spin: 2160, y: 0.5 }), k(109, 'dual_cross', 0.3, 'out', { spin: 2160, y: 0.7 }), k(112, 'dual_cross', 0.65, 'snap', { spin: 2160, y: 0.1, z: 0.6 }), k(122, 'dual_cross', 0.72, 'out', { spin: 2160, z: 0.6 }), k(140, 'levitate', 0.4, 'io', { spin: 2160 }));

export const CHOREO: Record<string, Key[]> = {
  reach: [k(0, 'cross', 0.05), k(11, 'cross', 0.17, 'out', { z: -0.18, y: -0.06, add: coilR }), k(17, 'cross', 0.36, 'snap', { z: 0.42, add: openR }), k(27, 'cross', 0.39, 'out', { z: 0.4, add: openR }), k(33, 'hook', 0.12, 'snap', { z: 0, add: back }), k(46, 'fight_idle', 0.2)],
  undertow: [k(0, 'block', 0.2), k(9, 'jump_land', 0.25, 'in', { y: -2.3, spin: 200 }), k(30.9, 'dual_combo', 1.0, 'hold', { y: -2.2, spin: 200 }), k(31, 'dual_combo', 1.05, 'hold', { y: -1.8, spin: 0 }), k(35, 'dual_combo', 1.35, 'snap', { y: 0.35, add: back }), k(46, 'dual_combo', 1.42, 'out', { y: 0.5, add: back }), k(58, 'jump_land', 0.3, 'in', { y: 0 }), k(66, 'fight_idle', 0.1)],
  flurry,
  drag: [k(0, 'dash', 0.05), k(6, 'dash', 0.2, 'out', { y: -0.05, add: low }), k(10, 'dash', 0.42, 'snap', { z: 0.2, add: low }), k(24, 'dash', 0.6, 'lin', { z: 0.2 }), k(44, 'fight_idle', 0.2)],
  'drag+': [k(0, 'hook', 0.29), k(9, 'ground_pound', 0.72, 'snap', { y: -0.12, add: { spine_01: [22, 0, 0], spine_02: [16, 0, 0] } }), k(44, 'ground_pound', 0.76, 'lin', { y: -0.14, add: { spine_01: [26, 0, 0], spine_02: [16, 0, 0] } }), k(48, 'cross', 0.16, 'out', { add: coilR }), k(52, 'cross', 0.36, 'snap', { z: 0.4, add: openR }), k(60, 'cross', 0.42, 'out', { z: 0.36, add: openR }), k(74, 'fight_idle', 0.2)],
  allofit: [k(0, 'power_up', 0.05), k(16, 'power_up', 0.35, 'out', { y: -0.08, add: coilR }), k(40, 'cross', 0.16, 'io', { y: -0.12, z: -0.25, add: { spine_01: [8, -24, 0], spine_02: [8, -26, 0], Head: [0, 40, 0] } }), k(48, 'cross', 0.36, 'snap', { z: 0.45, add: openR }), k(68, 'cross', 0.38, 'lin', { z: 0.4, add: openR }), k(71, 'blast', 0.2, 'snap', { z: 0.6, y: 0.05, add: openR }), k(90, 'blast', 0.24, 'out', { z: 0.55, add: openR }), k(118, 'fight_idle', 0.3)],

  livewire: [k(0, 'overhead', 0.1), k(12, 'overhead', 0.52, 'out', { z: -0.2, spin: -30, add: back }), k(18, 'overhead', 0.96, 'snap', { z: 0.4, spin: 0, add: low }), k(28, 'overhead', 1.02, 'out', { z: 0.38, add: low }), k(48, 'fight_idle', 0.3)],
  suplex: [k(0, 'dash', 0.05), k(8, 'dual_cross', 0.4, 'out', { y: -0.1, add: low }), k(11, 'dual_cross', 0.65, 'snap', { z: 0.25, y: -0.12, add: low }), k(18, 'dual_cross', 0.7, 'out', { z: 0.2 }), k(38, 'fight_idle', 0.3)],
  'suplex+': [k(0, 'dual_cross', 0.65, 'lin', { y: -0.12 }), k(12, 'dual_cross', 0.7, 'out', { y: -0.2, add: low }), k(23, 'power_burst', 0.85, 'in', { y: 0.05, flip: -28, add: back }), k(33, 'power_burst', 0.9, 'in', { y: -0.32, flip: -96, z: -0.45, add: back }), k(42, 'power_burst', 0.92, 'hold', { y: -0.36, flip: -100, z: -0.45, add: back }), k(60, 'getup', 0.9, 'io', { flip: 0, y: 0 }), k(76, 'fight_idle', 0.4)],
  charge: [k(0, 'block', 0.3), k(12, 'block', 0.6, 'out', { y: -0.18, z: -0.25, add: { spine_01: [20, 0, 0], spine_02: [14, 0, 0] } }), ...run(14, 50, { z: 0.1, y: -0.06, add: { spine_01: [24, 26, 0], spine_02: [14, 22, 0], Head: [-18, -34, 0], upperarm_l: [36, 0, 0] } }), k(56, 'dash', 0.7, 'out', { add: back }), k(72, 'fight_idle', 0.3)],
  fault: [k(0, 'jump_land', 0.1), k(11, 'jump_land', 0.32, 'out', { y: -0.18, add: low }), k(16, 'jump_attack', 0.75, 'snap', { add: back }), k(35, 'jump_attack', 1.0, 'out', { add: { spine_01: [-20, 0, 0], spine_02: [-18, 0, 0] } }), k(44, 'ground_pound', 0.73, 'snap', { y: -0.05, add: low }), k(60, 'ground_pound', 0.8, 'out', { y: -0.05, add: low }), k(78, 'fight_idle', 0.3)],
  blackout: [k(0, 'power_up', 0.05), k(24, 'power_up', 0.4, 'out', { y: -0.1, add: low }), k(40, 'awaken', 0.55, 'snap', { y: 0.05, add: back }), k(92, 'awaken', 0.7, 'lin', { y: 0.12, add: back }), k(104, 'ground_pound', 0.73, 'in', { add: low }), k(130, 'fight_idle', 0.3)],

  slag: [k(0, 'overhead', 0.1), k(13, 'overhead', 0.52, 'out', { z: -0.2, add: { spine_01: [-14, -14, 0], spine_02: [-12, -12, 0] } }), k(19, 'overhead', 0.95, 'snap', { z: 0.35, add: low }), k(28, 'overhead', 1.02, 'out', { z: 0.32, add: low }), k(46, 'fight_idle', 0.2)],
  fissure: [k(0, 'ground_pound', 0.1), k(17, 'overhead', 0.55, 'out', { y: 0.12, add: back }), k(24, 'ground_pound', 0.73, 'snap', { y: -0.05, z: 0.2, add: low }), k(44, 'ground_pound', 0.78, 'out', { y: -0.05, z: 0.2, add: low }), k(64, 'fight_idle', 0.2)],
  grip: [k(0, 'hook', 0.02), k(8, 'hook', 0.12, 'out', { z: -0.1, add: coilR }), k(12, 'hook', 0.29, 'snap', { z: 0.25, add: openR }), k(20, 'hook', 0.34, 'out', { z: 0.2 }), k(42, 'fight_idle', 0.2)],
  'grip+': [k(0, 'hook', 0.29), k(14, 'blast', 0.19, 'out', { add: { spine_01: [-10, 0, 0], upperarm_r: [-26, 0, 0] } }), k(48, 'blast', 0.2, 'lin', { add: { spine_01: [-14, 0, 0], upperarm_r: [-30, 0, 0] } }), k(51, 'blast', 0.06, 'out', { z: -0.15, add: coilR }), k(54, 'blast', 0.2, 'snap', { z: 0.4, add: openR }), k(64, 'blast', 0.25, 'out', { z: 0.35, add: openR }), k(84, 'fight_idle', 0.2)],
  meteor: [k(0, 'jump_land', 0.1), k(15, 'jump_land', 0.34, 'out', { y: -0.24, add: low }), k(19, 'jump_air', 0.4, 'snap', { spin: 0 }), k(48, 'jump_air', 1.2, 'io', { spin: 720 }), k(56, 'jump_attack', 1.0, 'out', { spin: 720, add: back }), k(64, 'ground_pound', 0.73, 'snap', { spin: 720, y: -0.05, add: low }), k(84, 'ground_pound', 0.82, 'out', { spin: 720, y: -0.05, add: low }), k(104, 'fight_idle', 0.2, 'io', { spin: 720 })],
  meltdown: [k(0, 'power_up', 0.05), k(26, 'power_up', 0.42, 'out', { y: -0.16, add: { spine_01: [22, 0, 0], spine_02: [18, 0, 0], Head: [16, 0, 0] } }), k(84, 'power_up', 0.5, 'lin', { y: -0.24, add: { spine_01: [30, 0, 0], spine_02: [24, 0, 0], Head: [20, 0, 0] } }), k(92, 'awaken', 0.6, 'snap', { y: 0.35, add: { spine_01: [-20, 0, 0], spine_02: [-20, 0, 0], Head: [-14, 0, 0] } }), k(116, 'awaken', 0.72, 'out', { y: 0.05, add: back }), k(150, 'fight_idle', 0.3)],

  splinters: [k(0, 'dual_cross', 0.1), k(9, 'dual_cross', 0.3, 'out', { spin: -70, y: 0.1 }), k(14, 'dual_cross', 0.65, 'snap', { spin: 0, z: 0.25, y: 0.1 }), k(22, 'dual_cross', 0.72, 'out', { z: 0.22 }), k(38, 'levitate', 0.3)],
  through: [k(0, 'dual_cross', 0.1), k(11, 'dual_cross', 0.28, 'out', { y: -0.15, z: -0.15, add: low }), k(18, 'dual_cross', 0.65, 'snap', { z: 0, add: low }), k(29, 'dual_cross', 0.7, 'lin', { add: low }), k(33, 'nin_idle', 0.4, 'snap', { y: 0.08 }), k(56, 'levitate', 0.3)],
  stance: [k(0, 'nin_idle', 0.1), k(5, 'nin_idle', 0.6, 'snap', { y: 0.12, add: { Head: [12, 0, 0] } }), k(42, 'nin_idle', 1.2, 'lin', { y: 0.16, add: { Head: [14, 0, 0] } }), k(58, 'levitate', 0.4)],
  riposte: [k(0, 'dual_combo', 0.95, 'lin', { spin: -120, y: 0.1 }), k(9, 'dual_combo', 1.1, 'out', { spin: -90, y: 0.1 }), k(13, 'dual_cross', 0.65, 'snap', { spin: 360, z: 0.4 }), k(24, 'dual_cross', 0.74, 'out', { spin: 360, z: 0.35 }), k(46, 'levitate', 0.4, 'io', { spin: 360 })],
  guillotine: [k(0, 'jump_land', 0.1), k(7, 'jump_land', 0.3, 'out', { y: -0.12 }), k(14, 'levitate', 0.5, 'snap', { spin: 0 }), k(34, 'overhead', 0.52, 'out', { spin: 360, add: back }), k(48, 'overhead', 0.98, 'snap', { spin: 360, flip: 24, add: low }), k(60, 'overhead', 1.04, 'out', { spin: 360, flip: 8, add: low }), k(78, 'levitate', 0.3, 'io', { spin: 360 })],
  panes: slices,
};
/** Third jab of each string; the others reuse the duel strikes. */
const THIRD: StrikeDef[] = [
  { clip: 'hook', at: 0.62, limb: 'hand_r', lunge: 0.2, add: { spine_01: [6, 12, 0] } }, { clip: 'jab_l', at: 0.5, limb: 'hand_l', lunge: 0.22, add: { spine_01: [8, -10, 0], spine_02: [4, -10, 0] } },
  { clip: 'jab_r', at: 0.38, limb: 'hand_r', lunge: 0.22, add: { spine_01: [8, 12, 0] } }, { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.2 },
];
const SLAM: StrikeDef = { clip: 'overhead', at: 0.52, limb: 'hand_r', flip: 0, add: { spine_01: [24, 0, 0], spine_02: [18, 0, 0] } };
export function m1Strike(c: CharId, i: number, fin: string): StrikeDef { const s = STRIKES[c]; return i === 0 ? s.light1 : i === 1 ? s.light2 : i === 2 ? THIRD[c] : fin === 'upper' ? { ...s.launcher, hop: Math.max(0.3, s.launcher.hop ?? 0) } : fin === 'slam' ? SLAM : s.light3; }
/** Limbs that leave a trail during a special. */
export const LIMBS: Record<string, string[]> = { flurry: ['hand_l', 'hand_r'], reach: ['hand_r'], undertow: ['hand_r'], 'drag+': ['hand_r'], fault: ['hand_r'], slag: ['hand_r'], fissure: ['hand_r'], meteor: ['foot_l', 'foot_r'], splinters: ['hand_r', 'hand_l'], through: ['hand_r', 'hand_l'], riposte: ['hand_r', 'hand_l'], guillotine: ['hand_r'], panes: ['hand_r', 'hand_l'] };
