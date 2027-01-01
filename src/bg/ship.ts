// The flagship: a drowned galleon, thirty-four metres of it, built in code so it costs nothing to download. Bow is +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const L = 34, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Half width, deck height and keel depth at a point along the hull, 0 stern to 1 bow. */
const beam = (u: number) => 4.1 * (0.66 + 0.34 * smooth(0, 0.3, u)) * (1 - smooth(0.58, 1, u) ** 1.6) + 0.05, deck = (u: number) => 2.1 + 3.6 * smooth(0.34, 0.2, u) + 1.5 * smooth(0.78, 0.9, u) + 0.9 * (u - 0.5) ** 2 * 4, keel = (u: number) => -3.4 + 1.5 * smooth(0.16, 0, u) + 4.6 * smooth(0.78, 1, u) ** 2;
/** what a surface is, for the shader: planks, cloth, light, gold */
type Kind = 0 | 1 | 2 | 3;
function grid(nu: number, nv: number, f: (u: number, v: number) => [number, number, number]) {
  const p: number[] = [], i: number[] = []; for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) p.push(...f(a / nu, b / nv)); for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const q = a * (nv + 1) + b, r = q + nv + 1; i.push(q, r, q + 1, r, r + 1, q + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g;
}
export class GhostShip {
  readonly root = new THREE.Group(); private u = { uT: { value: 0 }, uFade: { value: 1 }, uGuns: { value: 0 }, uGlow: { value: 1 } }; last = -1;
  constructor() {
    const parts: THREE.BufferGeometry[] = [], M = new THREE.Matrix4(), put = (g: THREE.BufferGeometry, kind: Kind, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) => {
      const q = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); q.applyMatrix4(M.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s))); q.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count).fill(kind), 1)); parts.push(q);
    };
    const z = (u: number) => (u - 0.5) * L, side = (u: number, a: number): [number, number, number] => { const d = deck(u) + 0.9, k = keel(u), c = Math.cos(a * Math.PI * 0.5), s = Math.sin(a * Math.PI * 0.5), t = 1 - Math.abs(c) ** 0.72; return [beam(u) * Math.sign(s) * Math.abs(s) ** 0.55 * (1 - 0.14 * smooth(0.55, 1, t)), k + (d - k) * t, z(u) + 1.6 * smooth(0.8, 1, u) * t]; };
    put(grid(64, 28, (u, v) => side(u, v * 2 - 1)), 0); put(grid(60, 2, (u, v) => [beam(u) * 0.86 * (v * 2 - 1), deck(u), z(u) + 1.4 * smooth(0.8, 1, u)]), 0);
    put(grid(14, 14, (u, v) => { const q = side(0, v * 2 - 1); return [q[0], q[1] + (deck(0) + 0.9 - q[1]) * u, z(0)]; }), 0);
    // rails and wales, the gold that is left on her
    for (const [dy, w, kd] of [[0.95, 0.13, 3], [0.1, 0.09, 0], [-0.9, 0.12, 0], [-1.9, 0.1, 0]] as const) for (const s of [-1, 1]) { const c = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const u = i / 39, k = keel(u), d = deck(u) + 0.9, y = clamp((deck(u) + dy - k) / (d - k), 0.06, 1), a = Math.acos(clamp((1 - y) ** (1 / 0.72), 0, 1)) / (Math.PI / 2), q = side(u, s * a); return new THREE.Vector3(q[0] * 1.012, q[1], q[2]); })); put(new THREE.TubeGeometry(c, 70, w, 5), kd); }
    // gun ports in two rows, lit from inside, each with its barrel
    for (const s of [-1, 1]) for (const [row, n] of [[-0.35, 9], [-1.4, 8]] as const) for (let i = 0; i < n; i++) { const u = 0.2 + (i / (n - 1)) * 0.5 + (row < -1 ? 0.03 : 0), x = s * beam(u) * 0.985, y = 2.1 + row; put(new THREE.BoxGeometry(0.16, 0.62, 0.7), 2, [x, y, z(u)]); put(new THREE.CylinderGeometry(0.15, 0.2, 1, 10), 0, [x + s * 0.5, y, z(u)], [0, 0, Math.PI / 2]); put(new THREE.BoxGeometry(0.09, 0.64, 0.74), 0, [x + s * 0.24, y + 0.62, z(u)], [0, 0, s * 1.0]); }
    // stern gallery and lanterns
    for (let r = 0; r < 2; r++) for (let i = -2; i <= 2; i++) put(new THREE.BoxGeometry(0.62, 0.86, 0.12), 2, [i * 0.92, 2.6 + r * 1.75, z(0) - 0.05]); for (const x of [-2.3, 0, 2.3]) { put(new THREE.OctahedronGeometry(0.36, 1), 2, [x, 7.9 + (x ? 0 : 0.5), z(0) - 0.2]); put(new THREE.ConeGeometry(0.42, 0.4, 8), 3, [x, 8.45 + (x ? 0 : 0.5), z(0) - 0.2]); put(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6), 3, [x, 7.1, z(0) - 0.1]); }
    // masts, yards and what the sea left of the sails
    const mast = (u: number, h: number, lean: number, sails: number) => { const y0 = deck(u), zz = z(u); put(new THREE.CylinderGeometry(0.16, 0.38, h, 10), 0, [0, y0 + h / 2, zz - (lean * h) / 2], [-lean, 0, 0]); for (let i = 0; i < sails; i++) { const y = y0 + h * (0.3 + i * 0.245), w = 5.6 - i * 1.25, H = h * 0.225, zc = zz - lean * (y - y0) + 0.5; put(new THREE.CylinderGeometry(0.1, 0.1, w * 2.1, 8), 0, [0, y + H, zc], [0, 0, Math.PI / 2]);
      put(grid(18, 14, (a, b) => { const q = a * 2 - 1, belly = Math.sin(b * Math.PI) * (1 - q * q * 0.6) * 1.9; return [q * w * (0.9 + 0.12 * b), y + H * (1 - b) + 0.35 * (1 - q * q) * b * b, zc + 0.16 + belly]; }), 1); }
      put(new THREE.CylinderGeometry(0.75, 0.55, 0.6, 10, 1, true), 0, [0, y0 + h * 0.76, zz - lean * h * 0.76]); put(grid(14, 3, (a, b) => [0.05 + Math.sin(a * 7) * 0.24 * a, y0 + h + 0.9 - b * 1.1 * (1 - a * 0.75), zz - lean * h - a * 3.2]), 1);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = new THREE.Vector3(0, y0 + h * 0.78, zz - lean * h * 0.78), b = new THREE.Vector3(s * beam(u) * 0.95, deck(u) + 0.9, zz - 1.8 + i * 0.9), m = a.clone().add(b).multiplyScalar(0.5), d = b.clone().sub(a), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); put(new THREE.CylinderGeometry(0.03, 0.03, d.length(), 4), 0, [m.x, m.y, m.z], [e.x, e.y, e.z]); } };
    mast(0.24, 13, 0.1, 2); mast(0.5, 19, 0.05, 3); mast(0.74, 16, 0.02, 3);
    put(new THREE.CylinderGeometry(0.12, 0.34, 10, 10), 0, [0, 6.4, z(1) + 4.6], [1.15, 0, 0]);
    put(grid(12, 12, (a, b) => [0.04 + Math.sin(a * Math.PI) * b * 0.9, 5.2 + a * 9 * (1 - b) + b * 1.2, z(0.86) + 9.5 * (1 - a) * (1 - b * 0.9) + 1.0]), 1);
    // figurehead: a crowned skull with the lights on
    { const c: [number, number, number] = [0, 3.5, z(1) + 2.5]; put(new THREE.SphereGeometry(0.95, 24, 18), 3, c, [0, 0, 0], [0.86, 1, 1]); put(new THREE.BoxGeometry(0.95, 0.6, 0.9), 3, [0, c[1] - 0.95, c[2] + 0.3]); for (const s of [-1, 1]) put(new THREE.SphereGeometry(0.25, 12, 10), 2, [s * 0.36, c[1] + 0.06, c[2] + 0.76]); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; put(new THREE.ConeGeometry(0.2, 0.95, 4), 3, [Math.sin(a) * 0.68, c[1] + 1.15, c[2] + Math.cos(a) * 0.68]); } put(new THREE.ConeGeometry(0.55, 3.4, 5), 3, [0, 1.3, z(1) + 2.9], [1.5, 0, 0]); }
    const geo = mergeGeometries(parts)!; geo.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, transparent: true, vertexShader: `attribute float kind; uniform float uT; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vK;
      void main(){ vec3 p = position; vK = kind; if (kind > 0.5 && kind < 1.5) { p.z += sin(uT * 1.7 + p.x * 0.7 + p.y * 0.5) * 0.28; } vP = position; vec4 w = modelMatrix * vec4(p, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uT, uFade, uGuns, uGlow; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vK;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); } float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){ vec3 N = normalize(vN), V = normalize(vV); if (dot(N, V) < 0.0) N = -N; float q = n(vP * 0.9) * 0.6 + n(vP * 3.1) * 0.4, edge = q - uFade * 1.1; if (edge < 0.0) discard;
        float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.6), sun = 0.28 + 0.72 * clamp(dot(N, normalize(vec3(0.35, 0.8, -0.3))), 0.0, 1.0); vec3 c; float a = 1.0;
        if (vK < 0.5) { float pl = abs(fract(vP.y * 2.1 + n(vec3(vP.z * 0.3, vP.y, 1.0)) * 0.12) - 0.5) * 2.0, gr = n(vec3(vP.x * 2.0, vP.y * 9.0, vP.z * 0.8)); c = mix(vec3(0.02, 0.05, 0.062), vec3(0.1, 0.17, 0.18), gr) * sun * 1.7; c *= mix(0.16, 1.0, smoothstep(0.03, 0.2, pl)); float but = abs(fract(vP.z * 0.42 + floor(vP.y * 2.1) * 0.37) - 0.5) * 2.0; c *= mix(0.35, 1.0, smoothstep(0.0, 0.03, but)); c *= 0.6 + 0.8 * n(vP * vec3(0.5, 0.8, 0.5) + 20.0); float weed = smoothstep(0.55, 0.8, n(vP * 1.3 + 4.0)) * smoothstep(1.5, -2.5, vP.y); c = mix(c, vec3(0.02, 0.2, 0.2) * sun, weed); c += vec3(0.03, 0.55, 0.7) * smoothstep(0.72, 0.9, n(vec3(vP.x, vP.y * 1.4, vP.z * 0.5) * 1.1 + uT * 0.12)) * 0.22; }
        else if (vK < 1.5) { float hole = n(vec3(vP.xy * 0.9, vP.z * 0.3) + 9.0) * 0.65 + n(vP * 2.6) * 0.35; if (hole > 0.64) discard; float rim = smoothstep(0.55, 0.64, hole); c = mix(vec3(0.07, 0.15, 0.17), vec3(0.16, 0.3, 0.33), n(vP * vec3(0.7, 4.0, 0.7))) * sun * 1.3 + vec3(0.1, 1.3, 1.7) * rim; a = 0.86; }
        else if (vK < 2.5) { c = mix(vec3(0.2, 1.7, 2.2), vec3(4.0, 3.2, 1.8), uGuns) * (0.8 + 0.3 * sin(uT * 7.0 + vP.z * 3.0)) * (1.0 + uGuns * 1.6); }
        else { float w = n(vP * 3.0); c = mix(vec3(0.34, 0.2, 0.05), vec3(0.03, 0.14, 0.13), smoothstep(0.5, 0.75, w)) * (0.35 + sun) + vec3(1.0, 0.7, 0.3) * pow(clamp(dot(reflect(-V, N), normalize(vec3(0.35, 0.8, -0.3))), 0.0, 1.0), 14.0); }
        c += vec3(0.08, 0.85, 1.15) * fr * 0.6 * uGlow * step(vK, 1.5); c += vec3(0.5, 2.6, 3.4) * smoothstep(0.09, 0.0, edge) * step(0.004, uFade); gl_FragColor = vec4(c, a); }` });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; this.root.add(m); this.root.visible = false;
  }
  /** Where she is, which way the bow points, how far she is rolled over, and how much of her is there (0 none, 1 all). */
  sail(p: THREE.Vector3, to: THREE.Vector3, roll: number, here: number, t: number, guns = 0) { const r = this.root; r.position.copy(p); r.up.set(0, 1, 0); r.lookAt(p.clone().add(to)); r.rotateZ(roll); this.u.uFade.value = 1 - clamp(here, 0, 1); this.u.uT.value = t; this.u.uGuns.value = guns; r.visible = here > 0.01; this.last = performance.now(); }
  /** Out of sight again once nobody has steered her for a moment. */
  rest() { if (this.root.visible && performance.now() - this.last > 400) this.root.visible = false; }
}
