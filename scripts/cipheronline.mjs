// Online referee test for CIPHER (piece 4 review): a 3 vs 3 room, a mixed 3 vs 2 room with Rewrite Step
// over the wire, and the lobby duel side paths (CIPHER as challenger = side 0 green, CIPHER as target =
// side 1 magenta) plus a rejoin after a finished CIPHER duel.
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (path) => (await fetch(BASE + path)).json();
const LEFT = 1, RIGHT = 2, LIGHT = 8, HEAVY = 16;
let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : '')); if (!ok) fails++; };

function roomClient(created, joined) {
  const code = created.code;
  const tok = [created.token, joined.token];
  const since = [0, 0]; const seen = {}; const st = [null, null]; const lastSend = [0, 0];
  const keep = (r, side) => { if (r && r.state) st[side] = r.state; for (const e of r.events ?? []) if (e.n > since[side]) { since[side] = e.n; seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; } };
  const sync = async (side) => keep(await get(`/api/rooms/sync?code=${code}&side=${side}&token=${tok[side]}&since=${since[side]}`), side);
  const syncBoth = async () => { await sync(0); await sync(1); return st[0]; };
  const send = async (side, mask, force = false) => { const now = Date.now(); if (!force && mask && now - lastSend[side] < 70) return; lastSend[side] = now; keep(await post('/api/rooms/input', { code, side, token: tok[side], mask, since: since[side] }), side); };
  return { code, st, seen, sync, syncBoth, send };
}
async function waitFight(c) { const t0 = Date.now(); while (c.st[0]?.phase !== 'fight' && Date.now() - t0 < 6000) { await sleep(90); await c.syncBoth(); } }
async function walk(c, side, maxDist) {
  for (let i = 0; i < 80; i++) {
    await c.sync(side);
    const s = c.st[side]; if (!s || s.phase !== 'fight') return;
    const f = s.f[side], o = s.f[1 - side];
    const dx = o.x - f.x;
    if (Math.abs(dx) <= maxDist) return;
    await c.send(side, dx > 0 ? RIGHT : LEFT, true);
    await sleep(60);
  }
}

// ---- Room A: CIPHER vs CIPHER mirror ----
const a3 = await post('/api/rooms/create', { char: 3 });
const j3 = await post('/api/rooms/join', { code: a3.code, char: 3 });
check('room create/join with CIPHER on both sides', a3.ok && j3.ok && a3.state.f[0].char === 3 && j3.state.f[1].char === 3, `host=${a3.state.f.map((f) => f.char)} join=${j3.state.f.map((f) => f.char)}`);
const rA = roomClient(a3, j3);
await rA.sync(1); await waitFight(rA);
const wire = ['rewriteCd', 'recoverLock', 'echoes'].every((k) => k in rA.st[0].f[0] && k in rA.st[1].f[1]);
check('CIPHER mirror room: state fields and HP travel over the wire', wire && rA.st[0].f[0].hp === 90 && rA.st[1].f[1].hp === 90 && Array.isArray(rA.st[0].f[0].echoes), `host=${JSON.stringify({ hp: rA.st[0].f.map((f) => f.hp), cd: rA.st[0].f[0].rewriteCd, echoes: rA.st[0].f[0].echoes })}`);
await walk(rA, 0, 1.7);
let hp0 = rA.st[0].f[1].hp, hit = false;
for (let i = 0; i < 40 && !hit; i++) {
  await rA.send(0, LIGHT, true); await sleep(70); await rA.syncBoth();
  if (rA.st[0].f[1].hp < hp0 || (rA.seen.hit ?? 0) > 0) hit = true;
}
await rA.syncBoth();
const mirrorAgree = rA.st[0].f[0].hp === rA.st[1].f[0].hp && rA.st[0].f[1].hp === rA.st[1].f[1].hp && rA.st[0].f[1].char === rA.st[1].f[1].char && rA.st[0].f[0].char === rA.st[1].f[0].char;
check('CIPHER mirror room: a light hit lands and both clients agree', hit && rA.st[0].f[1].hp < hp0 && mirrorAgree && (rA.seen.hit ?? 0) > 0, `hp=${rA.st[0].f.map((f) => f.hp)} seen=${JSON.stringify(rA.seen)}`);

