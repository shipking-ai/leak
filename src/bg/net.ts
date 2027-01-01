// Endless fights with other people. This machine runs the player's own fighter, plus the bots when it is the one that
// has been in the room longest; everybody else is acted out from the reports they send. See wire.ts for the format.
import { type CharId, ROSTER } from '../game/moves';
import { AWK, SECRET } from './awaken';
import { mapNow } from './sim';
import { alive, type BF, dismiss, type Ev, fell, floorAt, kit, type NetHit, receive, recruit, rnd, type St, type World, wrapA } from './sim';
import { FINISH, FORGED, KITS, PAYBACK, RIPOSTE, SHARED, type Skill } from './skills';
import { cleanRules, type Rules } from './rules';
import { type Blow, type Body, type Report, STATES, turnFor } from './wire';
import { ownerOnly } from '../game/moves';
import { EARN } from '../unlocks';

const BOOK = (() => { const m = new Map<string, Skill>(), add = (s?: Skill) => { if (!s) return; if (!m.has(s.id)) m.set(s.id, s); add(s.then); }; for (const c of ROSTER) { KITS[c].skills.forEach(add); add(KITS[c].super); AWK[c]?.forEach(add); add(SECRET[c]); FORGED[c]?.forEach(add); add(FINISH[c]); } add(PAYBACK); add(RIPOSTE); SHARED.forEach(add); return m; })();
interface Peer { joined: number; seen: number; last: number; fresh: boolean }
interface Ghost { n: number; d: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; g: boolean; old: number; row: string; /** ticks left in which their machine may still be catching up with a blow from here */ late: number }
export interface Seat { id: string; token: string; name: string; room: number; admin: boolean }
const BOTS = ['Dex', 'Marlow', 'Tuck', 'Ines', 'Bishop', 'Pike', 'Sable', 'Quill', 'Renko'];

export class Endless {
  seat: Seat | null = null; /** server clock minus ours */ private skew = 0; private joined = Date.now(); private peers = new Map<string, Peer>(); private ghosts = new Map<string, Ghost>(); private inbox: { row: string; s: Report; age: number }[] = [];
  private sent: (Blow & { at: number })[] = []; private n = 0; private timer = 0; private fails = 0; private tries = 0; private tall = new Map<string, { by: string; ring: boolean }>(); private gen = 0; private nb = 0; private away = false;
  /** someone came, went, or the connection changed */ onPeople: (text: string) => void = () => {};
  constructor(private want: number) { document.addEventListener('visibilitychange', () => { if (!this.live) return; if (document.hidden) { this.away = true; void this.drop(); } else if (this.away) { this.away = false; void this.connect(); } }); window.addEventListener('pagehide', () => { if (this.seat) void this.drop(); }); }
  private live = false; private char: CharId = 0; private look: string | null = null; private admin = '';
  get now() { return Date.now() + this.skew; }
  get turn() { return turnFor(this.now, this.rules); }
  /** house rules, and the code of a private room */ rules: Rules | null = null; code = ''; private make = false; private solo = false; get alone() { return this.solo; }
  /** real people here, this one included */ get people() { return 1 + this.peers.size; }
  get online() { return !!this.seat; }

