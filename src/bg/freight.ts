// Night Freight: two goods trains at full speed. The trains stand still and the world goes past: ballast, masts,
// a retaining wall, a city with its lights on, and now and then a bridge that is too low.
import * as THREE from 'three';
import { BALLAST, BRIDGE, CARS, MAPS, PLANK_W, PLANKS, Solid } from './map';
import { box, M, RoofKit, surface, towers } from './roof';
import { hazardAt, World } from './sim';
import { canvas, flat, Geo, glow, paintedSteel, Scenery, seeded, V } from './arena';
import { K, type VFX } from '../game/vfx';

const SPEED = 27, FONT = '"Barlow Condensed"';
const bar = (a: THREE.Vector3, b: THREE.Vector3, w: number) => { const d = b.clone().sub(a), l = d.length(); return new THREE.BoxGeometry(w, l, w).applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); };

export class Freight extends Scenery {
  private rows: { o: THREE.Object3D; len: number; shift?: { value: number } }[] = []; private run = { value: 0 }; private wheels: THREE.InstancedMesh[] = []; private wheelM: THREE.Matrix4[] = []; private bridge = new THREE.Group(); private lamps: THREE.MeshBasicMaterial; private beacon!: THREE.PointLight;
  constructor(lite: boolean) { super(MAPS.freight, lite); this.lamps = glow(0.3, 0.02, 0.01); }

