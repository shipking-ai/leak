// WOCKEE's scenes. Three rules: nothing hurries, the rain waits for him, and the moon is part of the set.
import * as THREE from 'three';
import { INK, K } from '../game/vfx';
import type { Key } from '../game/anim';
import type { Cut, Scene, Stage3 } from './cinema';

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v(0, 1, 0), clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t, R = (n: number) => (Math.random() - 0.5) * n;
const k = (f: number, c: string, t: number, e: Key['e'] = 'io', o: Partial<Key> = {}): Key => ({ f, c, t, e, ...o });
const C = INK[12][1], DEEP = INK[12][0], up = { spine_01: [-8, 0, 0], spine_02: [-6, 0, 0], Head: [-16, 0, 0] } as const, cool = { spine_01: [-5, 0, 3], spine_02: [-5, 0, 3], Head: [5, 0, -5] } as const, coil = { spine_01: [14, 26, 0], spine_02: [8, 18, 0] } as const, open = { spine_01: [4, -24, 0], spine_02: [2, -16, 0] } as const;
const boom = (s: Stage3, n: number) => { s.fx.shake = Math.max(s.fx.shake, n); };
/** Drops of water that have stopped where they are. */
export const hang = (s: Stage3, n: number, f0: number, f1: number, h: number, w: number, life: number) => { for (let i = 0; i < n; i++) s.fx.add(K.Glint, s.P(mix(f0, f1, Math.random()), 0.15 + Math.random() * h, R(w)), v(), life * (0.92 + Math.random() * 0.08), 0.014 + Math.random() * 0.022, 0.014, Math.random() < 0.6 ? [0.95, 0.9, 1.3] : C, 0.9, { grav: 0, drag: 0, vr: R(3) }); };

