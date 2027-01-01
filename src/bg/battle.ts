// The Battlegrounds mode: owns the world, reads the player's controls, runs the camera and feeds the screen.
import { Cinema, film, firing, landing, SCENES, type View } from './cinema';
import * as THREE from 'three';
import { audio } from '../audio';
import { eyeFov, FirstPerson } from '../game/eye';
import type { ThreeRenderer } from '../engine/renderer3d';
import { clamp, lerp } from '../game/anim';
import type { FighterStage } from '../game/characters';
import { type CharId, CHAR_NAMES, ROSTER } from '../game/moves';
import { BOSS_GOAL, EARN, careers, unlocks } from '../unlocks';
import { tintInk } from '../game/vfx';
import { parseLook, POWERS } from '../game/looks';
import type { VFX } from '../game/vfx';
import type { OrbitLook } from '../orbit';
import { BattleHud, BattleOpts } from './hud';
import { Arena, GHOST } from './arena';
import { Freight } from './freight';
import { HAZE, DARK } from './roof';
import { MOODS, type Pick } from './moods';
import { BALLAST, HALF, LOW, MapId, MAPS, PH } from './map';
import { Roof } from './roof';
import { Station } from './station';
import type { Ev } from './sim';
import { hazardAt, alive, createWorld, recruit, floorAt, idle, Inp, pick, stepWorld, World, wrapA, adminAct, foeOf, type Act, type BF } from './sim';
import { admin, ACTS } from '../admin';
import { Endless } from './net';
import { gist } from './rules';
import { Scenery } from './arena';
import { BattleView } from './view';

/** The square draws itself (game/city.ts); the brawl only needs something to stand in for a map. */
class Street extends Scenery { async load() { this.ready = true; } protected build() { /* nothing of its own */ } update() { /* nothing moves */ } prop() { /* no props */ } hazard() { /* none */ } }

const NAMES = ['Dex', 'Marlow', 'Tuck', 'Ines', 'Bishop', 'Oyelaran', 'Pike', 'Sable', 'Quill', 'Renko', 'Hatch', 'Moss'];
type V3 = [number, number, number];

export class Battle {
  world: World | null = null; arena: Arena; private arenas: Partial<Record<MapId, Arena>>; readonly view: BattleView; readonly hud: BattleHud; paused = false;
  camPos: V3 = [0, 4, 10]; camTar: V3 = [0, 1, 0]; fov = 52; roll = 0;
  private acc = 0; private keys = new Set<string>(); private tap: Partial<Inp> = {}; private held = { block: false, atk: false }; private locked = -1; private slow = 0; private lead = 0; private intro = 0; private padWas = 0; private stick = { x: 0, y: 0 };
  opts: BattleOpts = { char: 0, bots: 5, level: 1, minutes: 5, training: false, hazards: true, map: 'roof' };
  debug: Inp[] | null = null;

