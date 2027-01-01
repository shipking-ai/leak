// Everything beyond the first roof: the garden roof, the walkway, the tower crane, the extractor fans, the
// parapets that break and the supplies that drop in. Shapes follow the same numbers the simulation uses (map.ts).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ArenaMap, CRANE, LOW, PADS, PH, RAMP, SOLIDS, Solid } from './map';
import { box, M, surface } from './roof';
import { craneAt, DROP, Item, World } from './sim';

type Geo = THREE.BufferGeometry;
const flat = (g: Geo[]) => mergeGeometries(g.map((x) => { const y = x.index ? x.toNonIndexed() : x; for (const k of Object.keys(y.attributes)) if (!['position', 'normal', 'uv'].includes(k)) y.deleteAttribute(k); return y; }))!;
const rng = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A square bar between two points. */
const bar = (a: THREE.Vector3, b: THREE.Vector3, w: number) => { const d = b.clone().sub(a), l = d.length(); return new THREE.BoxGeometry(w, l, w).applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); };

export class Yard {
  readonly group = new THREE.Group();
  private ball!: THREE.Mesh; private cable!: THREE.Mesh; private hook!: THREE.Mesh; private lamp!: THREE.MeshBasicMaterial; private rotors: THREE.Mesh[] = [];
  private walls!: THREE.BatchedMesh; private caps!: THREE.BatchedMesh; private ids: { whole: number; cracked: number; stub: number; cap: number }[] = []; private shown: number[] = [];
  private kinds = new Map<Item['k'], THREE.Group>(); private items = new Map<number, THREE.Group>();
  readonly lights: THREE.PointLight[] = [];

  constructor(private T: Record<string, THREE.Texture>, private lite: boolean, private map: ArenaMap) {}
  /** Breakable walls, fans and supplies: what every map has. */
  common(wall: THREE.Material, cap: THREE.Material) {
    const T = this.T, metal = surface(T.metald, T.metaln, { tint: 0xa9b3b0, metal: 0.55, rough: 0.8, grime: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.6, roughness: 0.6 });
    this.fans(metal, dark); this.parapets(wall, cap); this.models();
  }
  private put(g: Geo | Geo[], m: THREE.Material, cast = true) { const e = new THREE.Mesh(Array.isArray(g) ? flat(g) : g, m); e.castShadow = cast; e.receiveShadow = true; this.group.add(e); return e; }