// ---- Room B: mixed room, CIPHER host vs BLASTFORGE joiner ----
const a32 = await post('/api/rooms/create', { char: 3 });
const j32 = await post('/api/rooms/join', { code: a32.code, char: 2 });
const rB = roomClient(a32, j32);
await rB.sync(1); await waitFight(rB);
check('mixed room: CIPHER host (side 0) vs BLASTFORGE joiner (side 1)', a32.ok && j32.ok && rB.st[0].f[0].char === 3 && rB.st[0].f[1].char === 2 && rB.st[1].f[1].char === 2, `host=${rB.st[0].f.map((f) => f.char)} join=${rB.st[1].f.map((f) => f.char)}`);
await walk(rB, 0, 2.9);
await rB.send(0, HEAVY, true);
let rewrote = false;
for (let i = 0; i < 30 && !rewrote; i++) { await sleep(70); await rB.syncBoth(); if ((rB.seen.rewrite ?? 0) > 0) rewrote = true; }
// The teleport event fires on tick 11 of the heavy and the strike lands on tick 12 (about 17 ms later),
// so the snapshot that first carries "rewrite" still shows full HP. Wait for the hit before checking.
for (let i = 0; i < 20 && rB.st[0].f[1].hp > 87; i++) { await sleep(70); await rB.syncBoth(); }
await rB.syncBoth();
const cdH = rB.st[0].f[0].rewriteCd, cdJ = rB.st[1].f[0].rewriteCd;
check('Rewrite Step fires on the referee and the cooldown shows on both clients', rewrote && cdH > 0 && cdJ > 0 && Math.abs(cdH - cdJ) <= 2 && rB.st[0].f[1].hp <= 87, `cd host=${cdH} join=${cdJ} hp=${rB.st[0].f.map((f) => f.hp)} seen=${JSON.stringify(rB.seen)}`);

// ---- Lobby: duel side and label paths, forfeit, linger and rejoin ----
const lstate = (p, extra = {}) => post('/api/lobby/state', { id: p.id, token: p.token, x: 0, z: 8, yaw: 0, emote: null, emoteT: 0, since: 0, ...extra });
const la = await post('/api/lobby/join', { char: 3 });
const lb = await post('/api/lobby/join', { char: 2 });
await lstate(la, { x: 2.0, z: 8.0 }); await lstate(lb, { x: 3.1, z: 8.1 });
const duelRes = await lstate(la, { x: 2.0, z: 8.0, challenge: lb.id });
const d = duelRes.duel;
check('lobby duel: CIPHER challenger is side 0, BLASTFORGE side 1', !!d && d.a === la.id && d.b === lb.id && d.sim.f[0].char === 3 && d.sim.f[1].char === 2, `chars=${d ? d.sim.f.map((f) => f.char) : null} phase=${d?.sim.phase}`);
await post('/api/lobby/leave', { id: la.id, token: la.token });
await sleep(150);
const mid = await lstate(lb, { x: 3.1, z: 8.1 });
check('CIPHER leaving mid-duel forfeits to BLASTFORGE', mid.duel?.sim.phase === 'matchOver' && mid.duel?.sim.winner === 1, `phase=${mid.duel?.sim.phase} winner=${mid.duel?.sim.winner}`);
const t1 = Date.now(); let cleared = null;
while (Date.now() - t1 < 8000) { await sleep(350); const r = await get(`/api/lobby/sync?id=${lb.id}&token=${lb.token}&since=0`); if (r.ok && r.duel === null) { cleared = r; break; } }
check('finished CIPHER duel clears after the linger', !!cleared, cleared ? 'duel=null' : 'still lingering');
const la2 = await post('/api/lobby/join', { char: 3 });
await lstate(lb, { x: 3.1, z: 8.1 }); await lstate(la2, { x: 2.1, z: 8.0 });
const duel2 = await lstate(lb, { x: 3.1, z: 8.1, challenge: la2.id });
const d2 = duel2.duel;
check('lobby rejoin: CIPHER back in the plaza and in a new duel as side 1', !!d2 && d2.a === lb.id && d2.b === la2.id && d2.sim.f[0].char === 2 && d2.sim.f[1].char === 3 && d2.sim.phase !== 'matchOver', `chars=${d2 ? d2.sim.f.map((f) => f.char) : null} phase=${d2?.sim.phase}`);
await post('/api/lobby/leave', { id: lb.id, token: lb.token });
await post('/api/lobby/leave', { id: la2.id, token: la2.token });
console.log(fails === 0 ? 'CIPHERONLINE OK' : `CIPHERONLINE FAILED (${fails})`);
process.exit(fails === 0 ? 0 : 1);
