// Battlegrounds move list. Frame data at 60 Hz, all of it data: the simulation interprets these tables and the
// choreography file gives each entry its animation.
import { type CharId, ownerOnly } from '../game/moves';
import { AWK } from './awaken';

export interface HitDef {
  /** first and last active frame */
  at: number; to?: number;
  /** centre of the volume ahead of the attacker, its radius, and optional reach that turns it into a line */
  fwd: number; r: number; len?: number; y?: number;
  dmg: number; stun: number;
  /** horizontal and vertical launch speed; anything with `up` or kb over 8 sends the body flying */
  kb: number; up: number;
  /** goes through a guard */
  brk?: boolean;
  /** can hit a body lying on the floor */
  otg?: boolean;
  /** hit again every n frames */
  every?: number;
  /** drag the target in front of the attacker instead of pushing it away */
  pull?: boolean;
  /** start the skill's grab sequence on contact */
  grab?: boolean;
  /** jump to this many more people standing near whoever was hit */
  chain?: number;
  /** push outward from the centre, not along the facing */
  radial?: boolean;
  /** locks whoever it hits in ice until they are struck again or it wears off */
  ice?: boolean;
  /** share of the damage that comes back as health */
  leech?: number;
  w: number;
}
export interface Shot { at: number; speed: number; r: number; life: number; yaw?: number; dmg: number; stun: number; kb: number; up: number; boom?: number; /** passes through people and hits again every n frames */ every?: number; kind: 'slag' | 'shard' | 'orb' | 'edge' | 'ice' | 'void' | 'drake' | 'cannon' | 'moon' | 'bullet' | 'nade' | 'knife' | 'gum' | 'round' | 'mirror' | 'hook' | 'rock' | 'blaze' | 'lion' | 'bolt' | 'scythe' | 'gale' | 'atom' | 'gloom' | 'card' | 'mine' | 'code' | 'prism'; /** drags everybody within this distance toward it */ draw?: number; ice?: boolean; pull?: boolean; chain?: number; leech?: number; brk?: boolean; }
export interface Blast { at: number; fwd: number; side?: number; r: number; dmg: number; stun: number; kb: number; up: number; brk?: boolean; seek?: boolean; kind: 'fire' | 'blaze' | 'bolt' | 'glass' | 'shadow' | 'blood' | 'ice' | 'star' | 'lava' | 'drake' | 'sea' | 'moon' | 'bullet' | 'gum' | 'wire' | 'mirror' | 'grav' | 'reap' | 'gust' | 'atom' | 'gloom' | 'card' | 'mine' | 'code' | 'prism'; }
export interface Grab { dur: number; rel: number; dmg: number; kb: number; up: number; back?: boolean; run?: number; /** victim path: frame, ahead, height */ path: [number, number, number][]; tick?: [number, number]; /** what the throw does on top of throwing */ ice?: number; boom?: number; chain?: number; leech?: number; /** a finisher: the throw at the end always puts them down */ fatal?: boolean; }
export interface Skill {
  id: string; name: string; dur: number; cd: number; range: number;
  hits?: HitDef[]; shots?: Shot[]; blasts?: Blast[]; grab?: Grab;
  /** forward speed over a frame window */
  go?: [number, number, number][];
  /** jump speed at a frame; `leap` steers so the landing meets the target, then `hits` with land:true fire */
  hop?: [number, number]; leap?: { at: number; air: number; h: number }; land?: HitDef;
  armor?: [number, number]; inv?: [number, number];
  /** vanish at a and appear beside the target at b */
  blink?: { a: number; b: number; how: 'under' | 'through' };
  counter?: [number, number];
  /** what follows a successful counter, and whether the fighter drinks the power that hit them instead of stepping behind */
  then?: Skill; drink?: boolean;
}
const h = (at: number, fwd: number, r: number, dmg: number, stun: number, kb: number, up: number, w: number, o: Partial<HitDef> = {}): HitDef => ({ at, fwd, r, dmg, stun, kb, up, w, ...o });

export interface M1 { S: number; A: number; R: number; dmg: number; step: number; r: number; }
const m = (S: number, A: number, R: number, dmg: number, step: number, r = 1): M1 => ({ S, A, R, dmg, step, r });
export interface Kit { hp: number; run: number; sprint: number; weight: number; m1: [M1, M1, M1, M1]; skills: [Skill, Skill, Skill, Skill]; super: Skill; /** share of special damage returned as health */ leech?: number; /** earned fighters hit harder than the rest: damage multiplier */ might?: number; }

