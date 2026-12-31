// Admin accounts and powers. Everything is decided here: the browser only ever holds a session token.
// Passwords are stored as salted PBKDF2 hashes. The first account needs the owner's one-time setup key, of which
// only the hash is kept in the code; once an owner exists, setup is closed.
import type { Env } from './worker';
const SETUP_HASH = '38f8bd388bc90de786e7208bce75b6269a81a86ee2174021b66a547e12180871';
const SESSION_MS = 30 * 864e5, TRIES = 8, LOCK_MS = 15 * 60e3, ITER = 100_000;
type Body = Record<string, unknown>;
export interface AdminUser { user: string; role: 'owner' | 'admin' }
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function derive(pass: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ITER }, k, 256));
}
const same = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const cleanUser = (v: unknown) => { const s = String(v ?? '').trim().toLowerCase(); return /^[a-z0-9_.-]{3,20}$/.test(s) ? s : ''; };

let ready = false, salt = '';
export async function adminSchema(env: Env) {
  if (ready) return;
  for (const q of ['admins (user TEXT PRIMARY KEY, role TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created INTEGER NOT NULL)', 'admin_sessions (hash TEXT PRIMARY KEY, user TEXT NOT NULL, expires INTEGER NOT NULL)', 'admin_tries (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)', 'bans (ip TEXT PRIMARY KEY, name TEXT NOT NULL, until INTEGER NOT NULL)', 'settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)'])
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS ' + q).run();
  await env.DB.prepare("INSERT OR IGNORE INTO settings (k, v) VALUES ('ipsalt', ?)").bind(random(16)).run();
  salt = (await env.DB.prepare("SELECT v FROM settings WHERE k = 'ipsalt'").bind().first<{ v: string }>())?.v ?? ''; ready = true;
}
/** Visitors are told apart by a salted hash; the address itself is never stored. */
export const visitor = (req: Request) => sha(salt + (req.headers.get('cf-connecting-ip') ?? 'local')).then((h) => h.slice(0, 24));
/** Why this visitor may not play, or null. */
export async function banned(env: Env, ip: string): Promise<string | null> {
  const b = await env.DB.prepare('SELECT until FROM bans WHERE ip = ?').bind(ip).first<{ until: number }>(); if (!b || b.until < Date.now()) return null;
  return b.until - Date.now() > 36e5 * 24 * 365 ? 'You are banned from online play.' : `An admin removed you. Try again in ${Math.ceil((b.until - Date.now()) / 60e3)} min.`;
}
export async function ban(env: Env, ip: string, name: string, minutes: number) { await env.DB.prepare('INSERT OR REPLACE INTO bans (ip, name, until) VALUES (?, ?, ?)').bind(ip, name, Date.now() + minutes * 60e3).run(); }

/** Every guess is counted in one statement before it is checked, so parallel guesses cannot slip past the limit. True = locked out. */
async function count(env: Env, k: string): Promise<boolean> { const now = Date.now(); await env.DB.prepare('INSERT INTO admin_tries (k, n, until) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN until < ? THEN 1 ELSE n + 1 END, until = ?').bind(k, now + LOCK_MS, now, now + LOCK_MS).run(); const r = await env.DB.prepare('SELECT n FROM admin_tries WHERE k = ?').bind(k).first<{ n: number }>(); return (r?.n ?? 0) > TRIES; }
async function open(env: Env, u: AdminUser) { const token = random(32); await env.DB.prepare('INSERT INTO admin_sessions (hash, user, expires) VALUES (?, ?, ?)').bind(await sha(token), u.user, Date.now() + SESSION_MS).run(); return { ok: true, token, ...u }; }
export async function whoIs(env: Env, token: unknown): Promise<AdminUser | null> {
  const t = String(token ?? ''); if (t.length !== 64) return null;
  return env.DB.prepare('SELECT a.user AS user, a.role AS role FROM admin_sessions s JOIN admins a ON a.user = s.user WHERE s.hash = ? AND s.expires > ?').bind(await sha(t), Date.now()).first<AdminUser>();
}
async function create(env: Env, user: string, pass: string, role: 'owner' | 'admin') { const s = random(16); const r = await env.DB.prepare('INSERT OR IGNORE INTO admins (user, role, salt, hash, created) VALUES (?, ?, ?, ?, ?)').bind(user, role, s, await derive(pass, s), Date.now()).run(); return (r.meta?.changes ?? 0) > 0; }
const RULE = 'Usernames are 3 to 20 letters or numbers. Passwords need at least 10 characters.';

