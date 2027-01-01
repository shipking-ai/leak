// Rain that reads at any resolution: camera-facing streaks at least a pixel and a half wide, rings and crowns where
// drops land, and one shared wetness value that darkens and polishes every scanned surface (see surface() in bg/roof.ts).
import * as THREE from 'three';
import { HALF, LOW } from '../bg/map';

/** Shared by all wet materials: how wet the ground is (0..1) and the clock that moves the ripples. */
export const WET = { value: 0 }, RAIN_TIME = { value: 0 };
export type Ground = 'flat' | 'roof' | 'train' | 'none';

/** Ripple rings as a normal offset. Needs gh() from surface(). */
export const RIPPLES = /* glsl */`
  vec2 ripples(vec2 p){ vec2 n = vec2(0.0); for (int i = 0; i < 2; i++) { vec2 q = p * (i == 0 ? 6.1 : 9.3) + float(i) * 17.3, c = floor(q); float h = gh(c), t = uRainT * (0.9 + h * 0.5) + h * 7.0, k = fract(t); vec2 o = vec2(gh(c + floor(t)), gh(c.yx + floor(t) + 5.0)) * 0.5 + 0.25, d = fract(q) - o; float r = length(d) + 1e-4, w = r - k * 0.42; n += d / r * sin(w * 62.0) * exp(-abs(w) * 26.0) * (1.0 - k) * smoothstep(0.5, 0.3, max(abs(fract(q.x) - 0.5), abs(fract(q.y) - 0.5))); } return n; }`;

const DROP_V = /* glsl */`
  attribute vec4 aDrop; uniform float uTime, uPx, uRoof; varying float vA; varying float vU;
  void main(){
    float speed = 17.0 + aDrop.w * 8.0, span = 26.0, tall = 18.0; vec3 v = normalize(vec3(uRoof > 1.5 && uRoof < 2.5 ? -1.25 : -0.12, -1.0, 0.05));
    vec3 p = vec3(aDrop.x, aDrop.y, aDrop.z) + v * uTime * speed;
    p = mod(p - cameraPosition + vec3(span, tall, span) * 0.5, vec3(span, tall, span)) - vec3(span, tall, span) * 0.5 + cameraPosition;
    float d = distance(p, cameraPosition); vec3 side = normalize(cross(v, p - cameraPosition));
    p += v * (0.5 - uv.y) * (0.42 + aDrop.w * 0.5) + side * (uv.x - 0.5) * max(0.013, d * uPx * 1.6);
    vA = (0.45 + 0.55 * aDrop.w) * smoothstep(0.5, 2.2, d) * smoothstep(13.0, 7.0, d); vU = uv.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const DROP_F = /* glsl */`uniform vec3 uColor; uniform float uAmount; varying float vA, vU; void main(){ gl_FragColor = vec4(uColor, uAmount * vA * smoothstep(1.0, 0.25, vU) * smoothstep(0.0, 0.06, vU)); }`;

const SPLASH_V = /* glsl */`
  attribute vec4 aDrop; uniform float uTime, uRoof; varying vec2 vUv; varying float vK, vRing, vA;
  float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main(){
    float t = uTime * (2.1 + aDrop.w) + aDrop.y, c = floor(t); vK = fract(t); vUv = uv - 0.5; vRing = step(0.45, aDrop.w); const float span = 17.0;
    vec2 g = vec2(h1(vec2(c, aDrop.x)), h1(vec2(aDrop.z, c + 3.0))) * span; g = mod(g - cameraPosition.xz + span * 0.5, span) - span * 0.5 + cameraPosition.xz;
    float y = 0.0; if (uRoof > 2.5) y = -900.0; else if (uRoof > 1.5) y = abs(abs(g.y) - 3.95) < 3.0 && abs(g.x) < 27.5 ? 0.02 : -900.0; else if (uRoof > 0.5) y = abs(g.x) < ${HALF.x.toFixed(2)} && abs(g.y) < ${HALF.z.toFixed(2)} ? 0.0 : g.x > ${LOW.x0.toFixed(2)} && g.x < ${LOW.x1.toFixed(2)} && g.y > ${LOW.z0.toFixed(2)} && g.y < ${LOW.z1.toFixed(2)} ? ${LOW.y.toFixed(2)} + 0.035 : -900.0;
    vec3 p = vec3(g.x, y + 0.014, g.y); float s = vRing > 0.5 ? 0.03 + vK * 0.1 : 0.1 + vK * 0.07; vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
    p += vRing > 0.5 ? vec3(vUv.x, 0.0, vUv.y) * s * 2.0 : right * vUv.x * s * 1.3 + vec3(0.0, uv.y * s * 1.15, 0.0);
    vA = smoothstep(9.5, 5.0, distance(p, cameraPosition)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const SPLASH_F = /* glsl */`
  uniform vec3 uColor; uniform float uAmount; varying vec2 vUv; varying float vK, vRing, vA;
  void main(){ float a; if (vRing > 0.5) { float r = length(vUv) * 2.0; a = smoothstep(0.62, 0.86, r) * smoothstep(1.0, 0.9, r) * (1.0 - vK) * 0.55; }
    else { vec2 q = vec2(vUv.x * 2.0, vUv.y + 0.5); a = 0.0; for (int i = 0; i < 4; i++) { float f = float(i) / 3.0 * 2.0 - 1.0; vec2 c = vec2(f * (0.2 + vK * 0.6), (0.25 + 0.6 * (1.0 - f * f)) * 4.0 * vK * (1.0 - vK) * 0.9 + 0.05); a += smoothstep(0.15, 0.04, length((q - c) * vec2(1.0, 0.8))); } a = min(a, 1.0) * (1.0 - vK * vK) * 0.8; }
    gl_FragColor = vec4(uColor, a * vA * uAmount); }`;

export class Rain {
  readonly group = new THREE.Group();
  private drops: THREE.Mesh; private splashes: THREE.Mesh; private nd: number; private ns: number;
  private u = { uTime: { value: 0 }, uPx: { value: 0.001 }, uRoof: { value: 0 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(0.62, 0.68, 0.76) } };
  constructor(lite: boolean) {
    this.nd = lite ? 1600 : 4800; this.ns = lite ? 150 : 420;
    const make = (n: number, v: string, f: string) => {
      const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv'));
      const a = new Float32Array(n * 4); let s = 9173; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { a[i * 4] = r() * 26; a[i * 4 + 1] = r() * 18; a[i * 4 + 2] = r() * 26; a[i * 4 + 3] = r(); }
      g.setAttribute('aDrop', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: v, fragmentShader: f, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 30; this.group.add(m); return m;
    };
    this.drops = make(this.nd, DROP_V, DROP_F); this.splashes = make(this.ns, SPLASH_V, SPLASH_F);
  }
  /** Fewer drops when frames run slow. */
  budget(k: number) { (this.drops.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(this.nd * k); (this.splashes.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(this.ns * k); }
  update(time: number, amount: number, ground: Ground, cam: THREE.PerspectiveCamera, height: number, light: number) {
    RAIN_TIME.value = time % 1000; WET.value = amount; this.group.visible = amount > 0.02; this.u.uTime.value = time % 3600; this.u.uAmount.value = 0.58 * Math.min(1, amount); this.u.uRoof.value = ground === 'flat' ? 0 : ground === 'roof' ? 1 : ground === 'train' ? 2 : 3;
    this.u.uPx.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, height); this.u.uColor.value.setRGB(0.5 * light, 0.55 * light, 0.62 * light);
  }
}