export const KITS: Record<CharId, Kit> = {
  0: { hp: 100, run: 5.6, sprint: 8.2, weight: 1, m1: [m(7, 3, 9, 4, 3.2), m(7, 3, 10, 4, 3.4), m(8, 3, 11, 5, 3.6), m(11, 4, 20, 8, 4.2, 1.15)],
    skills: [
      { id: 'reach', name: 'Long Reach', dur: 46, cd: 480, range: 8.5, hits: [h(17, 1, 0.75, 7, 38, 0, 0, 0.6, { to: 21, len: 7.8, pull: true })] },
      { id: 'undertow', name: 'Undertow', dur: 66, cd: 720, range: 11, inv: [6, 32], blink: { a: 9, b: 31, how: 'under' }, hits: [h(33, 0.4, 1.7, 13, 30, 2, 12.5, 1, { to: 37, brk: true })] },
      { id: 'flurry', name: 'Black Hands', dur: 88, cd: 600, range: 4, go: [[4, 58, 3.4]], hits: [h(11, 1.2, 1.15, 2, 22, 0.6, 0, 0.25, { to: 55, every: 6 }), h(65, 1.4, 1.35, 7, 30, 14, 4.5, 1.05, { to: 68 })] },
      { id: 'drag', name: 'Floor Drag', dur: 44, cd: 900, range: 6.5, go: [[6, 22, 14]], hits: [h(8, 0.9, 1, 3, 30, 0, 0, 0.4, { to: 22, grab: true, brk: true })],
        grab: { dur: 74, rel: 52, dmg: 13, kb: 15, up: 5.5, run: 11, tick: [8, 1], path: [[0, 0.9, 0.5], [10, 0.85, 0.05], [44, 0.85, 0.05], [52, 1.1, 1.0]] } },
    ],
    super: { id: 'allofit', name: 'Swallow', dur: 118, cd: 0, range: 15, armor: [0, 70], hits: [h(48, 2, 2.6, 5, 30, 0.5, 0, 0.7, { to: 66, len: 13, every: 6, brk: true, otg: true }), h(70, 2, 3, 24, 40, 19, 9, 1.6, { to: 74, len: 13, brk: true, otg: true })] } },
  1: { hp: 112, run: 5.1, sprint: 7.5, weight: 1.2, m1: [m(8, 3, 10, 5, 3.0), m(9, 3, 11, 5, 3.2), m(9, 3, 12, 6, 3.4), m(13, 4, 23, 10, 4.2, 1.2)],
    skills: [
      { id: 'livewire', name: 'Live Wire', dur: 48, cd: 540, range: 7, hits: [h(18, 1, 0.9, 10, 52, 1, 0, 0.7, { to: 22, len: 6.4 })] },
      { id: 'suplex', name: 'Suplex', dur: 38, cd: 780, range: 2.6, go: [[4, 14, 8]], hits: [h(9, 0.9, 1.05, 2, 30, 0, 0, 0.3, { to: 15, grab: true, brk: true })],
        grab: { dur: 76, rel: 34, dmg: 17, kb: -4.5, up: 5.5, back: true, path: [[0, 0.75, 0], [12, 0.5, 0.15], [22, 0.0, 1.05], [32, -1.15, 0.25], [34, -1.25, 0.05]] } },
      { id: 'charge', name: 'Line Breaker', dur: 72, cd: 660, range: 8, armor: [8, 52], go: [[13, 50, 13.5]], hits: [h(14, 0.8, 1.15, 13, 30, 15, 6.5, 1.1, { to: 50, brk: true })] },
      { id: 'fault', name: 'Ground Fault', dur: 78, cd: 900, range: 7.5, leap: { at: 12, air: 32, h: 3.2 }, land: h(0, 0, 4, 18, 34, 5, 11.5, 1.35, { radial: true, brk: true, otg: true }) },
    ],
    super: { id: 'blackout', name: 'Blackout', dur: 130, cd: 0, range: 10, armor: [0, 110], blasts: [44, 54, 64, 74, 84].map((at, i) => ({ at, fwd: 3 + i, side: i % 2 ? 2 : -2, r: 2.5, dmg: 11, stun: 34, kb: 3, up: i === 4 ? 13 : 4, brk: true, seek: true, kind: 'bolt' as const })) } },
  2: { hp: 120, run: 4.8, sprint: 7.1, weight: 1.35, m1: [m(9, 3, 11, 5, 2.8), m(10, 3, 11, 6, 3.0), m(10, 3, 13, 6, 3.2), m(14, 4, 25, 11, 4, 1.25)],
    skills: [
      { id: 'slag', name: 'Slag Shot', dur: 46, cd: 0, range: 15, shots: [{ at: 19, speed: 21, r: 0.55, life: 70, dmg: 12, stun: 26, kb: 10, up: 5.5, boom: 2.3, kind: 'slag' }] },
      { id: 'fissure', name: 'Fissure', dur: 64, cd: 660, range: 9.5, blasts: [2.0, 4.2, 6.4, 8.6].map((fwd, i) => ({ at: 24 + i * 6, fwd, r: 1.6, dmg: 11, stun: 30, kb: 2, up: 11.5, brk: true, kind: 'fire' as const })) },
      { id: 'grip', name: 'Furnace Grip', dur: 42, cd: 840, range: 3.4, go: [[5, 18, 9]], hits: [h(11, 0.9, 1.05, 2, 30, 0, 0, 0.3, { to: 18, grab: true, brk: true })],
        grab: { dur: 84, rel: 54, dmg: 16, kb: 16, up: 6, tick: [10, 1], path: [[0, 0.8, 0], [14, 0.85, 0.55], [50, 0.85, 0.6], [54, 0.9, 0.6]] } },
      { id: 'meteor', name: 'Meteor', dur: 104, cd: 1080, range: 12, inv: [16, 50], armor: [0, 70], leap: { at: 16, air: 48, h: 8 }, land: h(0, 0, 4.6, 22, 38, 8, 10.5, 1.55, { radial: true, brk: true, otg: true }) },
    ],
    super: { id: 'meltdown', name: 'Meltdown', dur: 150, cd: 0, range: 7, armor: [0, 120], hits: [h(30, 0, 5.5, 2, 20, -3, 0, 0.2, { to: 78, every: 12, radial: true, brk: true }), h(92, 0, 9, 38, 44, 19, 11, 1.6, { to: 97, radial: true, brk: true, otg: true })] } },
  3: { hp: 92, run: 6.0, sprint: 8.8, weight: 0.9, m1: [m(6, 3, 8, 4, 3.4), m(6, 3, 9, 4, 3.6), m(7, 3, 10, 4, 3.8), m(10, 4, 19, 8, 4.6, 1.2)],
    skills: [
      { id: 'splinters', name: 'Splinters', dur: 38, cd: 420, range: 13, shots: [-0.26, -0.13, 0, 0.13, 0.26].map((yaw) => ({ at: 14, speed: 27, r: 0.35, life: 34, yaw, dmg: 4, stun: 24, kb: 2, up: 0, kind: 'shard' as const })) },
      { id: 'through', name: 'Pass Through', dur: 56, cd: 600, range: 9, inv: [8, 22], blink: { a: 12, b: 18, how: 'through' }, hits: [h(30, -3.6, 1.5, 15, 42, 2, 7, 1, { to: 33, len: 7.2, brk: true })] },
      { id: 'stance', name: 'Still Water', dur: 58, cd: 720, range: 3, counter: [4, 42], hits: [] },
      { id: 'guillotine', name: 'Guillotine', dur: 78, cd: 840, range: 7.5, inv: [10, 26], leap: { at: 8, air: 40, h: 4.4 }, land: h(0, 0.5, 2.6, 18, 34, 4, -1, 1.25, { brk: true, otg: true }) },
    ],
    super: { id: 'panes', name: 'Thousand Cuts', dur: 140, cd: 0, range: 9, inv: [0, 118], hits: [h(28, 4.5, 5, 2, 26, 0, 0, 0.3, { to: 92, every: 6, brk: true, otg: true }), h(112, 4.5, 5.4, 22, 44, 15, 9, 1.6, { to: 115, brk: true, otg: true })] } },
  4: { hp: 150, might: 1.35, run: 5.2, sprint: 7.8, weight: 1.25, leech: 0.25, m1: [m(9, 3, 11, 5, 3.0), m(10, 3, 11, 5, 3.2), m(10, 3, 12, 6, 3.3), m(14, 4, 24, 10, 4.3, 1.25)],
    skills: [
      { id: 'tithe', name: 'Tithe', dur: 50, cd: 540, range: 9, hits: [h(18, 1, 0.8, 8, 42, 0, 0, 0.7, { to: 23, len: 8.6, pull: true })] },
      { id: 'impale', name: 'Impale', dur: 62, cd: 660, range: 10, blasts: [2.0, 3.9, 5.8, 7.7, 9.6].map((fwd, i) => ({ at: 22 + i * 4, fwd, side: i % 2 ? 0.35 : -0.35, r: 1.45, dmg: 11, stun: 32, kb: 1.5, up: 12, brk: true, kind: 'blood' as const })) },
      { id: 'gore', name: 'Gore', dur: 54, cd: 840, range: 6.5, armor: [4, 32], go: [[8, 30, 12.5]], hits: [h(10, 0.9, 1.1, 3, 30, 0, 0, 0.5, { to: 30, grab: true, brk: true })],
        grab: { dur: 82, rel: 48, dmg: 16, kb: -12, up: 7.5, back: true, tick: [12, 1], path: [[0, 0.95, 0.4], [9, 0.5, 1.75], [38, 0.42, 1.85], [48, -0.5, 1.7]] } },
      { id: 'verdict', name: 'Verdict', dur: 88, cd: 960, range: 8.5, armor: [6, 50], leap: { at: 14, air: 34, h: 3.6 }, land: h(0, 0.9, 3.5, 21, 38, 6, 10.5, 1.5, { radial: true, brk: true, otg: true }) },
    ],
    super: { id: 'coronation', name: 'Coronation', dur: 152, cd: 0, range: 7.5, armor: [0, 122], hits: [h(26, 0, 6.5, 2, 20, -4, 0, 0.2, { to: 80, every: 12, radial: true, brk: true }), h(92, 0, 8.5, 37, 46, 10, 15, 1.6, { to: 97, radial: true, brk: true, otg: true })] } },
  5: { hp: 130, might: 1.4, run: 6.3, sprint: 9.4, weight: 0.95, m1: [m(6, 3, 9, 4, 3.4), m(7, 3, 9, 4, 3.6), m(7, 3, 11, 5, 3.7), m(10, 4, 20, 8, 4.5, 1.15)],
    skills: [
      { id: 'arc', name: 'Arc Lash', dur: 42, cd: 480, range: 8, hits: [h(15, 1, 0.8, 9, 42, 1, 0, 0.65, { to: 18, len: 7.4, chain: 2 })] },
      { id: 'orb', name: 'Ball Lightning', dur: 44, cd: 660, range: 9, shots: [{ at: 22, speed: 6.6, r: 1.15, life: 92, dmg: 3.4, stun: 24, kb: 3.2, up: 0, every: 12, kind: 'orb' }] },
      { id: 'thunderstep', name: 'Thunderstep', dur: 48, cd: 600, range: 9, inv: [5, 19], blink: { a: 8, b: 13, how: 'through' }, hits: [h(19, 0, 2.9, 14, 34, 9, 6, 1.1, { to: 22, radial: true, brk: true })] },
      { id: 'rod', name: 'Lightning Rod', dur: 40, cd: 900, range: 3.4, go: [[4, 17, 10]], hits: [h(10, 0.9, 1.05, 2, 30, 0, 0, 0.3, { to: 17, grab: true, brk: true })],
        grab: { dur: 82, rel: 50, dmg: 17, kb: 9, up: 9, path: [[0, 0.8, 0], [9, 0.85, 0.2], [24, 1.3, 2.9], [44, 1.35, 3.2], [50, 1.3, 0.15]] } },
    ],
    super: { id: 'skybreaker', name: 'Skybreaker', dur: 142, cd: 0, range: 13, inv: [16, 108], armor: [0, 116], leap: { at: 20, air: 88, h: 9 }, land: h(0, 0, 7, 30, 46, 15, 12, 1.6, { radial: true, brk: true, otg: true }),
      blasts: [34, 43, 52, 61, 70, 79].map((at, i) => ({ at, fwd: 2 + i, side: i % 2 ? 2.5 : -2.5, r: 1.8, dmg: 5, stun: 40, kb: 1.5, up: 0, brk: true, seek: true, kind: 'bolt' as const })) } },
  6: { hp: 106, run: 5.9, sprint: 8.7, weight: 0.98, m1: [m(7, 3, 9, 4, 3.3, 1.15), m(8, 3, 10, 4.5, 3.4, 1.2), m(8, 3, 11, 5, 3.6, 1.2), m(11, 4, 21, 8.5, 4.3, 1.35)],
    skills: [
      { id: 'edge', name: 'Loose Cut', dur: 40, cd: 420, range: 8, shots: [{ at: 15, speed: 17, r: 0.9, life: 30, dmg: 9, stun: 28, kb: 5, up: 2, kind: 'edge' }] },
      { id: 'strikepoint', name: 'Strike Point', dur: 48, cd: 600, range: 6, go: [[17, 23, 17]], hits: [h(19, 1, 0.75, 15, 36, 13, 4, 1.2, { to: 24, len: 2.4, brk: true })] },
      { id: 'drink', name: 'Drink It In', dur: 52, cd: 720, range: 4, counter: [5, 40], drink: true, then: { id: 'giveback', name: 'Give It Back', dur: 44, cd: 0, range: 4, inv: [0, 15], hits: [h(14, 0.6, 2.5, 13, 38, 12, 6.5, 1.2, { to: 18, brk: true })] } },
      { id: 'jailbreak', name: 'Jailbreak', dur: 40, cd: 900, range: 4.6, hits: [h(13, 0.9, 0.9, 3, 30, 0, 0, 0.4, { to: 18, len: 2.8, grab: true, brk: true })],
        grab: { dur: 84, rel: 56, dmg: 12, kb: 12, up: 7, tick: [14, 2], path: [[0, 2.2, 0.2], [10, 1.1, 0.15], [24, 1.05, 0.1], [34, 1.1, 0.9], [56, 1.15, 0.5]] } },
    ],
    super: { id: 'whole', name: 'Whole Again', dur: 136, cd: 0, range: 12, armor: [0, 104], go: [[40, 84, 6.5]], hits: [h(42, 0.9, 2.3, 3.5, 24, 1.5, 0, 0.5, { to: 83, every: 8, brk: true }), h(98, 1, 1.9, 29, 44, 17, 10, 1.6, { to: 103, len: 12, brk: true, otg: true })] } },
  7: { hp: 122, run: 5.0, sprint: 7.4, weight: 1.22, m1: [m(9, 3, 10, 5, 2.9), m(9, 3, 11, 5, 3.0), m(11, 3, 13, 6, 3.2, 1.2), m(14, 4, 24, 10, 4.1, 1.25)],
    skills: [
      { id: 'icicles', name: 'Icicle Volley', dur: 46, cd: 480, range: 9, shots: [-0.26, -0.13, 0, 0.13, 0.26].map((yaw, i) => ({ at: 15 + i * 3, yaw, speed: 20, r: 0.62, life: 34, dmg: 5, stun: 22, kb: 2, up: 0, kind: 'ice' as const })) },
      { id: 'spires', name: 'Frozen Spires', dur: 64, cd: 660, range: 9, blasts: [[2, 0], [3.7, -0.7], [3.7, 0.7], [5.6, -1.5], [5.6, 0], [5.6, 1.5], [7.7, -0.9], [7.7, 0.9]].map(([fwd, side]) => ({ at: 20 + Math.round(fwd * 2.2), fwd, side, r: 1.3, dmg: 10, stun: 32, kb: 2, up: 11.5, brk: true, kind: 'ice' as const })) },
      { id: 'sculpture', name: 'Ice Sculpture', dur: 54, cd: 720, range: 4, counter: [5, 42], then: { id: 'shatter', name: 'Ice Sculpture', dur: 50, cd: 0, range: 3, inv: [0, 20], hits: [h(17, 0.8, 2.6, 17, 40, 10, 9, 1.3, { to: 21, brk: true })] } },
      { id: 'freeze', name: 'Flash Freeze', dur: 62, cd: 960, range: 3.4, armor: [6, 32], hits: [h(28, 0, 3.6, 7, 84, 0, 0, 0.9, { to: 32, radial: true, brk: true, ice: true })] },
    ],
    super: { id: 'absolute', name: 'Absolute Zero', dur: 168, cd: 0, range: 8, armor: [0, 140], hits: [h(44, 0, 9, 8, 96, 0, 0, 1, { to: 52, radial: true, brk: true, otg: true, ice: true }), h(112, 0, 9.4, 30, 46, 12, 12, 1.6, { to: 117, radial: true, brk: true, otg: true })] } },
  8: { hp: 172, might: 1.5, run: 5.9, sprint: 8.9, weight: 1.35, m1: [m(8, 3, 9, 5, 3.2, 1.2), m(8, 3, 10, 5, 3.3, 1.2), m(9, 3, 11, 6, 3.5, 1.25), m(12, 4, 21, 10, 4.3, 1.4)],
    skills: [
      { id: 'horizon', name: 'Event Horizon', dur: 48, cd: 600, range: 10, shots: [{ at: 24, speed: 3.6, r: 1.15, life: 150, dmg: 3, stun: 22, kb: 0.5, up: 0, every: 16, kind: 'void', draw: 5.2 }] },
      { id: 'starfall', name: 'Starfall', dur: 74, cd: 720, range: 14, blasts: [0, 1, 2, 3, 4, 5].map((i) => ({ at: 24 + i * 7, fwd: 3 + i * 1.2, side: i % 2 ? 1.6 : -1.6, r: 1.9, dmg: 8, stun: 32, kb: 4, up: 8, brk: true, seek: true, kind: 'star' as const })) },
      { id: 'fold', name: 'Fold Space', dur: 46, cd: 540, range: 11, inv: [4, 20], blink: { a: 7, b: 14, how: 'through' }, hits: [h(19, 0, 3.2, 14, 36, -7, 7, 1.2, { to: 23, radial: true, brk: true })] },
      { id: 'weigh', name: 'Weighed', dur: 46, cd: 900, range: 7.5, hits: [h(17, 1, 0.95, 3, 30, 0, 0, 0.4, { to: 22, len: 6.4, grab: true, brk: true })],
        grab: { dur: 96, rel: 64, dmg: 20, kb: 9, up: 10, tick: [16, 2], path: [[0, 3, 0.6], [14, 2.4, 2.2], [46, 2.2, 4.4], [57, 2.2, 4.6], [64, 2.2, 0.1]] } },
    ],
    super: { id: 'collapse', name: 'Last Light', dur: 176, cd: 0, range: 12, inv: [10, 146], armor: [0, 150], hits: [h(40, 0, 11, 2.4, 22, -5, 0, 0.2, { to: 118, every: 12, radial: true, brk: true, otg: true }), h(138, 0, 11, 46, 50, 15, 16, 1.7, { to: 143, radial: true, brk: true, otg: true })] } },
  9: { hp: 108, might: 1.05, run: 6.3, sprint: 9.3, weight: 0.94, m1: [m(6, 3, 8, 4, 3.4), m(7, 3, 9, 4.5, 3.5, 1.1), m(7, 3, 10, 5, 3.6), m(10, 4, 19, 8.5, 4.5, 1.2)],
    skills: [
      { id: 'glare', name: 'Hard Look', dur: 54, cd: 480, range: 9, hits: [h(16, 1, 0.75, 2.6, 24, 0.4, 0, 0.35, { to: 33, len: 8.8, every: 5 }), h(36, 1, 0.9, 5, 32, 10, 4.5, 0.9, { to: 39, len: 8.8 })] },
      { id: 'meltline', name: 'Melt Line', dur: 56, cd: 660, range: 6, blasts: [0, -1, 1, -2, 2, -3, 3].map((i) => ({ at: 20 + Math.abs(i) * 3, fwd: 3.4 - Math.abs(i) * 0.25, side: i * 1.35, r: 1.25, dmg: 12, stun: 34, kb: 5, up: 10, brk: true, kind: 'lava' as const })) },
      { id: 'schools', name: 'Every School', dur: 92, cd: 600, range: 4, go: [[4, 62, 3.6]], hits: [h(10, 1.1, 1.15, 2.2, 22, 0.6, 0, 0.3, { to: 55, every: 9 }), h(68, 1.3, 1.45, 9, 34, 15, 5.5, 1.15, { to: 72, brk: true })] },
      { id: 'getaway', name: 'Getaway', dur: 58, cd: 780, range: 9, inv: [6, 30], blink: { a: 9, b: 17, how: 'through' }, hits: [h(19, -2.4, 1.3, 4, 44, 0, 0, 0.5, { to: 22, len: 3.4, brk: true })], blasts: [{ at: 34, fwd: -2.9, r: 2.5, dmg: 13, stun: 36, kb: 5, up: 11, brk: true, seek: true, kind: 'lava' }] },
    ],
    super: { id: 'toash', name: 'Burn It Down', dur: 146, cd: 0, range: 10, armor: [0, 132], hits: [h(40, 0, 7.5, 3.6, 30, -1.5, 0, 0.2, { to: 104, every: 12, radial: true, brk: true }), h(118, 0, 8.6, 30, 46, 17, 11, 1.6, { to: 123, radial: true, brk: true, otg: true })],
      blasts: [52, 64, 76, 88, 100].map((at, i) => ({ at, fwd: 3 + i * 0.6, side: i % 2 ? 3 : -3, r: 2, dmg: 6, stun: 34, kb: 2, up: 3, brk: true, seek: true, kind: 'lava' as const })) } },
  10: { hp: 160, might: 1.38, run: 5.0, sprint: 7.6, weight: 1.45, m1: [m(10, 3, 11, 6, 3.0, 1.15), m(10, 3, 12, 6, 3.1, 1.15), m(11, 3, 14, 7, 3.3, 1.1), m(15, 4, 25, 12, 4.4, 1.3)],
    skills: [
      { id: 'redfist', name: 'Red Dragon', dur: 60, cd: 540, range: 6.5, armor: [6, 32], go: [[20, 30, 19]], hits: [h(23, 0.9, 1.25, 17, 38, 18, 6, 1.35, { to: 31, len: 1.2, brk: true })] },
      { id: 'greencoil', name: 'Green Dragon', dur: 70, cd: 600, range: 7.5, inv: [5, 20], go: [[6, 44, 10.5]], hits: [h(12, 0.4, 1.9, 3, 24, 1, 0, 0.4, { to: 42, every: 8, radial: true }), h(48, 0.6, 2.1, 8, 34, 3, 13, 1, { to: 52, brk: true })] },
      { id: 'twins', name: 'Both of Them', dur: 62, cd: 720, range: 13, shots: [-1, 1].map((s, i) => ({ at: 22 + i * 5, speed: 15, yaw: s * 0.07, r: 1, life: 62, dmg: 12, stun: 30, kb: 9, up: 7, boom: 2.5, brk: true, kind: 'drake' as const })) },
      { id: 'bash', name: 'Skull Bash', dur: 44, cd: 900, range: 4, armor: [4, 24], go: [[6, 20, 11]], hits: [h(12, 0.9, 1.15, 2, 30, 0, 0, 0.4, { to: 21, grab: true, brk: true })],
        grab: { dur: 96, rel: 66, dmg: 19, kb: 19, up: 7, tick: [18, 3], path: [[0, 0.95, 0], [12, 0.85, 0.35], [17, 0.85, 0.35], [20, 1.05, 0.3], [32, 0.85, 0.38], [37, 1.08, 0.3], [56, 0.8, 0.45], [66, 1.15, 0.4]] } },
    ],
    super: { id: 'dragonbash', name: 'Dragon Bash', dur: 168, cd: 0, range: 12, armor: [0, 140], go: [[36, 74, 12]], hits: [h(38, 0.8, 2.2, 4, 26, 2, 0, 0.6, { to: 74, every: 9, brk: true }), h(84, 0.8, 2.6, 10, 50, 2, 15, 1.1, { to: 88, brk: true, otg: true }), h(122, 1.2, 6.2, 34, 48, 16, 12, 1.7, { to: 127, radial: true, brk: true, otg: true })] } },
  // SHIP KING: the owner's. Nobody was asked whether this is fair.
  11: { hp: 320, might: 2, run: 6.6, sprint: 10, weight: 2, m1: [m(6, 4, 7, 7, 3.0, 1.35), m(6, 4, 7, 7, 3.1, 1.35), m(8, 4, 9, 8, 3.3, 1.4), m(11, 5, 17, 14, 4.6, 1.6)],
    skills: [
      { id: 'broadside', name: 'Full Broadside', dur: 58, cd: 300, range: 16, armor: [2, 50], shots: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: 18 + (i % 2) * 6 + Math.floor(i / 2) * 2, yaw: (i - 3) * 0.13, speed: 23, r: 0.9, life: 62, dmg: 12, stun: 32, kb: 11, up: 7, boom: 2.6, brk: true, kind: 'cannon' as const })) },
      { id: 'dropanchor', name: 'Drop Anchor', dur: 78, cd: 360, range: 13, armor: [0, 60], leap: { at: 12, air: 32, h: 6 }, land: h(0, 0, 5.6, 30, 46, 13, 14, 1.6, { radial: true, brk: true, otg: true }) },
      { id: 'riptide', name: 'Riptide', dur: 74, cd: 420, range: 10, armor: [0, 62], hits: [h(12, 0, 9, 2.4, 26, -8, 0, 0.3, { to: 46, every: 8, radial: true, brk: true }), h(52, 0, 6, 24, 48, 6, 19, 1.4, { to: 56, radial: true, brk: true, otg: true })] },
      { id: 'plank', name: 'Walk the Plank', dur: 46, cd: 480, range: 6.5, armor: [2, 26], hits: [h(14, 2.6, 1.5, 3, 30, 0, 0, 0.5, { to: 22, grab: true, brk: true, len: 3.4 })],
        grab: { dur: 74, rel: 54, dmg: 34, kb: 30, up: 9, path: [[0, 3, 0.2], [14, 1, 0.1], [30, 0.95, 0.7], [44, -0.6, 1.8], [54, 1.3, 0.9]] } },
    ],
    super: { id: 'fleet', name: 'Ghost Fleet', dur: 150, cd: 0, range: 18, armor: [0, 150], inv: [0, 150], hits: [h(40, 5, 12, 130, 70, 18, 20, 1.7, { to: 46, radial: true, brk: true, otg: true })], blasts: round11() } },
  // WOCKEE: the owner's other one. Everybody else is moving slower; he would like that noted.
  12: { hp: 320, might: 2, run: 7.4, sprint: 11.2, weight: 1.6, m1: [m(5, 3, 6, 7, 3.4, 1.4), m(5, 3, 6, 7, 3.5, 1.4), m(6, 3, 8, 8, 3.7, 1.45), m(9, 4, 15, 14, 5, 1.6)],
    skills: [
      { id: 'crescents', name: 'Crescents', dur: 50, cd: 270, range: 16, armor: [2, 40], shots: [[11, -0.08, 1.3, 7], [19, 0.08, 1.3, 7], [29, 0, 2, 12]].map(([at, yaw, r, dmg]) => ({ at, yaw, speed: 27, r, life: 46, every: 4, dmg, stun: 32, kb: 8, up: 5, brk: true, kind: 'moon' as const })) },
      { id: 'holdstill', name: 'Hold Still', dur: 78, cd: 420, range: 11, armor: [0, 70], inv: [6, 60], hits: [h(12, 0, 12, 2, 66, 0, 0, 0.2, { to: 16, radial: true, brk: true }), h(58, 0, 12, 34, 52, 14, 13, 1.6, { to: 62, radial: true, brk: true, otg: true })] },
      { id: 'notthere', name: 'Not There', dur: 58, cd: 330, range: 14, inv: [2, 36], blink: { a: 6, b: 13, how: 'under' }, hits: [h(15, 0, 2.8, 5, 26, 0, 0, 0.35, { to: 33, every: 5, radial: true, brk: true }), h(38, 0, 3.8, 24, 46, 20, 9, 1.5, { to: 42, radial: true, brk: true, otg: true })] },
      { id: 'onecut', name: 'One Cut', dur: 66, cd: 360, range: 12, inv: [8, 46], go: [[14, 22, 78]], hits: [h(14, 1, 1.9, 4, 46, 0, 0, 0.4, { to: 22, every: 3, brk: true })], blasts: [0, 1, 2, 3, 4, 5].map((i) => ({ at: 42, fwd: -0.5 - i * 1.9, r: 2.3, dmg: 16, stun: 44, kb: 8, up: 12, brk: true, kind: 'moon' as const })) },
    ],
    super: { id: 'moonfall', name: 'Moonfall', dur: 150, cd: 0, range: 18, armor: [0, 150], inv: [0, 150], hits: [h(40, 5, 12, 130, 70, 18, 20, 1.7, { to: 46, radial: true, brk: true, otg: true })], blasts: round11('moon') } },
  // CASSIAN: keeps his distance, keeps his temper, keeps his shoes clean
  13: { hp: 104, run: 6.0, sprint: 8.9, weight: 1, m1: [m(7, 3, 8, 4, 3.2), m(7, 3, 9, 4.5, 3.4), m(8, 3, 11, 5, 3.6, 1.1), m(11, 4, 20, 8.5, 4.3, 1.2)],
    skills: [
      { id: 'quiet', name: 'Three Quiet Ones', dur: 50, cd: 420, range: 14, shots: [[12, 0, 5], [20, 0, 5], [30, 0, 8]].map(([at, yaw, dmg], i) => ({ at, yaw, speed: 44, r: 0.55, life: 26, dmg, stun: i === 2 ? 34 : 26, kb: i === 2 ? 9 : 1.5, up: i === 2 ? 4 : 0, kind: 'bullet' as const })) },
      { id: 'avocado', name: 'Avocado', dur: 48, cd: 660, range: 9, shots: [{ at: 20, speed: 13, r: 0.7, life: 44, dmg: 15, stun: 36, kb: 11, up: 10, boom: 3.1, brk: true, kind: 'nade' }] },
      { id: 'inverted', name: 'Strategic Swing', dur: 72, cd: 720, range: 9, inv: [8, 20], leap: { at: 10, air: 28, h: 3 }, land: h(0, 0.4, 2.9, 17, 36, 14, 8, 1.3, { radial: true, brk: true }) },
      { id: 'shoes', name: 'Mind the Shoes', dur: 42, cd: 840, range: 4, go: [[5, 18, 12]], hits: [h(8, 0.9, 1.1, 2, 30, 0, 0, 0.4, { to: 18, grab: true, brk: true })],
        grab: { dur: 84, rel: 60, dmg: 15, kb: 18, up: 7, tick: [14, 2], path: [[0, 0.95, 0], [12, 0.85, 0.05], [18, 0.85, 0.28], [30, 0.95, 0.1], [36, 0.95, 0.1], [52, 0.9, 0.05], [60, 1.15, 0.3]] } },
    ],
    super: { id: 'looseends', name: 'Loose Ends', dur: 150, cd: 0, range: 12, armor: [0, 130], hits: [h(116, 0.5, 6.6, 30, 48, 18, 12, 1.7, { to: 121, radial: true, brk: true, otg: true })],
      blasts: [20, 27, 34, 41, 48, 55, 62, 69, 76, 83].map((at, i) => ({ at, fwd: 3 + (i % 4), side: [0, 2, -2, 1, -1][i % 5], r: 1.7, dmg: 4.5, stun: 32, kb: 1.5, up: 0, brk: true, seek: true, kind: 'bullet' as const })) } },
  // SILHOUETTE: nobody hears her arrive and nobody can say where she went
  14: { hp: 94, might: 1.04, run: 6.8, sprint: 10, weight: 0.88, m1: [m(6, 3, 7, 4, 3.5, 1.1), m(6, 3, 8, 4, 3.6, 1.1), m(7, 3, 9, 5, 3.8, 1.1), m(10, 4, 19, 8.5, 4.7, 1.25)],
    skills: [
      { id: 'hush', name: 'Hush', dur: 48, cd: 480, range: 8, inv: [5, 24], blink: { a: 8, b: 15, how: 'through' }, hits: [h(17, -2.6, 1.3, 15, 42, 4, 3, 1.1, { to: 21, len: 3.8, brk: true })] },
      { id: 'twofold', name: 'Twofold', dur: 76, cd: 600, range: 4, go: [[4, 48, 4]], hits: [h(9, 1.1, 1.3, 2.2, 22, 0.6, 0, 0.3, { to: 45, every: 5 }), h(54, 1.3, 1.6, 8, 32, 14, 5, 1.1, { to: 58 })] },
      { id: 'nothing', name: 'Nothing There', dur: 54, cd: 660, range: 3, counter: [4, 40], hits: [], then: { id: 'behind', name: 'Nothing There', dur: 46, cd: 0, range: 3, inv: [0, 20], hits: [h(13, 0.9, 1.9, 18, 42, 8, 8, 1.3, { to: 18, brk: true })] } },
      { id: 'lowdusk', name: 'Long Shadow', dur: 58, cd: 660, range: 11, shots: [{ at: 18, speed: 19, r: 1.1, life: 40, dmg: 10, stun: 34, kb: 5, up: 3, brk: true, kind: 'edge' }], blasts: [0, 1, 2, 3].map((i) => ({ at: 24 + i * 4, fwd: 2.4 + i * 1.8, side: 0, r: 1.4, dmg: 4, stun: 32, kb: 3, up: 7, kind: 'shadow' as const })) },
    ],
    super: { id: 'nobodysaw', name: 'Nobody Saw', dur: 136, cd: 0, range: 12, inv: [6, 112], blink: { a: 10, b: 24, how: 'under' }, hits: [h(28, 0, 6.5, 4.6, 32, -2, 0, 0.5, { to: 96, every: 9, radial: true, brk: true, otg: true }), h(110, 0, 6.8, 28, 48, 14, 11, 1.7, { to: 115, radial: true, brk: true, otg: true })] } },
  // THE WIDOW: eight legs, one briefcase
  15: { hp: 140, might: 1.28, run: 5.5, sprint: 8.1, weight: 1.15, m1: [m(8, 3, 9, 5, 3.0, 1.3), m(8, 3, 10, 5, 3.1, 1.3), m(9, 3, 12, 6, 3.3, 1.35), m(13, 4, 22, 10, 4.2, 1.45)],
    skills: [
      { id: 'diamonds', name: 'Diamonds', dur: 50, cd: 480, range: 13, shots: [-2, -1, 0, 1, 2].map((i) => ({ at: 15 + Math.abs(i), yaw: i * 0.1, speed: 27, r: 0.55, life: 42, dmg: 5, stun: 28, kb: 4, up: 2, kind: 'ice' as const })) },
      { id: 'thread', name: 'Come Here', dur: 56, cd: 600, range: 9.5, hits: [h(16, 1, 0.9, 4, 34, 0, 0, 0.6, { to: 21, len: 9, pull: true, brk: true }), h(34, 1, 1.9, 12, 34, 12, 7, 1.2, { to: 38, brk: true })] },
      { id: 'eightlegs', name: 'Eight Legs', dur: 82, cd: 660, range: 4.5, armor: [4, 56], go: [[6, 50, 3.6]], hits: [h(11, 1.3, 1.7, 2.2, 24, 0.5, 0, 0.35, { to: 52, every: 5, brk: true }), h(60, 1.4, 2, 9, 36, 15, 7, 1.3, { to: 64, brk: true })] },
      { id: 'payment', name: 'Payment', dur: 64, cd: 840, range: 7, blasts: [{ at: 40, fwd: 3.6, side: 0, r: 3.2, dmg: 20, stun: 42, kb: 14, up: 12, brk: true, seek: true, kind: 'fire' }] },
    ],
    super: { id: 'thermite', name: 'Four Thousand Degrees', dur: 156, cd: 0, range: 11, armor: [0, 140], hits: [h(30, 0, 8, 3, 28, -5, 0, 0.3, { to: 84, every: 9, radial: true, brk: true }), h(122, 0, 8.4, 32, 50, 18, 12, 1.8, { to: 127, radial: true, brk: true, otg: true })],
      blasts: [0, 1, 2].flatMap((k) => Array.from({ length: 5 + k * 2 }, (_, i, A = 5 + k * 2) => ({ at: 92 + k * 8, fwd: Math.cos((i / A) * 6.283) * (2.4 + k * 2.2), side: Math.sin((i / A) * 6.283) * (2.4 + k * 2.2), r: 1.8, dmg: 7, stun: 34, kb: 4, up: 6, brk: true, kind: 'lava' as const }))) } },
  // VEX: close, quick, and never quiet about it
  16: { hp: 94, run: 6.8, sprint: 10, weight: 0.86, m1: [m(5, 3, 7, 4, 2.9), m(5, 3, 7, 4, 3.0), m(6, 3, 9, 5, 3.2), m(10, 4, 18, 8.5, 4.0, 1.2)],
    skills: [
      { id: 'flip', name: 'Butterfly', dur: 66, cd: 420, range: 5, go: [[4, 40, 6.4]], hits: [h(8, 1, 1.25, 2, 22, 0.6, 0, 0.28, { to: 38, every: 4 }), h(46, 1.2, 1.6, 8, 34, 15, 5, 1.1, { to: 50 })] },
      { id: 'chew', name: 'Chew on This', dur: 46, cd: 600, range: 10, shots: [{ at: 20, speed: 9.5, r: 0.95, life: 70, dmg: 13, stun: 54, kb: 4, up: 9, boom: 2.7, brk: true, kind: 'gum' }] },
      { id: 'verse', name: 'Bible Backwards', dur: 40, cd: 840, range: 4.4, go: [[4, 17, 14]], hits: [h(7, 0.9, 1.1, 2, 30, 0, 0, 0.4, { to: 17, grab: true, brk: true })],
        grab: { dur: 82, rel: 62, dmg: 12, kb: 16, up: 8, back: true, tick: [8, 1.6], path: [[0, 0.95, 0], [10, 0.8, 0.1], [22, 0.7, 0.1], [50, 0.7, 0.1], [56, 0.8, 0.5], [62, 0.9, 0.9]] } },
      { id: 'confess', name: 'Confession', dur: 48, cd: 480, range: 12, inv: [3, 16], go: [[3, 14, -11]], hop: [3, 6], shots: [-0.2, -0.1, 0, 0.1, 0.2].map((yaw, i) => ({ at: 15 + Math.abs(i - 2), yaw, speed: 32, r: 0.55, life: 34, dmg: 4.6, stun: 28, kb: 3, up: 1, kind: 'knife' as const })) },
    ],
    super: { id: 'lastrites', name: 'Last Rites', dur: 140, cd: 0, range: 10, armor: [0, 122], go: [[10, 84, 5]], hits: [h(14, 0.6, 3, 2.9, 26, 0.4, 0, 0.4, { to: 86, every: 6, radial: true, brk: true, otg: true }), h(112, 0.4, 6.2, 27, 50, 17, 13, 1.7, { to: 117, radial: true, brk: true, otg: true })],
      shots: Array.from({ length: 12 }, (_, i) => ({ at: 90 + Math.floor(i / 2), yaw: (i / 12) * 6.283, speed: 24, r: 0.6, life: 30, dmg: 4, stun: 30, kb: 3, up: 2, brk: true, kind: 'knife' as const })) } },
  // GUNNER: slow to start, hard to argue with
  17: { hp: 118, might: 0.95, run: 5, sprint: 7.2, weight: 1.25, m1: [m(10, 3, 11, 4.8, 3.1, 1.1), m(11, 3, 12, 5, 3.2, 1.1), m(12, 3, 14, 6, 3.3, 1.15), m(15, 4, 24, 9, 4.4, 1.35)],
    skills: [
      { id: 'oneround', name: 'One Round', dur: 70, cd: 690, range: 18, armor: [6, 30], go: [[31, 40, -7]], shots: [{ at: 30, speed: 62, r: 0.75, life: 26, dmg: 17, stun: 46, kb: 11, up: 4, brk: true, kind: 'round' }] },
      { id: 'stock', name: 'Stock Options', dur: 58, cd: 480, range: 4, armor: [4, 36], go: [[6, 32, 5.5]], hits: [h(14, 1.3, 1.9, 7, 28, 2, 0, 0.9, { to: 18 }), h(34, 1.4, 2.1, 12, 36, 14, 5, 1.4, { to: 38, brk: true })] },
      { id: 'recoil', name: 'Recoil', dur: 78, cd: 720, range: 9, inv: [8, 20], leap: { at: 12, air: 32, h: 4.2 }, blasts: [{ at: 11, fwd: 0, r: 2.6, dmg: 5, stun: 32, kb: 5, up: 8, brk: true, kind: 'fire' }], land: h(0, 0.4, 3.3, 17, 38, 13, 9, 1.5, { radial: true, brk: true }) },
      { id: 'delivery', name: 'Special Delivery', dur: 64, cd: 930, range: 13, blasts: [34, 44, 54].map((at, i) => ({ at, fwd: 5 + i * 1.6, side: [0, 1.6, -1.6][i], r: 2.1, dmg: 7.5, stun: 34, kb: 4, up: 8, brk: true, seek: true, kind: 'fire' as const })) },
    ],
    super: { id: 'bigone', name: 'The Big One', dur: 150, cd: 0, range: 16, armor: [0, 140], go: [[97, 112, -9]], hits: [h(96, 1, 1.9, 42, 56, 30, 10, 2, { to: 101, len: 17, brk: true, otg: true }), h(96, 0.6, 3.6, 10, 40, 14, 9, 1.2, { to: 100, radial: true, brk: true })] } },
  // ECHO: the ground is hers before you get there
  18: { hp: 98, run: 6.5, sprint: 9.5, weight: 0.94, m1: [m(7, 3, 8, 4.5, 3.4), m(7, 3, 9, 5, 3.5), m(8, 3, 11, 6, 3.6), m(12, 4, 20, 9.5, 4.3, 1.25)],
    skills: [
      { id: 'reel', name: 'Reel In', dur: 52, cd: 480, range: 10, hits: [h(15, 1, 0.85, 5, 36, 0, 0, 0.6, { to: 20, len: 9.6, pull: true, brk: true }), h(32, 1.1, 1.8, 10, 32, 13, 6, 1.1, { to: 36 })] },
      { id: 'stakes', name: 'Stakes Out', dur: 56, cd: 600, range: 9, inv: [3, 12], blasts: [0, 1, 2, 3].map((i) => ({ at: 20 + i * 5, fwd: 2.4 + i * 1.9, side: i % 2 ? 0.6 : -0.6, r: 1.6, dmg: 6.5, stun: 38, kb: 2, up: 8, brk: true, kind: 'wire' as const })) },
      { id: 'footprints', name: 'No Footprints', dur: 54, cd: 660, range: 11, inv: [4, 26], blink: { a: 8, b: 21, how: 'under' }, hits: [h(25, 0.6, 2, 15, 42, 9, 10, 1.3, { to: 29, brk: true })] },
      { id: 'hangtime', name: 'Hang Time', dur: 76, cd: 720, range: 9, inv: [6, 16], leap: { at: 9, air: 32, h: 4.6 }, land: h(0, 0.5, 3, 18, 42, 12, 9, 1.5, { radial: true, brk: true }) },
    ],
    super: { id: 'languages', name: 'Say It in Seven Languages', dur: 144, cd: 0, range: 11, armor: [0, 128], hits: [h(24, 0, 7.4, 3.2, 30, -5, 0, 0.4, { to: 92, every: 8, radial: true, brk: true }), h(114, 0, 6.8, 30, 54, 16, 14, 1.8, { to: 119, radial: true, brk: true, otg: true })] } },
  // MARCUS: fewer moves than you, and all of them work
  19: { hp: 118, might: 1.06, run: 6.1, sprint: 9, weight: 1.1, m1: [m(6, 3, 8, 5.5, 2.9), m(6, 3, 9, 6, 3.0), m(7, 3, 10, 6.5, 3.1), m(11, 4, 20, 11, 4.0, 1.25)],
    skills: [
      { id: 'lesson', name: 'First Lesson', dur: 46, cd: 360, range: 6.5, armor: [5, 20], go: [[7, 16, 24]], hits: [h(12, 1.1, 1.5, 17, 40, 12, 4, 1.4, { to: 18, brk: true })] },
      { id: 'disarm', name: 'Hand It Over', dur: 42, cd: 720, range: 4.2, go: [[4, 15, 13]], hits: [h(7, 0.9, 1.1, 3, 30, 0, 0, 0.5, { to: 16, grab: true, brk: true })],
        grab: { dur: 86, rel: 66, dmg: 15, kb: 14, up: 9, tick: [14, 3], path: [[0, 0.95, 0], [14, 0.85, 0.05], [28, 0.8, 0.1], [44, 0.75, 0.05], [56, 0.7, 0.9], [66, 1.3, 0]] } },
      { id: 'sentimental', name: 'Too Sentimental', dur: 62, cd: 540, range: 5, armor: [4, 44], go: [[6, 40, 6.5]], hits: [h(11, 1, 1.5, 6, 26, 1, 0, 0.7, { to: 14 }), h(22, 1, 1.5, 6, 26, 1, 0, 0.7, { to: 25 }), h(38, 1.1, 1.8, 12, 38, 19, 7, 1.5, { to: 42, brk: true })] },
      { id: 'yearsdead', name: 'Ten Years Dead', dur: 56, cd: 660, range: 11, inv: [3, 25], blink: { a: 7, b: 20, how: 'under' }, hits: [h(24, 0.5, 1.9, 18, 46, 8, 4, 1.5, { to: 28, brk: true })] },
    ],
    super: { id: 'exam', name: 'Final Exam', dur: 146, cd: 0, range: 8, armor: [0, 130], go: [[12, 92, 5.6]], hits: [h(16, 0.9, 2.4, 3.4, 26, 0.3, 0, 0.5, { to: 92, every: 7, brk: true, otg: true }), h(116, 1.2, 2.8, 31, 56, 26, 8, 2, { to: 121, brk: true, otg: true })] } },
  // REFLECT: never where the last pane was
  20: { hp: 104, run: 6.1, sprint: 9, weight: 1, m1: [m(7, 3, 8, 5, 3.0), m(8, 3, 10, 5.5, 3.1), m(9, 3, 12, 6.5, 3.3), m(13, 4, 21, 10.5, 4.2, 1.3)],
    skills: [
      { id: 'closer', name: 'Look Closer', dur: 46, cd: 420, range: 12, shots: [-0.26, -0.13, 0, 0.13, 0.26].map((yaw, i) => ({ at: 16 + Math.abs(i - 2) * 2, yaw, speed: 26, r: 0.6, life: 38, dmg: 5, stun: 30, kb: 4, up: 1, kind: 'mirror' as const })) },
      { id: 'mirrorstep', name: 'Step Through', dur: 52, cd: 540, range: 12, inv: [4, 24], blink: { a: 8, b: 19, how: 'under' }, hits: [h(23, 0.8, 2, 16, 42, 15, 6, 1.4, { to: 27, brk: true })] },
      { id: 'house', name: 'House of Mirrors', dur: 66, cd: 780, range: 6, armor: [0, 40], blasts: [0, 1, 2, 3, 4, 5].map((i) => ({ at: 26 + i * 3, fwd: Math.cos(i * 1.047) * 2.8, side: Math.sin(i * 1.047) * 2.8, r: 1.9, dmg: 6, stun: 36, kb: 5, up: 7, brk: true, kind: 'mirror' as const })), hits: [h(46, 0, 3.6, 9, 38, 14, 8, 1.2, { to: 50, radial: true, brk: true })] },
      { id: 'badluck', name: 'Seven Years', dur: 60, cd: 660, range: 14, shots: [{ at: 26, speed: 13, r: 1.5, life: 74, dmg: 7, stun: 30, kb: 2, up: 2, every: 9, brk: true, kind: 'mirror' }] },
    ],
    super: { id: 'loop', name: 'Infinite Loop', dur: 146, cd: 0, range: 12, armor: [0, 134], inv: [0, 16], hits: [h(26, 0, 7.6, 4.2, 34, -4, 0, 0.1, { to: 96, every: 10, radial: true, brk: true }), h(118, 0, 7.6, 30, 56, 18, 13, 1.9, { to: 123, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4].map((i) => ({ at: 34 + i * 11, fwd: 3 + (i % 3) * 1.4, side: [0, 2.2, -2.2][i % 3], r: 2, dmg: 3.5, stun: 32, kb: 2, up: 4, seek: true, brk: true, kind: 'mirror' as const })) } },
  // GRAVITY KID: everything he does ends with something heavy hitting the floor
  21: { hp: 106, might: 1.02, run: 5.7, sprint: 8.4, weight: 0.96, m1: [m(7, 3, 9, 5, 3.0), m(8, 3, 10, 5.5, 3.1), m(9, 3, 12, 6.5, 3.3), m(12, 4, 21, 11, 4.0, 1.3)],
    skills: [
      { id: 'headsup', name: 'Heads Up', dur: 56, cd: 480, range: 14, shots: [0, 1, 2].map((i) => ({ at: 20 + i * 6, yaw: (i - 1) * 0.12, speed: 22, r: 0.85, life: 52, dmg: 8, stun: 32, kb: 7, up: 5, boom: 1.9, kind: 'rock' as const })) },
      { id: 'wrongway', name: 'Wrong Way Up', dur: 66, cd: 660, range: 6, armor: [4, 44], hits: [h(20, 0, 4.4, 6, 40, 0, 15, 0.9, { to: 24, radial: true, brk: true }), h(44, 0, 4.8, 13, 40, 7, -6, 1.4, { to: 49, radial: true, brk: true, otg: true })] },
      { id: 'badlanding', name: 'Bad Landing', dur: 80, cd: 660, range: 11, inv: [6, 18], leap: { at: 9, air: 36, h: 7 }, land: h(0, 0.3, 3.9, 19, 42, 14, 10, 1.7, { radial: true, brk: true }) },
      { id: 'zerog', name: 'Zero G', dur: 46, cd: 840, range: 7.5, hits: [h(16, 1, 0.95, 3, 30, 0, 0, 0.4, { to: 21, len: 6.6, grab: true, brk: true })],
        grab: { dur: 92, rel: 70, dmg: 16, kb: 9, up: 12, path: [[0, 2.6, 0.2], [16, 2.3, 2.2], [34, 2, 3], [56, 1.9, 3.4], [66, 1.9, 2.4], [70, 1.9, 0]] } },
    ],
    super: { id: 'floats', name: 'Everybody Floats', dur: 146, cd: 0, range: 12, armor: [0, 130], hits: [h(26, 0, 7.8, 3, 34, -2, 4, 0.1, { to: 92, every: 11, radial: true, brk: true }), h(114, 0, 7.8, 33, 56, 12, 16, 2, { to: 119, radial: true, brk: true, otg: true })] } },
  // VOIDBANE: long reach, wide cuts, and she is never where the last one came from
  22: { hp: 108, might: 1.05, run: 5.8, sprint: 8.6, weight: 1, m1: [m(8, 3, 9, 5.5, 3.1, 1.2), m(8, 3, 10, 6, 3.2, 1.2), m(9, 3, 12, 7, 3.4, 1.3), m(13, 4, 22, 11, 4.2, 1.45)],
    skills: [
      { id: 'cleanse', name: 'Cleanse', dur: 54, cd: 420, range: 5.5, armor: [4, 24], go: [[8, 18, 10]], hits: [h(17, 0.2, 3, 16, 40, 13, 5, 1.3, { to: 22, radial: true, brk: true })] },
      { id: 'allflash', name: 'All Flash', dur: 62, cd: 540, range: 13, shots: [{ at: 20, speed: 17, r: 1.25, life: 62, dmg: 7, stun: 32, kb: 3, up: 2, every: 9, brk: true, kind: 'scythe' }] },
      { id: 'lastseason', name: 'So Last Season', dur: 52, cd: 600, range: 13, inv: [4, 25], blink: { a: 8, b: 20, how: 'under' }, hits: [h(24, 0.5, 2.3, 17, 42, 12, 7, 1.4, { to: 28, brk: true })] },
      { id: 'impurities', name: 'Impurities', dur: 66, cd: 660, range: 9, hits: [h(16, 1, 0.9, 5, 40, 0, 0, 0.6, { to: 21, len: 7.6, pull: true, brk: true }), h(38, 0.9, 2.1, 14, 40, 6, 13, 1.4, { to: 43, brk: true })], blasts: [0, 1, 2].map((i) => ({ at: 40 + i * 4, fwd: 2.2 + i * 1.7, r: 1.5, dmg: 5, stun: 32, kb: 3, up: 9, brk: true, kind: 'reap' as const })) },
    ],
    super: { id: 'judgement', name: 'Cleanse This World', dur: 148, cd: 0, range: 12, armor: [0, 132], inv: [0, 14], hits: [h(24, 0, 7.4, 3.6, 34, -4, 0, 0.1, { to: 92, every: 11, radial: true, brk: true }), h(116, 0, 7.6, 33, 56, 20, 11, 2, { to: 121, radial: true, brk: true, otg: true })] } },
  // SPINOVER: by the time the bell over the door rings he has been through you twice
  23: { hp: 94, run: 7, sprint: 10.4, weight: 0.9, m1: [m(5, 3, 7, 4, 3.6), m(6, 3, 8, 4.5, 3.7), m(7, 3, 9, 5.5, 3.9), m(10, 4, 18, 9, 4.8, 1.25)],
    skills: [
      { id: 'orderup', name: 'Order Up', dur: 50, cd: 390, range: 13, shots: [0, 1, 2, 3].map((i) => ({ at: 12 + i * 6, yaw: [-0.1, 0.1, -0.04, 0.04][i], speed: 31, r: 0.8, life: 34, dmg: 5, stun: 28, kb: 4, up: 1, kind: 'gale' as const })) },
      { id: 'spinover', name: 'Spin Over', dur: 62, cd: 540, range: 8, armor: [4, 42], go: [[8, 42, 14]], hits: [h(10, 0.3, 1.7, 3.2, 26, 1, 0, 0.3, { to: 38, every: 6, radial: true }), h(43, 0.8, 2, 8, 36, 15, 7, 1.2, { to: 47, brk: true })] },
      { id: 'doubleshift', name: 'Double Shift', dur: 54, cd: 600, range: 14, inv: [3, 24], blink: { a: 6, b: 17, how: 'under' }, hits: [h(20, 0.4, 2, 7, 30, 1, 0, 0.8, { to: 23, brk: true }), h(31, 0.6, 2.2, 10, 38, 13, 8, 1.3, { to: 35, brk: true })] },
      { id: 'headwind', name: 'Headwind', dur: 60, cd: 660, range: 9, armor: [6, 30], hits: [h(22, 1, 1.7, 13, 40, 22, 6, 1.4, { to: 27, len: 7, brk: true })], blasts: [0, 1, 2].map((i) => ({ at: 24 + i * 4, fwd: 2.6 + i * 2.2, r: 1.5, dmg: 4, stun: 30, kb: 8, up: 7, kind: 'gust' as const })) },
    ],
    super: { id: 'samedream', name: 'The Same Dream', dur: 146, cd: 0, range: 12, armor: [0, 130], go: [[20, 96, 3.5]], hits: [h(22, 0, 6.8, 3.2, 30, -5, 2, 0.1, { to: 96, every: 9, radial: true, brk: true }), h(114, 0, 7.2, 31, 54, 22, 14, 1.9, { to: 119, radial: true, brk: true, otg: true })] } },
  // OG BLASTFORGE: the strongest thing any universe made of this man
  24: { hp: 150, might: 1.3, run: 5.5, sprint: 8.2, weight: 1.4, m1: [m(8, 3, 10, 6, 3.1), m(9, 3, 11, 6.5, 3.2), m(9, 3, 12, 7.5, 3.4), m(12, 4, 22, 12, 4.4, 1.5)],
    skills: [
      { id: 'twofires', name: 'Two Fires', dur: 52, cd: 390, range: 15, shots: [0, 1, 2].map((i) => ({ at: 16 + i * 6, yaw: (i - 1) * 0.16, speed: 23, r: 0.8, life: 64, dmg: 9, stun: 32, kb: 8, up: 5, boom: 2.5, kind: 'blaze' as const })) },
      { id: 'conquest', name: 'Conquest', dur: 70, cd: 600, range: 10, armor: [0, 50], blasts: [3, 5.2, 7.4, 9.6].map((fwd, i) => ({ at: 26 + i * 5, fwd, r: 2, dmg: 10, stun: 36, kb: 4, up: 12, brk: true, kind: 'blaze' as const })) },
      { id: 'untouchable', name: 'Out of Phase', dur: 60, cd: 600, range: 13, inv: [4, 34], blink: { a: 9, b: 24, how: 'under' }, hits: [h(28, 0.2, 2.7, 20, 44, 14, 8, 1.5, { to: 33, radial: true, brk: true })] },
      { id: 'therule', name: 'That Is the Rule', dur: 44, cd: 780, range: 4, armor: [0, 24], go: [[5, 18, 9]], hits: [h(12, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 19, grab: true, brk: true })], grab: { dur: 88, rel: 62, dmg: 22, kb: 18, up: 9, tick: [9, 1], path: [[0, 0.9, 0], [14, 0.95, 0.7], [54, 0.95, 0.9], [62, 1, 0.8]] } },
    ],
    super: { id: 'trueform', name: 'True Form', dur: 156, cd: 0, range: 13, armor: [0, 140], inv: [0, 20], hits: [h(28, 0, 8.4, 3, 34, -5, 2, 0.2, { to: 96, every: 10, radial: true, brk: true }), h(120, 0, 9.4, 40, 60, 20, 15, 2.2, { to: 126, radial: true, brk: true, otg: true })] } },
  // AU BLASTFORGE: armour on nearly everything, and fire you can stand behind
  25: { hp: 124, might: 1.02, run: 5.2, sprint: 7.8, weight: 1.3, m1: [m(8, 3, 10, 5.5, 3.0), m(9, 3, 10, 6, 3.1), m(9, 3, 12, 6.5, 3.3), m(13, 4, 22, 11, 4.1, 1.35)],
    skills: [
      { id: 'girder', name: 'Girder', dur: 50, cd: 420, range: 15, shots: [{ at: 20, speed: 27, r: 0.9, life: 60, dmg: 6, stun: 32, kb: 6, up: 2, every: 6, brk: true, kind: 'blaze' }] },
      { id: 'framework', name: 'Framework', dur: 66, cd: 600, range: 10, armor: [6, 44], blasts: [0, 1, 2, 3, 4].map((i) => ({ at: 22 + i * 5, fwd: 2.4 + i * 1.7, side: i % 2 ? 0.7 : -0.7, r: 1.7, dmg: 8, stun: 34, kb: 3, up: 11, brk: true, kind: 'blaze' as const })) },
      { id: 'loadbearing', name: 'Load-Bearing', dur: 58, cd: 540, range: 5.5, armor: [0, 46], go: [[16, 26, 12]], hits: [h(24, 0.7, 2.1, 18, 42, 18, 6, 1.5, { to: 29, brk: true })] },
      { id: 'cage', name: 'Cage', dur: 74, cd: 780, range: 8, armor: [0, 40], hits: [h(18, 0, 6.2, 2.6, 34, -6, 0, 0.2, { to: 42, every: 8, radial: true, brk: true }), h(54, 0, 4.2, 14, 44, 6, 13, 1.5, { to: 59, radial: true, brk: true })] },
    ],
    super: { id: 'cathedral', name: 'Cathedral', dur: 150, cd: 0, range: 12, armor: [0, 134], hits: [h(28, 0, 7.6, 3, 34, -5, 1, 0.1, { to: 92, every: 11, radial: true, brk: true }), h(116, 0, 8.4, 34, 56, 14, 18, 2, { to: 122, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4, 5].map((i) => ({ at: 60 + i * 9, fwd: Math.cos(i * 1.047) * 4.4, side: Math.sin(i * 1.047) * 4.4, r: 2, dmg: 4, stun: 34, kb: 2, up: 6, kind: 'blaze' as const })) } },
  // SUPERIOR: reach, style, and animals
  26: { hp: 112, might: 1.1, run: 5.8, sprint: 8.7, weight: 1.05, m1: [m(7, 3, 9, 5.5, 3.3), m(8, 3, 10, 6, 3.4), m(9, 3, 11, 6.5, 3.6), m(12, 4, 20, 11, 4.4, 1.3)],
    skills: [
      { id: 'lion', name: 'Charging Lion', dur: 56, cd: 480, range: 16, shots: [{ at: 22, speed: 20, r: 1.35, life: 84, dmg: 8, stun: 34, kb: 7, up: 5, every: 9, boom: 3, brk: true, kind: 'lion' }] },
      { id: 'brushstroke', name: 'Brushstroke', dur: 52, cd: 420, range: 6, armor: [4, 24], go: [[8, 20, 11]], hits: [h(18, 0.3, 3.1, 16, 40, 14, 6, 1.3, { to: 24, radial: true, brk: true })] },
      { id: 'encore', name: 'Encore', dur: 74, cd: 600, range: 11, leap: { at: 10, air: 32, h: 6 }, land: h(0, 0, 4.1, 18, 42, 10, 12, 1.5, { radial: true, brk: true }) },
      { id: 'pride', name: 'Two More', dur: 68, cd: 720, range: 15, shots: [-1, 1].map((i) => ({ at: 20, yaw: i * 0.34, speed: 17, r: 1.1, life: 80, dmg: 6, stun: 32, kb: 5, up: 5, every: 9, boom: 2.6, brk: true, kind: 'lion' as const })) },
    ],
    super: { id: 'masterpiece', name: 'Masterpiece', dur: 148, cd: 0, range: 14, armor: [0, 130], shots: [0, 1, 2, 3].map((i) => ({ at: 34 + i * 12, yaw: (i - 1.5) * 0.3, speed: 21, r: 1.4, life: 80, dmg: 5, stun: 34, kb: 4, up: 4, every: 9, boom: 3, brk: true, kind: 'lion' as const })), hits: [h(26, 0, 7, 3, 32, -4, 1, 0.1, { to: 84, every: 11, radial: true, brk: true }), h(112, 0, 8, 31, 54, 20, 13, 1.9, { to: 118, radial: true, brk: true, otg: true })] } },
  // FORGE-88: freeze with one hand, and then there is the other hand
  27: { hp: 106, might: 1.04, run: 6.1, sprint: 9.1, weight: 0.95, m1: [m(7, 3, 8, 5, 3.1), m(7, 3, 9, 5.5, 3.2), m(8, 3, 11, 6, 3.5), m(11, 4, 20, 10, 4.2, 1.25)],
    skills: [
      { id: 'lefthand', name: 'Left Hand', dur: 50, cd: 600, range: 7.5, hits: [h(18, 1, 1.15, 9, 60, 0, 0, 0.8, { to: 23, len: 6.4, ice: true, brk: true })] },
      { id: 'righthand', name: 'Right Hand', dur: 52, cd: 420, range: 6, armor: [6, 22], go: [[8, 18, 15]], hits: [h(17, 0.8, 1.9, 18, 42, 16, 9, 1.5, { to: 22, brk: true })] },
      { id: 'flashboil', name: 'Flash Boil', dur: 62, cd: 600, range: 11, blasts: [0, 1, 2, 3].map((i) => ({ at: 20 + i * 5, fwd: 2.6 + i * 1.9, r: 1.8, dmg: 9, stun: 34, kb: 4, up: 12, brk: true, kind: 'blaze' as const })) },
      { id: 'blackice', name: 'Black Ice', dur: 58, cd: 660, range: 12, inv: [4, 24], blink: { a: 7, b: 18, how: 'under' }, hits: [h(22, 0.3, 2.3, 8, 34, 0, 0, 0.8, { to: 25, radial: true, brk: true }), h(34, 0.4, 2.5, 11, 42, 13, 9, 1.4, { to: 38, radial: true, brk: true })] },
    ],
    super: { id: 'bothhands', name: 'Both Hands', dur: 148, cd: 0, range: 12, armor: [0, 132], hits: [h(26, 0, 7.4, 3, 34, -4, 0, 0.1, { to: 90, every: 11, radial: true, brk: true }), h(114, 0, 8, 33, 56, 18, 15, 2, { to: 120, radial: true, brk: true, otg: true })] } },
  // DEMON-666: horns first, and it burns afterwards
  28: { hp: 116, might: 1.12, run: 5.8, sprint: 9, weight: 1.15, m1: [m(7, 3, 10, 5.5, 3.1), m(8, 3, 10, 6, 3.2), m(9, 3, 12, 7, 3.5), m(12, 4, 22, 12, 4.3, 1.4)],
    skills: [
      { id: 'brimstone', name: 'Brimstone', dur: 56, cd: 450, range: 15, shots: [0, 1, 2, 3].map((i) => ({ at: 16 + i * 5, yaw: [-0.18, 0.18, -0.06, 0.06][i], speed: 21, r: 0.75, life: 62, dmg: 7, stun: 30, kb: 7, up: 6, boom: 2.3, kind: 'blaze' as const })) },
      { id: 'hornsfirst', name: 'Horns First', dur: 60, cd: 480, range: 12, armor: [4, 36], go: [[12, 34, 24]], hits: [h(14, 0.8, 1.6, 17, 42, 14, 14, 1.5, { to: 34, brk: true })] },
      { id: 'wingbeat', name: 'Wingbeat', dur: 58, cd: 600, range: 7, armor: [0, 32], hits: [h(20, 0, 5.4, 14, 40, 22, 9, 1.3, { to: 26, radial: true, brk: true })] },
      { id: 'collect', name: 'Collect', dur: 44, cd: 780, range: 4, go: [[5, 17, 11]], hits: [h(11, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 18, grab: true, brk: true })], grab: { dur: 92, rel: 66, dmg: 19, kb: 10, up: -4, tick: [8, 1], path: [[0, 0.9, 0], [16, 0.9, 1.2], [50, 0.9, 3], [60, 0.9, 2.8], [66, 1, 0]] } },
    ],
    super: { id: 'openfloor', name: 'Open the Floor', dur: 150, cd: 0, range: 12, armor: [0, 134], hits: [h(28, 0, 7.6, 3, 34, -6, 0, 0.1, { to: 94, every: 11, radial: true, brk: true }), h(116, 0, 8.4, 35, 58, 14, 20, 2.1, { to: 122, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4, 5].map((i) => ({ at: 40 + i * 11, fwd: 3, seek: true, r: 2, dmg: 4, stun: 34, kb: 1, up: 6, brk: true, kind: 'blaze' as const })) } },
  // ROBO-FORGE: optimal range, optimal angle, no opinions
  29: { hp: 118, might: 1.04, run: 5.6, sprint: 9.4, weight: 1.3, m1: [m(7, 3, 9, 5.5, 3.0), m(7, 3, 9, 5.5, 3.1), m(8, 3, 11, 6.5, 3.5), m(12, 4, 21, 11, 4.2, 1.35)],
    skills: [
      { id: 'salvo', name: 'Salvo', dur: 54, cd: 420, range: 17, shots: [0, 1, 2, 3, 4].map((i) => ({ at: 12 + i * 5, yaw: [0, -0.06, 0.06, -0.03, 0.03][i], speed: 38, r: 0.5, life: 44, dmg: 5, stun: 26, kb: 4, up: 2, boom: 1.3, kind: 'bolt' as const })) },
      { id: 'targetlock', name: 'Target Lock', dur: 64, cd: 600, range: 14, armor: [0, 30], hits: [h(28, 1, 0.95, 3.4, 30, 1, 0, 0.2, { to: 46, every: 4, len: 12, brk: true })] },
      { id: 'ram', name: 'Full Thrust', dur: 56, cd: 480, range: 13, armor: [4, 34], go: [[10, 30, 30]], hits: [h(12, 0.7, 1.6, 16, 40, 18, 7, 1.4, { to: 31, brk: true })] },
      { id: 'recalculate', name: 'Recalculate', dur: 58, cd: 660, range: 14, inv: [4, 24], blink: { a: 7, b: 18, how: 'under' }, hits: [h(22, 0.6, 2.2, 18, 42, 9, 13, 1.5, { to: 27, brk: true })] },
    ],
    super: { id: 'terminate', name: 'Terminate', dur: 150, cd: 0, range: 15, armor: [0, 134], hits: [h(24, 0, 6.8, 3, 32, -5, 1, 0.1, { to: 64, every: 10, radial: true, brk: true }), h(76, 1, 2.2, 5, 32, 1, 1, 0.3, { to: 112, every: 7, len: 13, brk: true }), h(118, 1, 2.8, 22, 54, 24, 10, 1.9, { to: 124, len: 13, brk: true, otg: true })] } },
  // PLANET PRIME: slowest man in the game, and the last one standing
  30: { hp: 190, might: 1.34, run: 4.4, sprint: 6.6, weight: 2.1, m1: [m(11, 4, 12, 7.5, 3.2, 1.2), m(12, 4, 13, 8, 3.3, 1.2), m(13, 4, 15, 9, 3.5, 1.3), m(17, 5, 26, 15, 4.4, 1.7)],
    skills: [
      { id: 'smallmoon', name: 'Small Moon', dur: 70, cd: 540, range: 15, armor: [0, 40], shots: [{ at: 30, speed: 17, r: 1.7, life: 80, dmg: 22, stun: 44, kb: 13, up: 10, boom: 3.8, brk: true, kind: 'rock' }] },
      { id: 'tectonics', name: 'Tectonics', dur: 76, cd: 600, range: 12, armor: [0, 56], blasts: [0, 1, 2, 3, 4].map((i) => ({ at: 26 + i * 5, fwd: 2.8 + i * 2, r: 2.1, dmg: 9, stun: 36, kb: 4, up: 13, brk: true, kind: 'grav' as const })) },
      { id: 'hightide', name: 'High Tide', dur: 68, cd: 600, range: 8, armor: [0, 50], hits: [h(28, 0, 6.4, 17, 44, 24, 8, 1.5, { to: 34, radial: true, brk: true })] },
      { id: 'orbit', name: 'Pulled Into Orbit', dur: 84, cd: 780, range: 11, armor: [0, 64], hits: [h(20, 0, 9.4, 2.6, 34, -9, 1, 0.1, { to: 48, every: 8, radial: true, brk: true }), h(62, 0, 4.8, 18, 46, 12, 12, 1.7, { to: 68, radial: true, brk: true })] },
    ],
    super: { id: 'extinction', name: 'Extinction Event', dur: 160, cd: 0, range: 14, armor: [0, 146], hits: [h(30, 0, 9.4, 3, 36, -6, 2, 0.1, { to: 100, every: 11, radial: true, brk: true }), h(126, 0, 10, 42, 62, 18, 18, 2.3, { to: 132, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: 44 + i * 10, fwd: 3, seek: true, r: 2.3, dmg: 5, stun: 36, kb: 1, up: 5, brk: true, kind: 'grav' as const })) } },
  // WEAK BLASTFORGE: the hard mode. Fast feet, small fire, and one wish
  31: { hp: 84, might: 0.8, run: 7.2, sprint: 10.8, weight: 0.7, m1: [m(5, 3, 7, 4, 3.0), m(6, 3, 8, 4, 3.1), m(7, 3, 9, 4.5, 3.3), m(10, 4, 18, 8, 3.8, 1.15)],
    skills: [
      { id: 'sparkler', name: 'Sparkler', dur: 40, cd: 240, range: 9, hits: [h(12, 0.9, 1, 4, 34, 2, 1, 0.4, { to: 30, every: 6, len: 3.4 })] },
      { id: 'smallfire', name: 'Small Fire', dur: 42, cd: 240, range: 13, shots: [{ at: 16, speed: 24, r: 0.5, life: 50, dmg: 7, stun: 32, kb: 5, up: 3, kind: 'blaze' }] },
      { id: 'waitwait', name: 'Wait, Wait, WAIT', dur: 54, cd: 420, range: 6, inv: [2, 30], go: [[4, 18, -6], [30, 42, 26]], hits: [h(36, 0.7, 1.7, 15, 42, 12, 8, 1.3, { to: 42, brk: true })] },
      { id: 'hotwax', name: 'Hot Wax', dur: 50, cd: 540, range: 9, blasts: [{ at: 20, fwd: 3, seek: true, r: 1.9, dmg: 10, stun: 70, kb: 0, up: 2, brk: true, kind: 'blaze' }] },
    ],
    super: { id: 'twocandles', name: 'Two Whole Candles', dur: 140, cd: 0, range: 11, armor: [0, 122], hits: [h(30, 0, 7.8, 2.6, 32, -5, 1, 0.1, { to: 84, every: 11, radial: true, brk: true }), h(106, 0, 8.4, 32, 54, 18, 14, 1.8, { to: 112, radial: true, brk: true, otg: true })] } },
  // ATOMIC FUSION: slow, armoured, and worst when he is standing still
  32: { hp: 130, might: 1.04, run: 5.1, sprint: 7.7, weight: 1.35, m1: [m(8, 3, 10, 5.5, 3), m(9, 3, 11, 6, 3.1), m(9, 3, 13, 7, 3.3), m(13, 4, 22, 11.5, 4.1, 1.4)],
    skills: [
      { id: 'halflife', name: 'Half-Life', dur: 50, cd: 420, range: 14, shots: [-1, 1].map((s) => ({ at: 18 + (s > 0 ? 5 : 0), yaw: s * 0.09, speed: 21, r: 0.75, life: 62, dmg: 9, stun: 34, kb: 8, up: 5, boom: 2.4, kind: 'atom' as const })) },
      { id: 'criticality', name: 'Criticality', dur: 74, cd: 660, range: 7, armor: [0, 54], hits: [h(16, 0, 6, 2, 32, -6, 0, 0.1, { to: 42, every: 8, radial: true, brk: true }), h(50, 0, 5, 20, 48, 17, 11, 1.7, { to: 55, radial: true, brk: true })] },
      { id: 'chainreaction', name: 'Chain Reaction', dur: 62, cd: 540, range: 11, armor: [8, 40], blasts: [2.6, 4.8, 7, 9.2].map((fwd, i) => ({ at: 22 + i * 7, fwd, r: 1.7 + i * 0.25, dmg: 8 + i, stun: 34, kb: 4, up: 9, brk: true, kind: 'atom' as const })) },
      { id: 'fission', name: 'Split the Atom', dur: 46, cd: 720, range: 4, armor: [0, 24], go: [[6, 19, 9]], hits: [h(13, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 20, grab: true, brk: true })], grab: { dur: 84, rel: 58, dmg: 20, kb: 19, up: 10, boom: 3, path: [[0, 0.9, 0], [14, 0.95, 0.5], [50, 0.9, 0.7], [58, 1, 0.6]] } },
    ],
    super: { id: 'groundzero', name: 'Ground Zero', dur: 154, cd: 0, range: 12, armor: [0, 138], hits: [h(28, 0, 8, 3, 34, -6, 2, 0.1, { to: 96, every: 11, radial: true, brk: true }), h(118, 0, 9.6, 40, 62, 24, 16, 2.3, { to: 125, radial: true, brk: true, otg: true })] } },
  // OBLIVION: earned. Everything near him slides toward him, and he heals on what arrives
  33: { hp: 148, might: 1.26, run: 5.4, sprint: 8, weight: 1.4, leech: 0.12, m1: [m(8, 3, 10, 6, 3.1), m(8, 3, 11, 6.5, 3.3), m(9, 3, 12, 7.5, 3.5), m(12, 4, 22, 12, 4.4, 1.5)],
    skills: [
      { id: 'lightsout', name: 'Nothing There to See', dur: 54, cd: 480, range: 13, shots: [{ at: 20, speed: 9, r: 1.3, life: 100, dmg: 5, stun: 30, kb: -2, up: 1, every: 9, draw: 5.5, brk: true, kind: 'gloom' }] },
      { id: 'hisshadow', name: 'His Shadow Has Claws', dur: 64, cd: 540, range: 11, armor: [0, 44], blasts: [3, 5.4, 7.8, 10.2].map((fwd, i) => ({ at: 22 + i * 5, fwd, side: i % 2 ? 0.6 : -0.6, r: 2, dmg: 9, stun: 36, kb: 4, up: 9, brk: true, kind: 'gloom' as const })) },
      { id: 'swallowed', name: 'Swallowed', dur: 58, cd: 540, range: 14, inv: [3, 32], blink: { a: 8, b: 22, how: 'under' }, hits: [h(27, 0.3, 2.8, 19, 46, 13, 11, 1.6, { to: 32, radial: true, brk: true })] },
      { id: 'unmake', name: 'Unmake', dur: 44, cd: 780, range: 4, armor: [0, 24], go: [[5, 18, 9]], hits: [h(12, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 19, grab: true, brk: true })], grab: { dur: 92, rel: 66, dmg: 22, kb: 16, up: 8, tick: [8, 1.2], leech: 0.5, path: [[0, 0.9, 0], [16, 0.95, 0.6], [58, 0.9, 1], [66, 1, 0.8]] } },
    ],
    super: { id: 'lastlight', name: 'The Last Light', dur: 156, cd: 0, range: 13, armor: [0, 140], inv: [0, 20], hits: [h(26, 0, 8.8, 3, 34, -8, 1, 0.1, { to: 100, every: 9, radial: true, brk: true }), h(120, 0, 9.2, 42, 62, 20, 14, 2.3, { to: 127, radial: true, brk: true, otg: true })] } },
  // ANTE: cheap, quick, and every one of his moves is a question
  34: { hp: 100, run: 6.1, sprint: 9, weight: 0.95, m1: [m(6, 3, 8, 4, 3.3), m(6, 3, 9, 4, 3.5), m(7, 3, 10, 5, 3.6), m(10, 4, 18, 8.5, 4.2, 1.15)],
    skills: [
      { id: 'pickacard', name: 'Pick a Card', dur: 44, cd: 300, range: 14, shots: [0, 1, 2, 3, 4].map((i) => ({ at: 12 + i * 3, yaw: (i - 2) * 0.09, speed: 29, r: 0.4, life: 48, dmg: 4, stun: 26, kb: 3, up: 1, kind: 'card' as const })) },
      { id: 'doubledown', name: 'Double Down', dur: 58, cd: 480, range: 12, blasts: [18, 32].map((at, i) => ({ at, fwd: 4, seek: true, r: 1.9 + i * 0.5, dmg: 8 + i * 6, stun: 38, kb: 4 + i * 9, up: 8, brk: i === 1, kind: 'card' as const })) },
      { id: 'callyourbluff', name: 'Call Your Bluff', dur: 52, cd: 660, range: 4, counter: [4, 40], then: { id: 'payup', name: 'Pay Up', dur: 48, cd: 0, range: 4, inv: [0, 20], hits: [h(15, 0.7, 2.5, 20, 44, 17, 9, 1.6, { to: 20, brk: true })], shots: [0, 1, 2, 3, 4, 5].map((i) => ({ at: 16 + i, yaw: (i - 2.5) * 0.2, speed: 27, r: 0.4, life: 36, dmg: 2, stun: 24, kb: 2, up: 1, kind: 'card' as const })) } },
      { id: 'allin', name: 'All In', dur: 54, cd: 540, range: 8, armor: [6, 26], go: [[9, 24, 24]], hits: [h(12, 0.7, 1.6, 15, 42, 12, 9, 1.4, { to: 25, brk: true })] },
    ],
    super: { id: 'thehousewins', name: 'The House Always Wins', dur: 144, cd: 0, range: 13, armor: [0, 126], hits: [h(26, 0, 6.6, 2.4, 32, -4, 1, 0.1, { to: 88, every: 10, radial: true, brk: true }), h(110, 0, 8, 34, 56, 19, 14, 2, { to: 116, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4].map((i) => ({ at: 40 + i * 10, fwd: 3, seek: true, r: 1.8, dmg: 4, stun: 34, kb: 0, up: 3, brk: true, kind: 'card' as const })) } },
  // FARID: nothing he does lands where he is standing, and most of it lands a moment later
  35: { hp: 114, run: 5.4, sprint: 8, weight: 1.15, m1: [m(7, 3, 10, 5, 3), m(8, 3, 10, 5, 3.1), m(8, 3, 12, 6, 3.3), m(12, 4, 20, 10, 4, 1.25)],
    skills: [
      { id: 'breachcharge', name: 'Breaching Charge', dur: 48, cd: 360, range: 13, shots: [{ at: 17, speed: 20, r: 0.5, life: 54, dmg: 15, stun: 42, kb: 13, up: 9, boom: 3.2, brk: true, kind: 'mine' }] },
      { id: 'minefield', name: 'Minefield', dur: 62, cd: 540, range: 9, blasts: [[2.6, -1.6], [4.4, 1.4], [6, -1], [7.6, 1.8], [9, 0]].map(([fwd, side], i) => ({ at: 30 + i * 5, fwd, side, r: 1.8, dmg: 8, stun: 34, kb: 5, up: 11, brk: true, kind: 'mine' as const })) },
      { id: 'shapedexit', name: 'Shaped Exit', dur: 52, cd: 480, range: 5, inv: [4, 28], go: [[10, 26, -19]], blasts: [{ at: 14, fwd: 1, r: 3.2, dmg: 17, stun: 44, kb: 15, up: 11, brk: true, kind: 'mine' }] },
      { id: 'stickyone', name: 'Hold This', dur: 44, cd: 720, range: 4, armor: [0, 22], go: [[5, 17, 9]], hits: [h(12, 0.9, 1.2, 3, 30, 0, 0, 0.4, { to: 18, grab: true, brk: true })], grab: { dur: 84, rel: 62, dmg: 21, kb: 17, up: 13, boom: 3.2, path: [[0, 0.9, 0], [16, 1, 0], [30, 2, 0], [62, 2.3, 0]] } },
    ],
    super: { id: 'detailsbury', name: 'Details Bury You', dur: 152, cd: 0, range: 12, armor: [0, 134], hits: [h(28, 0, 6.8, 2, 34, -5, 0, 0.1, { to: 80, every: 13, radial: true, brk: true }), h(118, 0, 8.6, 30, 58, 17, 17, 2.1, { to: 124, radial: true, brk: true, otg: true })], blasts: Array.from({ length: 9 }, (_, i) => ({ at: 54 + i * 7, fwd: Math.cos(i * 2.4) * (2 + i * 0.55), side: Math.sin(i * 2.4) * (2 + i * 0.55), r: 2.1, dmg: 4, stun: 34, kb: 1, up: 6, brk: true, kind: 'mine' as const })) } },
  // THE ARCHITECT: the longest arms in the game and no patience for anyone inside them
  36: { hp: 98, run: 5.7, sprint: 8.4, weight: 0.92, m1: [m(7, 3, 9, 4.5, 3.5), m(7, 3, 10, 4.5, 3.7), m(8, 3, 11, 5.5, 3.9), m(11, 4, 19, 9, 4.6, 1.3)],
    skills: [
      { id: 'badcode', name: 'Bad Code', dur: 48, cd: 330, range: 15, shots: [0, 1, 2].map((i) => ({ at: 14 + i * 6, yaw: [0.05, -0.05, 0][i], speed: 25, r: 0.55, life: 58, dmg: 6.5, stun: 30, kb: 4, up: 2, chain: 1, kind: 'code' as const })) },
      { id: 'movethewalls', name: 'Move the Walls', dur: 60, cd: 540, range: 11, blasts: [3, 5.2, 7.4, 9.6].map((fwd, i) => ({ at: 20 + i * 5, fwd, r: 1.8, dmg: 8, stun: 36, kb: 7, up: 10, brk: true, kind: 'code' as const })) },
      { id: 'cutandpaste', name: 'Cut and Paste', dur: 54, cd: 480, range: 15, inv: [3, 30], blink: { a: 7, b: 19, how: 'under' }, hits: [h(23, 0.4, 2.5, 16, 42, 15, 7, 1.4, { to: 28, radial: true, brk: true })] },
      { id: 'delete', name: 'Delete', dur: 46, cd: 720, range: 7, hits: [h(15, 1, 0.9, 3, 32, 0, 0, 0.5, { to: 19, len: 6, grab: true, brk: true })], grab: { dur: 86, rel: 62, dmg: 20, kb: 16, up: 10, tick: [9, 1], path: [[0, 2.4, 0.2], [16, 2, 0.9], [54, 2, 1.3], [62, 1.9, 1]] } },
    ],
    super: { id: 'granddesign', name: 'The Grand Design', dur: 152, cd: 0, range: 13, armor: [0, 134], inv: [0, 18], hits: [h(28, 0, 7.8, 2.6, 34, -5, 2, 0.1, { to: 94, every: 11, radial: true, brk: true }), h(118, 0, 8.8, 34, 58, 18, 16, 2, { to: 124, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ at: 52 + i * 6, fwd: Math.cos(i * 0.785) * 5, side: Math.sin(i * 0.785) * 5, r: 1.9, dmg: 4, stun: 34, kb: -3, up: 4, brk: true, kind: 'code' as const })) } },
  // PRISM: soft until somebody hits her
  37: { hp: 98, run: 6.1, sprint: 8.9, weight: 0.88, m1: [m(6, 3, 8, 4, 3.2), m(6, 3, 9, 4, 3.4), m(7, 3, 10, 5, 3.6), m(10, 4, 18, 8.5, 4.2, 1.2)],
    skills: [
      { id: 'sevenways', name: 'Seven Ways', dur: 46, cd: 360, range: 14, shots: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: 15 + (i % 2), yaw: (i - 3) * 0.13, speed: 30, r: 0.5, life: 44, dmg: 4.5, stun: 30, kb: 5, up: 3, kind: 'prism' as const })) },
      { id: 'bendthelight', name: 'Bend the Light', dur: 56, cd: 480, range: 12, inv: [4, 28], blink: { a: 8, b: 19, how: 'under' }, hits: [h(24, 0.3, 2.6, 15, 42, 13, 10, 1.4, { to: 29, radial: true, brk: true })] },
      { id: 'holdingspace', name: 'Holding Space', dur: 54, cd: 660, range: 4, counter: [4, 42], then: { id: 'handitback', name: 'Hand It Back', dur: 50, cd: 0, range: 5, inv: [0, 22], hits: [h(16, 0, 4.4, 21, 48, 18, 10, 1.7, { to: 22, radial: true, brk: true, leech: 0.5 })] } },
      { id: 'feelthis', name: 'Feel This', dur: 66, cd: 600, range: 9, blasts: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: 20 + i * 3, fwd: 1.8 + i * 1.1, side: Math.sin(i * 1.2) * 1.1, r: 1.6, dmg: 5, stun: 34, kb: 2, up: 7, brk: true, kind: 'prism' as const })) },
    ],
    super: { id: 'whitelight', name: 'White Light', dur: 146, cd: 0, range: 12, armor: [0, 128], hits: [h(26, 0, 7.4, 2.5, 34, -4, 2, 0.1, { to: 90, every: 10, radial: true, brk: true, leech: 0.3 }), h(112, 0, 8.6, 34, 58, 19, 16, 2, { to: 118, radial: true, brk: true, otg: true })], blasts: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: 50 + i * 7, fwd: Math.cos(i * 0.898) * 4.2, side: Math.sin(i * 0.898) * 4.2, r: 1.9, dmg: 3.5, stun: 34, kb: -1, up: 4, brk: true, kind: 'prism' as const })) } },
};
/** What the hull throws up as it goes under. */
function round11(kind: Blast['kind'] = 'sea'): Blast[] { return Array.from({ length: 10 }, (_, i) => ({ at: 54 + i * 5, fwd: 5 + Math.cos(i * 2.4) * (3 + i * 0.7), side: Math.sin(i * 2.4) * (3 + i * 0.7), r: 2.6, dmg: 14, stun: 36, kb: 6, up: 14, brk: true, kind })); }
/** Counter follow-up for Still Water. */
/** What a perfect block buys: for two seconds the next punch is this instead. */
export const PAYBACK_T = 130;
export const PAYBACK: Skill = { id: 'payback', name: 'Payback', dur: 50, cd: 0, range: 12, inv: [0, 24], blink: { a: 3, b: 9, how: 'under' }, hits: [h(13, 0.5, 2.3, 22, 54, 23, 8, 1.5, { to: 17, brk: true, otg: true })] };
export const RIPOSTE: Skill = { id: 'riposte', name: 'Still Water', dur: 46, cd: 0, range: 3, inv: [0, 16], hits: [h(13, 1.1, 1.6, 17, 40, 9, 9, 1.2, { to: 17, brk: true })] };

