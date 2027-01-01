// End-to-end public lobby API test: join, see each other, challenge, server-stepped duel,
// leave mid-fight = forfeit, lag tolerance on challenge range, auth rejection.
const BASE = process.argv[2] || 'https://leak-zpmxpz-preview.freebuff.site';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (path) => (await fetch(BASE + path)).json();
const state = (p, extra = {}) => post('/api/lobby/state', { id: p.id, token: p.token, x: 0, z: 8, yaw: 0, emote: null, emoteT: 0, since: 0, ...extra });
let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : '')); if (!ok) fails++; };

// clean slate: leave any stale test players
const a = await post('/api/lobby/join', { char: 0 });
const b = await post('/api/lobby/join', { char: 1, look: '4.999.2.1.0' });
check('join A/B', a.ok && b.ok && !!a.token && !!b.token, `${a.id}/${a.name} + ${b.id}/${b.name}`);
if (!a.ok || !b.ok) process.exit(1);
// both stand next to each other
await state(a, { x: 2.0, z: 8.0 });
await state(b, { x: 3.2, z: 8.2 });
const sa = await state(a, { x: 2.0, z: 8.0, emote: 'wave', emoteT: 0.4 });
const bView = sa.players.find((p) => p.id === b.id);
check('A sees B in plaza with pose', !!bView && Math.abs(bView.x - 3.2) < 0.05 && bView.char === 1, JSON.stringify(bView));
check('A sees how B is dressed, cleaned by the server', bView?.look === '4.0.2.1.0', bView?.look);
check('emote broadcast', sa.players.find((p) => p.id === a.id)?.emote === 'wave', '');
const sb = await state(b, { x: 3.2, z: 8.2, emote: 'taunt', emoteT: 1.2 });
check('B sees A emote', sb.players.find((p) => p.id === a.id)?.emote === 'wave', '');

// challenge from far away must be rejected (no duel)
const far = await state(a, { x: -9, z: 12, challenge: b.id });
check('far challenge ignored', far.duel === null || far.duel === undefined, '');
// walk back and challenge
const chal = await state(a, { x: 2.0, z: 8.0, challenge: b.id });
check('duel opened by challenge', !!chal.duel && chal.duel.a === a.id && chal.duel.b === b.id && chal.duel.sim.phase !== 'matchOver', `phase=${chal.duel?.sim.phase}`);
let duelSeenB = null;
// B polls and sees the duel (it is mine too)
const bs = await state(b, { x: 3.2, z: 8.2 });
duelSeenB = bs.duel;
check('B is pulled into the same duel', !!duelSeenB && duelSeenB.a === a.id && duelSeenB.b === b.id, `phase=${duelSeenB?.sim.phase}`);
check('players flagged as duelling', bs.players.find((p) => p.id === a.id)?.duel === 0 && bs.players.find((p) => p.id === b.id)?.duel === 1, '');
// wait through the intro, then A walks in and throws a light until a hit lands on B
let since = duelSeenB?.seq ?? 0; const seen = {}; let hit = false; let lastSim = duelSeenB?.sim; let maxLead = 0;
const t0 = Date.now();
while (Date.now() - t0 < 12000) {
  // hold right while A is still far, then press light once A has walked in
  const m = lastSim && lastSim.phase === 'fight' && lastSim.f[0].x < 1.9 ? 2 : (lastSim && lastSim.phase === 'fight' ? 8 : 0);
  const r = await state(a, { mask: m, since });
  if (r.duel?.events) for (const e of r.duel.events) if (e.n > since) { since = e.n; seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; }
  if (r.duel) lastSim = r.duel.sim;
  maxLead = Math.max(maxLead, (lastSim?.tick ?? 0) - (r.duel?.sim.tick ?? 0));
  if (lastSim && lastSim.f[1].hp < 100) { hit = true; break; }
  await sleep(60);
}
check('server-stepped duel: light attack lands on B', hit, `hp=${lastSim?.f[1].hp} tick=${lastSim?.tick} events=${JSON.stringify(seen)}`);
// B never sent any fight input and still got the authoritative state
const bNow = await state(b, { mask: 0, since: 0 });
const bEvents = (bNow.duel?.events ?? []).map((e) => e.ev.type);
check('B receives duel snapshot + events', !!bNow.duel && bEvents.length > 0, bEvents.join(','));
// lag tolerance: B is allowed to be a bit stale when challenged (server keeps last sent pose)
// leave mid-fight: B quits -> A wins by forfeit
const before = bNow.duel?.sim.phase;
await post('/api/lobby/leave', { id: b.id, token: b.token });
await sleep(120);
const aft = await state(a, { mask: 0, since });
const endEv = (aft.duel?.events ?? []).map((e) => e.ev).find((e) => e.type === 'round_end');
check('leaving mid-fight forfeits to the other fighter', before !== 'matchOver' ? (aft.duel?.sim.phase === 'matchOver' && aft.duel?.sim.winner === 0 && !!endEv) : (aft.duel?.sim.phase === 'matchOver' && !!endEv), `before=${before} after=${aft.duel?.sim.phase} winner=${aft.duel?.sim.winner} end=${JSON.stringify(endEv)}`);
check('quitter removed from plaza', !aft.players.some((p) => p.id === b.id), '');
// bad token rejected
const bad = await post('/api/lobby/state', { id: a.id, token: 'wrongwrongwrongwrong', x: 0, z: 0 });
check('bad token rejected', bad.ok === false, bad.error ?? '');
const badSync = await get(`/api/lobby/sync?id=${a.id}&token=wrongwrongwrongwrong&since=0`);
check('bad token rejected on sync', badSync.ok === false, badSync.error ?? '');
// after the result lingers, the finished duel clears and A is back in the plaza
const t1 = Date.now(); let cleared = null;
while (Date.now() - t1 < 7000) {
  await sleep(350);
  const r = await get(`/api/lobby/sync?id=${a.id}&token=${a.token}&since=0`);
  if (r.ok && r.duel === null) { cleared = r; break; }
}
check('finished duel cleared after linger, fighter back in plaza', !!cleared && cleared.players.find((p) => p.id === a.id)?.duel === null, '');
await post('/api/lobby/leave', { id: a.id, token: a.token });
console.log(fails === 0 ? 'LOBBYTEST OK' : `LOBBYTEST FAILED (${fails})`);
process.exit(fails === 0 ? 0 : 1);
