// Online referee test for BLASTFORGE: char pick, jump bit, patch sync, Awakening drain sync.
const BASE = process.argv[2] || 'https://leak-zpmxpz-preview.freebuff.site';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (path) => (await fetch(BASE + path)).json();
const LEFT = 1, RIGHT = 2, LIGHT = 8, HEAVY = 16, AWAKEN = 64, JUMP = 256;

const created = await post('/api/rooms/create', { char: 2 });
if (!created.ok) { console.log('create failed', created); process.exit(1); }
const code = created.code;
const joined = await post('/api/rooms/join', { code, char: 2 });
if (!joined.ok) { console.log('join failed', joined); process.exit(1); }
const p1 = { code, side: 0, token: created.token };
const p2 = { code, side: 1, token: joined.token };
let since = [0, 0];
const seen = {};
let s = [null, null];
let lastSend = [0, 0];

async function sync(side) {
  const r = await get(`/api/rooms/sync?code=${code}&side=${side}&token=${side === 0 ? p1.token : p2.token}&since=${since[side]}`);
  if (r && r.state) s[side] = r.state;
  for (const e of r.events ?? []) if (e.n > since[side]) { since[side] = e.n; seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; }
  return r;
}
async function syncBoth() { await sync(0); await sync(1); return s[0]; }
async function send(side, mask, force = false) {
  const now = Date.now();
  if (!force && mask && now - lastSend[side] < 70) return;
  lastSend[side] = now;
  const r = await post('/api/rooms/input', { code, side, token: side === 0 ? p1.token : p2.token, mask, since: since[side] });
  if (r && r.state) s[side] = r.state;
  for (const e of r.events ?? []) if (e.n > since[side]) { since[side] = e.n; seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; }
}

await syncBoth();
const t0 = Date.now();
while (s[0].phase !== 'fight' && Date.now() - t0 < 6000) { await sleep(90); await syncBoth(); }
console.log('room', code, 'chars host', s[0].f.map((f) => f.char), 'chars join', s[1].f.map((f) => f.char), 'phase', s[0].phase);

// Jump input bit (256) reaches the referee sim.
await send(0, JUMP, true);
let jumpOk = false;
for (let i = 0; i < 15 && !jumpOk; i++) { await sleep(60); await syncBoth(); if (s[0].f[0].y > 0.25) jumpOk = true; }
await sleep(900);

// Walk host toward the joiner, slam, and check the patch state on both clients.
async function walkHostToRange(maxDist = 2.5) {
  for (let i = 0; i < 80; i++) {
    await syncBoth();
    const st = s[0];
    if (st.phase !== 'fight') return;
    const f = st.f[0], o = st.f[1];
    if (o.state !== 'idle' && o.state !== 'hit') { await send(0, 0, true); await sleep(80); continue; }
    const dx = o.x - f.x;
    if (Math.abs(dx) > maxDist) {
      const dir = dx > 0 ? 1 : -1;
      await send(0, dir > 0 ? RIGHT : LEFT, true);
      await sleep(70);
    } else {
      await send(0, 0, true);
      // Since separation keeps them at >=1.02, make sure host faces the joiner and is actionable.
      if (f.state === 'idle' || f.state === 'block') { await syncBoth(); if (s[0].f[0].state === 'idle' || s[0].f[0].state === 'block') return; }
    }
  }
}

let patchInfo = null;
await walkHostToRange(2.5);
await send(0, HEAVY, true);
for (let i = 0; i < 60; i++) {
  await sleep(50);
  await syncBoth();
  const a = s[0], b = s[1];
  if (a.f[0].patchTicks > 0) {
    patchInfo = { ticks0: a.f[0].patchTicks, ticks1: b.f[0].patchTicks, patchX0: +a.f[0].patchX.toFixed(2), patchX1: +b.f[0].patchX.toFixed(2), patchR0: a.f[0].patchR, hp1: a.f[1].hp, hp1OnOther: b.f[1].hp };
    break;
  }
}
console.log('jumpOk', jumpOk, 'patch', JSON.stringify(patchInfo), 'heavy_impact', seen.heavy_impact ?? 0);