const WALK = 46, DOWN = 214, stairs = (f: number) => 13.5 * (1 - clamp((f - WALK) / (DOWN - WALK))), along = (f: number) => mix(-9.5, 0, clamp((f - WALK) / (DOWN - WALK)));
const walk: Key[] = []; for (let f = WALK; f < DOWN; f += 32) walk.push(k(f, 'walk', 0, 'lin', { z: along(f), add: cool }), k(Math.min(DOWN, f + 31.9), 'walk', 1, 'lin', { z: along(Math.min(DOWN, f + 31.9)), add: cool }));
/** The rain stops in the air. He comes down out of the moon on steps that are only there while he is using them. */
export const NIGHT_ENTER: Scene = {
  name: 'enter', len: 404, title: ['Wockee', 'The night is his', 312, 394], still: (f) => (f < 30 ? 1 : f < 52 ? 1 - (f - 30) / 22 : f < 290 ? 0 : 1),
  cuts: [
    { until: 62, p: [[7.5, 0.35, -2.6], [6.9, 0.45, -2.2]], t: [[-20, 17, 1], [-20, 18, 0.5]], fov: [62, 56], roll: [-0.05, 0] },
    { until: 150, p: [[10, 2.2, 1.6], [5.2, 2.6, 0.6]], t: [[-10, 15.2, 0], [-5, 8.6, 0]], fov: [50, 46] },
    { until: 222, p: [[3.4, 0.28, 2.3], [2.9, 0.34, 1.7]], t: [[-3, 7.2, 0], [-0.3, 1.4, 0]], fov: [62, 52], roll: [0.05, 0.02] },
    { until: 290, p: [[1.55, 1.74, 0.62], [1.2, 1.8, 0.4]], t: [[0.05, 1.72, 0], [0.05, 1.74, 0]], fov: [42, 33], roll: [-0.03, 0] },
    { until: 318, p: [[6.4, 0.5, 2.6], [7, 0.6, 3]], t: [[0, 1.7, 0], [0, 1.7, 0]], fov: [56, 60], shake: 0.35 },
    { until: 404, p: [[3.0, 0.85, -1.5], [2.5, 1.1, -1.0]], t: [[0, 1.5, 0.1], [0, 1.62, 0.1]], fov: [46, 40], roll: [0.03, 0] },
  ],
  lift: (f) => stairs(f),
  keys: [k(0, 'sword_idle', 0.2, 'io', { z: -9.5, add: cool }), ...walk, k(226, 'sword_idle', 0.3, 'io', { z: 0, add: cool }), k(262, 'sword_idle', 0.5, 'lin', { add: cool }), k(280, 'jab_l', 0.3, 'io', { add: { spine_01: [-4, 0, 0] } }), k(290, 'jab_l', 0.46, 'snap', { add: { spine_01: [-6, 0, 0] } }), k(306, 'jab_l', 0.5, 'lin', {}), k(330, 'sword_idle', 0.6, 'io', { add: cool }), k(404, 'sword_idle', 1.4, 'lin', { add: cool })],
  sail: (f, s, t) => s.moon.hang(s.P(-78, mix(30, mix(44, 34, ease((f - 150) / 70)), ease(f / 130)), 0), mix(24, 29, ease(f / 260)), t, { fade: ease((f - 6) / 50) * (f < 330 ? 1 : 1 - (f - 330) / 70) }),
  beat: (f, s) => {
    const { fx, P } = s; if (f === 8) s.snd('cipher_echo', 1); if (f === 50) { s.snd('awaken', 0.8); hang(s, fx.lite ? 110 : 260, -8, 13, 4.6, 9, 4.05); }
    if (f >= WALK && f < DOWN && (f - WALK) % 16 === 0) { const q = P(along(f) + 0.25, stairs(f) + 0.02, ((f - WALK) / 16) % 2 ? 0.12 : -0.12); fx.add(K.Wave, q, v(), 0.9, 0.3, 1.9, C, 0.9, { vr: 0 }); fx.add(K.Wave, q, v(), 0.5, 0.1, 0.9, [3, 2.4, 4], 1, { vr: 0 }); fx.glow(q, v(0, -0.4, 0), 9, 1.2); s.snd('cipher_slash', 0.25); }
    if (f === 262) s.snd('whoosh_heavy', 0.4);
    if (f === 290) { const h = s.J('hand_l'); fx.ring(h, s.fwd, 1.2, 0.3, C, 1); fx.sparks(h, UP, 10, 4, [3, 2.5, 4], 0.6); fx.light(h, [0.7, 0.45, 1], 1.2, 0.16, 5); s.snd('hit_light', 1.1); }
    if (f === 291) { for (let i = 0; i < (fx.lite ? 60 : 150); i++) { const q = P(R(18), 0.3 + Math.random() * 5, R(16)); fx.add(K.Spark, q, v(0, -14, 0), 0.3, 0.02, 0.012, [1.1, 1, 1.5], 1, { grav: 12, drag: 0, len: 0.05 }); } fx.wave(P(0, 0), 13, 0.8, C, 0.9); fx.ring(P(0, 0.2), UP, 9, 0.6, C, 0.8); fx.puff(P(0, 0), 10, 0.6, 5, 0.8); boom(s, 0.7); s.snd('slam', 1.2); s.snd('hit_heavy', 0.9); } if (f === 318) s.snd('awaken', 0.7);
    if (f > 318 && f % 5 === 0) fx.glow(P(R(1.6), Math.random() * 1.8, R(1.6)), UP, 1, 1);
  },
};
/** The moon comes closer to see what he wants, and goes out. What is left is a ring of fire with him in the middle of it. */
export const NIGHT_AWAKEN: Scene = {
  name: 'eclipse', len: 288, still: (f) => (f < 20 ? 1 : f < 168 ? Math.max(0, 1 - (f - 20) / 20) : 0.15),
  cuts: [
    { until: 62, p: [[1.5, 1.66, 0.5], [1.15, 1.72, 0.25]], t: [[-0.1, 1.72, 0.06], [-0.14, 1.72, 0.06]], fov: [40, 32], roll: [0.05, 0] },
    { until: 168, p: [[6.6, 0.4, 1.9], [9.4, 0.55, 0.9]], t: [[0, 2.7, 0], [0, 3.6, 0]], fov: [52, 58], shake: 0.12 },
    { until: 236, p: [[6.2, 0.35, -0.2], [4.9, 0.45, 0]], t: [[0, 3.3, 0], [0, 3.1, 0]], fov: [56, 50], shake: 0.3 },
    { until: 288, p: [[1.35, 2.45, -0.45], [1.1, 2.6, -0.28]], t: [[0, 2.72, 0], [0, 2.76, 0]], fov: [42, 34], roll: [-0.05, 0] },
  ],
  lift: (f) => 0.9 * ease((f - 168) / 26),
  keys: [k(0, 'sword_idle', 0.3, 'io', { add: cool }), k(30, 'sword_idle', 0.4, 'io', { add: up }), k(62, 'sword_idle', 0.5, 'lin', { add: up }), k(96, 'foldarms', 0.3, 'io', { add: up }), k(150, 'power_up', 0.34, 'io', { y: -0.06, add: { spine_01: [16, 0, 0], spine_02: [10, 0, 0], Head: [10, 0, 0] } }), k(166, 'power_up', 0.42, 'lin', { y: -0.08, add: { spine_01: [20, 0, 0], spine_02: [12, 0, 0], Head: [12, 0, 0] } }), k(170, 'levitate', 0.5, 'snap', { add: up }), k(236, 'levitate', 1.1, 'lin', { add: up }), k(244, 'levitate', 1.2, 'io', { add: { Head: [10, 0, 0] } }), k(288, 'levitate', 1.6, 'lin', { add: { Head: [12, 0, 0] } })],
  sail: (f, s, t) => { const u = ease((f - 40) / 120); s.moon.hang(s.P(-62, mix(8, 24, u), 0), mix(16, 27, u) * (f > 168 ? 1 + 0.05 * Math.exp(-(f - 168) / 9) : 1), t, { fade: ease(f / 30) * (f < 262 ? 1 : 1 - (f - 262) / 26), dark: ease((f - 92) / 74) }); },
  beat: (f, s) => {
    const { fx, P, J } = s; if (f === 2) s.snd('cipher_echo', 1); if (f === 40) { hang(s, fx.lite ? 80 : 170, -5, 9, 4, 8, 2.1); s.snd('awaken', 0.6); } if (f > 70 && f < 166) { if (f % 2) fx.infall(P(0, 1.3), 4.5, 2, C); if (f % 14 === 0) { fx.wave(P(0, 0), 6, 0.6, DEEP, 0.7); boom(s, 0.15 + f * 0.0012); } }
    if (f === 168) { fx.slam(P(0, 0), 2.6, 12, 1.2); fx.crater(P(0, 0), 2.2); fx.ring(P(0, 0.3), UP, 18, 0.9, C, 1); fx.ring(P(0, 1.4), s.fwd, 7, 0.5, [3, 2.3, 4.4], 1); fx.light(P(0, 2), [0.65, 0.4, 1], 3, 0.5, 18); s.snd('slam', 1.4); s.snd('awaken', 1.4); boom(s, 1.1); }
    if (f > 170 && f < 240) { if (f % 2 === 0) { const a = Math.random() * 6.28, r = 1.5 + Math.random() * 3; fx.glow(P(Math.cos(a) * r, 0.1, Math.sin(a) * r), UP, 2, 5, 1.2); } if (f % 7 === 0) { const a = Math.random() * 6.28, r = 2 + Math.random() * 3; fx.cut(P(Math.cos(a) * r, 0.6 + Math.random() * 2.4, Math.sin(a) * r), 2 + Math.random() * 2, 0.03, 0.3); fx.rubble(P(Math.cos(a) * r, 0.1, Math.sin(a) * r), 3, 0.12, 3, undefined, null, 1.6); } }
    if (f === 244) { const h = J('Head'); fx.light(h.add(s.fwd), [0.7, 0.45, 1], 0.5, 0.3, 3); s.snd('cipher_slash', 0.9); }
  },
};
/** One cut. Nobody hears it. Then the top half of the moon starts to slide. */
export const MOONFALL: Scene = {
  name: 'moonfall', len: 300, title: ['Moonfall', '', 252, 298], still: (f) => (f < 54 ? 1 : f < 214 ? 0 : 1),
  cuts: [
    { until: 50, p: [[2.5, 1.0, 1.5], [2.1, 1.1, 1.2]], t: [[0, 1.3, 0], [0, 1.4, 0]], fov: [44, 38], roll: [0.06, 0] },
    { until: 74, p: [[1.4, 1.2, 4.4], [1.7, 1.2, 4.2]], t: [[0.5, 1.3, 0], [0.6, 1.3, 0]], fov: [44, 46], shake: 0.1 },
    { until: 168, p: [[-3.4, 1.0, 1.3], [-4.0, 1.1, 1.5]], t: [[12, 6.6, -1], [12, 7, -1]], fov: [60, 54] },
    { until: 206, p: [[1.35, 1.66, -0.55], [1.15, 1.7, -0.42]], t: [[0, 1.68, -0.02], [0, 1.69, -0.02]], fov: [40, 34] },
    { until: 250, p: [[-9, 0.6, 9], [-11, 0.7, 10]], t: [[18, 13, 0], [18, 8, 0]], fov: [62, 70], shake: 0.3 },
    { until: 300, p: [[-3.0, 1.15, 0.9], [-2.5, 1.3, 0.6]], t: [[2, 2.5, 0], [2, 2.2, 0]], fov: [56, 50], roll: [0.03, 0], shake: 0.4 },
  ],
  keys: [k(0, 'sword_idle', 0.3, 'io', { add: cool }), k(26, 'sword_guard', 0.5, 'io', { add: coil }), k(52, 'sword_guard', 0.8, 'lin', { y: -0.1, add: coil }), k(56, 'sword_c', 0.68, 'snap', { z: 0.3, add: open }), k(74, 'sword_c', 0.74, 'lin', { z: 0.3, add: open }), k(120, 'sword_c', 0.78, 'lin', { z: 0.3, add: open }), k(152, 'sword_idle', 0.3, 'io', { add: up }), k(206, 'sword_idle', 0.6, 'lin', { add: cool }), k(252, 'sword_idle', 0.7, 'io', { spin: 180, add: cool }), k(300, 'foldarms', 0.4, 'io', { spin: 180, add: cool })],
  sail: (f, s, t) => { const g = ease((f - 122) / 60) * 0.1 + Math.max(0, f - 168) ** 1.35 * 0.0024, d = Math.max(0, f - 196) / 104; s.moon.hang(s.P(mix(72, 46, d * d), 26 - d * 2, 0), 19, t, { fade: ease((f - 30) / 24), line: clamp((f - 84) / 12), gap: g, fall: [d * d * 1.5 + g * 0.25, d * d * 1.9], tip: [d * 0.5, d * 0.34] }); },
  beat: (f, s) => {
    const { fx, P, J } = s; if (f === 4) s.snd('cipher_echo', 0.9); if (f > 16 && f < 54 && f % 2 === 0) fx.glow(J('hand_r'), UP, 2, 1.6);
    if (f === 56) { const a = P(-0.6, 0.5, -2.6), b = P(1.6, 2.3, 2.6); fx.beam(a, b, 0.045, 0.5, [3.6, 2.9, 5]); hang(s, fx.lite ? 90 : 200, -7, 12, 5, 10, 2.6); s.snd('cipher_slash', 1.3); } if (f === 84) s.snd('cipher_echo', 0.5); if (f === 122) { s.snd('slam', 0.7); boom(s, 0.25); }
    if (f === 206) { s.snd('slam', 1.2); s.snd('awaken', 1.2); boom(s, 0.6); } if (f > 206) { if (f % 2 === 0) fx.rubble(P(4 + R(16), 0.1, R(16)), 2, 0.1, 4, undefined, null, 2); if (f % 4 === 0) { const q = P(4 + R(18), 12, R(18)); fx.beam(q, q.clone().add(v(0.6, -4, 0.3)), 0.05, 0.2, C); } boom(s, 0.25 + (f - 206) * 0.006); } if (f === 262) s.snd('whoosh_heavy', 1.4);
  },
};
/** His finisher: everything important is over by the third shot. */
export const LATE: Cut[] = [
  { until: 30, p: [[0.6, 1.3, 2.9], [0.6, 1.35, 2.5]], t: [[0.6, 1.35, 0], [0.6, 1.4, 0]], fov: [46, 42] }, { until: 58, p: [[1.9, 0.75, 5], [2.2, 0.8, 4.6]], t: [[1.6, 1.25, 0], [1.9, 1.25, 0]], fov: [50, 46] },
  { until: 112, p: [[5.3, 1.5, -0.75], [4.8, 1.6, -0.5]], t: [[3.2, 1.62, 0], [3.2, 1.68, 0]], fov: [42, 34], roll: [0.03, 0] }, { until: 144, p: [[4.7, 1.0, 1.1], [4.5, 1.05, 0.95]], t: [[3.2, 1.25, 0.1], [3.2, 1.2, 0.1]], fov: [42, 36] },
  { until: 196, p: [[6.4, 0.7, 1.7], [7.1, 0.85, 2.2]], t: [[1.9, 1.5, 0], [1.9, 1.5, 0]], fov: [52, 56], shake: 0.35 }];
/** What the moon does when it arrives. f counts from the start of the move; the halves land on frame 40. */
export function crash(f: number, s: Stage3, t: number) {
  const { fx, P } = s, hit = 40; if (f < hit) { const u = f / hit; s.moon.hang(P(6, mix(44, 4.5, u * u), 0), 8, t, { fade: clamp(f / 6), gap: 0.9 - u * 0.5, tip: [0.5 + u * 0.6, 0.34 + u * 0.5], fall: [0, 0.2] }); return; }
  const u = clamp((f - hit) / 70); s.moon.hang(P(6, mix(4.5, 0.6, u ** 0.6), 0), 8, t, { fade: 1 - ease((u - 0.45) / 0.5), gap: 0.4 + u * 0.35, tip: [1.1 + u * 0.3, 0.84 + u * 0.3], fall: [0, 0.2] }); void fx;
}
