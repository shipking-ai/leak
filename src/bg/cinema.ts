// Cutscenes. The fight stops, black bars come in, and a list of shots plays: each one has its own camera move, and the
// fighter, the ship and the effects all run off the same clock. Everything is written around the fighter: forward, up, side.
import * as THREE from 'three';
import { INK, type VFX } from '../game/vfx';
import type { Key } from '../game/anim';
import type { CharId } from '../game/moves';
import type { GhostShip } from './ship';
import type { BigMoon } from './moon';
import { LATE, MOONFALL, NIGHT_AWAKEN, NIGHT_ENTER } from './night';

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v(0, 1, 0), clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
type V3 = [number, number, number];
type L3 = readonly [number, number, number];
/** One shot: from a to b over its length, looking from one point to another. */
export interface Cut { until: number; p: [L3, L3]; t: [L3, L3]; fov: [number, number]; roll?: [number, number]; shake?: number }
export interface Stage3 { P: (f: number, u: number, s?: number) => THREE.Vector3; fwd: THREE.Vector3; side: THREE.Vector3; J: (n: string) => THREE.Vector3; fx: VFX; readonly ship: GhostShip; readonly moon: BigMoon; snd: (n: string, k?: number) => void; prey: THREE.Vector3 | null }
export interface Scene { name: string; /** frames at 60 Hz */ len: number; title?: [string, string, number, number]; cuts: Cut[]; keys: Key[]; /** height of the fighter above the floor */ lift?: (f: number) => number; /** how fast the rain falls, 0 to 1 */ still?: (f: number) => number; /** called once for every frame */ beat: (f: number, s: Stage3) => void; /** called every drawn frame, with fractions */ sail?: (f: number, s: Stage3, t: number) => void }

const k = (f: number, c: string, t: number, e: Key['e'] = 'io', o: Partial<Key> = {}): Key => ({ f, c, t, e, ...o });
const low = { spine_01: [14, 0, 0], spine_02: [10, 0, 0] } as const, back = { spine_01: [-16, 0, 0], spine_02: [-14, 0, 0], Head: [-10, 0, 0] } as const, proud = { spine_01: [-6, 0, 0], spine_02: [-5, 0, 0], Head: [8, 0, 0] } as const;
const glare = { spine_01: [10, 0, 0], spine_02: [6, 0, 0], Head: [-26, 0, 0] } as const, soft = [0.25, 0.95, 1.2] as const;
const C = INK[11][1], cloud = (s: Stage3, p: THREE.Vector3, n: number, r: number, a = 0.34) => { for (let i = 0; i < n; i++) s.fx.smoke(v(p.x + (Math.random() - 0.5) * r, p.y + (Math.random() - 0.5) * r * 0.5, p.z + (Math.random() - 0.5) * r), 2.6 + Math.random() * 2.6, [0.26, 0.38, 0.44], a, 1.5); };
const boom = (s: Stage3, n: number) => { s.fx.shake = Math.max(s.fx.shake, n); };

