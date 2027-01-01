// Headgear and back pieces. Each is built once in model space around a body standing at its rest pose, then hung from
// the bone that carries it, so it follows every animation.
import * as THREE from 'three';
import type { CharId } from './moves';
import { POWERS } from './looks';

type V = [number, number, number];
/** Where the skull is relative to the head bone (up, forward), how wide it is, and how far behind the spine the back sits. */
const FIT: Record<CharId, { up: number; fwd: number; r: number; back: number; eye: number }> = [
  { up: 0.17, fwd: 0.01, r: 0.112, back: 0.17, eye: 0.075 }, { up: 0.17, fwd: 0.01, r: 0.125, back: 0.2, eye: 0.075 }, { up: 0.2, fwd: 0.01, r: 0.125, back: 0.26, eye: 0.08 },
  { up: 0.18, fwd: 0.01, r: 0.115, back: 0.19, eye: 0.08 }, { up: 0.2, fwd: 0.02, r: 0.135, back: 0.26, eye: 0.085 }, { up: 0.18, fwd: 0.01, r: 0.118, back: 0.22, eye: 0.075 },
  { up: 0.18, fwd: 0.01, r: 0.12, back: 0.24, eye: 0.075 }, { up: 0.21, fwd: 0.01, r: 0.13, back: 0.26, eye: 0.085 }, { up: 0.22, fwd: 0.0, r: 0.15, back: 0.27, eye: 0.085 },
  { up: 0.19, fwd: 0.02, r: 0.128, back: 0.2, eye: 0.075 }, { up: 0.17, fwd: 0.01, r: 0.13, back: 0.29, eye: 0.075 },
];
const gold = () => new THREE.MeshStandardMaterial({ color: 0xc9962f, roughness: 0.28, metalness: 1 });
const steel = () => new THREE.MeshStandardMaterial({ color: 0x8d949c, roughness: 0.3, metalness: 1 });
const dark = (r = 0.5) => new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: r, metalness: 0.25 });
const leather = () => new THREE.MeshStandardMaterial({ color: 0x3a2114, roughness: 0.75 });
const add = (g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, p: V = [0, 0, 0], r: V = [0, 0, 0], s: V = [1, 1, 1]) => { const o = new THREE.Mesh(geo, m); o.position.set(...p); o.rotation.set(...r); o.scale.set(...s); o.castShadow = true; g.add(o); return o; };
const ext = (pts: [number, number][], depth: number, bevel: number) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 }); g.translate(0, 0, -depth / 2); return g; };
/** A horn or quill: a tube along a curve whose radius falls away to a point. */
function taper(pts: V[], r0: number, seg = 22, rings = 0) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, seg, 1, 10, false), a = g.attributes.position, q = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const u = i / seg, ctr = c.getPointAt(u), r = r0 * (1 - u) ** 0.8 * (1 + rings * (i % 2 ? 0.07 : -0.05)) + 0.0006; for (let k = 0; k <= 10; k++) { const n = i * 11 + k; q.fromBufferAttribute(a, n).sub(ctr).multiplyScalar(r).add(ctr); a.setXYZ(n, q.x, q.y, q.z); } }
  g.computeVertexNormals(); return g;
}
function crown(r: number) {
  const g = new THREE.Group(), m = gold(), R = r * 0.98; m.side = THREE.DoubleSide;
  const n = 84, V: number[] = [], F: number[] = [], rows = 5; // one sheet of metal with five points beaten up out of the band
  for (let i = 0; i <= n; i++) { const u = i / n, a = u * Math.PI * 2, t = Math.abs(((u * 7) % 1) - 0.5) * 2, top = 0.034 + 0.05 * (1 - t) ** 1.5; for (let k = 0; k < rows; k++) { const y = (k / (rows - 1)) * top, f = 1 + y * 1.5; V.push(Math.sin(a) * R * f, y, Math.cos(a) * R * f * 1.1); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < rows - 1; k++) { const a = i * rows + k, b = a + rows; F.push(a, b, a + 1, b, b + 1, a + 1); }
  const sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); sheet.setIndex(F); sheet.computeVertexNormals(); add(g, sheet, m);
  for (const y of [0.002, 0.026]) add(g, new THREE.TorusGeometry(R * (1 + y * 1.5), 0.0042, 8, 64), m, [0, y, 0], [Math.PI / 2, 0, 0], [1, 1.1, 1]);
  const gem = new THREE.MeshPhysicalMaterial({ color: 0x7a0a14, roughness: 0.08, clearcoat: 1, emissive: 0x3a0208 });
  for (let i = 0; i < 7; i++) { const a = ((i + 0.5) / 7) * Math.PI * 2, f = 1 + 0.014 * 1.5; add(g, new THREE.OctahedronGeometry(0.0085, 1), gem, [Math.sin(a) * R * f, 0.014, Math.cos(a) * R * f * 1.1]); add(g, new THREE.SphereGeometry(0.0062, 12, 8), m, [Math.sin(a) * R * 1.126, 0.088, Math.cos(a) * R * 1.126 * 1.1]); }
  return g;
}
function horns(r: number) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.42 });
  for (const s of [-1, 1]) { add(g, taper([[s * r * 0.55, -0.03, r * 0.35], [s * r * 0.95, 0.045, r * 0.42], [s * r * 1.25, 0.12, r * 0.15], [s * r * 1.02, 0.2, -r * 0.1]], 0.025, 30, 1), m); add(g, new THREE.TorusGeometry(0.0235, 0.005, 8, 20), gold(), [s * r * 0.66, -0.008, r * 0.38], [Math.PI / 2.4, 0, -s * 0.5]); }
  return g;
}
function shades(r: number) {
  const g = new THREE.Group(), f = dark(0.25), lens = new THREE.MeshPhysicalMaterial({ color: 0x08080a, roughness: 0.05, metalness: 0.3, clearcoat: 1 }), z = r * 1.0;
  for (const s of [-1, 1]) { const o: [number, number][] = [[-0.03, 0.013], [0.032, 0.017], [0.03, -0.006], [0.016, -0.019], [-0.014, -0.019], [-0.028, -0.005]]; const pts = (k: number) => (s > 0 ? o : o.map(([x, y]) => [-x, y] as [number, number]).reverse()).map(([x, y]) => [x * k, y * k] as [number, number]); add(g, ext(pts(1), 0.004, 0.0024), f, [s * 0.036, 0, z], [0, s * 0.2, 0]); add(g, ext(pts(0.84), 0.006, 0.0016), lens, [s * 0.036, 0, z + 0.002], [0, s * 0.2, 0]); add(g, ext([[0, 0.006], [0.0, -0.002], [0.1, -0.004], [0.1, 0.004]], 0.003, 0.001), f, [s * 0.066, 0.006, z - 0.01], [0, s > 0 ? Math.PI / 2 + 0.06 : Math.PI / 2 - 0.06, 0]); }
  add(g, ext([[-0.01, 0.004], [0.01, 0.004], [0.01, -0.002], [-0.01, -0.002]], 0.003, 0.0015), f, [0, 0.007, z + 0.005]); return g;
}
function swords() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const b = new THREE.Group(), edge: [number, number][] = [[-0.019, 0], [0.019, 0], [0.021, 0.5], [0.014, 0.6], [0, 0.665], [-0.017, 0.56]]; // points down, hilt over the shoulder
    add(b, ext(edge, 0.003, 0.005), steel()); add(b, ext([[-0.0035, 0.03], [0.0035, 0.03], [0.002, 0.5], [-0.002, 0.5]], 0.013, 0.0008), dark());
    add(b, ext([[-0.062, -0.008], [-0.046, 0.01], [0.046, 0.01], [0.062, -0.008], [0.03, -0.014], [-0.03, -0.014]], 0.014, 0.004), gold()); add(b, new THREE.CylinderGeometry(0.0115, 0.0125, 0.15, 12), leather(), [0, -0.088, 0]); for (let i = 0; i < 6; i++) add(b, new THREE.TorusGeometry(0.0125, 0.0022, 6, 14), dark(), [0, -0.035 - i * 0.021, 0], [Math.PI / 2 + 0.25, 0, 0]); add(b, new THREE.IcosahedronGeometry(0.02, 1), gold(), [0, -0.172, 0]);
    add(b, ext([[-0.03, 0.2], [0.03, 0.2], [0.029, 0.58], [0, 0.69], [-0.029, 0.58]], 0.014, 0.004), leather()); add(b, ext([[-0.033, 0.19], [0.033, 0.19], [0.033, 0.225], [-0.033, 0.225]], 0.019, 0.003), gold());
    b.position.set(s * 0.2, 0.27, s * 0.018); b.rotation.z = s * 0.62 + Math.PI; b.scale.x = -1; g.add(b);
  }
  return g;
}
function banner(glow: THREE.Color) {
  const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: glow.clone().multiplyScalar(0.34), roughness: 0.85, side: THREE.DoubleSide }); add(g, new THREE.CylinderGeometry(0.011, 0.013, 1.15, 10), dark(), [0, 0.38, 0]); add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.4, 8), gold(), [0, 0.9, 0], [0, 0, Math.PI / 2]); add(g, new THREE.ConeGeometry(0.022, 0.1, 4), gold(), [0, 1.0, 0]);
  const p = new THREE.PlaneGeometry(0.35, 0.62, 14, 26), a = p.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), t = 0.5 - y / 0.62; a.setXYZ(i, x * (1 - t * 0.08), y - (y < -0.3 ? 0.07 * (1 - Math.abs(((x / 0.35 + 0.5) * 3) % 1 - 0.5) * 2) : 0), Math.sin(x * 21 + t * 2) * 0.014 * t - 0.03 * t * t); } p.computeVertexNormals(); add(g, p, cloth, [0, 0.585, -0.014]); g.rotation.x = -0.1; return g;
}
function wings(glow: THREE.Color) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x14141a, roughness: 0.34, metalness: 0.7 }), e = new THREE.MeshStandardMaterial({ color: 0x08080a, emissive: glow, emissiveIntensity: 1.5, roughness: 0.4 });
  for (const s of [-1, 1]) { add(g, taper([[s * 0.04, 0.02, 0], [s * 0.2, 0.2, -0.1], [s * 0.42, 0.3, -0.17], [s * 0.62, 0.24, -0.2]], 0.026, 26), m);
    for (let i = 0; i < 9; i++) { const u = i / 8, L = 0.3 + 0.34 * Math.sin(Math.PI * (0.22 + u * 0.66)), a = s * (0.16 + u * 0.95), x = s * (0.1 + u * 0.5), y = 0.1 + Math.sin(u * 2.3) * 0.19, z = -0.05 - u * 0.15 - (i % 2) * 0.008; const blade: [number, number][] = [[-0.02, 0], [0.02, 0], [0.031, -L * 0.55], [0.006, -L], [-0.022, -L * 0.6]]; add(g, ext(blade, 0.002, 0.003), m, [x, y, z], [0.16, 0, a]); add(g, ext([[-0.0026, -0.03], [0.0026, -0.03], [0.0012, -L * 0.82]], 0.008, 0.0005), e, [x, y, z], [0.16, 0, a]); } }
  return g;
}
function headphones(r: number, glow: THREE.Color) {
  const g = new THREE.Group(), shell = new THREE.MeshPhysicalMaterial({ color: 0x8f1c14, roughness: 0.3, clearcoat: 0.7 }), pad = dark(0.85), lit = new THREE.MeshStandardMaterial({ color: 0x120d0a, emissive: glow, emissiveIntensity: 1.8, roughness: 0.4 }), R = r * 1.13;
  add(g, new THREE.TorusGeometry(R, 0.0105, 10, 48, Math.PI * 0.94), shell, [0, 0, 0], [0, 0, Math.PI * 0.03], [1, 1.16, 1.9]); add(g, new THREE.TorusGeometry(R * 0.955, 0.0085, 8, 40, Math.PI * 0.5), pad, [0, 0, 0], [0, 0, Math.PI * 0.25], [1, 1.16, 1.9]);
  for (const s of [-1, 1]) { const y = -0.045, z = [0, 0, (s * Math.PI) / 2] as V; add(g, new THREE.CylinderGeometry(0.004, 0.004, 0.05, 10), steel(), [s * R, -0.008, 0]); add(g, new THREE.CylinderGeometry(0.046, 0.05, 0.026, 32), shell, [s * (R + 0.008), y, 0], z); add(g, new THREE.TorusGeometry(0.036, 0.0145, 12, 32), pad, [s * (R - 0.01), y, 0], [0, Math.PI / 2, 0]); add(g, new THREE.TorusGeometry(0.034, 0.0032, 8, 36), lit, [s * (R + 0.022), y, 0], [0, Math.PI / 2, 0]); add(g, new THREE.CylinderGeometry(0.018, 0.02, 0.008, 24), steel(), [s * (R + 0.023), y, 0], z); }
  return g;
}
function boombox(glow: THREE.Color) {
  const g = new THREE.Group(), body = new THREE.MeshPhysicalMaterial({ color: 0x1b1a1c, roughness: 0.42, clearcoat: 0.4 }), cone = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.8 }), lit = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, emissive: glow, emissiveIntensity: 1.6 }), m = steel(), r = (w: number, h: number) => { const a = 0.018; return [[-w / 2 + a, -h / 2], [w / 2 - a, -h / 2], [w / 2, -h / 2 + a], [w / 2, h / 2 - a], [w / 2 - a, h / 2], [-w / 2 + a, h / 2], [-w / 2, h / 2 - a], [-w / 2, -h / 2 + a]] as [number, number][]; };
  add(g, ext(r(0.56, 0.27), 0.09, 0.01), body); add(g, ext(r(0.53, 0.24), 0.004, 0.002), cone, [0, 0, -0.052]);
  for (const s of [-1, 1]) { add(g, new THREE.TorusGeometry(0.088, 0.008, 10, 44), m, [s * 0.165, -0.015, -0.06]); add(g, new THREE.ConeGeometry(0.08, 0.03, 40, 1, true), cone, [s * 0.165, -0.015, -0.052], [Math.PI / 2, 0, 0]); add(g, new THREE.SphereGeometry(0.03, 20, 12), m, [s * 0.165, -0.015, -0.05], [0, 0, 0], [1, 1, 0.5]); add(g, new THREE.TorusGeometry(0.1, 0.0028, 8, 48), lit, [s * 0.165, -0.015, -0.058]); add(g, new THREE.CylinderGeometry(0.007, 0.007, 0.09, 10), m, [s * 0.2, 0.17, 0]); add(g, ext([[-0.02, -0.5], [0.02, -0.5], [0.02, 0.28], [-0.02, 0.28]], 0.006, 0.002), leather(), [s * 0.13, 0.05, 0.06]); }
  add(g, new THREE.CapsuleGeometry(0.0115, 0.38, 6, 14), m, [0, 0.215, 0], [0, 0, Math.PI / 2]); add(g, ext(r(0.11, 0.075), 0.006, 0.003), m, [0, -0.045, -0.056]); for (const s of [-1, 1]) add(g, new THREE.TorusGeometry(0.014, 0.0035, 8, 20), dark(), [s * 0.026, -0.045, -0.064]); for (let i = 0; i < 9; i++) add(g, new THREE.BoxGeometry(0.008, 0.012 + 0.022 * Math.abs(Math.sin(i * 1.7)), 0.004), lit, [-0.044 + i * 0.011, 0.045, -0.06]); for (let i = 0; i < 5; i++) add(g, new THREE.BoxGeometry(0.026, 0.012, 0.02), m, [-0.07 + i * 0.035, 0.145, -0.01]);
  return g;
}
/** Build one piece and hang it. Returns the object so it can be taken off again. */
export function hangGear(model: THREE.Object3D, char: CharId, slot: 'head' | 'back', kind: number, power: number): THREE.Object3D | null {
  let body = null as THREE.SkinnedMesh | null; model.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !body) body = m; }); if (!body || !kind) return null;
  const sk = body.skeleton, i = sk.bones.findIndex((b) => (slot === 'head' ? /^head$/i : /^spine_03$/i).test(b.name)); if (i < 0) return null;
  const F = FIT[char], at = new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()), c = POWERS[power].c, glow = c ? new THREE.Color(...c) : new THREE.Color(...([[0.8, 0.5, 1], [0.4, 0.9, 1.3], [1.7, 0.5, 0.1], [0.2, 1.3, 0.8], [1.5, 0.12, 0.08], [0.35, 0.9, 1.9], [1.7, 0.3, 0.6], [0.7, 1.3, 1.8], [1.6, 1.2, 0.55], [1.9, 0.62, 0.12], [1.9, 0.3, 0.14]] as V[])[char]);
  let g: THREE.Group;
  if (slot === 'head') {
    const top = F.up; if (kind === 1) { g = crown(F.r); g.position.set(0, top - 0.035, F.fwd); g.rotation.x = -0.1; }
    else if (kind === 2) { g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x1a1712, emissive: glow, emissiveIntensity: 2.6, roughness: 0.3 }); add(g, new THREE.TorusGeometry(0.135, 0.0065, 10, 72), m, [0, 0, 0], [Math.PI / 2, 0, 0]); add(g, new THREE.TorusGeometry(0.153, 0.0035, 8, 72), gold(), [0, 0, 0], [Math.PI / 2, 0, 0]); g.position.set(0, top + 0.16, -0.045); g.rotation.x = -0.32; }
    else if (kind === 3) { g = horns(F.r); g.position.set(0, top - 0.03, F.fwd); } else if (kind === 5) { g = headphones(F.r, glow); g.position.set(0, top - 0.075, F.fwd); } else { g = shades(F.r); g.position.set(0, F.eye, F.fwd); }
  } else { g = kind === 1 ? swords() : kind === 2 ? banner(glow) : kind === 4 ? boombox(glow) : wings(glow); g.position.set(0, 0.02, -F.back - (kind === 4 ? 0.05 : 0)); if (kind === 4) g.rotation.z = 0.12; }
  g.position.add(at); const o = new THREE.Group(); o.add(g); o.matrixAutoUpdate = false; o.matrix.copy(sk.boneInverses[i]); sk.bones[i].add(o); return o;
}
