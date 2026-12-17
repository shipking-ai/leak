// Simple online opponent bot: joins a room code and plays CABLE through the public referee API.
// Usage: node scripts/bot.mjs <baseUrl> <CODE> [seconds]
const BASE = process.argv[2] || 'https://leak-zpmxpz.freebuff.site';
const CODE = (process.argv[3] || '').toUpperCase();
const SECONDS = Number(process.argv[4] || 45);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (path) => (await fetch(BASE + path)).json();
if (!CODE) { console.log('no code'); process.exit(1); }
const joined = await post('/api/rooms/join', { code: CODE });
if (!joined.ok) { console.log('join failed', joined.error); process.exit(1); }
const me = { code: CODE, side: 1, token: joined.token };
console.log('bot joined', CODE, 'as CABLE');
let since = 0, lastHeld = -1, lastPress = 0, lastLog = 0;
const t0 = Date.now();
const counts = {};
while (Date.now() - t0 < SECONDS * 1000) {
  const s = await get(`/api/rooms/sync?code=${CODE}&side=1&token=${me.token}&since=${since}`);
  if (!s.ok) { console.log('sync error', s.error); break; }
  for (const e of s.events ?? []) { if (e.n > since) { since = e.n; counts[e.ev.type] = (counts[e.ev.type] ?? 0) + 1; } }
  const st = s.state;
  if (st.phase === 'fight') {
    const dx = st.f[0].x - st.f[1].x;
    const dist = Math.abs(dx);
    const dir = dx >= 0 ? 2 : 1; // right / left
    let mask = 0;
    const now = Date.now();
    if (dist > 1.9) mask = dir;
    else if (now - lastPress > 420) { mask = 8; lastPress = now; }
    if (mask !== lastHeld || (mask & 3)) {
      const r = await post('/api/rooms/input', { code: CODE, side: 1, token: me.token, mask, since });
      for (const e of r.events ?? []) { if (e.n > since) { since = e.n; counts[e.ev.type] = (counts[e.ev.type] ?? 0) + 1; } }
      lastHeld = mask;
    }
  }
  if (Date.now() - lastLog > 3000) {
    lastLog = Date.now();
    console.log('bot', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'phase', st.phase, 'tick', st.tick, 'x', [st.f[0].x.toFixed(2), st.f[1].x.toFixed(2)], 'hp', [st.f[0].hp, st.f[1].hp], 'events', JSON.stringify(counts));
  }
  if (st.phase === 'matchOver') { console.log('bot: match over, winner', st.winner); break; }
  await sleep(85);
}
console.log('bot done', JSON.stringify(counts));
