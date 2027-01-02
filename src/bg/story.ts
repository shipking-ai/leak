// Effects for the fighters who came out of the written stories: ATOMIC FUSION, OBLIVION, ANTE, FARID, THE ARCHITECT and PRISM.
// Solid things (cards, blocks, crystals, charges) are real meshes that tumble and fade; everything else goes through VFX.
import * as THREE from 'three';
import type { CharId } from '../game/moves';
import { INK, K, type VFX } from '../game/vfx';

type V = THREE.Vector3;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v(0, 1), R = (n = 1) => (Math.random() - 0.5) * n;
export type Kind = 'atom' | 'gloom' | 'card' | 'mine' | 'code' | 'prism';
export const isStory = (k: string): k is Kind => k === 'atom' || k === 'gloom' || k === 'card' || k === 'mine' || k === 'code' || k === 'prism';
const WHO: Record<Kind, CharId> = { atom: 32, gloom: 33, card: 34, mine: 35, code: 36, prism: 37 };
const RED = [1.25, 0.13, 0.08], BLUE = [0.1, 0.3, 1.5];
const RAY = [[2.4, 0.12, 0.3], [2.4, 0.75, 0.05], [2.1, 1.5, 0.08], [0.1, 2.0, 0.5], [0.05, 1.05, 2.4], [0.4, 0.2, 2.6], [1.9, 0.15, 2.1]];

interface Bit { m: THREE.Mesh; vx: number; vy: number; vz: number; rx: number; ry: number; t: number; life: number; grav: number; /** grows out of the floor and sinks back instead of flying */ rise?: number; s: V }

