// Things to do downtown: a ball and two goals, a punch machine, a timed run round the block with your own best time to
// chase, ten drips hidden in the streets, and a winning streak. Rules only; game/plazaKit.ts draws them.
import { floor, GOAL, MACHINE, slide, THINGS } from './game/cityMap';
import type { LobbyActor } from './lobby';

export const BALL_R = 0.27, GOALS = 3, RUN_PAR = 42, PUNCH_TOP = 950, DRIPS_ALL = 10;
export const START = { x: -6.4, z: -10.4 };
/** Gates of the run, in order. */
export const GATES: readonly [number, number][] = [[-6, -25.5], [-29, -26.5], [-34.5, -46], [-34.5, -63.5], [0, -65.5], [34.5, -63.5], [34.5, -46], [29.5, -26.5], [28.5, 0], [28.5, 24], [0, 26.5], [0, 15.5]];
const on = (i: number): [number, number, number] => { const t = THINGS[i]; return [t.x, 1.42 + 0.62, t.z]; };
/** Three are on car roofs, because nobody looks there. */
export const DRIPS: readonly [number, number, number][] = (() => {
  const cars = THINGS.map((t, i) => [t.k, i] as const).filter(([k]) => k === 'sedan').map(([, i]) => i), far = (q: (x: number, z: number) => number) => cars.slice().sort((a, b) => q(THINGS[b].x, THINGS[b].z) - q(THINGS[a].x, THINGS[a].z))[0];
  const roofs = [far((x, z) => -Math.hypot(x, z - 29)), far((x, z) => x - z), far((x, z) => z - x)];
  return [[0, 0.75, -17.9], [-34.5, 0.75, 52], [34.5, 0.75, -39], [50, 0.75, 31.5], [-50, 0.75, -31.5], [73, 0.75, 70], [-73, 0.75, -70], ...roofs.map(on)] as [number, number, number][];
})();

