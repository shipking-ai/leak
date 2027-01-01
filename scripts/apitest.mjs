// End-to-end referee API smoke test against a running LEAK deployment.
const BASE = process.argv[2] || 'https://leak-zpmxpz-preview.freebuff.site';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => (await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const get = async (path) => (await fetch(BASE + path)).json();

const created = await post('/api/rooms/create', { char: 5, look: '3.2.1.1.2' });
if (!created.ok) { console.log('create failed', created); process.exit(1); }
const code = created.code;
const joined = await post('/api/rooms/join', { code, look: '<img src=x>' });
if (joined.looks?.join() !== '3.2.1.1.2,0.0.0.0.0') { console.log('FAIL looks', joined.looks); process.exit(1); }
console.log('room', code, 'joined', joined.ok, 'side', joined.side);
const p1 = { code, side: 0, token: created.token };
const p2 = { code, side: 1, token: joined.token };
let since1 = 0, since2 = 0;
const seen = {};
let last = null;
const t0 = Date.now();
let sentLight = false, p1Sync = null, hitChecked = false;
const countEvents = (r) => { for (const e of r.events ?? []) { if (e.n > since1) { since1 = e.n; seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; } } };
while (Date.now() - t0 < 6000) {
  const t = Date.now() - t0;
  // both sides poll
  const [s1, s2] = await Promise.all([
    get(`/api/rooms/sync?code=${code}&side=0&token=${p1.token}&since=${since1}`),
    get(`/api/rooms/sync?code=${code}&side=1&token=${p2.token}&since=${since2}`),
  ]);
  for (const e of s1.events ?? []) { if (e.n > since1) since1 = e.n; }
  for (const e of s2.events ?? []) { if (e.n > since2) { since2 = e.n; if (e.n > since1) seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; } }
  for (const e of s1.events ?? []) { if (e.n > since2) seen[e.ev.type] = (seen[e.ev.type] ?? 0) + 1; }
  last = s1.ok ? s1 : s2;
  const cur = last.state;
  if (globalThis.__verbose) console.log(' iter', t, 'tick', cur?.tick, 'phase', cur?.phase, 'x', cur?.f[0].x.toFixed(2), 'hp', cur?.f[1].hp, 'rt', Date.now() - t0 - t);
  if (cur && cur.phase === 'fight') {
    if (cur.f[0].x < 1.9) {
      const r = await post('/api/rooms/input', { code, side: 0, token: p1.token, mask: 2, since: since1 });
      countEvents(r);
    } else if (!sentLight) {
      sentLight = true;
      const r = await post('/api/rooms/input', { code, side: 0, token: p1.token, mask: 8, since: since1 });
      countEvents(r); if (r.state) p1Sync = r.state;
    }
    if (cur.f[1].hp < 100) { hitChecked = true; }
    if (hitChecked && t > 3500) break;
  }
  await sleep(85);
}
const st = last.state;
console.log('hit happened:', hitChecked, 'p1Sync hp:', p1Sync?.f[1].hp ?? 'n/a');
console.log('final tick', st.tick, 'phase', st.phase, 'x', [st.f[0].x.toFixed(2), st.f[1].x.toFixed(2)], 'hp', [st.f[0].hp, st.f[1].hp], 'events', JSON.stringify(seen));
// bad token must be rejected
const bad = await get(`/api/rooms/sync?code=${code}&side=0&token=wrongwrongwrong&since=0`);
const full = await post('/api/rooms/join', { code });
console.log('auth check badToken=', bad.ok, 'fullJoin=', full.ok, full.error);
