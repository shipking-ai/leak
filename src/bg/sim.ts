// Battlegrounds rules: a free-for-all in full 3D on one rooftop. Fixed 60 Hz, seeded, no rendering code, so it
// runs headless in tests. Combat data lives in skills.ts and the level in map.ts.
import { type Rules } from './rules';
import { SECRET } from './awaken';
import type { CharId } from '../game/moves';
import { ArenaMap, BALLAST, BRIDGE, CRANE, Link, MapId, MAPS, PROP, PropDef, Solid, STOP, TRAIN } from './map';
import { Blast, HitDef, KITS, skillsOf, PAYBACK, PAYBACK_T, RIPOSTE, Shot, Skill, FIN_AT, finishOf } from './skills';

export type St = 'free' | 'm1' | 'skill' | 'grab' | 'block' | 'dash' | 'stun' | 'fly' | 'down' | 'rise' | 'held' | 'dead' | 'spawn' | 'awaken' | 'land';
export interface Inp { mx: number; mz: number; aim: number; jump: boolean; jumpHeld: boolean; atk: boolean; block: boolean; dash: boolean; skill: 0 | 1 | 2 | 3 | 4 | 5 | 6 | /** finish */ 7; }
export const idle = (aim = 0): Inp => ({ mx: 0, mz: 0, aim, jump: false, jumpHeld: false, atk: false, block: false, dash: false, skill: 0 });

/** Admin powers. The object belongs to the admin panel and can change at any moment. */
export interface Powers { auto: boolean; god: boolean; power: boolean; speed: boolean; nocd: boolean; fly: boolean; giant: boolean; }
export interface BF {
  adm?: Powers;
  id: number; char: CharId; name: string; bot: boolean; level: number; /** meter a tick ago, when house rules change how it fills */ m0?: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; ground: boolean;
  st: St; t: number; dur: number; fz: number;
  hp: number; meter: number; ult: number; superUsed: boolean; guard: number; guardLock: number;
  m1: number; m1T: number; m1Cd: number; fin: 'kick' | 'upper' | 'slam'; buf: number; bufT: number;
  /** the life an admin on auto-fight held the last blow back on, so a finisher can follow */ spared: number; /** tick of this fighter's last finisher */ finT: number; /** ticks left to spend a perfect block on Payback */ pay: number;
  skill: Skill | null; slot: number; hitSet: Map<number, number>; grabId: number; heldBy: number; /** how far apart a finisher started, and how long a finish press is remembered */ gap: number; finB: number; leapTo: [number, number] | null;
  /** a power taken from somebody you knocked out; gone the moment you go down */
  leak: { s: Skill; from: CharId; cd: number } | null; last: number;
  cds: [number, number, number, number]; dashCd: number; rushCd: number; evade: number; dashDir: [number, number]; rush: boolean;
  inv: number; airJ: number; sprint: number; combo: number; comboT: number; comboDmg: number; juggle: number; lastHit: number; lastHitT: number; calm: number;
  kills: number; deaths: number; streak: number; dmg: number; best: number;
  /** which way the body was struck, for the recoil animation */
  hx: number; hz: number; hw: number; spin: number; bounced: boolean; serial: number; tgt: number;
  /** ticks left in a fan launch, and of the fury pickup */
  pad: number; fury: number;
  /** ticks left inside a block of ice */
  ice: number;
  ai: { goal: number; tgt: number; strafe: number; react: number; plan: number; wait: number; wx?: number; wz?: number };
  /** minding their own business: stays out of it until somebody hits them */ peace?: boolean;
  /** somebody else's fighter, run on their own machine: here it only acts out what that machine reports. `who` names it, `pred` is how long a hit thrown from here is played out before the next report is believed */
  net?: boolean; who?: string; pred?: number; look?: string | null;
  /** an empty place, kept because ids are positions in the list */ gone?: boolean; /** goes up when a different fighter takes the place */ ver?: number;
}
/** A blow on its way to the machine that runs the body it landed on. */
export interface NetHit { from: string; to: string; dx: number; dz: number; h: HitSpec; /** the move it came from, for throws and finishers */ sid?: string; fin?: boolean; }
export interface Ball { id: number; own: number; x: number; y: number; z: number; vx: number; vz: number; t: number; d: Shot; hit: Set<number>; }
export interface PropS extends PropDef { id: number; y: number; hp: number; dead: number; }
export type ItemKind = 'heal' | 'charge' | 'fury';
export interface Item { id: number; k: ItemKind; x: number; y: number; z: number; t: number; spot: number; }
export type Ev =
  | { k: 'launch'; id: number; x: number; y: number; z: number } | { k: 'wallhit'; n: number; x: number; y: number; z: number; dx: number; dz: number; gone: boolean } | { k: 'horn' } | { k: 'item'; i: Item } | { k: 'itemgone'; i: Item } | { k: 'pickup'; i: Item; id: number } | { k: 'last' }
  | { k: 'swing'; id: number; i: number } | { k: 'cast'; id: number; s: Skill; slot: number } | { k: 'dash'; id: number; dx: number; dz: number; rush: boolean }
  | { k: 'hit'; a: number; v: number; x: number; y: number; z: number; dx: number; dz: number; up: number; w: number; dmg: number; combo: number; src: string }
  | { k: 'block'; a: number; v: number; x: number; y: number; z: number; dx: number; dz: number; w: number } | { k: 'perfect'; a: number; v: number } | { k: 'guardbreak'; v: number }
  | { k: 'wall'; v: number; x: number; y: number; z: number; w: number } | { k: 'crater'; x: number; y: number; z: number; r: number; char: CharId | -1; w: number } | { k: 'land'; id: number; w: number } | { k: 'jump'; id: number; air: boolean }
  | { k: 'break'; p: PropS; dx: number; dz: number } | { k: 'boom'; x: number; y: number; z: number; r: number; fire: boolean } | { k: 'blast'; x: number; y: number; z: number; b: Blast; id: number }
  | { k: 'shot'; b: Ball } | { k: 'shotend'; b: Ball } | { k: 'arc'; x0: number; y0: number; z0: number; x: number; y: number; z: number } | { k: 'evade'; id: number } | { k: 'awaken'; id: number } | { k: 'super'; id: number } | { k: 'blink'; id: number; x0: number; y0: number; z0: number; how: string } | { k: 'counter'; id: number; a: number }
  | { k: 'freeze'; v: number } | { k: 'thaw'; v: number; hit: boolean } | { k: 'drink'; id: number; a: number; s: Skill }
  | { k: 'tag'; a: number; v: number } | { k: 'grab'; a: number; v: number } | { k: 'finish'; a: number; v: number; s: Skill } | { k: 'release'; a: number; v: number } | { k: 'ko'; a: number; v: number; ring: boolean; x: number; y: number; z: number; streak: number } | { k: 'spawn'; id: number } | { k: 'leak'; a: number; v: number; s: Skill; from: CharId } | { k: 'over'; id: number };

export interface World { f: BF[]; balls: Ball[]; blasts: { t: number; x: number; y: number; z: number; own: number; b: Blast }[]; props: PropS[]; tick: number; left: number; goal: number; over: number; winner: number; rng: number; ev: Ev[]; nid: number; training: boolean;
  /** standing collision, health of each parapet stretch, supplies on the roof, and whether the crane runs */
  live: Solid[]; walls: number[]; items: Item[]; nextItem: number; hazards: boolean; craneHit: Map<number, number>;
  /** admin: low gravity, and meteors still to fall */
  moon?: boolean; storm?: number;
  map: MapId;
  /** playing with other people: blows for their fighters collect here, and nothing ends the fight */ out?: NetHit[]; endless?: boolean; /** house rules */ rules?: Rules; }

const DT = 1 / 60, G = 30, R = 0.42, H = 1.8;
export const EVADE_CD = 1500, AWAKEN_T = 900;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrapA = (d: number) => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const rnd = (w: World) => { w.rng = (w.rng + 0x6d2b79f5) | 0; let t = Math.imul(w.rng ^ (w.rng >>> 15), 1 | w.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const kit = (f: BF) => KITS[f.char];

export function createWorld(roster: { char: CharId; name: string; bot: boolean; level?: number; meter?: number }[], seed: number, o: { minutes?: number; goal?: number; training?: boolean; hazards?: boolean; map?: MapId } = {}): World {
  useMap(o.map ?? 'roof'); const { props: PROPS, solids: SOLIDS, spawns: SPAWNS } = MAP; live = SOLIDS;
  const w: World = { map: MAP.id, f: [], balls: [], blasts: [], props: PROPS.map((d, id) => ({ ...d, id, y: d.y ?? 0, hp: PROP[d.k].hp, dead: 0 })), tick: 0, left: Math.round((o.minutes ?? 5) * 3600), goal: o.goal ?? 12, over: 0, winner: -1, rng: seed | 0, ev: [], nid: 1, training: !!o.training, live: [...SOLIDS], walls: SOLIDS.filter((s) => s.wall !== undefined).map(() => (MAP.tow ? 3 : 2)), items: [], nextItem: 420, hazards: o.hazards ?? !o.training, craneHit: new Map() }; live = w.live;
  roster.forEach((r, id) => recruit(w, r, SPAWNS[id % SPAWNS.length]));
  return w;
}
export interface Recruit { char: CharId; name: string; bot: boolean; level?: number; meter?: number }
/** Somebody joins: into an empty place if there is one, otherwise at the end of the list. */
export function recruit(w: World, r: Recruit, s: [number, number]): BF {
  const free = w.f.findIndex((f) => f.gone), id = free >= 0 ? free : w.f.length, ver = free >= 0 ? (w.f[free].ver ?? 0) + 1 : 0;
  const f: BF = { id, ver, char: r.char, name: r.name, bot: r.bot, level: r.level ?? 1, x: s[0], y: floorAt(s[0], s[1]), z: s[1], vx: 0, vy: 0, vz: 0, yaw: homeYaw(s[0], s[1]), ground: true, st: 'free', t: 0, dur: 0, fz: 0, hp: KITS[r.char].hp, meter: r.meter ?? 0, ult: 0, superUsed: false, guard: 40, guardLock: 0, m1: 0, m1T: 0, m1Cd: 0, fin: 'kick', buf: 0, bufT: 0,
      skill: null, slot: 0, hitSet: new Map(), grabId: -1, heldBy: -1, gap: 1, finB: 0, spared: -1, finT: -9999, pay: 0, leapTo: null, cds: [0, 0, 0, 0], leak: null, last: 0, dashCd: 0, rushCd: 0, evade: 0, dashDir: [0, 1], rush: false, inv: 60, airJ: 0, sprint: 0, combo: 0, comboT: 0, comboDmg: 0, juggle: 0, lastHit: -1, lastHitT: 0, calm: 0, kills: 0, deaths: 0, streak: 0, dmg: 0, best: 0, hx: 0, hz: 0, hw: 0, spin: 0, bounced: false, serial: 0, tgt: -1, pad: 0, fury: 0, ice: 0,
      ai: { goal: 0, tgt: -1, strafe: 1, react: 0, plan: 0, wait: 0 } };
  w.f[id] = f; return f;
}
/** Somebody leaves. Anyone they were holding is let go. */
export function dismiss(f: BF) { f.gone = true; f.st = 'dead'; f.hp = 0; f.grabId = -1; f.who = undefined; f.serial++; }

// ------------------------------------------------------------------ level collision
/** Collision of the world being stepped; stretches of parapet drop out of it as they break. */
let MAP: ArenaMap = MAPS.roof, live: Solid[] = MAP.solids, touched: Solid | null = null;
/** The map being played: collision, hazards and the drawing code all read it from here. */
export const useMap = (id: MapId) => { MAP = MAPS[id]; if (!MAP.solids.includes(live[0])) live = MAP.solids; return MAP; };
export const mapNow = () => MAP;
/** Which zone a point belongs to, or is closest to. */
export function zoneAt(x: number, z: number): number { let b = 0, bd = 1e9; for (const q of MAP.plates) { const d = Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)) + (q.thin ? 0.5 : 0); if (d < bd) { bd = d; b = q.zone; } } return b; }
const home = (x: number, z: number) => MAP.hubs[zoneAt(x, z)], homeYaw = (x: number, z: number) => { const h = home(x, z); return Math.atan2(h[0] - x, h[1] - z); };
function solidHit(s: Solid, x: number, z: number, r: number) { const cx = clamp(x, s.x0, s.x1), cz = clamp(z, s.z0, s.z1); return (x - cx) ** 2 + (z - cz) ** 2 < r * r; }
export function floorAt(x: number, z: number, y = 99, r = 0.12): number {
  let f = -60;
  for (const q of MAP.plates) if (q.y > f && x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && y >= q.y - 0.6) f = q.y;
  for (const q of MAP.holes) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) f = -60;
  for (const q of MAP.ramps) if (x > q.x0 - r && x < q.x1 + r && z > q.z0 && z < q.z1) { const h = q.y0 + ((q.y1 - q.y0) * (z - q.z0)) / (q.z1 - q.z0); if (y >= h - 0.6) f = Math.max(f, h); }
  for (const s of live) if (s.h > f && y >= s.h - 0.4 && x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) f = s.h;
  for (const q of MAP.rounds) if (y >= q.h - 0.4 && (x - q.x) ** 2 + (z - q.z) ** 2 < (q.r + r) ** 2) f = Math.max(f, q.h);
  return f;
}
/** There is roof here with a step to spare on every side. */
const firm = (x: number, z: number) => floorAt(x, z) > -5 && floorAt(x + 0.6, z) > -5 && floorAt(x - 0.6, z) > -5 && floorAt(x, z + 0.6) > -5 && floorAt(x, z - 0.6) > -5;
/** Push a circle out of walls. Returns the surface normal of the hardest contact. */
function collide(p: { x: number; y: number; z: number }, r: number): [number, number] | null {
  let n: [number, number] | null = null;
  const from = (dx: number, dz: number, push: number) => { p.x += dx * push; p.z += dz * push; n = [dx, dz]; };
  touched = null;
  for (const s of live) {
    if (p.y >= s.h - 0.35 || p.y < (s.b ?? 0) - 2 || !solidHit(s, p.x, p.z, r)) continue; touched = s;
    const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d > 1e-5) from(dx / d, dz / d, r - d);
    else { const e = [p.x - s.x0, s.x1 - p.x, p.z - s.z0, s.z1 - p.z], i = e.indexOf(Math.min(...e)); from(i === 0 ? -1 : i === 1 ? 1 : 0, i === 2 ? -1 : i === 3 ? 1 : 0, e[i] + r); }
  }
  // the buildings themselves, for anyone who is already falling
  for (const { x0, x1, z0, z1, y: top, thin } of MAP.plates) if (!thin && p.y < top - 0.6 && (!MAP.tow || p.y > BALLAST + 0.3) && p.x > x0 - r && p.x < x1 + r && p.z > z0 - r && p.z < z1 + r) { const e = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], i = e.indexOf(Math.min(...e)); touched = null; from(i === 0 ? -1 : i === 1 ? 1 : 0, i === 2 ? -1 : i === 3 ? 1 : 0, e[i] + r); }
  for (const q of MAP.rounds) if (p.y < q.h - 0.35 && p.y > -2) { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1; if (d < q.r + r) from(dx / d, dz / d, q.r + r - d); }
  return n;
}