  protected build(kit: RoofKit) {
    const T: Record<string, THREE.Texture> = { ...kit.T, metald: paintedSteel().d, metaln: paintedSteel().n }, dark = new THREE.MeshStandardMaterial({ color: 0x1d1e21, metalness: 0.55, roughness: 0.62 }), steel = new THREE.MeshStandardMaterial({ color: 0x8c8f92, metalness: 0.9, roughness: 0.28 }), cap = new THREE.MeshStandardMaterial({ color: 0x3c2f29, metalness: 0.6, roughness: 0.6 }), yellow = new THREE.MeshStandardMaterial({ color: 0xc08a1c, metalness: 0.3, roughness: 0.6 });
    const boards = surface(T.metald, T.metaln, { tint: 0x7e4a38, metal: 0.12, rough: 0.95, grime: 0.34 }), floor = surface(T.deckd, T.deckn, { tint: 0xa58a69, grime: 0.42 }), chassis = surface(T.metald, T.metaln, { tint: 0x5c5854, metal: 0.2, rough: 0.95, grime: 0.5 }), plate = surface(T.metald, T.metaln, { tint: 0x9a9d9a, metal: 0.45, rough: 0.8, grime: 0.4 });

    // ---- wagons: planked floor, steel frame, bogies, buffers
    const planks: Geo[] = [], frame: Geo[] = [], bits: Geo[] = [], rim: Geo[] = [], hub: [number, number, number][] = [];
    for (const k of ['a', 'b'] as const) { const c = CARS[k], m = (c.z0 + c.z1) / 2; c.x.forEach(([x0, x1], i) => {
      planks.push(box(x0 + 0.05, x1 - 0.05, -0.14, 0, c.z0 + 0.05, c.z1 - 0.05, 0.42)); frame.push(box(x0, x1, -0.42, -0.02, c.z0, c.z0 + 0.12), box(x0, x1, -0.42, -0.02, c.z1 - 0.12, c.z1), box(x0, x0 + 0.14, -0.46, 0.015, c.z0, c.z1), box(x1 - 0.14, x1, -0.46, 0.015, c.z0, c.z1), box(x0 + 0.1, x1 - 0.1, -0.62, -0.14, m - 0.5, m + 0.5));
      for (let x = x0 + 1; x < x1; x += 1.45) frame.push(box(x - 0.05, x + 0.05, -0.36, -0.14, c.z0 + 0.1, c.z1 - 0.1)); for (const z of [c.z0 - 0.015, c.z1 - 0.005]) for (let x = x0 + 0.5; x < x1; x += 2.4) rim.push(box(x, x + 0.5, -0.36, -0.3, z, z + 0.02));
      for (const s of [x0 + 2.2, x1 - 2.2]) { bits.push(box(s - 1.25, s + 1.25, -1.16, -0.86, m - 1.55, m - 1.35), box(s - 1.25, s + 1.25, -1.16, -0.86, m + 1.35, m + 1.55), box(s - 0.28, s + 0.28, -1.05, -0.5, m - 1.5, m + 1.5)); for (const e of [-0.82, 0.82]) for (const z of [-1.02, 1.02]) hub.push([s + e, -1.13, m + z]); }
      for (const z of [m - 1.1, m + 1.1]) for (const [x, d] of [[x0, -1], [x1, 1]] as const) bits.push(new THREE.CylinderGeometry(0.08, 0.08, 0.34, 10).rotateZ(Math.PI / 2).translate(x + d * 0.17, -0.34, z), new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16).rotateZ(Math.PI / 2).translate(x + d * 0.36, -0.34, z));
      if (i < 3) { const n = c.x[i + 1][0]; bits.push(box(x1, n, -0.44, -0.3, m - 0.12, m + 0.12)); this.put([box(x1 - 0.3, n + 0.3, -0.05, 0.012, m - 2.3, m + 2.3, 0.6)], plate); for (const z of [m - 2.3, m + 2.24]) bits.push(box(x1 - 0.3, n + 0.3, -0.06, 0.05, z, z + 0.06)); }
    }); }
    for (const x of PLANKS) { this.put(box(x - PLANK_W, x + PLANK_W, -0.06, 0.02, -1.25, 1.25, 0.6), plate); bits.push(box(x - PLANK_W, x - PLANK_W + 0.07, -0.07, 0.07, -1.25, 1.25), box(x + PLANK_W - 0.07, x + PLANK_W, -0.07, 0.07, -1.25, 1.25)); for (let i = -4; i <= 4; i++) rim.push(box(x - PLANK_W + 0.1, x + PLANK_W - 0.1, 0.02, 0.032, i * 0.27 - 0.02, i * 0.27 + 0.02)); }
    this.put(planks, floor); this.put(frame, chassis); this.put(bits, dark); this.put(rim, yellow, false);
    const wg = flat([new THREE.CylinderGeometry(0.44, 0.44, 0.13, 26).rotateX(Math.PI / 2), new THREE.CylinderGeometry(0.5, 0.5, 0.03, 26).rotateX(Math.PI / 2).translate(0, 0, 0.06), ...[0, 1, 2].map((i) => new THREE.BoxGeometry(0.72, 0.07, 0.17).rotateZ((i * Math.PI) / 3))]), wm = new THREE.InstancedMesh(wg, steel, hub.length); hub.forEach(([x, y, z], i) => { const m = M(x, y, z, z > 0 === z > 4 || z < -4 ? 0 : Math.PI); this.wheelM.push(m); wm.setMatrixAt(i, m); }); wm.frustumCulled = false; this.group.add(wm); this.wheels.push(wm);

