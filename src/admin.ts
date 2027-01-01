// Admin panel: sign-in, powers and moderation. Being an admin online is decided by the server on every call; the powers
// in fights against the computer run in the browser, where there is nobody to be unfair to.
import { unlocks } from './unlocks';
import type { Act, Powers } from './bg/sim';
import type { LobbyInfo } from './online';

export const ACTS: { id: Act; name: string; key: string }[] = [{ id: 'smite', name: 'Smite everyone', key: 'KeyZ' }, { id: 'launch', name: 'Launch everyone', key: 'KeyX' }, { id: 'freeze', name: 'Freeze everyone', key: 'KeyC' }, { id: 'storm', name: 'Meteor storm', key: 'KeyB' }, { id: 'bring', name: 'Pull everyone in', key: 'KeyN' }, { id: 'moon', name: 'Low gravity', key: 'KeyM' }];
const POWERS: [keyof Powers, string, string][] = [['auto', 'Auto-fight', 'Fights whoever is near, parries on time and saves finishers for the right moment.'], ['god', 'God mode', 'Nothing hurts you.'], ['power', 'Heavy hits', 'Five times the damage on the roof, four in duels.'], ['speed', 'Super speed', ''], ['nocd', 'No cooldowns', 'Specials and awakening always ready.'], ['fly', 'Fly', 'Hold jump. Roof only.'], ['giant', 'Giant', 'Roof only.']];
interface Hooks { act(a: Act): void; where(): 'menu' | 'bg' | 'roam' | 'duel'; lobby(): LobbyInfo | null; seat(): { id: string; seat: string } | null; pos(): { x: number; z: number }; goTo(x: number, z: number): void; free(): void }
type Res = { ok: boolean; error?: string; [k: string]: unknown };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const store = (k: string, v?: string | null) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window */ } return null; };

class Admin {
  /** Signed in. `local` is the private preview build, which has no server to sign in to. */
  ok = false; user = ''; role = ''; readonly local = import.meta.env.VITE_ADMIN === '1';
  readonly pow: Powers = { auto: true, god: true, power: true, speed: true, nocd: true, fly: false, giant: false };
  /** what the server knows this admin by */ get pass() { return this.token; }
  private token = ''; private setup = false; private server = false; private el!: HTMLElement; private fab!: HTMLButtonElement; private h!: Hooks; private msg = ''; private tab: 'powers' | 'people' | 'admins' = 'powers'; private admins: { user: string; role: string }[] = []; private bans: { ip: string; name: string }[] = []; private rooms: { code: string }[] = []; private linked = ''; private seen = '';
  isOpen = false;
  /** admins start with every fighter; this switch lets them see the game the way a new player does */
  every = true;