// ------------------------------------------------------------------ Half Sword, holding somebody else's power
// Whatever he has absorbed becomes the other half of the blade, and his own cut, thrust and chain change with it.
type Set4 = [Skill, Skill, Skill, Skill];
const HALF_KIT = KITS[6].skills, CUT = HALF_KIT[0].shots![0], POINT = HALF_KIT[1].hits![0], BREAK = HALF_KIT[3].grab!;
const forge = (el: string, cut: Partial<Shot> | Partial<Shot>[], point: Partial<Skill>, thrust: Partial<HitDef>, grab: Partial<Grab>): Set4 => [
  { ...HALF_KIT[0], name: `${el} Cut`, shots: (Array.isArray(cut) ? cut : [cut]).map((c) => ({ ...CUT, ...c })) },
  { ...HALF_KIT[1], name: `${el} Point`, hits: [{ ...POINT, ...thrust }], ...point }, HALF_KIT[2],
  { ...HALF_KIT[3], name: `${el} Break`, grab: { ...BREAK, ...grab } },
];
const line = (kind: Blast['kind'], n: number, o: Partial<Blast>): Blast[] => Array.from({ length: n }, (_, i) => ({ at: 23 + i * 4, fwd: 2.6 + i * 1.9, r: 1.45, dmg: 7, stun: 32, kb: 2, up: 11, brk: true, kind, ...o }));
export const FORGED: Partial<Record<CharId, Set4>> = {
  // shadow: cuts drag people in, and the thrust comes up out of the floor behind them
  0: forge('Shadow', { pull: true, kb: 0, up: 0, stun: 40 }, { dur: 62, range: 10, inv: [6, 26], blink: { a: 8, b: 25, how: 'under' }, go: [] }, { at: 30, to: 35, fwd: 0.4, len: 2.4, up: 9, kb: 6 }, { tick: [7, 2] }),
  // live current: everything jumps to the next body
  1: forge('Live', { chain: 2, stun: 40 }, {}, { stun: 58, kb: 3, up: 0, chain: 2 }, { chain: 3 }),
  // molten: cuts burst, and the floor erupts past the point
  2: forge('Molten', { boom: 2.7, dmg: 13, kb: 9, up: 7, speed: 16 }, { dur: 58, range: 8, blasts: line('fire', 3, {}) }, { dmg: 11, kb: 5, up: 0 }, { boom: 3 }),
  // glass: the cut splits in three, and he goes straight through whoever he points at
  3: forge('Glass', [-0.24, 0, 0.24].map((yaw) => ({ yaw, dmg: 6, kb: 3, speed: 20 })), { dur: 52, range: 8.5, inv: [6, 20], blink: { a: 9, b: 16, how: 'through' }, go: [] }, { at: 24, to: 28, fwd: -3.4, len: 7, r: 1.3, dmg: 17 }, { dmg: 16 }),
  // blood: everything he draws comes back to him
  4: forge('Blood', { dmg: 11, leech: 0.6 }, { dur: 56, range: 8, blasts: line('blood', 3, { dmg: 6 }) }, { dmg: 12, leech: 0.6, kb: 4, up: 0 }, { leech: 0.7 }),
  // storm: faster, longer, and it forks
  5: forge('Storm', { speed: 30, life: 22, chain: 3, dmg: 10 }, { range: 9, go: [[15, 23, 27]], inv: [12, 22] }, { chain: 3, dmg: 15, len: 3.2 }, { chain: 3, up: 10 }),
  // frost: the cut locks people up, and the thrust leaves spikes behind it
  7: forge('Frost', { ice: true, stun: 66, kb: 0, up: 0, speed: 15 }, { dur: 58, range: 8, blasts: line('ice', 3, {}) }, { dmg: 11, kb: 4, up: 0 }, { ice: 76, kb: 1 }),
  // gravity: a slow cut that pulls the room in, and stars that follow the point
  8: forge('Gravity', { speed: 5, life: 96, every: 14, draw: 4.6, dmg: 4, kb: 0.5, up: 0, stun: 24 }, { dur: 60, range: 9, blasts: [0, 1, 2].map((i) => ({ at: 24 + i * 6, fwd: 3 + i * 1.5, r: 1.9, dmg: 8, stun: 32, kb: 4, up: 8, brk: true, seek: true, kind: 'star' as const })) }, { dmg: 12 }, { boom: 2.6, up: 12 }),
  // lava: the cut crawls and keeps burning whatever it passes through, and the thrust leaves a wall behind it
  9: forge('Lava', { speed: 9, life: 54, every: 9, dmg: 4.5, kb: 1, up: 0, stun: 24 }, { dur: 60, range: 7, blasts: [-1, 0, 1].map((i) => ({ at: 26 + Math.abs(i) * 4, fwd: 3.4, side: i * 1.5, r: 1.5, dmg: 8, stun: 34, kb: 3, up: 11, brk: true, kind: 'lava' as const })) }, { dmg: 12, kb: 3, up: 0 }, { tick: [7, 2], boom: 2.2 }),
  // dragon: two cuts that go off, and a thrust nobody can stand in front of
  10: forge('Dragon', [-0.1, 0.1].map((yaw, i) => ({ at: 15 + i * 5, yaw, dmg: 8, boom: 2, kb: 9, up: 6, speed: 19 })), { armor: [4, 24], go: [[15, 24, 22]], range: 7.5 }, { dmg: 19, kb: 19, up: 6, r: 1.1 }, { dmg: 17, kb: 18, up: 9 }),
  // tide: the cut is a wave, the thrust a wall of water, and the break throws them out to sea
  11: forge('Tide', { speed: 14, r: 1.5, dmg: 15, kb: 16, up: 9, brk: true }, { dur: 62, range: 9, blasts: [0, 1, 2, 3].map((i) => ({ at: 24 + i * 5, fwd: 2.6 + i * 1.7, r: 1.9, dmg: 10, stun: 36, kb: 5, up: 13, brk: true, kind: 'sea' as const })) }, { dmg: 18, kb: 14, up: 6 }, { dmg: 22, kb: 26, up: 11 }),
  // moon: the cut goes through everybody, and the thrust is felt a moment later
  12: forge('Moon', { speed: 24, every: 5, life: 40, dmg: 7, r: 1.4, brk: true }, { dur: 62, range: 9, blasts: [0, 1, 2, 3].map((i) => ({ at: 34, fwd: 2 + i * 1.8, r: 1.9, dmg: 10, stun: 36, kb: 5, up: 11, brk: true, kind: 'moon' as const })) }, { dmg: 18, kb: 6, up: 2 }, { dmg: 22, kb: 20, up: 10 }),
  // gunpowder: quick and loud
  13: forge('Loaded', { speed: 34, dmg: 11, kb: 9, up: 4, boom: 2.2 }, { dur: 58, range: 9 }, { dmg: 16, kb: 13, up: 6 }, { kb: 21, up: 7, boom: 2.6 }),
  // somebody else's shadow: she is never where the sword came from
  14: forge('Quiet', { speed: 25, every: 6, life: 40, dmg: 6, r: 1.1 }, { dur: 56, range: 9, inv: [6, 26], blink: { a: 9, b: 19, how: 'through' }, go: [] }, { at: 22, to: 27, fwd: -2.4, len: 4, stun: 46, kb: 4, up: 3 }, { tick: [6, 2] }),
  // diamond: the cut pulls, and what it touches bleeds
  15: forge('Diamond', { pull: true, kb: 0, up: 0, dmg: 10, brk: true }, { dur: 62, range: 9 }, { dmg: 16, kb: 9, up: 9, leech: 0.4 }, { kb: 17, leech: 0.5 }),
  // bubblegum: it sticks, and then it goes off
  16: forge('Sugar', { speed: 13, dmg: 11, kb: 3, up: 8, stun: 44, boom: 2.3 }, { dur: 56, range: 9 }, { dmg: 14, kb: 6, up: 12 }, { tick: [7, 1.8], kb: 14, up: 9 }),
  // one of his rounds: nothing at all, and then everything
  17: forge('Shell', { speed: 46, dmg: 15, kb: 17, up: 5, boom: 1.9, brk: true }, { dur: 66, range: 9 }, { dmg: 19, kb: 17, up: 7 }, { kb: 25, up: 8, boom: 3.1 }),
  // wire: the cut hooks on and comes back with whoever it caught
  18: forge('Wire', { pull: true, kb: 0, up: 0, speed: 30, dmg: 10, stun: 42, brk: true }, { dur: 58, range: 9, blasts: line('wire', 4, { dmg: 6 }) }, { len: 5, dmg: 14, kb: 2, up: 4, stun: 50 }, { tick: [6, 2], kb: 12, up: 12 }),
  // the old man's steel: no light show, it just hurts
  19: forge('Veteran', { speed: 34, dmg: 16, kb: 12, up: 2, brk: true }, { dur: 48, range: 8, armor: [4, 30], go: [[10, 20, 25]] }, { dmg: 21, kb: 15, up: 3 }, { tick: [9, 3], kb: 18, up: 5 }),
  // mirrors: one cut, seen from three sides
  20: forge('Mirror', [-0.18, 0, 0.18].map((yaw) => ({ yaw, dmg: 7, kb: 5, speed: 24, brk: true })), { dur: 58, range: 10, inv: [6, 24], blink: { a: 9, b: 19, how: 'under' }, go: [], blasts: line('mirror', 3, { dmg: 6 }) }, { at: 24, to: 29, fwd: 0.4, len: 2, dmg: 16, kb: 11, up: 6 }, { kb: 17, up: 9, boom: 2.5 }),
  // weight: the cut is a slab of road, the thrust lands like one
  21: forge('Heavy', { kind: 'rock', speed: 20, dmg: 12, kb: 8, up: 7, boom: 2.3, brk: true }, { dur: 62, range: 9, blasts: line('grav', 4, { dmg: 6, up: 13 }) }, { dmg: 17, kb: 8, up: 12 }, { kb: 8, up: 17, boom: 2.6 }),
  // the scythe: the cut keeps turning, the thrust comes from behind
  22: forge('Reaper', { kind: 'scythe', speed: 16, life: 60, every: 10, dmg: 6, kb: 2, up: 1, brk: true }, { dur: 58, range: 11, inv: [6, 24], blink: { a: 9, b: 19, how: 'under' }, go: [], blasts: line('reap', 3, { dmg: 6 }) }, { at: 24, to: 29, fwd: 0.4, len: 2, dmg: 16, kb: 11, up: 6 }, { kb: 16, up: 9, tick: [8, 2] }),
  // wind: three cuts before the first one lands
  23: forge('Gale', [-0.07, 0.07, 0].map((yaw, i) => ({ kind: 'gale' as const, at: 13 + i * 4, yaw, speed: 32, dmg: 6, kb: 4, up: 1 })), { dur: 46, range: 10, go: [[9, 19, 27]] }, { dmg: 16, kb: 18, up: 5 }, { kb: 23, up: 8, tick: [5, 2] }),
  24: forge('Shadowfire', { kind: 'blaze', speed: 25, dmg: 13, kb: 9, up: 6, boom: 2.8, brk: true }, { dur: 58, range: 11, inv: [5, 24], blasts: line('blaze', 4, { dmg: 7 }) }, { dmg: 18, kb: 12, up: 9 }, { kb: 20, up: 12, boom: 2.8 }),
  25: forge('Built', { kind: 'blaze', speed: 27, life: 60, every: 7, dmg: 6, kb: 5, up: 2, brk: true }, { dur: 56, range: 9, armor: [4, 30], blasts: line('blaze', 4, { dmg: 6, up: 12 }) }, { dmg: 17, kb: 13, up: 6 }, { kb: 18, up: 9, boom: 2.2 }),
  26: forge('Lion', { kind: 'lion', speed: 22, life: 70, every: 9, dmg: 6, kb: 6, up: 5, boom: 2.6, brk: true }, { dur: 54, range: 10, go: [[9, 20, 20]] }, { dmg: 18, kb: 15, up: 7 }, { kb: 20, up: 10, boom: 2.4 }),
  27: forge('Both', [-0.1, 0.1].map((yaw, i) => ({ kind: 'blaze' as const, at: 14 + i * 5, yaw, speed: 26, dmg: 8, kb: 7, up: 5, boom: 2.2, brk: true })), { dur: 56, range: 10, blasts: line('blaze', 3, { dmg: 7 }) }, { dmg: 17, kb: 11, up: 9 }, { kb: 18, up: 11, boom: 2.2 }),
  28: forge('Hell', [-0.14, 0.14, 0].map((yaw, i) => ({ kind: 'blaze' as const, at: 13 + i * 4, yaw, speed: 24, dmg: 6, kb: 7, up: 6, boom: 2.2, brk: true })), { dur: 56, range: 11, armor: [4, 28], go: [[9, 24, 22]] }, { dmg: 18, kb: 14, up: 12 }, { kb: 14, up: 16, boom: 2.6, tick: [7, 1] }),
  29: forge('Replica', [0, -0.06, 0.06].map((yaw, i) => ({ kind: 'bolt' as const, at: 12 + i * 4, yaw, speed: 38, dmg: 6, kb: 5, up: 2, boom: 1.6, brk: true })), { dur: 50, range: 12, go: [[8, 20, 29]] }, { dmg: 17, kb: 16, up: 5 }, { kb: 22, up: 6, tick: [6, 1] }),
  30: forge('Planet', { kind: 'rock', speed: 20, r: 1.3, dmg: 15, kb: 11, up: 9, boom: 3, brk: true }, { dur: 66, range: 10, armor: [0, 34], blasts: line('grav', 5, { dmg: 6, up: 13 }) }, { dmg: 20, kb: 12, up: 12 }, { kb: 14, up: 18, boom: 3 }),
  31: forge('Small', { kind: 'blaze', speed: 27, dmg: 9, kb: 6, up: 4 }, { dur: 44, range: 9, go: [[7, 17, 20]] }, { dmg: 14, kb: 10, up: 6 }, { kb: 14, up: 8 }),
  32: forge('Atomic', { kind: 'atom', speed: 23, dmg: 12, kb: 9, up: 6, boom: 2.8, brk: true }, { dur: 58, range: 10, armor: [4, 30], blasts: line('atom', 4, { dmg: 6 }) }, { dmg: 18, kb: 14, up: 8 }, { kb: 19, up: 11, boom: 3 }),
  33: forge('Hollow', { kind: 'gloom', speed: 11, r: 1.2, life: 84, every: 9, draw: 5, dmg: 5, kb: -1, up: 1, brk: true }, { dur: 58, range: 10, inv: [5, 22], blasts: line('gloom', 4, { dmg: 7 }) }, { dmg: 18, kb: 10, up: 9, leech: 0.5 }, { kb: 18, up: 10, leech: 0.5 }),
  34: forge('Marked', Array.from({ length: 5 }, (_, i) => ({ kind: 'card' as const, at: 12 + i * 2, yaw: (i - 2) * 0.1, speed: 29, r: 0.4, dmg: 4, kb: 3, up: 1 })), { dur: 46, range: 10, go: [[7, 18, 22]] }, { dmg: 16, kb: 12, up: 8 }, { kb: 16, up: 10 }),
  35: forge('Breaching', { kind: 'mine', speed: 21, r: 0.5, dmg: 13, kb: 11, up: 8, boom: 3, brk: true }, { dur: 62, range: 10, blasts: line('mine', 4, { dmg: 7, up: 10 }) }, { dmg: 17, kb: 13, up: 7 }, { kb: 17, up: 13, boom: 3.2 }),
  36: forge('Rewritten', { kind: 'code', speed: 27, dmg: 11, kb: 7, up: 4, chain: 2 }, { dur: 56, range: 11, inv: [5, 24], blasts: line('code', 4, { dmg: 7 }) }, { dmg: 17, kb: 12, up: 7 }, { kb: 17, up: 11, chain: 2 }),
  37: forge('Prism', Array.from({ length: 5 }, (_, i) => ({ kind: 'prism' as const, yaw: (i - 2) * 0.14, speed: 29, r: 0.5, dmg: 5, kb: 5, up: 3 })), { dur: 54, range: 11, inv: [5, 24], blasts: line('prism', 5, { dmg: 6 }) }, { dmg: 16, kb: 12, up: 8, leech: 0.4 }, { kb: 16, up: 11, leech: 0.4 }),
};
/** The four specials a fighter has right now. */
/** The four moves on the buttons right now: awakened, forged from a stolen power, or the usual ones. */
export const skillsOf = (f: { char: CharId; ult: number; leak: { from: CharId } | null }): Set4 => (f.char === 6 && f.leak && FORGED[f.leak.from]) || (f.ult > 0 && AWK[f.char]) || KITS[f.char].skills;