/** He arrives the way he left: with the ship. */
const ENTER: Scene = {
  name: 'enter', len: 348, title: ['Ship King', 'Every ocean is his', 238, 336],
  cuts: [
    { until: 84, p: [[-5, 0.5, 2.4], [-5.6, 0.5, 2.8]], t: [[10, 13, -2], [0, 12, -1]], fov: [62, 54], shake: 0.1 },
    { until: 150, p: [[7, 13.5, 15], [-3, 14.5, 12]], t: [[-4, 15, 0], [-3, 14.5, 0]], fov: [48, 42], roll: [0.06, -0.03] },
    { until: 196, p: [[3.4, 0.35, 1.6], [3.1, 0.3, 1.4]], t: [[0, 15, 0], [0, 1, 0]], fov: [66, 60] },
    { until: 242, p: [[2.9, 0.4, -1.3], [3.3, 0.55, -1.0]], t: [[0, 1.0, 0], [0, 1.25, 0]], fov: [50, 46], shake: 0.2 },
    { until: 348, p: [[1.7, 1.45, 0.9], [2.3, 1.5, 0.34]], t: [[0, 1.94, -0.3], [0, 1.98, -0.34]], fov: [42, 35], roll: [-0.03, 0] },
  ],
  lift: (f) => (f < 150 ? 60 : f < 192 ? 22 * (1 - ((f - 150) / 42) ** 2) : 0),
  keys: [k(0, 'levitate', 0.3), k(150, 'levitate', 0.5, 'lin', { add: back }), k(176, 'slam2h', 0.5, 'out', { add: back }), k(192, 'slam2h', 1.06, 'snap', { y: -0.1, add: low }), k(222, 'slam2h', 1.12, 'lin', { y: -0.1, add: low }), k(252, 'sword_idle', 0.3, 'io', { add: proud }), k(348, 'sword_idle', 1.5, 'lin', { add: proud })],
  sail: (f, s, t) => { const q = f / 60; s.ship.sail(s.P(f < 84 ? mix(40, -4, ease(f / 92)) : mix(-4, -46, clamp((f - 84) / 170, 0, 1)), 12.5 + Math.sin(q * 1.4) * 0.3, f < 150 ? 0 : mix(0, -14, (f - 150) / 110)), s.fwd.clone().multiplyScalar(-1).add(v(0, f < 60 ? -0.12 * (1 - f / 60) : 0.03, 0)), Math.sin(q * 1.1) * 0.07, f < 250 ? ease((f - 2) / 46) : 1 - (f - 250) / 50, t, f > 96 && f < 140 ? 1 : 0); },
  beat: (f, s) => {
    const { fx, P } = s; if (f < 74 && f % 2 === 0) { const a = mix(40, -4, ease(f / 92)); cloud(s, P(a - 18, 15, 0), 2, 9); fx.sea(P(a - 17, 11, (Math.random() - 0.5) * 6), v(-s.fwd.x * 0.4, -0.3, -s.fwd.z * 0.4), 4, 6); }
    if (f === 6) s.snd('awaken', 1.2); if (f === 30) { s.snd('slam', 1.1); fx.ring(P(14, 14), s.fwd, 9, 0.7, C, 1); fx.light(P(8, 12), [0.4, 0.9, 1], 2.4, 0.7, 40); }
    if (f >= 96 && f < 136 && f % 5 === 0) { const a = -10 + Math.random() * 14; fx.sparks(P(a, 13.5, 5), s.side, 14, 15, [3.4, 2.2, 0.9], 1); fx.smoke(P(a, 13.4, 5.6), 1.7, [0.5, 0.5, 0.5], 0.4, 1); fx.light(P(a, 13.5, 7), [1, 0.7, 0.3], 1.8, 0.14, 16); s.snd('hit_heavy', 0.7); }
    if (f > 150 && f < 192) fx.sea(P(0, 22 * (1 - ((f - 150) / 42) ** 2) + 1.4), UP, 5, 5, 1);
    if (f === 192) { fx.slam(P(0, 0), 5, 11, 1.7); fx.crater(P(0, 0), 2.6); fx.ring(P(0, 0.2), UP, 11, 0.6, C, 1); fx.light(P(0, 1.6), [0.4, 0.9, 1], 3, 0.4, 18); boom(s, 1); s.snd('slam', 1.3); s.snd('hit_heavy', 1.1); }
    if (f > 196 && f % 4 === 0) { const a = Math.random() * 6.28, r = 1 + Math.random() * 2.4; fx.sea(P(Math.cos(a) * r, 0.05, Math.sin(a) * r), UP, 1, 2.6); } if (f === 262) s.snd('awaken', 0.7);
  },
};
/** The sea answers. She comes up through the floor behind him. */
const AWAKEN: Scene = {
  name: 'awaken', len: 276,
  cuts: [
    { until: 66, p: [[1.15, 1.84, 0.26], [0.95, 1.9, 0.06]], t: [[0, 1.98, 0], [0, 2.02, 0]], fov: [34, 26], roll: [0.06, 0.01] },
    { until: 116, p: [[2.8, 0.3, 1.7], [3.1, 0.4, 1.0]], t: [[0, 1.5, 0], [0, 1.75, -0.1]], fov: [54, 46], roll: [-0.05, 0.03], shake: 0.1 },
    { until: 232, p: [[5.4, 0.8, 1.5], [14.5, 2.1, 2.4]], t: [[-4, 3.4, 0], [-5, 7.2, 0]], fov: [56, 64], shake: 0.35 },
    { until: 276, p: [[2.6, 1.25, -0.5], [2.2, 1.4, -0.4]], t: [[0, 1.85, 0], [0, 1.95, 0]], fov: [44, 36], roll: [0.03, 0], shake: 0.1 },
  ],
  keys: [k(0, 'foldarms', 0.3, 'io', { add: { Head: [14, 0, 0] } }), k(40, 'foldarms', 0.5, 'lin', { add: { Head: [12, 0, 0] } }), k(58, 'foldarms', 0.6, 'snap', { add: { Head: [-4, 0, 0] } }), k(76, 'power_up', 0.34, 'out', { y: -0.1, add: glare }), k(110, 'power_up', 0.42, 'lin', { y: -0.12, add: glare }), k(122, 'awaken', 0.55, 'snap', { y: 0.2, add: back }), k(228, 'awaken', 0.75, 'lin', { y: 0.34, add: back }), k(240, 'foldarms', 0.4, 'io', { add: proud }), k(276, 'foldarms', 0.7, 'lin', { add: proud })],
  sail: (f, s, t) => { if (f < 112) return; const u = clamp((f - 114) / 74, 0, 1), up = 1 - (1 - u) ** 3; s.ship.sail(s.P(mix(-30, -23, up), mix(-22, 6.5, up) + (f > 188 ? Math.sin((f - 188) / 26) * 0.5 : 0), 0), s.fwd.clone().multiplyScalar(Math.max(0.25, up)).add(v(0, 0.95 * (1 - up) + 0.2, 0)), Math.sin(f / 30) * 0.05, f < 250 ? 1 : 1 - (f - 250) / 26, t, f > 196 && f < 226 ? 1 : 0); },
  beat: (f, s) => {
    const { fx, P, J } = s; if (f === 2) s.snd('cipher_echo', 0.9); if (f > 10 && f < 116 && f % 2 === 0) { const a = f * 0.21, r = 2.6 - f * 0.012; fx.sea(P(Math.cos(a) * r, 0.1 + f * 0.012, Math.sin(a) * r), v(-Math.sin(a) * 0.5, 0.7, Math.cos(a) * 0.5), 2, 3.4); }
    if (f === 58) { const h = J('Head'); fx.light(h, [0.5, 1, 1.1], 0.35, 0.3, 3); fx.ring(P(-0.5, 2), s.fwd, 2.4, 0.4, soft, 0.5); s.snd('awaken', 0.9); } if (f > 70 && f < 118) { fx.infall(J('hand_r'), 1.1, 1, soft); if (f % 9 === 0) { fx.bolt(P(Math.random() * 6 - 3, 14, Math.random() * 6 - 3), P((Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 7), 0.4, 0.16, C); s.snd('hit_medium', 0.5); boom(s, 0.25); } }
    if (f === 118) { fx.slam(P(0, 0), 5.5, 11, 1.7); fx.ring(P(0, 0.3), UP, 16, 0.9, C, 1); s.snd('slam', 1.3); s.snd('awaken', 1.3); boom(s, 1.1); } if (f >= 118 && f < 190) { for (const e of [-4, 4, 0]) fx.sea(P(-9 + Math.random() * 3, 0.2, e + (Math.random() - 0.5) * 3), UP, 7, 15, 1); if (f % 6 === 0) { fx.rubble(P(-7, 0.2, (Math.random() - 0.5) * 9), 7, 0.24, 9); boom(s, 0.6); } if (f % 20 === 0) fx.crack(P(-6 + Math.random() * 3, 0, (Math.random() - 0.5) * 8), 3.4, 9); }
    if (f > 196 && f < 226 && f % 5 === 0) { const e = (f % 2 ? 1 : -1) * 5; fx.sparks(P(-14 - Math.random() * 8, 7.6, e), s.side.clone().multiplyScalar(Math.sign(e)), 16, 16, [3.4, 2.2, 0.9], 1); fx.light(P(-14, 8, e * 1.3), [1, 0.7, 0.35], 1.6, 0.14, 18); s.snd('hit_heavy', 0.8); boom(s, 0.3); } if (f === 252) s.snd('cipher_echo', 1);
  },
};
/** She goes up, rolls over the top, and everybody below finds out at the same time. */
const FLEET: Scene = {
  name: 'fleet', len: 214, title: ['Ghost Fleet', '', 20, 84],
  cuts: [
    { until: 54, p: [[2.3, 1.2, 1.3], [2.8, 0.8, 1.0]], t: [[0, 1.8, 0], [0, 2.2, 0]], fov: [42, 48], roll: [0.05, -0.02] },
    { until: 116, p: [[-4, 17, 33], [9, 20, 36]], t: [[-16, 30, 0], [4, 33, 0]], fov: [50, 46], roll: [-0.08, 0.06] },
    { until: 176, p: [[4.9, 48, 0.9], [4.9, 25, 0.9]], t: [[5, 0, 0], [5, 0, 0]], fov: [64, 78], roll: [0, 0.5], shake: 0.3 },
    { until: 214, p: [[11, 0.5, 4.6], [11.5, 0.4, 5]], t: [[4.8, 9, 0], [4.8, 7, 0]], fov: [72, 80], shake: 0.5 },
  ],
  keys: [k(0, 'sword_idle', 0.3, 'io', { add: proud }), k(22, 'power_up', 0.34, 'out', { y: -0.1, add: low }), k(34, 'awaken', 0.55, 'snap', { y: 0.16, add: back }), k(214, 'awaken', 0.9, 'lin', { y: 0.24, add: back })],
  sail: (f, s, t) => { if (f < 46) return; if (f < 116) { const u = (f - 46) / 70, a = u * 2.2; s.ship.sail(s.P(mix(-26, 5, u) + Math.sin(a) * 2, 22 + Math.sin(u * Math.PI * 0.6) * 15, 0), s.fwd.clone().multiplyScalar(Math.cos(a)).add(v(0, Math.sin(a + 0.9) * 0.9 - u * 0.9, 0)), u * 1.2, ease((f - 46) / 24), t); } else { const u = (f - 116) / 98; s.ship.sail(s.P(5, mix(62, 21, u * u), 0), v(s.fwd.x * 0.06, -1, s.fwd.z * 0.06), 1.2 + u * 1.6, 1, t, f % 14 < 7 ? 0.7 : 0.2); } },
  beat: (f, s) => {
    const { fx, P, J } = s; if (f === 34) { fx.ring(P(0, 1.4), UP, 9, 0.6, C, 1); fx.light(P(0, 3), [0.4, 0.9, 1], 2, 0.4, 14); s.snd('awaken', 1.3); boom(s, 0.5); } if (f > 34 && f < 54) fx.sea(J('hand_r'), UP, 3, 12);
    if (f > 50 && f < 116 && f % 2 === 0) cloud(s, P(mix(-20, 8, (f - 50) / 66), 24 + Math.random() * 8, (Math.random() - 0.5) * 10), 2, 10, 0.24); if (f === 70) s.snd('slam', 0.9); if (f === 118) s.snd('whoosh_heavy', 1.4); if (f > 118 && f < 176 && f % 2 === 0) { const y = mix(46, 22, (f - 118) / 58); for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; fx.sea(P(5 + Math.cos(a) * 4, y - 8, Math.sin(a) * 4), UP, 3, 16); } cloud(s, P(5 + (Math.random() - 0.5) * 12, y - 14, (Math.random() - 0.5) * 12), 1, 5, 0.18); }
    if (f === 150) s.snd('awaken', 1.2); if (f > 176 && f % 2 === 0) { const a = Math.random() * 6.28, r = Math.random() * 7; fx.rubble(P(5 + Math.cos(a) * r, 0.1, Math.sin(a) * r), 2, 0.12, 5, undefined, null, 2); fx.sea(P(5 + Math.cos(a) * r, 9, Math.sin(a) * r), v(0, -1, 0), 4, 12); boom(s, 0.5); }
  },
};
/** What each of the owner's fighters has: an entrance, an awakening and an ultimate. */
export const SCENES: Partial<Record<CharId, { enter: Scene; awaken: Scene; super: Scene }>> = { 11: { enter: ENTER, awaken: AWAKEN, super: FLEET }, 12: { enter: NIGHT_ENTER, awaken: NIGHT_AWAKEN, super: MOONFALL } };