export type PlazaEv = { k: 'kick' | 'bounce' | 'net' | 'gate' | 'drip' | 'swing' | 'go' | 'aim'; x: number; y: number; z: number; w: number } | { k: 'goal'; mine: boolean; x: number; z: number } | { k: 'match'; won: boolean } | { k: 'run'; time: number; best: boolean } | { k: 'punch'; score: number; best: boolean } | { k: 'gift'; what: string };
export interface Save { run: number; ghost: number[]; punch: number; drips: number[]; games: number; streak: number }
export const blank = (): Save => ({ run: 0, ghost: [], punch: 0, drips: [], games: 0, streak: 0 });
/** A save from storage, with anything that does not belong thrown away. */
export function cleanSave(v: unknown): Save {
  const s = blank(), o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, n = (k: string) => { const q = o[k]; return typeof q === 'number' && Number.isFinite(q) && q > 0 ? q : 0; };
  s.run = n('run'); s.punch = Math.min(999, Math.floor(n('punch'))); s.games = Math.floor(n('games')); s.streak = Math.floor(n('streak'));
  if (Array.isArray(o.drips)) s.drips = [...new Set(o.drips.filter((d): d is number => Number.isInteger(d) && d >= 0 && d < DRIPS.length))];
  if (s.run && Array.isArray(o.ghost) && o.ghost.length % 3 === 0 && o.ghost.length < 6000 && o.ghost.every((q) => typeof q === 'number' && Number.isFinite(q))) s.ghost = o.ghost as number[];
  return s;
}
export interface Who { x: number; y: number; z: number; yaw: number; vx: number; vz: number }
const wrap = (d: number) => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export class Plaza {
  ball = { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0, roll: 0 };
  /** against somebody: first to three */ game: { rival: string; name: string; me: number; them: number; cd: number; hold: number; away: number } | null = null;
  run: { t: number; gate: number; trail: number[]; next: number } | null = null;
  punch: { t: number; phase: 'aim' | 'hit'; score: number } | null = null;
  streak = 0; ev: PlazaEv[] = [];
  constructor(readonly save: Save, private keep: () => void = () => {}) {}
  reset() { this.centre(); this.game = null; this.run = null; this.punch = null; }
  private centre() { Object.assign(this.ball, { x: 0, y: 1.4, z: 0, vx: 0, vy: 0, vz: 0 }); }
  take(): PlazaEv[] { const e = this.ev; this.ev = []; return e; }

  /** What a hit would do from here; the button prompt says the same thing. */
  offer(p: Who): 'punch' | 'run' | 'ball' | null {
    if (this.punch?.phase === 'aim') return 'punch';
    if (!this.run && Math.hypot(p.x - START.x, p.z - START.z) < 1.7) return 'run';
    if (!this.punch && Math.hypot(p.x - MACHINE.x, p.z - MACHINE.z - 0.9) < 1.35) return 'punch';
    const b = this.ball; if (Math.hypot(b.x - p.x, b.z - p.z) < 1.75 && b.y - p.y < 1.9 && !(this.game && this.game.hold > 0)) return 'ball';
    return null;
  }
  /** The player hits. Returns what it landed on. */
  hit(p: Who, walkers: readonly LobbyActor[]): 'punch' | 'run' | 'ball' | null {
    const o = this.offer(p);
    if (o === 'run') { this.run = { t: 0, gate: 0, trail: [], next: 0 }; this.ev.push({ k: 'go', x: p.x, y: 0, z: p.z, w: 1 }); }
    else if (o === 'punch') {
      if (!this.punch) { this.punch = { t: 0, phase: 'aim', score: 0 }; this.ev.push({ k: 'aim', x: MACHINE.x, y: 1.3, z: MACHINE.z, w: 0.3 }); }
      else { const q = 1 - Math.abs(this.needle()); this.punch = { t: 0, phase: 'hit', score: Math.min(999, Math.round(140 + 859 * q ** 1.7)) }; this.ev.push({ k: 'swing', x: MACHINE.x, y: 1.35, z: MACHINE.z + 0.35, w: q }); }
    } else if (o === 'ball') {
      const b = this.ball, goal = Math.atan2(GOAL.x - b.x, -b.z); let a = p.yaw; if (Math.abs(wrap(goal - a)) < 0.6 && Math.abs(b.x) < GOAL.x) a += wrap(goal - a) * 0.7; // a little help, never all of it
      const s = 12.5 + Math.hypot(p.vx, p.vz) * 0.75; this.strike(Math.sin(a) * s, 3.4 + (b.y > 0.5 ? 1.6 : 0), Math.cos(a) * s, s / 16);
      if (!this.game) { const r = walkers.filter((w) => !w.online).sort((u, v) => Math.hypot(u.x - b.x, u.z - b.z) - Math.hypot(v.x - b.x, v.z - b.z))[0]; if (r && Math.hypot(b.x, b.z) < 13) this.game = { rival: r.id, name: r.name, me: 0, them: 0, cd: 0.8, hold: 0, away: 0 }; }
    }
    return o;
  }
  /** Where the needle is, from -1 to 1. It swings faster the longer you wait. */
  needle() { const t = this.punch?.t ?? 0; return Math.sin(t * (4.6 + Math.min(3, t * 0.6))); }
  private strike(vx: number, vy: number, vz: number, w: number) { const b = this.ball; b.vx = vx; b.vy = vy; b.vz = vz; this.ev.push({ k: 'kick', x: b.x, y: b.y, z: b.z, w }); }

  step(dt: number, p: Who, walkers: LobbyActor[]) {
    dt = Math.min(dt, 0.05); this.rolling(dt, p, walkers); if (this.game) this.rival(dt, p, walkers);
    if (this.punch) { const q = this.punch; q.t += dt; if (q.phase === 'aim') { if (Math.hypot(p.x - MACHINE.x, p.z - MACHINE.z) > 3) this.punch = null; } else if (q.t > 2.6) this.punch = null; else if (q.t >= 1.15 && q.t - dt < 1.15) { const best = q.score > this.save.punch; if (best) { this.save.punch = q.score; this.keep(); } this.ev.push({ k: 'punch', score: q.score, best }); } }
    if (this.run) this.running(dt, p);
    DRIPS.forEach(([x, y, z], i) => { if (this.save.drips.includes(i) || Math.hypot(p.x - x, p.z - z) > 1 || Math.abs(p.y + 0.9 - y) > 1.05) return; this.save.drips.push(i); this.keep(); this.ev.push({ k: 'drip', x, y, z, w: this.save.drips.length }); if (this.save.drips.length === DRIPS_ALL) this.ev.push({ k: 'gift', what: 'Headphones' }); });
  }
  private running(dt: number, p: Who) {
    const r = this.run!; r.t += dt; if (r.t >= r.next) { r.next += 0.1; r.trail.push(+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)); }
    if (r.t > 120) { this.run = null; return; }
    const [x, z] = GATES[r.gate]; if (Math.hypot(p.x - x, p.z - z) > 2.7) return;
    r.gate++; this.ev.push({ k: 'gate', x, y: 0, z, w: r.gate / GATES.length }); if (r.gate < GATES.length) return;
    const time = Math.round(r.t * 100) / 100, had = this.save.run, best = !had || time < had; if (best) { this.save.run = time; this.save.ghost = r.trail; this.keep(); }
    this.run = null; this.ev.push({ k: 'run', time, best }); if (time <= RUN_PAR && (!had || had > RUN_PAR)) this.ev.push({ k: 'gift', what: 'Boombox' });
  }
  /** Where your best run was at this moment. */
  ghost(): [number, number, number] | null { const g = this.save.ghost, r = this.run; if (!r || !g.length) return null; const f = Math.min(r.t / 0.1, g.length / 3 - 1), i = Math.floor(f), j = Math.min(i + 1, g.length / 3 - 1), k = f - i; return [0, 1, 2].map((a) => g[i * 3 + a] * (1 - k) + g[j * 3 + a] * k) as [number, number, number]; }
  drip(i: number) { return DRIPS[i]; }
  /** The nearest drip still out there, in metres. */
  closest(p: Who): number | null { let d = Infinity; DRIPS.forEach(([x, , z], i) => { if (!this.save.drips.includes(i)) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); }); return d < Infinity ? d : null; }
  fought(won: boolean) { this.streak = won ? this.streak + 1 : 0; if (this.streak > this.save.streak) { this.save.streak = this.streak; this.keep(); } }

  private rolling(dt: number, p: Who, walkers: LobbyActor[]) {
    const b = this.ball, hold = this.game?.hold ?? 0, px = b.x; b.vy -= 15 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const f = floor(b.x, b.z, b.y - BALL_R) + BALL_R; if (b.y < f) { b.y = f; if (b.vy < -1.6) { this.ev.push({ k: 'bounce', x: b.x, y: b.y, z: b.z, w: Math.min(1, -b.vy / 9) }); b.vy *= -0.6; } else b.vy = 0; const k = Math.exp(-dt * 0.75); b.vx *= k; b.vz *= k; }
    const s = Math.hypot(b.vx, b.vz); if (s < 0.08) b.vx = b.vz = 0; b.roll += (s * dt) / BALL_R;
    // goals: through the mouth counts, anything else meets the frame or the net
    const side = b.x > 0 ? 1 : -1, ax = Math.abs(b.x), g = GOAL, inside = Math.abs(b.z) < g.half - 0.1 && b.y < g.h - 0.12;
    if (!hold && Math.abs(px) <= g.x && ax > g.x && inside) { const mine = side > 0; this.ev.push({ k: 'goal', mine, x: b.x, z: b.z }, { k: 'net', x: b.x, y: b.y, z: b.z, w: Math.min(1, s / 14) }); b.vx *= 0.25; b.vz *= 0.3; if (this.game) { if (mine) this.game.me++; else this.game.them++; this.game.hold = 1.6; } else this.loose = 1.6; }
    else if (Math.abs(ax - g.x) < BALL_R && b.y < g.h + 0.2 && Math.abs(Math.abs(b.z) - g.half) < 0.2) { const n = Math.sign(ax - g.x) || -1; b.vx = side * n * Math.abs(b.vx) * 0.6; b.x = side * (g.x + n * BALL_R); this.ev.push({ k: 'bounce', x: b.x, y: b.y, z: b.z, w: 1 }); }
    else if (ax > g.x && ax < g.x + g.deep + BALL_R && Math.abs(b.z) < g.half + BALL_R && b.y < g.h && !(hold || this.loose > 0)) { if (ax > g.x + g.deep * 0.5) { b.x = side * (g.x + g.deep + BALL_R); b.vx = side * Math.abs(b.vx) * 0.4; } else { b.z = Math.sign(b.z || 1) * (g.half + BALL_R); b.vz = Math.sign(b.z) * Math.abs(b.vz) * 0.4; } }
    if (hold || this.loose > 0) b.x = side * Math.min(Math.abs(b.x), g.x + g.deep - BALL_R - 0.1);
    if (this.loose > 0 && (this.loose -= dt) <= 0) this.centre();
    const [sx, sz] = slide(b.x, b.z, BALL_R, b.y - BALL_R), dx = sx - b.x, dz = sz - b.z, d = Math.hypot(dx, dz); if (d > 1e-4 && !hold) { const nx = dx / d, nz = dz / d, v = b.vx * nx + b.vz * nz; b.x = sx; b.z = sz; if (v < 0) { b.vx -= 1.6 * v * nx; b.vz -= 1.6 * v * nz; if (v < -2) this.ev.push({ k: 'bounce', x: b.x, y: b.y, z: b.z, w: Math.min(1, -v / 10) }); } }
    // feet push it along
    if (!hold) for (const q of [p, ...walkers.map((w) => ({ x: w.dx, y: 0, z: w.dz, vx: w.vx, vz: w.vz }))]) { const ex = b.x - q.x, ez = b.z - q.z, e = Math.hypot(ex, ez) || 0.01, R = 0.34 + BALL_R; if (e >= R || b.y - q.y > 1.9 || b.y < q.y) continue; const nx = ex / e, nz = ez / e, into = (b.vx - q.vx) * nx + (b.vz - q.vz) * nz; b.x = q.x + nx * R; b.z = q.z + nz * R; if (into < 0) { b.vx -= 1.35 * into * nx; b.vz -= 1.35 * into * nz; } }
    if (!this.game && Math.hypot(b.x, b.z) > 30 && s < 1 && Math.hypot(p.x - b.x, p.z - b.z) > 14) this.centre(); // nobody wants to go and fetch it
  }
  private loose = 0; private still = 0;
  private rival(dt: number, p: Who, walkers: LobbyActor[]) {
    const g = this.game!, b = this.ball, w = walkers.find((q) => q.id === g.rival); if (!w || w.online) { this.game = null; return; }
    const done = () => { w.job = null; this.game = null; this.centre(); };
    g.away = Math.hypot(p.x, p.z) > 20 ? g.away + dt : 0; if (g.away > 6) { done(); return; }
    if (g.hold > 0) { g.hold = Math.max(0, g.hold - dt); w.job = { x: -2.5, z: 0.6, v: 3.4 }; if (g.hold > 0) return; if (g.me >= GOALS || g.them >= GOALS) { const won = g.me > g.them; if (won) { this.save.games++; this.keep(); } this.ev.push({ k: 'match', won }); w.emote = won ? 'sit' : 'cheer'; w.emoteT = 0; done(); return; } this.centre(); return; }
    g.cd -= dt; const wide = b.x < -7 && Math.abs(b.z) > 1.3, tx = (wide ? -3.5 : -GOAL.x - 0.4) - b.x, tz = -b.z, /* no angle from beside the post: bring it back out first */ d = Math.hypot(tx, tz) || 1, near = Math.hypot(b.x - w.x, b.z - w.z), back = b.vx > 3 && b.x > 0; // get behind the ball, or run home when it is flying past
    w.job = back ? { x: Math.min(7.2, b.x + 2), z: b.z * 0.5, v: 5.6 } : { x: b.x - (tx / d) * 0.62, z: b.z - (tz / d) * 0.62, v: 5.1 };
    if (near < 1.15 && g.cd <= 0 && b.y < 1.5) { g.cd = 1.15; const miss = Math.sin(b.x * 91 + b.z * 57 + g.me) * 0.15, a = Math.atan2(tx, tz) + miss; w.yawT = a; w.act = { n: (w.act?.n ?? 0) + 1, clip: 'kick_front', t: 0.55 }; this.strike(Math.sin(a) * (wide ? 5 : 11.5), wide ? 0.6 : 2.2, Math.cos(a) * (wide ? 5 : 11.5), 0.6); }
    this.still = Math.hypot(b.vx, b.vz) < 0.6 && (near > 1.15 || Math.hypot(b.x, b.z) > 11) ? this.still + dt : 0; if (this.still > 3 || Math.hypot(b.x, b.z) > 19) { this.still = 0; this.centre(); } // out of play: back to the middle
  }
}