/** Finishers: one scene per fighter for two people, open to anyone standing next to somebody who is nearly done. */
export const FIN_AT = 0.25;
const fin = (c: CharId, name: string, dur: number, rel: number, kb: number, up: number, path: Grab['path']): Skill => ({ id: `fin${c}`, name, dur, cd: 0, range: 2.6, grab: { dur, rel, dmg: 30, kb, up, path, fatal: true } });
export const FINISH: Record<CharId, Skill> = {
  0: fin(0, 'Lights Out', 120, 86, 6, 17, [[0, 1.1, 0], [12, 0.95, 0.05], [24, 0.95, 0.42], [46, 0.95, 0.46], [56, 1.5, -2], [76, 1.6, -2.1], [86, 1.6, 0.2]]),
  1: fin(1, 'Last Shift', 122, 74, 7, 9, [[0, 1.1, 0], [10, 0.85, 0], [22, 0.85, 0.02], [38, 0.92, 0.5], [58, 0.94, 0.6], [66, 0.95, 1], [74, 1.35, 0]]),
  2: fin(2, 'Open Furnace', 120, 84, 21, 7, [[0, 1.1, 0], [12, 0.95, 0], [28, 0.95, 0.5], [72, 0.95, 0.56], [84, 1.05, 0.5]]),
  3: fin(3, 'Already Cut', 124, 92, 11, 9, [[0, 1.2, 0], [10, 1.45, 0], [92, 1.5, 0]]),
  4: fin(4, 'The Crown Collects', 124, 90, 5, 15, [[0, 1.1, 0], [12, 0.95, 0], [28, 0.95, 0.55], [80, 1, 0.62], [90, 1.9, 0.1]]),
  5: fin(5, 'Ground Zero', 124, 90, 8, 11, [[0, 1.1, 0], [12, 1, 0], [30, 1.5, 0.95], [82, 1.6, 1.15], [90, 1.6, 0.2]]),
  6: fin(6, 'The Other Half', 116, 80, 15, 9, [[0, 1.3, 0], [12, 1.05, 0], [18, 0.95, 0.05], [62, 0.95, 0.42], [80, 1.35, 0.4]]),
  7: fin(7, 'Cold Case', 124, 92, 17, 5, [[0, 1.1, 0], [12, 0.95, 0], [34, 0.95, 0.1], [56, 1.35, 0], [92, 1.7, 0]]),
  8: fin(8, 'No Such Day', 128, 96, 13, 15, [[0, 1.4, 0], [14, 1.7, 0.3], [40, 1.9, 0.75], [56, 1.9, 0.8], [90, 1.9, 1.5], [96, 1.9, 0.8]]),
  9: fin(9, 'Eye Contact', 124, 90, 13, 9, [[0, 1.2, 0], [12, 1.16, 0], [30, 1.14, 0.04], [82, 1.16, 0.1], [90, 1.45, 0.2]]),
  10: fin(10, 'Use Your Head', 128, 94, 20, 9, [[0, 1.1, 0], [12, 1, 0], [24, 1.15, 0.1], [30, 0.95, 0], [42, 1.15, 0.15], [54, 0.88, 0.45], [84, 0.84, 0.5], [94, 1.2, 0.4]]),
  11: { ...fin(11, 'Fire at Will', 196, 150, 26, 13, [[0, 1.2, 0], [12, 0.9, 0], [32, 0.82, 0.62], [84, 0.82, 0.68], [94, 1.6, 2.6], [104, 2.2, 3.1], [150, 2.3, 3.2]]) },
  12: { ...fin(12, 'Too Late', 196, 146, 24, 13, [[0, 1.2, 0], [12, 0.95, 0], [22, 1.3, 0.05], [146, 1.3, 0.25], [150, 1.5, 0.8]]) },
  13: fin(13, 'Not in These Shoes', 126, 92, 14, 7, [[0, 1.1, 0], [12, 0.88, 0.05], [22, 0.85, 0], [28, 0.9, 0.3], [42, 1, 0.08], [48, 1.25, 0.05], [62, 1.9, 0], [92, 2.1, 0]]),
  14: fin(14, 'No Witnesses', 128, 96, 9, 13, [[0, 1.1, 0], [12, 1, 0], [24, 1.2, 0.05], [84, 1.25, 0.35], [96, 1.25, 0.3]]),
  15: fin(15, 'Account Closed', 130, 98, 12, 13, [[0, 1.2, 0], [12, 1, 0], [26, 1.2, 0.25], [50, 1.35, 1.15], [90, 1.35, 1.25], [98, 1.4, 0.7]]),
  16: fin(16, 'Go in Peace', 128, 98, 11, 15, [[0, 1.1, 0], [12, 0.9, 0], [24, 1.1, 0.05], [60, 1.15, 0.1], [74, 1.2, 0.4], [98, 1.25, 1.5]]),
  17: fin(17, 'Her Name Is Olga', 132, 98, 28, 9, [[0, 1.2, 0], [12, 1, 0], [20, 0.95, 0.1], [34, 1.3, 0.1], [44, 1.5, 0], [98, 1.55, 0]]),
  18: fin(18, 'No Witnesses', 130, 98, 6, 16, [[0, 1.1, 0], [12, 1.2, 0], [26, 1.3, 0.2], [44, 1.35, 1.5], [84, 1.35, 1.6], [92, 1.35, 1.5], [98, 1.35, 1.9]]),
  19: fin(19, 'Class Dismissed', 126, 98, 7, 2, [[0, 1.05, 0], [14, 0.9, 0], [30, 0.85, 0.05], [58, 0.8, 0], [98, 0.85, 0]]),
  20: fin(20, 'Take a Good Look', 134, 98, 20, 10, [[0, 1.15, 0], [14, 1.1, 0], [30, 1.3, 0.35], [62, 1.5, 0.4], [98, 1.55, 0.4]]),
  21: fin(21, 'What Goes Up', 138, 104, 5, 6, [[0, 1.1, 0], [14, 1.1, 0.1], [30, 1.3, 1.4], [56, 1.4, 4.6], [82, 1.4, 5.2], [94, 1.4, 5.2], [104, 1.4, 0]]),
  22: fin(22, 'Last Rites for Nobody', 132, 98, 12, 6, [[0, 1.3, 0], [14, 1.25, 0], [30, 1.3, 0.5], [60, 1.35, 0.7], [90, 1.35, 0.7], [98, 1.35, 0.5]]),
  23: fin(23, 'Table for One', 128, 96, 22, 9, [[0, 1.1, 0], [12, 1.15, 0], [30, 1.2, 0.5], [60, 1.2, 1.1], [86, 1.2, 1.2], [96, 1.3, 0.9]]),
  24: fin(24, 'Only I Get To', 138, 104, 24, 10, [[0, 1.1, 0], [16, 1.15, 0.5], [40, 1.2, 1.3], [90, 1.2, 1.5], [104, 1.2, 0.9]]),
  25: fin(25, 'Something That Lasts', 134, 100, 10, 14, [[0, 1.1, 0], [16, 1.2, 0.3], [44, 1.5, 0.6], [88, 1.5, 0.9], [100, 1.5, 0.6]]),
  26: fin(26, 'Critics', 132, 98, 22, 9, [[0, 1.1, 0], [16, 1.15, 0.2], [40, 1.25, 0.9], [84, 1.25, 1.6], [98, 1.25, 1.2]]),
  27: fin(27, 'Thermal Shock', 132, 98, 14, 9, [[0, 1.1, 0], [16, 1.1, 0.1], [50, 1.1, 0.1], [88, 1.1, 0.1], [98, 1.1, 0.1]]),
  28: fin(28, 'Downstairs', 136, 102, 4, 4, [[0, 1.1, 0], [16, 1.1, 0.7], [44, 1.1, 2.6], [82, 1.1, 3.6], [94, 1.1, 3.6], [102, 1.1, 0]]),
  29: fin(29, 'Power Level: Negligible', 134, 102, 26, 8, [[0, 1.2, 0], [16, 1.25, 0.5], [44, 1.25, 0.6], [90, 1.25, 0.6], [102, 1.25, 0.6]]),
  30: fin(30, 'One Rotation', 142, 108, 20, 16, [[0, 1.3, 0], [18, 1.4, 0.6], [40, 2, 1.4], [70, 2, 1.8], [98, 1.8, 1.8], [108, 1.5, 0]]),
  31: fin(31, 'Blow It Out', 134, 104, 24, 10, [[0, 1, 0], [14, 1, 0], [40, 1, 0.1], [96, 1, 0.1], [104, 1, 0.1]]),
  32: fin(32, 'Meltdown Hug', 142, 106, 26, 12, [[0, 1, 0], [18, 0.75, 0.05], [60, 0.7, 0.5], [98, 0.7, 1.1], [106, 0.9, 1.1]]),
  33: fin(33, 'No Witnesses', 148, 112, 4, 3, [[0, 1.1, 0], [18, 1.1, 0.5], [60, 1.05, 1.2], [104, 0.8, 1.2], [112, 0.9, 0.5]]),
  34: fin(34, 'Fifty-Two Pickup', 140, 104, 20, 9, [[0, 1.1, 0], [16, 1.5, 0.1], [40, 1.6, 0.4], [96, 1.6, 0.9], [104, 1.5, 0.6]]),
  35: fin(35, 'Checked Twice', 146, 112, 22, 19, [[0, 1.1, 0], [16, 1.2, 0], [44, 1.8, 0], [104, 2.8, 0], [112, 2.8, 0.2]]),
  36: fin(36, 'End Process', 144, 108, 12, 8, [[0, 1.3, 0], [18, 1.8, 0.5], [50, 1.9, 1.1], [100, 1.9, 1.3], [108, 1.9, 1.2]]),
  37: fin(37, 'I Felt That Too', 144, 108, 16, 14, [[0, 1, 0], [18, 0.95, 0.1], [50, 0.95, 0.7], [100, 1, 1.2], [108, 1.1, 1.2]]),
};
/** Two finishers everybody knows. Each fighter does them with their own power, and they take turns with the fighter's own. */
export const SHARED: readonly Skill[] = [
  { id: 'finup', name: 'Return to Sender', dur: 122, cd: 0, range: 2.6, grab: { dur: 122, rel: 92, dmg: 30, kb: 21, up: 8, path: [[0, 1.1, 0], [12, 0.88, 0], [26, 0.9, 0.5], [34, 0.95, 3], [56, 1, 8.4], [66, 1, 8.6], [86, 1, 1.6], [92, 1.05, 0.2]], fatal: true } },
  { id: 'finrag', name: 'Rag Doll', dur: 124, cd: 0, range: 2.6, grab: { dur: 124, rel: 98, dmg: 30, kb: 19, up: 12, path: [[0, 1.1, 0], [12, 0.9, 0.1], [22, 0.15, 2.1], [30, 1.35, 0.05], [38, 1.3, 0.05], [48, 0, 2.2], [56, -1.35, 0.05], [64, -1.3, 0.05], [76, 0, 2.3], [84, 1.35, 0.05], [90, 1.3, 0.1], [98, 1.2, 0.9]], fatal: true } },
];
export const finishOf = (f: { char: CharId; kills: number; id: number }): Skill => { const n = ownerOnly(f.char) ? 0 : (f.kills + f.id) % 3; return n ? SHARED[n - 1] : FINISH[f.char]; };
