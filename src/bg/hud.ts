// Battlegrounds screen furniture: health, specials, standings, kill feed, pause and results. Plain DOM, updated
// only when a value changes.
import { EARN, unlocks } from '../unlocks';
import { audio } from '../audio';
import { icon } from '../icons';
import { CHAR_NAMES, CharId } from '../game/moves';
import { CRANE, MapId, MAPS } from './map';
import { bag, MOODS, type Pick, winner } from './moods';
import { AWK, SECRET } from './awaken';
import { KITS, skillsOf } from './skills';
import { finishable, hazardAt, BF, Ev, EVADE_CD, kit, ranking, World } from './sim';
import './bg.css';

export interface BattleOpts { char: CharId; bots: number; level: number; minutes: number; training: boolean; hazards: boolean; map: MapId; /** which of the map's three looks */ mood?: number; /** a fight to win this fighter */ boss?: CharId;
  /** no end and no score to reach: real people come and go */ endless?: boolean;
  /** a fight that broke out in the square: where everybody stood, and the player's first move */ street?: Street; }
export interface Street { at: [number, number, number, number]; cam: [number, number, number]; folk: { id: string; char: CharId; name: string; x: number; z: number; yaw: number; online: boolean; look?: string | null }[]; }
interface Hooks { next(p: Pick): void; resume(): void; restart(): void; exit(): void; pause(): void; tap(k: 'jump' | 'dash' | 'block' | 'atk' | 'skill', v: number | boolean): void; stick(x: number, y: number): void; }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const NAME = { heal: 'Medkit', charge: 'Battery', fury: 'Heavy gloves' }, TOOK = { heal: 'Patched up', charge: 'Charged', fury: 'Heavy gloves' };
const STREAK = ['', '', 'Double', 'Triple', 'Rampage', 'Unstoppable'];