// ------------------------------------------------------------------ helpers
const set = (f: BF, st: St, dur = 0) => { f.st = st; f.t = 0; f.dur = dur; f.serial++; };
const face = (f: BF, x: number, z: number, k = 1) => { const a = Math.atan2(x - f.x, z - f.z); f.yaw += wrapA(a - f.yaw) * k; };
export const alive = (f: BF) => f.st !== 'dead' && f.st !== 'spawn';
/** Best enemy to aim at: close, and in front of where the player is pushing or looking. */
export function pick(w: World, f: BF, dir: number, range: number, cone = 1.25): BF | null {
  let best: BF | null = null, bs = 1e9;
  for (const o of w.f) { if (o === f || !alive(o) || (o.peace && f.bot)) continue; const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz); if (d > range || Math.abs(o.y - f.y) > 4.5) continue; const a = Math.abs(wrapA(Math.atan2(dx, dz) - dir)); if (a > cone && d > 1.7) continue; const s = d + a * 2.4 + (o.st === 'down' ? 1.5 : 0) + (o.id === f.lastHit ? -0.6 : 0); if (s < bs) { bs = s; best = o; } }
  return best;
}
const aimDir = (f: BF, i: Inp) => (Math.hypot(i.mx, i.mz) > 0.3 ? Math.atan2(i.mx, i.mz) : i.aim);
export const canAct = (f: BF) => f.st === 'free' || f.st === 'block' || (f.st === 'land' && f.t > 3) || (f.st === 'dash' && f.t > 8);

/** Somebody close, in front and nearly done: the person a finisher would take right now. */
/** People against bots: on the same side? */
export const mates = (w: World, a: BF, b: BF) => w.rules?.side === 'coop' && a !== b && (a.bot || !!a.who?.includes(':')) === (b.bot || !!b.who?.includes(':'));
export function finishable(w: World, f: BF, dir = f.yaw): BF | null {
  if (w.rules && !w.rules.fin) return null;
  if (!f.ground || w.over || f.hp <= 0 || f.st === 'stun' || f.st === 'held' || f.st === 'grab' || f.st === 'rise') return null; let best: BF | null = null, bd = 2.6;
  for (const o of w.f) { if (o === f || !alive(o) || mates(w, f, o) || o.hp <= 0 || o.hp > kit(o).hp * FIN_AT || o.inv > 0 || o.adm?.god || o.st === 'held' || o.st === 'fly' || o.st === 'grab' || Math.abs(o.y - f.y) > 0.9) continue; const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz); if (d < bd && (d < 1.5 || Math.abs(wrapA(Math.atan2(dx, dz) - dir)) < 1.3)) { bd = d; best = o; } }
  return best;
}
function startFinish(w: World, f: BF, v: BF) {
  const s = finishOf(f); f.finT = w.tick; if (v.net) { v.pred = s.grab!.dur + 20; w.out?.push({ from: f.who ?? '', to: v.who ?? '', dx: 0, dz: 0, h: { dmg: 0, stun: 0, kb: 0, up: 0, w: 1, src: s.id }, sid: s.id, fin: true }); } face(f, v.x, v.z); f.gap = Math.hypot(v.x - f.x, v.z - f.z); f.skill = s; f.slot = 6; f.hitSet.clear(); f.leapTo = null; f.tgt = v.id; f.vx = f.vz = 0; f.grabId = v.id; f.fz = v.fz = 0; set(f, 'grab', s.grab!.dur); f.inv = s.grab!.dur + 12;
  hurt(v); v.ice = 0; v.heldBy = f.id; set(v, 'held'); w.ev.push({ k: 'finish', a: f.id, v: v.id, s });
}
function startSkill(w: World, f: BF, s: Skill, slot: number, i: Inp) {
  const t = pick(w, f, aimDir(f, i), Math.max(s.range + 2, 5), 1.0); if (t) face(f, t.x, t.z); else f.yaw = aimDir(f, i);
  f.tgt = t?.id ?? -1; f.skill = s; f.slot = slot; f.hitSet.clear(); f.grabId = -1; f.leapTo = null; f.vx *= 0.2; f.vz *= 0.2; set(f, 'skill', s.dur); w.ev.push({ k: 'cast', id: f.id, s, slot });
}
function startM1(w: World, f: BF, i: Inp) {
  const c = kit(f).m1, n = f.m1T > 0 ? f.m1 : 0; f.m1 = n; const d = c[n], dir = aimDir(f, i);
  const t = pick(w, f, dir, 3.6, 1.5); if (t) face(f, t.x, t.z); else f.yaw = dir;
  f.tgt = t?.id ?? -1; f.fin = n === 3 ? (!f.ground && f.y - floorAt(f.x, f.z, f.y) > 0.5 ? 'slam' : i.jumpHeld ? 'upper' : 'kick') : 'kick';
  f.hitSet.clear(); set(f, 'm1', d.S + d.A + d.R); w.ev.push({ k: 'swing', id: f.id, i: n });
}

