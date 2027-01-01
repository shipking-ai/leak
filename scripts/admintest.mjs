// Admin accounts and powers, against a LOCAL referee with a fresh database only.
//   LEAK_SETUP_KEY=<the owner's setup key> node scripts/admintest.mjs http://127.0.0.1:8787
const BASE = process.argv[2] ?? 'http://127.0.0.1:8787', KEY = process.env.LEAK_SETUP_KEY ?? ''; if (!/127\.0\.0\.1|localhost/.test(BASE)) throw new Error('local referee only');
let bad = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d}`); if (!ok) bad++; };
const post = async (p, b, ip = '10.0.0.1') => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
const A = (act, b, ip) => post('/api/admin/' + act, b, ip), sleep = (t) => new Promise((r) => setTimeout(r, t));
check('nobody is admin at first', (await A('status', {})).setup === true);
check('wrong setup key is refused', (await A('setup', { key: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE', user: 'evil', pass: 'longenough123' }, '9.9.9.9')).status === 403);
check('weak password is refused', !(await A('setup', { key: KEY, user: 'boss', pass: 'short' })).ok);
const own = await A('setup', { key: KEY, user: 'Boss', pass: 'correct horse battery' }); check('owner created', own.ok && own.role === 'owner' && own.user === 'boss', own.error ?? '');
check('setup closes for good', (await A('setup', { key: KEY, user: 'two', pass: 'longenough123' }, '9.9.9.8')).status === 403);
check('wrong password is refused', (await A('login', { user: 'boss', pass: 'nope nope nope' }, '7.7.7.7')).status === 403);
const guesses = await Promise.all(Array.from({ length: 14 }, (_, i) => A('login', { user: 'boss', pass: 'guess number ' + i }, '6.6.6.6'))); check('guessing locks out, even in parallel', guesses.filter((g) => g.status === 403).length <= 8 && guesses.some((g) => g.status === 429), guesses.map((g) => g.status).join(' '));
check('locked out even with the right password', (await A('login', { user: 'boss', pass: 'correct horse battery' }, '6.6.6.6')).status === 429);
check('owner can still sign in elsewhere', (await A('login', { user: 'boss', pass: 'correct horse battery' })).ok);
const add = await A('add', { token: own.token, user: 'helper', pass: 'helper password' }); check('owner adds an admin', add.ok && add.admins.length === 2);
const h = await A('login', { user: 'helper', pass: 'helper password' }, '10.0.0.2'); check('new admin signs in', h.ok && h.role === 'admin');
check('admin cannot add admins', (await A('add', { token: h.token, user: 'x123', pass: 'longenough123' })).status === 403); check('admin cannot remove the owner', (await A('remove', { token: h.token, user: 'boss' })).status === 403);
const j = (char, ip) => post('/api/lobby/join', { char }, ip), st = (p, e = {}, ip) => post('/api/lobby/state', { id: p.id, token: p.token, x: 0, z: 10, yaw: 0, emote: null, emoteT: 0, since: 0, warp: 0, ...e }, ip);
const a = await j(0, '10.0.0.2'), b = await j(1, '10.0.0.3'); check('two people join the plaza', a.ok && b.ok);
for (const act of ['link', 'kick', 'ban', 'bring', 'say', 'weather', 'stop', 'rooms', 'bans', 'admins', 'password']) check(`no token, no ${act}`, (await A(act, { id: b.id, seat: b.token, god: true, text: 'hi', pass: 'longenough123', token: 'f'.repeat(64) })).status === 401);
const fake = await st(b, { admin: { god: true, power: true }, god: true }); check('a player cannot make themselves admin', !fake.players.find((p) => p.id === b.id).admin);
check('admin links to their seat', (await A('link', { token: h.token, id: a.id, seat: a.token, god: true, power: true, nocd: true })).ok); check('admin cannot link to a seat that is not theirs', (await A('link', { token: h.token, id: b.id, seat: 'x'.repeat(24), god: true })).status === 403);
const s1 = await st(b); check('others see who is admin', s1.players.find((p) => p.id === a.id).admin === true); check('addresses and tokens stay private', !/"ip"|token|"user"/.test(JSON.stringify(s1)));
await A('say', { token: h.token, text: 'Tournament <b>at 8</b>' }); await A('weather', { token: h.token, rain: 'off' }); await A('bring', { token: h.token, id: b.id, x: 5, z: 12 });
const s2 = await st(b); check('message, weather and move arrive', s2.notice?.text.includes('Tournament') && !s2.notice.text.includes('<') && s2.rain === 'off' && s2.warp?.x === 5 && s2.players.find((p) => p.id === b.id).x === 5);
check('then they can walk again', (await st(b, { x: 6, z: 12, warp: s2.warp.n })).players.find((p) => p.id === b.id).x === 6);
await st(a, { x: 5, z: 12 }); const d0 = await st(a, { x: 5, z: 12, challenge: b.id }); check('admin starts a fight', !!d0.duel);
let admMin = 1e9; for (let i = 0; i < 60; i++) {
  const [x, y] = await Promise.all([st(a, { mask: 0 }), st(b, { mask: i % 3 === 0 ? 1 << 2 : 0 })]), d = x.duel ?? y.duel; if (!d || d.sim.phase === 'matchOver') break;
  if (d.sim.phase === 'fight') admMin = Math.min(admMin, d.sim.f[0].hp); await sleep(20);
}
check('god mode holds in an online duel', admMin >= 99, `lowest ${admMin}`);
check('fight can be stopped', (await A('stop', { token: h.token })).ok);
check('admins cannot be kicked', (await A('kick', { token: own.token, id: a.id })).status === 403);
check('kick works', (await A('kick', { token: h.token, id: b.id })).ok && !(await st(b)).ok); check('kicked player cannot come straight back', (await j(1, '10.0.0.3')).status === 403); check('nor open a private room', (await post('/api/rooms/create', { char: 0 }, '10.0.0.3')).status === 403);
const bl = await A('bans', { token: h.token }); check('ban list shows them', bl.bans.length === 1); await A('bans', { token: h.token, lift: bl.bans[0].ip }); check('and they can be let back in', (await j(1, '10.0.0.3')).ok);
{ const ch = async (body, ip) => { const r = await post('/api/rooms/create', body, ip), g = await post('/api/lobby/join', body, ip), v = await st(g, {}, ip); return [r.sim?.f?.[0]?.char ?? r.chars?.[0] ?? null, v.players.find((p) => p.id === g.id)?.char]; }; const no = await ch({ char: 11 }, '10.0.0.7'), adm = await ch({ char: 11, admin: h.token }, '10.0.0.8'), yes = await ch({ char: 11, admin: own.token }, '10.0.0.9'); check('only the owner can be SHIP KING', no[1] === 0 && adm[1] === 0 && yes[1] === 11, JSON.stringify([no, adm, yes])); }
{ const ch = async (body, ip) => { const r = await post('/api/rooms/create', body, ip), g = await post('/api/lobby/join', body, ip), v = await st(g, {}, ip); return [r.sim?.f?.[0]?.char ?? r.chars?.[0] ?? null, v.players.find((p) => p.id === g.id)?.char]; }; const no = await ch({ char: 12 }, '10.0.1.7'), adm = await ch({ char: 12, admin: h.token }, '10.0.1.8'), yes = await ch({ char: 12, admin: own.token }, '10.0.1.9'); check('only the owner can be WOCKEE', no[1] === 0 && adm[1] === 0 && yes[1] === 12, JSON.stringify([no, adm, yes])); }
const room = await post('/api/rooms/create', { char: 0 }, '10.0.0.4'); const rs = await A('rooms', { token: h.token, close: room.code }); check('rooms can be closed', rs.ok && !rs.rooms.some((r) => r.code === room.code));
await A('remove', { token: own.token, user: 'helper' }); check('removed admin loses access at once', (await A('say', { token: h.token, text: 'x' })).status === 401); check('and their badge', !(await st(a)).players.find((p) => p.id === a.id)?.admin);
const pw = await A('password', { token: own.token, pass: 'a brand new password' }); check('password change signs out old sessions', pw.ok && (await A('admins', { token: own.token })).status === 401 && (await A('admins', { token: pw.token })).ok);
console.log(bad ? `ADMINTEST ${bad} FAILED` : 'ADMINTEST OK'); process.exit(bad ? 1 : 0);