  constructor(private r: ThreeRenderer, stage: FighterStage, private fx: VFX, private orbit: OrbitLook, root: HTMLElement, private cb: { exit(): void; next(p: Pick): void; /** the player uses a move while walking about */ wake(t: Partial<Inp>): void; /** the trouble in the square is over */ calm(): void; /** swung at a real person in the square */ tag(id: string): void; /** the plaza's own stick and jump button stay under the thumbs */ stick(): { x: number; y: number }; jump(): boolean }) {
    this.arena = new Roof(r.lowPower); this.arenas = { roof: this.arena }; r.scene.add(this.arena.group); this.view = new BattleView(stage, fx, r.scene, this.arena, r.lowPower);
    this.hud = new BattleHud(root, { resume: () => this.pause(false), restart: () => this.start(this.opts), exit: () => { this.stop(); cb.exit(); }, next: (p) => cb.next(p), tap: (k, v) => { if (k === 'block' || k === 'atk') { this.held[k] = !!v; if (k === 'atk' && v) this.tap.atk = true; } else if (v) Object.assign(this.tap, { [k]: v }); if (!this.world && v) { const t = this.tap; this.tap = {}; cb.wake(t); } }, stick: (x, y) => { this.stick = { x, y }; }, pause: () => this.pause(!this.paused) });
    window.addEventListener('keydown', (e) => { if (e.repeat) return; if (!this.world) { this.keys.add(e.code); return; } this.key(e); }); window.addEventListener('keyup', (e) => this.keys.delete(e.code)); window.addEventListener('blur', () => { this.keys.clear(); this.held.block = this.held.atk = false; });
    const c = r.canvas;
    c.addEventListener('mousedown', (e) => { if (!this.world || this.paused || this.world.over || r.lowPower) return; if (document.pointerLockElement !== c) { try { void (c.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* the frame may refuse; dragging still turns the camera */ } } if (e.button === 0) { this.tap.atk = true; this.held.atk = true; } if (e.button === 2) this.held.block = true; });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.held.atk = false; if (e.button === 2) this.held.block = false; });
    window.addEventListener('mousemove', (e) => { if (this.world && document.pointerLockElement === c && !this.paused) { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) orbit.quiet = 0; orbit.yaw += clamp(e.movementX, -150, 150) * 0.0024 * this.hud.sens; orbit.pitch = clamp(orbit.pitch + clamp(e.movementY, -150, 150) * 0.0019 * this.hud.sens, orbit.minPitch, orbit.maxPitch); } });
    document.addEventListener('pointerlockchange', () => { if (this.world && !document.pointerLockElement && this.wasLocked && !this.world.over) this.pause(true); this.wasLocked = !!document.pointerLockElement; });
  }
  private wasLocked = false; private eye = new FirstPerson();
  get active() { return !!this.world; }

  /** Fetch a map's scenery. Nothing on screen changes until start(). */
  load(id: MapId, onProgress?: (f: number) => void) { let a = this.arenas[id]; if (!a) { a = this.arenas[id] = id === 'freight' ? new Freight(this.r.lowPower) : id === 'station' ? new Station(this.r.lowPower) : id === 'plaza' ? new Street(MAPS.plaza, this.r.lowPower) : new Roof(this.r.lowPower); this.r.scene.add(a.group); } return a.load(onProgress); }

  /** The connection for endless fights. It outlives the maps. */
  readonly net = new Endless(4); private epoch = 0;
  /** what the player still had from the last scuffle in the square */ private kept: { c: CharId; meter: number; ult: number; used: boolean; leak: BF['leak']; cds: BF['cds']; hp: number; at: number } | null = null;
  private quiet = 0; private score: { c: CharId; k: number; d: number } | null = null;
  get street() { return !!this.world && !!this.opts.street; }
  /** Trouble in the square: everybody starts where they were standing, and nobody joins in until they are hit. */
  private brawl(o: BattleOpts, first: Partial<Inp>) {
    const S = o.street!, w = this.world!, me = w.f[0]; [me.x, me.y, me.z, me.yaw] = S.at; me.inv = 0; me.vx = me.vz = 0; w.goal = Infinity; w.endless = true;
    const k = this.kept; if (k && k.c === o.char) { const gone = Math.round((performance.now() - k.at) * 0.06); me.meter = k.meter; me.leak = k.leak; me.cds = k.cds.map((c) => Math.max(0, c - gone)) as BF['cds']; me.hp = Math.min(me.hp, k.hp + gone * 0.05); if (k.ult > gone) { me.ult = k.ult - gone; me.superUsed = k.used; } }
    for (const q of S.folk) { const f = recruit(w, { char: q.char, name: q.name, bot: !q.online, level: 1 }, [q.x, q.z]); f.yaw = q.yaw; f.who = q.id; f.peace = true; f.inv = 0; f.look = q.look; if (q.online) f.net = true; }
    this.quiet = 0; this.intro = 0; this.view.setup(w); this.camPos = [...S.cam]; this.camTar = [me.x, me.y + 1.5, me.z]; this.hud.show(w, o); this.tap = { ...first };
  }
  private calmer(dt: number, ev: Ev[]) {
    const w = this.world!, me = w.f[0]; for (const e of ev) if (('a' in e && e.a === 0) || ('v' in e && e.v === 0) || ('id' in e && e.id === 0 && e.k !== 'jump' && e.k !== 'land')) this.quiet = 0;
    for (const f of w.f) if (f.bot && !f.peace && (Math.hypot(f.x - me.x, f.z - me.z) > 24 || me.hp <= 0)) f.peace = true;
    const hot = w.f.some((f) => f.bot && !f.peace && f.st !== 'dead') || !(me.st === 'free' && me.ground); this.quiet = hot ? 0 : this.quiet + dt; if (this.quiet > 2.6) this.cb.calm();
  }
  async start(o: BattleOpts, first: Partial<Inp> = {}) {
    for (const c of ROSTER) tintInk(c, c === o.char ? POWERS[parseLook(unlocks.look(c))[1]].c : null);
    if (!o.endless) { this.net.close(); this.score = null; } this.opts = o; const boss = o.boss, names = [...NAMES].sort(() => Math.random() - 0.5), chars: CharId[] = careers.draft(names.slice(0, o.endless || o.street ? 0 : o.bots), ROSTER); if (boss !== undefined) chars.splice(0, chars.length, boss);
    this.world = createWorld([{ char: o.char, name: 'You', bot: false }, ...chars.map((char, i) => ({ char, name: boss !== undefined ? CHAR_NAMES[boss] : o.training ? 'Dummy' : names[i], bot: !o.training, level: boss !== undefined ? EARN[boss]!.level : o.level, meter: boss !== undefined ? 60 : 0 }))], (Date.now() & 0xffffff) | 1, { minutes: o.minutes, goal: boss !== undefined ? BOSS_GOAL : undefined, training: o.training, hazards: o.hazards && !o.training && !(o.endless && this.net.rules?.hazards === 0), map: o.map }); this.arena.group.visible = false; this.arena = this.view.arena = this.arenas[o.map]!;
    const mine = this.world.f[0]; mine.adm = this.power; this.view.me = 0;
    if (o.endless) { const t = this.net.turn; this.epoch = t.e; if (this.score?.c === o.char) { mine.kills = this.score.k; mine.deaths = this.score.d; } this.net.onPeople = (q) => this.hud.note(q); this.net.attach(this.world); const s = this.world.f[0]; s.name = this.net.seat?.name ?? 'You'; }
    if (o.street) { this.acc = 0; this.paused = false; this.locked = -1; this.slow = 0; this.orbit.setLimits(0.3, 9, -0.25, 1.15, true); this.brawl(o, first); this.arena.group.visible = true; HAZE.value.setRGB(...MOODS.plaza[0].haze); return; }
    this.view.setup(this.world); this.arena.group.visible = true; audio.setRail(o.map === 'freight' ? 1 : 0); { const m = MOODS[o.map][o.mood ?? 0]; this.arena.mood(m.power ?? 1, m.red ?? 0, o.mood ?? 0); HAZE.value.setRGB(...m.haze); DARK.value = 1 - m.lit; } this.acc = 0; this.paused = false; this.locked = -1; this.cine.stop(); this.view.act = null; this.hud.film(false); if (SCENES[o.char]) { void (o.char === 11 ? this.view.ship : this.view.moon); const me = this.world.f[0]; this.showScene('enter', () => { me.y = Math.max(floorAt(me.x, me.z), -5); me.vx = me.vy = me.vz = 0; me.ground = true; me.st = 'free'; me.t = 0; me.inv = 60; this.orbit.yaw = Math.PI / 2 - me.yaw; }); } this.slow = 0; this.intro = 1; this.tap = {}; this.keys.clear(); this.stick = { x: 0, y: 0 };
    this.orbit.setLimits(0.3, 9, -0.25, 1.15, true); const f = this.world.f[0]; this.orbit.reset(Math.PI / 2 - f.yaw, 0.24, 5); this.camPos = o.map === 'station' ? [f.x * 0.7, 5.2, f.z * 0.6] : [f.x * 2.4, 9, f.z * 2.4]; this.camTar = [0, 1.5, 0];
    this.hud.show(this.world, o); audio.play('round_start', { power: 0.9 });
  }
  /** What an admin may do here. In an endless fight that is for the server to say. */
  private get power() { return admin.ok && !(this.opts.endless && this.net.online && !this.net.seat!.admin) ? admin.pow : undefined; }
  /** Leave the scuffle and go back to walking: hands over where everybody ended up. */
  settle() { const w = this.world!, me = w.f[0]; this.kept = { c: me.char, meter: me.meter, ult: me.ult, used: me.superUsed, leak: me.leak, cds: [...me.cds], hp: me.hp, at: performance.now() }; const f = w.f; this.world = null; this.view.clear(); this.arena.group.visible = false; return f; }
  stop() { this.net.close(); this.score = null; if (!this.world) { this.hud.hide(); return; } audio.music.duck(false); this.world = null; this.view.clear(); this.arena.group.visible = false; audio.setRail(0); this.hud.hide(); this.fx.reset(); if (document.pointerLockElement) document.exitPointerLock(); }
  /** With other people in the room the fight does not wait; the menu is just on top of it. */
  private get halted() { return this.paused && !(this.opts.endless && this.net.online); }
  pause(on: boolean) { if (!this.world || this.world.over) return; this.paused = on; this.hud.setPaused(on); if (on && document.pointerLockElement) { this.wasLocked = false; document.exitPointerLock(); } this.keys.clear(); this.held.block = this.held.atk = false; }

  // ------------------------------------------------------------------ controls
  private key(e: KeyboardEvent) {
    if (this.cine.scene && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); this.cine.skip(); return; }
    const c = e.code; if (c === 'Escape' || c === 'KeyP') { this.pause(!this.paused); return; } if (this.paused) return;
    if (/^(Space|Tab|Arrow|Digit)/.test(c)) e.preventDefault(); this.keys.add(c);
    if (c === 'Space') this.tap.jump = true; else if (c === 'KeyJ') this.tap.atk = true; else if (c === 'KeyQ' || c.startsWith('Shift')) this.tap.dash = true; else if (c === 'Digit5' || c === 'KeyE') this.tap.skill = 6; else if (/^Digit[1-4]$/.test(c)) this.tap.skill = Number(c[5]) as Inp['skill']; else if (c === 'KeyG' || c === 'Digit5') this.tap.skill = 5; else if (c === 'Tab' || c === 'KeyT') this.toggleLock(); else if (c === 'KeyV') this.orbit.toggleFirst(); else if (c === 'KeyR') this.tap.skill = 7; else { const a = ACTS.find((q) => q.key === c); if (a) this.act(a.id); }
  }
  private toggleLock() { const w = this.world!; if (this.locked >= 0) { this.locked = -1; return; } const t = pick(w, w.f[0], this.aim(), 16, 1.4); this.locked = t?.id ?? -1; }
  /** Finger on the open screen. */
  touchHit(down: boolean) { if (!this.world || this.paused || this.world.over) { this.held.atk = false; return; } if (down) this.tap.atk = true; this.held.atk = down; }
  /** Admin moves, from the panel or the keyboard. */
  act(a: Act) { const w = this.world; if (!w || !admin.ok || this.paused) return; w.f[0].adm = admin.pow; adminAct(w, w.f[0], a); }
  /** Let the mouse go for the admin panel without pausing the fight. */
  freeMouse() { if (document.pointerLockElement) { this.wasLocked = false; document.exitPointerLock(); } }
  private aim() { return Math.PI / 2 - this.orbit.yaw; }
  private pad(dt: number): { x: number; y: number; jump: boolean; atk: boolean; block: boolean } | null {
    const g = [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected); if (!g) return null; const dz = (n: number) => (Math.abs(n) < 0.16 ? 0 : n), b = (i: number) => !!g.buttons[i]?.pressed; let now = 0; for (let i = 0; i < 16; i++) if (b(i)) now |= 1 << i; const hit = (i: number) => !!(now & ~this.padWas & (1 << i)); this.padWas = now;
    if (hit(9)) this.pause(!this.paused); if (this.paused) return null;
    if (dz(g.axes[2] ?? 0) || dz(g.axes[3] ?? 0)) this.orbit.quiet = 0; this.orbit.yaw += dz(g.axes[2] ?? 0) * dt * 3.4; this.orbit.pitch = clamp(this.orbit.pitch + dz(g.axes[3] ?? 0) * dt * 2, this.orbit.minPitch, this.orbit.maxPitch);
    if (hit(0)) this.tap.jump = true; if (hit(2)) this.tap.atk = true; if (hit(1)) this.tap.dash = true; const s = hit(12) ? 1 : hit(15) ? 2 : hit(13) ? 3 : hit(14) ? 4 : hit(3) ? 5 : hit(10) ? 6 : hit(6) ? 7 : 0; if (s) this.tap.skill = s as Inp['skill']; if (hit(11)) this.toggleLock(); if (hit(8)) this.orbit.toggleFirst();
    return { x: dz(g.axes[0] ?? 0), y: -dz(g.axes[1] ?? 0), jump: b(0), atk: b(2), block: b(5) || b(4) || b(7) };
  }
  private read(p: ReturnType<Battle['pad']>): Inp {
    if (this.opts.street) this.stick = this.cb.stick();
    const K = (...c: string[]) => c.some((x) => this.keys.has(x)); let x = (K('KeyD', 'ArrowRight') ? 1 : 0) - (K('KeyA', 'ArrowLeft') ? 1 : 0) + this.stick.x + (p?.x ?? 0), y = (K('KeyW', 'ArrowUp') ? 1 : 0) - (K('KeyS', 'ArrowDown') ? 1 : 0) + this.stick.y + (p?.y ?? 0); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    const a = this.aim(), s = Math.sin(a), c = Math.cos(a), t = this.tap; this.tap = {}; if (this.opts.street && this.cb.jump()) t.jump = true;
    return { mx: s * y - c * x, mz: c * y + s * x, aim: a, jump: !!t.jump, jumpHeld: K('Space') || !!p?.jump, atk: !!t.atk || K('KeyJ') || this.held.atk || !!p?.atk, block: K('KeyF', 'KeyK') || this.held.block || !!p?.block, dash: !!t.dash, skill: t.skill ?? 0 };
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    const w = this.world; if (!w) return; const p = this.pad(dt), me = w.f[0]; if (this.opts.endless) { const t = this.net.turn; this.hud.status = { left: t.left, people: this.net.people, online: this.net.online, code: this.net.seat ? this.net.code : '', solo: this.net.alone, rules: this.net.rules ? gist(this.net.rules) : '' }; this.score = { c: me.char, k: me.kills, d: me.deaths }; if (t.e !== this.epoch) { this.epoch = t.e; this.cb.next({ map: t.map, mood: t.mood }); return; } if (this.net.seat && me.name !== this.net.seat.name) me.name = this.net.seat.name; }
    if (this.halted) { audio.music.duck(true); this.view.update(w, 0, 1); return; }
    if (this.cine.scene) { // the fight waits for the film
      const A = this.view.act!, S = this.view.set(me, A.y); A.f = this.cine.f; this.tap = {}; this.view.ear.set(...film(this.cine.scene.cuts, this.cine.f + dt * 60, S.P).p); this.view.eye.copy(this.view.ear); this.cine.step(dt, S, this.filmT += dt); const q = this.cine.scene; if (q) { A.f = this.cine.f; this.view.update(w, dt, 1); this.camera(dt); const T = q.title; this.hud.film(true, T && this.cine.f > T[2] && this.cine.f < T[3] ? T : null, this.cine.f > 24); audio.music.duck(false); audio.setIntensity(0.9); return; } this.view.act = null; this.hud.film(false); this.acc = 0;
    }
    this.slow = Math.max(0, this.slow - dt); this.intro = Math.max(0, this.intro - dt * 0.75); const rate = w.over ? (w.over < 80 ? 0.3 : 1) : this.slow > 0 ? 0.28 : 1;
    this.acc = Math.min(this.acc + dt * rate, 0.1); this.view.ear.set(me.x, me.y, me.z);
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60; const inp: (Inp | null)[] = w.f.map(() => null); inp[0] = this.debug?.[0] ?? (this.intro > 0.25 || this.paused ? idle(this.aim()) : this.read(p)); if (this.debug) for (let i = 1; i < w.f.length; i++) inp[i] = this.debug[i] ?? idle(w.f[i].yaw); else if (w.training) for (let i = 1; i < w.f.length; i++) inp[i] = this.dummy(i);
      w.f[0].adm = this.power; // signing in or out takes effect mid-fight
      const early = this.opts.endless ? this.net.before(w) : []; if (this.opts.endless) this.view.fit(w); this.view.mark(w); const now = stepWorld(w, inp); if (this.opts.endless) this.net.after(w, now); const ev = early.length ? [...early, ...now] : now; this.view.events(w, ev); this.hud.events(w, ev);
      for (const e of ev) { if (e.k === 'tag' && this.opts.street) { const id = w.f[e.v].who!; this.cb.tag(id); return; } if (e.k === 'ko' && e.a === 0 && !w.over && !(this.opts.endless && this.net.people > 1)) this.slow = 0.32; if (e.k === 'ko' && e.a === 0 && !w.training) { const c = unlocks.ko(); if (c !== null) this.hud.ready(c); } if (e.k === 'ko' && e.a > 0 && w.f[e.a].bot && !w.training && this.opts.boss === undefined) { const c = careers.ko(w.f[e.a].name); if (c !== null) this.hud.earned(w.f[e.a].name, c); } if (e.k === 'over') { this.slow = 0; if (document.pointerLockElement) { this.wasLocked = false; document.exitPointerLock(); } } if ((e.k === 'awaken' || e.k === 'super') && e.id === 0 && this.showScene(e.k)) { this.acc = 0; continue; } if (e.k === 'super' && e.id === 0 && !(this.opts.endless && this.net.people > 1)) this.slow = 0.18; if (e.k === 'spawn' && e.id === 0) this.orbit.yaw = Math.PI / 2 - me.yaw; }
      if (this.opts.street) { this.calmer(1 / 60, ev); if (!this.world) return; }
    }
    this.view.update(w, dt * rate, this.acc * 60); this.camera(dt); this.hud.frame(w, dt, this.locked >= 0 ? w.f[this.locked] : null, (x, y, z) => this.project(x, y, z));
    let heat = 0; for (const f of w.f) if (f !== me && alive(f) && Math.hypot(f.x - me.x, f.z - me.z) < 7) heat += 0.16; audio.setIntensity(clamp(0.25 + heat + (me.ult > 0 ? 0.35 : 0) + (!w.training && w.left < 3600 ? 0.3 : 0), 0, 1)); audio.music.duck(this.halted || w.over > 0);
  }
  private dummy(i: number): Inp { const w = this.world!, f = w.f[i], g = this.hud.dummy; if (f.hp < 30 && f.st === 'free' && f.calm > 300) f.hp = 100; return { ...idle(f.yaw), block: g === 'guard', atk: g === 'attack' && Math.hypot(w.f[0].x - f.x, w.f[0].z - f.z) < 2.2 && w.tick % 40 === 0, aim: Math.atan2(w.f[0].x - f.x, w.f[0].z - f.z) }; }
  private _p = new THREE.Vector3();
  private project(x: number, y: number, z: number): [number, number, boolean] { const p = this._p.set(x, y, z).project(this.r.camera); return [(p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight, p.z < 1]; }

  /** What the renderer should use this frame. */
  view1: V3 = [0, 4, 10]; tar1: V3 = [0, 1, 0]; private fov1 = 52; private eyeK = 0; private upT = 0;
  /** how far inside the fighter's head the camera is, and the eyelids */
  get gaze(): [number, number] { return [this.eyeK, this.eye.lid]; }
  get lens() { return this.eyeK > 0 ? this.fov1 : this.fov; }
  /** which side a finisher is filmed from: 0 none, 2 no room */ private shot = 0;
  private foe = -1;
  /** First person: turn the eyes to whoever the fight is with, a moment after the player stops looking around by hand. */
  private follow(dt: number, me: BF) {
    const w = this.world!, o = this.orbit; o.quiet += dt; if (!o.first || w.over || me.st === 'dead' || me.st === 'spawn') { this.foe = -1; return; }
    const scene = me.st === 'grab' && !!me.skill?.grab?.fatal && me.grabId >= 0, t = scene ? w.f[me.grabId] : this.locked >= 0 ? w.f[this.locked] : foeOf(w, me, this.foe); this.foe = t ? t.id : -1; if (!t || (!scene && this.locked < 0 && o.quiet < (me.adm?.auto ? 0.5 : 0.8))) return;
    const B = this.view.bodies[t.id] ?? t, M = this.view.bodies[0], dx = B.x - M.x, dz = B.z - M.z, d = Math.hypot(dx, dz), k = (1 - Math.exp(-dt * 9)) * clamp((d - 0.25) / 0.8, 0, 1), cap = dt * 7; // nose to nose the angle means nothing, so ease off
    o.yaw += clamp(wrapA(Math.atan2(dz, dx) - o.yaw) * k, -cap, cap);
    const low = scene ? 1.38 : t.st === 'down' || t.st === 'rise' ? 0.35 : 1.25, want = clamp(Math.atan2(M.y + 1.6 * (me.adm?.giant ? 1.6 : 1) - (B.y + low), Math.max(0.9, d)), -0.9, 0.8); o.pitch += clamp((want - o.pitch) * k * 0.7, -cap, cap);
  }
  private cine = new Cinema(); private filmT = 0;
  /** How fast the rain is falling: some people can stop it. */
  get still() { const w = this.world, q = this.cine.scene; if (!w) return 1; if (q) return q.still?.(this.cine.f) ?? 1; for (const f of w.f) if (f.char === 12 && f.skill && ((f.st === 'skill' && f.skill.id === 'holdstill' && f.t > 11 && f.t < 58) || (f.st === 'grab' && f.skill.id === 'fin12' && f.t > 35 && f.t < 146))) return 0; return 1; }
  /** Play one of the owner's scenes, unless there are real people in the fight who would have to sit and wait for it. */
  private showScene(n: 'enter' | 'awaken' | 'super', done?: () => void) { const w = this.world!, me = w.f[0], q = SCENES[me.char]?.[n]; if (!q || w.f.some((f) => f.net) || this.opts.endless || matchMedia('(prefers-reduced-motion: reduce)').matches) return false; this.view.act = { id: 0, scene: q, f: 0, y: Math.max(floorAt(me.x, me.z, n === 'enter' ? undefined : me.y + 0.5), -5) }; this.hud.skip = () => this.cine.skip(); this.cine.play(q, done); return true; }
  /** A shot somebody planned, if there is one for this moment. */
  private planned(me: BF): View | null {
    const w = this.world!, wide = innerWidth < innerHeight * 0.92 ? 14 : 0, A = this.view.act; if (this.cine.scene && A) return film(this.cine.scene.cuts, this.cine.f, this.view.set(me, A.y).P, wide); if (me.st === 'skill' && (me.skill?.id === 'fleet' || me.skill?.id === 'moonfall')) return landing(me.t, this.view.set(me).P, wide);
    const S = me.st === 'grab' ? me : me.st === 'held' ? w.f[me.heldBy] : null; return (S?.skill?.id === 'fin11' || S?.skill?.id === 'fin12') && !w.over ? firing(S.t, this.view.set(S).P, wide, S.char) : null;
  }
  private camera(dt: number) {
    this.eyeK = 0;
    const plan = this.planned(this.world!.f[0]); if (plan) this.view.eye.set(...plan.p); if (!this.cine.scene) this.hud.film(!!plan); this.view.lens = plan ? plan.p : null; if (plan) { this.camPos = [...plan.p]; this.camTar = [...plan.t]; this.view1 = [...plan.p]; this.tar1 = [...plan.t]; this.fov = plan.fov; this.roll = plan.roll; GHOST.value = 1; this.view.aim = null; this.hud.first(false, false); return; }
    const w = this.world!, me = w.f[0], b = this.view.bodies[0], o = this.orbit, portrait = innerWidth < innerHeight * 0.92; if (this.locked >= 0) { const t = w.f[this.locked]; if (!alive(t) || Math.hypot(t.x - me.x, t.z - me.z) > 20) this.locked = -1; else o.yaw += wrapA(Math.atan2(t.z - me.z, t.x - me.x) - o.yaw) * (1 - Math.exp(-dt * 7)); }
    this.follow(dt, me);
    // zoomed all the way in: look out of the fighter's own eyes, and step outside for throws, falls and leaps
    const first = o.first, inside = first && !w.over && this.intro <= 0.25 && me.st !== 'spawn' && !(me.st === 'dead' && me.t > 46);
    GHOST.value = inside ? 0 : 1; o.minPitch = first ? -1.15 : -0.25; o.maxPitch = first ? 1.25 : 1.15; if (!first) o.pitch = clamp(o.pitch, -0.25, 1.15);
    let fx = Math.cos(o.yaw), fz = Math.sin(o.yaw); const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch); let x = b.x, y = Math.max(-5, b.y), z = b.z, dist = (first ? 4.8 : o.dist) + (me.char === 11 ? 1.5 : me.char === 12 ? 0.7 : me.char === 17 ? 0.9 : 0) + (portrait ? 1.4 : 0) + (me.skill?.leap && me.st === 'skill' ? 2.2 : 0) + (me.slot === 4 && me.st === 'skill' ? (me.ult > 0 ? 3 : 4.5) : 0), side = portrait ? 0 : 0.55, up = (me.char === 11 ? 1.95 : me.char === 12 ? 1.78 : 1.62) * (me.adm?.giant ? 1.6 : 1); if (me.adm?.giant) dist *= 1.45;
    if (w.over) { const v = this.view.bodies[w.winner] ?? b; x = v.x; y = v.y; z = v.z; const a = w.over * 0.004 + 0.4; fx = Math.cos(a); fz = Math.sin(a); dist = 4.2; side = 0; } else if (me.st === 'dead') { const k = me.lastHit >= 0 ? this.view.bodies[me.lastHit] : null; if (k) { x = k.x; y = k.y; z = k.z; } dist = 7; }
    const run = clamp(Math.hypot(me.vx, me.vz) / 9, 0, 1.6); this.lead = lerp(this.lead, run, 1 - Math.exp(-dt * 4));
    const tx = x - fz * side, tz = z + fx * side, ty = y + up; let d = dist; const map = MAPS[this.opts.map], body = hazardAt(w.tick, w.hazards).body, shut = body ? [...map.solids, body] : map.solids; // pull the camera in front of walls
    const inWall = (cx: number, cy: number, cz: number) => shut.some((s) => cy < s.h + 0.15 && cy > (s.b ?? 0) - 0.3 && cx > s.x0 - 0.2 && cx < s.x1 + 0.2 && cz > s.z0 - 0.2 && cz < s.z1 + 0.2 && (s.mat !== 'parapet' || s.h > 4) && s.mat !== 'planter') || map.blocks.some((q) => cx > q[0] && cx < q[1] && cy > q[2] && cy < q[3] && cz > q[4] && cz < q[5]) || map.rounds.some((q) => cy < q.h && Math.hypot(cx - q.x, cz - q.z) < q.r + 0.2);
    for (let k = 0.6; k < dist; k += 0.25) if (inWall(tx - fx * cp * k, ty + sp * k, tz - fz * cp * k)) { d = Math.max(0.9, k - 0.3); break; }
    const want: V3 = [tx - fx * cp * d, Math.max(-6, ty + sp * d), tz - fz * cp * d], q = 1 - Math.exp(-dt * (this.intro > 0 ? 3.2 : 17)), qt = 1 - Math.exp(-dt * (this.intro > 0 ? 4 : 20)); { const g = floorAt(want[0], want[2], want[1] + 1.5); if (g > -5) want[1] = Math.max(g + 0.35, want[1]); // look over a parapet, never through it
      if (map.tow) { const out = Math.max(Math.abs(want[2]) - 6.7, 0.75 - Math.abs(want[2])); if (y > -0.5) want[1] = Math.max(want[1], 0.35 + clamp(out + 0.5, 0, 1) * 1.75); else want[1] = Math.max(want[1], BALLAST + 0.5); }
      const low = me.z > 17, o = low ? Math.max(LOW.x0 - want[0], want[0] - LOW.x1, want[2] - LOW.z1) : y > -1 ? Math.max(Math.abs(want[0]) - HALF.x, Math.abs(want[2]) - HALF.z) : -9; if (this.opts.map === 'roof' && o > -0.7 && y > -5) want[1] = Math.max(want[1], (low ? LOW.y : 0) + PH + 0.3 + clamp(o + 0.7, 0, 1.6) * 1.05); }
    const tar: V3 = [tx + fx * 2.2, ty - sp * 1.5 - 0.22, tz + fz * 2.2]; let qs = q, qe = qt;
    // a finisher the player is part of is filmed from the side, sliding round to the front of whoever is taking it
    const A = me.st === 'grab' ? me : me.st === 'held' ? w.f[me.heldBy] : null, S = A?.skill?.grab?.fatal ? A : null; if (!S) this.shot = 0; else {
      const a = this.view.bodies[S.id], o = S.grabId >= 0 && S.t <= S.skill!.grab!.rel ? this.view.bodies[S.grabId] : null, u = clamp(S.t / S.skill!.grab!.rel, 0, 1), m = (n: 'x' | 'y' | 'z') => (o ? (a[n] + o[n]) / 2 : a[n]), far = (portrait ? 4.6 : 3.1) + (S.t > S.skill!.grab!.rel ? 1.3 : 0), my = Math.max(a.y, m('y')), at = (sd: number, k: number): V3 => { const g = S.yaw + sd * (2.1 - 1.15 * u); return [m('x') + Math.sin(g) * far * k, my + 0.95 + 0.5 * u, m('z') + Math.cos(g) * far * k]; };
      if (!this.shot) { const clear = (sd: number) => [0.4, 0.6, 0.8, 1].every((k) => !inWall(...at(sd, k))); this.shot = clear(1) ? 1 : clear(-1) ? -1 : 2; }
      if (this.shot !== 2) { const p = at(this.shot, 1); for (let i = 0; i < 3; i++) want[i] = p[i]; tar[0] = m('x'); tar[1] = my + 1.05 + (o ? Math.max(0, o.y - a.y) * 0.3 : 0); tar[2] = m('z'); qs = qe = 1 - Math.exp(-dt * 9); }
    }
    for (let i = 0; i < 3; i++) this.camPos[i] = lerp(this.camPos[i], want[i], qs); for (let i = 0; i < 3; i++) this.camTar[i] = lerp(this.camTar[i], tar[i], qe);
    this.fov = lerp(this.fov, (portrait ? 66 : 54) - (S && this.shot !== 2 ? 8 : 0) + this.lead * 6 - this.fx.punch * 5, 1 - Math.exp(-dt * 10)); this.roll = lerp(this.roll, 0, 1 - Math.exp(-dt * 6));
    // a wall at the player's back brings the camera right up to them: let them go see-through rather than fill the screen
    { const room = Math.hypot(this.camPos[0] - b.x, this.camPos[1] - (b.y + 1.2), this.camPos[2] - b.z), big = me.char === 11 || me.char === 17 ? 1.35 : 1; b.f.u.uFade.value = first || S || w.over ? 1 : clamp((room / big - 1.1) / 1.3, 0.3, 1); }
    // the fists come up when somebody is close or a punch has just been thrown; otherwise the arms swing like anyone's
    if (me.st === 'm1' || me.st === 'stun' || me.st === 'block' || me.combo > 0 || w.f.some((f) => f !== me && alive(f) && Math.hypot(f.x - me.x, f.z - me.z) < 4.2 && Math.abs(f.y - me.y) < 3)) this.upT = 1.6; else this.upT -= dt; b.f.guard = this.upT > 0;
    const lost = me.st === 'fly' || me.st === 'down' || me.st === 'held' || me.st === 'dead' ? 1 : me.st === 'rise' ? clamp(1 - me.t / 16, 0, 1) : me.st === 'skill' && me.skill?.leap ? 0.25 : 0;
    this.eye.stare = me.st === 'grab' && !!me.skill?.grab?.fatal; const k = this.eye.step(b.f, inside, dt, o.yaw, o.pitch, lost, me.st === 'dead' ? clamp((me.t - 14) / 26, 0, 1) : 0), e = this.eye.at; this.hud.first(inside && k > 0.6, this.upT > 0 || me.hp < 45); this.view.aim = inside ? this.aim() : null; if (k <= 0) { this.view1 = [...this.camPos]; this.tar1 = [...this.camTar]; return; }
    // the third-person rig keeps running underneath, so stepping out again starts from the right place
    const at: V3 = [e.x, e.y, e.z], g = this.eye.dir, to: V3 = [e.x + g.x * 3, e.y + g.y * 3, e.z + g.z * 3]; this.view1 = this.camPos.map((v, i) => lerp(v, at[i], k)) as V3; this.tar1 = this.camTar.map((v, i) => lerp(v, to[i], k)) as V3; this.fov1 = lerp(this.fov, eyeFov(innerWidth / innerHeight) + this.lead * 2 - this.fx.punch * 2, k); this.roll = lerp(this.roll, this.eye.roll, k); this.eyeK = k;
  }
}