  init(root: HTMLElement, h: Hooks) {
    this.h = h; if (this.local) for (const [k] of POWERS) this.pow[k] = false; const p = store('leak.powers'); if (p) try { const o = JSON.parse(p); for (const [k] of POWERS) if (typeof o[k] === 'boolean') this.pow[k] = o[k]; } catch { /* keep defaults */ }
    this.every = store('leak.every') !== '0'; unlocks.pass = () => this.ok && this.every; unlocks.owner = () => this.ok && (this.local || this.role === 'owner'); unlocks.key = () => (this.ok && this.role === 'owner' ? this.token : undefined);
    this.fab = document.createElement('button'); this.fab.className = 'adm-fab'; this.fab.textContent = 'Admin'; this.fab.hidden = true; this.fab.addEventListener('click', () => this.toggle()); root.append(this.fab);
    this.el = document.createElement('aside'); this.el.className = 'adm'; this.el.hidden = true; this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', 'Admin'); root.append(this.el);
    for (const t of ['keydown', 'keyup', 'pointerdown', 'mousedown'] as const) this.el.addEventListener(t, (e) => { if (e instanceof KeyboardEvent && (e.key === 'Escape' || e.code === 'Backquote') && t === 'keydown') this.toggle(false); e.stopPropagation(); });
    this.el.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b) void this.press(b.dataset.do!, b.dataset.v ?? ''); });
    this.el.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target as HTMLFormElement; void this.submit(f.dataset.form!, Object.fromEntries(new FormData(f)) as Record<string, string>, f); });
    window.addEventListener('keydown', (e) => { if (e.code === 'Backquote' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); this.toggle(); } });
    if (this.local) { this.ok = true; this.user = 'Preview'; this.role = 'preview'; } else { this.token = store('leak.admin') ?? ''; if (this.token) void this.status(); }
    this.sync();
  }
  private async call(act: string, body: Record<string, unknown> = {}): Promise<Res> {
    try { const r = await fetch('/api/admin/' + act, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, token: this.token }) }); const d = await r.json() as Res; if (r.status === 401) this.out(); return d; } catch { return { ok: false, error: 'No connection to the game server.' }; }
  }
  private async status() { const d = await this.call('status'); this.server = d.ok; if (!d.ok) return; this.setup = !!d.setup; this.ok = !!d.user; this.user = String(d.user ?? ''); this.role = String(d.role ?? ''); if (!this.ok) store('leak.admin', null); this.sync(); this.draw(); }
  private out() { if (this.local) return; this.ok = false; this.token = ''; this.user = this.role = ''; this.linked = ''; store('leak.admin', null); this.sync(); }
  private enter(d: Res) { this.token = String(d.token); this.user = String(d.user); this.role = String(d.role); this.ok = true; this.setup = false; this.msg = ''; store('leak.admin', this.token); this.sync(); }
  private sync() { this.fab.hidden = !this.ok; unlocks.changed(); }
  toggle(on = !this.isOpen) { this.isOpen = on; this.el.hidden = !on; if (!on) return; this.h.free(); this.msg = ''; if (!this.local) void this.status(); this.draw(); if (!matchMedia('(pointer: coarse)').matches) this.el.querySelector<HTMLElement>('input, button')?.focus(); }

  /** Keeps the referee told which powers are on, once per seat in the plaza. */
  tick() {
    if (this.isOpen && this.tab === 'people') { const l = this.h.lobby(), key = JSON.stringify(l?.players.map((p) => [p.id, p.name, p.duel])); if (key !== this.seen) { this.seen = key; this.draw(); } }
    if (!this.ok || this.local) return; const s = this.h.seat(), key = s ? s.id + JSON.stringify([this.pow.god, this.pow.power, this.pow.nocd]) : ''; if (key === this.linked) return; this.linked = key; if (s) void this.call('link', { ...s, god: this.pow.god, power: this.pow.power, nocd: this.pow.nocd });
  }
  private async press(d: string, v: string) {
    const more = async (act: string, body: Record<string, unknown>, done: string) => { const r = await this.call(act, body); this.msg = r.ok ? done : r.error ?? 'That did not work.'; if (r.admins) this.admins = r.admins as typeof this.admins; if (r.bans) this.bans = r.bans as typeof this.bans; if (r.rooms) this.rooms = r.rooms as typeof this.rooms; this.draw(); };
    if (d === 'close') return this.toggle(false);
    if (d === 'pow') { const k = v as keyof Powers; this.pow[k] = !this.pow[k]; store('leak.powers', JSON.stringify(this.pow)); return this.draw(); }
    if (d === 'all') { for (const [k] of POWERS) this.pow[k] = v === '1' && k !== 'fly' && k !== 'giant'; store('leak.powers', JSON.stringify(this.pow)); return this.draw(); }
    if (d === 'every') { this.every = !this.every; store('leak.every', this.every ? '1' : '0'); unlocks.changed(); return this.draw(); }
    if (d === 'act') return this.h.act(v as Act);
    if (d === 'tab') { this.tab = v as 'powers'; this.msg = ''; this.draw(); if (v === 'admins' && !this.local && this.role === 'owner') await more('admins', {}, ''); if (v === 'people' && !this.local) { await more('bans', {}, ''); await more('rooms', {}, ''); } return; }
    if (d === 'out') { await this.call('logout'); this.out(); this.msg = 'Signed out.'; return this.draw(); }
    const p = this.h.lobby()?.players.find((q) => q.id === v);
    if (d === 'goto' && p) return this.h.goTo(p.x + 1.4, p.z);
    if (d === 'bring') { const q = this.h.pos(); return more('bring', { id: v, x: q.x + 1.4, z: q.z }, 'Brought them over.'); }
    if (d === 'kick') return more('kick', { id: v }, 'Kicked for 5 minutes.');
    if (d === 'ban') { if (!confirm(`Ban ${p?.name ?? 'this player'} from online play?`)) return; await more('ban', { id: v }, 'Banned.'); return more('bans', {}, 'Banned.'); }
    if (d === 'lift') return more('bans', { lift: v }, 'Ban lifted.');
    if (d === 'room') return more('rooms', { close: v }, 'Room closed.');
    if (d === 'stop') return more('stop', {}, 'Fight stopped.');
    if (d === 'rain') return more('weather', { rain: v }, v === 'on' ? 'Rain on for everyone.' : v === 'off' ? 'Rain off for everyone.' : 'Players choose their own rain.');
    if (d === 'remove') { if (confirm(`Remove ${v} as an admin?`)) return more('remove', { user: v }, `${v} is no longer an admin.`); }
  }
  private async submit(form: string, b: Record<string, string>, f: HTMLFormElement) {
    if ((form === 'setup' || form === 'login')) { const r = await this.call(form, b); if (r.ok) this.enter(r); else this.msg = r.error ?? 'That did not work.'; if (!r.ok) { this.note(); return; } return this.draw(); }
    const r = await this.call(form, b); this.msg = r.ok ? { add: `${b.user} is now an admin.`, say: 'Sent.', password: 'Password changed.' }[form] ?? 'Done.' : r.error ?? 'That did not work.'; if (form === 'password' && r.ok) { this.token = String(r.token); store('leak.admin', this.token); }
    if (r.ok) { f.reset(); if (r.admins) this.admins = r.admins as typeof this.admins; this.draw(); } else this.note();
  }
  private note() { const m = this.el.querySelector('.adm-msg'); if (m) m.textContent = this.msg; }
  private draw() {
    if (!this.isOpen) return; const cred = (pw: string) => `<label>Username<input name="user" autocomplete="username" autocapitalize="none" spellcheck="false" required></label><label>Password<input name="pass" type="password" autocomplete="${pw}" required></label>`; let h = '';
    if (!this.ok) h = !this.server ? '<p>Admin sign-in needs the game server. It works on your live site.</p>'
      : this.setup ? `<p>First time here. Enter your setup key, then choose the owner's username and password.</p><form data-form="setup"><label>Setup key<input name="key" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>${cred('new-password')}<button>Create owner</button></form>`
      : `<form data-form="login">${cred('current-password')}<button>Sign in</button></form>`;
    else {
      const w = this.h.where(), tabs = [['powers', 'Powers'], ['people', 'Players'], ...(this.role === 'owner' ? [['admins', 'Admins']] : [])];
      h = `<nav>${tabs.map(([k, n]) => `<button data-do="tab" data-v="${k}" aria-pressed="${this.tab === k}">${n}</button>`).join('')}</nav>`;
      if (this.tab === 'powers') h += `<div class="adm-acts"><button data-do="all" data-v="1">All on</button><button data-do="all" data-v="0">All off</button></div><ul class="adm-pow">${POWERS.map(([k, n, t]) => `<li><button data-do="pow" data-v="${k}" role="switch" aria-checked="${this.pow[k]}"><b>${n}</b>${t ? `<span>${t}</span>` : ''}<i></i></button></li>`).join('')}<li><button data-do="every" role="switch" aria-checked="${this.every}"><b>Every fighter</b><span>Play the earned fighters without earning them.</span><i></i></button></li></ul><h3>On the roof</h3>${w === 'bg' ? '' : '<p>Start a Battlegrounds match to use these.</p>'}<div class="adm-acts">${ACTS.map((a) => `<button data-do="act" data-v="${a.id}" ${w === 'bg' ? '' : 'disabled'}>${a.name}<kbd>${a.key.slice(3)}</kbd></button>`).join('')}</div>`;
      if (this.tab === 'people') {
        const l = this.h.lobby(), ps = l?.online ? l.players : []; if (this.local) h += '<p>Player controls work on your live site, where other people are online.</p>';
        else h += `<h3>In the plaza</h3>${ps.length ? `<ul class="adm-list">${ps.map((p) => `<li><b>${esc(p.name)}</b><span><button data-do="goto" data-v="${esc(p.id)}">Go to</button><button data-do="bring" data-v="${esc(p.id)}">Bring</button><button data-do="kick" data-v="${esc(p.id)}">Kick</button><button data-do="ban" data-v="${esc(p.id)}">Ban</button></span></li>`).join('')}</ul>` : `<p>${l?.online ? 'Nobody else is here right now.' : 'Walk into the plaza to see who is online.'}</p>`}
          <form data-form="say"><label>Message everyone in the plaza<input name="text" maxlength="120" required></label><button>Send</button></form>
          <div class="adm-acts"><button data-do="rain" data-v="on">Rain on</button><button data-do="rain" data-v="off">Rain off</button><button data-do="rain" data-v="">Rain up to them</button><button data-do="stop">Stop the plaza fight</button></div>
          ${this.rooms.length ? `<h3>Private rooms</h3><ul class="adm-list">${this.rooms.map((r) => `<li><b>${esc(r.code)}</b><span><button data-do="room" data-v="${esc(r.code)}">Close</button></span></li>`).join('')}</ul>` : ''}${this.bans.length ? `<h3>Kicked and banned</h3><ul class="adm-list">${this.bans.map((b) => `<li><b>${esc(b.name)}</b><span><button data-do="lift" data-v="${esc(b.ip)}">Let back in</button></span></li>`).join('')}</ul>` : ''}`;
      }
      if (this.tab === 'admins') h += `<ul class="adm-list">${this.admins.map((a) => `<li><b>${esc(a.user)}</b><span>${a.role === 'owner' ? 'Owner' : `<button data-do="remove" data-v="${esc(a.user)}">Remove</button>`}</span></li>`).join('')}</ul><h3>Make someone an admin</h3><form data-form="add">${cred('new-password')}<button>Add admin</button></form>`;
      if (!this.local) h += `<details><summary>Signed in as ${esc(this.user)}</summary><form data-form="password"><label>New password<input name="pass" type="password" autocomplete="new-password" minlength="10" required></label><button>Change password</button></form><button data-do="out">Sign out</button></details>`;
    }
    const y = this.el.scrollTop; this.el.innerHTML = `<header><h2>Admin</h2><button data-do="close">Close</button></header><p class="adm-msg" role="status">${esc(this.msg)}</p>${h}`; this.el.scrollTop = y;
  }
}
export const admin = new Admin();
