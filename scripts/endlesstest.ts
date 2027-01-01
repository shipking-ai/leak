// @ts-nocheck: runs under Node, whose types this project does not install
// Endless fights, played by several pages at once against the real server code. The clock, the network delay and the
// database are stand-ins, so a minute of play takes a second. Exits non-zero on failure.
import { DatabaseSync } from 'node:sqlite';
import { endlessJoin, endlessLeave, endlessSchema, endlessSync, endlessCount } from '../server/endless';
import { adminSchema } from '../server/admin';
import type { Env } from '../server/worker';
import { alive, createWorld, idle, type Inp, stepWorld, type World, type Ev } from '../src/bg/sim';
import { PLAIN } from '../src/bg/rules';
import { KITS } from '../src/bg/skills';
import type { CharId } from '../src/game/moves';
import { cleanReport, pay, PURSE, ROOM, STRETCH, turnAt } from '../src/bg/wire';

let bad = 0; const ok = (n: string, c: boolean, x: unknown = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' ' + JSON.stringify(x)}`); if (!c) bad++; };
// ---- stand-ins
const db = new DatabaseSync(':memory:'), prep = (sql: string, v: unknown[] = []) => ({ bind: (...a: unknown[]) => prep(sql, a), first: async () => (db.prepare(sql).get(...(v as never[])) ?? null), all: async () => ({ results: db.prepare(sql).all(...(v as never[])) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(v as never[])).changes) } }) });
const env = { DB: { prepare: (q: string) => prep(q) } } as unknown as Env;
let clock = Math.floor(1.8e12 / STRETCH) * STRETCH + 5000, seq = 0; const due: { at: number; f: () => void; id: number }[] = []; Date.now = () => Math.floor(clock);
const later = (f: () => void, ms: number) => { due.push({ at: clock + ms, f, id: ++seq }); return seq; };
Object.assign(globalThis, { document: { hidden: false, addEventListener: () => {} }, window: { addEventListener: () => {}, setTimeout: later } }); globalThis.clearTimeout = ((id: number) => { const i = due.findIndex((d) => d.id === id); if (i >= 0) due.splice(i, 1); }) as typeof clearTimeout;
let down = false, lag = 45, requests = 0;
globalThis.fetch = (async (url: string, o: { body: string }) => { requests++; const wait = () => new Promise<void>((r) => later(r, lag + Math.random() * 20)); await wait(); if (down) throw new Error('offline'); const act = url.slice(url.lastIndexOf('/') + 1), b = JSON.parse(o.body) as Record<string, unknown>, r = act === 'join' ? await endlessJoin(env, b, '1.1.1.' + seq) : act === 'sync' ? await endlessSync(env, b) : await endlessLeave(env, b); const text = JSON.stringify(r.data); await wait(); return { json: async () => JSON.parse(text) }; }) as unknown as typeof fetch;
const { Endless } = await import('../src/bg/net');
await endlessSchema(env); await adminSchema(env);

interface Page { net: InstanceType<typeof Endless>; w: World; ev: Ev[]; play: (w: World, t: number) => Partial<Inp>; t: number; c: CharId }
const pages: Page[] = [];
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
async function pass(ticks: number) { for (let n = 0; n < ticks; n++) { clock += 1000 / 60; for (;;) { const i = due.findIndex((d) => d.at <= clock); if (i < 0) break; const [d] = due.splice(i, 1); d.f(); await flush(); } for (const p of pages) { const pre = p.net.before(p.w), inp: (Inp | null)[] = p.w.f.map(() => null); inp[0] = { ...idle(p.w.f[0].yaw), ...p.play(p.w, p.t++) }; const e = stepWorld(p.w, inp); p.net.after(p.w, e); p.ev.push(...pre, ...e); } } }
async function enter(c: CharId, bots = 0): Promise<Page> { const net = new Endless(bots), open = net.open(c, null, ''); for (let i = 0; i < 40; i++) await pass(1); await open; const t = net.turn, w = createWorld([{ char: c, name: 'You', bot: false }], 5, { map: t.map, hazards: false }); net.attach(w); const p: Page = { net, w, ev: [], play: () => ({}), t: 0, c }; pages.push(p); return p; }
const leave = (p: Page) => { p.net.close(); pages.splice(pages.indexOf(p), 1); };
const seen = (p: Page, q: Page) => p.w.f.find((f) => f.who === q.net.seat?.id && !f.gone), me = (p: Page) => p.w.f[0];
/** Stand two of them face to face on everybody's screen. */
async function meet(a: Page, b: Page, gap = 1.3) { for (const p of [a, b]) { const f = me(p); p.play = () => ({}); f.st = 'free'; f.hp = KITS[f.char].hp; f.inv = 0; f.ult = 0; f.y = 0; f.ground = true; f.cds = [0, 0, 0, 0]; f.vx = f.vy = f.vz = 0; f.serial++; } const z = pages[0].w.map === 'freight' ? -4 : pages[0].w.map === 'station' ? -6.6 : 0; Object.assign(me(a), { x: -4, z, yaw: Math.PI / 2 }); Object.assign(me(b), { x: -4 + gap, z, yaw: -Math.PI / 2 }); await pass(40); for (const p of [a, b]) { p.ev.length = 0; p.t = 0; } }

// ---- the clock decides the map
{ let twice = 0; const all = new Map<string, number>(); for (let n = 0, was = ''; n < 3000; n++) { const t = turnAt(n * STRETCH + 1); if (t.map === was) twice++; was = t.map; all.set(t.map, (all.get(t.map) ?? 0) + 1); } ok('the map changes on the clock and never repeats', twice === 0 && [...all.values()].every((v) => v === 1000), { twice, all: [...all] }); }
// ---- what the server lets through
{ const as = (owner: boolean) => cleanReport({ e: 1, b: [{ k: 'ea', c: 11 }], h: [] }, 'ea', 'Kid', true, owner).b[0].c; ok('only the owner can turn up as SHIP KING', as(true) === 11 && as(false) === 0, [as(true), as(false)]); }
{ const as = (owner: boolean) => cleanReport({ e: 1, b: [{ k: 'ea', c: 12 }], h: [] }, 'ea', 'Kid', true, owner).b[0].c; ok('only the owner can turn up as WOCKEE', as(true) === 12 && as(false) === 0, [as(true), as(false)]); }
{ const r = cleanReport({ e: 1, b: [{ k: 'ea', c: 2, m: '<b>x', p: [1, NaN, 9e9], h: 1e9 }, { k: 'eb', c: 1 }, { k: 'ea:1', c: 99 }], h: [{ n: 1, from: 'ea', to: 'eb', h: { dmg: 9999, stun: 9999, kb: 999, src: 'm1' } }, { n: 2, from: 'eb', to: 'ea', h: {} }, { n: 3, from: 'ea', to: 'ea:1', h: {} }] }, 'ea', 'Ash', false); ok('a report only speaks for its own fighters, in sane numbers', r.b.length === 1 && r.b[0].m === 'Ash' && r.b[0].p[1] === 0 && r.b[0].p[2] === 200 && r.h.length === 1 && r.h[0].h.dmg === 48 && r.h[0].h.stun === 130, r);
  const many = { ...r, h: Array.from({ length: 20 }, (_, n) => ({ ...r.h[0], n: n + 1 })) }; ok('nobody can hit for more than a real fighter could', pay(many, { n: 0, purse: PURSE.max, ok: [] }, 100, () => 2, false).h.length <= 6); ok('a blow from across the map does not count', pay(r, { n: 0, purse: 99, ok: [] }, 100, () => 80, false).h.length === 0);
  const once = pay(r, { n: 0, purse: 99, ok: [] }, 0, () => 2, false), again = pay(r, once, 0, () => 2, false); ok('a blow that is still being passed on is paid for once', once.h.length === 1 && again.h.length === 1 && again.purse === once.purse); }

// ---- two people
const a = await enter(0), b = await enter(1); await pass(60);
ok('two people see each other', !!seen(a, b) && !!seen(b, a) && a.net.people === 2 && a.net.seat!.room === b.net.seat!.room);
ok('the title screen can count them', ((await endlessCount(env)).data as { n: number }).n === 2);
await meet(a, b); { const g = seen(a, b)!, r = me(b); ok('and in the same place', Math.hypot(g.x - r.x, g.z - r.z) < 0.25 && g.char === 1, [g.x, r.x]); }
me(b).vx = 0; b.play = () => ({ mx: 0, mz: 0.7, aim: 0 }); await pass(50); { const g = seen(a, b)!, r = me(b); ok('walking is followed closely', Math.hypot(g.x - r.x, g.z - r.z) < 1.1, Math.hypot(g.x - r.x, g.z - r.z)); }

await meet(a, b); let hp = me(b).hp; a.play = () => ({ atk: true, aim: Math.PI / 2 }); await pass(150); a.play = () => ({}); await pass(60);
ok('a string lands on the other machine', me(b).hp < hp - 12 && b.ev.filter((e) => e.k === 'hit' && e.v === 0).length >= 3, { hp, now: me(b).hp, n: b.ev.filter((e) => e.k === 'hit').length });
ok('both machines agree about the damage', Math.abs(seen(a, b)!.hp - me(b).hp) < 1.5, [seen(a, b)!.hp, me(b).hp]); ok('and the one who threw it is unhurt', me(a).hp === KITS[0].hp, me(a).hp);

await meet(a, b); hp = me(b).hp; b.play = () => ({ block: true, aim: -Math.PI / 2 }); await pass(40); a.play = (_, t) => ({ atk: t < 50, aim: Math.PI / 2 }); await pass(80); ok('a guard holds over the network', me(b).hp === hp && b.ev.some((e) => e.k === 'block' || e.k === 'perfect'), me(b).hp);

await meet(a, b, 2.4); hp = me(b).hp; a.play = (_, t) => ({ skill: t === 0 ? 4 : 0, aim: Math.PI / 2 }); let held = 0; b.play = () => { if (me(b).st === 'held') held++; return {}; }; await pass(190);
ok('a throw grabs, carries and lets go', held > 15 && me(b).st !== 'held' && me(b).hp < hp - 8 && me(a).st !== 'grab', { held, st: me(b).st, hp: me(b).hp, a: me(a).st });

await meet(a, b, 1.5); const k0 = me(a).kills, d0 = me(b).deaths; me(b).hp = 18; await pass(30); a.t = 0; a.play = (_, t) => ({ skill: t === 0 ? 7 : 0, aim: Math.PI / 2 }); await pass(260);
ok('a finisher finishes somebody far away', a.ev.some((e) => e.k === 'finish') && b.ev.some((e) => e.k === 'finish') && me(b).deaths === d0 + 1, { a: a.ev.some((e) => e.k === 'finish'), b: b.ev.some((e) => e.k === 'finish'), d: me(b).deaths, hp: me(b).hp });
ok('the knockout counts once on both sides', me(a).kills === k0 + 1 && seen(b, a)!.kills === k0 + 1 && a.ev.filter((e) => e.k === 'ko').length === 1 && b.ev.filter((e) => e.k === 'ko').length === 1, { k: me(a).kills, far: seen(b, a)!.kills, koA: a.ev.filter((e) => e.k === 'ko'), koB: b.ev.filter((e) => e.k === 'ko'), ids: [a.net.seat!.id, b.net.seat!.id] });
ok('whoever did it takes a power', me(a).leak?.from === 1); await pass(300); ok('and the other one comes back', alive(me(b)) && !!seen(a, b) && alive(seen(a, b)!) && me(b).hp === KITS[1].hp);

// ---- special moves across the network, every open fighter
for (const c of [0, 1, 2, 3, 6, 7, 9] as CharId[]) { const p = await enter(c); leave(a.c === c && false ? a : p); void p; }
await pass(30); ok('people who leave are gone from every screen', a.w.f.filter((f) => f.net && !f.gone).length === 1 && a.net.people === 2, a.w.f.filter((f) => !f.gone).map((f) => f.who));
for (const s of [1, 2, 3] as const) { await meet(a, b, KITS[0].skills[s - 1].range > 5 ? 3 : 1.5); hp = me(b).hp; a.play = (_, t) => ({ skill: t === 0 ? s : 0, aim: Math.PI / 2 }); await pass(200); ok(`${KITS[0].skills[s - 1].name} connects over the network`, me(b).hp < hp && a.ev.length > 0, me(b).hp); }
await meet(b, a, 2.2); hp = me(a).hp; b.play = (_, t) => { return { skill: t === 0 ? 2 : 0, aim: Math.PI / 2 }; }; await pass(200); ok('and the other way round', a.ev.some((e) => e.k === 'hit' && e.v === 0 && e.dmg > 8), me(a).hp);

// ---- a third person watches
const c = await enter(6); await pass(60); Object.assign(me(c), { x: 9, z: -4, y: 0 }); await meet(a, b); c.ev.length = 0; a.play = () => ({ atk: true, aim: Math.PI / 2 }); await pass(160); a.play = () => ({});
ok('bystanders see the blows land', c.ev.some((e) => e.k === 'hit' && c.w.f[e.v].who === b.net.seat!.id) && c.ev.some((e) => e.k === 'swing'), c.ev.length); ok('but are not hit by them', me(c).hp === KITS[6].hp, [me(c).hp, me(c).x, me(c).z]);

// ---- a cheat
{ const s = b.net.seat!, far = { e: turnAt(clock).e, b: [{ k: s.id, c: 1, p: [0, 0, 0], h: 100, n: 1, s: 0 }], h: Array.from({ length: 24 }, (_, n) => ({ n: 5e5 + n, from: s.id, to: a.net.seat!.id, dx: 1, dz: 0, sid: '', fin: 0, h: { dmg: 999, stun: 20, kb: 1, up: 0, w: 1, src: 'm1' } })) };
  const r = await endlessSync(env, { id: s.id, token: 'nope', room: s.room, s: far }); ok('somebody else’s place cannot be used', r.status === 403); }

// ---- the connection goes, and comes back
down = true; await pass(60 * 9); ok('without a connection the fight goes on alone', !a.net.online && a.net.people === 1, [a.net.online, a.net.people]); down = false; await pass(60 * 8); ok('and it finds its way back', a.net.online && b.net.online && a.net.people === 3 && !!seen(a, b), { on: a.net.online, n: a.net.people });

// ---- bots keep an empty room busy, and make way
for (const p of [...pages]) leave(p); await pass(60);
const d = await enter(2, 4); await pass(200); const bots = (p: Page) => p.w.f.filter((f) => f.bot && !f.gone).length, far = (p: Page) => p.w.f.filter((f) => f.net && f.who?.includes(':') && !f.gone).length;
ok('alone, there are bots to fight', bots(d) === 4, bots(d)); requests = 0; await pass(600); ok('and the server is left in peace', requests < 15, requests);
const e = await enter(3, 4); await pass(150); ok('a second person sees the same bots and brings none', bots(e) === 0 && far(e) >= 3, { mine: bots(e), far: far(e) });
let landed = false; for (let go = 0; go < 5 && !landed; go++) { // the bot may block, or somebody else may step in
  const f = e.w.f.find((q) => q.net && q.who?.includes(':') && !q.gone && alive(q))!, r = d.w.f.find((q) => q.who === f.who)!; for (let n = 0; n < 6; n++) { r.st = 'free'; r.fz = 200; r.inv = 0; Object.assign(me(e), { x: r.x - 1.2, y: r.y, z: r.z, st: 'free', fz: 0, hp: 100 }); me(e).serial++; await pass(6); }
  const was = r.hp, out = r.deaths; await pass(20); r.fz = 200; r.hp = was; e.t = 0; e.play = () => ({ atk: true, aim: Math.PI / 2 }); await pass(60); e.play = () => ({}); landed = r.hp < was || r.deaths > out; await pass(60); }
ok('and can hit them', landed);
leave(d); await pass(240); ok('when the host leaves, somebody else looks after the bots', bots(e) >= 3 && e.net.people === 1, bots(e));

// ---- a full room, and the next map
const crowd: Page[] = []; for (let n = 0; n < ROOM; n++) crowd.push(await enter((n % 4) as CharId, 0)); ok('a full room opens a second one', new Set([...crowd, e].map((p) => p.net.seat!.room)).size === 2);
const before = e.net.turn; clock = (before.e + 1) * STRETCH + 50; await pass(5); ok('everybody moves on together', pages.every((p) => p.net.turn.map === e.net.turn.map) && e.net.turn.map !== before.map, [before, ...pages.map((p) => p.net.turn)]);
for (const p of pages) { const t = p.net.turn, w = createWorld([{ char: p.c, name: 'You', bot: false }], 9, { map: t.map, hazards: false }); p.w = w; p.net.attach(w); } await pass(90); const mates = crowd.filter((p) => p.net.seat!.room === crowd[1].net.seat!.room); ok('and finds each other there', mates.length > 3 && mates.every((p) => p.w.f.filter((f) => f.net && !f.gone && !f.who?.includes(':')).length === p.net.people - 1), mates.map((p) => [p.w.f.filter((f) => f.net && !f.gone).length, p.net.people]));
// ---- a room of your own
while (pages.length) leave(pages[0]); await pass(30);
{ const go = async (how: object): Promise<[string, InstanceType<typeof Endless>]> => { const net = new Endless(0); let out = '?'; void net.open(0, null, '', how as never).then((q) => { out = q; }); for (let i = 0; i < 60; i++) await pass(1); return [out, net]; };
  const [e1, host] = await go({ rules: { ...PLAIN, hp: 3, map: 'station', mood: 1, stay: 0, junk: 1 }, make: true }); ok('a private room has a code and keeps its rules', !e1 && /^[A-Z2-9]{5}$/.test(host.code) && host.rules!.hp === 3 && !('junk' in host.rules!), [e1, host.code, host.rules]);
  const [e2, pal] = await go({ code: host.code.toLowerCase() }); ok('a friend gets in with the code and plays by the same rules', !e2 && pal.seat!.room === host.seat!.room && pal.rules!.hp === 3 && pal.turn.map === 'station' && pal.turn.map === host.turn.map, [e2, pal.rules]);
  const [, other] = await go({}); ok('strangers do not end up in it', other.seat!.room !== host.seat!.room && !other.code && !other.rules, other.seat);
  const [e4, lost] = await go({ code: 'ZZZZZ' }); ok('a wrong code says so', /no room/.test(e4) && !lost.seat, e4);
  const many = await Promise.all(Array.from({ length: ROOM - 2 }, async (_, i) => (await endlessJoin(env, { code: host.code }, `7.7.7.${i}`)).data as { ok: boolean })), [e5] = await go({ code: host.code }); ok('a full room stays full', many.every((q) => q.ok) && /full/.test(e5), e5);
  requests = 0; const [e6, solo] = await go({ rules: { ...PLAIN, bots: 2 }, solo: true }); ok('playing alone never calls the server', !e6 && solo.alone && !solo.seat); for (const n of [host, pal, other, solo]) n.close(); }
if (bad) { console.log(`${bad} failed`); process.exit(1); } process.exit(0);
