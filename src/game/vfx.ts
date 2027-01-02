// Combat effects. Everything is drawn from three pools: shaded sprites (dust, sparks, fire, shadow, shock rings),
// swept trails that follow real limbs, and solid debris that bounces. Ground cracks are projected decals.
// Colour comes from what is happening (dust, steel, flame, shadow, glass), not from a glow on every move.
import * as THREE from 'three';
import type { CharId } from './moves';
import type { Fighter } from './fighter';
import { clamp, lerp } from './anim';

const MAX = 1500, TRAILS = 14, SPIKES = 90, TPTS = 22, DEBRIS = 260, DECALS = 26;
export const enum K { Dust, Smoke, Spark, Star, Ring, Fire, Shadow, Glint, Bolt, Wave, Blood, Beam }
type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const sgn = () => Math.random() * 2 - 1;

interface P { k: K; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s0: number; s1: number; rot: number; vr: number; r: number; g: number; b: number; a: number; drag: number; grav: number; len: number; seed: number; delay: number; }

/** Repaint a fighter's effects in the power colour the player picked; null puts the original back. */
export function tintInk(char: CharId, c: readonly [number, number, number] | null) { INK0 ??= structuredClone(INK); INK[char].forEach((k, i) => { const o = INK0![char][i], m = Math.max(...o); for (let n = 0; n < 3; n++) k[n] = c ? c[n] * m * 0.62 : o[n]; }); }
let INK0: typeof INK | null = null;
/** Signature palette: [body, hot core]. Used sparingly on trails and special moves. */
export const INK: Record<CharId, [number, number, number][]> = [
  [[0.17, 0.07, 0.36], [0.62, 0.36, 1.25]], [[0.3, 0.55, 0.85], [1.1, 1.5, 2.1]], [[1.5, 0.42, 0.06], [3.2, 1.6, 0.4]], [[0.05, 0.42, 0.3], [0.5, 1.6, 1.15]], [[0.42, 0.012, 0.008], [1.5, 0.12, 0.05]], [[0.16, 0.4, 1.15], [0.8, 1.5, 3.1]],
  [[1.15, 0.14, 0.36], [2.9, 0.7, 1.25]], [[0.34, 0.66, 0.92], [1.3, 2.0, 2.6]], [[0.26, 0.1, 0.6], [2.7, 1.9, 0.85]], [[1.45, 0.34, 0.04], [3.4, 1.25, 0.24]], [[1.5, 0.14, 0.07], [3.0, 0.55, 0.3]], [[0.04, 0.62, 0.8], [0.55, 2.3, 2.9]], [[0.42, 0.13, 1.0], [1.55, 0.85, 3.1]],
  [[0.5, 0.36, 0.16], [2.7, 2.0, 1.0]], [[0.16, 0.13, 0.5], [0.95, 0.85, 2.6]], [[0.95, 0.05, 0.12], [2.3, 2.1, 2.7]],
  [[0.85, 0.08, 0.4], [3.0, 0.95, 1.9]], [[0.8, 0.27, 0.04], [3.1, 1.6, 0.55]],
  [[0.03, 0.62, 0.45], [0.7, 3.0, 2.3]], [[0.5, 0.03, 0.04], [2.7, 2.5, 2.4]], [[0.3, 0.1, 0.85], [2.3, 1.9, 3.4]],
  [[0.28, 0.55, 0.04], [1.9, 3.0, 0.5]], [[0.42, 0.04, 0.62], [3.0, 0.9, 3.6]], [[0.6, 0.5, 0.22], [3.0, 2.6, 1.0]],
  [[0.34, 0.05, 0.6], [2.6, 0.7, 3.5]], [[0.62, 0.36, 0.04], [3.3, 2.2, 0.5]], [[0.6, 0.36, 0.1], [2.5, 1.45, 0.42]], [[0.1, 0.42, 0.6], [1.2, 2.7, 3.5]], [[0.6, 0.03, 0.01], [3.7, 0.55, 0.2]], [[0.08, 0.24, 0.62], [0.9, 1.9, 3.7]], [[0.12, 0.42, 0.2], [1.3, 3.0, 1.5]], [[0.5, 0.26, 0.05], [3.0, 1.8, 0.6]],
  [[0.4, 0.06, 0.3], [2.2, 0.8, 2.9]], [[0.05, 0.05, 0.09], [1.25, 1.2, 1.9]], [[0.04, 0.34, 0.2], [0.45, 2.3, 1.3]], [[0.5, 0.18, 0.04], [3.0, 1.15, 0.25]], [[0.02, 0.34, 0.27], [0.3, 2.0, 1.5]], [[0.4, 0.34, 0.5], [1.5, 1.1, 1.9]],
];
/** SKULL BASH carries two dragons: the red one is in his palette, this is the other. */
/** What each Blastforge burns. Two colours for the ones with a fire in each hand. */
export const BURN: Partial<Record<CharId, [number, number, number][]>> = { 2: [[1, 1, 1]], 24: [[1.25, 0.16, 2.1], [1, 1, 1]], 25: [[2.1, 1.15, 0.12]], 26: [[1.9, 1.05, 0.2], [2, 0.72, 0.12]], 27: [[0.25, 1.25, 2.1], [1, 1, 1]], 28: [[2.1, 0.1, 0.03], [1, 1, 1]], 29: [[0.16, 0.7, 2.1]], 30: [[0.35, 1.7, 0.5], [0.2, 0.95, 1.7]], 31: [[1, 1, 1]] };
export const burn = (c: CharId): [number, number, number] => { const b = BURN[c] ?? BURN[2]!; return b[Math.floor(Math.random() * b.length)]; };
export const DRAKE: [number, number, number][] = [[2.1, 0.13, 0.05], [0.03, 1.3, 0.3]];