export interface HitSpec { dmg: number; stun: number; kb: number; up: number; w: number; brk?: boolean; otg?: boolean; pull?: boolean; grab?: boolean; src: string; slam?: boolean; ice?: boolean; leech?: number; /** it has come from another machine, already worked out */ net?: boolean; }
/** Half Sword carries half a sword. A taken power, or his own awakening, is the other half: longer reach, heavier cuts. */
export const whole = (f: BF) => f.char === 6 && (!!f.leak || f.ult > 0 || (f.st === 'skill' && f.skill?.id === 'whole'));
const REACH = 0.45;
/** One attack meeting one body. Returns true when it connected (guarded or not). */
export function strike(w: World, a: BF | null, v: BF, dx: number, dz: number, h: HitSpec, px?: number, pz?: number): boolean {
  if (a?.net && !h.net) return false; // only the machine that runs them says what they hit
  if (v.net && (!a || h.net || (!w.out && !v.peace))) { if (a && !a.bot) w.ev.push({ k: 'tag', a: a.id, v: v.id }); return false; }
  if (v.hp <= 0) return false; // already knocked out: a body in the air is not worth a second knockout
  if (!alive(v) || v.inv > 0 || (a && a === v) || (v.st === 'down' && !h.otg) || (v.st === 'held' && v.heldBy !== a?.id)) return false;
  if (a && mates(w, a, v)) return false;
  if (h.grab && (v.st === 'fly' || v.st === 'down' || v.y - floorAt(v.x, v.z, v.y) > 0.9)) return false;
  if (v.adm?.god && !(v.st === 'block' && v.t < 9 && a && !v.net && Math.sin(v.yaw) * -dx + Math.cos(v.yaw) * -dz > 0)) { if (a) w.ev.push({ k: 'block', a: a.id, v: v.id, x: v.x - dx * 0.3, y: v.y + 1.15, z: v.z - dz * 0.3, dx, dz, w: h.w }); return true; }
  if (a?.adm?.power) h = { ...h, dmg: h.dmg * 5, kb: h.kb * 1.5, up: h.up * 1.2, brk: true, w: Math.min(1.5, h.w + 0.3) };
  if (v.peace && a) { if (v.net) { w.ev.push({ k: 'tag', a: a.id, v: v.id }); return false; } v.peace = false; v.ai.tgt = a.id; v.ai.goal = 300; }
  if (v.net && a) { const d = worth(a, v, h, a.comboT > 0 ? a.combo + 1 : 1); w.out!.push({ from: a.who ?? '', to: v.who ?? '', dx, dz, h: { ...h, dmg: Math.round(d * 10) / 10 }, sid: a.skill?.id }); v.pred = h.grab ? (a.skill?.grab?.dur ?? 40) + 20 : 26; }
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const x = px ?? v.x - dx * 0.32, z = pz ?? v.z - dz * 0.32, y = v.y + 1.15;
  if (!v.net && v.st === 'skill' && v.skill?.counter && a && v.t >= v.skill.counter[0] && v.t <= v.skill.counter[1] && !h.src.startsWith('boom')) { // Still Water
    const then = v.skill.then ?? RIPOSTE;
    if (v.skill.drink) { // Half Sword stands his ground and keeps whatever he was hit with
      const s = a.st === 'skill' && a.slot < 4 && a.skill ? a.skill : a.leak?.s ?? kit(a).skills[a.last], near = Math.hypot(a.x - v.x, a.z - v.z) < 3.6; if (a.char !== v.char) { v.leak = { s, from: a.st === 'skill' && a.slot < 4 ? a.char : a.leak?.from ?? a.char, cd: 0 }; w.ev.push({ k: 'leak', a: v.id, v: a.id, s, from: v.leak.from }); }
      w.ev.push({ k: 'drink', id: v.id, a: a.id, s }); v.meter = Math.min(100, v.meter + 12); v.hp = Math.min(kit(v).hp, v.hp + 5); if (near) { a.fz = 10; hurt(a); set(a, 'stun', 36); a.vx = a.vz = 0; stagger(w, v, a, 36); } face(v, a.x, a.z); v.skill = then; v.hitSet.clear(); v.tgt = a.id; v.inv = 16; set(v, 'skill', then.dur); return true;
    }
    const x0 = v.x, y0 = v.y, z0 = v.z; w.ev.push({ k: 'counter', id: v.id, a: a.id }); v.x = a.x - Math.sin(a.yaw) * 1.25; v.z = a.z - Math.cos(a.yaw) * 1.25; v.y = a.y; collide(v, R); face(v, a.x, a.z); w.ev.push({ k: 'blink', id: v.id, x0, y0, z0, how: 'counter' });
    a.fz = 10; hurt(a); set(a, 'stun', 34); a.vx = a.vz = 0; stagger(w, v, a, 34); v.skill = then; v.hitSet.clear(); v.tgt = a.id; v.inv = 18; set(v, 'skill', then.dur); return true;
  }
  if (v.st === 'block' && Math.sin(v.yaw) * -dx + Math.cos(v.yaw) * -dz > -0.15) {
    if (v.t < 9 && a && !v.net) { w.ev.push({ k: 'perfect', a: a.id, v: v.id }); if (a.st !== 'skill' || !a.skill?.armor) { hurt(a); set(a, 'stun', 46); a.hx = -dx; a.hz = -dz; a.hw = 0.6; stagger(w, v, a, 46); } a.fz = v.fz = 9; v.guard = Math.min(40, v.guard + 12); v.meter = Math.min(100, v.meter + 8); v.inv = 10; v.pay = PAYBACK_T; return true; }
    if (!h.brk) { v.guard -= h.dmg * 1.15; v.vx = dx * 2.4; v.vz = dz * 2.4; if (v.guard > 0) { w.ev.push({ k: 'block', a: a?.id ?? -1, v: v.id, x, y, z, dx, dz, w: h.w }); return true; } }
    v.guard = 0; v.guardLock = 240; w.ev.push({ k: 'guardbreak', v: v.id }); h = { ...h, dmg: h.dmg * 0.6, stun: Math.max(h.stun, 48) };
  }
  // damage
  if (a) { a.combo = a.comboT > 0 ? a.combo + 1 : 1; a.comboDmg = a.combo === 1 ? 0 : a.comboDmg; a.comboT = 100; }
  let dmg = (h.net ? h.dmg : worth(a, v, h, a?.combo ?? 1)) * (w.rules ? w.rules.dmg / w.rules.hp : 1); if (w.rules && w.rules.kb !== 1 && h.kb > 0) h = { ...h, kb: h.kb * w.rules.kb, up: h.up * Math.sqrt(w.rules.kb) };
  // auto-fight: when this is the moment for a finisher, the last blow leaves them swaying instead, once per life
  const show = !!a?.adm?.auto && v.hp - dmg <= kit(v).hp * FIN_AT && worthFinishing(w, a, v);
  if (show && !h.src.startsWith('fin') && v.hp - dmg <= kit(v).hp * FIN_AT) h = { ...h, kb: Math.min(h.kb, 4), up: Math.min(h.up, 3) };
  if (show && a && dmg >= v.hp && v.spared !== v.deaths && !h.src.startsWith('fin') && v.st !== 'held' && Math.hypot(a.x - v.x, a.z - v.z) < 12) { v.spared = v.deaths; dmg = Math.max(0, v.hp - 1); h = { ...h, kb: Math.min(h.kb, 2), up: 0, stun: 90 }; }
  if (v.net && dmg >= v.hp) dmg = Math.max(0, v.hp - 1); // whether that was the last of them is for their machine to say
  v.hp -= dmg; v.calm = 0; const back = a ? Math.max(h.leech ?? 0, h.src !== 'm1' ? kit(a).leech ?? 0 : 0) : 0; if (a && back && a.hp > 0) a.hp = Math.min(kit(a).hp, a.hp + dmg * back); v.meter = Math.min(100, v.meter + dmg * 0.55);
  if (a) { a.dmg += dmg; a.comboDmg += dmg; if (a.ult <= 0 && a.skill !== SECRET[a.char]) a.meter = Math.min(100, a.meter + dmg * 0.95); v.lastHit = a.id; v.lastHitT = 600; }
  w.ev.push({ k: 'hit', a: a?.id ?? -1, v: v.id, x, y, z, dx, dz, up: h.up, w: h.w, dmg, combo: a?.combo ?? 1, src: h.src });
  const stop = Math.round(3 + h.w * 6); v.fz = Math.max(v.fz, stop); if (a && !h.src.startsWith('shot')) a.fz = Math.max(a.fz, stop);
  const iced = v.ice > 0; if (iced) { v.ice = 0; w.ev.push({ k: 'thaw', v: v.id, hit: true }); }
  v.hx = dx; v.hz = dz; v.hw = h.w; v.spin = (rnd(w) - 0.5) * 2;
  if (v.hp <= 0) { v.hp = 0; hurt(v); v.vx = dx * Math.max(9, h.kb); v.vz = dz * Math.max(9, h.kb); v.vy = Math.max(6.5, h.up); set(v, 'fly'); v.bounced = false; ko(w, v, a, false); return true; }
  const armored = v.st === 'skill' && v.skill?.armor && v.t >= v.skill.armor[0] && v.t <= v.skill.armor[1]; if (armored || v.st === 'awaken') return true;
  if (h.grab && a) { if (!a.skill?.grab) return true; hurt(v); v.heldBy = a.id; a.grabId = v.id; set(v, 'held'); if (a.st !== 'grab') set(a, 'grab', a.skill.grab.dur); a.inv = Math.max(a.inv, 6); w.ev.push({ k: 'grab', a: a.id, v: v.id }); return true; }
  const wt = kit(v).weight; hurt(v);
  if (h.ice && !iced && v.y - floorAt(v.x, v.z, v.y) < 0.8) { v.ice = h.stun; v.vx = v.vz = 0; set(v, 'stun', h.stun); w.ev.push({ k: 'freeze', v: v.id }); return true; }
  if (h.slam) { v.vx = dx * 2; v.vz = dz * 2; v.vy = -17; set(v, 'fly'); v.bounced = false; }
  else if (h.up > 5 || h.kb > 8 || (v.st as St) === 'fly' || v.y - floorAt(v.x, v.z, v.y) > 0.6) { const lift = h.up > 5 || h.kb > 8 ? h.up : 4.2; v.vx = dx * h.kb / wt; v.vz = dz * h.kb / wt; v.vy = lift / Math.sqrt(wt); set(v, 'fly'); v.bounced = false; v.juggle++; }
  else if (h.pull && a) { v.vx = (a.x + Math.sin(a.yaw) * 1.25 - v.x) * 7.4; v.vz = (a.z + Math.cos(a.yaw) * 1.25 - v.z) * 7.4; set(v, 'stun', h.stun); }
  else { v.vx = dx * h.kb; v.vz = dz * h.kb; set(v, 'stun', h.stun); }
  return true;
}
/** What a blow is worth after the combo, the awakening, the gloves and the rest. */
const worth = (a: BF | null, v: BF, h: HitSpec, combo: number) => h.dmg * (a ? kit(a).might ?? 1 : 1) * (a && whole(a) ? 1.2 : 1) * Math.max(0.4, 1 - 0.055 * (combo - 1)) * (a && a.ult > 0 ? 1.2 : 1) * (a && a.fury > 0 ? 1.35 : 1) * (v.st === 'fly' ? 0.8 : 1);
/** Somebody on another machine has run into a guard or a counter, and has to be told. */
function stagger(w: World, v: BF, a: BF, stun: number) { if (!a.net) return; a.pred = 26; w.out?.push({ from: v.who ?? '', to: a.who ?? '', dx: a.x - v.x, dz: a.z - v.z, h: { dmg: 0, stun, kb: 1, up: 0, w: 0.5, src: 'parry' } }); }
/** A blow that has arrived from another machine for one of ours. */
export function receive(w: World, a: BF, v: BF, n: NetHit, s: Skill | null) {
  if (!alive(v) || v.net || v.hp <= 0) return;
  if (n.fin) { if (v.inv > 0 || v.adm?.god || v.st === 'held' || v.hp > kit(v).hp * FIN_AT + 6) return; startFinish(w, a, v); return; }
  if (s?.grab && (n.h.grab || a.st === 'grab')) a.skill = s;
  strike(w, a, v, n.dx, n.dz, { ...n.h, net: true });
}
/** Report a knockout that happened on another machine. */
export function fell(w: World, v: BF, a: BF | null, ring: boolean) { v.hp = 0; v.lastHitT = 0; ko(w, v, a, ring); }
/** Whatever this body was doing stops now; anyone it was holding is dropped. */
function hurt(v: BF) { v.skill = null; v.m1T = 0; v.m1 = 0; v.leapTo = null; v.sprint = 0; }
function ko(w: World, v: BF, a: BF | null, ring: boolean) {
  a ??= v.lastHitT > 0 && v.lastHit >= 0 ? w.f[v.lastHit] : null; if (a === v) a = null;
  if (w.over) return; if (v.bot && w.map === 'plaza') v.peace = true;
  v.deaths++; v.streak = 0; v.ult = 0; if (a) { a.kills++; a.streak++; a.best = Math.max(a.best, a.streak); if (a.skill !== SECRET[a.char]) a.meter = Math.min(100, a.meter + 14); if (a.hp > 0) a.hp = Math.min(kit(a).hp, a.hp + 18); }
  w.ev.push({ k: 'ko', a: a?.id ?? -1, v: v.id, ring, x: v.x, y: v.y, z: v.z, streak: a?.streak ?? 0 });
  // The leak: whatever they were carrying, or else the last power they used, pours into whoever put them down.
  const got = v.leak && a && v.leak.from !== a.char ? v.leak : v.char !== a?.char ? { s: kit(v).skills[v.last], from: v.char, cd: 0 } : null; v.leak = null;
  if (a && a.hp > 0 && got && w.rules?.steal !== 0) { a.leak = { ...got, cd: 0 }; w.ev.push({ k: 'leak', a: a.id, v: v.id, s: got.s, from: got.from }); }
  if (!w.training && !w.endless && a && a.kills >= w.goal) finish(w, a.id);
}
function finish(w: World, id: number) { w.over = 1; w.winner = id; w.ev.push({ k: 'over', id }); }
export const ranking = (w: World) => w.f.filter((f) => !f.gone).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.dmg - a.dmg);

function breakProp(w: World, p: PropS, dmg: number, dx: number, dz: number, own: BF | null) {
  if (p.dead > 0) return false; p.hp -= dmg; if (p.hp > 0) return false; p.dead = 1800; w.ev.push({ k: 'break', p, dx, dz });
  if (PROP[p.k].boom) boom(w, p.x, p.y + 0.4, p.z, p.k === 'gas' ? 3 : 3.6, own, { dmg: 16, stun: 30, kb: 12, up: 9, w: 1.2, brk: true, src: 'boom' }, true); return true;
}
export function boom(w: World, x: number, y: number, z: number, r: number, own: BF | null, h: HitSpec, fire: boolean) {
  w.ev.push({ k: 'boom', x, y, z, r, fire });
  for (const o of w.f) { const d = Math.hypot(o.x - x, o.z - z); if (o === own && !fire) continue; if (d < r + R && Math.abs(o.y + 0.8 - y) < r + 0.6) strike(w, own === o ? null : own, o, o.x - x, o.z - z, o === own ? { ...h, dmg: h.dmg * 0.4 } : h); }
  for (const p of w.props) if (p.dead <= 0 && Math.hypot(p.x - x, p.z - z) < r + 0.4 && Math.abs(p.y - y) < r) breakProp(w, p, 22, p.x - x, p.z - z, own);
}

/** Lightning keeps going: from whoever it hit to the next closest body, weaker each time. */
function arcTo(w: World, f: BF, from: BF, h: HitSpec & { chain?: number }, src: string) {
  for (let n = 0, dmg = h.dmg * 0.65; n < h.chain!; n++, dmg *= 0.75) {
    let next: BF | null = null, best = 5.5;
    for (const o of w.f) { if (o === f || !alive(o) || f.hitSet.has(o.id)) continue; const d = Math.hypot(o.x - from.x, o.z - from.z, o.y - from.y); if (d < best) { best = d; next = o; } }
    if (!next) return; f.hitSet.set(next.id, f.t);
    if (!strike(w, f, next, next.x - from.x, next.z - from.z, { ...h, dmg, w: h.w * 0.7, src })) return;
    w.ev.push({ k: 'arc', x0: from.x, y0: from.y + 1.2, z0: from.z, x: next.x, y: next.y + 1.2, z: next.z }); from = next;
  }
}
/** Sweep an attack volume over everybody it can reach. */
function volume(w: World, f: BF, h: HitDef, src: string) {
  const s = Math.sin(f.yaw), c = Math.cos(f.yaw), len = h.len ?? 0, st0 = f.st;
  const near = (x: number, z: number) => { const lx = x - f.x, lz = z - f.z, a = clamp(lx * s + lz * c - h.fwd, 0, len), ex = lx - s * (h.fwd + a), ez = lz - c * (h.fwd + a); return Math.hypot(ex, ez); };
  for (const o of w.f) {
    if (o === f || !alive(o)) continue; const last = f.hitSet.get(o.id); if (last !== undefined && (!h.every || f.t - last < h.every)) continue;
    if (Math.abs(o.y - f.y) > (h.radial ? 1.6 : 1.5) + (h.len ? 0.3 : 0)) continue;
    if (h.grab && f.grabId >= 0) break;
    if (near(o.x, o.z) > h.r + R + (f.adm?.giant ? 1 : 0) + (whole(f) ? REACH : 0)) continue; const ox = o.x - f.x, oz = o.z - f.z, slash = h.fwd < -1;
    const kb = h.kb < 0 ? -h.kb : h.kb, sg = h.kb < 0 ? -1 : 1;
    if (strike(w, f, o, h.radial ? ox * sg : slash ? s : s + ox * 0.15, h.radial ? oz * sg : slash ? c : c + oz * 0.15, { ...h, kb, src })) { f.hitSet.set(o.id, f.t); if (h.chain) arcTo(w, f, o, { ...h, src }, src); }
    if (f.st !== st0) return; // caught someone, or got caught
  }
  for (const p of w.props) if (p.dead <= 0 && Math.abs(p.y - f.y) < 1.6 && !f.hitSet.has(1000 + p.id) && near(p.x, p.z) < h.r + PROP[p.k].r) { f.hitSet.set(1000 + p.id, f.t); breakProp(w, p, h.dmg * 2 + 4, s, c, f); }
}