/** Sign-in, setup and account management. Returns null for anything else. */
export async function account(env: Env, act: string, b: Body, ip: string): Promise<{ status: number; data: Body } | null> {
  const say = (error: string, status = 400) => ({ status, data: { ok: false, error } }), pass = String(b.pass ?? ''), user = cleanUser(b.user), strong = pass.length >= 10 && pass.length <= 200;
  const owner = () => env.DB.prepare("SELECT user FROM admins WHERE role = 'owner'").bind().first<{ user: string }>();
  if (act === 'status') { const me = await whoIs(env, b.token); return { status: 200, data: { ok: true, setup: !(await owner()), user: me?.user ?? null, role: me?.role ?? null } }; }
  if (act === 'setup') {
    if (await count(env, 'setup|' + ip)) return say('Too many tries. Wait 15 minutes.', 429);
    if (await owner()) return say('Setup is already done. Sign in instead.', 403);
    if (!same(await sha(String(b.key ?? '').trim().toUpperCase()), SETUP_HASH)) return say('That setup key is not right.', 403);
    if (!user || !strong) return say(RULE); if (!(await create(env, user, pass, 'owner'))) return say('That username is taken.');
    return { status: 200, data: await open(env, { user, role: 'owner' }) };
  }
  if (act === 'login') {
    const k = 'login|' + ip; if (await count(env, k)) return say('Too many tries. Wait 15 minutes.', 429);
    const a = user && pass.length <= 200 ? await env.DB.prepare('SELECT user, role, salt, hash FROM admins WHERE user = ?').bind(user).first<AdminUser & { salt: string; hash: string }>() : null;
    const h = await derive(pass.slice(0, 200), a?.salt ?? 'nobody'); if (!a || !same(h, a.hash)) return say('Wrong username or password.', 403);
    await env.DB.prepare('DELETE FROM admin_tries WHERE k = ?').bind(k).run(); return { status: 200, data: await open(env, { user: a.user, role: a.role }) };
  }
  if (act === 'logout') { await env.DB.prepare('DELETE FROM admin_sessions WHERE hash = ?').bind(await sha(String(b.token ?? ''))).run(); return { status: 200, data: { ok: true } }; }
  if (!['admins', 'add', 'remove', 'password'].includes(act)) return null;
  const me = await whoIs(env, b.token); if (!me) return say('Sign in again.', 401);
  if (act === 'password') { if (!strong) return say(RULE); const s = random(16); await env.DB.prepare('UPDATE admins SET salt = ?, hash = ? WHERE user = ?').bind(s, await derive(pass, s), me.user).run(); await env.DB.prepare('DELETE FROM admin_sessions WHERE user = ?').bind(me.user).run(); return { status: 200, data: await open(env, me) }; }
  if (me.role !== 'owner') return say('Only the owner can do that.', 403);
  if (act === 'add') { if (!user || !strong) return say(RULE); if (!(await create(env, user, pass, 'admin'))) return say('That username is taken.'); }
  if (act === 'remove') { if (user === me.user) return say('You cannot remove yourself.'); await env.DB.prepare('DELETE FROM admin_sessions WHERE user = ?').bind(user).run(); await env.DB.prepare("DELETE FROM admins WHERE user = ? AND role = 'admin'").bind(user).run(); }
  const list = await env.DB.prepare('SELECT user, role FROM admins ORDER BY created').bind().all<AdminUser>(); return { status: 200, data: { ok: true, admins: list.results ?? [], removed: act === 'remove' ? user : undefined } };
}