const VERT = /* glsl */`
  attribute vec4 aPos; attribute vec4 aDir; attribute vec4 aCol; attribute vec4 aInfo; // aPos: xyz,size  aDir: stretch dir xyz,rotation  aInfo: kind, age, seed, length
  varying vec2 vUv; varying vec4 vCol; varying vec4 vInfo;
  void main(){
    vUv = position.xy; vCol = aCol; vInfo = aInfo; vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0); float s = aPos.w; vCol.a *= smoothstep(0.25 + 0.35 * min(s, 1.6), 0.7 + 0.8 * min(s, 1.6), length(mv.xyz)); /* a burst right against the eyes thins out instead of blanking the view */ int k = int(aInfo.x + 0.5);
    if (k == 9) { // ground wave lies flat
      vec3 w = aPos.xyz + vec3(position.x, 0.0, -position.y) * s; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); return; }
    if (k == 4) { // ring faces its direction
      vec3 n = normalize(aDir.xyz + vec3(1e-4)); vec3 a = normalize(cross(n, abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), b = cross(n, a);
      gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + (a * position.x + b * position.y) * s, 1.0); return; }
    if (k == 11) { // a beam is a real line through the world, turned to face the eye, so it can run straight away from you
      vec3 d = normalize(aDir.xyz + vec3(1e-6)), w = aPos.xyz + d * position.y * aInfo.w, q = cross(d, normalize(cameraPosition - w)); float l = length(q); w += (l > 1e-3 ? q / l : vec3(0.0, 1.0, 0.0)) * position.x * s;
      vCol.a = aCol.a * smoothstep(0.15, 0.8, length(cameraPosition - w)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); return; }
    vec2 p = position.xy;
    if (aInfo.w > 0.001) { vec2 d = (viewMatrix * vec4(aDir.xyz, 0.0)).xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0); mv.xy += d * p.y * (s + aInfo.w * min(1.0, l)) + vec2(-d.y, d.x) * p.x * s; }
    else { float c = cos(aDir.w), n = sin(aDir.w); mv.xy += mat2(c, n, -n, c) * p * s; }
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */`
  uniform float uTime; uniform vec3 uLight; varying vec2 vUv; varying vec4 vCol; varying vec4 vInfo;
  float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ return n(p)*0.5 + n(p*2.03+7.1)*0.27 + n(p*4.1+3.7)*0.15 + n(p*8.3)*0.08; }
  void main(){
    int k = int(vInfo.x + 0.5); float age = vInfo.y, sd = vInfo.z * 57.0, r = length(vUv); vec3 c = vCol.rgb; float a = 0.0, add = 0.0;
    if (k <= 1) { // dust, smoke: noise that erodes, lit from above
      float f = fbm(vUv * 1.7 + sd + vec2(0.0, -age * 0.6)); float d = smoothstep(1.0, 0.25, r + (f - 0.5) * 0.9);
      a = smoothstep(age * 0.85, age * 0.85 + 0.35, d * (0.35 + f)) * vCol.a; float up = fbm(vUv * 1.7 + sd + vec2(0.0, -age * 0.6 + 0.14)) - f;
      c *= uLight * (0.72 + 0.35 * vUv.y - up * 2.4);
    } else if (k == 2) { float w = 1.0 - abs(vUv.x), l = 1.0 - abs(vUv.y); a = smoothstep(0.0, 0.7, w) * smoothstep(0.0, 0.5, l) * vCol.a; add = 1.0; c *= 1.0 + 1.8 * smoothstep(0.6, 1.0, w); }
    else if (k == 3) { // impact burst: uneven hard spikes, three frames of light
      float an = atan(vUv.y, vUv.x), seg = an * 2.55 + sd, id = floor(seg), fr = abs(fract(seg) - 0.5) * 2.0; float ln = 0.3 + 0.7 * pow(h(vec2(id, sd)), 1.6); float lim = ln * max(0.0, 1.0 - fr * (0.55 + r * 1.9 / ln)) * (0.6 + 0.5 * age) + 0.13 * (1.0 - age);
      float hole = smoothstep(age * 0.75 - 0.12, age * 0.75, r); a = smoothstep(lim, lim - 0.07, r) * hole * vCol.a; add = 0.75; c *= 1.0 + 1.4 * smoothstep(0.4, 0.0, r); }
    else if (k == 4 || k == 9) { float e = fbm(vec2(atan(vUv.y, vUv.x) * 2.6 + sd, r * 3.0 - age)); float w = mix(0.2, 0.035, age); float d = abs(r - 0.9 + w + (e - 0.5) * 0.1);
      a = smoothstep(w, w * 0.2, d) * smoothstep(age, age + 0.3, e + 0.25) * vCol.a; if (k == 9) { a *= 0.8; c *= uLight; } else add = 0.35; }
    else if (k == 5) { vec2 q = vUv * vec2(1.25, 0.95); float f = fbm(q * 2.1 + sd - vec2(0.0, uTime * 0.9 + age * 2.2)); float d = 1.0 - length(q * vec2(1.0, q.y > 0.0 ? 0.72 : 1.1)); float t = d * 1.15 + f * 0.95 - 0.55 - age * 0.95;
      a = smoothstep(0.0, 0.16, t) * vCol.a; c = mix(vec3(0.5, 0.03, 0.0), vec3(1.9, 0.4, 0.04), smoothstep(0.0, 0.32, t)); c = mix(c, vec3(2.9, 1.45, 0.42), smoothstep(0.32, 0.75, t)); if (min(vCol.r, min(vCol.g, vCol.b)) < 0.99) c = vCol.rgb * (0.1 + 0.5 * dot(c, vec3(0.42, 0.34, 0.1))) + vec3(0.16) * smoothstep(0.6, 1.0, t); add = 0.55; }
    else if (k == 6) { // living shadow: black, ragged, violet only where it tears
      float f = fbm(vUv * 2.4 + sd - vec2(0.0, age * 1.6)); float t = 1.0 - r + (f - 0.5) * 1.1 - age * 0.95; a = smoothstep(0.0, 0.07, t) * vCol.a; float rim = smoothstep(0.2, 0.02, t); c = mix(vec3(0.006, 0.004, 0.012), vCol.rgb, rim); add = rim * 0.55; }
    else if (k == 7) { vec2 q = abs(vUv); float d = q.x * 1.9 + q.y; a = step(d, 1.0) * vCol.a; float s = smoothstep(0.2, 0.9, sin(uTime * 14.0 + sd * 3.0 + vUv.y * 2.0)); c *= 0.35 + 2.0 * s; add = 0.5; }
    else if (k == 8) { float x = vUv.x + (n(vec2(vUv.y * 5.0 + sd, floor(uTime * 28.0) + sd)) - 0.5) * 0.9 * (1.0 - vUv.y * vUv.y); a = smoothstep(0.24, 0.0, abs(x)) * vCol.a; c *= 1.0 + 3.0 * smoothstep(0.1, 0.0, abs(x)); add = 1.0; }
    else if (k == 10) { // thick ink-dark blood: a wet bead that pulls into threads
      float f = n(vUv * 2.6 + sd); float t = 1.0 - r + (f - 0.5) * 0.85 - age * age * 0.9; a = smoothstep(0.0, 0.05, t) * vCol.a; float lit = smoothstep(0.62, 0.95, n(vUv * 1.7 + sd + 3.0) + vUv.y * 0.35);
      c = mix(vec3(0.045, 0.001, 0.002), vCol.rgb * 0.42, smoothstep(0.4, 0.0, t)) + vec3(0.55, 0.2, 0.16) * smoothstep(0.75, 1.0, lit) * smoothstep(0.2, 0.5, t); add = 0.0; }
    else if (k == 11) { float u = vUv.y * vInfo.w, f = fbm(vec2(vUv.x * 1.6, u * 2.2 - uTime * 26.0) + sd), x = abs(vUv.x) + (f - 0.5) * 0.5; float core = smoothstep(0.34, 0.1, x), halo = smoothstep(1.0, 0.1, x); a = clamp(core + halo * 0.6, 0.0, 1.0) * vCol.a; c = c * (0.35 + halo + core) + c * vec3(0.5, 0.9, 0.9) * core + min(1.0, max(c.r, max(c.g, c.b))) * 0.3 * core; add = 0.75; }
    if (a < 0.004) discard; gl_FragColor = vec4(c * a, a * (1.0 - add));
    #include <tonemapping_fragment>
  }`.replace('    #include <tonemapping_fragment>\n', '');

const TV = `attribute vec4 aC; attribute vec2 aUv; varying vec4 vC; varying vec2 vU; void main(){ vC = aC; vU = aUv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const TF = /* glsl */`varying vec4 vC; varying vec2 vU; uniform float uTime;
  float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  void main(){ float s = n(vec2(vU.x * 5.0, vU.y * 13.0)) * 0.6 + n(vec2(vU.x * 9.0 + 4.0, vU.y * 31.0)) * 0.4; // drawn-on speed lines, worn away toward the tail
    float edge = smoothstep(0.0, 0.1, vU.y) * smoothstep(1.0, 0.82, vU.y); float a = smoothstep(vU.x * 0.95, vU.x * 0.95 + 0.22, s + 0.12) * edge * (0.25 + 0.75 * vU.y) * vC.a; vec3 c = vC.rgb * (0.7 + 1.3 * smoothstep(0.7, 1.0, vU.y));
    if (a < 0.004) discard; gl_FragColor = vec4(c * a, a * 0.35); }`;

const DECAL_F = /* glsl */`uniform float uTime; varying vec2 vU; varying vec4 vD; // vD: age01, seed, kind, heat
  float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float cell(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 o = vec2(h(i + g), h(i + g + 17.3)); float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }
  void main(){ float r = length(vU), an = atan(vU.y, vU.x); vec2 q = vU + (n(vU * 3.0 + vD.y) - 0.5) * 0.25; float fade = 1.0 - smoothstep(0.72, 1.0, vD.x);
    float e = cell(vec2(an * 2.3 + vD.y, log(r + 0.06) * 2.4 + vD.y)); float w = 0.1 * (1.0 - r) + 0.008; float crack = smoothstep(w, w * 0.25, e) * smoothstep(1.0, 0.45, r + n(vU * 5.0 + vD.y) * 0.35);
    float pit = smoothstep(0.5, 0.0, r + (n(q * 6.0 + vD.y) - 0.5) * 0.3); float a = max(crack * 0.9, pit * 0.55) * fade; vec3 c = vec3(0.012, 0.011, 0.01);
    float hot = vD.w * (1.0 - smoothstep(0.0, 0.55, vD.x)); vec3 glow = vec3(2.6, 0.55, 0.05) * hot * crack * smoothstep(0.9, 0.1, r);
    if (a < 0.01) discard; gl_FragColor = vec4(c * a + glow, a); }`;

interface Trail { f: Fighter; a: string; b: string; ext: number; pts: { t: V; h: V; age: number }[]; live: number; col: number[]; }
interface Chunk { p: V; v: V; q: THREE.Quaternion; w: V; s: number; sx: number; sy: number; sz: number; t: number; life: number; r: number; g: number; b: number; rest: boolean; floor: number; }
interface Light { x: number; y: number; z: number; r: number; g: number; b: number; t: number; life: number; rad: number; }

export class VFX {
  readonly group = new THREE.Group();
  shake = 0; punch = 0;
  /** seconds left of the world turned inside out, and the colour it turns */
  neg = 0; negC: readonly number[] = [1, 1, 1];
  /** floor height under a point; the arena overrides it */
  floorAt: (x: number, z: number) => number = () => 0;
  dust: [number, number, number] = [0.42, 0.39, 0.35];
  stone: [number, number, number] = [0.085, 0.08, 0.075];
  private ps: P[] = [];
  private geo = new THREE.InstancedBufferGeometry(); private mat: THREE.ShaderMaterial;
  private aPos: THREE.InstancedBufferAttribute; private aDir: THREE.InstancedBufferAttribute; private aCol: THREE.InstancedBufferAttribute; private aInfo: THREE.InstancedBufferAttribute;
  private trails: Trail[] = []; private tGeo = new THREE.BufferGeometry(); private tPos = new Float32Array(TRAILS * (TPTS - 1) * 18); private tCol = new Float32Array(TRAILS * (TPTS - 1) * 24); private tUv = new Float32Array(TRAILS * (TPTS - 1) * 12); private tMat: THREE.ShaderMaterial;
  private spikes: { p: V; q: THREE.Quaternion; h: number; w: number; t: number; life: number; ice?: boolean; rock?: boolean }[] = []; private sMesh: THREE.InstancedMesh; private iMesh: THREE.InstancedMesh; private rMesh: THREE.InstancedMesh;
  private chunks: Chunk[] = []; private cMesh: THREE.InstancedMesh;
  private decals: { m: THREE.Mesh; t: number; life: number; a: THREE.BufferAttribute }[] = []; private dNext = 0; private dMat: THREE.ShaderMaterial;
  private lights: Light[] = [];
  private time = 0;

  constructor(readonly lite = false) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); this.geo.setIndex([0, 1, 2, 2, 1, 3]);
    const at = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = at(); this.aDir = at(); this.aCol = at(); this.aInfo = at();
    this.geo.setAttribute('aPos', this.aPos).setAttribute('aDir', this.aDir).setAttribute('aCol', this.aCol).setAttribute('aInfo', this.aInfo); this.geo.instanceCount = 0;
    const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const;
    this.mat = new THREE.ShaderMaterial({ ...blend, uniforms: { uTime: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } }, vertexShader: VERT, fragmentShader: FRAG });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; m.renderOrder = 22; this.group.add(m);
    const dyn = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.tGeo.setAttribute('position', dyn(this.tPos, 3)).setAttribute('aC', dyn(this.tCol, 4)).setAttribute('aUv', dyn(this.tUv, 2)); this.tGeo.setDrawRange(0, 0);
    this.tMat = new THREE.ShaderMaterial({ ...blend, uniforms: { uTime: { value: 0 } }, vertexShader: TV, fragmentShader: TF });
    const tm = new THREE.Mesh(this.tGeo, this.tMat); tm.frustumCulled = false; tm.renderOrder = 21; this.group.add(tm);
    // hardened blood: a crooked five-sided lance, base at the floor
    const sg = new THREE.CylinderGeometry(0, 1, 1.16, 6, 5).translate(0, 0.42, 0).toNonIndexed(), sp = sg.getAttribute('position');
    for (let i = 0; i < sp.count; i++) { const y = sp.getY(i), a = Math.atan2(sp.getZ(i), sp.getX(i)), r = Math.hypot(sp.getX(i), sp.getZ(i)) * (0.8 + 0.3 * Math.sin(a * 2 + y * 5)); sp.setXYZ(i, Math.cos(a + y * 0.7) * r + Math.sin(y * 4.2) * 0.22 * y, y, Math.sin(a + y * 0.7) * r + (Math.cos(y * 3.1) - 1) * 0.16 * y); } sg.computeVertexNormals();
    { const c = new Float32Array(sp.count * 3); for (let i = 0; i < sp.count; i++) { const y = clamp(sp.getY(i), 0, 1), k = 0.12 + 1.5 * y * y + 0.25 * Math.sin(i * 7.3); c.set([k, k * (0.5 + y * 0.5), k * (0.5 + y * 0.4)], i * 3); } sg.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    this.sMesh = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0x5c0405, roughness: 0.13, metalness: 0.25, vertexColors: true, emissive: 0x4a0402, emissiveIntensity: 0.22 }), SPIKES); this.iMesh = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0xd8f0fb, roughness: 0.05, metalness: 0.15, emissive: 0x2a6c90, emissiveIntensity: 0.2, transparent: true, opacity: 0.88, flatShading: true }), SPIKES); this.iMesh.count = 0; this.iMesh.frustumCulled = false; this.iMesh.castShadow = !this.lite; this.group.add(this.iMesh); this.sMesh.count = 0; this.sMesh.frustumCulled = false; this.sMesh.castShadow = !this.lite; this.group.add(this.sMesh);
    // a slab of floor with the melt still running in its cracks
    const rg = new THREE.BoxGeometry(1, 1, 0.46, 3, 4, 1).translate(0, 0.5, 0).toNonIndexed(), rp = rg.getAttribute('position');
    for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), h = Math.sin(x * 9.1 + y * 5.7 + z * 13) * 0.5 + Math.sin(x * 4.3 - y * 8.9) * 0.5; rp.setXYZ(i, x * (1 - y * 0.22) + h * 0.07, y > 0.9 ? y + h * 0.17 : y, z * (1 - y * 0.35) + h * 0.05); } rg.computeVertexNormals();
    const rm = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.92, flatShading: true }); rm.onBeforeCompile = (q) => {
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vL; float lh(vec3 p){ p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float ln(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(mix(lh(i), lh(i+vec3(1,0,0)), f.x), mix(lh(i+vec3(0,1,0)), lh(i+vec3(1,1,0)), f.x), f.y), mix(mix(lh(i+vec3(0,0,1)), lh(i+vec3(1,0,1)), f.x), mix(lh(i+vec3(0,1,1)), lh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float vein = smoothstep(0.075 - vL.y * 0.035, 0.0, abs(ln(vL * vec3(4.2, 3.4, 5.0) + 20.0) - 0.5)) + smoothstep(0.24, 0.0, vL.y) * ln(vL * 9.0 + 4.0);
        totalEmissiveRadiance += mix(vec3(1.3, 0.16, 0.01), vec3(3.0, 1.1, 0.2), clamp(vein - 0.35, 0.0, 1.0)) * clamp(vein, 0.0, 1.3);`); };
    this.rMesh = new THREE.InstancedMesh(rg, rm, 36); this.rMesh.count = 0; this.rMesh.frustumCulled = false; this.rMesh.castShadow = !this.lite; this.group.add(this.rMesh);
    // broken concrete, not cubes
    const cg = new THREE.IcosahedronGeometry(0.5, 0), cp = cg.getAttribute('position'); const seen = new Map<string, number>();
    for (let i = 0; i < cp.count; i++) { const k = `${cp.getX(i).toFixed(2)}${cp.getY(i).toFixed(2)}${cp.getZ(i).toFixed(2)}`; if (!seen.has(k)) seen.set(k, rnd(0.62, 1.15)); const s = seen.get(k)!; cp.setXYZ(i, cp.getX(i) * s, cp.getY(i) * s, cp.getZ(i) * s); } cg.computeVertexNormals();
    this.cMesh = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 }), DEBRIS); this.cMesh.count = 0; this.cMesh.frustumCulled = false; this.cMesh.castShadow = this.cMesh.receiveShadow = true;
    this.cMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS * 3), 3); this.group.add(this.cMesh);
    this.dMat = new THREE.ShaderMaterial({ ...blend, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uTime: { value: 0 } }, vertexShader: 'attribute vec4 aD; varying vec2 vU; varying vec4 vD; void main(){ vU = position.xz; vD = aD; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: DECAL_F });
    for (let i = 0; i < DECALS; i++) { const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), a = new THREE.BufferAttribute(new Float32Array(16), 4); g.setAttribute('aD', a); const d = new THREE.Mesh(g, this.dMat); d.visible = false; d.renderOrder = -5; this.group.add(d); this.decals.push({ m: d, t: 0, life: 1, a }); }
  }
  setLight(c: THREE.Color) { this.mat.uniforms.uLight.value.copy(c); }
  reset() { this.ps.length = 0; this.trails.length = 0; this.chunks.length = 0; this.spikes.length = 0; this.lights.length = 0; for (const d of this.decals) d.m.visible = false; this.shake = this.punch = 0; }

  // ------------------------------------------------------------------ primitives
  add(k: K, p: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, life: number, s0: number, s1: number, c: readonly number[], a = 1, o: Partial<P> = {}) {
    if (this.ps.length >= (this.lite ? MAX * 0.55 : MAX)) this.ps.shift();
    this.ps.push({ k, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, t: 0, life, s0, s1, rot: rnd(6.28), vr: sgn() * 0.8, r: c[0], g: c[1], b: c[2], a, drag: 2, grav: 0, len: 0, seed: Math.random(), delay: 0, ...o });
  }
  light(p: V, c: readonly number[], k: number, life: number, rad = 7) { this.lights.push({ x: p.x, y: p.y, z: p.z, r: c[0] * k, g: c[1] * k, b: c[2] * k, t: 0, life, rad }); if (this.lights.length > 4) this.lights.shift(); }
  puff(p: V, n: number, size: number, spread: number, up = 0.5, c: readonly number[] = this.dust, a = 0.55, life = 0.9) {
    if (this.lite) n = Math.ceil(n * 0.6);
    for (let i = 0; i < n; i++) { const an = rnd(6.28), s = rnd(0.4, 1) * spread; this.add(K.Dust, { x: p.x + Math.cos(an) * size * 0.3, y: p.y + rnd(0.05, 0.25), z: p.z + Math.sin(an) * size * 0.3 }, { x: Math.cos(an) * s, y: rnd(0.2, 1) * up, z: Math.sin(an) * s }, life * rnd(0.7, 1.3), size * rnd(0.3, 0.55), size * rnd(1, 1.6), c, a * rnd(0.6, 1), { drag: 3.2 }); }
  }
  sparks(p: V, d: V, n: number, speed: number, c: readonly number[], spread = 0.6, grav = 9) {
    if (this.lite) n = Math.ceil(n * 0.6);
    for (let i = 0; i < n; i++) { const s = speed * rnd(0.35, 1.1); this.add(K.Spark, p, { x: (d.x + sgn() * spread) * s, y: (d.y + sgn() * spread + 0.15) * s, z: (d.z + sgn() * spread) * s }, rnd(0.18, 0.5), rnd(0.008, 0.02), 0.004, c, 1, { grav, drag: 1.6, len: 0.035 }); }
  }
  ring(p: V, d: V, size: number, life: number, c: readonly number[], a = 0.7) { this.add(K.Ring, p, v3(), life, size * 0.2, size, c, a, { vx: d.x * 0.001, vy: d.y * 0.001, vz: d.z * 0.001, drag: 0, vr: 0 }); }
  wave(p: V, size: number, life = 0.45, c: readonly number[] = this.dust, a = 0.6) { this.add(K.Wave, { x: p.x, y: p.y + 0.04, z: p.z }, v3(), life, size * 0.25, size, c, a, { vr: 0 }); }
  crack(p: V, size: number, life = 9, heat = 0) {
    const d = this.decals[this.dNext]; this.dNext = (this.dNext + 1) % DECALS; d.m.visible = true; d.t = 0; d.life = life; d.m.position.set(p.x, this.floorAt(p.x, p.z) + 0.012 + Math.random() * 0.006, p.z); d.m.scale.set(size, 1, size); d.m.rotation.y = rnd(6.28);
    const s = rnd(40); for (let i = 0; i < 4; i++) d.a.setXYZW(i, 0, s, 0, heat); d.a.needsUpdate = true;
  }
  rubble(p: V, n: number, size: number, speed: number, c: readonly number[] = this.stone, dir: V | null = null, stay = 4) {
    if (this.lite) n = Math.ceil(n * 0.5);
    for (let i = 0; i < n; i++) { if (this.chunks.length >= DEBRIS) this.chunks.shift(); const an = rnd(6.28), s = speed * rnd(0.3, 1), k = rnd(0.75, 1.15);
      this.chunks.push({ p: v3(p.x + Math.cos(an) * 0.2, p.y + 0.1, p.z + Math.sin(an) * 0.2), v: v3(Math.cos(an) * s + (dir ? dir.x * speed : 0), rnd(0.5, 1.2) * speed, Math.sin(an) * s + (dir ? dir.z * speed : 0)), q: new THREE.Quaternion().random(), w: v3(sgn() * 9, sgn() * 9, sgn() * 9), s: size * rnd(0.35, 1.2), sx: rnd(0.6, 1.2), sy: rnd(0.4, 1), sz: rnd(0.6, 1.2), t: 0, life: stay * rnd(0.7, 1.3), r: c[0] * k, g: c[1] * k, b: c[2] * k, rest: false, floor: -99 }); }
  }
  /** Slabs of floor shoved up in a ring around a heavy landing. */
  crater(p: V, r: number, c: readonly number[] = this.stone, stay = 6) {
    const n = Math.round(9 + r * 4); for (let i = 0; i < n; i++) { if (this.chunks.length >= DEBRIS) this.chunks.shift(); const a = (i / n) * 6.283 + rnd(0.3), s = r * rnd(0.24, 0.42), k = rnd(0.8, 1.1), rr = r * rnd(0.85, 1.12);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(sgn() * 0.3, 0, rnd(0.45, 0.95))));
      const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr; this.chunks.push({ p: v3(x, this.floorAt(x, z) + s * 0.12, z), v: v3(), q, w: v3(), s, sx: 1.3, sy: 0.5, sz: 1.1, t: 0, life: stay * rnd(0.85, 1.15), r: c[0] * k, g: c[1] * k, b: c[2] * k, rest: true, floor: 0 }); }
  }
  bolt(a: V, b: V, w: number, life = 0.12, c: readonly number[] = INK[1][1]) { const m = a.clone().lerp(b, 0.5), d = b.clone().sub(a), l = d.length(); d.normalize(); this.add(K.Bolt, m, v3(), life, w, w * 0.7, c, 1, { vx: d.x * 1e-3, vy: d.y * 1e-3, vz: d.z * 1e-3, len: l / 2, drag: 0, vr: 0 }); }

  /** Sweep a trail behind a limb while it is moving fast; call each frame during the active part of a strike. */
  /** A real stroke of lightning: jagged, with branches that die in the air. */
  fork(a: V, b: V, w: number, life = 0.16, branch = 2, c: readonly number[] = INK[5][1]) {
    const d = b.clone().sub(a), L = d.length(); if (L < 0.05) return; const n = Math.max(2, Math.min(this.lite ? 6 : 11, Math.round(L * 1.3))), j = Math.min(0.62, 0.1 + L * 0.055); let p = a.clone();
    for (let i = 1; i <= n; i++) { const q = a.clone().addScaledVector(d, i / n); if (i < n) { q.x += sgn() * j; q.y += sgn() * j * 0.7; q.z += sgn() * j; } const over = q.clone().addScaledVector(q.clone().sub(p), 0.12); this.bolt(p, over, w, life * rnd(0.75, 1.2), c); if (branch > 0 && i < n && Math.random() < branch / n) this.fork(q, q.clone().add(v3(d.x / L + sgn() * 1.3, d.y / L + sgn() * 0.9, d.z / L + sgn() * 1.3).multiplyScalar(rnd(0.5, 0.5 + L * 0.16))), w * 0.5, life * 0.8, 0, c); p = q; }
  }
  swing(f: Fighter, limb: string, col: readonly number[] = [0.85, 0.82, 0.76, 0.5]) {
    let t = this.trails.find((x) => x.f === f && x.b === limb && x.live > 0);
    if (!t) { if (this.trails.length >= TRAILS) this.trails.shift(); const a = limb.replace('hand', 'lowerarm').replace('foot', 'calf'); t = { f, a, b: limb, ext: f.char === 3 && limb.startsWith('hand') ? 1.5 : f.char === 6 && limb === 'hand_r' ? (f.blade?.from != null ? 3.9 : 1.7) : 0.35, pts: [], live: 1, col: [...col] }; this.trails.push(t); }
    t.live = 2; const h = v3(), b = v3(); f.joint(t.a, h); f.joint(t.b, b); const tip = b.clone().add(b.clone().sub(h).multiplyScalar(t.ext)); h.lerp(b, 0.55);
    const last = t.pts[0]; if (last && last.t.distanceToSquared(tip) < 0.0004) return; t.pts.unshift({ t: tip, h, age: 0 }); if (t.pts.length > 9) t.pts.pop();
  }

  // ------------------------------------------------------------------ moments
  hit(p: V, d: V, char: CharId, w: number, o: { ground?: boolean } = {}) {
    // w: 0 jab .. 1 finisher .. 1.6 super
    const hot = w > 0.9; this.add(K.Star, p, v3(), 0.1 + w * 0.06, 0.18 + w * 0.32, 0.5 + w * 0.75, [2.6, 2.3, 1.8], 1, { vr: 0, drag: 0 });
    this.sparks(p, d, Math.round(5 + w * 16), 6 + w * 8, [2.4, 1.7, 0.9], 0.75);
    this.puff(p, Math.round(2 + w * 4), 0.24 + w * 0.32, 1.1 + w * 1.6, 0.4, [0.62, 0.6, 0.56], 0.3, 0.42);
    if (w > 0.6) this.ring(p, d, 0.8 + w * 1.1, 0.2, [1.2, 1.15, 1.05], 0.28);
    this.light(p, [1, 0.85, 0.62], 0.22 + w * 0.42, 0.12, 5);
    this.sign(p, d, char, w); this.shake = Math.min(1.7, this.shake + 0.13 + w * 0.42); this.punch = Math.min(1, this.punch + 0.12 + w * 0.3);
    if (hot && o.ground) { const g = v3(p.x, this.floorAt(p.x, p.z), p.z); this.puff(g, 8, 0.7, 4, 0.5); this.crack(g, 1.3); }
  }
  /** What makes a hit belong to its fighter. */
  sign(p: V, d: V, char: CharId, w: number) {
    const n = Math.round(3 + w * 7), c = INK[char];
    if (char === 0) for (let i = 0; i < n; i++) this.add(K.Shadow, p, { x: d.x * rnd(1, 5) + sgn() * 2, y: d.y * 2 + sgn() * 2 + 0.6, z: d.z * rnd(1, 5) + sgn() * 2 }, rnd(0.22, 0.5), 0.1, rnd(0.25, 0.3 + w * 0.4), c[1], 0.95, { drag: 4.5 });
    if (char === 1) for (let i = 0; i < 2 + w * 4; i++) this.bolt(p, p.clone().add(v3(d.x * 0.5 + sgn() * 0.8, sgn() * 0.8, d.z * 0.5 + sgn() * 0.8)), 0.05 + w * 0.03, rnd(0.06, 0.18));
    if (BURN[char]) { for (let i = 0; i < n; i++) this.add(K.Fire, p, { x: d.x * rnd(0.5, 3) + sgn() * 1.4, y: rnd(0.5, 2.4), z: d.z * rnd(0.5, 3) + sgn() * 1.4 }, rnd(0.25, 0.5), 0.14, 0.26 + w * 0.36, burn(char), 1, { drag: 3.5, vr: 0, rot: 0 }); this.sparks(p, d, Math.round(4 + w * 10), 5, char === 2 ? [3.4, 1.1, 0.2] : INK[char][1], 1, 5); }
    if (char === 3) for (let i = 0; i < n * 1.6; i++) this.add(K.Glint, p, { x: d.x * rnd(1, 6) + sgn() * 2.6, y: sgn() * 2.4 + 1.4, z: d.z * rnd(1, 6) + sgn() * 2.6 }, rnd(0.3, 0.8), rnd(0.03, 0.09), 0.015, c[1], 1, { grav: 8, drag: 0.8, vr: sgn() * 16 });
    if (char === 5) { for (let i = 0; i < 2 + w * 3; i++) this.fork(p, p.clone().add(v3(d.x * 0.6 + sgn(), sgn() * 0.9, d.z * 0.6 + sgn()).multiplyScalar(0.7 + w * 0.6)), 0.05 + w * 0.035, rnd(0.08, 0.2), w > 0.6 ? 1 : 0); this.sparks(p, d, Math.round(4 + w * 12), 7, c[1], 0.8); if (w > 0.6) this.light(p, [0.45, 0.68, 1], 1.4 * w, 0.16, 9); }
    if (char === 6) { this.sparks(p, d, Math.round(4 + w * 12), 9, [2.8, 2.3, 1.9], 0.5); for (let i = 0; i < 1 + w * 2; i++) { const a = rnd(6.28), s = v3(Math.cos(a) * 0.6, Math.sin(a) * 0.9, Math.sin(a) * 0.6).multiplyScalar(0.5 + w * 0.8); this.bolt(p.clone().sub(s), p.clone().add(s), 0.035 + w * 0.025, rnd(0.07, 0.14), c[1]); } }
    if (char === 7) { this.frost(p, d, Math.round(4 + w * 9), 3 + w * 4, 0.05 + w * 0.05); for (let i = 0; i < 1 + w * 2; i++) this.smoke(p, 0.28 + w * 0.3, [0.72, 0.86, 0.95], 0.2, 0.3); }
    if (char === 8) { for (let i = 0; i < n; i++) this.add(K.Shadow, p, { x: d.x * rnd(0.5, 3) + sgn() * 1.6, y: sgn() * 1.6, z: d.z * rnd(0.5, 3) + sgn() * 1.6 }, rnd(0.25, 0.5), 0.1, rnd(0.2, 0.26 + w * 0.36), c[0], 0.95, { drag: 4 }); this.motes(p, Math.round(3 + w * 12), 2.5 + w * 4); if (w > 0.6) this.ring(p, d, 1.2 + w * 1.5, 0.3, c[1], 0.7); }
    if (char === 9) { this.flame(p, d, 2.4 + w * 2, 0.2 + w * 0.26, Math.round(2 + w * 4)); this.lava(p, d, Math.round(4 + w * 12), 4 + w * 4); if (w > 0.6) this.smoke(p, 0.5 + w * 0.3, [0.12, 0.1, 0.09], 0.3, 1.4); }
    if (char === 10) { for (const k of [0, 1]) { const s = v3(sgn() * 0.3, 0.2, sgn() * 0.3).add(d).normalize(); this.flame(p, s, 2.6 + w * 3, 0.2 + w * 0.24, Math.round(1 + w * 3), DRAKE[k]); this.sparks(p, d, Math.round(3 + w * 7), 6 + w * 4, DRAKE[k], 0.9); } }
    if (char === 11) { this.sea(p, d, Math.round(10 + w * 22), 5 + w * 5, w > 0.7 ? 2 : 0); this.ring(p, d, 1.2 + w * 1.6, 0.24, INK[11][1], 0.7); }
    if (char === 13) { this.sparks(p, d, Math.round(5 + w * 16), 8 + w * 6, INK[13][1], 0.8); this.smoke(p, 0.3 + w * 0.3, [0.34, 0.34, 0.36], 0.18, 0.7); if (w > 0.6) this.ring(p, d, 0.8 + w, 0.18, INK[13][1], 0.5); }
    if (char === 18) { for (let i = 0; i < 2 + w * 3; i++) this.cut(p, 1 + w * 1.6, 0.012 + w * 0.008, rnd(0.1, 0.2), INK[18][1]); this.sparks(p, d, Math.round(4 + w * 10), 8 + w * 5, INK[18][1], 0.8); }
    if (char === 19) { this.cut(p, 1.1 + w * 1.8, 0.03 + w * 0.03, 0.1 + w * 0.05, INK[19][1]); this.sparks(p, d, Math.round(3 + w * 14), 10 + w * 8, [3, 2.6, 2.2], 0.8); if (w > 0.5) this.ring(p, d, 1 + w * 1.2, 0.16, INK[19][1], 0.5); }
    if (char === 20) { this.glassy(p, d, Math.round(3 + w * 10), 5 + w * 5); this.ring(p, d, 0.8 + w * 1.2, 0.2, INK[20][1], 0.5); }
    if (char === 21) { this.rubble(p, Math.round(2 + w * 6), 0.07 + w * 0.05, 5 + w * 5); this.ring(p, d, 0.9 + w * 1.8, 0.2, INK[21][1], 0.8); if (w > 0.5) this.infall(p, 1.2 + w, 6, INK[21][1]); }
    if (char === 22) { for (let i = 0; i < 1 + w * 3; i++) this.cut(p, 1.2 + w * 2, 0.02 + w * 0.02, rnd(0.1, 0.2), INK[22][1]); this.shade(p, d, 3 + w * 3, 0.4 + w * 0.3, Math.round(2 + w * 4), 0.5); }
    if (char === 23) { for (let i = 0; i < 2 + w * 2; i++) this.cut(p, 1 + w * 1.6, 0.014 + w * 0.01, rnd(0.08, 0.16), INK[23][1]); this.puff(p, Math.round(2 + w * 4), 0.3 + w * 0.2, 3 + w * 4, 0.6, [0.5, 0.48, 0.44], 0.3, 0.4); }
    if (char === 16) { this.gum(p, d, Math.round(3 + w * 9), 4 + w * 4); for (let i = 0; i < 1 + w * 2; i++) this.cut(p, 0.8 + w * 1.2, 0.02 + w * 0.015, rnd(0.08, 0.16), INK[16][1]); }
    if (char === 17) { this.sparks(p, d, Math.round(6 + w * 20), 9 + w * 8, INK[17][1], 1); this.smoke(p, 0.4 + w * 0.5, [0.2, 0.19, 0.18], 0.24, 0.9); if (w > 0.5) { this.flame(p, d, 6, 0.5 + w * 0.5, 2); this.ring(p, d, 1.2 + w * 1.4, 0.2, INK[17][1], 0.6); } }
    if (char === 14) { this.shade(p, d, 2 + w * 3, 0.3 + w * 0.45, Math.round(2 + w * 4)); for (let i = 0; i < 1 + w * 2; i++) this.cut(p, 0.9 + w * 1.6, 0.025 + w * 0.02, rnd(0.1, 0.2), INK[14][1]); }
    if (char === 15) { this.frost(p, d, Math.round(4 + w * 12), 3 + w * 4, 0.035 + w * 0.03); this.sparks(p, d, Math.round(2 + w * 5), 6, [2.6, 0.2, 0.3], 0.7); for (let i = 0; i < 1 + w * 2; i++) this.cut(p, 1.2 + w * 2, 0.012, rnd(0.15, 0.35), INK[15][1]); }
    if (char === 12) { for (let i = 0; i < 1 + w * 3; i++) this.cut(p, 1.1 + w * 2.2, 0.03 + w * 0.03, rnd(0.1, 0.24)); this.glow(p, d, Math.round(6 + w * 18), 5 + w * 5); if (w > 0.5) this.ring(p, d, 0.9 + w * 1.5, 0.26, INK[12][1], 0.55); }
    if (char === 4) { this.gore(p, d, 3.5 + w * 4, 0.1 + w * 0.09, Math.round(6 + w * 20)); this.sparks(p, d, Math.round(2 + w * 5), 5, [2.6, 0.5, 0.16], 0.9); }
  }
  /** One small breath of a fighter's element: what comes off a blade that is only being held. */
  wisp(p: V, char: CharId) {
    const c = INK[char], up = { x: sgn() * 0.25, y: rnd(0.25, 0.9), z: sgn() * 0.25 };
    if (BURN[char]) this.add(K.Fire, p, up, rnd(0.18, 0.34), 0.07, 0.11, burn(char), 0.9, { drag: 1.5, vr: 0, rot: 0 });
    else if (char === 0 || char === 8) { this.add(K.Shadow, p, up, rnd(0.2, 0.4), 0.05, 0.12, c[0], 0.9, { drag: 2 }); if (char === 8) this.add(K.Glint, p, up, rnd(0.4, 0.8), 0.025, 0.006, c[1], 1, { drag: 1 }); }
    else if (char === 9) { this.add(K.Fire, p, up, rnd(0.16, 0.3), 0.05, 0.09, [1, 1, 1], 0.9, { drag: 1.5, vr: 0, rot: 0 }); this.lava(p, v3(0, -1, 0), 1, 0.6); }
    else if (char === 10) this.add(K.Fire, p, up, rnd(0.18, 0.34), 0.06, 0.11, DRAKE[Math.random() < 0.5 ? 0 : 1], 0.9, { drag: 1.5, vr: 0, rot: 0 });
    else if (char === 4) this.add(K.Blood, p, { x: 0, y: -0.2, z: 0 }, rnd(0.3, 0.6), 0.035, 0.02, [0.5, 0.01, 0.015], 1, { grav: 7, drag: 0.3 });
    else if (char === 5 || char === 1) this.bolt(p, p.clone().add(v3(sgn(), sgn(), sgn()).multiplyScalar(0.2)), 0.018, rnd(0.05, 0.1), c[1]);
    else this.add(K.Glint, p, { x: up.x, y: char === 7 ? -0.3 : up.y * 0.5, z: up.z }, rnd(0.3, 0.7), 0.03, 0.008, c[1], 1, { drag: 1 });
  }
  /** Gobs of melted rock: bright, heavy, and they drop. */
  lava(p: V, d: V, n: number, speed: number) { if (this.lite) n = Math.ceil(n * 0.6); for (let i = 0; i < n; i++) { const s = speed * rnd(0.3, 1); this.add(K.Spark, p, { x: (d.x + sgn() * 0.5) * s, y: (d.y + sgn() * 0.4 + 0.25) * s, z: (d.z + sgn() * 0.5) * s }, rnd(0.35, 0.8), rnd(0.03, 0.075), 0.02, INK[9][1], 1, { grav: 15, drag: 0.7, len: 0.05 }); } }
  /** A straight solid beam from a to b. */
  beam(a: V, b: V, w: number, life: number, c: readonly number[]) { const m = a.clone().lerp(b, 0.5), d = b.clone().sub(a), l = d.length(); d.normalize(); this.add(K.Beam, m, v3(), life, w, w * 0.7, c, 1, { vx: d.x * 1e-3, vy: d.y * 1e-3, vz: d.z * 1e-3, len: l / 2, drag: 0, vr: 0 }); }
  /** A body of fire along a curve: fat at the front, thin at the tail. at(0) is the head. */
  serpent(at: (u: number) => V, n: number, w: number, c: readonly number[], life = 0.085) { if (this.lite) n = Math.ceil(n * 0.6); const dim = [c[0] * 0.24, c[1] * 0.24, c[2] * 0.24]; let a = at(0); for (let i = 1; i <= n; i++) { const u = i / n, b = at(u), over = b.clone().addScaledVector(b.clone().sub(a), 0.25); this.beam(a, over, w * (1 - u * 0.82), life, dim); if (i % 3 === 1 && Math.random() < 0.3) this.flame(a, v3(0, 1, 0), 0.8, w * 1.3 * (1 - u * 0.6), 1, c); a = b; } }
  /** Water: a spray of bright drops that arcs over and comes down, with mist behind it. */
  sea(p: V, d: V, n: number, speed: number, mist = 0) { if (this.lite) n = Math.ceil(n * 0.55); for (let i = 0; i < n; i++) { const s = speed * rnd(0.35, 1); this.add(K.Spark, p, { x: (d.x + sgn() * 0.45) * s, y: (d.y + sgn() * 0.3 + 0.2) * s, z: (d.z + sgn() * 0.45) * s }, rnd(0.45, 1), rnd(0.014, 0.04), 0.01, [0.34, 1.3, 1.6], 0.9, { grav: 13, drag: 0.5, len: 0.028 }); } for (let i = 0; i < mist; i++) this.smoke({ x: p.x + sgn() * 0.6, y: p.y + rnd(0.6), z: p.z + sgn() * 0.6 } as V, rnd(0.6, 1.3), [0.5, 0.78, 0.86], 0.2, rnd(0.5, 1.6)); }
  /** Moonlight: slow violet sparks that hang in the air instead of falling. */
  glow(p: V, d: V, n: number, speed: number, size = 1) { if (this.lite) n = Math.ceil(n * 0.55); for (let i = 0; i < n; i++) { const s = speed * rnd(0.2, 1); this.add(K.Spark, { x: p.x + sgn() * 0.12, y: p.y + sgn() * 0.12, z: p.z + sgn() * 0.12 }, { x: (d.x + sgn() * 0.6) * s, y: (d.y + sgn() * 0.5) * s, z: (d.z + sgn() * 0.6) * s }, rnd(0.5, 1.3), rnd(0.018, 0.05) * size, 0.01, INK[12][Math.random() < 0.5 ? 1 : 0], 1, { grav: -0.5, drag: 3.2, len: 0.02 }); } }
  /** A cut: a line of light through p, thin enough to miss. */
  cut(p: V, len: number, w = 0.05, life = 0.2, c: readonly number[] = INK[12][1]) { const a = rnd(6.28), e = sgn() * 0.9, q = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(len * 0.5); this.beam(p.clone().sub(q), p.clone().add(q), w, life, c); return q; }
  /** Heavy droplets thrown along d; they fall. */
  gore(p: V, d: V, speed: number, size: number, n = 1) { if (this.lite) n = Math.ceil(n * 0.6); for (let i = 0; i < n; i++) { const s = speed * rnd(0.3, 1.1); this.add(K.Blood, p, { x: (d.x + sgn() * 0.45) * s, y: (d.y + sgn() * 0.4 + 0.2) * s, z: (d.z + sgn() * 0.45) * s }, rnd(0.3, 0.65), size * rnd(0.2, 0.55), size * rnd(0.25, 0.7), INK[4][0], 1, { grav: 13, drag: 1.2, len: 0.03 }); } }
  /** Splinters of ice: cold glints that fall and chunks that stay a moment. */
  frost(p: V, d: V, n: number, speed: number, size = 0.08) { for (let i = 0; i < (this.lite ? n * 0.6 : n); i++) this.add(K.Glint, p, { x: d.x * speed * rnd(0.3, 1) + sgn() * speed * 0.6, y: d.y * speed + sgn() * speed * 0.5 + 1.6, z: d.z * speed * rnd(0.3, 1) + sgn() * speed * 0.6 }, rnd(0.35, 0.9), size * rnd(0.5, 1.3), size * 0.25, INK[7][i % 3 ? 1 : 0], 1, { grav: 10, drag: 0.9, vr: sgn() * 14 }); if (n > 7) this.rubble(p, Math.round(n * 0.35), size * 0.9, speed * 0.8, [0.5, 0.7, 0.84], null, 1.6); }
  /** Loose starlight that hangs instead of falling. */
  motes(p: V, n: number, speed: number, c: readonly number[] = INK[8][1]) { for (let i = 0; i < (this.lite ? n * 0.6 : n); i++) { const a = rnd(6.28), b = sgn(), q = Math.sqrt(1 - b * b), s = speed * rnd(0.3, 1); this.add(K.Glint, p, { x: Math.cos(a) * q * s, y: b * s, z: Math.sin(a) * q * s }, rnd(0.5, 1.2), rnd(0.02, 0.07), 0.008, c, 1, { grav: -0.4, drag: 2.6, vr: sgn() * 5 }); } }
  /** Light falling inward along a spiral, for anything with its own gravity. */
  infall(p: V, r: number, n = 1, c: readonly number[] = INK[8][1]) { for (let i = 0; i < n; i++) { const a = rnd(6.28), q = r * rnd(0.55, 1), y = sgn() * r * 0.16, life = rnd(0.28, 0.5), s = q / life; this.add(K.Spark, { x: p.x + Math.cos(a) * q, y: p.y + y, z: p.z + Math.sin(a) * q }, { x: -Math.cos(a) * s - Math.sin(a) * s * 0.7, y: -y / life, z: -Math.sin(a) * s + Math.cos(a) * s * 0.7 }, life, rnd(0.02, 0.04), 0.01, c, 1, { grav: 0, drag: 0, len: 0.06 }); } }
  /** A spear of ice pushed up through the floor. */
  icicle(p: V, h: number, lean: V, life = 0.9, delay = 0) { this.spike(p, h, lean, life, delay); this.spikes[this.spikes.length - 1].ice = true; }
  /** A cluster of them round a point. */
  spires(at: V, r: number, h: number, n: number, life = 1, spread = 0) { const k = this.spikes.length; this.thicket(at, r, h, n, life, spread); for (let i = Math.min(k, this.spikes.length - 1); i < this.spikes.length; i++) this.spikes[i].ice = true; if (k + n > SPIKES) for (const s of this.spikes.slice(-n)) s.ice = true; }
  /** A lance of hardened blood driven up out of the floor. */
  spike(p: V, h: number, lean: V, life = 0.75, delay = 0) {
    if (this.spikes.length >= SPIKES) this.spikes.shift(); const up = v3(lean.x, 1, lean.z).normalize();
    this.spikes.push({ p: p.clone(), q: new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), rnd(6.28))), h: h * rnd(0.85, 1.12), w: h * rnd(0.085, 0.13), t: -delay, life });
  }
  /** A slab of half-melted floor shoved up out of the ground. */
  slab(at: V, h: number, life = 1.4, delay = 0) { if (this.spikes.length >= SPIKES) this.spikes.shift(); const p = v3(at.x, Math.max(this.floorAt(at.x, at.z), at.y - 3) - 0.06, at.z); this.spikes.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(sgn() * 0.16, rnd(6.28), sgn() * 0.16)), h: h * rnd(0.85, 1.1), w: h * rnd(0.62, 0.8), t: -delay, life, rock: true }); }
  /** A thicket of lances around a point. */
  thicket(at: V, r: number, h: number, n: number, life = 0.8, spread = 0) { const p = v3(at.x, Math.max(this.floorAt(at.x, at.z), at.y - 3), at.z); this.spike(p, h * 1.15, v3(sgn() * 0.12, 0, sgn() * 0.12), life); for (let i = 1; i < n; i++) { const a = (i / (n - 1)) * 6.283 + rnd(0.5), q = r * rnd(0.55, 1); this.spike(v3(p.x + Math.cos(a) * q, p.y, p.z + Math.sin(a) * q), h * rnd(0.45, 0.85), v3(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45), life * rnd(0.8, 1.1), (q / Math.max(r, 0.1)) * spread); } }
  guard(p: V, d: V, w: number) { this.sparks(p, d.clone().negate(), Math.round(8 + w * 10), 7, [2.6, 2.1, 1.2], 0.8); this.ring(p, d, 0.75 + w * 0.5, 0.2, [1.2, 1.15, 1.05], 0.5); this.light(p, [1, 0.9, 0.7], 0.5, 0.1); this.shake = Math.min(1, this.shake + 0.1 + w * 0.12); }
  parry(p: V, d: V) { this.add(K.Star, p, v3(), 0.22, 0.4, 1.6, [2.6, 2.6, 2.5], 1, { vr: 0 }); this.ring(p, d, 2.2, 0.36, [2, 1.95, 1.8], 0.9); this.ring(p, d, 1.2, 0.24, [2, 1.95, 1.8], 0.9); this.sparks(p, d.clone().negate(), 26, 11, [2.8, 2.6, 2.1], 0.9); this.light(p, [1, 0.97, 0.9], 1.9, 0.24, 10); this.shake = Math.min(1.3, this.shake + 0.5); this.punch = 0.9; }
  step(p: V, w: number) { this.puff(p, Math.round(1 + w * 2), 0.2 + w * 0.2, 0.7 + w, 0.25, this.dust, 0.3, 0.5); }
  dash(p: V, d: V, char: CharId) { this.puff(p, 6, 0.42, 1.5, 0.3, this.dust, 0.5); const q = p.clone(); q.y += 0.9; this.ring(q, d, 1.1, 0.22, [0.9, 0.88, 0.84], 0.32); if (char === 0) this.sign(q, d.clone().negate(), 0, 0.7); if (char === 3) this.sign(q, d.clone().negate(), 3, 0.5); if (char === 4) this.gore(q, d.clone().negate(), 4, 0.16, 8); if (char === 7) this.frost(q, d.clone().negate(), 8, 3.5, 0.06); if (char === 9 || char === 10 || char >= 11) this.sign(q, d.clone().negate(), char, 0.4); if (char === 8) { this.sign(q, d.clone().negate(), 8, 0.5); this.infall(q, 1.4, 6); } if (char === 6) this.bolt(q, q.clone().addScaledVector(d, 2), 0.05, 0.14, INK[6][1]); if (char === 5) for (let i = 0; i < 3; i++) this.fork(q.clone().add(v3(0, sgn() * 0.7, 0)), q.clone().add(v3(d.x * 2.4, sgn() * 0.8, d.z * 2.4)), 0.07, 0.16, 1); }
  land(p: V, w: number) { this.puff(p, Math.round(3 + w * 6), 0.35 + w * 0.35, 1.6 + w * 2.6, 0.3); if (w > 0.5) { this.wave(p, 1.4 + w * 1.6, 0.35); this.shake = Math.min(1.2, this.shake + w * 0.3); } }
  slam(at: V, r: number, char: CharId, w = 1) {
    const p = v3(at.x, Math.min(at.y, Math.max(this.floorAt(at.x, at.z), at.y - 3)), at.z);
    this.crack(p, r * 1.35, 11, char === 2 ? 1 : 0); this.crater(p, r * 0.62); this.rubble(p, Math.round(12 + r * 7), 0.12 + r * 0.025, 5 + r); this.wave(p, r * 2, 0.5); this.wave(p, r * 1.2, 0.3, [0.7, 0.66, 0.6], 0.8);
    this.puff(p, Math.round(10 + r * 4), 0.6 + r * 0.2, 3.5 + r * 1.3, 1.6, this.dust, 0.62, 1.5); const q = p.clone(); q.y += 0.4; this.sign(q, v3(0, 1, 0), char, 1.6); this.light(q, INK[char][1], 0.5, 0.25, 8 + r * 2);
    if (char === 1) for (let i = 0; i < 9; i++) { const a = rnd(6.28); this.bolt(q, v3(p.x + Math.cos(a) * r, p.y + 0.05, p.z + Math.sin(a) * r), 0.09, rnd(0.1, 0.3)); }
    if (BURN[char]) for (let i = 0; i < 12 + r * 3; i++) { const a = rnd(6.28), s = rnd(r); this.add(K.Fire, { x: p.x + Math.cos(a) * s, y: p.y + 0.1, z: p.z + Math.sin(a) * s }, { x: Math.cos(a), y: rnd(1.5, 4), z: Math.sin(a) }, rnd(0.4, 0.8), 0.2, rnd(0.4, 0.9), burn(char), 1, { drag: 1.4, vr: 0, rot: 0, delay: rnd(0.1) }); }
    if (char === 5) { for (let i = 0; i < (this.lite ? 5 : 10); i++) { const a = (i / 10) * 6.283 + rnd(0.5); this.fork(q, v3(p.x + Math.cos(a) * r * 1.15, p.y + 0.06, p.z + Math.sin(a) * r * 1.15), 0.1, rnd(0.14, 0.34), 1); } this.fork(v3(p.x + sgn() * 2, p.y + 15, p.z + sgn() * 2), p, 0.42, 0.24, 4); this.light(v3(p.x, p.y + 2, p.z), [0.5, 0.72, 1], 3.2, 0.3, 14); }
    if (char === 6) { const a0 = rnd(6.28); for (let i = 0; i < 3; i++) { const a = a0 + i * 1.05, s = v3(Math.cos(a) * r, 0.06, Math.sin(a) * r); this.bolt(q.clone().sub(s), q.clone().add(s), 0.09, 0.22, INK[6][1]); } }
    if (char === 7) { this.spires(p, r * 0.85, 0.7 + r * 0.4, Math.round(6 + r * 3), 1.1, 0.07); this.wave(p, r * 1.7, 0.5, INK[7][1], 0.7); for (let i = 0; i < 6; i++) this.smoke(v3(p.x + sgn() * r, p.y + 0.2, p.z + sgn() * r), 0.6 + r * 0.15, [0.75, 0.88, 0.96], 0.3, 0.4); }
    if (char === 8) { this.wave(p, r * 2.4, 0.6, INK[8][1], 0.8); this.ring(q, v3(0, 1, 0), r * 1.8, 0.4, INK[8][1], 0.6); this.motes(q, 26, 4 + r); this.infall(q, r * 1.6, 14); }
    if (char === 9) { this.crack(p, r * 1.5, 11, 1); for (let i = 0; i < 10 + r * 3; i++) { const a = rnd(6.28), s = rnd(r); this.add(K.Fire, { x: p.x + Math.cos(a) * s, y: p.y + 0.1, z: p.z + Math.sin(a) * s }, { x: Math.cos(a), y: rnd(1.2, 3.4), z: Math.sin(a) }, rnd(0.4, 0.8), 0.2, rnd(0.35, 0.8), [1, 1, 1], 1, { drag: 1.4, vr: 0, rot: 0, delay: rnd(0.1) }); } this.lava(q, v3(0, 1, 0), 26, 6 + r); }
    if (char === 10) for (let i = 0; i < 16 + r * 4; i++) { const a = (i / (16 + r * 4)) * 12.57, s = r * (0.25 + 0.75 * ((i * 0.37) % 1)); this.add(K.Fire, { x: p.x + Math.cos(a) * s, y: p.y + 0.1, z: p.z + Math.sin(a) * s }, { x: -Math.sin(a) * 3, y: rnd(2, 5), z: Math.cos(a) * 3 }, rnd(0.4, 0.85), 0.22, rnd(0.45, 0.95), DRAKE[i % 2], 1, { drag: 1.4, vr: 0, rot: 0, delay: rnd(0.12) }); }
    if (char === 11) { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; this.sea(v3(p.x + Math.cos(a) * r * 0.7, p.y + 0.1, p.z + Math.sin(a) * r * 0.7), v3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35), 7, 8 + r, 1); } this.wave(p, r * 1.7, 0.5, INK[11][1], 0.9); }
    if (char === 13) { for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + rnd(0.3), q = v3(Math.cos(a), 0.5, Math.sin(a)); this.sparks(p, q, 4, 11, INK[13][1], 1); } this.smoke(v3(p.x, p.y + 0.4, p.z), r * 0.4, [0.3, 0.3, 0.32], 0.3, 1); }
    if (char === 18) { for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; this.beam(v3(p.x, p.y + 0.2, p.z), v3(p.x + Math.cos(a) * r * 1.3, p.y + 1.1, p.z + Math.sin(a) * r * 1.3), 0.012, 0.3, INK[18][1]); } this.wave(p, r * 1.4, 0.35, INK[18][1], 0.6); }
    if (char === 19) { this.smoke(v3(p.x, p.y + 0.3, p.z), r * 0.45, [0.14, 0.14, 0.15], 0.36, 1.3); this.wave(p, r * 1.4, 0.3, INK[19][1], 0.5); }
    if (char === 20) { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; this.glassy(v3(p.x + Math.cos(a) * r * 0.4, p.y + 0.3, p.z + Math.sin(a) * r * 0.4), v3(Math.cos(a), 0.8, Math.sin(a)), 3, 8); } this.wave(p, r * 1.6, 0.4, INK[20][1], 0.8); }
    if (char === 21) { this.rubble(p, this.lite ? 6 : 14, 0.13, 8); this.ring(v3(p.x, p.y + 0.2, p.z), v3(0, 1, 0), r * 2.4, 0.5, INK[21][1], 0.9); this.infall(v3(p.x, p.y + 0.8, p.z), r, 14, INK[21][1]); }
    if (char === 22) { this.shade(v3(p.x, p.y + 0.4, p.z), v3(0, 1, 0), 6, r * 0.5, this.lite ? 7 : 14, 0.8); for (let i = 0; i < 4; i++) this.cut(v3(p.x, p.y + 0.7, p.z), r * 1.8, 0.03, 0.2, INK[22][1]); this.wave(p, r * 1.5, 0.4, INK[22][1], 0.8); }
    if (char === 23) { for (let i = 0; i < 3; i++) this.ring(v3(p.x, p.y + 0.15 + i * 0.5, p.z), v3(0, 1, 0), r * (2.2 - i * 0.4), 0.28 + i * 0.07, INK[23][1], 0.6); this.puff(p, this.lite ? 5 : 11, r * 0.34, r * 3, 0.6, this.dust, 0.5, 0.7); }
    if (char === 16) { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; this.gum(v3(p.x + Math.cos(a) * r * 0.4, p.y + 0.3, p.z + Math.sin(a) * r * 0.4), v3(Math.cos(a), 0.7, Math.sin(a)), 3, 7); } this.wave(p, r * 1.5, 0.4, INK[16][1], 0.7); }
    if (char === 17) { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + rnd(0.3), q = v3(Math.cos(a), 0.5, Math.sin(a)); this.sparks(p, q, 4, 13, INK[17][1], 1.1); } this.smoke(v3(p.x, p.y + 0.4, p.z), r * 0.5, [0.16, 0.15, 0.14], 0.4, 1.4); }
    if (char === 14) { for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, q = v3(Math.cos(a), 0.25, Math.sin(a)); this.shade(v3(p.x + q.x * r * 0.5, p.y + 0.2, p.z + q.z * r * 0.5), q, 5, 0.6); } this.wave(p, r * 1.6, 0.45, INK[14][1], 0.7); }
    if (char === 15) { const n = 8, at = (i: number, k: number) => { const a = (i / n) * 6.283; return v3(p.x + Math.cos(a) * r * k, p.y + 0.05, p.z + Math.sin(a) * r * k); }; for (let i = 0; i < n; i++) { this.beam(v3(p.x, p.y + 0.05, p.z), at(i, 1.5), 0.025, 0.7, INK[15][1]); for (const k of [0.5, 1, 1.5]) this.beam(at(i, k), at(i + 1, k), 0.02, 0.7, INK[15][1]); } this.frost(v3(p.x, p.y + 0.3, p.z), v3(0, 1, 0), 16, 6, 0.06); }
    if (char === 12) { for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283 + rnd(0.3), e = v3(p.x + Math.cos(a) * r * rnd(1, 1.7), p.y + 0.06, p.z + Math.sin(a) * r * rnd(1, 1.7)); this.beam(v3(p.x, p.y + 0.06, p.z), e, 0.05, rnd(0.2, 0.5), INK[12][1]); this.glow(e, v3(0, 1, 0), 3, 4); } this.wave(p, r * 1.9, 0.6, INK[12][1], 0.9); }
    if (char === 4) this.thicket(p, r * 0.85, 0.7 + r * 0.42, Math.round(6 + r * 3), 0.95, 0.07);
    this.shake = Math.min(2, this.shake + 0.7 * w); this.punch = Math.min(1, this.punch + 0.4 * w);
  }
  /** A power pouring out of one body and into another. */
  drain(a: V, b: V, c: readonly number[], hot: readonly number[]) {
    const d = b.clone().sub(a), side = v3(-d.z, 0, d.x).normalize(); this.light(a, hot, 0.55, 0.5, 9); this.ring(b, v3(0, 1, 0), 1.9, 0.75, hot, 0.8);
    for (let i = 0, n = this.lite ? 22 : 46; i < n; i++) { const life = rnd(0.34, 0.85), bow = sgn() * rnd(0.4, 2.4), up = rnd(0.4, 2.6), p = { x: a.x + sgn() * 0.3, y: a.y + sgn() * 0.5, z: a.z + sgn() * 0.3 }; this.add(K.Spark, p, { x: (b.x - p.x) / life + side.x * bow, y: (b.y - p.y) / life + up, z: (b.z - p.z) / life + side.z * bow }, life, rnd(0.02, 0.05), 0.012, i % 3 ? c : hot, 1, { grav: (up * 2) / life, drag: 0, len: 0.07 }); }
  }
  burst(p: V, char: CharId) { const g = v3(p.x, this.floorAt(p.x, p.z), p.z), q = p.clone(); this.wave(g, 5, 0.55); this.puff(g, 16, 0.8, 6.5, 0.8); this.ring(q, v3(0, 1, 0), 3.4, 0.4, [1.4, 1.35, 1.25], 0.6); this.rubble(g, 14, 0.13, 6); this.crack(g, 2.1); this.sign(q, v3(0, 1, 0), char, 1.6); this.light(q, INK[char][1], 1.8, 0.45, 12); this.shake = Math.min(1.8, this.shake + 0.8); this.punch = 1; }
  /** Awakened body: slow, close to the skin. Call every frame. */
  aura(f: Fighter, dt: number) {
    const J = ['spine_03', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'Head', 'pelvis', 'calf_l', 'calf_r'], rate = (this.lite ? 14 : 30) * dt; if (Math.random() > rate) return;
    const p = f.joint(J[Math.floor(rnd(J.length))], v3()); p.x += sgn() * 0.12; p.z += sgn() * 0.12;
    if (f.char === 0) this.add(K.Shadow, p, { x: sgn() * 0.3, y: rnd(0.6, 1.5), z: sgn() * 0.3 }, rnd(0.4, 0.8), 0.08, rnd(0.16, 0.34), INK[0][1], 0.9, { drag: 0.6 });
    else if (f.char === 1) { if (Math.random() < 0.6) this.bolt(p, p.clone().add(v3(sgn() * 0.45, sgn() * 0.45, sgn() * 0.45)), 0.03, 0.08); }
    else if (f.char === 5) { this.fork(p, p.clone().add(v3(sgn() * 0.7, sgn() * 0.7, sgn() * 0.7)), 0.035, 0.1, 0); if (Math.random() < 0.25) this.fork(p, v3(p.x + sgn() * 0.9, this.floorAt(p.x, p.z) + 0.03, p.z + sgn() * 0.9), 0.05, 0.12, 1); }
    else if (f.char === 6) { if (Math.random() < 0.6) this.sparks(p, v3(0, 1, 0), 1, 2, INK[6][1], 0.5, -2); f.joint('hand_r', p); this.add(K.Glint, p, { x: sgn() * 0.4, y: rnd(0.4, 1.2), z: sgn() * 0.4 }, rnd(0.3, 0.6), 0.05, 0.01, INK[6][1], 1, { drag: 0.6 }); }
    else if (f.char === 7) { this.add(K.Smoke, p, { x: sgn() * 0.25, y: rnd(-0.5, 0.15), z: sgn() * 0.25 }, rnd(0.6, 1.1), 0.1, rnd(0.3, 0.55), [0.72, 0.87, 0.96], 0.28, { drag: 0.7 }); if (Math.random() < 0.4) this.add(K.Glint, p, { x: sgn() * 0.3, y: -0.2, z: sgn() * 0.3 }, rnd(0.5, 1), 0.035, 0.01, INK[7][1], 1, { grav: 1, drag: 0.8 }); }
    else if (f.char === 8) { this.add(K.Shadow, p, { x: sgn() * 0.25, y: rnd(0.2, 0.9), z: sgn() * 0.25 }, rnd(0.5, 0.9), 0.08, rnd(0.16, 0.34), INK[8][0], 0.9, { drag: 0.6 }); this.motes(p, 1, 0.7); if (Math.random() < 0.3) this.infall(f.joint('spine_03', v3()), 1.3, 2); }
    else if (BURN[f.char]) this.add(K.Fire, p, { x: sgn() * 0.3, y: rnd(1, 2.2), z: sgn() * 0.3 }, rnd(0.3, 0.6), 0.1, rnd(0.16, 0.3), burn(f.char), 0.9, { drag: 0.5, vr: 0, rot: 0 });
    else if (f.char === 11) { f.joint(J[Math.floor(rnd(J.length))], p); this.sea(p, v3(0, 0.5, 0), 1, 1.6); f.joint('spine_03', p); p.y += 0.35; this.add(K.Smoke, p, { x: sgn() * 0.4, y: rnd(0.3, 0.9), z: sgn() * 0.4 }, 0.9, 0.3, 0.8, [0.2, 0.62, 0.74], 0.13); }
    else if (f.char === 13) { f.joint('hand_r', p); if (Math.random() < 0.5) this.smoke(p, 0.16, [0.5, 0.5, 0.54], 0.16, 1); else this.sparks(p, v3(0, 1, 0), 1, 2, INK[13][1], 0.8); }
    else if (f.char === 21) { f.joint(Math.random() < 0.5 ? 'hand_l' : 'hand_r', p); this.infall(p, 0.6, 1, INK[21][1]); if (Math.random() < 0.06) this.add(K.Dust, v3(p.x + rnd(-0.6, 0.6), 0.1, p.z + rnd(-0.6, 0.6)), v3(0, 1.4, 0), 0.9, 0.05, 0.03, INK[21][1], 0.5); }
    else if (f.char === 22) { f.joint(Math.random() < 0.5 ? 'hand_r' : 'foot_l', p); this.shade(p, v3(0, 1, 0), 0.7, 0.3, 1, 0.6); }
    else if (f.char === 23) { f.joint(Math.random() < 0.5 ? 'lowerarm_l' : 'lowerarm_r', p); this.sparks(p, v3(0, 1, 0), 1, 1.2, INK[23][1], 0.5); }
    else if (f.char === 18) { f.joint('hand_l', p); this.sparks(p, v3(0, 1, 0), 1, 1.6, INK[18][1], 0.6); }
    else if (f.char === 19) { f.joint('hand_r', p); if (Math.random() < 0.4) this.smoke(p, 0.3, [0.16, 0.16, 0.17], 0.16, 1); }
    else if (f.char === 20) { f.joint(Math.random() < 0.5 ? 'hand_r' : 'lowerarm_r', p); this.glassy(p, v3(rnd(-0.5, 0.5), 0.6, rnd(-0.5, 0.5)), 1, 1.2, 0.05); }
    else if (f.char === 16) { f.joint('Head', p); this.gum(p, v3(rnd(-0.5, 0.5), 0.4, rnd(-0.5, 0.5)), 1, 1.4, 0.05); }
    else if (f.char === 17) { f.joint('hand_r', p); if (Math.random() < 0.6) this.smoke(p, 0.2, [0.3, 0.29, 0.28], 0.2, 1.2); else this.sparks(p, v3(0, 1, 0), 2, 3, INK[17][1], 0.9); }
    else if (f.char === 14) { f.joint(J[Math.floor(rnd(J.length))], p); this.shade(p, v3(0, 0.6, 0), 0.8, 0.42, 1, 1.4); }
    else if (f.char === 15) { f.joint(J[Math.floor(rnd(J.length))], p); this.frost(p, v3(0, 0.5, 0), 1, 0.8, 0.035); if (Math.random() < 0.1) this.cut(p, 1.3, 0.008, 0.4, INK[15][1]); }
    else if (f.char === 12) { f.joint(J[Math.floor(rnd(J.length))], p); this.glow(p, v3(0, 0.6, 0), 2, 1.4, 0.8); if (Math.random() < 0.08) { f.joint('hand_r', p); this.cut(p, 0.9, 0.012, 0.3); } }
    else if (f.char === 9) { f.joint('Head', p); p.y += 0.08; this.add(K.Fire, p, { x: sgn() * 0.3, y: rnd(0.9, 2), z: sgn() * 0.3 }, rnd(0.3, 0.6), 0.08, rnd(0.14, 0.26), [1, 1, 1], 0.9, { drag: 0.5, vr: 0, rot: 0 }); this.lava(f.joint(J[Math.floor(rnd(J.length))], v3()), v3(0, 0.2, 0), 1, 1); }
    else if (f.char === 10) { const g = Math.random() < 0.5 ? 1 : 0; f.joint(Math.random() < 0.55 ? (g ? 'hand_l' : 'hand_r') : g ? 'lowerarm_l' : 'upperarm_r', p); this.add(K.Fire, p, { x: sgn() * 0.3, y: rnd(0.9, 2.2), z: sgn() * 0.3 }, rnd(0.3, 0.6), 0.1, rnd(0.18, 0.34), DRAKE[g], 0.95, { drag: 0.5, vr: 0, rot: 0 }); }
    else if (f.char === 4) { this.add(K.Blood, p, { x: sgn() * 0.25, y: rnd(0.7, 1.6), z: sgn() * 0.25 }, rnd(0.35, 0.7), 0.05, rnd(0.07, 0.15), INK[4][0], 1, { drag: 0.5, len: 0.03 }); if (Math.random() < 0.4) this.sparks(p, v3(0, 1, 0), 1, 1.6, [2.4, 0.4, 0.12], 0.4, -2); }
    else this.add(K.Glint, p, { x: sgn() * 0.5, y: rnd(0.2, 1), z: sgn() * 0.5 }, rnd(0.6, 1.2), rnd(0.02, 0.06), 0.01, INK[3][1], 1, { drag: 0.6, vr: sgn() * 6 });
  }
  flame(p: V, d: V, speed: number, size: number, n = 1, c: readonly number[] = [1, 1, 1]) { for (let i = 0; i < n; i++) this.add(K.Fire, p, { x: d.x * speed + sgn() * speed * 0.14, y: d.y * speed + sgn() * speed * 0.1 + 0.4, z: d.z * speed + sgn() * speed * 0.14 }, rnd(0.3, 0.55), size * 0.3, size * rnd(0.8, 1.3), c, 1, { drag: 2, vr: 0, rot: 0 }); }
  shade(p: V, d: V, speed: number, size: number, n = 1, life = 1) { for (let i = 0; i < n; i++) this.add(K.Shadow, p, { x: d.x * speed + sgn(), y: d.y * speed + sgn(), z: d.z * speed + sgn() }, rnd(0.3, 0.6) * life, size * 0.45, size * rnd(0.8, 1.3), INK[0][1], 0.95, { drag: 3 }); }
  /** PAYBACK: one hit that turns the picture to a negative, with black arcs crawling out of it. */
  payback(p: THREE.Vector3, d: THREE.Vector3, char: CharId) {
    const C = INK[char]; this.neg = 0.3; this.negC = C[1]; this.hit(p, d, char, 1.2);
    for (let i = 0; i < (this.lite ? 5 : 10); i++) { const a = rnd(6.28), e = rnd(-0.6, 1), l = rnd(1.6, 4.2), q = v3(p.x + Math.cos(a) * l, Math.max(0.1, p.y + e * l * 0.6), p.z + Math.sin(a) * l); this.fork(p.clone(), q, 0.07, rnd(0.18, 0.42), 2, i % 3 ? C[1] : [3.4, 3.4, 3.4]); }
    this.shade(p, v3(0, 0.6, 0), 9, 0.9, this.lite ? 12 : 26, 0.7); for (let i = 0; i < 5; i++) this.cut(p, rnd(2.4, 5), 0.05, rnd(0.14, 0.3), C[1]);
    this.ring(p, d, 5, 0.3, C[1], 1); this.ring(p, d, 2.4, 0.5, [3, 3, 3], 0.9); this.light(p, C[1], 2.6, 0.3, 14); const g = v3(p.x, this.floorAt(p.x, p.z), p.z); this.crack(g, 2.6, 9); this.rubble(g, 10, 0.16, 9); this.wave(g, 8, 0.5, C[1], 0.8);
    this.shake = Math.max(this.shake, 1.1); this.punch = Math.max(this.punch, 1);
  }
  /** Mirror: bright slivers that tumble, catch the light and fall. */
  glassy(p: THREE.Vector3, d: THREE.Vector3, n: number, speed: number, size = 0.1) { for (let i = 0; i < n; i++) this.add(K.Glint, p, { x: d.x * speed * 0.7 + (Math.random() - 0.5) * speed, y: d.y * speed * 0.7 + Math.random() * speed * 0.6, z: d.z * speed * 0.7 + (Math.random() - 0.5) * speed }, 0.5 + Math.random() * 0.6, size * (0.6 + Math.random() * 0.9), size * 0.6, i % 3 ? [2.2, 2.3, 2.8] : INK[20][1], 1, { drag: 1.2, grav: 10, vr: 12 }); }
  /** Bubblegum: wet pink blobs that stretch, fall and stay where they land for a moment. */
  gum(p: THREE.Vector3, d: THREE.Vector3, n: number, speed: number, size = 0.09) { for (let i = 0; i < n; i++) this.add(K.Blood, p, { x: d.x * speed * 0.7 + (Math.random() - 0.5) * speed, y: d.y * speed * 0.7 + Math.random() * speed * 0.6, z: d.z * speed * 0.7 + (Math.random() - 0.5) * speed }, 0.5 + Math.random() * 0.5, size * (0.6 + Math.random() * 0.8), size * 0.5, [1.5, 0.28, 0.78], 1, { drag: 1.4, grav: 11, vr: 3 }); }
  smoke(p: V, size: number, c: readonly number[] = [0.12, 0.115, 0.11], a = 0.5, up = 1.2) { this.add(K.Smoke, p, { x: sgn() * 0.3, y: up, z: sgn() * 0.3 }, rnd(1, 1.9), size * 0.5, size * 1.6, c, a, { drag: 0.8 }); }

  // ------------------------------------------------------------------ frame
  /** Active lights for the renderer, strongest first. */
  get pointLights() { return this.lights.map((l) => { const k = (1 - l.t / l.life) ** 1.6; return { pos: [l.x, l.y, l.z] as [number, number, number], color: [l.r * k, l.g * k, l.b * k] as [number, number, number], radius: l.rad }; }); }
  update(dt: number) {
    this.time += dt; this.mat.uniforms.uTime.value = this.tMat.uniforms.uTime.value = this.time % 1000;
    this.neg = Math.max(0, this.neg - dt); this.shake *= Math.exp(-dt * 7.5); this.punch *= Math.exp(-dt * 8);
    for (let i = this.lights.length - 1; i >= 0; i--) if ((this.lights[i].t += dt) >= this.lights[i].life) this.lights.splice(i, 1);
    const { aPos, aDir, aCol, aInfo } = this; let n = 0, w = 0;
    for (const p of this.ps) {
      if (p.delay > 0) { p.delay -= dt; this.ps[w++] = p; continue; }
      p.t += dt; if (p.t >= p.life) continue; this.ps[w++] = p;
      const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.grav > 0) { const f = this.floorAt(p.x, p.z) + 0.02; if (p.y < f) { p.y = f; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; } }
      if (n >= MAX) continue; const u = p.t / p.life, e = 1 - (1 - u) ** 2.6, s = lerp(p.s0, p.s1, e), sp = Math.hypot(p.vx, p.vy, p.vz), k = p.k;
      const a = k === K.Spark || k === K.Glint ? 1 - u * u : k === K.Bolt ? (u < 0.5 || Math.random() < 0.5 ? 1 : 0.2) : 1;
      aPos.setXYZW(n, p.x, p.y, p.z, s); const il = sp > 1e-6 ? 1 / sp : 0; aDir.setXYZW(n, p.vx * il, p.vy * il, p.vz * il, p.rot);
      aCol.setXYZW(n, p.r, p.g, p.b, p.a * a); aInfo.setXYZW(n, k, u, p.seed, k === K.Bolt || k === K.Beam ? p.len : p.len * sp); n++;
    }
    this.ps.length = w; this.geo.instanceCount = n; for (const a of [aPos, aDir, aCol, aInfo]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.drawTrails(dt); this.drawChunks(dt); this.drawSpikes(dt);
    for (const d of this.decals) if (d.m.visible) { d.t += dt; if (d.t > d.life) { d.m.visible = false; continue; } for (let i = 0; i < 4; i++) d.a.setX(i, d.t / d.life); d.a.needsUpdate = true; }
  }
  private drawTrails(dt: number) {
    let o = 0; const P = this.tPos, C = this.tCol, U = this.tUv;
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i]; t.live--; for (const p of t.pts) p.age += dt; while (t.pts.length && t.pts[t.pts.length - 1].age > 0.15) t.pts.pop();
      if (!t.pts.length && t.live <= 0) { this.trails.splice(i, 1); continue; } if (t.pts.length < 2) continue;
      // smooth the sweep between recorded poses
      const m = Math.min(TPTS, (t.pts.length - 1) * 4 + 1), at = (f: number, k: 't' | 'h') => { const x = f * (t.pts.length - 1), j = Math.min(t.pts.length - 2, Math.floor(x)), u = x - j, g = (q: number) => t.pts[clamp(q, 0, t.pts.length - 1)][k]; const a = g(j - 1), b = g(j), c = g(j + 1), d = g(j + 2), u2 = u * u, u3 = u2 * u; const cr = (p: 'x' | 'y' | 'z') => 0.5 * (2 * b[p] + (c[p] - a[p]) * u + (2 * a[p] - 5 * b[p] + 4 * c[p] - d[p]) * u2 + (3 * b[p] - a[p] - 3 * c[p] + d[p]) * u3); return [cr('x'), cr('y'), cr('z')]; };
      let pt = at(0, 't'), ph = at(0, 'h');
      for (let j = 1; j < m && o < TRAILS * (TPTS - 1); j++) {
        const f0 = (j - 1) / (m - 1), f1 = j / (m - 1), qt = at(f1, 't'), qh = at(f1, 'h'), quad = [[pt, f0, 1], [ph, f0, 0], [qt, f1, 1], [qt, f1, 1], [ph, f0, 0], [qh, f1, 0]] as [number[], number, number][];
        quad.forEach(([q, u, v], k) => { P.set(q, o * 18 + k * 3); C.set([t.col[0], t.col[1], t.col[2], t.col[3]], o * 24 + k * 4); U.set([u, v], o * 12 + k * 2); }); pt = qt; ph = qh; o++;
      }
    }
    this.tGeo.setDrawRange(0, o * 6); if (o) for (const k of ['position', 'aC', 'aUv']) this.tGeo.getAttribute(k).needsUpdate = true;
  }
  private _m = new THREE.Matrix4(); private _s = v3(); private _dq = new THREE.Quaternion();
  private drawSpikes(dt: number) {
    let w = 0;
    let ic = 0, bl = 0, rk = 0; for (const s of this.spikes) { s.t += dt; if (s.t > s.life) { if (s.rock) this.rubble(v3(s.p.x, s.p.y + s.h * 0.2, s.p.z), 3, 0.12, 2.4); else if (s.ice) this.frost(v3(s.p.x, s.p.y + s.h * 0.45, s.p.z), v3(0, 0.3, 0), 4, 2.4, 0.07); else this.gore(v3(s.p.x, s.p.y + s.h * 0.45, s.p.z), v3(0, 0.3, 0), 2, 0.12, 2); continue; } const i = w++; this.spikes[i] = s;
      const u = clamp(s.t / 0.07, 0, 1), over = u < 1 ? u : 1 + 0.12 * Math.exp(-(s.t - 0.07) * 18), out = clamp((s.life - s.t) / 0.22, 0, 1), k = Math.max(0.001, over * (0.15 + 0.85 * out)); this._s.set(s.w * (0.4 + 0.6 * out), s.h * k, s.w * (0.4 + 0.6 * out)); if (s.rock) this._s.set(s.w, s.h * k, s.w); if (s.t <= 0) this._s.setScalar(0.0001); this._m.compose(s.p, s.q, this._s); if (s.rock) { if (rk < 36) this.rMesh.setMatrixAt(rk++, this._m); } else if (s.ice) this.iMesh.setMatrixAt(ic++, this._m); else this.sMesh.setMatrixAt(bl++, this._m); }
    this.spikes.length = w; this.sMesh.count = bl; this.iMesh.count = ic; this.rMesh.count = rk; if (rk) this.rMesh.instanceMatrix.needsUpdate = true; if (bl) this.sMesh.instanceMatrix.needsUpdate = true; if (ic) this.iMesh.instanceMatrix.needsUpdate = true;
  }
  private drawChunks(dt: number) {
    let w = 0; const col = this.cMesh.instanceColor!;
    for (const c of this.chunks) {
      c.t += dt; if (c.t > c.life) continue;
      if (!c.rest) { c.v.y -= 19 * dt; c.p.addScaledVector(c.v, dt); this._dq.set(c.w.x * dt * 0.5, c.w.y * dt * 0.5, c.w.z * dt * 0.5, 1).normalize(); c.q.premultiply(this._dq); const f = this.floorAt(c.p.x, c.p.z) + c.s * 0.22; if (c.p.y < f && c.v.y < 0) { c.p.y = f; if (c.v.y < -3 && Math.random() < 0.3) this.puff(c.p, 1, 0.16 + c.s * 0.3, 0.5, 0.2, this.dust, 0.35, 0.5); c.v.y *= -0.34; c.v.x *= 0.62; c.v.z *= 0.62; c.w.multiplyScalar(0.6); if (Math.abs(c.v.y) < 0.6) c.rest = true; } }
      const k = clamp((c.life - c.t) / 0.5, 0, 1) * clamp(c.t / 0.05, 0.2, 1); this._s.set(c.s * c.sx * k, c.s * c.sy * k, c.s * c.sz * k); this._m.compose(c.p, c.q, this._s); this.cMesh.setMatrixAt(w, this._m); col.setXYZ(w, c.r, c.g, c.b); this.chunks[w++] = c;
    }
    this.chunks.length = w; this.cMesh.count = w; if (w) { this.cMesh.instanceMatrix.needsUpdate = true; col.needsUpdate = true; }
  }
}
