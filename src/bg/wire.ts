// What travels between players in an endless fight, and the checks the server makes on it. Shared by the page and the
// worker, so it may not touch the DOM. Everybody runs their own fighter; a report says what it is doing, and a blow
// for somebody else's fighter goes to the machine that runs it.
import { cleanLook } from '../game/looks';
import { type CharId, ownerOnly, ROSTER } from '../game/moves';
import { MAP_IDS, type MapId } from './map';
import type { Rules } from './rules';

export const STATES = ['free', 'm1', 'skill', 'grab', 'block', 'dash', 'stun', 'fly', 'down', 'rise', 'held', 'dead', 'spawn', 'awaken', 'land'] as const;
export interface Body {
  /** who it is, what they are called, which fighter, which outfit */ k: string; m: string; c: CharId; l: string | null; b: 0 | 1;
  p: [number, number, number]; v: [number, number, number]; a: number; g: 0 | 1;
  /** state, how many states so far, frames into it, and how long it lasts */ s: number; n: number; t: number; d: number;
  /** move, its slot, step of the string and how it ends */ i: string; o: number; j: number; f: 'kick' | 'upper' | 'slam';
  /** aimed at, holding, held by */ x: string; y: string; z: string;
  h: number; u: number; e: number; /** taken power */ w: [string, number] | null; q: number;
  /** knockouts, falls, who was behind the last one, and whether it was over the edge */ K: number; D: number; B: string; R: 0 | 1;
}
export interface Blow { n: number; from: string; to: string; dx: number; dz: number; sid: string; fin: 0 | 1; h: { dmg: number; stun: number; kb: number; up: number; w: number; src: string; brk?: 1; otg?: 1; pull?: 1; grab?: 1; slam?: 1; ice?: 1 }; }
/** Everything one player says at once. `e` is the stretch of time (and so the map) it belongs to. */
export interface Report { e: number; b: Body[]; h: Blow[]; }

export const ROOM = 8, BODIES = 8, STALE = 6000;
const num = (v: unknown, a: number, b: number, d = 0) => { const n = typeof v === 'number' && Number.isFinite(v) ? v : d; return Math.round(Math.min(b, Math.max(a, n)) * 100) / 100; };
const word = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[^\w:. -]/g, '').slice(0, n) : '');
const three = (v: unknown, m: number): [number, number, number] => { const q = Array.isArray(v) ? v : []; return [num(q[0], -m, m), num(q[1], -m, m), num(q[2], -m, m)]; };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const list = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);
const bit = (v: unknown): 0 | 1 => (v ? 1 : 0);

/** A report with everything that does not belong thrown away. `id` is whose it is and `name` what the server calls them. */
export function cleanReport(v: unknown, id: string, name: string, strong: boolean, owner = false): Report {
  const o = obj(v), mine = (k: string) => k === id || k.startsWith(id + ':'), cap = strong ? 400 : 1, b: Body[] = [];
  for (const raw of list(o.b, BODIES)) {
    const q = obj(raw), k = word(q.k, 24); if (!mine(k) || b.some((x) => x.k === k) || !ROSTER.includes(q.c as CharId)) continue;
    const w = Array.isArray(q.w) ? q.w : null;
    b.push({ k, m: k === id ? name : word(q.m, 14) || 'Bot', c: ownerOnly(q.c) && !(owner && k === id) ? 0 : q.c as CharId, l: k === id ? cleanLook(q.l) : null, b: bit(k !== id), p: three(q.p, 200), v: three(q.v, 60), a: num(q.a, -50, 50), g: bit(q.g), s: Math.floor(num(q.s, 0, STATES.length - 1)), n: Math.floor(num(q.n, 0, 1e9)), t: num(q.t, 0, 2000), d: num(q.d, 0, 2000), i: word(q.i, 16), o: Math.floor(num(q.o, 0, 6)), j: Math.floor(num(q.j, 0, 3)), f: q.f === 'upper' || q.f === 'slam' ? q.f : 'kick', x: word(q.x, 24), y: word(q.y, 24), z: word(q.z, 24), h: num(q.h, 0, 400), u: num(q.u, 0, 2000), e: num(q.e, 0, 100), w: w && ROSTER.includes(w[1] as CharId) ? [word(w[0], 16), w[1] as number] : null, q: num(q.q, 0, 400), K: Math.floor(num(q.K, 0, 9999)), D: Math.floor(num(q.D, 0, 9999)), B: word(q.B, 24), R: bit(q.R) });
  }
  const h: Blow[] = [];
  for (const raw of list(o.h, 24)) {
    const q = obj(raw), g = obj(q.h), from = word(q.from, 24), to = word(q.to, 24); if (!b.some((x) => x.k === from) || !to || mine(to)) continue; const src = word(g.src, 16), fatal = src.startsWith('fin');
    const flags = Object.fromEntries((['brk', 'otg', 'pull', 'grab', 'slam', 'ice'] as const).filter((n) => g[n]).map((n) => [n, 1]));
    h.push({ n: Math.floor(num(q.n, 0, 1e9)), from, to, dx: num(q.dx, -30, 30), dz: num(q.dz, -30, 30), sid: word(q.sid, 16), fin: bit(q.fin), h: { dmg: num(g.dmg, 0, strong ? 400 : fatal ? 90 : 48), stun: num(g.stun, 0, 130), kb: num(g.kb, -30, 30 * Math.min(2, cap)), up: num(g.up, -20, 30), w: num(g.w, 0, 1.6), src, ...flags } });
  }
  return { e: Math.floor(num(o.e, 0, 1e9)), b, h };
}