    // ---- containers, with ribs pressed into the sides, doors at one end and the line's name along it
    const paint = [0xb8402c, 0x2c7c80, 0xd0932e, 0x4a6f9c, 0x8b9478, 0xa4506f]; let n = 0;
    for (const s of this.map.solids) if (s.mat === 'metal') this.container(s, surface(T.metald, T.metaln, { tint: paint[n % paint.length], metal: 0.08, rough: 0.95, grime: 0.26 }), dark, n++);
    const crates = surface(T.deckd, T.deckn, { tint: 0xb28a5c, grime: 0.3 }), rc: Geo[] = [], rb: Geo[] = []; for (const s of this.map.solids) if (s.mat === 'concrete') { rc.push(box(s.x0 + 0.03, s.x1 - 0.03, 0.08, s.h, s.z0 + 0.03, s.z1 - 0.03, 0.8)); for (const y of [0.02, s.h / 2 - 0.05, s.h - 0.1]) rb.push(box(s.x0, s.x1, y, y + 0.1, s.z0, s.z1, 0.8)); for (const x of [s.x0, s.x1 - 0.1]) for (const z of [s.z0, s.z1 - 0.1]) rb.push(box(x, x + 0.1, 0, s.h, z, z + 0.1, 0.8)); } this.put(rc, crates); this.put(rb, surface(T.deckd, T.deckn, { tint: 0x7c5d3c, grime: 0.3 }));
    this.engine(28.4, (CARS.a.z0 + CARS.a.z1) / 2, surface(T.metald, T.metaln, { tint: 0x9c2b1e, metal: 0.12, rough: 0.8, grime: 0.26 }), dark, steel); this.engine(26.4, (CARS.b.z0 + CARS.b.z1) / 2, surface(T.metald, T.metaln, { tint: 0x2a4a5c, metal: 0.12, rough: 0.8, grime: 0.26 }), dark, steel);
    this.yard.common(boards, cap);
    this.inst(kit, 'light', [M(-9, 2.6, -4.5, 0, 1.4), M(19, 2.6, -2.1, 0, 1.4), M(3, 2.6, 4.5, Math.PI, 1.4), M(-25, 2.6, 2.1, Math.PI, 1.4)]); this.inst(kit, 'tyre', [M(-27.6 + 1.2, 0, -6.1, 0.3, 1.15, -1.57), M(13.4, 0, -6.2, 1, 1.15, -1.57), M(13.4, 0.17, -6.2, 0.2, 1.15, -1.57)]); this.inst(kit, 'cement', [M(23.2, 0, 6.2, 0.2, 1.2), M(22.4, 0, 6.3, 1.2, 1.2), M(22.8, 0.2, 6.25, 0.7, 1.2)]);
    for (const [x, y, z, i, c] of (this.lite ? [[-8, 3.6, -2.6, 22, 0xffc07c], [8, 3.6, 2.8, 22, 0xffc07c]] : [[-9, 3.7, -2.6, 24, 0xffc07c], [18, 3.7, -4, 20, 0xffd3a0], [4, 3.7, 2.6, 24, 0xffc07c], [-24, 3.7, 4.6, 18, 0xffd3a0]]) as number[][]) this.lamp(x, y, z, c, i);
    this.beacon = this.lamp(0, -40, 0, 0xff5a30, 0, 26); this.track(kit, steel, dark); this.low(kit, dark, yellow); this.scenery(T, dark);
  }

  private container(s: Solid, m: THREE.Material, dark: THREE.Material, n: number) {
    const { x0, x1, z0, z1, h } = s, g: Geo[] = [box(x0 + 0.07, x1 - 0.07, 0.1, h - 0.06, z0 + 0.07, z1 - 0.07, 0.5)], e: Geo[] = [];
    for (let x = x0 + 0.24; x < x1 - 0.3; x += 0.3) for (const [a, b] of [[z0 + 0.015, z0 + 0.08], [z1 - 0.08, z1 - 0.015]]) { const q = new THREE.BoxGeometry(0.17, h - 0.3, b - a).translate(x + 0.08, h / 2, (a + b) / 2), p = q.getAttribute('position'), out = a < (z0 + z1) / 2 ? a : b; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - out) < 0.001) p.setX(i, x + 0.08 + (p.getX(i) - x - 0.08) * 0.6); q.computeVertexNormals(); g.push(q); }
    for (let x = x0 + 0.3; x < x1 - 0.3; x += 0.42) g.push(box(x, x + 0.24, h - 0.07, h - 0.03, z0 + 0.1, z1 - 0.1, 0.5)); for (const x of [x0, x1 - 0.14]) for (const z of [z0, z1 - 0.14]) e.push(box(x, x + 0.14, 0, h, z, z + 0.14)); for (const y of [0, h - 0.12]) { e.push(box(x0, x1, y, y + 0.12, z0, z0 + 0.1), box(x0, x1, y, y + 0.12, z1 - 0.1, z1), box(x0, x0 + 0.1, y, y + 0.12, z0, z1), box(x1 - 0.1, x1, y, y + 0.12, z0, z1)); }
    for (const z of [0.18, 0.36, 0.64, 0.82]) { const q = z0 + (z1 - z0) * z; e.push(new THREE.CylinderGeometry(0.022, 0.022, h - 0.2, 8).translate(x0 - 0.035, h / 2, q), box(x0 - 0.06, x0 - 0.02, 0.95, 1.02, q - 0.02, q + 0.24)); } e.push(box(x0 + 0.02, x0 + 0.03, 0.1, h - 0.1, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02));
    this.put([...g, ...e], m); void dark;
    const W = x1 - x0, t = canvas(1024, 380, (c) => { const names = ['LEAK LINE', 'NORTHBOUND', 'LEAK LINE', 'SUNDOWN CO.', 'LEVEL 9', 'RED ZONE']; c.fillStyle = '#efe6d6'; c.textBaseline = 'middle'; c.font = `800 190px ${FONT}, sans-serif`; c.fillText(names[n % names.length], 20, 150, 984); c.font = `600 52px ${FONT}, sans-serif`; c.fillText(`LKU ${(418203 + n * 7919) % 999999} ${n + 2}   22G1`, 26, 300); const r = seeded(77 + n); c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 420; i++) { c.globalAlpha = r() * 0.7; c.fillRect(r() * 1024, r() * 380, 1 + r() * 16, 1 + r() * 5); } });
    const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }); for (const [z, ry] of [[z1 + 0.012, 0], [z0 - 0.012, Math.PI]]) this.put(new THREE.PlaneGeometry(W * 0.62, W * 0.62 * 0.371).rotateY(ry).translate((x0 + x1) / 2, h * 0.56, z), mat, false);
  }

  /** The back of a diesel, close enough to read: doors, grilles, exhaust, and a headlight throwing light down the line. */
  private engine(x: number, z: number, paint: THREE.Material, dark: THREE.Material, steel: THREE.Material) {
    const w = 2.9, L = 17, body = new THREE.Shape(); body.moveTo(-w, -0.6); body.lineTo(w, -0.6); body.lineTo(w, 3.5); body.quadraticCurveTo(w, 4.35, w - 0.9, 4.4); body.lineTo(-w + 0.9, 4.4); body.quadraticCurveTo(-w, 4.35, -w, 3.5); body.closePath();
    const g = new THREE.ExtrudeGeometry(body, { depth: L, bevelEnabled: false, curveSegments: 8 }).rotateY(Math.PI / 2).translate(x, 0, z), uv = g.getAttribute('uv'), p = g.getAttribute('position'); for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 0.35, p.getY(i) * 0.35); this.put(g, paint);
    const d: Geo[] = [], s: Geo[] = []; d.push(box(x - 0.05, x, 0.1, 2.3, z - 0.45, z + 0.45), box(x - 0.04, x, 2.6, 3.5, z - 2.2, z - 0.9), box(x - 0.04, x, 2.6, 3.5, z + 0.9, z + 2.2)); for (let i = 0; i < 9; i++) { d.push(box(x + 2 + i * 0.5, x + 2.34 + i * 0.5, 1.5, 3.2, z - w - 0.03, z + w + 0.03)); } for (let i = 0; i < 4; i++) d.push(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 20).translate(x + 4 + i * 2.6, 4.5, z)); d.push(box(x, x + L, -1.1, -0.6, z - 1.6, z + 1.6));
    for (const q of [-0.62, 0.62]) s.push(new THREE.CylinderGeometry(0.025, 0.025, 2, 8).translate(x - 0.14, 1.3, z + q)); for (let i = 0; i < 7; i++) s.push(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6).rotateX(Math.PI / 2).translate(x - 0.12, 0.3 + i * 0.5, z + 2.4)); s.push(box(x + 0.02, x + L, 1.02, 1.1, z - w - 0.02, z + w + 0.02)); this.put(d, dark); this.put(s, steel);
    this.put([new THREE.SphereGeometry(0.11, 12, 10).translate(x - 0.06, 3.85, z - 1.7), new THREE.SphereGeometry(0.11, 12, 10).translate(x - 0.06, 3.85, z + 1.7)], glow(3.4, 0.22, 0.1), false); this.put(new THREE.PlaneGeometry(0.5, 0.34).rotateY(-Math.PI / 2).translate(x - 0.06, 1.85, z), glow(1.9, 1.25, 0.6), false);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(7, 60, 24, 1, true).rotateZ(Math.PI / 2).translate(x + L + 30, 2, z), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying float vX; varying vec3 vN, vV; void main(){ vX = uv.y; vN = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.0); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying float vX; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(vN, vV)), 1.6); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * 0.16 * e * pow(vX, 2.0), 1.0); }' })); this.group.add(beam);
  }

  /** Ballast smeared by speed, with rails that stay sharp because they run the same way we do. */
  private track(_: RoofKit, steel: THREE.Material, dark: THREE.Material) {
    const m = new THREE.MeshStandardMaterial({ color: 0x6b6259, roughness: 0.95 }); m.onBeforeCompile = (s) => { s.uniforms.uRun = this.run; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vWp; uniform float uRun; float gh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `float x = vWp.x + uRun; float fine = smoothstep(0.35, 0.02, fwidth(vWp.z)); float st = gn(vec2(x * 0.5, vWp.z * 23.0)) * 0.55 + gn(vec2(x * 1.3, vWp.z * 9.0)) * 0.45; float big = gn(vec2(x * 0.06, vWp.z * 0.5)); float a = abs(vWp.z); float t = min(abs(a - 3.95), abs(a - 12.4)); float bed = smoothstep(2.1, 1.3, t);
          vec3 c = mix(vec3(0.055, 0.047, 0.04), vec3(0.15, 0.13, 0.11), mix(0.5, st, fine)); c = mix(c, vec3(0.085, 0.058, 0.04) * (0.8 + 0.4 * mix(0.5, st, fine)), bed * 0.55); c *= 0.75 + 0.5 * big; float weed = smoothstep(0.62, 0.8, big) * smoothstep(1.6, 2.6, t); c = mix(c, vec3(0.07, 0.09, 0.035), weed * 0.7); diffuseColor.rgb = c * vec3(1.08, 0.92, 0.74);`); };
    const g = new THREE.Mesh(new THREE.PlaneGeometry(420, 46).rotateX(-Math.PI / 2).translate(0, BALLAST - 0.06, 0), m); g.receiveShadow = true; this.group.add(g);
    const rails: Geo[] = []; for (const z of [-3.95, 3.95, -12.4, 12.4]) for (const s of [-1.02, 1.02]) rails.push(box(-210, 210, BALLAST - 0.04, BALLAST + 0.05, z + s - 0.035, z + s + 0.035)); this.put(rails, steel, false); void dark;
  }
  private row(len: number, shift?: { value: number }) { const o = new THREE.Group(); this.group.add(o); this.rows.push({ o, len, shift }); return o; }

  /** The bridge itself: plate girders on brick piers, striped along the bottom edge. */
  private low(kit: RoofKit, dark: THREE.Material, yellow: THREE.Material) {
    const g = this.bridge, rust = surface(paintedSteel().d, paintedSteel().n, { tint: 0x6d5243, metal: 0.25, rough: 0.85, grime: 0.6 }), y = BRIDGE.under, w = BRIDGE.w, a: Geo[] = [], st: Geo[] = [], bk: Geo[] = [];
    for (const x of [-w, w * 1.5]) { a.push(box(x - 0.12, x + 0.12, y, y + 2.1, -24, 24), box(x - 0.3, x + 0.3, y, y + 0.1, -24, 24), box(x - 0.3, x + 0.3, y + 2, y + 2.12, -24, 24)); for (let z = -23; z < 24; z += 1.6) a.push(box(x - 0.26, x + 0.26, y + 0.1, y + 2, z, z + 0.07)); } a.push(box(-w, w * 1.5, y + 0.3, y + 0.5, -24, 24));
    for (const z of [-9.4, 9.4, -17, 17]) bk.push(box(-w - 0.4, w * 1.5 + 0.4, BALLAST - 0.1, y, z - 0.8, z + 0.8)); for (let z = -8; z < 8; z += 0.9) { const q = box(-w - 0.33, -w - 0.3, y + 0.02, y + 0.36, z, z + 0.45); st.push(q); } for (let z = -8; z < 8; z += 0.9) st.push(box(-w - 0.32, w * 1.5, y - 0.012, y, z, z + 0.45));
    this.put(a, rust, true, g); this.put(bk, surface(kit.T.brickd, kit.T.brickn, { tint: 0xa58878, grime: 0.6 }), true, g); this.put(st, yellow, false, g); this.put([-6, -2, 2, 6].map((z) => new THREE.SphereGeometry(0.16, 12, 10).translate(-w - 0.4, y + 0.9, z)), this.lamps, false, g);
    this.put(new THREE.PlaneGeometry(3.4, 1.0).rotateY(-Math.PI / 2).translate(-w - 0.34, y + 1.3, 0), new THREE.MeshStandardMaterial({ map: canvas(680, 200, (c) => { c.fillStyle = '#e7ddc8'; c.fillRect(0, 0, 680, 200); c.strokeStyle = '#b3231a'; c.lineWidth = 16; c.strokeRect(12, 12, 656, 176); c.fillStyle = '#17130f'; c.font = `800 128px ${FONT}, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('LOW BRIDGE', 340, 106); }), roughness: 0.7 }), false, g); g.visible = false; this.group.add(g); void dark;
  }

  /** Everything that goes past, in strips that wrap round. */
  private scenery(T: Record<string, THREE.Texture>, dark: THREE.Material) {
    const r = seeded(515), masts = this.row(48), g: Geo[] = [], wire: Geo[] = []; for (let i = -4; i <= 4; i++) { const x = i * 48; for (const z of [-9.6, 9.6]) g.push(box(x - 0.13, x + 0.13, BALLAST, 8.6, z - 0.13, z + 0.13)); g.push(box(x - 0.1, x + 0.1, 8.1, 8.35, -9.6, 9.6), box(x - 0.1, x + 0.1, 7.3, 7.45, -9.6, 9.6)); for (let z = -9; z < 9.5; z += 1.5) g.push(bar(V(x, 7.4, z), V(x, 8.2, z + 0.75), 0.06)); for (const z of [-3.95, 3.95]) g.push(box(x - 0.04, x + 0.04, 6.5, 7.4, z - 0.04, z + 0.04)); } this.put(g, dark, false, masts); for (const z of [-3.95, 3.95]) wire.push(box(-210, 210, 6.5, 6.525, z - 0.012, z + 0.012)); this.put(wire, dark, false);
    // one side: a brick retaining wall with lamps along the top; the other: posts and wire
    const wall = this.row(36), wg: Geo[] = [box(-216, 216, BALLAST, 2.2, -18.6, -17.6, 0.33)], pier: Geo[] = [], lit: Geo[] = []; for (let i = -6; i <= 6; i++) { const x = i * 36; for (let k = 0; k < 4; k++) pier.push(box(x + k * 9 - 0.5, x + k * 9 + 0.5, BALLAST, 2.6, -17.75, -17.2)); lit.push(box(x - 0.4, x + 0.4, 5.3, 5.38, -16.9, -16.5)); pier.push(box(x - 0.06, x + 0.06, 2.2, 5.4, -17.7, -17.58), box(x - 0.05, x + 0.05, 5.34, 5.42, -17.7, -16.6)); }
    this.put(wg, surface(T.brickd, T.brickn, { tint: 0x9a8478, grime: 0.5 }), false, wall); this.put(pier, surface(T.brickd, T.brickn, { tint: 0x7d6c62, grime: 0.6 }), false, wall); this.put(lit, glow(5.4, 3.4, 1.5), false, wall);
    const fence = this.row(12), fg: Geo[] = []; for (let i = -14; i <= 14; i++) { const x = i * 12; for (let k = 0; k < 4; k++) fg.push(box(x + k * 3 - 0.05, x + k * 3 + 0.05, BALLAST, 1.3, 17.2, 17.3)); } for (const y of [-0.4, 0.3, 1.1]) fg.push(box(-170, 170, y, y + 0.03, 17.22, 17.26)); this.put(fg, dark, false, fence);
    const signals = this.row(160), sg: Geo[] = []; for (let i = -1; i <= 1; i++) { const x = i * 160 + 20; sg.push(box(x - 0.08, x + 0.08, BALLAST, 4.6, 9.9, 10.06), box(x - 0.16, x + 0.16, 3.4, 4.7, 9.75, 10.2)); } this.put(sg, dark, false, signals); this.put([-1, 0, 1].map((i) => new THREE.SphereGeometry(0.13, 12, 10).translate(i * 160 + 20 - 0.18, 4.3, 9.98)), glow(0.3, 4.2, 1.4), false, signals);
    // the city: rows of blocks, the far ones slower because they are further away
    for (const [near, far, n, hi, len, slow] of [[24, 46, 30, 15, 420, 1], [50, 96, 30, 34, 560, 1], [105, 210, 34, 70, 900, 1]] as const) for (const side of [-1, 1]) {
      const shift = { value: 0 }, o = this.row(len, shift), list: [THREE.Matrix4, THREE.Color][] = []; for (let i = 0; i < n; i++) { const x = ((i + r() * 0.5) / n) * len - len / 2, w = (len / n) * (0.55 + r() * 0.35), d = 10 + r() * (far - near) * 0.5, h = 6 + r() ** 1.6 * hi, z = side * (near + d / 2 + r() * (far - near) * 0.4), c = new THREE.Color([0x8d7a68, 0xa09a8e, 0x6f6a66, 0x9c6e58, 0xb5a893, 0x5e6166][Math.floor(r() * 6)]).multiplyScalar(0.3 + r() * 0.3); for (const k of [-1, 0, 1]) list.push([M(x + k * len, h / 2 - 1.6, z, 0, [w, h, d]), c]); if (r() < 0.5) for (const k of [-1, 0, 1]) list.push([M(x + k * len, h + 0.2, z, 0, [w * 0.3, 2.4, d * 0.3]), new THREE.Color(0x4a4744)]); }
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towers(shift), list.length); list.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); im.frustumCulled = false; o.add(im); void slow; }
    const land = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2).translate(0, BALLAST - 0.14, 0), new THREE.MeshStandardMaterial({ color: 0x1b1916, roughness: 1 })); this.group.add(land);
  }

  update(time: number) {
    const s = time * SPEED; this.run.value = s % 2000; for (const r of this.rows) { const x = -(s % r.len); r.o.position.x = x; if (r.shift) r.shift.value = x - Math.floor(s / r.len) * 0; }
    const q = new THREE.Matrix4(), t = new THREE.Matrix4(); for (const w of this.wheels) { q.makeRotationZ(-(s / 0.44) % (Math.PI * 2)); this.wheelM.forEach((m, i) => w.setMatrixAt(i, t.multiplyMatrices(m, q))); w.instanceMatrix.needsUpdate = true; }
    const f = Math.sin(time * 9.1) * 0.05 + Math.sin(time * 23.7) * 0.03; this.group.position.y = f * 0.12; // the ride is not quite smooth
  }
  hazard(w: World, time: number, alpha: number, fx: VFX | null) {
    const h = hazardAt(w.tick + alpha - 1 < 0 ? 0 : w.tick + alpha - 1, w.hazards), on = h.live && h.x > -90; this.bridge.visible = on; this.bridge.position.x = h.x; const b = Math.sin(time * 16) > 0 ? 1 : 0.1; this.lamps.color.setRGB(6 * b, 0.5 * b, 0.2 * b); this.beacon.position.set(h.x - 2, BRIDGE.under + 0.8, 0); this.beacon.intensity = on ? 60 * b : 0;
    if (!fx) return; const r = Math.random; // wheels throw sparks, and the wind carries grit down the train
    if (r() < 0.35) { const c = this.wheelM[Math.floor(r() * this.wheelM.length)].elements; fx.sparks(V(c[12] - 0.3, BALLAST + 0.1, c[14] + (c[14] > 0 ? 0.3 : -0.3)), V(-1, 0.25, (r() - 0.5) * 0.6).normalize(), 3, 13, [1.8, 1.1, 0.5], 0.5); }
    fx.add(K.Dust, { x: 14 + r() * 14, y: r() * 3.5, z: (r() - 0.5) * 16 }, { x: -17 - r() * 9, y: (r() - 0.4) * 0.8, z: (r() - 0.5) * 1.4 }, 1.3, 0.25, 0.9, [0.5, 0.45, 0.4], 0.05);
  }
}