// ------------------------------------------------------------------ one body, one tick
function stepFighter(w: World, f: BF, i: Inp) {
  if (f.gone) return;
  const K = kit(f), fast = f.ult > 0 ? 2 : 1, A = f.adm, U = w.rules, g1 = (w.moon ? G * 0.3 : G) * (U?.grav ?? 1);
  if (U) { if (!U.cool) { f.cds = [0, 0, 0, 0]; if (f.leak) f.leak.cd = 0; } if (!U.powers && i.skill >= 1 && i.skill <= 6) i = { ...i, skill: 0 }; if (f.ult <= 0 && !f.net) { const was = f.m0 ?? f.meter; if (U.meter === 99) f.meter = 100; else if (f.meter > was) f.meter = Math.min(100, was + (f.meter - was) * U.meter); } f.m0 = f.meter; }
  if (A?.nocd) { f.cds = [0, 0, 0, 0]; if (f.leak) f.leak.cd = 0; f.dashCd = f.rushCd = f.evade = f.m1Cd = 0; f.meter = 100; f.superUsed = false; if (f.ult > 0) f.ult = Math.max(f.ult, 60); }
  if (A?.god && alive(f)) { f.hp = K.hp; f.guard = 40; if (f.y < (MAP.tow ? BALLAST + 0.2 : -8)) { [f.x, f.z] = MAP.hubs[0]; f.y = MAP.drop; f.vx = f.vz = 0; f.vy = -9; hurt(f); set(f, 'spawn'); } }
  const cool = fast / (U?.cool || 1);
  if (f.leak && f.leak.cd > 0) f.leak.cd = Math.max(0, f.leak.cd - cool);
  for (let n = 0; n < 4; n++) if (f.cds[n] > 0) f.cds[n] = Math.max(0, f.cds[n] - cool);
  if (f.dashCd > 0) f.dashCd--; if (f.rushCd > 0) f.rushCd--; if (f.evade > 0) f.evade--; if (f.inv > 0) f.inv--; if (f.m1Cd > 0) f.m1Cd--; if (f.m1T > 0) f.m1T--; if (f.comboT > 0) f.comboT--; if (f.lastHitT > 0) f.lastHitT--;
  if (f.guardLock > 0) { if (--f.guardLock === 0) f.guard = 40; } else if (f.st !== 'block' && f.guard < 40) f.guard = Math.min(40, f.guard + 0.12);
  if (f.pad > 0) f.pad--; if (f.fury > 0) f.fury--;
  if (f.ice > 0 && (--f.ice === 0 || f.st !== 'stun')) { f.ice = 0; w.ev.push({ k: 'thaw', v: f.id, hit: false }); }
  if (f.ult > 0) { f.ult--; f.meter = (f.ult / AWAKEN_T) * 100; if (f.ult === 0) calm(f); }
  if (++f.calm > 420 && alive(f) && f.hp > 0 && f.y > -5 && f.hp < K.hp) f.hp = Math.min(K.hp, f.hp + 0.05);
  if (i.skill === 7) f.finB = 34; else if (f.finB > 0) f.finB--;
  if (i.atk) { f.buf = 1; f.bufT = 12; } else if (f.bufT > 0 && --f.bufT === 0) f.buf = 0;

  if (f.st === 'dead') { if (++f.t > (w.training ? 70 : U?.back ?? 170) && !w.over && !f.net) respawn(w, f); return; }
  if (f.st === 'spawn') { f.t++; f.vy -= 34 * DT; f.y += f.vy * DT; const g = floorAt(f.x, f.z); if (f.y <= g) { f.y = g; f.vy = 0; f.ground = true; f.inv = 70; set(f, 'land', 18); w.ev.push({ k: 'land', id: f.id, w: 1 }); } return; }
  if (f.fz > 0) { f.fz--; return; }
  f.t++; if (f.pay > 0) f.pay = f.hp > 0 && f.st !== 'fly' && f.st !== 'held' ? f.pay - 1 : 0;
  let mv = Math.hypot(i.mx, i.mz), mx = i.mx, mz = i.mz; if (mv > 1) { mx /= mv; mz /= mv; mv = 1; }
  const g0 = floorAt(f.x, f.z, f.y); let grav = g1, drag = 0;

  // break out of a combo
  if (i.dash && f.evade <= 0 && (f.st === 'stun' || f.st === 'fly') && f.hp > 0) { f.evade = EVADE_CD; f.inv = 40; f.vx = mx * 9; f.vz = mz * 9; f.vy = 6; hurt(f); f.juggle = 0; set(f, 'free'); f.ground = false; w.ev.push({ k: 'evade', id: f.id }); for (const o of w.f) if (o !== f && alive(o) && Math.hypot(o.x - f.x, o.z - f.z) < 3 && o.st !== 'held' && o.inv <= 0) { const d = Math.hypot(o.x - f.x, o.z - f.z) || 1; hurt(o); set(o, 'stun', 24); stagger(w, f, o, 24); o.vx = ((o.x - f.x) / d) * 9; o.vz = ((o.z - f.z) / d) * 9; } return; }

  // ---- decisions
  const prey = f.finB > 0 && canAct(f) ? finishable(w, f) ?? finishable(w, f, i.aim) : null;
  if (prey) { f.finB = 0; startFinish(w, f, prey); }
  else if (canAct(f)) {
    if (i.skill === 5 && i.block && f.meter >= 100 && f.ult <= 0 && f.ground) { f.meter = 0; startSkill(w, f, SECRET[f.char], 4, i); }
    else if (i.skill === 5 && f.meter >= 100 && f.ult <= 0) { f.ult = AWAKEN_T; f.superUsed = false; f.cds = [0, 0, 0, 0]; f.inv = 54; f.hp = Math.min(K.hp, f.hp + 20); f.vx = f.vz = 0; set(f, 'awaken', 52); w.ev.push({ k: 'awaken', id: f.id }); }
    else if (i.skill === 5 && f.ult > 0 && !f.superUsed && f.ground) { f.superUsed = true; w.ev.push({ k: 'super', id: f.id }); startSkill(w, f, K.super, 4, i); }
    else if (i.skill >= 1 && i.skill <= 4 && f.cds[i.skill - 1] <= 0) { const s = skillsOf(f)[i.skill - 1]; f.cds[i.skill - 1] = s.cd; f.last = i.skill - 1; startSkill(w, f, s, i.skill - 1, i); }
    else if (i.skill === 6 && f.leak && f.leak.cd <= 0) { f.leak.cd = f.leak.s.cd; startSkill(w, f, f.leak.s, 5, i); }
    else if (i.dash && f.st !== 'dash') dash(w, f, i, mx, mz, mv);
    else if (f.buf && f.pay > 0) { f.buf = 0; f.pay = 0; startSkill(w, f, PAYBACK, 5, i); }
    else if (f.buf && f.m1Cd <= 0) { f.buf = 0; startM1(w, f, i); }
    else if (i.block && f.ground && f.guardLock <= 0) { if (f.st !== 'block') set(f, 'block'); }
    else if (f.st === 'block') set(f, 'free');
    if (i.jump && f.st !== 'skill' && f.st !== 'awaken' && f.st !== 'm1') { if (f.ground) { f.vy = 11.2; f.ground = false; f.airJ = 1; set(f, 'free'); w.ev.push({ k: 'jump', id: f.id, air: false }); } else if (f.airJ > 0) { f.airJ = 0; f.vy = 10; set(f, 'free'); if (mv > 0.2) { f.vx = mx * K.run; f.vz = mz * K.run; } w.ev.push({ k: 'jump', id: f.id, air: true }); } }
  }

  // ---- what each state does
  switch (f.st) {
    case 'free': case 'land': case 'block': {
      const fwd = mv > 0.75 && f.st === 'free' && f.ground; f.sprint = fwd ? f.sprint + 1 : f.ground ? 0 : f.sprint;
      const top = (f.st === 'block' ? 2 : f.st === 'land' ? 2.5 : f.sprint > 34 ? K.sprint : K.run) * (f.ult > 0 ? 1.12 : 1) * (f.fury > 0 ? 1.12 : 1) * (A?.speed ? 1.75 : 1) * (U?.speed ?? 1), k = f.ground ? 0.2 : A?.fly ? 0.12 : 0.055;
      if (f.pad > 0 && !f.ground) { if (!f.bot) { f.vx += mx * 0.05; f.vz += mz * 0.05; } } else if (f.ground || mv > 0.05) { f.vx += (mx * top - f.vx) * k; f.vz += (mz * top - f.vz) * k; }
      if (f.st === 'block') { const t = pick(w, f, i.aim, 6, 1.6); f.yaw += wrapA((t ? Math.atan2(t.x - f.x, t.z - f.z) : i.aim) - f.yaw) * 0.25; } else if (mv > 0.15) f.yaw += wrapA(Math.atan2(mx, mz) - f.yaw) * 0.24;
      if (f.st === 'land' && f.t >= f.dur) set(f, 'free'); if (f.ground) f.juggle = 0; break;
    }
    case 'dash': { const u = f.t / f.dur, sp = f.rush ? 17 * (1 - 0.45 * u) : 13.5 * (1 - 0.75 * u); f.vx = f.dashDir[0] * sp; f.vz = f.dashDir[1] * sp; f.vy = Math.max(f.vy, -1); grav = 8;
      if (f.rush) { f.yaw = Math.atan2(f.dashDir[0], f.dashDir[1]); volume(w, f, { at: 0, fwd: 0.6, r: 0.8, dmg: 5, stun: 30, kb: 6, up: 0, w: 0.5 }, 'rush'); if (f.hitSet.size && [...f.hitSet.keys()].some((n) => n < 1000)) { f.vx *= 0.25; f.vz *= 0.25; f.m1T = 40; f.m1 = 0; set(f, 'free'); } }
      if (f.t >= f.dur) set(f, 'free'); break; }
    case 'm1': {
      const d = K.m1[f.m1], t = f.tgt >= 0 ? w.f[f.tgt] : null; if (t && alive(t) && f.t < d.S) face(f, t.x, t.z, 0.35);
      const gap = t && alive(t) ? Math.hypot(t.x - f.x, t.z - f.z) : 9, go = f.t <= d.S + 1 ? d.step * (gap < 1.05 ? 0 : gap > 2.4 ? 1.7 : 1.1) : 0; if (f.pad <= 0 || f.ground) { f.vx = Math.sin(f.yaw) * go + (f.t <= d.S ? 0 : f.vx * 0.8); f.vz = Math.cos(f.yaw) * go + (f.t <= d.S ? 0 : f.vz * 0.8); }
      if (!f.ground && f.pad <= 0 && gap < 4.5) { f.vy = Math.max(f.vy, f.t < d.S ? 0.6 : f.vy); grav = f.t < d.S + d.A + 8 ? 9 : G; }
      if (f.t >= d.S && f.t < d.S + d.A) { const fin = f.m1 === 3, base = { at: 0, fwd: 1.05, r: d.r, dmg: d.dmg, stun: 32, kb: 2.6, up: 0, w: 0.12 + f.m1 * 0.14 };
        volume(w, f, !fin ? base : f.fin === 'upper' ? { ...base, kb: 1.8, up: 13, w: 0.95 } : f.fin === 'slam' ? { ...base, kb: 2, up: 0, w: 1.1, otg: true } : { ...base, kb: 13, up: 5, w: 0.95 }, fin && f.fin === 'slam' ? 'slam' : 'm1'); }
      if (f.t >= d.S + d.A + 3 && f.m1 < 3 && f.buf) { f.buf = 0; f.m1++; f.m1T = 30; startM1(w, f, i); break; }
      if (f.t >= f.dur) { if (f.m1 >= 3) { f.m1 = 0; f.m1T = 0; f.m1Cd = 26; } else { f.m1++; f.m1T = 26; } set(f, 'free'); } break;
    }
    case 'skill': stepSkill(w, f); grav = f.leapTo ? 0 : G; if (!f.leapTo && f.ground) drag = 0.16; break;
    case 'grab': stepGrab(w, f); break;
    case 'awaken': f.vx = f.vz = 0; if (f.t === 24) for (const o of w.f) if (o !== f && Math.hypot(o.x - f.x, o.z - f.z) < 4.2 && Math.abs(o.y - f.y) < 2) strike(w, f, o, o.x - f.x, o.z - f.z, { dmg: 6, stun: 30, kb: 9, up: 5, w: 1, brk: true, src: 'awaken' }); if (f.t >= f.dur) set(f, 'free'); break;
    case 'stun': drag = 0.13; if (f.t >= f.dur) set(f, 'free'); break;
    case 'held': { const a = w.f[f.heldBy]; if (!a || a.st !== 'grab' || a.grabId !== f.id) { f.heldBy = -1; f.vy = 2; set(f, 'stun', 14); } return; }
    case 'fly': grav = 24; break;
    case 'down': drag = 0.1; if (f.hp <= 0) { if (f.t > 34) { set(f, 'dead'); } } else if (f.t > 30) { f.inv = 26; set(f, 'rise', 26); } break;
    case 'rise': drag = 0.2; if (f.t >= f.dur) { f.juggle = 0; set(f, 'free'); } break;
  }
  if (drag) { f.vx *= 1 - drag; f.vz *= 1 - drag; }
  if ((f.st as St) === 'dead') return;

  if (A?.fly && (f.st === 'free' || f.st === 'm1' || f.st === 'block')) { if (i.jumpHeld && f.y < 14) { f.vy = Math.min(9, f.vy + 1.6); f.ground = false; } else if (!f.ground) { f.vy = Math.max(f.vy, -3.2); } f.airJ = 1; }
  // ---- move and collide
  if (f.leapTo === null) f.vy -= grav * DT;
  const sp = Math.hypot(f.vx, f.vz); f.x += f.vx * DT; f.z += f.vz * DT; f.y += f.vy * DT;
  const n = collide(f, R);
  if (n) {
    const into = -(f.vx * n[0] + f.vz * n[1]);
    if (into > 0) {
      const t = touched as Solid | null, hp = t?.wall !== undefined && f.st === 'fly' && into > 7.5 ? (w.walls[t.wall] -= into > 15 ? 2 : 1) : 9;
      if (hp < 9) w.ev.push({ k: 'wallhit', n: t!.wall!, x: f.x - n[0] * R, y: f.y + 0.4, z: f.z - n[1] * R, dx: -n[0], dz: -n[1], gone: hp <= 0 });
      if (hp <= 0) { w.live = live = live.filter((s) => s !== t); f.fz = 6; f.vx *= 0.8; f.vz *= 0.8; f.vy = Math.max(f.vy, 3.5); if (f.hp > 0) f.hp = Math.max(1, f.hp - 5); } // straight through
      else if (f.st === 'fly' && into > 7.5) { w.ev.push({ k: 'wall', v: f.id, x: f.x - n[0] * R, y: f.y + 1, z: f.z - n[1] * R, w: clamp(into / 14, 0.5, 1.4) }); if (f.hp > 0) { f.hp = Math.max(1, f.hp - 5); f.fz = 7; } f.vx = n[0] * 2.4; f.vz = n[1] * 2.4; f.vy = Math.max(f.vy * 0.3, 2.5); }
      else { f.vx += n[0] * into; f.vz += n[1] * into; }
    }
  }
  for (const p of w.props) {
    if (p.dead > 0 || f.y > p.y + PROP[p.k].h - 0.2 || f.y < p.y - 1) continue; const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz) || 1, m = R * 0.8 + PROP[p.k].r; if (d >= m) continue;
    const by = f.lastHitT > 0 && f.lastHit >= 0 ? w.f[f.lastHit] : null;
    if (f.st === 'fly' && sp > 6 && breakProp(w, p, 60, f.vx, f.vz, by)) { if (f.st === 'fly') { f.vx *= 0.75; f.vz *= 0.75; if (f.hp > 0) f.hp = Math.max(1, f.hp - 3); } continue; }
    if (f.st === 'grab' && breakProp(w, p, 60, f.vx, f.vz, f)) continue;
    f.x = p.x + (dx / d) * m; f.z = p.z + (dz / d) * m;
  }
  let g = floorAt(f.x, f.z, Math.max(f.y, f.ground ? f.y + 0.3 : f.y)); for (const p of w.props) if (p.dead <= 0) { const top = p.y + PROP[p.k].h; if (top > g && f.y >= top - 0.35 && Math.hypot(f.x - p.x, f.z - p.z) < PROP[p.k].r + 0.15) g = top; }
  if (f.ground && f.vy <= 0 && f.y > g && f.y - g < 0.32 && f.st !== 'fly') f.y = g; // stay on slopes and small steps
  if (f.y <= g && (f.vy <= 0 || f.y < g)) {
    const vy = f.vy; f.y = g; const was = f.ground; f.ground = true; f.vy = 0; if (!was) f.airJ = 1;
    if (f.st === 'fly') {
      if (vy < -13 && !f.bounced) { f.bounced = true; f.vy = 6; f.ground = false; f.vx *= 0.5; f.vz *= 0.5; w.ev.push({ k: 'crater', x: f.x, y: g, z: f.z, r: 1.7, char: -1, w: clamp(-vy / 22, 0.5, 1) }); if (f.hp > 0) f.hp = Math.max(1, f.hp - 3); }
      else { f.vx *= 0.55; f.vz *= 0.55; w.ev.push({ k: 'land', id: f.id, w: 0.8 }); set(f, 'down'); }
    } else if (!was && f.st === 'free' && vy < -7) { set(f, 'land', vy < -14 ? 14 : 5); w.ev.push({ k: 'land', id: f.id, w: clamp(-vy / 24, 0.15, 0.9) }); }
  } else if (f.y > g + 0.05) f.ground = false;
  for (const q of MAP.pads) if (f.pad <= 0 && Math.abs(f.y - q.y) < 0.5 && f.vy <= 0.01 && Math.hypot(f.x - q.x, f.z - q.z) < q.r && (f.ground || f.st === 'fly') && f.st !== 'skill' && f.st !== 'grab' && f.st !== 'awaken') {
    const dy = q.to[2] - q.y, T = (q.vy + Math.sqrt(q.vy * q.vy - 60 * dy)) / 30; f.ground = false; f.y = q.y + 0.05; f.vy = q.vy; f.pad = Math.ceil(T * 60) + 4; w.ev.push({ k: 'launch', id: f.id, x: q.x, y: q.y, z: q.z });
    if (f.st === 'fly' || f.st === 'down' || f.st === 'stun') { if (f.hp > 0) set(f, 'fly'); } else { f.vx = (q.to[0] - f.x) / T; f.vz = (q.to[1] - f.z) / T; f.yaw = Math.atan2(f.vx, f.vz); f.airJ = 1; set(f, 'free'); }
  }
  if (MAP.tow && f.y < BALLAST + 0.1) { f.y = BALLAST + 0.1; f.vy = 0; f.vx = -MAP.tow * 1.02; f.vz *= 0.94; if (f.hp > 0 && !f.net) { f.hp = 0; hurt(f); set(f, 'fly'); ko(w, f, null, true); } if (f.x < -62) { f.vx = f.vz = 0; set(f, 'dead'); } } // the ground takes them
  if (f.y < -9 && f.hp > 0 && !f.net) { f.hp = 0; ko(w, f, null, true); }
  if (f.y < -34) { f.vx = f.vz = 0; set(f, 'dead'); }
}

