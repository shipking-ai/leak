// The endless fight: one row per player, so nobody waits for anybody else's write. A player sends what their fighters
// are doing and which blows they threw, and gets back everybody else in the room. Blows are checked here.
import type { Env } from './worker';
import { cleanReport, pay, type Report, ROOM, STALE } from '../src/bg/wire';
import { cleanRules } from '../src/bg/rules';
import { whoIs } from './admin';

interface Row { id: string; token: string; name: string; adm: number; s: string; chk: string; seen: number; joined: number }
const NAMES = ['Ash', 'Brick', 'Cinder', 'Dice', 'Echo', 'Flint', 'Ghost', 'Hex', 'Jolt', 'Karma', 'Loop', 'Mako', 'Nova', 'Onyx', 'Pyre', 'Riot', 'Slate', 'Tempo', 'Umbra', 'Vandal', 'Wren', 'Zero'];
/** rooms with a code are numbered from here */ const PRIVATE = 1e6;
let made = false;
export async function endlessSchema(env: Env) {
  if (made) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS endless (id TEXT PRIMARY KEY, token TEXT NOT NULL, room INTEGER NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, adm INTEGER NOT NULL DEFAULT 0, s TEXT NOT NULL, chk TEXT NOT NULL, seen INTEGER NOT NULL, joined INTEGER NOT NULL)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS endless_room ON endless (room, seen)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS endless_rooms (room INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, rules TEXT NOT NULL, made INTEGER NOT NULL)').run(); made = true;
}
const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
type Out = { data: unknown; status?: number };
const blank = (): Report => ({ e: 0, b: [], h: [] });

export async function endlessJoin(env: Env, body: Record<string, unknown>, ip: string): Promise<Out> {
  const now = Date.now(); await env.DB.prepare('DELETE FROM endless WHERE seen < ?').bind(now - 60e3).run();
  const live = (await env.DB.prepare('SELECT room, name, ip FROM endless WHERE seen > ?').bind(now - STALE).all<{ room: number; name: string; ip: string }>()).results ?? [];
  if (live.filter((r) => r.ip === ip).length >= 6) return { data: { ok: false, error: 'Too many players from this connection.' }, status: 429 };
  let code = '', rules = cleanRules(null), own = 0;
  if (body.code !== undefined) { // somebody else's room
    const r = await env.DB.prepare('SELECT room, code, rules FROM endless_rooms WHERE code = ?').bind(String(body.code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)).first<{ room: number; code: string; rules: string }>();
    if (!r) return { data: { ok: false, error: 'There is no room with that code.' }, status: 404 }; if (live.filter((q) => q.room === r.room).length >= ROOM) return { data: { ok: false, error: 'That room is full.' }, status: 409 }; own = r.room; code = r.code; rules = cleanRules(JSON.parse(r.rules));
  } else if (body.make) { // one of their own, kept for a day after it was made or for as long as anybody is in it
    await env.DB.prepare('DELETE FROM endless_rooms WHERE made < ? AND room NOT IN (SELECT room FROM endless)').bind(now - 864e5).run(); rules = cleanRules(body.make);
    const n = crypto.getRandomValues(new Uint32Array(6)); code = [...n.slice(0, 5)].map((q) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[q % 31]).join(''); own = PRIVATE + (n[5] % 1e9); await env.DB.prepare('INSERT INTO endless_rooms (room, code, rules, made) VALUES (?, ?, ?, ?)').bind(own, code, JSON.stringify(rules), now).run();
  }
  // the fullest room that still has a place, so people end up together
  const count = new Map<number, number>(); for (const r of live) if (r.room < PRIVATE) count.set(r.room, (count.get(r.room) ?? 0) + 1);
  let room = 0, most = -1; for (const [r, n] of count) if (n < ROOM && n > most) { most = n; room = r; } if (most < 0) { room = 1; while (count.has(room)) room++; } if (own) room = own;
  const used = new Set(live.filter((r) => r.room === room).map((r) => r.name)), free = NAMES.filter((n) => !used.has(n)), name = free[Math.floor(Math.random() * free.length)] ?? 'Guest' + Math.floor(Math.random() * 900 + 100);
  const who = await whoIs(env, body.admin), adm = who ? (who.role === 'owner' ? 2 : 1) : 0, id = 'e' + hex(5), token = hex(16);
  await env.DB.prepare('INSERT INTO endless (id, token, room, name, ip, adm, s, chk, seen, joined) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, token, room, name, ip, adm, JSON.stringify(blank()), JSON.stringify({ n: 0, purse: 120, ok: [] }), now, now).run();
  return { data: { ok: true, id, token, name, room, admin: !!adm, t: now, ...(own ? { code, rules } : {}) } };
}

export async function endlessSync(env: Env, body: Record<string, unknown>): Promise<Out> {
  const now = Date.now(), id = String(body.id ?? ''), room = Math.floor(Number(body.room)) || 0;
  const rows = (await env.DB.prepare('SELECT id, token, name, adm, s, chk, seen, joined FROM endless WHERE room = ? AND (seen > ? OR id = ?)').bind(room, now - STALE, id).all<Row>()).results ?? [];
  const me = rows.find((r) => r.id === id); if (!me || me.token !== String(body.token ?? '')) return { data: { ok: false, gone: true, error: 'You dropped out of the fight.' }, status: 403 };
  const strong = me.adm > 0, s = cleanReport(body.s, id, me.name, strong, me.adm === 2), others = rows.filter((r) => r.id !== id).map((r) => ({ r, s: JSON.parse(r.s) as Report }));
  const at = new Map<string, [number, number, number]>(); for (const o of [...others.map((q) => q.s), s]) for (const b of o.b) at.set(b.k, b.p);
  const paid = pay(s, JSON.parse(me.chk) as { n: number; purse: number; ok: number[] }, now - me.seen, (a, b) => { const p = at.get(a), q = at.get(b); return p && q ? Math.hypot(p[0] - q[0], p[2] - q[2]) : 1e9; }, strong); s.h = paid.h;
  await env.DB.prepare('UPDATE endless SET s = ?, chk = ?, seen = ? WHERE id = ?').bind(JSON.stringify(s), JSON.stringify({ n: paid.n, purse: Math.round(paid.purse), ok: paid.ok }), now, id).run();
  return { data: { ok: true, t: now, joined: me.joined, admin: strong, rows: others.map(({ r, s }) => ({ id: r.id, age: now - r.seen, joined: r.joined, s })) } };
}

export async function endlessLeave(env: Env, body: Record<string, unknown>): Promise<Out> {
  await env.DB.prepare('DELETE FROM endless WHERE id = ? AND token = ?').bind(String(body.id ?? ''), String(body.token ?? '')).run(); return { data: { ok: true } };
}
/** How many people are in there right now, for the title screen. */
export async function endlessCount(env: Env): Promise<Out> { const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM endless WHERE seen > ?').bind(Date.now() - STALE).first<{ n: number }>(); return { data: { ok: true, n: r?.n ?? 0 } }; }