// Walk the joiner into the burning patch to verify burn damage reaches both clients.
let burnInfo = null;
if (patchInfo) {
  for (let i = 0; i < 35; i++) {
    await syncBoth();
    const st = s[0]; const o = st.f[1], f = st.f[0];
    if (st.phase !== 'fight' || st.f[0].patchTicks <= 0) break;
    if (o.state === 'idle' || o.state === 'block') {
      const dx = f.patchX - o.x;
      if (Math.abs(dx) > 0.7) await send(1, dx > 0 ? RIGHT : LEFT, true); else await send(1, 0, true);
    }
    if ((seen.burn ?? 0) > 0 && !burnInfo) burnInfo = { burnEvents: seen.burn, hp1: +s[0].f[1].hp.toFixed(1), hp1Other: +s[1].f[1].hp.toFixed(1) };
    await sleep(70);
  }
  await send(1, 0, true);
}
console.log('burn', JSON.stringify(burnInfo), 'burnEvents', seen.burn ?? 0);

// Build Awakening meter by landing ground slams, then Awaken and verify drain syncs to both players.
let lastMeter = -1, guard = 0;
while (s[0].phase !== 'matchOver' && s[0].f[0].meter < 100 && guard++ < 16) {
  await syncBoth();
  const st = s[0];
  if (st.phase !== 'fight') { await sleep(250); continue; }
  if (st.f[0].state !== 'idle' && st.f[0].state !== 'block') { await sleep(100); continue; }
  await walkHostToRange(2.5);
  await syncBoth();
  if (s[0].f[0].state !== 'idle') { await sleep(100); continue; }
  await send(0, HEAVY, true);
  lastMeter = s[0].f[0].meter;
  for (let i = 0; i < 40; i++) { await sleep(80); await syncBoth(); if (s[0].f[0].state === 'idle' && s[0].f[0].meter !== lastMeter) break; }
  console.log('  slam cycle', guard, 'phase', s[0].phase, 'round', s[0].round, 'meter', +s[0].f[0].meter.toFixed(1), 'hp', [s[0].f[0].hp, +s[0].f[1].hp.toFixed(1)], 'seen', JSON.stringify(seen));
}
while (s[0].phase !== 'fight' && s[0].phase !== 'matchOver' && guard++ < 60) { await sleep(150); await syncBoth(); }
// Top up the last few meter points with light punches (6 dmg -> ~5 meter each).
for (let lg = 0; lg < 30 && s[0].phase !== 'matchOver' && s[0].f[0].meter < 100; lg++) {
  await syncBoth();
  if (s[0].phase !== 'fight') { await sleep(250); continue; }
  const f = s[0].f[0], o = s[0].f[1];
  if (f.state === 'idle' && (o.state === 'idle' || o.state === 'hit')) {
    if (Math.abs(o.x - f.x) > 2.0) await walkHostToRange(1.9); else await send(0, LIGHT, true);
  }
  await sleep(180);
  await syncBoth();
}
while (s[0].phase !== 'fight' && s[0].phase !== 'matchOver') { await sleep(150); await syncBoth(); }
await syncBoth();
console.log('before awaken: phase', s[0].phase, 'meter', +s[0].f[0].meter.toFixed(1), 'hpHost', +s[0].f[0].hp.toFixed(2), 'events', JSON.stringify(seen));
let awInfo = null;
if (s[0].phase === 'fight' && s[0].f[0].meter >= 100 && s[0].f[0].hp >= 15) {
  // wait until actionable
  for (let i = 0; i < 30; i++) { await syncBoth(); const f = s[0].f[0]; if (f.state === 'idle' || f.state === 'block') break; await sleep(80); }
  await send(0, AWAKEN, true);
  for (let i = 0; i < 20; i++) { await sleep(60); await syncBoth(); if (s[0].f[0].awakenTicks > 0) break; }
  const a0 = { t: s[0].f[0].awakenTicks, hp0: s[0].f[0].hp, hp1: s[1].f[0].hp };
  await sleep(1800);
  await syncBoth();
  const a1 = { t0: s[0].f[0].awakenTicks, t1: s[1].f[0].awakenTicks, hp0: +s[0].f[0].hp.toFixed(2), hp1: +s[1].f[0].hp.toFixed(2), hostHp: +s[1].f[0].hp.toFixed(2) };
  awInfo = { started: a0, after: a1, awakenEvents: seen.awaken ?? 0, hpDropped: +(a0.hp0 - a1.hp0).toFixed(2), bothSame: Math.abs(s[0].f[0].awakenTicks - s[1].f[0].awakenTicks) <= 1 && Math.abs(s[0].f[0].hp - s[1].f[0].hp) < 0.05 };
}
console.log('AWAKEN SYNC', JSON.stringify(awInfo));
console.log('events', JSON.stringify(seen));