  /** Resolves to what went wrong, if there is no getting in: only ever for a room with a code. */
  async open(char: CharId, look: string | null, admin: string, how: { rules?: Rules; make?: boolean; code?: string; solo?: boolean } = {}): Promise<string> {
    this.char = char; this.look = look; this.admin = admin; this.rules = how.rules ?? null; this.make = !!how.make; this.code = how.code ?? ''; this.solo = !!how.solo; this.live = true; this.no = ''; await this.connect(); if (how.code && !this.seat) { this.live = false; clearTimeout(this.timer); return this.no || 'No connection to the server.'; } return '';
  }
  private no = '';
  private async post(act: string, body: unknown, keepalive = false): Promise<Record<string, unknown> | null> { try { const r = await fetch('/api/endless/' + act, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive }); return await r.json() as Record<string, unknown>; } catch { return null; } }
  private async connect() {
    if (this.solo) return; const g = ++this.gen, t0 = Date.now(), d = await this.post('join', { admin: this.admin, ...(this.code ? { code: this.code } : this.make ? { make: this.rules } : {}) }); if (g !== this.gen || !this.live) { if (d?.ok) void this.post('leave', { id: d.id, token: d.token }, true); return; }
    this.fails = 0; this.sent = []; this.n = 0; if (!d?.ok) { this.seat = null; if (d?.error) { this.no = String(d.error); this.onPeople(this.no); } this.tries++; this.timer = window.setTimeout(() => { if (this.live && !this.away && g === this.gen) void this.connect(); }, Math.min(60e3, 2000 * 2 ** this.tries)); return; } this.tries = 0;
    this.skew = Number(d.t) - (t0 + Date.now()) / 2; this.joined = Number(d.t); this.seat = { id: String(d.id), token: String(d.token), name: String(d.name), room: Number(d.room), admin: !!d.admin }; if (d.code) { this.code = String(d.code); this.rules = cleanRules(d.rules); if (this.world) this.world.rules = this.rules; } this.plan(60);
  }
  /** Gives up the place in the room. Hidden pages do this too: a body nobody is steering is no fun to hit. */
  private async drop() { const s = this.seat; this.gen++; clearTimeout(this.timer); this.seat = null; this.peers.clear(); this.inbox = []; if (s) await this.post('leave', { id: s.id, token: s.token }, true); }
  close() { this.live = false; void this.drop(); this.ghosts.clear(); this.tall.clear(); this.world = null; }

  private world: World | null = null; /** the stretch of time this world belongs to */ private e = 0;
  /** A fresh world on the next map: everybody is placed again from their next report. */
  attach(w: World) { this.world = w; this.e = this.turn.e; this.ghosts.clear(); this.inbox = []; w.endless = true; w.rules = this.rules ?? undefined; w.out = []; w.goal = Infinity; w.tick = Math.floor((this.now / 1000) * 60) % 0x3fffffff; this.top(w); }
  private plan(ms: number) { clearTimeout(this.timer); const g = this.gen; this.timer = window.setTimeout(() => void this.beat(g), ms); }
  private async beat(g: number) {
    const s = this.seat, w = this.world; if (!s || g !== this.gen) return; const t0 = Date.now();
    const d = await this.post('sync', { id: s.id, token: s.token, room: s.room, s: w ? this.report(w) : { e: 0, b: [], h: [] } }); if (g !== this.gen) return;
    if (!d?.ok) { if (d?.gone || ++this.fails > 5) { this.seat = null; this.peers.clear(); this.onPeople('Connection lost. Trying again.'); this.timer = window.setTimeout(() => { if (this.live && !this.away && g === this.gen) void this.connect(); }, 3000); return; } this.plan(250 * this.fails); return; }
    this.fails = 0; const rt = Date.now() - t0, off = Number(d.t) - (t0 + Date.now()) / 2; if (rt < 2000) this.skew += (off - this.skew) * (Math.abs(off - this.skew) > 1500 ? 1 : 0.1); // the page may have been asleep this.joined = Number(d.joined); s.admin = !!d.admin;
    const rows = d.rows as { id: string; age: number; joined: number; s: Report }[], here = new Set(rows.map((r) => r.id));
    for (const r of rows) { const p = this.peers.get(r.id); if (!p) { this.peers.set(r.id, { joined: r.joined, seen: 0, last: Math.max(0, ...r.s.h.map((h) => h.n)), fresh: true }); const who = r.s.b.find((b) => b.k === r.id)?.m; if (who) this.onPeople(`${who} is here`); } this.inbox.push({ row: r.id, s: r.s, age: Math.min(400, r.age + rt / 2) }); }
    for (const id of [...this.peers.keys()]) if (!here.has(id)) { this.peers.delete(id); const f = this.world?.f.find((q) => q.who === id); if (f) this.onPeople(`${f.name} left`); this.clear(id); }
    this.plan(this.peers.size ? Math.max(40, 120 - rt) : 900); // nobody to talk to: no hurry
  }
  private clear(row: string) { for (const f of this.world?.f ?? []) if (f.net && f.who && (f.who === row || f.who.startsWith(row + ':'))) { this.ghosts.delete(f.who); dismiss(f); } }

  // ------------------------------------------------------------------ what we say
  private report(w: World): Report {
    const name = (i: number) => (i >= 0 ? w.f[i]?.who ?? '' : ''), cut = Date.now() - 2500; this.sent = this.sent.filter((h) => h.at > cut).slice(-24);
    return { e: this.e, h: this.sent.map(({ at: _, ...h }) => h), b: w.f.filter((f) => !f.net && !f.gone).slice(0, 8).map((f): Body => { const t = this.tall.get(f.who ?? ''); return { k: f.who ?? '', m: f.name, c: f.char, l: f.bot ? null : this.look, b: f.bot ? 1 : 0, p: [f.x, f.y, f.z], v: [f.vx, f.vy, f.vz], a: wrapA(f.yaw), g: f.ground ? 1 : 0, s: STATES.indexOf(f.st), n: f.serial, t: f.t, d: f.dur, i: f.skill?.id ?? '', o: f.slot, j: f.m1, f: f.fin, x: name(f.tgt), y: name(f.grabId), z: name(f.heldBy), h: f.hp, u: f.ult, e: f.meter, w: f.leak ? [f.leak.s.id, f.leak.from] : null, q: f.ice, K: f.kills, D: f.deaths, B: t?.by ?? '', R: t?.ring ? 1 : 0 }; }) };
  }

  // ------------------------------------------------------------------ every tick
  /** Before the world moves: bring the others in line with what they last said. Returns what that looked like. */
  before(w: World): Ev[] {
    w.ev = []; for (const { row, s, age } of this.inbox) this.hear(w, row, s, age); this.inbox = [];
    for (const f of w.f) {
      if (!f.net || f.gone) continue; const g = this.ghosts.get(f.who!); if (!g) continue; if ((f.pred ?? 0) > 0) { f.pred!--; g.late = 24; continue; } if (g.late > 0) g.late--;
      if (g.old < 24) { g.old++; g.x += g.vx / 60; g.z += g.vz / 60; if (!g.g) { g.y += g.vy / 60; g.vy -= 30 / 60; const u = floorAt(g.x, g.z, g.y + 0.5); if (g.y < u) { g.y = u; g.vy = 0; } } }
      if (f.st === 'held') continue; const dx = g.x - f.x, dy = g.y - f.y, dz = g.z - f.z, k = dx * dx + dy * dy + dz * dz > 16 ? 1 : 0.22; f.x += dx * k; f.y += dy * k; f.z += dz * k; f.vx = g.vx; f.vz = g.vz; if (f.st === 'free') f.vy = g.vy; f.ground = g.g; f.yaw += wrapA(g.yaw - f.yaw) * 0.3;
    }
    if (w.tick % 60 === 0) { this.top(w); const want = Math.floor((this.now / 1000) * 60) % 0x3fffffff; if (Math.abs(want - w.tick) > 20) w.tick = want; } // the crane and the trains run on one clock for everybody
    this.note(w, w.ev); return w.ev;
  }
  private note(w: World, ev: Ev[]) { for (const e of ev) if (e.k === 'ko' && !w.f[e.v].net) this.tall.set(w.f[e.v].who ?? '', { by: e.a >= 0 ? w.f[e.a].who ?? '' : '', ring: e.ring }); }
  /** After the world has moved: pass on the blows, and remember who did what to ours. */
  after(w: World, ev: Ev[]) {
    for (const h of w.out ?? []) this.sent.push({ n: ++this.n, from: h.from, to: h.to, dx: h.dx, dz: h.dz, sid: h.sid ?? '', fin: h.fin ? 1 : 0, h: this.slim(h), at: Date.now() }); w.out = [];
    this.note(w, ev);
  }
  private slim({ h }: NetHit): Blow['h'] { const o: Blow['h'] = { dmg: h.dmg, stun: h.stun, kb: h.kb, up: h.up, w: h.w, src: h.src }; for (const k of ['brk', 'otg', 'pull', 'grab', 'slam', 'ice'] as const) if (h[k]) o[k] = 1; return o; }

  private hear(w: World, row: string, s: Report, age: number) {
    const p = this.peers.get(row); if (!p) return; const at = (k: string) => (k ? w.f.find((f) => f.who === k && !f.gone) ?? null : null);
    if (s.e !== this.e) { this.clear(row); p.last = Math.max(p.last, ...s.h.map((h) => h.n)); return; } // still on the last map, or already on the next
    const said = new Set(s.b.map((b) => b.k)); for (const f of w.f) if (f.net && f.who && (f.who === row || f.who.startsWith(row + ':')) && !said.has(f.who)) { this.ghosts.delete(f.who); dismiss(f); }
    for (const b of s.b) {
      let f = at(b.k); if (f && f.char !== b.c) { dismiss(f); f = null; }
      if (!f) { f = recruit(w, { char: b.c, name: b.m, bot: false }, [b.p[0], b.p[2]]); f.net = true; f.who = b.k; f.look = b.l; f.x = b.p[0]; f.y = b.p[1]; f.z = b.p[2]; f.deaths = b.D; f.kills = b.K; f.inv = 0; f.serial = (f.serial ?? 0) + 1; }
      let g = this.ghosts.get(b.k); if (!g) { g = { n: -1, d: b.D, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, g: true, old: 0, row, late: 0 }; this.ghosts.set(b.k, g); }
      const lag = age / 1000; g.x = b.p[0] + b.v[0] * lag; g.y = b.p[1]; g.z = b.p[2] + b.v[2] * lag; [g.vx, g.vy, g.vz] = b.v; g.yaw = b.a; g.g = !!b.g; g.old = 0;
      if (b.D > g.d) { const a = at(b.B); if (!(f.hp <= 0 && !alive(f))) fell(w, f, a, !!b.R); f.pred = 0; } g.d = b.D;
      const st = STATES[b.s] as St, t = Math.round(b.t + (age / 1000) * 60);
      if ((f.pred ?? 0) > 0 && b.h > 0) { f.hp = Math.min(f.hp, b.h); f.kills = b.K; f.deaths = b.D; continue; } // a blow thrown from here is still being played out
      if (b.h < f.hp - 1.5 && b.h > 0 && (st === 'stun' || st === 'fly' || st === 'down')) { const l = Math.hypot(b.v[0], b.v[2]) || 1; w.ev.push({ k: 'hit', a: -1, v: f.id, x: f.x, y: f.y + 1.15, z: f.z, dx: b.v[0] / l, dz: b.v[2] / l, up: b.v[1], w: Math.min(1, (f.hp - b.h) / 14), dmg: f.hp - b.h, combo: 1, src: 'far' }); f.hx = b.v[0] / l; f.hz = b.v[2] / l; f.hw = 0.5; }
      f.hp = b.h; f.kills = b.K; f.deaths = b.D; f.ult = b.u; f.meter = b.e; f.leak = b.w && BOOK.has(b.w[0]) ? { s: BOOK.get(b.w[0])!, from: b.w[1] as CharId, cd: f.leak?.cd ?? 0 } : null; if (!f.ice !== !b.q) w.ev.push(b.q ? { k: 'freeze', v: f.id } : { k: 'thaw', v: f.id, hit: false }); f.ice = b.q; f.tgt = at(b.x)?.id ?? -1;
      if (g.n === b.n) continue; if (g.late > 0 && (f.st === 'down' || f.st === 'rise') && (st === 'fly' || st === 'stun' || st === 'held' || (st === 'down' && f.st === 'rise'))) continue; // they have yet to land over there
      g.n = b.n; if (st === 'grab' && f.st === 'grab') continue; // already being played from the blow that started it
      f.st = st; f.t = t; f.dur = b.d; f.serial++; f.skill = BOOK.get(b.i) ?? null; f.slot = b.o; f.m1 = b.j; f.fin = b.f; f.hitSet.clear(); f.leapTo = null; f.grabId = at(b.y)?.id ?? -1; f.heldBy = at(b.z)?.id ?? -1; f.fz = 0;
      if ((st === 'skill' || st === 'grab') && !f.skill) f.st = 'free';
      if (st === 'm1') w.ev.push({ k: 'swing', id: f.id, i: b.j }); else if (st === 'skill' && f.skill) { f.t = Math.min(f.t, 10); w.ev.push({ k: b.o === 4 ? 'super' : 'cast', id: f.id, s: f.skill, slot: b.o } as Ev); } else if (st === 'dash') { const l = Math.hypot(b.v[0], b.v[2]) || 1; f.dashDir = [b.v[0] / l, b.v[2] / l]; f.rush = b.d > 18; w.ev.push({ k: 'dash', id: f.id, dx: f.dashDir[0], dz: f.dashDir[1], rush: f.rush }); } else if (st === 'awaken') w.ev.push({ k: 'awaken', id: f.id }); else if (st === 'spawn') { f.x = b.p[0]; f.y = b.p[1]; f.z = b.p[2]; f.vy = -9; w.ev.push({ k: 'spawn', id: f.id }); }
    }
    for (const q of s.h) { if (q.n <= p.last) continue; const a = at(q.from), v = at(q.to); if (a?.net && v && !v.net) receive(w, a, v, { ...q, fin: !!q.fin, h: { ...q.h, brk: !!q.h.brk, otg: !!q.h.otg, pull: !!q.h.pull, grab: !!q.h.grab, slam: !!q.h.slam, ice: !!q.h.ice } }, BOOK.get(q.sid) ?? null); }
    p.last = Math.max(p.last, ...s.h.map((h) => h.n));
  }

  // ------------------------------------------------------------------ bots
  /** Whoever has been here longest keeps the place busy: bots make up the numbers and bow out as people arrive. */
  private cast(me: CharId): CharId[] { const q = this.rules?.cast ?? 'mix'; return q === 'same' ? [ownerOnly(me) ? 0 : me] : ROSTER.filter((c) => !ownerOnly(c) && (q === 'all' || (q === 'boss' ? !!EARN[c] : q === 'open' ? !EARN[c] : c < 4 || c === 6 || c === 7 || c === 9))); }
  private top(w: World) {
    const me = this.seat?.id ?? 'me'; if (w.f[0].who !== me) { w.f[0].who = me; for (const f of w.f) if (f.bot && !f.net && f.who) f.who = `${me}:${f.who.split(':')[1]}`; }
    const host = [...this.peers].every(([id, p]) => p.joined > this.joined || (p.joined === this.joined && id > me)), mine = w.f.filter((f) => f.bot && !f.net && !f.gone), want = host ? Math.max(0, (this.rules?.side === 'coop' ? this.rules.bots : (this.rules?.bots ?? this.want) - this.peers.size)) : 0;
    if (mine.length > want) { const f = mine.find((q) => q.st === 'dead') ?? (host ? null : mine[0]); if (f) dismiss(f); } // bots wait for their next fall before they go, unless somebody else now keeps them
    else while (mine.length < want) {
      const used = new Set(w.f.filter((f) => !f.gone).map((f) => f.name)), names = BOTS.filter((n) => !used.has(n)), pool = this.cast(w.f[0].char), rest = pool.filter((c) => !w.f.some((q) => !q.gone && q.char === c)), open = rest.length ? rest : pool, S = mapNow().spawns, f = recruit(w, { char: open[Math.floor(rnd(w) * open.length)], name: names[Math.floor(rnd(w) * names.length)] ?? 'Dex', bot: true, level: this.rules?.skill ?? 1 }, S[Math.floor(rnd(w) * S.length)]);
      f.who = `${me}:${++this.nb}`; f.y = mapNow().drop; f.vy = -9; f.ground = false; f.st = 'spawn'; f.hp = kit(f).hp; mine.push(f);
    }
  }
}