function dash(w: World, f: BF, i: Inp, mx: number, mz: number, mv: number) {
  let dx = Math.sin(i.aim), dz = Math.cos(i.aim); if (mv > 0.2) { dx = mx / mv; dz = mz / mv; }
  const rush = dx * Math.sin(i.aim) + dz * Math.cos(i.aim) > 0.6; if (rush ? f.rushCd > 0 : f.dashCd > 0) return;
  if (rush) { f.rushCd = 260; const t = pick(w, f, Math.atan2(dx, dz), 7, 0.7); if (t) { const d = Math.hypot(t.x - f.x, t.z - f.z) || 1; dx = (t.x - f.x) / d; dz = (t.z - f.z) / d; } } else { f.dashCd = 120; f.inv = Math.max(f.inv, 9); }
  f.dashDir = [dx, dz]; f.rush = rush; f.hitSet.clear(); set(f, 'dash', rush ? 21 : 15); w.ev.push({ k: 'dash', id: f.id, dx, dz, rush });
}

/** The awakening is over: the usual four moves come back, and none of them is far away. */
function calm(f: BF) { f.cds = f.cds.map((c) => Math.min(c, 90)) as BF['cds']; }
function stepSkill(w: World, f: BF) {
  const s = f.skill; if (!s) { set(f, 'free'); return; }
  const t = f.t, T = f.tgt >= 0 && alive(w.f[f.tgt]) ? w.f[f.tgt] : null, sn = () => Math.sin(f.yaw), cs = () => Math.cos(f.yaw);
  if (s.inv && t === s.inv[0]) f.inv = s.inv[1] - s.inv[0];
  const first = Math.min(...(s.hits ?? []).map((x) => x.at), ...(s.shots ?? []).map((x) => x.at), ...(s.blasts ?? []).map((x) => x.at), 99);
  if (T && t < first && !s.leap && !s.blink) face(f, T.x, T.z, 0.22);
  for (const [a, b, v] of s.go ?? []) if (t >= a && t <= b) { if (T && s.id === 'flurry') face(f, T.x, T.z, 0.2); const close = T && s.id === 'flurry' && Math.hypot(T.x - f.x, T.z - f.z) < 1.1; f.vx = sn() * (close ? 0 : v); f.vz = cs() * (close ? 0 : v); }
  if (s.blink) {
    if (t === s.blink.b) {
      const x0 = f.x, y0 = f.y, z0 = f.z;
      if (s.blink.how === 'under') { if (T && Math.hypot(T.x - f.x, T.z - f.z) < s.range + 2) { f.x = T.x - Math.sin(f.yaw) * 0.35; f.z = T.z - Math.cos(f.yaw) * 0.35; f.y = floorAt(T.x, T.z, T.y); if (f.y < -5) { f.x = x0; f.y = y0; f.z = z0; } } }
      else { const d = T ? clamp(Math.hypot(T.x - f.x, T.z - f.z) + 2.2, 3, 9) : 7; if (T) face(f, T.x, T.z); let k = d; while (k > 0 && (floorAt(f.x + sn() * k, f.z + cs() * k, f.y) < f.y - 3 || live.some((o) => o.h > f.y + 0.4 && solidHit(o, f.x + sn() * k, f.z + cs() * k, R)))) k -= 0.5; f.x += sn() * k; f.z += cs() * k; }
      collide(f, R); w.ev.push({ k: 'blink', id: f.id, x0, y0, z0, how: s.blink.how });
    }
    if (t < s.blink.b) { f.vx *= 0.6; f.vz *= 0.6; }
  }
  if (s.leap) {
    const L = s.leap;
    if (t === L.at) { const d = T ? Math.min(Math.hypot(T.x - f.x, T.z - f.z), s.range + 1.5) : s.range * 0.6; let x = f.x + sn() * d, z = f.z + cs() * d; for (let k = d; k > 0 && !firm(x, z); k -= 0.4) { x = f.x + sn() * k; z = f.z + cs() * k; } if (!firm(x, z)) { x = f.x; z = f.z; } f.leapTo = [x, z]; f.hx = f.x; f.hz = f.z; f.hw = f.y; f.ground = false; w.ev.push({ k: 'jump', id: f.id, air: false }); }
    if (f.leapTo && t > L.at) {
      const u = clamp((t - L.at) / L.air, 0, 1); if (T && u < 0.55) { const x = f.leapTo[0] + clamp(T.x - f.leapTo[0], -0.09, 0.09), z = f.leapTo[1] + clamp(T.z - f.leapTo[1], -0.09, 0.09); if (firm(x, z)) f.leapTo = [x, z]; }
      const [lx, lz] = f.leapTo, ty = floorAt(lx, lz, 9), a = u * u * (3 - 2 * u), x = f.hx + (lx - f.hx) * a, z = f.hz + (lz - f.hz) * a; f.x = x; f.z = z; f.vx = f.vy = f.vz = 0;
      f.y = f.hw + (ty - f.hw) * u + L.h * (u < 0.6 ? Math.sin((u / 0.6) * Math.PI / 2) : Math.cos(((u - 0.6) / 0.4) * Math.PI / 2) ** 0.7);
      if (u >= 1) { f.y = ty; f.leapTo = null; f.ground = true; f.hitSet.clear(); const l = s.land!; volume(w, f, l.up < 0 ? { ...l, up: 0 } : l, l.up < 0 ? 'slam' : s.id); w.ev.push({ k: 'crater', x: f.x + sn() * l.fwd, y: f.y, z: f.z + cs() * l.fwd, r: l.r * 0.72, char: f.char, w: l.w }); }
    }
  }
  for (const h of s.hits ?? []) { if (t === h.at && (s.hits!.indexOf(h) > 0)) f.hitSet.clear(); if (t >= h.at && t <= (h.to ?? h.at + 2)) { volume(w, f, h, s.id); if ((f.st as St) !== 'skill') return; } }
  for (const h of s.shots ?? []) if (t === h.at) { const a = f.yaw + (h.yaw ?? 0), b: Ball = { id: w.nid++, own: f.id, x: f.x + Math.sin(a) * 0.9, y: f.y + 1.25, z: f.z + Math.cos(a) * 0.9, vx: Math.sin(a) * h.speed, vz: Math.cos(a) * h.speed, t: 0, d: h, hit: new Set() }; w.balls.push(b); w.ev.push({ k: 'shot', b }); }
  for (const b of s.blasts ?? []) if (t === b.at) { const side = b.side ?? 0; let x = f.x + sn() * b.fwd + cs() * side, z = f.z + cs() * b.fwd - sn() * side; if (b.seek) { const c = w.f.filter((o) => o !== f && alive(o) && o.st !== 'down' && Math.hypot(o.x - f.x, o.z - f.z) < s.range); if (c.length) { const o = c[Math.floor(rnd(w) * c.length)]; x = o.x; z = o.z; } } const y = floorAt(x, z, f.y + 1); if (y > -5) w.blasts.push({ t: b.seek ? 12 : 0, x, y, z, own: f.id, b }); }
  if (t >= f.dur) { f.skill = null; if (f.slot === 4) f.ult = 0, f.meter = 0, calm(f); set(f, 'free'); }
}
function stepGrab(w: World, f: BF) {
  const s = f.skill, gr = s?.grab, v = f.grabId >= 0 ? w.f[f.grabId] : null; if (!s || !gr) { set(f, 'free'); return; }
  f.vx = f.vz = 0; const sn = Math.sin(f.yaw), cs = Math.cos(f.yaw);
  if (gr.run && f.t > 8 && f.t < gr.rel) { const nx = f.x + sn * 1.4, nz = f.z + cs * 1.4; if (floorAt(nx, nz, f.y) < f.y - 2 || live.some((o) => o.h > f.y + 0.4 && solidHit(o, nx, nz, 0.3))) { if (f.t < gr.rel - 1) f.t = gr.rel - 1; } else { f.vx = sn * gr.run; f.vz = cs * gr.run; } }
  if (!v || v.st !== 'held' || v.heldBy !== f.id) { if (f.t < gr.rel) f.t = gr.rel + 1; } else if (f.t < gr.rel) {
    const p = gr.path; let i = 0; while (i < p.length - 2 && p[i + 1][0] <= f.t) i++; const a = p[i], b = p[i + 1], u = clamp((f.t - a[0]) / (b[0] - a[0]), 0, 1), fw = a[1] + (b[1] - a[1]) * u + (gr.fatal ? (f.gap - p[0][1]) * clamp(1 - f.t / 9, 0, 1) : 0), up = a[2] + (b[2] - a[2]) * u;
    v.x = f.x + sn * fw + f.vx * DT; v.z = f.z + cs * fw + f.vz * DT; v.y = f.y + up; v.vx = v.vy = v.vz = 0; v.yaw = f.yaw + Math.PI; v.t = f.t; if (up > -0.5) collide(v, R * 0.6); if (s.id === 'fin7' && f.t === 34) { v.ice = gr.rel + 20; w.ev.push({ k: 'freeze', v: v.id }); }
    if (gr.tick && f.t % gr.tick[0] === 0) { v.hp = Math.max(1, v.hp - gr.tick[1]); w.ev.push({ k: 'hit', a: f.id, v: v.id, x: v.x, y: v.y + 0.6, z: v.z, dx: sn, dz: cs, up: 0, w: 0.15, dmg: gr.tick[1], combo: f.combo, src: s.id }); }
  } else if (f.t === gr.rel) { if (gr.fatal) { v.hp = 1; f.meter = Math.min(100, f.meter + 20); } v.heldBy = -1; set(v, 'stun', 5); v.inv = 0; const sg = gr.kb < 0 ? -1 : 1; strike(w, f, v, sn * sg, cs * sg, { dmg: gr.dmg, stun: 36, kb: Math.max(9, Math.abs(gr.kb)), up: gr.up, w: 1.3, brk: true, leech: gr.leech, ...(gr.ice ? { ice: true, stun: gr.ice } : {}), src: s.id }); w.ev.push({ k: 'release', a: f.id, v: v.id });
    if (gr.chain) { f.hitSet.clear(); f.hitSet.set(v.id, f.t); arcTo(w, f, v, { dmg: gr.dmg, stun: 30, kb: 5, up: 4, w: 0.8, chain: gr.chain, src: s.id }, s.id); } if (gr.boom) boom(w, v.x, v.y + 0.9, v.z, gr.boom, f, { dmg: 8, stun: 30, kb: 9, up: 8, w: 1, brk: true, src: 'boom' }, false); if (gr.back) w.ev.push({ k: 'crater', x: v.x, y: v.y, z: v.z, r: 1.9, char: f.char, w: 0.9 }); }
  if (f.t >= f.dur) { f.skill = null; f.grabId = -1; set(f, 'free'); }
}
function respawn(w: World, f: BF) {
  const SPAWNS = MAP.spawns; let b = SPAWNS[0], bd = -1; for (const s of SPAWNS) { const d = Math.min(...w.f.filter((o) => o !== f && alive(o)).map((o) => Math.hypot(o.x - s[0], o.z - s[1])), 30) + rnd(w) * 4; if (d > bd) { bd = d; b = s; } }
  f.x = b[0]; f.z = b[1]; f.y = MAP.drop; f.vx = f.vz = 0; f.vy = -9; f.yaw = homeYaw(b[0], b[1]); f.pad = f.fury = 0; f.hp = kit(f).hp; f.guard = 40; f.guardLock = 0; f.ult = 0; f.combo = 0; f.lastHit = -1; f.lastHitT = 0; f.juggle = 0; f.ground = false; f.evade = Math.min(f.evade, 300); hurt(f); set(f, 'spawn'); w.ev.push({ k: 'spawn', id: f.id });
}