/** Cuts for the two parts that happen while the fight is running: the ship landing, and his finisher. */
const LAND: Cut[] = [{ until: 52, p: [[-7, 2.2, 12], [-9.5, 3, 15]], t: [[5, 7, 0], [5, 3.2, 0]], fov: [64, 66], shake: 0.4 }, { until: 104, p: [[-9.5, 3, 15], [-12, 6, 15]], t: [[5, 3.2, 0], [4, 2.6, 0]], fov: [66, 60] }];
const FIRE: Cut[] = [{ until: 30, p: [[0.5, 1.2, 2.7], [0.5, 1.3, 2.3]], t: [[0.5, 1.3, 0], [0.5, 1.5, 0]], fov: [46, 42] }, { until: 84, p: [[2.0, 0.5, 1.0], [2.3, 0.7, 0.5]], t: [[0.1, 1.9, 0], [0.1, 2.1, 0]], fov: [50, 42], roll: [0.07, 0] }, { until: 108, p: [[-2.2, 0.5, 1.9], [-2.6, 0.5, 1.9]], t: [[1.6, 2.8, 0], [2.0, 3.4, 0]], fov: [64, 58] }, { until: 146, p: [[-3.1, 1.25, 0.95], [-2.3, 1.5, 0.6]], t: [[3, 2.5, -0.5], [3, 2.3, -0.3]], fov: [52, 40] }, { until: 196, p: [[-4.6, 1.3, 1.4], [-5.6, 1.5, 1.7]], t: [[2, 2.9, 0], [2, 2.5, 0]], fov: [60, 62], shake: 0.3 }];