export class BattleHud {
  /** Through the fighter's eyes there is no aiming dot, and the bars step back until there is a fight. */
  first(on: boolean, busy: boolean) { const c = this.el.classList; if (c.contains('eyes') !== on) c.toggle('eyes', on); if (c.contains('calm') !== (on && !busy)) c.toggle('calm', on && !busy); }
  sens = Number(localStorageGet('leak.sens')) || 1; dummy: 'stand' | 'guard' | 'attack' = 'stand';
  private el: HTMLElement; private c = new Map<string, HTMLElement>(); private last = new Map<string, string>(); private callT = 0; private comboT = 0; private lag = 1; private touch = false; private hurtT = 0;
  constructor(root: HTMLElement, private h: Hooks) {
    this.el = document.createElement('div'); this.el.className = 'bg'; this.el.hidden = true; root.appendChild(this.el);
    this.el.innerHTML = `<div class="bg-hurt" data-e="hurt"></div><div class="bg-lock" data-e="lock" hidden></div>${[0, 1, 2].map((i) => `<div class="bg-item" data-e="it${i}" hidden><b></b><span></span></div>`).join('')}<div class="bg-warn" data-e="warn" hidden>Crane</div><button class="bg-fin" data-e="fin" hidden><kbd>R</kbd>Finish</button><div class="bg-buff" data-e="buff" hidden>Heavy gloves</div>
      <div class="bg-top"><div class="bg-clock" data-e="clock">5:00</div><div class="bg-goal" data-e="goal"></div></div>
      <ol class="bg-rank" data-e="rank"></ol><ul class="bg-feed" data-e="feed"></ul><div class="bg-call" data-e="call"></div>
      <div class="bg-combo" data-e="combo"><b data-e="cn"></b><span>hits</span><i data-e="cd"></i></div>
      <div class="bg-dead" data-e="dead" hidden><b data-e="dt"></b><span data-e="ds"></span></div>
      <div class="bg-me"><div class="bg-name"><b data-e="nm"></b><span data-e="hpn"></span></div><div class="bg-hp"><i data-e="hpl"></i><b data-e="hp"></b></div><div class="bg-ult"><b data-e="ult"></b><span data-e="ultn"></span></div>
        <div class="bg-skills" data-e="skills"></div></div>
      <div class="bg-moves" data-e="moves"><span data-m="dash"><kbd>Q</kbd>Dash</span><span data-m="evade"><kbd>Q</kbd>Escape a combo</span></div>
      <button class="bg-menu" data-a="pause" aria-label="Pause"><i></i><i></i></button>
      <div class="bg-touch" data-e="touch" hidden><div class="bg-stick" data-e="stick"><i data-e="knob"></i></div><button data-t="jump" class="t-jump" aria-label="Jump">${icon('jump')}</button><button data-t="dash" class="t-dash" aria-label="Dash">${icon('dash')}</button><button data-t="block" class="t-block" aria-label="Block">${icon('block')}</button><p class="bg-tip" data-e="tip">Tap to hit, hold to keep swinging. Drag to look.</p></div>
      <div class="bg-film" data-e="film" hidden><i></i><i></i><div><h3 data-e="ft"></h3><p data-e="fs"></p></div><button data-a="skip" data-e="fk">Skip</button></div>
      <div class="bg-sheet" data-e="pause" hidden><div class="bg-panel"><h2 data-e="ph">Paused</h2><div class="bg-acts"><button data-a="resume">Resume</button><button data-a="restart">Restart</button><button data-a="exit" class="bg-leave">Leave</button></div>
        <label class="bg-row">Mouse speed <input type="range" id="bg-sens" min="0.3" max="2.5" step="0.1" data-e="sens"></label><label class="bg-row">Music <input type="range" min="0" max="1" step="0.05" data-e="mus"></label><div class="bg-row">Beat <b data-e="beat"></b><span class="bg-seg"><button data-a="beat">Next beat</button></span></div><div class="bg-row" data-e="dum" hidden>Dummy <span class="bg-seg"><button data-d="stand" class="on">Stands</button><button data-d="guard">Guards</button><button data-d="attack">Attacks</button></span></div>
        <dl class="bg-keys"><div><dt>WASD</dt><dd>Move</dd></div><div><dt>Mouse</dt><dd>Look</dd></div><div><dt>Left click / J</dt><dd>Attack, four in a string</dd></div><div><dt>Hold Space on hit 4</dt><dd>Uppercut</dd></div><div><dt>Hit 4 in the air</dt><dd>Slam down</dd></div><div><dt>Right click / F</dt><dd>Block. Tap late for a perfect block</dd></div><div><dt>Q / Shift</dt><dd>Dash. Forward dash hits</dd></div><div><dt>Q while hit</dt><dd>Escape, every 25 s</dd></div><div><dt>1 2 3 4</dt><dd>Specials</dd></div><div><dt>G</dt><dd>Awaken. Again for the big one</dd></div><div><dt>R</dt><dd>Finish somebody who is nearly done</dd></div><div><dt>Tab</dt><dd>Lock on</dd></div><div><dt>V, or zoom all the way in</dt><dd>First person</dd></div><div><dt>Step on a fan</dt><dd>Ride it to the other roof</dd></div><div><dt>Throw them at a wall twice</dt><dd>It gives way</dd></div><div><dt>Gamepad</dt><dd>Works too</dd></div></dl></div></div>
      <div class="bg-sheet bg-end" data-e="end" hidden><div class="bg-panel"><h2 data-e="eh"></h2><p data-e="ep"></p><div class="bg-vote" data-e="vote" hidden></div><div class="bg-acts"><button data-a="restart" data-e="again">Run it back</button><button data-a="exit" class="bg-leave">Leave</button></div><table data-e="et"></table></div></div>`;
    this.el.querySelectorAll<HTMLElement>('[data-e]').forEach((e) => this.c.set(e.dataset.e!, e));
    this.el.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; const a = b.dataset.a; if (a === 'skip') this.skip(); if (a === 'resume') h.resume(); if (a === 'restart') h.restart(); if (b.dataset.v) this.cast(Number(b.dataset.v)); if (a === 'exit') h.exit(); if (a === 'pause') h.pause(); if (a === 'beat') audio.music.next(); if (b.dataset.d) { this.dummy = b.dataset.d as 'stand'; this.el.querySelectorAll('[data-d]').forEach((x) => x.classList.toggle('on', x === b)); } });
    const s = this.c.get('sens') as HTMLInputElement; s.value = String(this.sens); s.addEventListener('input', () => { this.sens = Number(s.value); try { localStorage.setItem('leak.sens', s.value); } catch { /* private window */ } });
    const mu = this.c.get('mus') as HTMLInputElement; mu.value = localStorageGet('leak.music') ?? '0.6'; audio.music.volume(Number(mu.value)); mu.addEventListener('input', () => { audio.music.volume(Number(mu.value)); try { localStorage.setItem('leak.music', mu.value); } catch { /* private window */ } });
    this.bindTouch();
  }
  private bindTouch() {
    const st = this.c.get('stick')!, kn = this.c.get('knob')!; let id = -1; const mv = (e: PointerEvent) => { if (e.pointerId !== id) return; const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.36), y = (e.clientY - r.top - r.height / 2) / (r.width * 0.36); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } kn.style.transform = `translate(${x * r.width * 0.28}px,${y * r.width * 0.28}px)`; this.h.stick(x, -y); }, up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; kn.style.transform = ''; this.h.stick(0, 0); };
    st.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; try { st.setPointerCapture(id); } catch { /* gone */ } e.preventDefault(); mv(e); }); st.addEventListener('pointermove', mv); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    this.el.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => { const k = b.dataset.t as 'atk'; b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* gone */ } b.classList.add('on'); this.h.tap(k, true); }); const off = () => { b.classList.remove('on'); this.h.tap(k, false); }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
    this.c.get('fin')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.h.tap('skill', 7); });
    this.c.get('skills')!.addEventListener('pointerdown', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]'); if (b) { e.preventDefault(); this.h.tap('skill', Number(b.dataset.s)); } });
  }
  private set(k: string, v: string, html = false) { if (this.last.get(k) === v) return; this.last.set(k, v); const e = this.c.get(k)!; if (html) e.innerHTML = v; else e.textContent = v; }
  private css(k: string, p: string, v: string) { const n = k + p; if (this.last.get(n) === v) return; this.last.set(n, v); this.c.get(k)!.style.setProperty(p, v); }

  /** Walking about: only the moves are on screen, ready to be used. */
  skip: () => void = () => {}; private reel = '';
  /** Black bars for a planned shot, with a title card if the scene has one. */
  film(on: boolean, title: readonly [string, string, number, number] | null = null, skip = false) { const k = on ? `1${title?.[0] ?? ''}${skip}` : ''; if (k === this.reel) return; this.reel = k; this.c.get('film')!.hidden = !on; this.el.classList.toggle('is-film', on); this.c.get('fk')!.hidden = !skip; if (title) { this.c.get('ft')!.textContent = title[0]; this.c.get('fs')!.textContent = title[1]; } this.c.get('film')!.classList.toggle('titled', !!title); }
  stroll(c: CharId) { this.last.clear(); this.touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'); this.el.hidden = false; this.el.className = `bg stroll${this.touch ? ' is-touch' : ''}`; this.el.dataset.c = String(c); this.c.get('touch')!.hidden = !this.touch; for (const k of ['pause', 'end', 'dead', 'fin', 'warn', 'lock', 'buff']) this.c.get(k)!.hidden = true; this.row(c); }
  private row(c: CharId) {
    this.c.get('skills')!.innerHTML = [...KITS[c].skills.map((s, i) => `<button data-s="${i + 1}" class="bg-sk ready" aria-label="${s.name}"><i></i><kbd>${i + 1}</kbd><b>${s.name}</b><em></em></button>`), `<button data-s="5" class="bg-sk bg-g" aria-label="Awaken"><i></i><kbd>G</kbd><b>Awaken</b><em></em></button>`, '<button data-s="6" class="bg-leak" data-e="leak" hidden><i></i><kbd>5</kbd><span></span><b></b><em></em></button>'].join(''); this.c.set('leak', this.c.get('skills')!.querySelector<HTMLElement>('.bg-leak')!);
  }
  /** A line in the feed about who is around. */
  note(t: string) { const li = document.createElement('li'), f = this.c.get('feed')!; li.textContent = t; f.prepend(li); while (f.children.length > 4) f.lastChild!.remove(); setTimeout(() => li.remove(), 5000); }
  show(w: World, o: BattleOpts) {
    this.last.clear(); this.lag = 1; this.touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'); this.el.hidden = false; this.el.className = `bg${this.touch ? ' is-touch' : ''}${o.street ? ' street' : ''}`; this.el.dataset.c = String(o.char); this.c.get('touch')!.hidden = !this.touch; for (const k of ['pause', 'end', 'dead']) this.c.get(k)!.hidden = true; this.c.get('feed')!.innerHTML = ''; this.c.get('call')!.className = 'bg-call'; this.c.get('combo')!.classList.remove('on'); this.c.get('dum')!.hidden = !o.training;
    const K = kit(w.f[0]); this.set('nm', CHAR_NAMES[o.char]); this.beat(audio.music.name); this.result = null; this.boss = o.boss ?? null; this.before = unlocks.earned(o.boss ?? 0); this.c.get('pause')!.querySelector<HTMLElement>('[data-a=restart]')!.hidden = !!o.street || !!o.endless; this.endless = !!o.endless; this.set('goal', o.training ? 'Practice' : o.endless ? 'Endless' : o.boss !== undefined ? `Beat ${CHAR_NAMES[o.boss]} ${w.goal} times` : `First to ${w.goal}`);
    this.row(o.char);
    this.map = MAPS[o.map]; this.poll = null; this.c.get('vote')!.hidden = true; this.c.get('again')!.hidden = false; this.mood = o.training ? '' : MOODS[o.map][o.mood ?? 0].name; this.el.querySelectorAll('.bg-leave').forEach((b) => { b.textContent = this.map.leave; }); this.set('warn', this.map.hazard.name);
    if (o.street) return;
    this.call(o.training ? 'Practice' : this.map.name, 1.9, 'place'); this.c.get('call')!.dataset.sub = this.mood;
  }
  private endless = false; /** set from outside: what the top of the screen says in an endless fight */ status: { left: number; people: number; online: boolean; code?: string; solo?: boolean; rules?: string } = { left: 0, people: 1, online: false };
  private map = MAPS.roof; private mood = '';
  // ---- where to go next: three looks, twelve seconds, and everybody in the match has one vote
  private poll: { q: Pick[]; by: number[][]; who: { name: string; at: number }[]; mine: number; t: number; done: boolean } | null = null;
  private ballot(w: World) {
    const q = bag.ballot(), bots = w.f.slice(1); this.poll = { q, by: [[], [], []], who: bots.map((f) => ({ name: f.name, at: 1.2 + Math.random() * 7.5 })), mine: -1, t: 12, done: false };
    const v = this.c.get('vote')!; v.innerHTML = `<h3>Where next? <span></span></h3><div>${q.map((p, i) => `<button data-v="${i}" aria-pressed="false" class="v-${p.map} v-${MOODS[p.map][p.mood].id}"><b>${MAPS[p.map].name}</b><span>${MOODS[p.map][p.mood].name}</span><em></em></button>`).join('')}</div>`; v.hidden = false; this.c.get('again')!.hidden = true; this.tally();
  }
  private cast(i: number) { const p = this.poll; if (!p || p.done) return; p.mine = i; this.tally(); if (p.who.every((x) => x.at < 0)) p.t = Math.min(p.t, 1.6); }
  private tally() { const p = this.poll!; this.c.get('vote')!.querySelectorAll<HTMLElement>('button').forEach((b, i) => { b.setAttribute('aria-pressed', String(p.mine === i)); b.querySelector('em')!.textContent = [...(p.mine === i ? ['You'] : []), ...p.by[i].map((n) => p.who[n].name)].join(', ') || 'No votes'; }); }
  private count(dt: number) {
    const p = this.poll!; p.t -= dt; const el = 12 - p.t; p.who.forEach((x, n) => { if (x.at >= 0 && el > x.at) { x.at = -1; const follow = p.mine >= 0 && Math.random() < 0.35 ? p.mine : Math.floor(Math.random() * p.q.length); p.by[follow].push(n); this.tally(); } });
    if (!p.done) this.c.get('vote')!.querySelector('h3 span')!.textContent = String(Math.max(0, Math.ceil(p.t)));
    if (p.t <= 0 && !p.done) { p.done = true; const i = winner(p.by.map((b, n) => b.length + (p.mine === n ? 1 : 0)), p.mine); this.c.get('vote')!.querySelectorAll('button')[i].classList.add('won'); this.c.get('vote')!.querySelector('h3')!.textContent = `${MAPS[p.q[i].map].name} it is`; bag.take(p.q[i]); } else if (p.t <= -1.1) { const i = [...this.c.get('vote')!.querySelectorAll('button')].findIndex((b) => b.classList.contains('won')); this.poll = null; this.h.next(p.q[i]); }
  }
  hide() { this.el.hidden = true; }
  /** Name of the beat on the pause screen. */
  beat(name: string) { this.set('beat', name); }
  setPaused(on: boolean) { this.c.get('pause')!.hidden = !on; }
  private told = false; private result: (() => void) | null = null;
  private call(t: string, s: number, cls = '') { const e = this.c.get('call')!; e.className = 'bg-call'; void e.offsetWidth; e.textContent = t; e.className = `bg-call on ${cls}`; this.callT = s; }

  events(w: World, ev: Ev[]) {
    const me = w.f[0];
    for (const e of ev) {
      if (e.k === 'ko') {
        const a = e.a >= 0 ? w.f[e.a] : null, v = w.f[e.v], li = document.createElement('li'); li.className = e.a === 0 ? 'mine' : e.v === 0 ? 'lost' : ''; li.innerHTML = a ? `<b>${esc(a.name)}</b> ${a.skill?.grab?.fatal ? 'finished' : e.ring ? 'threw' : 'dropped'} <b>${esc(v.name)}</b>${e.ring ? ` ${this.map.off}` : ''}` : `<b>${esc(v.name)}</b> ${e.ring ? `fell ${this.map.off}` : { crane: 'met the wrecking ball', gantry: 'met the low bridge', train: 'got hit by the train', none: 'went down' }[this.map.hazard.kind]}`; const f = this.c.get('feed')!; f.prepend(li); while (f.children.length > 4) f.lastChild!.remove(); setTimeout(() => li.remove(), 6000);
        if (e.a === 0) this.call(e.streak > 1 ? STREAK[Math.min(5, e.streak)] : e.ring ? this.map.off[0].toUpperCase() + this.map.off.slice(1) : me.skill?.grab?.fatal ? 'Finished' : 'Knockout', 1.3, 'ko'); if (e.v === 0) { this.set('dt', a ? `${a.name} got you` : e.ring ? 'You fell' : `${this.map.hazard.name} got you`); }
      }
      if (e.k === 'leak' && e.a === 0) { const b = this.c.get('leak')!; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); if (!this.told) { this.told = true; this.call(`You took ${e.s.name}`, 1.8, 'ko'); } }
      if (e.k === 'finish' && (e.a === 0 || e.v === 0)) this.call(e.s.name, 1.2, e.a === 0 ? 'ko' : 'bad');
      if (e.k === 'last') this.call('Last minute', 1.5, 'bad'); if (e.k === 'pickup' && e.id === 0) this.call(TOOK[e.i.k], 1);
      if (e.k === 'item' && e.i.k === 'fury') { const li = document.createElement('li'), f = this.c.get('feed')!; li.innerHTML = '<b>Heavy gloves</b> on the way down'; f.prepend(li); setTimeout(() => li.remove(), 5000); }
      if (e.k === 'hit' && e.a === 0 && e.combo > 1) { const c = this.c.get('combo')!; c.classList.add('on'); this.set('cn', String(e.combo)); this.set('cd', `${Math.round(me.comboDmg)} damage`); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); this.comboT = 1.5; }
      if (e.k === 'hit' && e.v === 0) this.hurtT = Math.min(1, this.hurtT + 0.25 + e.w * 0.4);
      if (e.k === 'cast' && e.id === 0 && e.s === SECRET[w.f[0].char]) this.call(e.s.name, 1.6); if (e.k === 'perfect' && e.v === 0) this.call('Hit them back', 0.8); if (e.k === 'hit' && e.src === 'payback' && e.a === 0) this.call('Payback', 1.2, 'ko'); if (e.k === 'guardbreak' && e.v === 0) this.call('Guard broken', 1, 'bad'); if (e.k === 'counter' && e.id === 0) this.call('Countered', 0.9); if (e.k === 'super' && e.id === 0) this.call(kit(me).super.name, 1.3, 'ko');
      if (e.k === 'over') this.end(w, e.id);
    }
  }
  private boss: CharId | null = null; private before = false;
  /** Somebody can now be challenged. */
  ready(c: CharId) { const li = document.createElement('li'), f = this.c.get('feed')!; li.className = 'mine'; li.innerHTML = `<b>${CHAR_NAMES[c]}</b> will fight you now. Find ${EARN[c]?.her ? 'her' : 'him'} on the title screen.`; f.prepend(li); setTimeout(() => li.remove(), 9000); }
  earned(name: string, c: CharId) { const li = document.createElement('li'), f = this.c.get('feed')!; li.innerHTML = `<b>${esc(name)}</b> has earned <b>${CHAR_NAMES[c]}</b>`; f.prepend(li); setTimeout(() => li.remove(), 9000); }
  private end(w: World, id: number) {
    const r = ranking(w), won = id === 0, pos = r.findIndex((f) => f.id === 0) + 1, B = this.boss, mine = B !== null && won && !this.before; if (B !== null && won) unlocks.win(B); this.call(mine ? `${CHAR_NAMES[B!]} is yours` : won ? this.map.won : `${w.f[id].name} ${this.map.takes}`, 3, won ? 'ko' : 'bad');
    // shown from frame(), on the match's own clock: a wall-clock timer could fire too early on a slow phone and never again
    this.result = () => { this.set('eh', mine ? `${CHAR_NAMES[B!]} is yours` : won ? this.map.won : `${w.f[id].name} ${this.map.takes}`); this.set('ep', B !== null ? (mine ? (EARN[B]?.her ? 'Pick her' : 'Pick him') + ' on the title screen. ' + (EARN[B]?.her ? 'She' : 'He') + ' works in every mode.' : won ? 'Beaten again.' : 'He is still standing. Go again.') : `You finished ${['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][pos - 1]} of ${r.length}. Best streak ${w.f[0].best}.`); this.set('et', `<tr><th>Fighter</th><th>KOs</th><th>Falls</th><th>Damage</th></tr>${r.map((f) => `<tr class="${f.id === 0 ? 'me' : ''}"><td><b>${esc(f.name)}</b>${f.name === CHAR_NAMES[f.char] ? '' : ' ' + CHAR_NAMES[f.char]}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${Math.round(f.dmg)}</td></tr>`).join('')}`, true); this.c.get('end')!.hidden = false; };
  }
  frame(w: World, dt: number, lock: BF | null, project: (x: number, y: number, z: number) => [number, number, boolean]) {
    if (this.result && w.over > 170) { this.result(); this.result = null; if (this.boss === null && !w.training) this.ballot(w); }
    if (this.poll) this.count(dt);
    const me = w.f[0], K = kit(me), hp = me.hp / K.hp, s = Math.ceil(w.left / 60); this.lag += (hp - this.lag) * (hp > this.lag ? 1 : 1 - Math.exp(-dt * 2.6));
    if (this.endless) { const q = Math.max(0, Math.ceil(this.status.left / 1000)); this.set('goal', this.status.solo ? this.status.rules || 'Just you' : this.status.code ? `Room ${this.status.code}, ${this.status.people > 1 ? this.status.people + ' people' : 'just you so far'}` : this.status.online ? (this.status.people > 1 ? `${this.status.people} people here` : 'Just you and bots so far') : 'Offline, with bots'); this.set('clock', q <= 20 ? `Moving in ${q}` : 'Endless'); } else this.set('clock', w.training ? 'No limit' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); this.css('hp', 'transform', `scaleX(${hp.toFixed(3)})`); this.css('hpl', 'transform', `scaleX(${Math.max(hp, this.lag).toFixed(3)})`); this.set('hpn', String(Math.ceil(me.hp))); this.css('ult', 'transform', `scaleX(${(me.meter / 100).toFixed(3)})`); this.set('ultn', me.ult > 0 ? (me.superUsed ? 'Awakened' : `G: ${K.super.name}`) : me.meter >= 100 ? 'G: Awaken' : ''); this.el.classList.toggle('low', hp < 0.3 && me.st !== 'dead'); this.el.classList.toggle('hot', me.ult > 0 || me.meter >= 100);
    const held = me.leak, lb = this.c.get('leak')!, lk = held ? `${held.s.id}|${Math.ceil(held.cd / 20)}|${me.ult > 0}` : '';
    if (this.last.get('leak') !== lk) { this.last.set('leak', lk); lb.hidden = !held; if (held) { lb.dataset.c = String(held.from); lb.setAttribute('aria-label', `${held.s.name}, taken from ${CHAR_NAMES[held.from]}`); (lb.children[0] as HTMLElement).style.transform = `scaleX(${(held.cd / Math.max(1, held.s.cd)).toFixed(3)})`; lb.children[2].textContent = `Taken from ${CHAR_NAMES[held.from]}`; lb.children[3].textContent = held.s.name; lb.children[4].textContent = held.cd > 0 ? String(Math.ceil(held.cd / 60 / (me.ult > 0 ? 2 : 1))) : ''; lb.classList.toggle('ready', held.cd <= 0); } }
    const S = skillsOf(me), awk = S === AWK[me.char], el = S === K.skills ? '' : awk ? 'up' : String(me.leak!.from); if (this.last.get('forged') !== el) { this.last.set('forged', el); const row = this.c.get('skills')!; row.dataset.f = awk ? String(me.char) : el; row.classList.toggle('up', awk); row.querySelectorAll<HTMLElement>('.bg-sk').forEach((b, i) => { if (i > 3) return; b.children[2].textContent = S[i].name; b.setAttribute('aria-label', S[i].name); b.classList.toggle('forged', S[i].name !== K.skills[i].name); }); }
    this.c.get('skills')!.querySelectorAll<HTMLElement>('.bg-sk').forEach((b, i) => { const cd = i < 4 ? me.cds[i] : 0, k = i < 4 ? cd / Math.max(1, S[i].cd) : 1 - me.meter / 100, left = i < 4 && cd > 0 ? String(Math.ceil(cd / 60 / (me.ult > 0 ? 2 : 1))) : '', key = `${Math.round(k * 60)}|${left}|${me.ult > 0}`; if (this.last.get('sk' + i) === key) return; this.last.set('sk' + i, key); (b.children[0] as HTMLElement).style.transform = `scaleY(${k.toFixed(3)})`; b.children[3].textContent = left; b.classList.toggle('ready', k <= 0); if (i === 4) b.children[2].textContent = me.ult > 0 ? K.super.name : 'Awaken'; });
    const m = this.c.get('moves')!; (m.children[0] as HTMLElement).classList.toggle('off', me.rushCd > 0 && me.dashCd > 0); (m.children[1] as HTMLElement).classList.toggle('off', me.evade > 0); (m.children[1] as HTMLElement).style.setProperty('--k', String(1 - me.evade / EVADE_CD)); (m.children[1] as HTMLElement).classList.toggle('now', me.evade <= 0 && (me.st === 'stun' || me.st === 'fly'));
    const r = ranking(w); this.set('rank', w.training || this.el.classList.contains('street') ? '' : r.map((f) => `<li class="${f.id === 0 ? 'me' : ''}${f.st === 'dead' ? ' out' : ''}"><span>${esc(f.name)}</span><b>${f.kills}</b></li>`).join(''), true);
    if (this.callT > 0 && (this.callT -= dt) <= 0) this.c.get('call')!.classList.remove('on'); if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.c.get('combo')!.classList.remove('on'); this.hurtT *= Math.exp(-dt * 3.2); this.css('hurt', 'opacity', (Math.max(this.hurtT, hp < 0.3 ? 0.34 : 0)).toFixed(2));
    const d = this.c.get('dead')!, dead = me.st === 'dead' && !w.over; if (d.hidden === dead) d.hidden = !dead; if (dead) this.set('ds', `Back in ${Math.max(1, Math.ceil((170 - me.t) / 60))}`);
    const cr = hazardAt(w.tick, w.hazards), W = this.c.get('warn')!, near = cr.kind === 'crane' ? Math.abs(me.z - CRANE.z) < 9 : cr.kind === 'gantry' ? cr.x > me.x - 2 : Math.abs(me.z) < 3.4 && me.y < 2 && cr.x + 52 > me.x, danger = (cr.warn || cr.live) && near && me.st !== 'dead' && !w.over; if (W.hidden === danger) W.hidden = !danger; const bf = this.c.get('buff')!; if (bf.hidden === me.fury > 0) bf.hidden = me.fury <= 0; if (me.fury > 0) bf.style.setProperty('--k', String(me.fury / 600));
    for (let n = 0; n < 3; n++) { const q = w.items[n], E = this.c.get('it' + n)!, d = q ? Math.hypot(q.x - me.x, q.z - me.z) : 0; let on = !!q && !w.over && me.st !== 'dead' && d > 2.4; if (on) { const [x, y, ok] = project(q.x, q.y + 1.7, q.z); on = ok && x > 0 && x < innerWidth && y > 0; if (on) { E.style.transform = `translate(${x}px,${y}px)`; E.dataset.k = q.k; E.children[0].textContent = NAME[q.k]; E.children[1].textContent = `${Math.round(d)} m`; } } if (E.hidden === on) E.hidden = !on; }
    { const F = this.c.get('fin')!, q = finishable(w, me), on = !!q; if (F.hidden === on) F.hidden = !on; if (q && !this.touch) { const [x, y] = project(q.x, q.y + 1.2, q.z); F.style.transform = `translate(${clamp(x, 90, innerWidth - 90)}px,${clamp(y, 120, innerHeight - 190)}px) translate(-50%,-50%)`; } }
    const L = this.c.get('lock')!; L.hidden = !lock; if (lock) { const [x, y, ok] = project(lock.x, lock.y + 1.15, lock.z); L.hidden = !ok; L.style.transform = `translate(${x}px,${y}px)`; }
  }
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function localStorageGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