// ------------------------------------------------------------------ world tick
export function stepWorld(w: World, inputs: (Inp | null)[]): Ev[] {
  w.ev = []; w.tick++; useMap(w.map); live = w.live; const gate = w.hazards ? hazardAt(w.tick) : null; if (gate?.body) live = [...w.live, gate.body];
  if (w.over) w.over++; else if (!w.training && !w.endless && --w.left <= 0) finish(w, ranking(w)[0].id);
  for (const f of w.f) stepFighter(w, f, w.over > 1 ? idle(f.yaw) : (f.adm?.auto ? autoFight(w, f, inputs[f.id] ?? idle(f.yaw)) : inputs[f.id] ?? (f.bot ? think(w, f) : idle(f.yaw))));
  if (w.storm && w.tick % 7 === 0) { w.storm--; const own = w.f.find((f) => f.adm), T = w.f.filter((o) => o !== own && alive(o) && o.hp > 0); if (own && T.length) { const o = T[Math.floor(rnd(w) * T.length)]; bomb(w, own, o.x + (rnd(w) - 0.5) * 3, o.z + (rnd(w) - 0.5) * 3, 'fire', 24, 2.1, 8); } }
  if (!w.over) { if (w.rules?.drops !== 0) supplies(w); if (w.hazards) { if (MAP.hazard.kind === 'crane') crane(w); else pass(w); } if (!w.training && w.left === 3600) w.ev.push({ k: 'last' }); }
  // bodies do not overlap
  for (let a = 0; a < w.f.length; a++) for (let b = a + 1; b < w.f.length; b++) { const p = w.f[a], q = w.f[b]; if (!alive(p) || !alive(q) || p.st === 'held' || q.st === 'held' || p.st === 'down' || q.st === 'down' || p.st === 'fly' || q.st === 'fly' || p.leapTo || q.leapTo || Math.abs(p.y - q.y) > 1.5) continue; const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.01, m = 0.78; if (d < m) { const k = (m - d) / 2 / d; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k; collide(p, R); collide(q, R); } }
  for (let n = w.balls.length - 1; n >= 0; n--) {
    const b = w.balls[n];
    if (b.d.draw) for (const f of w.f) { const dx = b.x - f.x, dz = b.z - f.z, l = Math.hypot(dx, dz); if (f.id === b.own || !alive(f) || f.inv > 0 || f.adm?.god || f.st === 'held' || l > b.d.draw || l < 0.35 || Math.abs(f.y - b.y) > 3) continue; const k = (0.062 * (1 - l / (b.d.draw + 1.5))) / Math.sqrt(kit(f).weight); f.x += (dx / l) * Math.min(l, k * 1.7); f.z += (dz / l) * Math.min(l, k * 1.7); if (f.ground) collide(f, R); }
    b.t++; b.x += b.vx * DT; b.z += b.vz * DT; let end = b.t > b.d.life; const o = w.f[b.own];
    if (!end && live.some((s) => s.h > b.y && (s.b ?? 0) - 0.3 < b.y && solidHit(s, b.x, b.z, b.d.r * 0.5))) end = true;
    for (const p of w.props) if (!end && p.dead <= 0 && b.y < p.y + PROP[p.k].h + 0.3 && b.y > p.y && Math.hypot(p.x - b.x, p.z - b.z) < PROP[p.k].r + b.d.r) { breakProp(w, p, b.d.dmg * 2, b.vx, b.vz, o); if (!b.d.every) end = true; }
    if (b.d.every && b.t % b.d.every === 0) b.hit.clear();
    for (const f of w.f) if (!end && f !== o && !b.hit.has(f.id) && alive(f) && Math.hypot(f.x - b.x, f.z - b.z) < b.d.r + R + (b.d.kind === 'edge' && whole(o) ? REACH : 0) && b.y > f.y - 0.1 && b.y < f.y + H + 0.2) { b.hit.add(f.id); if (b.d.boom) end = true; else if (strike(w, o, f, b.vx, b.vz, { ...b.d, w: b.d.kind === 'edge' ? 0.7 : 0.4, src: 'shot' })) { end = !b.d.every; if (b.d.chain) { f.fz = 2; o.hitSet.clear(); o.hitSet.set(f.id, o.t); arcTo(w, o, f, { ...b.d, w: 0.6, src: 'shot' }, 'shot'); } } }
    if (end) { w.balls.splice(n, 1); w.ev.push({ k: 'shotend', b }); if (b.d.boom) boom(w, b.x, b.y, b.z, b.d.boom, o, { ...b.d, w: 0.9, src: 'shot' }, false); }
  }
  for (let n = w.blasts.length - 1; n >= 0; n--) { const s = w.blasts[n]; if (s.t-- > 0) continue; w.blasts.splice(n, 1); w.ev.push({ k: 'blast', x: s.x, y: s.y, z: s.z, b: s.b, id: s.own }); const o = w.f[s.own]; for (const f of w.f) if (f !== o && Math.hypot(f.x - s.x, f.z - s.z) < s.b.r + R && Math.abs(f.y - s.y) < 2.6) strike(w, o, f, f.x - o.x, f.z - o.z, { ...s.b, w: 0.85, src: 'blast' }); for (const p of w.props) if (p.dead <= 0 && Math.hypot(p.x - s.x, p.z - s.z) < s.b.r + 0.3 && Math.abs(p.y - s.y) < 1.5) breakProp(w, p, 26, p.x - o.x, p.z - o.z, o); }
  for (const p of w.props) if (p.dead > 0 && --p.dead === 0) { if (w.f.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 1.6)) p.dead = 60; else p.hp = PROP[p.k].hp; }
  return w.ev;
}

/** One supply drop at a time, twice as often in the last minute. */
function supplies(w: World) {
  if (--w.nextItem <= 0) {
    if (!MAP.spots.length) { w.nextItem = 1e9; return; } w.nextItem = w.left < 3600 && !w.training ? 330 : 660; const SPOTS = MAP.spots, free = SPOTS.map((_, i) => i).filter((i) => !w.items.some((q) => q.spot === i));
    if (w.items.length < 3 && free.length) { const spot = free[Math.floor(rnd(w) * free.length)], s = SPOTS[spot], k: ItemKind = s.centre && rnd(w) < 0.7 ? 'fury' : rnd(w) < 0.5 ? 'heal' : 'charge', i: Item = { id: w.nid++, k, x: s.x, y: floorAt(s.x, s.z), z: s.z, t: 0, spot }; w.items.push(i); w.ev.push({ k: 'item', i }); }
  }
  for (let n = w.items.length - 1; n >= 0; n--) {
    const i = w.items[n]; if (++i.t > 1500) { w.items.splice(n, 1); w.ev.push({ k: 'itemgone', i }); continue; } if (i.t < DROP) continue;
    const f = w.f.find((o) => alive(o) && o.hp > 0 && !o.net && o.st !== 'held' && o.st !== 'fly' && o.st !== 'down' && Math.abs(o.y - i.y) < 1.4 && Math.hypot(o.x - i.x, o.z - i.z) < 1); if (!f) continue;
    if (i.k === 'heal') f.hp = Math.min(kit(f).hp, f.hp + 40); else if (i.k === 'fury') f.fury = 600; else if (f.ult > 0) f.cds = [0, 0, 0, 0]; else f.meter = Math.min(100, f.meter + 50);
    w.items.splice(n, 1); w.ev.push({ k: 'pickup', i, id: f.id });
  }
}
/** Ticks a crate takes to come down. */
export const DROP = 50;
/** Where the wrecking ball is at a given tick. It rests to one side, sounds a horn, crosses three times and rests on the other. */
export function craneAt(tick: number, on = true): { x: number; y: number; z: number; th: number; v: number; warn: boolean; live: boolean } {
  const c = CRANE, u = tick % c.every, n = Math.floor(tick / c.every), t0 = c.every - c.half * c.passes, side = n % 2 ? 1 : -1; let th = side * c.rest, v = 0; const go = on && u >= t0;
  if (go) { const a = ((u - t0) / c.half) * Math.PI; th = side * c.rest * Math.cos(a); v = (-side * c.rest * Math.sin(a) * Math.PI * 60 * c.len) / c.half; }
  return { x: c.x + Math.sin(th) * c.len, y: c.y - Math.cos(th) * c.len, z: c.z, th, v, warn: on && u >= t0 - c.warn && !go, live: go };
}
function crane(w: World) {
  const b = craneAt(w.tick); if (w.tick % CRANE.every === CRANE.every - CRANE.half * CRANE.passes - CRANE.warn) w.ev.push({ k: 'horn' }); if (!b.live) return;
  for (const f of w.f) { if (!alive(f) || (w.craneHit.get(f.id) ?? -99) > w.tick - 45) continue; const dy = clamp(b.y, f.y, f.y + H) - b.y; if (Math.hypot(f.x - b.x, f.z - b.z, dy) > CRANE.r + R) continue; w.craneHit.set(f.id, w.tick); strike(w, null, f, Math.sign(b.v) || 1, (f.z - b.z) * 0.25, { dmg: 20, stun: 40, kb: 18, up: 9, w: 1.5, brk: true, otg: true, src: 'crane' }); }
}