export interface View { p: V3; t: V3; fov: number; roll: number }
/** The camera for a list of cuts at a frame, in the world. */
export function film(cuts: readonly Cut[], f: number, P: Stage3['P'], wide = 0): View {
  let a = 0, c = cuts[cuts.length - 1]; for (const q of cuts) { if (f < q.until) { c = q; break; } a = q.until; } if (c === cuts[cuts.length - 1] && cuts.length > 1) a = cuts[cuts.length - 2].until;
  const u = ease((f - a) / (c.until - a)) * 0.55 + clamp((f - a) / (c.until - a), 0, 1) * 0.45, m = (x: [L3, L3]) => { const q = P(mix(x[0][0], x[1][0], u), mix(x[0][1], x[1][1], u), mix(x[0][2], x[1][2], u)); return [q.x, q.y, q.z] as V3; }, j = (c.shake ?? 0) * 0.07; const p = m(c.p); for (let i = 0; i < 3; i++) p[i] += (Math.sin(f * (1.7 + i * 0.37)) + Math.sin(f * (2.9 + i * 0.21))) * 0.5 * j;
  return { p, t: m(c.t), fov: mix(c.fov[0], c.fov[1], u) + wide, roll: c.roll ? mix(c.roll[0], c.roll[1], u) : 0 };
}
export const landing = (f: number, P: Stage3['P'], wide: number) => (f < 104 ? film(LAND, f, P, wide) : null), firing = (f: number, P: Stage3['P'], wide: number, c: CharId = 11) => film(c === 12 ? LATE : FIRE, f, P, wide);

export class Cinema {
  scene: Scene | null = null; f = 0; private beatAt = -1; private done: () => void = () => {};
  play(s: Scene, done: () => void = () => {}) { this.scene = s; this.f = 0; this.beatAt = -1; this.done = done; }
  skip() { if (this.scene && this.f > 24) this.f = this.scene.len; }
  stop() { this.scene = null; }
  step(dt: number, s: Stage3, now: number) {
    const q = this.scene; if (!q) return; this.f += dt * 60; const end = Math.min(q.len, Math.floor(this.f)); for (let i = Math.max(this.beatAt + 1, end - 8); i <= end; i++) q.beat(i, s); this.beatAt = end; q.sail?.(Math.min(this.f, q.len), s, now); if (this.f >= q.len) { this.scene = null; this.done(); }
  }
}
