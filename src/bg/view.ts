// Draws a Battlegrounds world: picks animation for every body, plays effects and sound for every event.
import * as THREE from 'three';
import { audio } from '../audio';
import { clamp, Key, lerp } from '../game/anim';
import { AIR_CLIP, FighterStage, NameTag, WIN_CLIP } from '../game/characters';
import type { Fighter } from '../game/fighter';
import { INK, K, VFX } from '../game/vfx';
import { audChar } from '../duel';
import { CHOREO, LIMBS, m1Strike } from './choreo';
import { PADS, PROP, PROPS } from './map';
import type { Roof } from './roof';
import { Ball, BF, craneAt, DROP, Ev, floorAt, kit, World } from './sim';

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v(0, 1), rad = Math.PI / 180;
const DEBRIS: Record<string, [number, number, number]> = { crate: [0.24, 0.15, 0.08], barrel: [0.09, 0.14, 0.2], drum: [0.3, 0.08, 0.05], gas: [0.35, 0.33, 0.3], ac: [0.38, 0.38, 0.36], barrier: [0.3, 0.29, 0.27], bin: [0.16, 0.16, 0.16], generator: [0.3, 0.07, 0.04], utility: [0.22, 0.26, 0.24], bags: [0.03, 0.03, 0.035] };
const FLIP: Key[] = [{ f: 0, c: 'jump_air', t: 0.4 }, { f: 5, c: 'jump_land', t: 0.3, e: 'out', flip: 40, y: 0.15 }, { f: 21, c: 'jump_land', t: 0.34, e: 'lin', flip: 330, y: 0.15 }, { f: 28, c: 'jump_air', t: 0.6, e: 'out', flip: 360 }];

interface Body { f: Fighter; key: string; tag: NameTag; px: number; py: number; pz: number; x: number; y: number; z: number; tilt: number; rate: number; yaw: number; hitClip: string; serial: number; flips: number; dash: string; bolts: number; }

export class BattleView {
  readonly bodies: Body[] = []; private grow = new Set<number>(); private pool = new Map<string, Fighter>(); private balls = new Map<number, THREE.Object3D>(); private group = new THREE.Group();
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private tmp = v(); me = 0; /** first person: the player's body squares up to where they look */ aim: number | null = null; ear = v(); private shardG = new THREE.OctahedronGeometry(0.16, 0).scale(0.45, 0.45, 2.6); private shardM = new THREE.MeshStandardMaterial({ color: 0x0b2a22, roughness: 0.08, metalness: 0.2, emissive: 0x1fae84, emissiveIntensity: 1.4 });
  private slagM = new THREE.MeshStandardMaterial({ color: 0x140a06, roughness: 0.9, emissive: 0xff5a12, emissiveIntensity: 2.6 }); private slagG = new THREE.IcosahedronGeometry(0.3, 1);
  constructor(private stage: FighterStage, private fx: VFX, private scene: THREE.Scene, private roof: Roof, private lite: boolean) { scene.add(this.group); }

  setup(w: World) {
    this.clear(); const seen = new Map<number, number>();
    w.f.forEach((s) => { const n = seen.get(s.char) ?? 0; seen.set(s.char, n + 1); const lite = this.lite || s.id !== this.me, key = `${s.char}|${n}|${lite}`; let f = this.pool.get(key); if (!f) { f = this.stage.assets.make(s.char, n > 0, lite); this.pool.set(key, f); this.scene.add(f.root); } f.setAlt(n > 0); f.visible = true; f.turn = 22;
      const tag = new NameTag(); f.root.add(tag.sprite); tag.sprite.position.set(0, 2.3, 0); tag.sprite.visible = s.id !== this.me;
      this.bodies.push({ f, key, tag, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, tilt: 0, rate: 0, yaw: s.yaw, hitClip: 'hit', serial: -1, flips: 0, dash: 'dash', bolts: 0 }); f.at(s.x, s.y, s.z, s.yaw, true); });
    for (let i = 0; i < PROPS.length; i++) this.roof.prop(i, 1); this.fx.reset(); this.fx.floorAt = (x, z) => Math.max(-40, floorAt(x, z)); this.fx.dust = [0.4, 0.36, 0.32];
  }
  clear() { this.roof.yard?.clear(); for (const g of this.axes.values()) g.visible = false; for (const b of this.bodies) { b.f.visible = false; b.f.root.remove(b.tag.sprite); b.tag.dispose(); b.f.reachTo = null; b.f.power = 0; } this.bodies.length = 0; for (const o of this.balls.values()) this.group.remove(o); this.balls.clear(); this.fx.floorAt = () => 0; this.fx.dust = [0.42, 0.39, 0.35]; }
  /** Remember where everyone was, before the simulation moves them. */
  mark(w: World) { w.f.forEach((s, i) => { const b = this.bodies[i]; b.px = s.x; b.py = s.y; b.pz = s.z; }); }