/** The low bridge and the through train: where the front of it is, and whether to get out of the way. */
export function hazardAt(tick: number, on = true): { kind: ArenaMap['hazard']['kind']; warn: boolean; live: boolean; x: number; body?: Solid } {
  const H0 = MAP.hazard; if (H0.kind === 'none') return { kind: 'none', warn: false, live: false, x: 0 }; if (H0.kind === 'crane') { const c = craneAt(tick, on); return { kind: 'crane', warn: c.warn, live: c.live, x: c.x }; }
  const far = H0.kind === 'gantry' ? BRIDGE.from : TRAIN.from, sp = H0.kind === 'gantry' ? BRIDGE.speed : TRAIN.speed, span = H0.kind === 'gantry' ? far * 2 : far * 2 + TRAIN.len, go = Math.ceil((span / sp) * 60), u = (tick % H0.every) - (H0.every - go), live = on && u >= 0, x = far - (Math.max(0, u) / 60) * sp;
  const body: Solid | undefined = H0.kind === 'train' && live && x < STOP.x + 4 && x + TRAIN.len > -STOP.x - 4 ? { x0: x, x1: x + TRAIN.len, z0: -TRAIN.half, z1: TRAIN.half, h: TRAIN.top, b: STOP.bed, mat: 'metal' } : undefined;
  return { kind: H0.kind, warn: on && u < 0 && u >= -H0.warn, live, x, body };
}
function pass(w: World) {
  const h = hazardAt(w.tick); if (h.warn && !hazardAt(w.tick - 1).warn) w.ev.push({ k: 'horn' }); if (!h.live) return;
  for (const f of w.f) { if (!alive(f) || (w.craneHit.get(f.id) ?? -99) > w.tick - 45) continue;
    if (h.kind === 'gantry') { if (f.y + H * (f.st === 'down' ? 0.3 : 0.94) < BRIDGE.under || f.y > BRIDGE.under + 2.4 || f.x < h.x - BRIDGE.w - R || f.x > h.x + 2.6) continue; w.craneHit.set(f.id, w.tick); strike(w, null, f, -1, (rnd(w) - 0.5) * 0.3, { dmg: 26, stun: 44, kb: 17, up: 3, w: 1.5, brk: true, otg: true, src: 'crane' }); }
    else { if (!h.body || Math.abs(f.z) > TRAIN.half + R || f.y > TRAIN.top - 0.4 || f.x < h.x - R || f.x > h.x + TRAIN.len) continue; w.craneHit.set(f.id, w.tick); const s = Math.sign(f.z) || 1; if (strike(w, null, f, -0.8, s, { dmg: 38, stun: 44, kb: 15, up: 10, w: 1.5, brk: true, otg: true, src: 'crane' })) { f.z = s * (STOP.pit + R); f.y = Math.max(f.y, 0.15); } } } // thrown clear, onto the platform
}

// ------------------------------------------------------------------ admin
const bomb = (w: World, own: BF, x: number, z: number, kind: Blast['kind'], dmg: number, r: number, up: number) => { const y = floorAt(x, z); if (y > -5) w.blasts.push({ t: 1, x, y, z, own: own.id, b: { at: 0, fwd: 0, r, dmg, stun: 44, kb: 6, up, kind } }); };
export type Act = 'smite' | 'launch' | 'freeze' | 'storm' | 'moon' | 'bring';
/** One press, everybody on the roof. */
export function adminAct(w: World, f: BF, a: Act) {
  if (!f.adm || w.over) return; const foes = w.f.filter((o) => o !== f && alive(o) && o.hp > 0);
  if (a === 'smite') for (const o of foes) { o.inv = 0; bomb(w, f, o.x, o.z, 'bolt', 60, 1.6, 11); }
  if (a === 'launch') for (const o of foes) { o.inv = 0; strike(w, null, o, o.x - f.x, o.z - f.z, { dmg: 5, stun: 30, kb: 3, up: 24, w: 1, brk: true, otg: true, src: 'admin' }); o.lastHit = f.id; o.lastHitT = 600; }
  if (a === 'freeze') for (const o of foes) o.fz = 300;
  if (a === 'storm') w.storm = (w.storm ?? 0) + 26;
  if (a === 'moon') w.moon = !w.moon;
  if (a === 'bring') foes.forEach((o, n) => { const k = (n / foes.length) * Math.PI * 2, x = f.x + Math.sin(k) * 2, z = f.z + Math.cos(k) * 2; if (floorAt(x, z, f.y + 1) < f.y - 3) return; hurt(o); o.heldBy = -1; o.x = x; o.z = z; o.y = Math.max(f.y, floorAt(x, z)) + 0.1; o.vx = o.vy = o.vz = 0; o.inv = 0; set(o, 'stun', 60); });
}
/** Who this fighter is up against right now: whoever they are trading hits with, else the closest. Sticks to `prev` so a camera on it does not flicker. */
export function foeOf(w: World, f: BF, prev = -1): BF | null {
  const auto = !!f.adm?.auto; let b: BF | null = null, bs = 1e9, near = 1e9;
  for (const o of w.f) {
    if (o === f || !alive(o) || o.y < f.y - 5) continue; const d = Math.hypot(o.x - f.x, o.z - f.z), dy = Math.abs(o.y - f.y); if (!auto && d > 9) continue; near = Math.min(near, d);
    const s = d + dy * 0.6 - (o.id === prev ? 1.6 : 0) - (o.lastHit === f.id && o.lastHitT > 480 ? 1.6 : 0) - (f.lastHit === o.id && f.lastHitT > 510 ? 1.2 : 0) + (o.st === 'down' && o.id !== prev ? 2 : 0); if (s < bs) { bs = s; b = o; }
  }
  const t = f.ai.tgt >= 0 ? w.f[f.ai.tgt] : null; return auto && near > 3.2 && t && t !== f && alive(t) && t.y > -5 ? t : b; // on the way to somebody: look where the walk is going
}
/**
 * A finisher roots both bodies for two seconds, so auto-fight saves it: never with somebody else close enough to
 * cut in, always for the knockout that wins, soon again for somebody dangerous, otherwise only now and then.
 */
export function worthFinishing(w: World, f: BF, v: BF) {
  for (const o of w.f) if (o !== f && o !== v && alive(o) && !o.peace && o.hp > 0 && o.st !== 'down' && o.st !== 'held' && o.st !== 'fly' && Math.hypot(o.x - v.x, o.z - v.z) < 4.5 && Math.abs(o.y - v.y) < 2) return false;
  if (!w.training && !w.endless && f.kills + 1 >= w.goal) return true;
  return w.tick - f.finT > (v.ult > 0 || v.streak >= 3 || (kit(v).might ?? 1) > 1.2 ? 420 : 1200);
}
/** Ticks until the next blow lands on `f`, and who it comes from; null when nothing is on its way. */
export function incoming(w: World, f: BF): { t: number; x: number; z: number } | null {
  let best: { t: number; x: number; z: number } | null = null; const take = (t: number, x: number, z: number) => { if (t >= 0 && t <= 20 && (!best || t < best.t)) best = { t, x, z }; };
  for (const o of w.f) {
    if (o === f || !alive(o) || o.hp <= 0 || Math.abs(o.y - f.y) > 2.4) continue; const dx = f.x - o.x, dz = f.z - o.z, d = Math.hypot(dx, dz), off = Math.abs(wrapA(Math.atan2(dx, dz) - o.yaw));
    if (o.st === 'm1') { const c = kit(o).m1[o.m1]; if (o.t <= c.S + c.A && off < 1.1 && d < 2.1 + c.r + (Math.max(0, c.S - o.t) / 60) * c.step * 1.7) take(Math.max(0, c.S - o.t), o.x, o.z); }
    else if (o.st === 'skill' && o.skill) {
      const s = o.skill, run = (t: number) => (s.go ?? []).reduce((n, [a, b, v]) => n + (Math.max(0, Math.min(t, b) - Math.max(o.t, a)) / 60) * v, 0);
      for (const h of s.hits ?? []) for (let t = h.at; t <= (h.to ?? h.at); t += h.every ?? 99) { const hits = h.radial ? d < h.r + h.fwd + 0.9 : off < 1 && d < h.fwd + h.r + (h.len ?? 0) + 0.8 + run(t); if (t >= o.t && hits) { take(t - o.t, o.x, o.z); break; } }
      if (s.leap && s.land && o.leapTo && Math.hypot(o.leapTo[0] - f.x, o.leapTo[1] - f.z) < s.land.r + 0.9) take(s.leap.at + s.leap.air - o.t, o.x, o.z);
      for (const b of s.blasts ?? []) { const q = b.side ?? 0, x = o.x + Math.sin(o.yaw) * b.fwd + Math.cos(o.yaw) * q, z = o.z + Math.cos(o.yaw) * b.fwd - Math.sin(o.yaw) * q; if (b.at >= o.t && !b.seek && Math.hypot(x - f.x, z - f.z) < b.r + 0.6) take(b.at - o.t, o.x, o.z); }
    }
  }
  for (const b of w.blasts) if (b.own !== f.id && b.t > 0 && Math.hypot(b.x - f.x, b.z - f.z) < b.b.r + 0.6) { const o = w.f[b.own]; take(b.t, o.x, o.z); }
  for (const q of w.balls) { if (q.own === f.id || q.hit.has(f.id) || q.y - f.y > 3 || f.y - q.y > 1.5) continue; for (let t = 0; t <= 12; t += 2) if (Math.hypot(q.x + (q.vx * t) / 60 - f.x, q.z + (q.vz * t) / 60 - f.z) < q.d.r + 0.7) { take(t, q.x, q.z); break; } }
  return best;
}
/** Auto-fight's guard: it goes up in the last few frames before a blow, which makes every block a perfect one. */
function parry(w: World, f: BF, i: Inp): Inp | null {
  if (!f.ground || f.guardLock > 0 || f.inv > 0) return null; const q = incoming(w, f);
  // a swing that would lose the race is dropped for the guard
  if (q && f.st === 'm1' && f.t < kit(f).m1[f.m1].S && q.t <= Math.min(5, kit(f).m1[f.m1].S - f.t)) set(f, 'free');
  if (!canAct(f)) return null;
  if (f.st === 'block' && (!q || f.t > 7)) { set(f, 'free'); if (!q) return null; } // let go, so the next one is fresh
  if (!q) return null; const aim = Math.atan2(q.x - f.x, q.z - f.z), up = q.t <= 5; if (!up && q.t > 14) return null;
  f.buf = 0; if (up) f.yaw = aim; return { ...i, mx: 0, mz: 0, aim, atk: false, skill: 0, jump: false, jumpHeld: false, dash: false, block: up };
}
/** Fights by itself: hunts when left alone, and swings at whoever is close while the player steers. */
function autoFight(w: World, f: BF, h: Inp): Inp {
  const busy = Math.hypot(h.mx, h.mz) > 0.15 || h.jump || h.jumpHeld || h.block || h.dash || h.skill > 0, lv = f.level; let i = h; if (!busy) { f.level = 2; i = think(w, f); f.level = lv; i.block = false; }
  if (!h.jump && !h.dash && !h.skill && !h.block) { const p = parry(w, f, i); if (p) return p; }
  if (!h.block && h.skill !== 7 && f.st !== 'grab') { // the right moment and somebody nearly done: walk up and finish them, and do not knock them away first
    let q: BF | null = null, qd = 7; for (const o of w.f) { const d = Math.hypot(o.x - f.x, o.z - f.z); if (o !== f && alive(o) && !mates(w, f, o) && o.hp > 0 && o.hp <= kit(o).hp * FIN_AT && !o.adm?.god && o.st !== 'held' && o.st !== 'grab' && Math.abs(o.y - f.y) < 0.9 && d < qd && worthFinishing(w, f, o)) { qd = d; q = o; } }
    if (q) { const a = Math.atan2(q.x - f.x, q.z - f.z); i = { ...i, aim: a, atk: false, skill: 0, dash: !busy && qd > 4.5 }; if (!busy) { i.jump = i.jumpHeld = false; const go = qd > 1.3 ? 1 : 0; i.mx = Math.sin(a) * go; i.mz = Math.cos(a) * go; } if (finishable(w, f, a) === q) i.skill = 7; return i; }
  }
  let t: BF | null = null, td = 1e9; for (const o of w.f) { if (o === f || !alive(o) || o.st === 'down' || Math.abs(o.y - f.y) > 1.7) continue; const d = Math.hypot(o.x - f.x, o.z - f.z); if (d < td) { td = d; t = o; } }
  if (!t || h.skill || h.block) return i; const reach = f.adm!.giant ? 3.6 : 2.5; if (td < reach || td < 8) i = { ...i, aim: Math.atan2(t.x - f.x, t.z - f.z) };
  if (td < reach) i.atk = true; if (canAct(f) && w.tick % 24 === 0) { if (f.meter >= 100 && td < 5 && f.ground && (f.ult <= 0 || w.tick % 240 === 0)) i.skill = 5; else { const c = [0, 1, 2, 3].filter((n) => f.cds[n] <= 0 && td < skillsOf(f)[n].range * 0.85); if (c.length) { i.skill = (c[Math.floor(rnd(w) * c.length)] + 1) as Inp['skill']; i.atk = false; } } }
  return i;
}