  build(inst: (n: string, m: THREE.Matrix4[]) => void) {
    const T = this.T, wall = surface(T.walld, T.walln, { tint: 0xb9b4ab, grime: 0.5 }), brick = surface(T.brickd, T.brickn, { tint: 0xcfa893, grime: 0.4 }), metal = surface(T.metald, T.metaln, { tint: 0xa9b3b0, metal: 0.55, rough: 0.8, grime: 0.5 });
    const cap = new THREE.MeshStandardMaterial({ color: 0x4a4b4a, metalness: 0.7, roughness: 0.55 }), dark = new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.6, roughness: 0.6 }), yellow = new THREE.MeshStandardMaterial({ color: 0xb9841f, metalness: 0.35, roughness: 0.62 });
    const wood = surface(T.deckd, T.deckn, { tint: 0xd2b894, grime: 0.28 }), timber = surface(T.deckd, T.deckn, { tint: 0x9a7650, grime: 0.35 }), lawn = surface(T.lawnd, T.lawnn, { tint: 0x6f8f45, grime: 0.12 });

    // ---- the building under the garden, its deck and lawn
    this.put(box(LOW.x0 - 0.45, LOW.x1 + 0.45, -48, LOW.y - 0.12, LOW.z0 - 0.02, LOW.z1 + 0.45), brick, false);
    this.put(box(LOW.x0 - 0.45, LOW.x1 + 0.45, LOW.y - 0.12, LOW.y, LOW.z0 - 0.08, LOW.z1 + 0.45, 0.36), wood, false);
    const gx0 = -4.4, gx1 = 3.8, gz0 = 24, gz1 = 31.8, k = 0.16;
    this.put(box(gx0, gx1, LOW.y - 0.02, LOW.y + 0.035, gz0, gz1, 0.42), lawn, false);
    this.put([box(gx0 - k, gx1 + k, LOW.y, LOW.y + 0.06, gz0 - k, gz0), box(gx0 - k, gx1 + k, LOW.y, LOW.y + 0.06, gz1, gz1 + k), box(gx0 - k, gx0, LOW.y, LOW.y + 0.06, gz0, gz1), box(gx1, gx1 + k, LOW.y, LOW.y + 0.06, gz0, gz1)], cap, false);
    this.blades(gx0, gx1, gz0, gz1);

    // ---- shed, terrace, planters
    const shed = SOLIDS.find((s) => s.mat === 'brick' && s.b === LOW.y)!, bar0 = SOLIDS.find((s) => s.mat === 'concrete' && s.b === LOW.y && s.x0 > 0)!;
    this.put(box(bar0.x0 - 0.04, bar0.x1 + 0.04, bar0.h - 0.02, bar0.h + 0.012, bar0.z0 - 0.04, bar0.z1 + 0.04, 0.36), wood);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.32, 0.55) });
    this.put([box(shed.x0 + 0.9, shed.x0 + 2, -1.5, -0.55, shed.z0 - 0.03, shed.z0 - 0.01), box(shed.x0 + 2.7, shed.x0 + 3.8, -1.5, -0.55, shed.z0 - 0.03, shed.z0 - 0.01)], glow, false);
    const mull: Geo[] = []; for (const x of [shed.x0 + 0.9, shed.x0 + 2.7]) for (const u of [0, 0.36, 0.72, 1.08]) mull.push(box(x + u - 0.01, x + u + 0.04, -1.54, -0.51, shed.z0 - 0.06, shed.z0)); for (const x of [shed.x0 + 0.9, shed.x0 + 2.7]) for (const y of [-1.56, -1.04, -0.55]) mull.push(box(x - 0.04, x + 1.16, y, y + 0.05, shed.z0 - 0.06, shed.z0)); this.put(mull, dark);
    const hedges: Solid[] = [];
    for (const s of SOLIDS) if (s.mat === 'planter') {
      const b = s.b!, w = 0.07; this.put([box(s.x0, s.x1, b, s.h, s.z0, s.z0 + w, 0.7), box(s.x0, s.x1, b, s.h, s.z1 - w, s.z1, 0.7), box(s.x0, s.x0 + w, b, s.h, s.z0, s.z1, 0.7), box(s.x1 - w, s.x1, b, s.h, s.z0, s.z1, 0.7)], timber);
      this.put(box(s.x0 + w, s.x1 - w, b, s.h - 0.06, s.z0 + w, s.z1 - w), new THREE.MeshStandardMaterial({ color: 0x241910, roughness: 1 }));
      hedges.push(s);
    }
    this.hedge(hedges);
    inst('cart', [M(9.5, bar0.h, 29.5, -Math.PI / 2, 1)]); inst('bench', [M(1.2, LOW.y, 33.9, Math.PI), M(-12.2, LOW.y, 22.9, Math.PI / 2)]);
    inst('door', [M(shed.x1 + 0.06, LOW.y, 30.0, Math.PI / 2, [0.7, 1.0, 1])]); inst('lamp', [M(shed.x1 + 0.05, -0.42, 30.0, Math.PI / 2, 1.2)]);

    // ---- walkway: two plates and a grating, kerbs, chevrons at both ends
    const len = Math.hypot(RAMP.z1 - RAMP.z0, RAMP.y1 - RAMP.y0), tilt = Math.atan2(RAMP.y0 - RAMP.y1, RAMP.z1 - RAMP.z0), mid = M((RAMP.x0 + RAMP.x1) / 2, (RAMP.y0 + RAMP.y1) / 2, (RAMP.z0 + RAMP.z1) / 2, 0, 1, tilt), w = (RAMP.x1 - RAMP.x0) / 2;
    const plate = box(-w, w, -0.09, 0, -len / 2, len / 2, 0.6).applyMatrix4(mid), girders = [-w + 0.12, w - 0.22, -0.05].map((x) => box(x, x + 0.1, -0.36, -0.09, -len / 2, len / 2).applyMatrix4(mid)), kerb = [-w, w - 0.07].map((x) => box(x, x + 0.07, 0, 0.1, -len / 2, len / 2).applyMatrix4(mid));
    this.put(plate, metal); this.put([...girders, ...[0, 1, 2, 3, 4, 5].map((i) => box(-w, w, 0, 0.022, -len / 2 + 0.7 + i * 1.06, -len / 2 + 0.76 + i * 1.06).applyMatrix4(mid))], dark); this.put(kerb, yellow);

    this.crane(yellow, dark); this.common(wall, cap);
  }

  private fans(metal: THREE.Material, dark: THREE.Material) {
    const amber = new THREE.MeshStandardMaterial({ color: 0xcf8a1c, roughness: 0.55, metalness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.55 });
    for (const q of this.map.pads) {
      const R = q.r + 0.12, at = (g: Geo) => g.translate(q.x, q.y, q.z), rim: Geo[] = [at(new THREE.TorusGeometry(R, 0.075, 8, 36).rotateX(Math.PI / 2).translate(0, 0.05, 0)), at(new THREE.TorusGeometry(R * 0.56, 0.016, 5, 28).rotateX(Math.PI / 2).translate(0, 0.075, 0))]; for (let i = 0; i < 6; i++) rim.push(at(new THREE.BoxGeometry(R * 2, 0.022, 0.03).rotateY((i * Math.PI) / 6).translate(0, 0.075, 0))); this.put(rim, dark, false);
      this.put(at(new THREE.CircleGeometry(R, 32).rotateX(-Math.PI / 2).translate(0, 0.012, 0)), new THREE.MeshBasicMaterial({ color: 0x050506 }), false);
      const bl: Geo[] = [new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14)]; for (let i = 0; i < 5; i++) bl.push(new THREE.BoxGeometry(R * 0.82, 0.012, 0.3).rotateX(0.4).translate(R * 0.52, 0, 0).rotateY((i * Math.PI * 2) / 5)); const rot = this.put(bl, metal, false); rot.position.set(q.x, q.y + 0.045, q.z); this.rotors.push(rot);
      const a = Math.atan2(q.to[0] - q.x, q.to[1] - q.z), chev: Geo[] = []; for (let i = 0; i < 3; i++) for (const s of [-1, 1]) chev.push(new THREE.BoxGeometry(0.62, 0.012, 0.13).rotateY(s * 0.62).translate(s * 0.23, 0, R + 0.42 + i * 0.32)); for (let i = 0; i < 20; i += 2) chev.push(new THREE.RingGeometry(R + 0.13, R + 0.27, 3, 1, (i * Math.PI) / 10, Math.PI / 10).rotateX(-Math.PI / 2)); // arrows point at the landing spot
      this.put(at(flat(chev).rotateY(a).translate(0, 0.014, 0)), amber, false);
    }
  }

  private blades(x0: number, x1: number, z0: number, z1: number) {
    const n = this.lite ? 1200 : 5200, r = rng(9), blade = (a: number, h: number, l: number) => { const g = new THREE.BufferGeometry(), c = Math.cos(a), s = Math.sin(a), w = 0.014; g.setAttribute('position', new THREE.Float32BufferAttribute([-c * w, 0, s * w, c * w, 0, -s * w, s * l, h, c * l], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); return g; };
    const im = new THREE.InstancedMesh(flat([0, 1, 2, 3, 4].map((i) => blade(i * 1.3, 0.09 + (i % 3) * 0.035, 0.03 + (i % 2) * 0.03))), new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), n), c = new THREE.Color();
    for (let i = 0; i < n; i++) { im.setMatrixAt(i, M(x0 + r() * (x1 - x0), LOW.y + 0.03, z0 + r() * (z1 - z0), r() * 6.28, 0.8 + r() * 0.8)); im.setColorAt(i, c.setHSL(0.2 + r() * 0.06, 0.4, 0.13 + r() * 0.09)); } im.receiveShadow = true; im.frustumCulled = false; this.group.add(im);
  }

  /** Clipped box hedge: thousands of small leaves over a dark core, a little rounded and uneven. */
  private hedge(list: Solid[]) {
    const per = this.lite ? 260 : 620, r = rng(31), leaf = new THREE.BufferGeometry(); leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.034, 0.05, 0.012, 0, 0.115, 0, 0, 0, 0, 0, 0.115, 0, -0.034, 0.05, 0.012], 3)); leaf.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const area = list.map((s) => (s.x1 - s.x0) * (s.z1 - s.z0)), im = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), area.reduce((a, b) => a + Math.round(b * per), 0)), c = new THREE.Color(), q = new THREE.Quaternion(), core: Geo[] = [], H = 0.42; let n = 0;
    list.forEach((s, k) => { const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, hx = (s.x1 - s.x0) / 2 - 0.13, hz = (s.z1 - s.z0) / 2 - 0.13; core.push(box(cx - hx + 0.06, cx + hx - 0.06, s.h - 0.1, s.h + H - 0.08, cz - hz + 0.06, cz + hz - 0.06));
      for (let i = 0; i < Math.round(area[k] * per); i++) { const d = V(r() * 2 - 1, r() * 1.3 - 0.15, r() * 2 - 1), m = Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)); d.divideScalar(m); const u = V(r() * 2 - 1, r(), r() * 2 - 1); if (Math.abs(d.y) > 0.999) d.set(u.x, 1, u.z); else if (Math.abs(d.x) > 0.999) d.set(Math.sign(d.x), u.y, u.z); else d.set(u.x, u.y, Math.sign(d.z)); const o = V(d.x * Math.abs(d.x) ** 3, d.y > 0.99 ? 1 : 0.35, d.z * Math.abs(d.z) ** 3).normalize().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)).normalize(); q.setFromUnitVectors(V(0, 1, 0), o); const y = s.h - 0.06 + Math.max(0, d.y) * H * (0.93 + 0.14 * Math.sin(d.x * hx * 5 + k)); im.setMatrixAt(n, new THREE.Matrix4().compose(V(cx + d.x * hx, y, cz + d.z * hz), q, V(1, 1, 1).multiplyScalar(0.8 + r() * 0.7))); im.setColorAt(n++, c.setHSL(0.24 + r() * 0.05, 0.42, 0.1 + r() * 0.12 + Math.max(0, d.y) * 0.05)); } });
    im.count = n; im.frustumCulled = false; im.receiveShadow = true; this.group.add(im); this.put(core, new THREE.MeshStandardMaterial({ color: 0x10180b, roughness: 1 }));
  }

  private crane(yellow: THREE.Material, dark: THREE.Material) {
    const g: Geo[] = [], X = 24, Z = CRANE.z, Y = CRANE.y, s = 0.95, seg = 2.4, top = Y + 1.6;
    for (const a of [-s, s]) for (const b of [-s, s]) g.push(bar(V(X + a, -49, Z + b), V(X + a, top + 2, Z + b), 0.16));
    for (let y = -30, i = 0; y < top; y += seg, i++) { const f = i % 2 ? 1 : -1; for (const e of [-s, s]) { g.push(bar(V(X - s * f, y, Z + e), V(X + s * f, y + seg, Z + e), 0.075), bar(V(X + e, y, Z - s * f), V(X + e, y + seg, Z + s * f), 0.075), bar(V(X - s, y, Z + e), V(X + s, y, Z + e), 0.07)); } }
    // jib: triangular section, tie bars to a peak, counterweight behind
    const x0 = -22, x1 = X + 11, y = Y + 0.35; for (const e of [-0.6, 0.6]) g.push(bar(V(x0, y, Z + e), V(x1, y, Z + e), 0.13)); g.push(bar(V(x0 + 1, y + 1.15, Z), V(x1 - 5, y + 1.15, Z), 0.13));
    for (let x = x0 + 0.5, i = 0; x < x1 - 1.6; x += 1.5, i++) { for (const e of [-0.6, 0.6]) if (x > x0 + 1 && x < x1 - 6) g.push(bar(V(x, y, Z + e), V(x + 0.75, y + 1.15, Z), 0.055), bar(V(x + 0.75, y + 1.15, Z), V(x + 1.5, y, Z + e), 0.055)); g.push(bar(V(x, y, Z - 0.6), V(x + (i % 2 ? 1.5 : 0), y, Z + 0.6), 0.055)); }
    g.push(bar(V(X, top, Z), V(X, top + 6, Z), 0.3)); this.put(g, yellow);
    const d: Geo[] = [bar(V(X, top + 6, Z), V(-12, y + 1.2, Z), 0.05), bar(V(X, top + 6, Z), V(4, y + 1.2, Z), 0.05), bar(V(X, top + 6, Z), V(x1 - 1, y, Z), 0.05), box(x1 - 4.4, x1 - 0.6, y - 2.2, y + 0.3, Z - 0.9, Z + 0.9), box(X - 2.6, X - 1, y - 2.3, y - 0.3, Z - 0.8, Z + 0.8), box(CRANE.x - 0.7, CRANE.x + 0.7, y - 0.35, y - 0.1, Z - 0.75, Z + 0.75)]; this.put(d, dark);
    this.put(box(X - 2.64, X - 1.6, y - 1.6, y - 0.6, Z - 0.6, Z + 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.1, 0.6) }), false);
    this.lamp = new THREE.MeshBasicMaterial({ color: 0x400a05 }); this.put([new THREE.SphereGeometry(0.22, 10, 8).translate(x0, y + 0.3, Z), new THREE.SphereGeometry(0.26, 10, 8).translate(X, top + 6.2, Z), new THREE.SphereGeometry(0.2, 10, 8).translate(CRANE.x, y - 0.5, Z)], this.lamp, false);
    const T = this.T, steel = surface(T.walld, T.walln, { tint: 0x6e4a36, metal: 0.55, rough: 0.8, grime: 0.75 }), bg = new THREE.SphereGeometry(CRANE.r, 30, 20), uv = bg.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.5);
    this.ball = this.put(bg, steel); this.cable = this.put(new THREE.CylinderGeometry(0.045, 0.045, 1, 7).translate(0, 0.5, 0), dark); this.hook = this.put([new THREE.CylinderGeometry(0.2, 0.34, 0.42, 14).translate(0, CRANE.r + 0.12, 0), new THREE.TorusGeometry(0.17, 0.055, 8, 16).translate(0, CRANE.r + 0.46, 0)], dark);
  }

  /** Each stretch exists three ways: whole, cracked, and the stub left when somebody goes through it. */
  private parapets(wall: THREE.Material, cap: THREE.Material) {
    const W = this.map.solids.filter((s) => s.wall !== undefined).sort((a, b) => a.wall! - b.wall!), r = rng(404), clean = (g: Geo) => flat([g]);
    const broken = (s: Solid, lo: number, hi: number) => { const b = s.b ?? 0, along = s.x1 - s.x0 > s.z1 - s.z0, L = along ? s.x1 - s.x0 : s.z1 - s.z0, n = 9, g: Geo[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * L, c = ((i + 1) / n) * L + 0.02, h = lo + (hi - lo) * r() ** 0.6, o = (r() - 0.5) * 0.07, q = along ? box(s.x0 + a, s.x0 + c, b - 0.5, b + h, s.z0 + o, s.z1 + o) : box(s.x0 + o, s.x1 + o, b - 0.5, b + h, s.z0 + a, s.z0 + c), p = q.getAttribute('position'), t = (r() - 0.5) * 0.26; for (let j = 0; j < p.count; j++) if (p.getY(j) > b) p.setY(j, p.getY(j) + ((along ? p.getX(j) - s.x0 : p.getZ(j) - s.z0) - (a + c) / 2) * t); q.computeVertexNormals(); g.push(q); } return flat(g); };
    const parts = W.map((s) => { const b = s.b ?? 0, o = 0.07; return { whole: clean(box(s.x0, s.x1, b - 0.5, s.h - 0.07, s.z0, s.z1)), cracked: broken(s, (s.h - b) * 0.55, (s.h - b) * 0.98), stub: broken(s, 0.03, 0.17), cap: clean(box(s.x0 - (s.x1 - s.x0 > 1 ? 0 : o), s.x1 + (s.x1 - s.x0 > 1 ? 0 : o), s.h - 0.07, s.h, s.z0 - (s.z1 - s.z0 > 1 ? 0 : o), s.z1 + (s.z1 - s.z0 > 1 ? 0 : o))) }; });
    const count = parts.reduce((n, p) => n + p.whole.getAttribute('position').count + p.cracked.getAttribute('position').count + p.stub.getAttribute('position').count, 0); this.walls = new THREE.BatchedMesh(W.length * 3, count, 0, wall); this.caps = new THREE.BatchedMesh(W.length, W.length * 36, 0, cap); const I = new THREE.Matrix4();
    const add = (m: THREE.BatchedMesh, g: Geo) => { const i = m.addInstance(m.addGeometry(g)); m.setMatrixAt(i, I); return i; };
    this.ids = parts.map((p) => ({ whole: add(this.walls, p.whole), cracked: add(this.walls, p.cracked), stub: add(this.walls, p.stub), cap: add(this.caps, p.cap) })); this.shown = W.map(() => -1);
    for (const m of [this.walls, this.caps]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.perObjectFrustumCulled = false; m.sortObjects = false; this.group.add(m); } W.forEach((_, i) => this.setWall(i, 2));
  }
  private setWall(i: number, hp: number) { const s = hp >= 2 ? 2 : hp <= 0 ? 0 : 1; if (this.shown[i] === s) return; this.shown[i] = s; const d = this.ids[i]; this.walls.setVisibleAt(d.whole, s === 2); this.walls.setVisibleAt(d.cracked, s === 1); this.walls.setVisibleAt(d.stub, s === 0); this.caps.setVisibleAt(d.cap, s === 2); }

  private models() {
    const std = (c: number, rough = 0.5, metal = 0, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, emissive: c, emissiveIntensity: e }), mk = (k: Item['k'], parts: [Geo | Geo[], THREE.Material][]) => { const g = new THREE.Group(), body = new THREE.Group(); for (const [geo, m] of parts) { const e = new THREE.Mesh(Array.isArray(geo) ? flat(geo) : geo, m); e.castShadow = true; body.add(e); } g.add(body); this.kinds.set(k, g); };
    const bx = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), green = std(0x1f8a4c, 0.45, 0, 0.35), white = std(0xe9e4d8, 0.5), black = std(0x1a1a1c, 0.5, 0.3), hot = std(0xd8432b, 0.38, 0, 0.12), am = std(0xffa22e, 0.4, 0, 1.6);
    mk('heal', [[bx(0.62, 0.42, 0.26), white], [[bx(0.24, 0.075, 0.28), bx(0.075, 0.24, 0.28), bx(0.64, 0.035, 0.275, 0, 0.11), bx(0.24, 0.05, 0.05, 0, 0.27), bx(0.04, 0.08, 0.05, -0.1, 0.24), bx(0.04, 0.08, 0.05, 0.1, 0.24)], green]]);
    mk('charge', [[[new THREE.CylinderGeometry(0.17, 0.17, 0.1, 18).translate(0, 0.27, 0), new THREE.CylinderGeometry(0.17, 0.17, 0.1, 18).translate(0, -0.27, 0), new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12).translate(0, 0.35, 0), ...[0, 1, 2, 3].map((i) => bx(0.03, 0.5, 0.03, Math.cos(i * 1.57) * 0.16, 0, Math.sin(i * 1.57) * 0.16))], black], [new THREE.CylinderGeometry(0.125, 0.125, 0.46, 18), am]]);
    const glove = (s: number): Geo[] => [new THREE.SphereGeometry(0.2, 18, 14).scale(0.95, 1.12, 1.08).translate(s * 0.23, 0.08, 0.02), new THREE.SphereGeometry(0.095, 12, 10).scale(0.9, 1.35, 1).translate(s * 0.07, 0.05, 0.12), new THREE.CylinderGeometry(0.12, 0.145, 0.2, 16).translate(s * 0.23, -0.2, 0)]; mk('fury', [[[...glove(-1), ...glove(1)], hot], [[-1, 1].map((s) => new THREE.CylinderGeometry(0.15, 0.15, 0.06, 16).translate(s * 0.23, -0.27, 0)), white]]);
  }

  /** Bring walls, crane, fans and supplies in line with the simulation. */
  update(w: World, time: number, alpha: number) {
    for (let i = 0; i < w.walls.length; i++) this.setWall(i, w.walls[i]); for (const r of this.rotors) r.rotation.y = time * 13;
    if (this.ball) this.swing(w, time, alpha);
    for (const [id, g] of this.items) if (!w.items.some((q) => q.id === id)) { this.group.remove(g); this.items.delete(id); }
    for (const q of w.items) { let g = this.items.get(q.id); if (!g) { g = this.kinds.get(q.k)!.clone(); this.items.set(q.id, g); this.group.add(g); } const t = q.t + alpha, f = t < DROP ? 1 - (t / DROP) ** 2 : 0; g.position.set(q.x, q.y + 0.72 + f * 16 + (f ? 0 : Math.sin(time * 2.6 + q.id) * 0.07), q.z); g.rotation.y = time * 1.5 + q.id; g.visible = q.t < 1260 || Math.floor(q.t / 9) % 2 === 0; g.scale.setScalar(1.15); }
  }
  private swing(w: World, time: number, alpha: number) {
    const b = craneAt(w.tick + alpha - 1 < 0 ? 0 : w.tick + alpha - 1, w.hazards); this.ball.position.set(b.x, b.y, b.z); this.ball.rotation.z = b.th; this.hook.position.copy(this.ball.position); this.hook.rotation.z = b.th; const up = CRANE.len - CRANE.r - 0.55; this.cable.position.set(CRANE.x + Math.sin(b.th) * up, CRANE.y - Math.cos(b.th) * up, CRANE.z); this.cable.rotation.z = b.th; this.cable.scale.y = up;
    const hot = b.warn || b.live, bl = hot ? (Math.sin(time * 16) > 0 ? 1 : 0.12) : Math.sin(time * 1.7) > 0.4 ? 0.6 : 0.08; this.lamp.color.setRGB(5.5 * bl, 0.5 * bl, 0.2 * bl);
  }
  clear() { for (const g of this.items.values()) this.group.remove(g); this.items.clear(); }
}