  // ------------------------------------------------------------------ events
  private snd(e: Parameters<typeof audio.play>[0], x: number, z: number, power = 1, c?: BF) { const d = Math.hypot(x - this.ear.x, z - this.ear.z), p = power / (1 + d * 0.11); if (p > 0.12) audio.play(e, { power: p, pan: clamp((x - this.ear.x) / 14, -0.7, 0.7), char: c ? audChar(c.char) : undefined }); }
  private near(x: number, z: number) { const d = Math.hypot(x - this.ear.x, z - this.ear.z); return 1 / (1 + Math.max(0, d - 3) * 0.32); }
  events(w: World, evs: Ev[]) {
    const fx = this.fx;
    for (const e of evs) {
      const sh = fx.shake, pu = fx.punch; let at: V3 | null = null, mine = false;
      switch (e.k) {
        case 'swing': { const f = w.f[e.id]; this.snd(e.i === 3 ? 'whoosh_heavy' : 'whoosh_light', f.x, f.z, 0.6 + e.i * 0.1, f); break; }
        case 'cast': { const f = w.f[e.id]; this.snd('whoosh_heavy', f.x, f.z, 0.8, f); if (e.s.id === 'undertow') { fx.shade(v(f.x, f.y + 0.2, f.z), UP, 2, 0.8, 10); } break; }
        case 'dash': { const f = w.f[e.id]; fx.dash(v(f.x, f.y, f.z), v(e.dx, 0, e.dz), f.char); at = f; this.snd('dash', f.x, f.z, 1, f); const rel = e.dx * Math.sin(f.yaw) + e.dz * Math.cos(f.yaw); this.bodies[e.id].dash = e.rush || rel > 0.5 ? 'dash' : 'dodge_back'; if (!e.rush && rel > -0.5) this.bodies[e.id].dash = 'side'; break; }
        case 'hit': {
          const f = w.f[e.v], a = e.a >= 0 ? w.f[e.a] : null, b = this.bodies[e.v]; at = f; mine = e.a === this.me || e.v === this.me; const p = v(e.x, e.y, e.z), d = v(e.dx, e.up > 8 ? 0.8 : 0.1, e.dz);
          fx.hit(p, d, a?.char ?? 1, e.w, { ground: true }); b.f.flinch(e.dx, e.dz, 0.5 + e.w * 0.9, e.w < 0.5 ? 1 : 0.55); b.f.rattle(0.5 + e.w * 0.8, e.dx, e.dz); b.f.flash(0.35 + e.w * 0.3); b.hitClip = e.w > 0.8 ? 'knockback' : ['hit', 'hit_head', 'knockback'][e.combo % 3];
          b.yaw = Math.atan2(-e.dx, -e.dz); if (e.up > 8) { b.rate = 400 + e.up * 8; } else b.rate = e.up > 5 ? 330 : 150;
          this.snd(e.w > 0.9 ? 'hit_heavy' : e.w > 0.45 ? 'hit_medium' : e.combo > 2 ? 'combo' : 'hit_light', e.x, e.z, 0.85 + e.w * 0.25, a ?? undefined); if (e.up > 8) this.snd('launch', e.x, e.z, 0.7); break;
        }
        case 'block': at = w.f[e.v]; mine = e.v === this.me; fx.guard(v(e.x, e.y, e.z), v(e.dx, 0, e.dz), e.w); this.bodies[e.v].f.flinch(e.dx, e.dz, 0.25, 0.2); this.snd('block', e.x, e.z, 0.9); break;
        case 'perfect': { const f = w.f[e.v], a = w.f[e.a]; at = f; mine = true; const d = v(a.x - f.x, 0, a.z - f.z).normalize(); fx.parry(v(f.x + d.x * 0.5, f.y + 1.25, f.z + d.z * 0.5), d.clone().negate()); this.bodies[e.v].f.flash(0.8); this.snd('parry', f.x, f.z, 1.1); break; }
        case 'guardbreak': { const f = w.f[e.v]; at = f; fx.rubble(v(f.x, f.y + 1, f.z), 8, 0.07, 4, [0.7, 0.68, 0.6], null, 1.4); fx.ring(v(f.x, f.y + 1.1, f.z), v(Math.sin(f.yaw), 0, Math.cos(f.yaw)), 1.8, 0.3, [2, 1.4, 0.8], 0.8); this.bodies[e.v].hitClip = 'dizzy'; this.snd('breaker', f.x, f.z, 0.9); break; }
        case 'counter': { const f = w.f[e.id]; at = f; fx.parry(v(f.x, f.y + 1.2, f.z), UP); fx.sign(v(f.x, f.y + 1.2, f.z), UP, 3, 1.6); this.snd('cipher_rewrite', f.x, f.z, 1.1); break; }
        case 'wall': { at = e; const n = v(e.x - w.f[e.v].x, 0, e.z - w.f[e.v].z).normalize().negate(); fx.rubble(v(e.x, e.y, e.z), Math.round(8 + e.w * 8), 0.1, 4, undefined, n.clone().multiplyScalar(0.5)); fx.ring(v(e.x, e.y, e.z), n, 1.6 + e.w, 0.3, [0.8, 0.75, 0.7], 0.6); fx.puff(v(e.x, e.y - 0.4, e.z), 9, 0.6, 2.6, 0.7, undefined, 0.6); this.bodies[e.v].f.flinch(n.x, n.z, 1.4, 0.7); fx.shake += 0.35 * e.w; this.snd('slam', e.x, e.z, 0.7 * e.w); break; }
        case 'crater': at = e; if (e.char >= 0) fx.slam(v(e.x, e.y, e.z), e.r, e.char as 0, clamp(e.w, 0.5, 1.4)); else { const p = v(e.x, e.y, e.z); fx.crack(p, e.r * 1.2); fx.crater(p, e.r * 0.55, undefined, 4); fx.puff(p, 10, 0.6, 3.2, 0.7, undefined, 0.55); fx.wave(p, e.r * 1.7, 0.35); fx.shake += 0.4 * e.w; } this.snd('slam', e.x, e.z, 0.6 + e.w * 0.4); break;
        case 'land': { const f = w.f[e.id]; at = f; fx.land(v(f.x, f.y, f.z), e.w * 0.6); this.bodies[e.id].f.sink(1 + e.w * 2.4); this.snd('land', f.x, f.z, e.w); if (e.w >= 1) { fx.crack(v(f.x, f.y, f.z), 1.5); fx.crater(v(f.x, f.y, f.z), 0.8, undefined, 2.5); } break; }
        case 'jump': { const f = w.f[e.id]; if (e.air) { this.bodies[e.id].flips++; fx.ring(v(f.x, f.y + 0.2, f.z), UP, 0.9, 0.25, [0.8, 0.78, 0.74], 0.3); } else fx.puff(v(f.x, f.y, f.z), 4, 0.3, 1.2, 0.2); this.snd('whoosh_light', f.x, f.z, 0.35); break; }
        case 'break': { const p = e.p, c = DEBRIS[p.k], h = PROP[p.k].h; at = p; this.roof.prop(p.id, 0); const l = Math.hypot(e.dx, e.dz) || 1; for (const y of [0.25, 0.6]) fx.rubble(v(p.x, p.y + h * y, p.z), 9, 0.16, 4.2, c, v(e.dx / l, 0, e.dz / l).multiplyScalar(0.6), 4); fx.puff(v(p.x, p.y + 0.3, p.z), 8, 0.6, 2.4, 0.8); if (p.k === 'ac' || p.k === 'utility' || p.k === 'generator') fx.sparks(v(p.x, p.y + h * 0.7, p.z), UP, 22, 6, [3, 2.2, 1], 0.9); this.snd('slam', p.x, p.z, 0.6); break; }
        case 'boom': { at = e; const p = v(e.x, e.y, e.z), g = v(e.x, floorAt(e.x, e.z, e.y + 0.5), e.z); if (e.fire) { this.explode(p, g, e.r); } else { fx.sign(p, UP, 2, 1.6); fx.ring(p, UP, e.r * 1.2, 0.3, [2.4, 1.1, 0.4], 0.7); fx.puff(p, 9, 0.8, 3, 1, [0.18, 0.16, 0.15], 0.6, 1.2); fx.light(p, [1, 0.5, 0.15], 1.8, 0.35, 10); if (g.y > -5 && p.y - g.y < 1.6) fx.crack(g, e.r * 0.8, 8, 1); fx.shake += 0.4; } this.snd('hit_heavy', e.x, e.z, 1.2); this.snd('slam', e.x, e.z, 1); break; }
        case 'blast': { at = e; const p = v(e.x, e.y, e.z); if (e.b.kind === 'bolt') { fx.bolt(v(e.x + 0.6, e.y + 16, e.z - 0.8), p, 0.5, 0.2); fx.bolt(v(e.x - 0.5, e.y + 9, e.z + 0.4), p, 0.22, 0.28); fx.slam(p, 1.9, 1, 0.8); fx.light(v(e.x, e.y + 2, e.z), [0.7, 0.85, 1], 3, 0.25, 16); this.snd('awaken', e.x, e.z, 0.6, w.f[e.id]); } else if (e.b.kind === 'blood') { fx.crack(p, 1.6); fx.thicket(p, 0.8, 2.1, fx.lite ? 4 : 7, 0.85, 0.05); fx.gore(p, UP, 7, 0.2, 16); fx.rubble(p, 7, 0.13, 4.5); fx.puff(p, 5, 0.6, 2, 0.8); fx.light(v(e.x, e.y + 0.8, e.z), [1, 0.16, 0.08], 1.3, 0.3, 7); fx.shake += 0.22; } else { fx.slam(p, 1.1, 2, 0.6); for (let i = 0; i < 9; i++) fx.flame(v(e.x + (Math.random() - 0.5) * 0.9, e.y + 0.1 + i * 0.16, e.z + (Math.random() - 0.5) * 0.9), UP, 6 + Math.random() * 6, 0.75, 1); } this.snd('slam', e.x, e.z, 0.7); break; }
        case 'shot': { const m = e.b.d.kind === 'slag' ? new THREE.Mesh(this.slagG, this.slagM) : new THREE.Mesh(this.shardG, this.shardM); this.group.add(m); this.balls.set(e.b.id, m); const f = w.f[e.b.own]; if (e.b.d.kind === 'slag') { fx.sign(v(e.b.x, e.b.y, e.b.z), v(Math.sin(f.yaw), 0, Math.cos(f.yaw)), 2, 0.8); this.snd('whoosh_heavy', e.b.x, e.b.z, 1, f); } else this.snd('cipher_slash', e.b.x, e.b.z, 0.35, f); break; }
        case 'shotend': { const m = this.balls.get(e.b.id); if (m) this.group.remove(m); this.balls.delete(e.b.id); if (e.b.d.kind === 'shard') fx.sign(v(e.b.x, e.b.y, e.b.z), UP, 3, 0.2); break; }
        case 'evade': { const f = w.f[e.id]; at = f; mine = e.id === this.me; fx.burst(v(f.x, f.y + 1, f.z), f.char); this.bodies[e.id].flips++; this.snd('breaker', f.x, f.z, 1, f); break; }
        case 'awaken': { const f = w.f[e.id]; at = f; mine = e.id === this.me; fx.burst(v(f.x, f.y + 1, f.z), f.char); fx.crater(v(f.x, f.y, f.z), 1.3); this.snd('awaken', f.x, f.z, 1.2, f); break; }
        case 'super': { const f = w.f[e.id]; this.snd('awaken', f.x, f.z, 1, f); fx.punch = 1; break; }
        case 'blink': { const f = w.f[e.id], c = f.char === 3 ? 3 : 0; fx.sign(v(e.x0, e.y0 + 1, e.z0), UP, c, 1.4); fx.sign(v(f.x, f.y + (e.how === 'under' ? 0.1 : 1), f.z), UP, c, 1.6); if (e.how === 'under') { fx.crack(v(f.x, f.y, f.z), 1.4); fx.rubble(v(f.x, f.y, f.z), 10, 0.12, 5); } if (e.how === 'through') { const a = v(e.x0, e.y0 + 1.1, e.z0), z = v(f.x, f.y + 1.1, f.z); for (let i = 1; i < 8; i++) fx.sign(a.clone().lerp(z, i / 8), UP, 3, 0.25); } this.bodies[e.id].f.at(f.x, f.y, f.z, f.yaw, true); this.bodies[e.id].px = f.x; this.bodies[e.id].py = f.y; this.bodies[e.id].pz = f.z; this.snd(c === 3 ? 'cipher_rewrite' : 'dash', f.x, f.z, 1, f); break; }
        case 'grab': { const f = w.f[e.a]; this.snd('hit_medium', f.x, f.z, 0.9, f); break; }
        case 'release': break;
        case 'ko': { const f = w.f[e.v]; at = e; mine = e.a === this.me || e.v === this.me; if (!e.ring) { fx.ring(v(e.x, e.y + 1, e.z), UP, 3.2, 0.45, [1.7, 1.6, 1.4], 0.7); fx.light(v(e.x, e.y + 1.4, e.z), [1, 0.92, 0.8], 2.4, 0.35, 12); } this.snd('ko', e.x, e.z, mine ? 1.1 : 0.7, f); break; }
        case 'launch': { at = e; mine = e.id === this.me; const p = v(e.x, e.y + 0.1, e.z); fx.puff(p, 14, 0.5, 2.2, 5, undefined, 0.5, 0.7); fx.ring(v(e.x, e.y + 0.4, e.z), UP, 2.2, 0.3, [1, 0.96, 0.88], 0.6); fx.wave(p, 2.8, 0.35); this.bodies[e.id].flips++; this.snd('fan', e.x, e.z, 1); break; }
        case 'wallhit': { at = e; const p = v(e.x, e.y, e.z), d = v(e.dx, 0.25, e.dz); fx.rubble(p, e.gone ? 40 : 14, e.gone ? 0.2 : 0.12, e.gone ? 7 : 4, undefined, d, 5); fx.puff(p, e.gone ? 22 : 9, 0.9, 3.4, 1, undefined, 0.6, 1.2); if (e.gone) { fx.ring(p, v(e.dx, 0, e.dz), 2.4, 0.26, [0.9, 0.84, 0.76], 0.4); fx.shake += 0.7; } this.snd(e.gone ? 'rubble' : 'slam', e.x, e.z, e.gone ? 1.2 : 0.9); break; }
        case 'horn': this.snd('horn', 0, 17, 1.5); break;
        case 'item': break; case 'itemgone': { const i = e.i; fx.puff(v(i.x, i.y + 0.6, i.z), 6, 0.3, 1, 0.5); break; }
        case 'pickup': { const i = e.i, c = i.k === 'heal' ? [0.5, 2, 0.9] : i.k === 'fury' ? [2.6, 0.7, 0.4] : [2.6, 1.6, 0.4], p = v(i.x, i.y + 0.9, i.z); at = i; mine = e.id === this.me; fx.ring(p, UP, 1.9, 0.35, c, 0.9); fx.sparks(p, UP, 16, 5, c, 1); fx.light(p, [c[0] / 2.6, c[1] / 2.6, c[2] / 2.6], 2, 0.4, 7); this.snd('pickup', i.x, i.z, 1); break; }
        case 'last': break;
        case 'spawn': break; case 'over': audio.play('round_end', { power: 1 }); break;
      }
      if (at && !mine) { const n = this.near(at.x, at.z); fx.shake = sh + (fx.shake - sh) * n; fx.punch = pu + (fx.punch - pu) * n * 0.4; }
    }
  }
  private explode(p: THREE.Vector3, g: THREE.Vector3, r: number) {
    const fx = this.fx; fx.light(p, [1, 0.55, 0.2], 4.5, 0.55, 18); fx.crack(g, r * 0.9, 12, 1); fx.crater(g, r * 0.35); fx.rubble(p, 26, 0.16, 9, [0.12, 0.09, 0.08]); fx.wave(g, r * 1.6, 0.4); fx.sparks(p, UP, 40, 13, [3.2, 1.6, 0.5], 1.2);
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, e = Math.random(); fx.flame(v(p.x, p.y + 0.2, p.z), v(Math.cos(a) * (1 - e * 0.6), 0.25 + e, Math.sin(a) * (1 - e * 0.6)), 3 + Math.random() * 6, 1.1, 1); } for (let i = 0; i < 14; i++) fx.smoke(v(p.x + (Math.random() - 0.5) * 2, p.y + Math.random() * 1.6, p.z + (Math.random() - 0.5) * 2), 1.6, [0.05, 0.045, 0.045], 0.8, 2 + Math.random() * 2); fx.shake += 0.8;
  }

  // ------------------------------------------------------------------ frame
  update(w: World, dt: number, alpha: number) {
    const fx = this.fx; for (const [id, g] of this.axes) if (w.f[id]?.skill?.id !== 'verdict') g.visible = false;
    w.f.forEach((s, i) => {
      const b = this.bodies[i], r = b.f, far = (s.x - b.px) ** 2 + (s.y - b.py) ** 2 + (s.z - b.pz) ** 2 > 4; b.x = far ? s.x : lerp(b.px, s.x, alpha); b.y = far ? s.y : lerp(b.py, s.y, alpha); b.z = far ? s.z : lerp(b.pz, s.z, alpha);
      const entered = b.serial !== s.serial; b.serial = s.serial; const n = s.serial, on = s.st !== 'dead' && s.y > -34; if (r.visible !== on) r.visible = on; if (!on) return;
      r.power = s.ult > 0 ? 1 : 0; const T = s.tgt >= 0 && s.st !== 'free' ? w.f[s.tgt] : null; r.look = T && T.st !== 'dead' ? v(T.x, T.y + 1.4, T.z) : null; b.tag.set(s.name, s.hp / kit(s).hp, s.ult > 0 ? '#ff8a5c' : '#f2efe6'); b.tag.sprite.visible = i !== this.me && (s.x - this.ear.x) ** 2 + (s.z - this.ear.z) ** 2 < 420;
      if (entered && s.st !== 'fly' && s.st !== 'down') b.tilt = 0;
      const lay = (tilt: number, h: number, yaw: number) => { this.q.setFromAxisAngle(UP, yaw).multiply(this.q2.setFromAxisAngle(this.tmp.set(1, 0, 0), -tilt * rad)); r.hang(v(b.x, b.y + h, b.z), this.q, yaw); };
      const moving = Math.hypot(s.vx, s.vz);
      if (s.st !== 'fly' && s.st !== 'down' && s.st !== 'held') r.at(b.x, b.y, b.z, i === this.me && this.aim !== null && (s.st === 'free' || s.st === 'block' || s.st === 'land') ? this.aim : s.yaw);
      switch (s.st) {
        case 'free': case 'block': case 'land':
          if (w.over > 30 && w.winner === i && s.ground) { r.loop(WIN_CLIP[s.char], 1, 0.35); break; }
          if (!s.ground) { if (b.flips > 0 && s.vy > -7) r.keys('flip' + b.flips, FLIP, r.t, { smear: 0 }); else { r.loop(AIR_CLIP[s.char], 1.2, 0.12); if (s.vy < -7) b.flips = 0; } break; }
          b.flips = 0; if (s.st === 'block') { r.loop('block', 1, 0.07); break; } if (s.st === 'land') { r.once('land' + n, 'jump_land', s.dur / 60 + 0.05, { from: 0.18, to: 0.8, ease: 'out', blend: 0.05 }); break; }
          if (moving > 0.5) r.gait(s.vx, s.vz); else r.idle(); break;
        case 'dash': if (b.dash === 'side') r.once('sd' + n, 'dodge_back', 0.3, { from: 0.08, to: 0.6, ease: 'out', blend: 0.05 }); else r.once('ds' + n, b.dash, 0.36, { from: 0.08, to: 0.62, ease: 'out', blend: 0.05 }); if (s.t % 3 === 0 && dt > 0) fx.puff(v(b.x, b.y, b.z), 1, 0.35, 0.6, 0.2, undefined, 0.4); break;
        case 'm1': { const d = kit(s).m1[s.m1], k = m1Strike(s.char, s.m1, s.fin); r.strike('m' + n, k.clip, k.at, d.S, d.A, d.R, s.t, { ...k, lunge: (k.lunge ?? 0) * 0.6 }); if (k.limb && s.t > d.S * 0.4 && s.t < d.S + d.A + 1) fx.swing(r, k.limb, s.ult > 0 ? [...INK[s.char][1], 0.8] : undefined); break; }
        case 'skill': case 'grab': { const sk = s.skill; if (!sk) { r.idle(); break; } const key = s.st === 'grab' ? sk.id + '+' : sk.id; r.keys(key + n, CHOREO[key] ?? CHOREO[sk.id], s.t, {}, 0.07); this.during(s, b, key, dt, w); break; }
        case 'awaken': r.once('aw' + n, 'power_burst', 0.9, { from: 0.1, to: 1.6, ease: 'out', blend: 0.08 }); break;
        case 'stun': r.once('st' + n, b.hitClip, b.hitClip === 'dizzy' ? 1.4 : Math.max(0.3, s.dur / 60), { ease: 'out', blend: 0.04, to: b.hitClip === 'knockback' ? 0.5 : undefined }); break;
        case 'held': { const a = w.f[s.heldBy], id = a?.skill?.id, u = a?.t ?? 0; const yaw = (a?.yaw ?? 0) + Math.PI; r.once('hd' + n, id === 'grip' ? 'dizzy' : 'knockback', id === 'grip' ? 1.6 : 0.4, { to: id === 'grip' ? undefined : 0.4, blend: 0.1 }); if (id === 'drag') lay(clamp(u / 9, 0, 1) * 86, lerp(0.95, 0.26, clamp(u / 9, 0, 1)), yaw); else if (id === 'suplex') lay(-clamp((u - 8) / 24, 0, 1) * 200, 0.95, yaw); else lay(10 + 4 * Math.sin(u * 0.3), 1.0, yaw); b.tilt = id === 'suplex' ? -200 : 0; break; }
        case 'fly': { if (entered && b.tilt === 0) b.tilt = 18; const frozen = s.fz > 0; if (!frozen) b.tilt += b.rate * dt; if (b.rate < 300) b.tilt = Math.min(b.tilt, 92); b.rate *= Math.exp(-dt * 0.35); const g = floorAt(b.x, b.z, b.y + 0.5); lay(b.tilt, Math.max(0.22 - (b.y - g), 0.75), b.yaw); r.once('fl' + n, s.vy > 6 ? 'knockback' : s.hp <= 0 ? 'ko' : 'knockback', 0.6, { to: s.hp <= 0 ? 0.6 : 0.42, ease: 'out', blend: 0.08 }); if (moving > 10 && dt > 0 && Math.random() < 0.6) fx.smoke(v(b.x, b.y + 0.8, b.z), 0.35, [0.5, 0.47, 0.43], 0.25, 0.1); break; }
        case 'down': { const goal = Math.round((b.tilt - 90) / 360) * 360 + 90; b.tilt += (goal - b.tilt) * (1 - Math.exp(-dt * 16)); lay(b.tilt, 0.2, b.yaw); r.once('dn' + n, s.hp <= 0 ? 'ko' : 'knockback', 0.5, { from: 0.4, to: s.hp <= 0 ? 0.62 : 0.46, blend: 0.12 }); if (moving > 2 && dt > 0 && Math.random() < 0.5) fx.puff(v(b.x, b.y, b.z), 1, 0.4, 0.7, 0.3); break; }
        case 'rise': r.once('ri' + n, 'getup', 0.46, { ease: 'io', blend: 0.16 }); if (entered) r.at(b.x, b.y, b.z, b.yaw); break;
        case 'spawn': r.loop('jump_air', 1, 0.1); break;
      }
      r.size(s.adm?.giant ? 1.75 : 1, dt); r.tick(dt, s.fz > 0); if (s.ult > 0 && dt > 0) fx.aura(r, dt);
      r.setShadows((s.x - this.ear.x) ** 2 + (s.z - this.ear.z) ** 2 < 260);
    });
    this.site(w, dt, alpha); for (const q of w.balls) this.ball(q, alpha, dt);
    for (const p of w.props) { if (p.dead > 0 && p.dead < 24) { this.roof.prop(p.id, 1 - p.dead / 24); this.grow.add(p.id); } else if (p.dead === 0 && this.grow.delete(p.id)) this.roof.prop(p.id, 1); }
  }
  private slept = 0;
  /** Crane, fans and supplies, plus the dust and light that belong to them. */
  private site(w: World, dt: number, alpha: number) {
    const fx = this.fx, y = this.roof.yard; y.update(w, performance.now() / 1000, alpha); if (dt <= 0) return; this.slept += dt; if (this.slept < 0.05) return; this.slept = 0;
    for (const q of PADS) if (Math.hypot(q.x - this.ear.x, q.z - this.ear.z) < 20) fx.add(K.Smoke, { x: q.x + (Math.random() - 0.5) * 1.1, y: q.y + 0.15, z: q.z + (Math.random() - 0.5) * 1.1 }, { x: 0, y: 5 + Math.random() * 3, z: 0 }, 0.55, 0.12, 0.5, [0.75, 0.72, 0.66], 0.13);
    for (const i of w.items) { const c = i.k === 'heal' ? [0.4, 1.6, 0.7] : i.k === 'fury' ? [2.4, 0.5, 0.25] : [2.4, 1.4, 0.35]; if (i.t === DROP || i.t === DROP + 1 || i.t === DROP + 2) { fx.puff(v(i.x, i.y, i.z), 8, 0.5, 2, 0.3); this.snd('land', i.x, i.z, 0.8); } if (Math.random() < 0.6) fx.add(K.Spark, { x: i.x + (Math.random() - 0.5) * 0.8, y: i.y + 0.1 + Math.random() * 0.4, z: i.z + (Math.random() - 0.5) * 0.8 }, { x: 0, y: 1.6, z: 0 }, 0.7, 0.05, 0.02, c, 1); }
    const b = craneAt(w.tick, w.hazards); if (b.live && Math.abs(b.v) > 9) { fx.smoke(v(b.x, b.y, b.z), 0.7, [0.3, 0.28, 0.26], 0.22, 0.1); if (Math.abs(b.th) < 0.16) { this.snd('whoosh_heavy', b.x, b.z, 1.1); fx.shake += 0.25 * this.near(b.x, b.z); } }
    for (const s of w.f) if (s.fury > 0 && s.st !== 'dead') for (const n of ['hand_l', 'hand_r']) { const p = this.bodies[s.id].f.joint(n, v()); fx.add(K.Spark, p, { x: 0, y: 1.2, z: 0 }, 0.3, 0.09, 0.02, [3, 0.6, 0.25], 1); }
  }
  private ball(q: Ball, a: number, dt: number) { const m = this.balls.get(q.id); if (!m) return; m.position.set(q.x - (q.vx / 60) * (1 - a), q.y, q.z - (q.vz / 60) * (1 - a)); m.rotation.y = Math.atan2(q.vx, q.vz); if (q.d.kind === 'slag') { m.rotation.x += dt * 14; if (dt > 0) { for (let i = 0; i < 6; i++) { const u = Math.random() * dt; this.fx.flame(v(m.position.x - q.vx * u, m.position.y + (Math.random() - 0.5) * 0.18, m.position.z - q.vz * u), v(q.vx, 1.5, q.vz).normalize(), 5 + Math.random() * 5, 0.4 + Math.random() * 0.25, 1); } if (Math.random() < 0.7) this.fx.smoke(m.position, 0.35, [0.1, 0.09, 0.085], 0.35, 0.4); this.fx.light(m.position.clone(), [1, 0.45, 0.12], 0.6, 0.05, 6); } } }

  private m4 = new THREE.Matrix4(); private axes = new Map<number, THREE.Group>();
  /** The executioner's axe: hardened blood, long haft, two bearded blades. */
  private axe(id: number) {
    let g = this.axes.get(id); if (g) return g; g = new THREE.Group(); const dark = new THREE.MeshStandardMaterial({ color: 0x1c0304, roughness: 0.32, metalness: 0.4 }), wet = new THREE.MeshStandardMaterial({ color: 0x480304, roughness: 0.16, metalness: 0.55, emissive: 0x5a0602, emissiveIntensity: 0.18 });
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 1.85, 7).translate(0, 0.5, 0), dark), tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.34, 4).translate(0, 1.58, 0), wet); g.add(haft, tip);
    const b = new THREE.Shape(); b.moveTo(0, 0.12); b.lineTo(0.16, 0.13); b.quadraticCurveTo(0.34, 0.24, 0.46, 0.5); b.quadraticCurveTo(0.66, 0.05, 0.47, -0.46); b.lineTo(0.37, -0.3); b.quadraticCurveTo(0.26, -0.12, 0.13, -0.1); b.lineTo(0, -0.1); b.closePath();
    const blade = new THREE.ExtrudeGeometry(b, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.026, bevelSize: -0.045, bevelOffset: 0.02, bevelSegments: 1, curveSegments: 7 }).translate(0, 1.14, -0.01);
    for (const r of [0, Math.PI]) { const m = new THREE.Mesh(blade, wet); m.rotation.y = r; g.add(m); } g.traverse((o) => { o.castShadow = !this.lite; }); this.axes.set(id, g); this.group.add(g); return g;
  }

  /** Continuous effects while a special plays. */
  private during(s: BF, b: Body, key: string, dt: number, w: World) {
    const fx = this.fx, r = b.f; if (s.fz > 0 || dt <= 0) return; const t = s.t, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), fwd = v(sn, 0, cs), P = (f: number, y: number, side = 0) => v(b.x + sn * f + cs * side, b.y + y, b.z + cs * f - sn * side), J = (n: string) => r.joint(n, v());
    const limbs = LIMBS[key]; if (limbs && t > 6) for (const l of limbs) fx.swing(r, l, s.char === 4 ? [1.3, 0.1, 0.05, 0.75] : s.char === 3 ? [0.4, 1.5, 1.1, 0.6] : s.char === 2 ? [2.4, 0.9, 0.2, 0.55] : s.char === 0 ? [0.4, 0.26, 0.85, 0.6] : undefined);
    switch (key) {
      case 'reach': if (t >= 13 && t <= 28) { const L = t < 22 ? ((t - 13) / 8) * 8 : 8 - ((t - 22) / 6) * 7, h = J('hand_r'); for (let i = 0; i < 22; i++) { const u = (i + Math.random()) / 22, w = Math.sin(u * 5 + t * 0.7) * 0.13 * (1 - u); fx.shade(h.clone().add(v(sn * L * u + cs * w, -0.05 + w, cs * L * u - sn * w)), fwd, 1.5, 0.3 - u * 0.1, 1, 0.4); } fx.shade(h.clone().add(v(sn * L, 0, cs * L)), fwd, 3, 0.62, 2, 0.5); } break;
      case 'undertow': if (t < 12) fx.shade(P(0, 0.1), UP, 1.4, 0.7, 2); else if (t > 26 && t < 31) { const o = s.tgt >= 0 ? w.f[s.tgt] : null; if (o) fx.shade(v(o.x, o.y + 0.05, o.z), UP, 0.8, 0.8, 2); } else if (t > 31 && t < 38) fx.shade(P(0.4, 0.4), UP, 8, 0.8, 3); break;
      case 'flurry': if (t > 8 && t < 70) fx.shade(J(t % 12 < 6 ? 'hand_r' : 'hand_l'), fwd, 4, 0.36, 1); break;
      case 'drag': fx.shade(J('hand_r'), fwd, -2, 0.4, 1); break;
      case 'drag+': if (t > 9 && t < 50) { fx.sparks(P(0.9, 0.08), v(-sn * 0.5, 0.8, -cs * 0.5), 3, 6, [2.6, 1.8, 0.9], 0.6); fx.rubble(P(0.9, 0.05), 2, 0.09, 3.4, undefined, null, 2); fx.puff(P(0.5, 0), 2, 0.5, 1.4, 0.6); if (t % 5 === 0) fx.crack(P(0.9, 0), 0.75, 9); fx.shake = Math.max(fx.shake, 0.3 * this.near(b.x, b.z)); } break;
      case 'allofit': if (t < 46) { fx.shade(J('hand_r'), UP, 1.5, 0.4 + t * 0.012, 2); if (t % 4 === 0) fx.shade(P((Math.random() - 0.5) * 5, 0.1, (Math.random() - 0.5) * 5), UP, 2.4, 0.5, 1); } else if (t < 78) { for (let i = 0; i < 9; i++) { const u = Math.random(), L = Math.min(1, (t - 45) / 9) * 14 * u; fx.shade(P(1 + L, 1.2 + (Math.random() - 0.5) * 2.6 * u, (Math.random() - 0.5) * 4.4 * u), fwd, 9, 1 + u * 1.4, 1); } if (t % 3 === 0) { fx.crack(P(2 + Math.random() * 11, 0, (Math.random() - 0.5) * 3), 1.3); fx.rubble(P(2 + Math.random() * 11, 0), 5, 0.14, 6); } fx.shake = Math.max(fx.shake, 0.8 * this.near(b.x, b.z)); } break;
      case 'tithe': if (t >= 17 && t <= 34) { const o = s.tgt >= 0 ? w.f[s.tgt] : null, L = t < 22 ? ((t - 16) / 6) * 8 : o && o.st === 'stun' ? Math.hypot(o.x - s.x, o.z - s.z) : 8 - ((t - 22) / 12) * 7, h = J('hand_r'), e = P(L, 1.15), n = Math.ceil(L * 3.2); // a chain of clotted links
          for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, q = h.clone().lerp(e, u); q.y += Math.sin(u * 9 + t * 0.9) * 0.09 * (1 - u) - Math.sin(u * 3.14) * 0.12; fx.add(K.Blood, q, { x: 0, y: 0, z: 0 }, 0.07, 0.12, 0.09, INK[4][0], 1, { drag: 0, vr: 0 }); if (Math.random() < 0.12) fx.gore(q, UP, 0.8, 0.07, 1); } fx.gore(e, fwd, 2, 0.16, 2); fx.sparks(e, fwd, 1, 4, [2.4, 0.4, 0.12], 0.9); } break;
      case 'impale': if (t > 3 && t < 20) { fx.gore(J('hand_r'), UP, 1.2, 0.12, 1); } else if (t === 21 || t === 22) { fx.wave(P(0.6, 0), 2.4, 0.3, INK[4][0], 0.9); fx.gore(P(0.6, 0.1), UP, 5, 0.16, 9); } break;
      case 'gore': if (t > 8 && t < 32) { fx.gore(J('foot_l'), v(-sn, 0.4, -cs), 3, 0.12, 1); fx.puff(P(-0.3, 0), 1, 0.45, 1.2, 0.4); if (t % 5 === 0) fx.ring(P(0.8, 1.3), fwd, 1.3, 0.2, [0.9, 0.3, 0.22], 0.35); } break;
      case 'gore+': if (t > 6 && t < 48) { fx.gore(P(0.5, 1.9), v(0, -0.6, 0), 1.6, 0.1, 1); if (t % 12 === 0) { fx.gore(P(0.5, 2), v(-sn, 0.3, -cs), 4, 0.14, 8); fx.light(P(0.6, 1.9), [1, 0.16, 0.08], 0.8, 0.2, 6); } } break;
      case 'verdict': if (t > 5 && t < 74) { const h = J('hand_r'), d = h.clone().sub(J('lowerarm_r')).normalize(), axe = this.axe(s.id), right = v(cs, 0, -sn), z = right.addScaledVector(d, -right.dot(d)).normalize(); // it only exists while it is needed
          axe.visible = true; axe.position.copy(h); axe.quaternion.setFromRotationMatrix(this.m4.makeBasis(d.clone().cross(z), d, z)); const k = clamp((t - 5) / 11, 0, 1) * clamp((74 - t) / 8, 0, 1); axe.scale.set(k, 0.35 + 0.65 * k, k);
          const top = h.clone().addScaledVector(d, 1.05); if (t < 20) fx.gore(top, d, 1.5, 0.14, 3); else if (t < 54) { fx.gore(top, UP, 0.8, 0.1, 1); fx.sparks(top, UP, 1, 2, [2.6, 0.5, 0.14], 1); } else if (t > 66) fx.gore(h.clone().addScaledVector(d, Math.random() * 1.4), UP, 1.6, 0.12, 4); } break;
      case 'coronation': if (t < 90) { const k = t / 90; for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, R = 7 * (1 - (t % 26) / 30); fx.gore(P(Math.cos(a) * R, 0.15, Math.sin(a) * R), v(-(sn * Math.cos(a) + cs * Math.sin(a)), 0.25, -(cs * Math.cos(a) - sn * Math.sin(a))), 4 + k * 5, 0.18, 1); } fx.gore(J('spine_03'), UP, 1.4, 0.14, 1);
          if (t % 18 === 0) { fx.crack(P(0, 0), 2 + k * 5, 10); fx.wave(P(0, 0), 7 * (1.1 - k * 0.5), 0.4, INK[4][0], 0.7); fx.light(P(0, 1.4), [1, 0.14, 0.06], 0.8 + k * 1.6, 0.3, 12); } fx.shake = Math.max(fx.shake, k * 0.45 * this.near(b.x, b.z)); }
        else if (t === 92) { const c = P(0, 0); for (const [R, n, H, D] of [[1.5, 7, 2.3, 0], [3.6, 12, 3.4, 0.06], [6, 16, 4.6, 0.13]] as const) for (let i = 0; i < (fx.lite ? n * 0.6 : n); i++) { const a = (i / (fx.lite ? n * 0.6 : n)) * 6.283 + Math.random() * 0.25, o = v(Math.cos(a), 0, Math.sin(a)); fx.spike(c.clone().addScaledVector(o, R + (Math.random() - 0.5) * 0.7), H * (i % 2 ? 0.62 : 1), o.multiplyScalar(0.34), 1.15, D); }
          fx.slam(c, 3.4, 4, 1.5); fx.gore(P(0, 0.5), UP, 13, 0.32, 60); fx.light(P(0, 2), [1, 0.16, 0.07], 4, 0.6, 18); fx.ring(P(0, 0.6), UP, 9, 0.5, [1.6, 0.3, 0.2], 0.7); fx.shake += 0.9; } break;
      case 'livewire': if (t >= 15 && t <= 26) { const L = Math.min(1, (t - 14) / 5) * 7, h = J('hand_r'); let p = h; for (let i = 1; i <= 6; i++) { const u = i / 6, q = h.clone().add(v(sn * L * u + cs * Math.sin(u * 8 + t) * 0.2, -0.3 * u + Math.sin(u * 5 + t) * 0.16, cs * L * u - sn * Math.sin(u * 8 + t) * 0.2)); fx.bolt(p, q, 0.09, 0.05); p = q; } fx.sparks(p, fwd, 3, 6, [1.5, 2, 2.8], 1); } break;
      case 'charge': if (t > 13 && t < 52) { fx.puff(P(-0.3, 0), 2, 0.45, 1.2, 0.4); if (t % 3 === 0) fx.bolt(J('upperarm_l'), P(1 + Math.random() * 0.4, 0.5 + Math.random(), (Math.random() - 0.5) * 1.4), 0.05, 0.08); if (t % 6 === 0) fx.ring(P(0.7, 1.1), fwd, 1.5, 0.2, [0.8, 0.85, 0.95], 0.35); } break;
      case 'fault': if (t > 12 && t < 44 && t % 2 === 0) fx.bolt(J('hand_r'), J('lowerarm_l'), 0.06, 0.07); break;
      case 'blackout': if (t > 20 && t < 100) { if (t % 2 === 0) fx.bolt(J(t % 4 ? 'hand_l' : 'hand_r'), P((Math.random() - 0.5) * 4, Math.random() < 0.5 ? 0.03 : 2 + Math.random() * 2, (Math.random() - 0.5) * 4), 0.08, 0.1); if (t % 7 === 0) fx.light(P(0, 2), [0.6, 0.8, 1], 1.2, 0.1, 10); } break;
      case 'slag': if (t > 3 && t < 19) fx.flame(J('hand_r'), UP, 1.4, 0.35 + t * 0.014, 2); break;
      case 'fissure': if (t > 4 && t < 24) fx.flame(J(t % 2 ? 'hand_r' : 'hand_l'), UP, 1.2, 0.36, 1); break;
      case 'grip+': if (t < 54) { fx.flame(J('hand_r'), UP, 1 + t * 0.03, 0.26 + t * 0.007, 1 + (t > 34 ? 1 : 0)); if (t % 6 === 0) fx.light(J('hand_r'), [1, 0.5, 0.15], 0.5 + t * 0.012, 0.12, 6); } else if (t < 57) { fx.sign(P(0.9, 1.4), fwd, 2, 1.6); fx.light(P(1, 1.4), [1, 0.55, 0.2], 3, 0.35, 12); } break;
      case 'meteor': if (t > 16 && t < 64) fx.flame(J(t % 2 ? 'foot_l' : 'foot_r'), v(0, t < 40 ? -1 : 1, 0), 3, 0.7, 2); if (t > 48 && t < 64) { for (const n of ['pelvis', 'hand_r', 'hand_l', 'spine_03']) fx.flame(J(n), UP, 5, 0.9, 1); fx.light(P(0, 1), [1, 0.5, 0.15], 1.6, 0.08, 12); } break;
      case 'meltdown': if (t < 92) { const k = t / 92, a = Math.random() * 6.28, R = 5.5 * (1 - (t % 30) / 34); fx.flame(P(Math.cos(a) * R, 0.1, Math.sin(a) * R), v(-(sn * Math.cos(a) + cs * Math.sin(a)), 0.6, -(cs * Math.cos(a) - sn * Math.sin(a))), 3 + k * 3, 0.5 + k * 0.5, 2); fx.flame(J('spine_03'), UP, 2 + k * 3, 0.4 + k * 0.7, 2); if (t % 16 === 0) { fx.crack(P(0, 0), 1.5 + k * 3.5, 8, 1); fx.light(P(0, 1.2), [1, 0.45, 0.12], 0.8 + k * 1.6, 0.3, 12); } fx.shake = Math.max(fx.shake, k * 0.45 * this.near(b.x, b.z)); } else if (t < 99) { if (t === 92 || t === 93) { this.explode(P(0, 1), P(0, 0), 6); fx.slam(P(0, 0), 4.6, 2, 1.4); } for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28; fx.flame(P(Math.cos(a) * (t - 91), 0.4, Math.sin(a) * (t - 91)), v(Math.cos(a), 0.5, Math.sin(a)), 12, 1.6, 1); } } break;
      case 'through': if (t > 30 && t < 36) for (let i = 0; i < 4; i++) fx.sign(P(-Math.random() * 7, 0.6 + Math.random(), (Math.random() - 0.5) * 1.6), fwd, 3, 0.6); break;
      case 'stance': if (t < 42 && t % 3 === 0) { const a = t * 0.35; fx.sign(P(Math.cos(a) * 0.9, 1.1 + Math.sin(a * 2) * 0.5, Math.sin(a) * 0.9), UP, 3, 0.02); } break;
      case 'guillotine': if (t > 34 && t < 50) fx.sign(J('hand_r'), UP, 3, 0.12); break;
      case 'panes': if (t > 26 && t < 116) { for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, R = Math.random() * 4.6; fx.sign(P(4.5 + Math.cos(a) * R, 0.3 + Math.random() * 2, Math.sin(a) * R), v(Math.cos(a), 0.4, Math.sin(a)), 3, 0.3); } if (t % 6 === 4) { const a = Math.random() * 6.28, q = P(4.5, 1.2); fx.add(K.Spark, q, { x: Math.cos(a) * 0.02, y: (Math.random() - 0.5) * 0.02, z: Math.sin(a) * 0.02 }, 0.16, 0.05, 0.01, [0.8, 2.8, 2.1], 1, { drag: 0, grav: 0, len: 210 }); this.snd('cipher_slash', b.x, b.z, 0.6, s); } } break;
    }
  }
}
type V3 = { x: number; y: number; z: number };