export class Story {
  private bits: Bit[] = [];
  private cardG = new THREE.BoxGeometry(0.3, 0.43, 0.008); private cubeG = new THREE.BoxGeometry(1, 1, 1); private gemG = new THREE.OctahedronGeometry(1); private ballG = new THREE.SphereGeometry(1, 20, 14); private ringG = new THREE.TorusGeometry(1, 0.035, 6, 40); private canG = new THREE.CylinderGeometry(0.16, 0.16, 0.34, 16);
  private cards: THREE.Material[][] = [];
  private glowM(c: readonly number[]) { const k = c.join(), m = this.glows.get(k) ?? new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0], c[1], c[2]) }); this.glows.set(k, m); return m; }
  private glows = new Map<string, THREE.MeshBasicMaterial>();
  private blackM = new THREE.MeshBasicMaterial({ color: 0x000000 }); private clayM = new THREE.MeshStandardMaterial({ color: 0xb9ab88, roughness: 0.8 }); private blockM = new THREE.MeshStandardMaterial({ color: 0x07110f, roughness: 0.42, metalness: 0.25, emissive: 0x04261e, emissiveIntensity: 0.6 }); private wallMat: THREE.MeshStandardMaterial | null = null;
  private gems = RAY.map((c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0] * 0.34, c[1] * 0.34, c[2] * 0.34), emissive: new THREE.Color(c[0] * 0.3, c[1] * 0.3, c[2] * 0.3), roughness: 0.08, metalness: 0.1, flatShading: true }));
  constructor(private group: THREE.Group, private fx: VFX, private lite: boolean) {}

  /** His walls: black slabs with rows of lit code and a seam where they were cut. Drawn once. */
  private wallM() {
    if (this.wallMat) return this.wallMat; const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#1fbf98'; g.lineWidth = 3; g.strokeRect(2, 2, 124, 252);
    for (let y = 14, n = 7; y < 246; y += 9) { let x = 10 + ((n * 3) % 4) * 9; while (x < 116) { n = (n * 73 + 41) % 251; const w = 4 + (n % 26); if (n % 3) { g.fillStyle = n % 11 === 0 ? '#ff4f8f' : n % 2 ? '#25e0b2' : '#0d6b55'; g.fillRect(x, y, Math.min(w, 118 - x), 4); } x += w + 4; } }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (this.wallMat = new THREE.MeshStandardMaterial({ color: 0x060d0c, roughness: 0.3, metalness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.1 }));
  }
  /** Four faces, drawn once: a pip in two corners, a big one in the middle, and a red back. */
  private deck(i: number) {
    if (!this.cards.length) for (let n = 0; n < 4; n++) {
      const c = document.createElement('canvas'); c.width = 96; c.height = 136; const g = c.getContext('2d')!; g.fillStyle = '#f3ecdc'; g.fillRect(0, 0, 96, 136); g.fillStyle = n % 2 ? '#c11f2b' : '#14201b'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const s = '♠♥♣♦'[n]; g.font = '58px serif'; g.fillText(s, 48, 72); g.font = 'bold 22px serif'; g.fillText('AKQJ'[n], 14, 18); g.save(); g.translate(82, 118); g.rotate(Math.PI); g.fillText('AKQJ'[n], 0, 0); g.restore();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const e = new THREE.MeshStandardMaterial({ color: 0xe9dfc8, roughness: 0.6 }), f = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 }), b = new THREE.MeshStandardMaterial({ color: 0x9c1622, roughness: 0.5, emissive: 0x5c0a12, emissiveIntensity: 0.5 }); this.cards.push([e, e, e, e, f, b]);
    }
    return this.cards[Math.abs(i) % 4];
  }
  private bit(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], p: V, d: V, sx: number, sy: number, sz: number, life: number, grav = 9, rise?: number) {
    if (this.bits.length > (this.lite ? 60 : 150)) { const o = this.bits.shift()!; this.group.remove(o.m); }
    const q = new THREE.Mesh(g, m as THREE.Material); q.position.copy(p); q.scale.set(sx, rise ? 0.01 : sy, sz); if (!rise) q.rotation.set(R(6), R(6), R(6)); this.group.add(q); const b: Bit = { m: q, vx: d.x, vy: d.y, vz: d.z, rx: R(16), ry: R(16), t: 0, life, grav, rise, s: v(sx, sy, sz) }; this.bits.push(b); return q;
  }
  card(p: V, d: V, life = 0.9, grav = 2.5, s = 1) { this.bit(this.cardG, this.deck(Math.floor(Math.random() * 4)), p, d, s, s, s, life, grav); }
  cube(p: V, d: V, s: number, life = 0.7, grav = 0) { this.bit(this.cubeG, Math.random() < 0.16 ? this.glowM([2.4, 0.5, 1.1]) : Math.random() < 0.5 ? this.glowM([0.3, 1.9, 1.5]) : this.blockM, p, d, s, s, s, life, grav); }
  gem(p: V, d: V, i: number, s: number, life = 0.7, grav = 5) { this.bit(this.gemG, this.gems[((i % 7) + 7) % 7], p, d, s * 0.34, s, s * 0.34, life, grav); }
  /** A wall, a pillar or a crystal coming up through the floor. */
  private grow(g: THREE.BufferGeometry, m: THREE.Material, p: V, w: number, h: number, dp: number, life: number, tilt = 0, yaw = 0) { const q = this.bit(g, m, p, v(), w, h, dp, life, 0, h); q.rotation.set(tilt, yaw, R(0.12)); return q; }
  clear() { for (const b of this.bits) this.group.remove(b.m); this.bits.length = 0; }
  update(dt: number) {
    for (let i = this.bits.length; i--;) {
      const b = this.bits[i]; b.t += dt; const u = b.t / b.life; if (u >= 1) { this.group.remove(b.m); this.bits.splice(i, 1); continue; }
      if (b.rise) { const k = Math.min(1, b.t / 0.09) * (u > 0.72 ? 1 - (u - 0.72) / 0.28 : 1); b.m.scale.y = Math.max(0.01, b.s.y * k); continue; }
      b.vy -= b.grav * dt; const f = Math.exp(-1.6 * dt); b.vx *= f; b.vz *= f; b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt; b.m.rotation.x += b.rx * dt; b.m.rotation.y += b.ry * dt; if (u > 0.7) b.m.scale.copy(b.s).multiplyScalar(1 - (u - 0.7) / 0.3);
    }
  }

  // ---- things that fly
  shot(kind: Kind, r: number, id: number): THREE.Object3D {
    const g = new THREE.Group(); g.userData.n = id;
    if (kind === 'atom') { const c = id % 2 ? RED : BLUE; const core = new THREE.Mesh(this.ballG, this.glowM(c.map((x) => x * 1.5))); core.scale.setScalar(r * 0.34); g.add(core); for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(this.ringG, this.glowM((i % 2 ? RED : BLUE).map((x) => x * 1.2))); o.scale.setScalar(r * 0.92); o.rotation.set(1.1, 0, (i * Math.PI) / 3); g.add(o); } }
    else if (kind === 'gloom') { const b = new THREE.Mesh(this.ballG, this.blackM); b.scale.setScalar(r * 0.62); g.add(b); for (let i = 0; i < 2; i++) { const o = new THREE.Mesh(this.ringG, this.glowM([1.7, 1.7, 2.2])); o.scale.setScalar(r * (0.72 + i * 0.16)); o.rotation.x = 1.2 + i * 0.5; g.add(o); } }
    else if (kind === 'card') { const c = new THREE.Mesh(this.cardG, this.deck(id)); c.rotation.x = Math.PI / 2 - 0.35; c.scale.setScalar(2.1); g.add(c); }
    else if (kind === 'mine') { for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(this.canG, this.clayM); c.rotation.x = Math.PI / 2; c.position.set((i - 1) * 0.17, i === 1 ? 0.12 : 0, 0); g.add(c); } const t = new THREE.Mesh(this.cubeG, this.glowM([0.5, 0.03, 0.03])); t.scale.set(0.56, 0.32, 0.09); t.position.y = 0.04; const l = new THREE.Mesh(this.ballG, this.glowM([4, 0.3, 0.2])); l.name = 'led'; l.scale.setScalar(0.06); l.position.set(0, 0.3, 0); g.add(t, l); }
    else if (kind === 'code') for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(this.cubeG, i % 4 === 3 ? this.glowM([2.4, 0.5, 1.1]) : i % 2 ? this.glowM([0.3, 1.9, 1.5]) : this.blockM); c.scale.setScalar(r * (0.2 + (i % 3) * 0.12)); c.position.set(R(r), R(r), R(r * 1.6)); g.add(c); }
    else { const c = new THREE.Mesh(this.gemG, this.gems[id % 7]); c.scale.set(0.13, 0.13, 0.52); g.add(c); }
    return g;
  }
  fly(kind: Kind, m: THREE.Object3D, p: V, d: V, t: number, r: number) {
    const fx = this.fx, n = m.userData.n as number, back = d.clone().negate();
    if (kind === 'atom') { m.children.forEach((o, i) => { if (i) o.rotateY(0.28 + i * 0.05); }); fx.flame(p.clone().addScaledVector(back, 0.2), back, 3, 0.3 * r + 0.12, 1, n % 2 ? RED : BLUE); }
    else if (kind === 'gloom') { m.children.forEach((o, i) => { if (i) { o.rotation.z += 0.09; o.rotation.x += 0.03 * i; } }); fx.infall(p, r * 3, this.lite ? 1 : 3, INK[33][1]); fx.shade(p, UP, 0.8, r * 0.9, 1, 0.8); if (t % 10 === 0) fx.ring(p, UP, r * 4, 0.3, INK[33][1], 0.4); }
    else if (kind === 'card') { m.rotateY(0.62); if (t % 2 === 0) fx.beam(p.clone().addScaledVector(back, 0.9), p, 0.035, 0.12, INK[34][1]); }
    else if (kind === 'mine') { m.rotateX(0.16); const l = m.getObjectByName('led'); if (l) l.visible = t % 8 < 4; if (t % 2 === 0) fx.smoke(p, 0.22, [0.6, 0.58, 0.55], 0.25, 0.3); fx.sparks(p, back, 1, 3, INK[35][1], 0.6); }
    else if (kind === 'code') { if (t % 3 === 0) for (const c of m.children) c.position.set(R(r), R(r), R(r * 1.6)); if (t % 2 === 0) this.cube(p.clone().add(v(R(r), R(r), R(r))), back.clone().multiplyScalar(2), 0.06 + Math.random() * 0.08, 0.35); }
    else { m.rotateZ(0.3); fx.beam(p.clone().addScaledVector(back, 1.5), p, 0.05, 0.13, RAY[n % 7]); }
  }
  hitOff(kind: Kind, p: V, r: number, n: number) { if (kind === 'card') { for (let i = 0; i < 3; i++) this.card(p, v(R(4), 2 + Math.random() * 2, R(4)), 0.7, 8, 0.8); this.fx.sparks(p, UP, 4, 5, INK[34][1], 0.8); return; } if (kind === 'prism') { for (let i = 0; i < 4; i++) this.gem(p, v(R(6), 2 + Math.random() * 3, R(6)), n, 0.14, 0.5, 10); this.fx.ring(p, UP, 1.2, 0.18, RAY[n % 7], 0.8); return; } if (kind === 'code') { for (let i = 0; i < 9; i++) this.cube(p, v(R(6), R(6), R(6)), 0.1 + Math.random() * 0.1, 0.45); this.fx.ring(p, UP, 1.6, 0.2, INK[36][1], 0.8); return; } this.burst(kind, p, r * 2.4, n); }

  // ---- things that go off
  burst(kind: Kind, p: V, r: number, n = Math.floor(Math.random() * 7)) {
    const fx = this.fx, C = INK[WHO[kind]][1], g = v(p.x, p.y + 0.15, p.z), few = this.lite ? 0.55 : 1, spot = (k = 1) => v(p.x + R(r * k), p.y + 0.15, p.z + R(r * k));
    if (kind === 'atom') { for (let i = 0; i < 11 * few; i++) fx.flame(spot(0.8).add(v(0, i * 0.12, 0)), UP, 4 + Math.random() * 5, 0.42 + r * 0.14, 1, i % 2 ? RED : BLUE); const a = Math.random() * 3; for (let i = 0; i < 3; i++) { const t = a + i * 1.05; fx.ring(v(p.x, p.y + 0.9, p.z), v(Math.cos(t), 0.5, Math.sin(t)).normalize(), r * 2, 0.34, (i % 2 ? RED : BLUE).map((x) => x * 1.5), 0.8); } fx.crack(p, r * 0.8, 7, 1); fx.rubble(p, 6, 0.12, 6); fx.light(v(p.x, p.y + 1, p.z), C, 0.4, 0.2, 7 + r); }
    else if (kind === 'gloom') { for (let i = 0; i < 9 * few; i++) fx.shade(spot(), UP, 4 + Math.random() * 3, 0.6 + r * 0.2, 1, 0.9); const a = Math.random() * 6.283, d = v(Math.cos(a), 0, Math.sin(a)), s = v(-d.z, 0, d.x); for (let i = -2; i <= 2; i++) { const o = s.clone().multiplyScalar(i * r * 0.22), b = v(p.x, p.y, p.z).add(o); fx.beam(b.clone().addScaledVector(d, -r * 0.8).add(v(0, 2.1 - Math.abs(i) * 0.2, 0)), b.clone().addScaledVector(d, r * 0.7).add(v(0, 0.1, 0)), 0.06, 0.2, C); } fx.crack(p, r, 8); fx.rubble(p, 6, 0.13, 5); fx.infall(v(p.x, p.y + 0.9, p.z), r * 1.6, 8 * few, C); }
    else if (kind === 'card') { for (let i = 0; i < 12 * few; i++) this.card(spot(0.5).add(v(0, 0.4, 0)), v(R(7), 3 + Math.random() * 5, R(7)), 0.9 + Math.random() * 0.5, 7); const q = this.bit(this.cardG, this.deck(n), v(p.x, p.y + 1.2, p.z), v(0, -1, 0), 4.2 * Math.min(1.3, r / 2), 4.2 * Math.min(1.3, r / 2), 2, 0.5, 2); q.rotation.set(-0.5, R(6), R(0.6)); const b = this.bits[this.bits.length - 1]; b.rx = 0; b.ry = 2; fx.wave(p, r * 1.6, 0.35, C, 0.8); fx.ring(g, UP, r * 2, 0.3, C, 0.9); fx.crack(p, r * 0.5, 5); }
    else if (kind === 'mine') { for (let i = 0; i < 9 * few; i++) fx.flame(spot(0.6).add(v(0, i * 0.12, 0)), v(R(1), 1, R(1)), 5 + Math.random() * 6, 0.5 + r * 0.16, 1); for (let i = 0; i < 4 * few; i++) fx.smoke(v(p.x + R(r), p.y + 0.6 + i * 0.3, p.z + R(r)), 0.8 + r * 0.3, [0.16, 0.15, 0.14], 0.5, 1.8); fx.rubble(p, Math.round(6 + r * 4), 0.16, 7 + r); if (r > 2.4) fx.crater(p, r * 0.5); else fx.crack(p, r * 0.8, 7); fx.sparks(g, UP, Math.round(10 * few), 11, C, 1.1); fx.ring(g, UP, r * 2.2, 0.28, C, 0.8); fx.light(v(p.x, p.y + 1, p.z), C, 0.4, 0.18, 7 + r); }
    else if (kind === 'code') { const y = Math.random() * 3; for (let i = -1; i <= 1; i++) { const h = 1.5 + Math.random() * 1.1; this.grow(this.cubeG, this.wallM(), v(p.x + Math.cos(y) * i * r * 0.5, p.y + 0.4, p.z + Math.sin(y) * i * r * 0.5), r * 0.46, h * 1.5, 0.34, 0.75, 0, -y); } for (let i = 0; i < 10 * few; i++) this.cube(spot().add(v(0, Math.random() * 1.6, 0)), v(R(3), 2 + Math.random() * 3, R(3)), 0.07 + Math.random() * 0.12, 0.7); fx.rubble(p, 5, 0.14, 5); fx.crack(p, r * 0.6, 6); fx.ring(g, UP, r * 2, 0.25, C, 0.8); }
    else { for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + n, q = this.grow(this.gemG, this.gems[i], v(p.x + Math.cos(a) * r * 0.3, p.y, p.z + Math.sin(a) * r * 0.3), 0.16 + r * 0.04, 0.8 + r * 0.24 + Math.random() * 0.4, 0.16 + r * 0.04, 0.7); q.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); } for (let i = 0; i < 7 * few; i++) this.gem(g, v(R(7), 3 + Math.random() * 4, R(7)), i, 0.16, 0.6, 10); fx.ring(g, UP, r * 2, 0.3, RAY[n % 7], 0.9); fx.ring(g, UP, r * 1.5, 0.36, RAY[(n + 3) % 7], 0.7); fx.crack(p, r * 0.5, 5); }
  }

  /** What each of them leaves along a limb, a borrowed blade or the edge of a move. */
  aura(c: CharId, p: V, d: V, k: number) {
    const fx = this.fx; if (c === 32) fx.flame(p, v(-d.x * 0.3, 0.6, -d.z * 0.3), 2.4, 0.24 + k * 0.26, 1, Math.random() < 0.5 ? RED : BLUE); else if (c === 33) { fx.shade(p, v(-d.x * 0.3, 0.5, -d.z * 0.3), 1.6, 0.4 + k * 0.5, 1); if (Math.random() < 0.3) fx.cut(p, 0.7 + k, 0.02, 0.1, INK[33][1]); } else if (c === 34) { if (Math.random() < 0.22) this.card(p, v(-d.x + R(1), 0.8, -d.z + R(1)), 0.5, 3, 0.6); fx.sparks(p, d, 1, 2, INK[34][1], 0.6); } else if (c === 35) { fx.sparks(p, d, 2, 5, INK[35][1], 0.7); if (Math.random() < 0.3) fx.smoke(p, 0.25 + k * 0.2, [0.3, 0.28, 0.26], 0.3, 0.6); } else if (c === 36) { if (Math.random() < 0.7) this.cube(p.clone().add(v(R(0.4), R(0.4), R(0.4))), v(-d.x + R(1), 0.5 + R(1), -d.z + R(1)), 0.04 + Math.random() * 0.08, 0.35); } else { const i = Math.floor(Math.random() * 7); fx.beam(p, p.clone().add(v(-d.x * 0.5 + R(0.7), 0.1 + R(0.6), -d.z * 0.5 + R(0.7))), 0.035, 0.12, RAY[i]); if (Math.random() < 0.25) this.gem(p, v(R(2), 1, R(2)), i, 0.1, 0.4); }
  }

  /** Two-body endings. Returns true on the frame it lets go, so the caller can add the thud. */
  ending(c: CharId, t: number, rel: number, own: boolean, P: (f: number, y: number, side?: number) => V, O: (y: number, side?: number, f?: number) => V, J: (n: string) => V, fwd: V, lit: (p: V, c: readonly number[], k: number, life: number, rad: number) => void, say: (s: 'slam' | 'hit_heavy' | 'hit_light' | 'whoosh_heavy' | 'whoosh_light' | 'awaken' | 'cipher_slash', k: number) => void, jolt: (k: number) => void): boolean {
    const fx = this.fx, q = O(1), C = INK[c][1], D = C.map((x) => x * 0.34), u = Math.max(0, Math.min(1, (t - 20) / (rel - 20))), go = t === rel, n = own || this.lite ? 0.5 : 1;
    switch (c) {
      case 32: // he only hugs them. The count happens around the two of them
        if (t > 18 && t < rel) { if (t % 2 === 0) fx.flame(O(0.6 + Math.random(), R(1.2), R(1)), UP, 1.5, 0.2 + u * 0.4, 1, t % 4 ? RED : BLUE); const every = Math.max(4, Math.round(16 - u * 12)); if (t % every === 0) { const a = t * 0.9; fx.ring(q, v(Math.cos(a), 0.45, Math.sin(a)).normalize(), 2.6 + u * 2, 0.3, (t % (every * 2) ? RED : BLUE).map((x) => x * (0.7 + u)), 0.8); say('hit_light', 0.4 + u * 0.5); lit(q, C, 0.3 + u * 0.5, 0.1, 6); } if (t % 3 === 0) fx.infall(q, 2.4 - u, 1, D); jolt(u * 0.5); }
        if (go) { const g = O(0); fx.slam(g, 5.4, 32, 1.5); fx.crater(g, 2.6); for (let i = 0; i < 4; i++) fx.ring(O(0.3 + i * 1.3), UP, 12 - i * 2.4, 0.5 + i * 0.06, i % 2 ? RED : BLUE, 0.9); for (let i = 0; i < 34 * n; i++) { const a = Math.random() * 6.283; fx.flame(O(0.4 + Math.random() * 5), v(Math.cos(a) * (i % 3 ? 0.2 : 1), 0.9, Math.sin(a) * (i % 3 ? 0.2 : 1)), 9 + Math.random() * 8, 1, 1, i % 2 ? RED : BLUE); } lit(O(1.5), C, 1.5, 0.26, 18); } return go;
      case 33: // the shadow behind him closes its hand, and there is nothing in it afterwards
        if (t > 16 && t < rel) { if (t % 2 === 0) fx.shade(O(0.1 + Math.random() * (0.5 + u), R(1.3), R(1.3)), UP, 1, 0.3 + u * 0.45, 1, 0.8); if (t % 4 === 0) fx.infall(q, 3, 1, D); if (t === 66 || t === 80 || t === 94) { for (let i = -2; i <= 2; i++) fx.beam(O(2.9, i * 0.3 - 0.9, 0.4), O(0.1, i * 0.3 + 0.9, -0.3), 0.035, 0.2, C); fx.cut(q, 4, 0.06, 0.2, C); say('cipher_slash', 1); say('hit_heavy', 0.8); jolt(0.5); } }
        if (t > rel - 14 && t < rel && t % 2 === 0) fx.ring(q, UP, 9 * (1 - (t - rel + 14) / 14) + 0.5, 0.12, C, 0.5);
        if (go) { const g = O(0); fx.slam(g, 3.6, 33, 1); for (let i = 0; i < 10 * n; i++) fx.shade(q, v(R(1), R(1), R(1)), 7, 0.75, 1, 0.8); for (let i = 0; i < 6; i++) fx.cut(q, 6, 0.05, 0.28, C); fx.ring(q, fwd, 7, 0.3, D, 0.8); } return go;
      case 34: // he deals. Five cards, all aces, all of them for you
        if (t >= 44 && t < 84) { const i = Math.round((t - 46) / 8); if ((t - 46) % 8 === 0) { const a = J('hand_r'); fx.beam(a, O(0.7 + i * 0.22, R(0.5)), 0.05, 0.12, C); for (let j = 0; j < 4; j++) this.card(O(0.7 + i * 0.22), v(R(4), 2, R(4)), 0.7, 7); fx.sparks(O(0.7 + i * 0.22), fwd, 8, 7, C, 0.8); say('cipher_slash', 0.7); say('hit_light', 0.8); jolt(0.25); } }
        if (t >= 84 && t < rel && t % 2 === 0) { const a = t * 0.5; this.card(O(0.2 + ((t - 84) / (rel - 84)) * 2, Math.cos(a) * 1.5, Math.sin(a) * 1.5), v(-Math.sin(a) * 4, 1, Math.cos(a) * 4), 0.6, 0); if (t % 6 === 0) fx.ring(O(0.3), UP, 3.6, 0.3, C, 0.5); }
        if (go) { for (let i = 0; i < 52 * n; i++) { const a = Math.random() * 6.283; this.card(O(0.3 + Math.random() * 1.5), v(Math.cos(a) * (3 + Math.random() * 6), 4 + Math.random() * 7, Math.sin(a) * (3 + Math.random() * 6)), 1.4 + Math.random() * 0.8, 6); } fx.slam(O(0), 3, 34, 1); fx.ring(q, UP, 7, 0.4, D, 0.9); lit(q, C, 1, 0.2, 12); } return go;
      case 35: // he sticks it on, pats it, and walks away to a sensible distance
        if (t === 24) { fx.sparks(O(1.1), fwd, 8, 5, C, 0.8); say('hit_heavy', 0.8); } if (t > 24 && t < rel) { const e = Math.max(3, Math.round(18 - u * 15)); if (t % e === 0) { const a = O(1.25).addScaledVector(fwd, -0.28); fx.ring(a, fwd, 0.7, 0.16, [3, 0.3, 0.2], 0.9); fx.add(K.Star, a, v(), 0.12, 0.1, 0.5, [4, 0.5, 0.3], 1); lit(a, [1, 0.2, 0.12], 0.35, 0.08, 4); say('hit_light', 0.35 + u * 0.3); } }
        if (go) { const g = O(0); for (let i = 0; i < 3; i++) this.burst('mine', O(0, R(1.6), R(1.6)), 3); fx.slam(g, 4.6, 35, 1.4); for (let i = 0; i < 22 * n; i++) fx.flame(O(0.3 + Math.random() * 3, R(1.6), R(1.6)), v(R(1.4), 1, R(1.4)), 8 + Math.random() * 7, 1.1, 1); fx.ring(O(0.4), UP, 10, 0.4, C, 0.8); lit(O(1.4), C, 1.4, 0.22, 15); } return go;
      case 36: // row by row
        if (t > 18 && t < rel) { const y = 2 - u * 2; if (t % 2 === 0) { for (let i = 0; i < 4 * n; i++) this.cube(O(y + R(0.2), R(0.9), R(0.7)), v(R(3), 1 + Math.random() * 2, R(3)), 0.05 + Math.random() * 0.12, 0.6); } const a = O(y, -0.7), b = O(y, 0.7); fx.beam(a, b, 0.05, 0.06, C); if (t === 54 || t === 66 || t === 78 || t === 90) { this.grow(this.cubeG, this.wallM(), O(-0.1, t % 24 === 6 ? 1.15 : -1.15, 0.5), 0.28, 4.2, 1.5, 0.3, 0, Math.atan2(fwd.x, fwd.z)); fx.rubble(O(0), 5, 0.15, 5); say('slam', 0.9); jolt(0.4); } }
        if (go) { for (let i = 0; i < 46 * n; i++) this.cube(O(0.1 + Math.random() * 1.8, R(0.8), R(0.8)), v(R(13), R(9) + 3, R(13)), 0.08 + Math.random() * 0.2, 0.9); fx.ring(q, fwd, 6, 0.34, D, 0.9); fx.cut(q, 6, 0.06, 0.24, C); fx.slam(O(0), 2.8, 36, 0.9); } return go;
      default: // she takes all of it in first. Then everybody gets to see it
        if (t > 18 && t < rel) { const i = t % 7, a = i * 0.898 + t * 0.03, h = P(0, 1.3); if (t % 2 === 0) fx.beam(O(1 + R(0.8), R(0.5)), h, 0.03 + u * 0.04, 0.1, RAY[i]); if (t % 3 === 0) this.gem(O(1 + Math.sin(a * 2) * 0.6, Math.cos(a) * 1.5, Math.sin(a) * 1.5), v(0, 1, 0), i, 0.18 + u * 0.1, 0.6, 0); if (t % 16 === 0) { fx.ring(q, UP, 4 - u * 2, 0.34, RAY[(t / 16) % 7 | 0], 0.6); say('awaken', 0.3 + u * 0.3); } }
        if (go) { const h = P(0.2, 1.3); for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.2, d = fwd.clone().applyAxisAngle(UP, a); fx.beam(h, h.clone().addScaledVector(d, 13).add(v(0, (i - 3) * 0.55, 0)), 0.16, 0.5, RAY[i].map((x) => x * (own ? 0.5 : 0.85))); } for (let i = 0; i < 34 * n; i++) this.gem(O(0.4 + Math.random() * 1.4), fwd.clone().multiplyScalar(6 + Math.random() * 8).add(v(R(8), 2 + Math.random() * 5, R(8))), i, 0.26, 0.9, 8); fx.crack(O(0), 2, 6); fx.ring(q, fwd, 6, 0.36, RAY[4].map((x) => x * 0.4), 0.8); fx.ring(q, fwd, 4, 0.3, RAY[0].map((x) => x * 0.4), 0.8); lit(q, [0.9, 0.85, 1], 0.35, 0.16, 10); } return go;
    }
  }
}
