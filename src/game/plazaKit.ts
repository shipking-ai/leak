// The ball, goals, punch machine, gates and drips. Rules live in plaza.ts; this only shows what they say.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GOAL, MACHINE } from './cityMap';
import { BALL_R, DRIPS, GATES, type Plaza, START } from '../plaza';

const tex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) => { const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d')!); const t = new THREE.CanvasTexture(e); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
/** A scuffed 32-panel ball: each point belongs to its nearest panel centre, and seams run where two are equally near. */
function leather() {
  const f = (1 + Math.sqrt(5)) / 2, V: THREE.Vector3[] = []; for (const s of [-1, 1]) for (const t of [-1, 1]) V.push(new THREE.Vector3(0, s, t * f), new THREE.Vector3(s, t * f, 0), new THREE.Vector3(t * f, 0, s)); V.forEach((v) => v.normalize());
  const F: THREE.Vector3[] = []; for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) if (V[a].dot(V[b]) > 0.4 && V[b].dot(V[c]) > 0.4 && V[a].dot(V[c]) > 0.4) F.push(V[a].clone().add(V[b]).add(V[c]).normalize());
  const W = 384, H = 192, p = new THREE.Vector3(); const paint = (bump: boolean) => tex(W, H, (c) => { const im = c.createImageData(W, H); let s = 5; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x / W) * Math.PI * 2, v = (y / H) * Math.PI; p.set(-Math.cos(u) * Math.sin(v), Math.cos(v), Math.sin(u) * Math.sin(v)); let d1 = 9, d2 = 9, five = false;
    for (let i = 0; i < 32; i++) { const q = i < 12, d = Math.acos(Math.min(1, p.dot(q ? V[i] : F[i - 12]))) + (q ? 0.055 : 0); if (d < d1) { d2 = d1; d1 = d; five = q; } else if (d < d2) d2 = d; }
    s = (s * 16807) % 2147483647; const n = s / 2147483647, seam = Math.min(1, (d2 - d1) / 0.035), dirt = 0.86 + 0.14 * Math.sin(x * 0.05 + Math.sin(y * 0.09) * 3) * n, k = bump ? 90 + 165 * seam : (five ? 34 : 214) * dirt * (0.45 + 0.55 * seam) + n * 10, o = (y * W + x) * 4; im.data[o] = k; im.data[o + 1] = bump ? k : k * 0.975; im.data[o + 2] = bump ? k : k * 0.92; im.data[o + 3] = 255; } c.putImageData(im, 0, 0); }, !bump);
  return new THREE.MeshStandardMaterial({ map: paint(false), bumpMap: paint(true), bumpScale: 1.2, roughness: 0.55 });
}
const beamMat = (c: THREE.Color) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: c }, uK: { value: 1 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 vU; uniform vec3 uC; uniform float uK, uT; void main(){ float h = pow(1.0 - vU.y, 2.4), s = 0.75 + 0.25 * sin(vU.x * 75.4 + uT * 2.0); gl_FragColor = vec4(uC * h * s * uK, 1.0); }' });

export class PlazaKit {
  readonly group = new THREE.Group(); private ball: THREE.Mesh; private axis = new THREE.Vector3(); private q = new THREE.Quaternion(); private drips: THREE.Group[] = [];
  private start: THREE.Mesh; private gate: THREE.Group; private beams: THREE.ShaderMaterial[] = []; private bag!: THREE.Group; private face!: THREE.CanvasTexture; private shown = ''; private nets: THREE.Mesh[] = []; private shake = [0, 0]; private bell!: THREE.MeshStandardMaterial; t = 0;
  constructor() {
    const G = this.group; G.visible = false; this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 36, 24), leather()); this.ball.castShadow = true; G.add(this.ball); this.goals(); this.machine();
    const amber = new THREE.Color(1.5, 0.62, 0.16), beam = (r: number, h: number) => { const m = beamMat(amber.clone()); this.beams.push(m); const e = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40, 1, true), m); e.position.y = h / 2; e.renderOrder = 4; return e; };
    const chalk = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.95, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -6, depthWrite: false }), ring = (r: number, w: number) => { const e = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 64).rotateX(-Math.PI / 2), chalk); e.position.y = 0.02; return e; };
    const s = new THREE.Group(); s.position.set(START.x, 0, START.z); s.add(ring(1.5, 0.09), ring(1.25, 0.03), (this.start = beam(1.5, 1.5))); // three chevrons point the way out
    for (let i = 0; i < 3; i++) { const g = new THREE.Shape([[-0.45, 0], [0, 0.34], [0.45, 0], [0.45, 0.16], [0, 0.5], [-0.45, 0.16]].map(([x, y]) => new THREE.Vector2(x, y))), e = new THREE.Mesh(new THREE.ShapeGeometry(g).rotateX(-Math.PI / 2), chalk); e.position.set(0, 0.021, 0.45 - i * 0.42); s.add(e); } G.add(s);
    this.gate = new THREE.Group(); this.gate.add(ring(2.6, 0.12), beam(2.6, 4.2)); this.gate.visible = false; G.add(this.gate);
    // a drip is a bead of something molten, hanging where it fell
    const pts: THREE.Vector2[] = []; for (let i = 0; i <= 24; i++) { const u = i / 24, a = u * Math.PI; pts.push(new THREE.Vector2(Math.sin(a) * 0.17 * (1 - u * 0.55) * (u > 0.75 ? 1 - (u - 0.75) * 1.6 : 1), -Math.cos(a) * 0.17 + u ** 3 * 0.2)); }
    const bead = new THREE.LatheGeometry(pts, 28), m = new THREE.MeshPhysicalMaterial({ color: 0x8c1408, emissive: new THREE.Color(1.5, 0.22, 0.05), emissiveIntensity: 0.55, roughness: 0.06, clearcoat: 1, metalness: 0.1 });
    const glow = new THREE.SpriteMaterial({ map: tex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,120,60,.8)'); g.addColorStop(0.35, 'rgba(255,70,30,.25)'); g.addColorStop(1, 'rgba(255,60,20,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    for (const [x, y, z] of DRIPS) { const g = new THREE.Group(), b = new THREE.Mesh(bead, m), sp = new THREE.Sprite(glow); sp.scale.setScalar(1.15); g.add(b, sp); g.position.set(x, y, z); G.add(g); this.drips.push(g); }
  }
  private goals() {
    const paint = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.42, metalness: 0.15 }), g = GOAL, grid = tex(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(0, 0, 64, 64); }); grid.wrapS = grid.wrapT = THREE.RepeatWrapping;
    for (const s of [-1, 1]) {
      const o = new THREE.Group(); o.position.set(s * g.x, 0, 0); o.scale.x = s;
      const pipe = (a: number[], b: number[], r = 0.05) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), l = p.distanceTo(q), e = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14), paint); e.position.copy(p).lerp(q, 0.5); e.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()); e.castShadow = true; o.add(e); };
      for (const z of [-g.half, g.half]) { pipe([0, 0, z], [0, g.h, z]); pipe([0, g.h, z], [g.deep * 0.45, g.h, z], 0.03); pipe([g.deep * 0.45, g.h, z], [g.deep, 0.03, z], 0.03); pipe([0, 0.03, z], [g.deep, 0.03, z], 0.03); } pipe([0, g.h, -g.half], [0, g.h, g.half]); pipe([g.deep, 0.03, -g.half], [g.deep, 0.03, g.half], 0.03);
      const P: number[] = [], U: number[] = [], I: number[] = [], sheet = (A: number[], B: number[], C: number[], D: number[], nu: number, nv: number) => { const k = P.length / 3, N = 8; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = i / N, v = j / N; for (let a = 0; a < 3; a++) P.push((A[a] * (1 - u) + B[a] * u) * (1 - v) + (D[a] * (1 - u) + C[a] * u) * v); U.push(u * nu, v * nv); } for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = k + i * (N + 1) + j; I.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); } };
      const b = g.deep * 0.45, h = g.h, w = g.half; sheet([g.deep, 0.03, -w], [g.deep, 0.03, w], [b, h, w], [b, h, -w], 26, 16); sheet([0, h, -w], [0, h, w], [b, h, w], [b, h, -w], 26, 4); for (const z of [-w, w]) sheet([0, 0.03, z], [g.deep, 0.03, z], [b, h, z], [0, h, z], 7, 16);
      const n = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); n.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); n.setIndex(I); n.computeVertexNormals(); n.userData.rest = new Float32Array(P);
      const net = new THREE.Mesh(n, new THREE.MeshStandardMaterial({ map: grid, color: s > 0 ? 0xffb49a : 0xa9c8ff, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false })); o.add(net); this.nets.push(net); this.group.add(o);
    }
  }
  private machine() {
    const o = new THREE.Group(); o.position.set(MACHINE.x, 0, MACHINE.z); this.group.add(o);
    const red = new THREE.MeshPhysicalMaterial({ color: 0x8f1c14, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3, metalness: 0.2 }), black = new THREE.MeshStandardMaterial({ color: 0x16130f, roughness: 0.6, metalness: 0.3 }), steel = new THREE.MeshStandardMaterial({ color: 0x9a9c9e, roughness: 0.28, metalness: 1 }), hide = new THREE.MeshPhysicalMaterial({ color: 0x5a1a10, roughness: 0.5, clearcoat: 0.35 });
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, to: THREE.Object3D = o) => { const e = new THREE.Mesh(g, m); e.position.set(x, y, z); e.rotation.x = rx; e.castShadow = true; e.receiveShadow = true; to.add(e); return e; }, box = (w: number, h: number, d: number, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, r);
    put(box(1.04, 0.14, 1.05, 0.05), black, 0, 0.07, 0); put(box(0.9, 0.05, 0.5, 0.02), steel, 0, 0.155, 0.22); for (let i = 0; i < 6; i++) put(box(0.8, 0.014, 0.022, 0.006), black, 0, 0.186, 0.06 + i * 0.07);
    put(box(0.94, 1.62, 0.34, 0.06), red, 0, 0.94, -0.26); put(box(0.7, 0.78, 0.05, 0.02), black, 0, 0.66, -0.085); for (const x of [-0.41, 0.41]) { put(box(0.07, 2.1, 0.44, 0.03), steel, x, 1.19, -0.24); for (const y of [0.4, 0.9, 1.4]) put(new THREE.SphereGeometry(0.014, 10, 8), steel, x, y, -0.015); }
    put(box(1.0, 0.66, 0.5, 0.07), red, 0, 2.02, -0.18); put(box(0.88, 0.52, 0.03, 0.015), black, 0, 2.03, 0.072, 0); put(box(0.22, 0.14, 0.05, 0.01), steel, 0.26, 0.42, -0.06); put(box(0.07, 0.008, 0.01, 0.002), black, 0.26, 0.44, -0.033);
    this.face = tex(512, 288, () => {}); const e = put(new THREE.PlaneGeometry(0.82, 0.46), new THREE.MeshBasicMaterial({ map: this.face, color: new THREE.Color(1.5, 1.5, 1.5) }), 0, 2.03, 0.089); e.castShadow = false;
    this.bell = new THREE.MeshStandardMaterial({ color: 0x3a1206, emissive: new THREE.Color(2.2, 0.5, 0.12), emissiveIntensity: 0.25, roughness: 0.3 }); for (let i = 0; i < 9; i++) put(new THREE.SphereGeometry(0.021, 12, 8), this.bell, -0.4 + i * 0.1, 2.33, 0.075);
    // the bag hangs from an arm and swings back into the cabinet
    put(box(0.12, 0.08, 0.62, 0.02), steel, 0, 1.66, 0.12); this.bag = new THREE.Group(); this.bag.position.set(0, 1.63, 0.34); o.add(this.bag); put(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 12), steel, 0, -0.06, 0, 0, this.bag); put(new THREE.SphereGeometry(0.032, 14, 10), steel, 0, 0, 0, 0, this.bag);
    const pts = [[0.02, 0], [0.07, -0.02], [0.115, -0.09], [0.145, -0.2], [0.14, -0.3], [0.1, -0.385], [0.04, -0.425], [0, -0.43]].map(([x, y]) => new THREE.Vector2(x, y)); put(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(28), 32), hide, 0, -0.11, 0, 0, this.bag); for (let i = 0; i < 6; i++) { const c = new THREE.CatmullRomCurve3(pts.slice(1, 7).map((p) => new THREE.Vector3(Math.sin(i * 1.047) * (p.x + 0.001), p.y, Math.cos(i * 1.047) * (p.x + 0.001)))); put(new THREE.TubeGeometry(c, 20, 0.0035, 5), black, 0, -0.11, 0, 0, this.bag); }
  }
  private print(big: string, small: string, fill: number) {
    const k = big + small + Math.round(fill * 60); if (k === this.shown) return; this.shown = k; const c = (this.face.image as HTMLCanvasElement).getContext('2d')!; c.fillStyle = '#160804'; c.fillRect(0, 0, 512, 288); c.textAlign = 'center'; c.fillStyle = '#ff7a3c'; c.font = '900 168px "Barlow Condensed", Impact, sans-serif'; c.fillText(big, 256, 168); c.fillStyle = '#d9a184'; c.font = '700 38px "Barlow Condensed", sans-serif'; c.fillText(small, 256, 220);
    for (let i = 0; i < 24; i++) { c.fillStyle = i / 24 < fill ? (i > 19 ? '#ffe08a' : '#ff5a2a') : '#3a1409'; c.fillRect(28 + i * 19.2, 244, 14, 24); } c.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 0; y < 288; y += 4) c.fillRect(0, y, 512, 1.5); this.face.needsUpdate = true;
  }
  net(x: number, w: number) { this.shake[x > 0 ? 1 : 0] = Math.max(0.5, w); }
  update(p: Plaza, dt: number) {
    if (!this.group.visible) return; this.t += dt; const t = this.t, b = p.ball, v = Math.hypot(b.vx, b.vz); this.ball.position.set(b.x, b.y, b.z); if (v > 0.05) { this.axis.set(b.vz / v, 0, -b.vx / v); this.ball.quaternion.premultiply(this.q.setFromAxisAngle(this.axis, (v * dt) / BALL_R)); }
    for (const m of this.beams) m.uniforms.uT.value = t; this.beams[0].uniforms.uK.value = p.run ? 0 : 0.5 + 0.2 * Math.sin(t * 2.4); this.start.visible = !p.run;
    const g = p.run ? GATES[p.run.gate] : null; this.gate.visible = !!g; if (g) this.gate.position.set(g[0], 0, g[1]);
    this.drips.forEach((d, i) => { const gone = p.save.drips.includes(i); if (d.visible === gone) d.visible = !gone; if (!gone) { d.position.y = DRIPS[i][1] + Math.sin(t * 1.7 + i * 2) * 0.07; const s = 1 + Math.sin(t * 3.1 + i) * 0.05; d.children[0].scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); } });
    this.nets.forEach((n, i) => { if (this.shake[i] <= 0) return; this.shake[i] = Math.max(0, this.shake[i] - dt * 1.1); const a = n.geometry.attributes.position as THREE.BufferAttribute, r = n.geometry.userData.rest as Float32Array, k = this.shake[i]; for (let j = 0; j < a.count; j++) { const x = r[j * 3], y = r[j * 3 + 1], z = r[j * 3 + 2], free = Math.sin(Math.min(1, x / GOAL.deep) * Math.PI * 0.5) * (1 - Math.abs(z) / GOAL.half) * Math.sin((Math.min(y, GOAL.h) / GOAL.h) * Math.PI); a.setX(j, x + free * k * 0.34 * Math.sin(t * 17 - y * 3)); } a.needsUpdate = true; });
    const q = p.punch; let swing = Math.sin(t * 1.3) * 0.03; if (q?.phase === 'hit') { const f = Math.min(1, q.t / 1.15), e = 1 - (1 - f) ** 3, n = Math.round(q.score * e), top = q.score >= 950 && q.t > 1.15; swing = -(0.35 + q.score / 800) * Math.exp(-q.t * 2.6) * Math.cos(q.t * 11); this.print(String(n).padStart(3, '0'), top ? 'Off the top' : q.t > 1.15 && q.score >= p.save.punch ? 'New best' : 'out of 999', n / 999); this.bell.emissiveIntensity = top ? 1 + Math.sin(t * 24) : 0.25 + (n / 999) * 0.7; }
    else { this.print(p.save.punch ? String(p.save.punch).padStart(3, '0') : '---', q ? 'Hit it now' : p.save.punch ? 'Your best' : 'Hit the bag', p.save.punch / 999); this.bell.emissiveIntensity = 0.3 + 0.15 * Math.sin(t * 2); } this.bag.rotation.x = swing;
  }
}