/** How much one player may hand out: a burst, and then so much a second. Keeps a doctored page from emptying the room. */
export const PURSE = { max: 260, rate: 75 };
/** Which of these blows go through. Ones already counted stay; a new one has to be paid for and has to be within reach. */
export function pay(now: Report, last: { n: number; purse: number; ok: number[] }, since: number, reach: (from: string, to: string) => number, strong: boolean): { h: Blow[]; n: number; purse: number; ok: number[] } {
  let purse = Math.min(PURSE.max, last.purse + (since / 1000) * PURSE.rate), n = last.n; const ok = last.ok.filter((q) => now.h.some((x) => x.n === q)), out: Blow[] = [];
  for (const q of now.h) {
    if (q.n <= last.n) { if (ok.includes(q.n)) out.push(q); continue; }
    n = Math.max(n, q.n); const cost = 2 + q.h.dmg; if (!strong && (purse < cost || reach(q.from, q.to) > 30)) continue; purse -= strong ? 0 : cost; ok.push(q.n); out.push(q);
  }
  return { h: out, n, purse, ok };
}

/** Everybody is on the same map at the same moment without anybody deciding: it follows from the clock. */
export const STRETCH = 5 * 60e3;
export interface Turn { e: number; map: MapId; mood: number; left: number }
/** The same, under house rules: another pace, or always the same place. */
export function turnFor(t: number, r: Rules | null): Turn {
  if (!r) return turnAt(t); const len = r.stay * 60e3, same = !len || (r.map !== 'shuffle' && r.mood >= 0), q = same ? { e: 0, map: 'roof' as MapId, mood: 0, left: Infinity } : turnAt(t, len);
  return { ...q, map: r.map === 'shuffle' ? q.map : r.map, mood: r.mood >= 0 ? r.mood : q.mood };
}
export function turnAt(t: number, len = STRETCH): Turn {
  const e = Math.floor(t / len), r = (n: number) => { let q = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); q ^= q >>> 13; q = Math.imul(q, 0xc2b2ae35); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
  // each round of three is a shuffle of the three maps, turned so that it never opens with the one that just closed
  const order = (k: number): MapId[] => { const m = [...MAP_IDS]; for (let i = m.length - 1; i > 0; i--) { const j = Math.floor(r(k * 7 + i) * (i + 1)); [m[i], m[j]] = [m[j], m[i]]; } return m; }, k = Math.floor(e / 3);
  const cur = order(k), prev = order(k - 1); // the round before may itself have been turned, so compare against both of its possible ends
  const ends = [prev[2], prev[0]]; if (ends.includes(cur[0])) { const i = cur.findIndex((m) => !ends.includes(m)); [cur[0], cur[i]] = [cur[i], cur[0]]; }
  return { e, map: cur[e % 3], mood: Math.floor(r(e * 13 + 5) * 3), left: len - (t % len) };
}