// ------------------------------------------------------------------ bots
type Walk = NonNullable<Link['walk']>;
/** How far along a bridge this body is (0..1), when it is on one. */
const onWalk = (f: BF, q: Walk) => { const dx = q.x1 - q.x0, dz = q.z1 - q.z0, l = Math.hypot(dx, dz), u = ((f.x - q.x0) * dx + (f.z - q.z0) * dz) / l, side = Math.abs((f.x - q.x0) * dz - (f.z - q.z0) * dx) / l; return u > 0 && u < l && side < 1.7 ? u / l : -1; };
const bridge = (f: BF) => { for (const l of MAP.links) if (l.walk && onWalk(f, l.walk) >= 0) return l; return null; };
/** Next point on the way to another zone: a bridge, or a fan when that is closer or the ball is swinging over the bridge. */
function route(w: World, f: BF, gx: number, gz: number): [number, number] | null {
  const to = zoneAt(gx, gz), on = bridge(f); if (on) return to === on.a ? on.walk!.a : to === on.b ? on.walk!.b : Math.hypot(gx - on.walk!.a[0], gz - on.walk!.a[1]) < Math.hypot(gx - on.walk!.b[0], gz - on.walk!.b[1]) ? on.walk!.a : on.walk!.b;
  const from = zoneAt(f.x, f.z); if (!MAP.links.length || from === to) return null;
  const c = craneAt(w.tick, w.hazards && MAP.hazard.kind === 'crane'); let best: [number, number] | null = null, bd = 1e9;
  for (const l of MAP.links) {
    if (l.pad !== undefined) { const q = MAP.pads[l.pad]; if (l.a !== from || (l.b !== to && MAP.hubs.length < 3)) continue; const d = Math.hypot(f.x - q.x, f.z - q.z); if (d < bd) { bd = d; best = [q.x, q.z]; } continue; }
    const q = l.walk!; if (l.a !== from && l.b !== from) continue; const fwd = l.a === from, e = fwd ? q.a : q.b, out = fwd ? q.b : q.a, d = Math.hypot(f.x - e[0], f.z - e[1]) + (c.live || c.warn ? 14 : 0); if (d < bd) { bd = d; best = Math.hypot(f.x - e[0], f.z - e[1]) < 1.3 ? out : e; }
  }
  return best;
}
/** level 0 easy .. 2 hard. Bots play by the same inputs and cooldowns as a person. */
function think(w: World, f: BF): Inp {
  if (f.pad > 0 && !f.ground && f.st === 'free') return idle(f.yaw); // ride the fan out
  const i = plan(w, f), drop = (x: number, z: number) => floorAt(x, z, f.y + 0.4) < f.y - 5, over = (x: number, z: number) => drop(x, z) || drop(x + 0.5, z) || drop(x - 0.5, z) || drop(x, z + 0.5) || drop(x, z - 0.5);
  if (!alive(f) || f.st === 'stun' || f.st === 'fly' || f.pad > 0) return i;
  const br = bridge(f)?.walk, onRamp = !!br, u = br ? onWalk(f, br) : 0, hb = home(f.x, f.z), hx = br ? br.x0 + (br.x1 - br.x0) * u : hb[0], hz = br ? br.z0 + (br.z1 - br.z0) * u : hb[1];
  if (w.hazards && MAP.hazard.kind !== 'crane') { const h = hazardAt(w.tick); if (h.warn || h.live) { // off the tracks, or down from the containers
    if (h.kind === 'train') { const s = Math.sign(f.z) || 1; if (Math.abs(f.z) < STOP.pit + 0.5 && f.y < 1) { i.mx = 0; i.mz = s; i.dash = false; i.skill = 0; i.atk = false; if (f.ground && Math.abs(f.z) > 1.4) i.jump = true; return i; } if (Math.abs(f.z + f.vz * 0.25) < STOP.pit + 0.7 && f.y < 1 && i.mz * s < 0) { i.mz = 0; i.dash = false; } }
    else if (f.ground && f.y > 1 && f.level > 0 && h.x > f.x - 1) { const d = Math.hypot(hx - f.x, hz - f.z) || 1; i.mx = (hx - f.x) / d; i.mz = (hz - f.z) / d; i.jump = i.dash = false; i.skill = 0; } } }
  // nobody walks, hops or dashes off the roof on purpose
  const dash = i.dash ? 4.2 : 0, l = Math.hypot(i.mx, i.mz) || 1, px = f.x + f.vx * 0.3 + (i.mx / l) * dash, pz = f.z + f.vz * 0.3 + (i.mz / l) * dash;
  if (over(px, pz)) { i.dash = false; const d = Math.hypot(f.x - hx, f.z - hz) || 1; if (!onRamp ? over(f.x + f.vx * 0.3, f.z + f.vz * 0.3) : d > 0.8) { i.mx = (hx - f.x) / d; i.mz = (hz - f.z) / d; if (f.ground && floorAt(f.x, f.z, f.y) < 1) i.jump = false; } }
  if (!f.ground && over(f.x, f.z) && f.vy < 0 && f.airJ > 0) i.jump = true;
  return i;
}
function plan(w: World, f: BF): Inp {
  const a = f.ai, L = f.level, i = idle(f.yaw), r = () => rnd(w);
  if (!alive(f)) return i;
  if (f.peace) { // out for a walk, and stopping to watch
    if (--a.goal <= 0) { a.goal = 160 + r() * 260; const t = r() * 6.28, d = r() < 0.45 ? 0 : 3 + r() * 7; a.wx = f.x + Math.sin(t) * d; a.wz = f.z + Math.cos(t) * d; }
    const x = (a.wx ?? f.x) - f.x, z = (a.wz ?? f.z) - f.z, d = Math.hypot(x, z); if (d > 0.5 && f.st === 'free') { i.mx = (x / d) * 0.36; i.mz = (z / d) * 0.36; if (live.some((s) => s.h > f.y + 0.4 && solidHit(s, f.x + (x / d) * 0.7, f.z + (z / d) * 0.7, R))) a.wx = f.x, a.wz = f.z; } return i;
  }
  if (f.st === 'stun' || f.st === 'fly') { if (f.evade <= 0 && f.hp > 0 && f.t > 8 && r() < [0.002, 0.006, 0.012][L] * (f.hp < 45 ? 2 : 1)) { i.dash = true; const b = f.lastHit >= 0 ? w.f[f.lastHit] : null; if (b) { const d = Math.hypot(f.x - b.x, f.z - b.z) || 1; i.mx = (f.x - b.x) / d; i.mz = (f.z - b.z) / d; } } return i; }
  if (--a.goal <= 0 || a.tgt < 0 || !alive(w.f[a.tgt]) || (w.f[a.tgt].peace && !f.adm?.auto) || w.f[a.tgt].y < -5) {
    a.goal = 70 + r() * 140; let bs = 1e9; a.tgt = -1;
    for (const o of w.f) { if (o === f || !alive(o) || o.y < -5 || (o.peace && !f.adm?.auto) || mates(w, f, o)) continue; const crowd = w.f.filter((q) => q !== f && q.bot && q.ai.tgt === o.id).length; const s = Math.hypot(o.x - f.x, o.z - f.z) + (o.y - f.y) * 1.5 + o.hp * 0.03 + crowd * 3.2 + (zoneAt(o.x, o.z) !== zoneAt(f.x, f.z) ? 3 : 0) + (o.id === f.lastHit && f.lastHitT > 300 ? -4 : 0) + r() * 5; if (s < bs) { bs = s; a.tgt = o.id; } }
    if (r() < 0.4) a.strafe = -a.strafe;
  }
  const o = a.tgt >= 0 ? w.f[a.tgt] : null; if (!o) return i;
  const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz) || 0.01, ux = dx / d, uz = dz / d; i.aim = Math.atan2(dx, dz);
  const open = o.st === 'stun' || o.st === 'land' || (o.st === 'skill' && o.t > 26), busy = o.st === 'down' || o.st === 'rise' || o.inv > 6;
  a.wait = Math.max(0, a.wait - 1);
  // guard against something about to land
  const danger = w.f.some((q) => q !== f && (q.st === 'm1' || q.st === 'skill' || (q.st === 'dash' && q.rush)) && q.t < 14 && Math.hypot(q.x - f.x, q.z - f.z) < 3 && Math.abs(wrapA(Math.atan2(f.x - q.x, f.z - q.z) - q.yaw)) < 0.8);
  if (danger && a.react <= 0 && canAct(f)) a.react = r() < [0.16, 0.38, 0.62][L] ? 20 + Math.floor(r() * 14) : -14; if (a.react < 0) a.react++;
  if (a.react > 0) { a.react--; if (f.guard > 8) { i.block = true; return i; } if (f.dashCd <= 0) { i.dash = true; i.mx = -uz * a.strafe; i.mz = ux * a.strafe; return i; } }
  // move: close in, circle when waiting
  const want = busy ? 3.4 : a.wait > 0 ? 3.1 : 1.1; let mx = 0, mz = 0; if (d > want + 0.2) { mx = ux; mz = uz; } else if (d < want - 0.8) { mx = -ux * 0.7; mz = -uz * 0.7; } if (d < 5) { mx += -uz * a.strafe * (a.wait > 0 || busy ? 0.85 : 0.2); mz += ux * a.strafe * (a.wait > 0 || busy ? 0.85 : 0.2); }
  // go for supplies when nobody is on top of us, and use the walkway or a fan to change roof
  { const hurtBad = f.hp < 50, it = d > 3 || hurtBad ? w.items.filter((q) => (q.k !== 'heal' || f.hp < 75) && Math.hypot(q.x - f.x, q.z - f.z) < (hurtBad && q.k === 'heal' ? 22 : 9 + L * 3)).sort((p, q) => Math.hypot(p.x - f.x, p.z - f.z) - Math.hypot(q.x - f.x, q.z - f.z))[0] : undefined, gx = it ? it.x : o.x, gz = it ? it.z : o.z, way = route(w, f, gx, gz), p = way ?? (it ? [gx, gz] : null);
    if (p) { const l = Math.hypot(p[0] - f.x, p[1] - f.z) || 1; mx = (p[0] - f.x) / l; mz = (p[1] - f.z) / l; const on = way ? bridge(f)?.walk : null; if (way && on) { const bx = on.x1 - on.x0, bz = on.z1 - on.z0, bl = Math.hypot(bx, bz), u = onWalk(f, on), s = Math.sign((way[0] - f.x) * bx + (way[1] - f.z) * bz), cx = on.x0 + bx * u - f.x, cz = on.z0 + bz * u - f.z; i.mx = (bx / bl) * s + cx * 0.9; i.mz = (bz / bl) * s + cz * 0.9; if (d > 2.4) return i; } if (it && !way && it.y > f.y + 0.5 && l < 3 && f.ground && r() < 0.15) i.jump = true; } }
  // steer round walls and away from the drop
  const ml = Math.hypot(mx, mz); if (ml > 0.1) { const base = Math.atan2(mx, mz); for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) { const y = base + off * a.strafe, px = f.x + Math.sin(y) * 1.5, pz = f.z + Math.cos(y) * 1.5; if (floorAt(px, pz, f.y + 0.2) < f.y - 4) continue; if (Math.abs(off) < 1.5 && live.some((s) => s.h > f.y + 2 && (s.b ?? 0) < f.y + 1 && solidHit(s, px, pz, R))) continue; mx = Math.sin(y); mz = Math.cos(y); break; } const k = Math.min(1, ml); i.mx = mx * k; i.mz = mz * k; }
  const wall = live.some((s) => s.h > f.y + 0.4 && s.h < f.y + 2.7 && (s.b ?? 0) < f.y + 1 && s.mat !== 'parapet' && solidHit(s, f.x + mx * 0.9, f.z + mz * 0.9, R)) || (o.y > f.y + 1 && d < 3.5) || w.props.some((p) => p.dead <= 0 && Math.hypot(p.x - f.x - mx * 0.8, p.z - f.z - mz * 0.8) < PROP[p.k].r + 0.3); if (wall && (f.ground || f.vy < 1) && r() < 0.2) i.jump = true;
  // m1 strings carry on once started; the finisher sometimes launches
  if (f.st === 'm1' && f.hitSet.size) { i.atk = r() < [0.12, 0.25, 0.5][L]; if (f.m1 >= 2) i.jumpHeld = (w.tick >> 7) % 3 === 0; return i; }
  if (!canAct(f) || busy) return i;
  const K = kit(f), pace = [0.018, 0.045, 0.09][L];
  if (f.meter >= 100 && f.ult <= 0 && r() < 0.02) { i.skill = 5; return i; }
  if (f.ult > 0 && !f.superUsed && d < K.super.range * 0.75 && (open || f.ult < 260) && r() < 0.05) { i.skill = 5; return i; }
  { const q = finishable(w, f, Math.atan2(dx, dz)); if (q && r() < [0.03, 0.08, 0.18][L]) { i.aim = Math.atan2(q.x - f.x, q.z - f.z); i.skill = 7; return i; } }
  if (f.leak && f.leak.cd <= 0 && a.wait <= 0 && d < f.leak.s.range * 0.9 && r() < pace * (open ? 1.6 : 0.6)) { i.skill = 6; a.wait = [90, 50, 20][L] * r(); return i; }
  if (a.wait <= 0 && r() < pace * (open ? 2.4 : 1)) { const S = skillsOf(f), c = [0, 1, 2, 3].filter((n) => f.cds[n] <= 0 && d < S[n].range * 0.92 && (d > 2.6 || S[n].range < 5 || open || r() < 0.3)); if (c.length) { i.skill = (c[Math.floor(r() * c.length)] + 1) as Inp['skill']; a.wait = [90, 50, 20][L] * r(); return i; } }
  if (d < 1.9 && Math.abs(o.y - f.y) < 1.3 && a.wait <= 0 && r() < pace * 5) { i.atk = true; if (r() < 0.25) a.wait = [80, 40, 14][L]; return i; }
  if (d > 3.2 && d < 6.5 && f.rushCd <= 0 && a.wait <= 0 && r() < pace) { i.dash = true; i.mx = ux; i.mz = uz; }
  else if (d < 2.6 && f.dashCd <= 0 && r() < pace * 0.35) { i.dash = true; i.mx = -uz * a.strafe; i.mz = ux * a.strafe; }
  return i;
}
