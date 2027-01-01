// What a brawl map needs from its scenery. The roof has its own builder; the other maps share this one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ArenaMap } from './map';
import { M, PROP_SCALE, Roof, roofKit, RoofKit } from './roof';
import type { World } from './sim';
import type { VFX } from '../game/vfx';
import { Yard } from './yard';

export type Geo = THREE.BufferGeometry;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const flat = (g: Geo[]) => mergeGeometries(g.map((x) => { const y = x.index ? x.toNonIndexed() : x; for (const k of Object.keys(y.attributes)) if (!['position', 'normal', 'uv'].includes(k)) y.deleteAttribute(k); return y; }))!;
export const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const glow = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
/** A picture drawn with the 2D canvas. */
export function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
/** Colour plus the packed normal and roughness map surface() expects, both made from one height function. */
export function relief(n: number, f: (u: number, v: number) => { h: number; c: [number, number, number]; r: number }, depth = 2.2) {
  const H = new Float32Array(n * n), D = new Uint8Array(n * n * 4), N = new Uint8Array(n * n * 4), R = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = f(x / n, y / n), i = y * n + x; H[i] = o.h; R[i] = o.r; for (let k = 0; k < 3; k++) D[i * 4 + k] = Math.max(0, Math.min(255, o.c[k] * 255)); D[i * 4 + 3] = 255; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, a = (H[y * n + ((x + n - 1) % n)] - H[y * n + ((x + 1) % n)]) * depth, b = (H[((y + n - 1) % n) * n + x] - H[((y + 1) % n) * n + x]) * depth, l = Math.hypot(a, b, 1); N[i * 4] = (a / l / 2 + 0.5) * 255; N[i * 4 + 1] = (b / l / 2 + 0.5) * 255; N[i * 4 + 2] = R[i] * 255; N[i * 4 + 3] = 255; }
  const mk = (d: Uint8Array<ArrayBuffer>, srgb: boolean) => { const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { d: mk(D, true), n: mk(N, false) };
}

/** 1 while the camera is outside a fighter: things right against the lens thin out instead of blocking the view. */
export const GHOST = { value: 1 };
export function ghost<T extends THREE.Material>(m: T): T {
  const was = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => key() + 'ghost';
  m.onBeforeCompile = (s, r) => { was(s, r); s.uniforms.uGhost = GHOST; s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uGhost;\nvoid main() { { float near = smoothstep(3.1, 1.5, length(vViewPosition)) * uGhost; if (near > 0.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < near * 0.94) discard; }'); }; return m;
}

let steelT: ReturnType<typeof relief> | null = null;
/** Painted steel that has lived outdoors: chips down to rust, streaks running from them, dents. Light, so a tint reads as the paint colour. */
export function paintedSteel() {
  if (steelT) return steelT; const n = 64, r = seeded(9091), g = Float32Array.from({ length: n * n }, r), at = (x: number, y: number, s: number) => { x *= s; y *= s; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), q = (p: number, o: number) => g[(((o % s) + s) % s) * n + (((p % s) + s) % s)]; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
  return (steelT = relief(512, (u, v) => { const big = at(u, v, 5) * 0.6 + at(u, v, 13) * 0.4, fine = at(u, v, 61), mid = at(u, v, 29), chip = Math.max(0, Math.min(1, (big * 0.62 + mid * 0.24 + fine * 0.14 - 0.66) * 16)), run = Math.max(0, at(u, v * 0.12 + 0.3, 47) - 0.62) * 1.5 * big, k = 0.8 + (at(u, v, 9) - 0.5) * 0.16 + (fine - 0.5) * 0.05, e = Math.min(1, chip + run * 0.8);
    return { h: 0.5 - chip * 0.22 + big * 0.18 + fine * 0.05 * chip, c: [k + (0.34 + mid * 0.12 - k) * e, k + (0.17 + mid * 0.07 - k) * e, k * 0.98 + (0.09 - k) * e], r: 0.55 + chip * 0.4 + (mid - 0.5) * 0.12 }; }, 1.6));
}

export abstract class Scenery {
  readonly group = new THREE.Group(); ready = false; yard!: Yard; private insts: { m: THREE.InstancedMesh; local: THREE.Matrix4; ids: number[] }[] = [];
  constructor(readonly map: ArenaMap, protected lite: boolean) { this.group.visible = false; }
  async load(onProgress?: (f: number) => void) {
    if (this.ready) { onProgress?.(1); return; } const kit = await roofKit(onProgress); this.yard = new Yard(kit.T, this.lite, this.map); this.group.add(this.yard.group);
    this.build(kit); const P = this.map.props; for (const k of new Set(P.map((p) => p.k))) { const ids = P.map((_, i) => i).filter((i) => P[i].k === k); this.inst(kit, k, ids.map((i) => this.propM(i)), ids); } this.ready = true;
  }
  protected abstract build(kit: RoofKit): void;
  protected put(g: Geo | Geo[], m: THREE.Material, cast = true, into: THREE.Object3D = this.group) { const e = new THREE.Mesh(Array.isArray(g) ? flat(g) : g, m); e.castShadow = cast; e.receiveShadow = true; into.add(e); return e; }
  protected inst(kit: RoofKit, n: string, mats: THREE.Matrix4[], ids: number[] = []) { const h = kit.lib.getObjectByName(n) ?? kit.street.getObjectByName(n); h?.traverse((o) => { const e = o as THREE.Mesh; if (!e.isMesh) return; const im = new THREE.InstancedMesh(e.geometry, e.material as THREE.Material, mats.length), t = new THREE.Matrix4(); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; mats.forEach((m, i) => im.setMatrixAt(i, t.multiplyMatrices(m, e.matrixWorld))); this.group.add(im); if (ids.length) this.insts.push({ m: im, local: e.matrixWorld.clone(), ids }); }); }
  protected lamp(x: number, y: number, z: number, c: number, i: number, far = 15) { const l = new THREE.PointLight(c, i, far, 1.6); l.position.set(x, y, z); this.group.add(l); return l; }
  private propM(i: number, k = 1) { const p = this.map.props[i]; return M(p.x, p.y ?? 0, p.z, p.yaw, PROP_SCALE[p.k] * k); }
  prop(i: number, k: number) { const t = new THREE.Matrix4(); for (const s of this.insts) { const n = s.ids.indexOf(i); if (n >= 0) { s.m.setMatrixAt(n, t.multiplyMatrices(this.propM(i, Math.max(k, 0.0001)), s.local)); s.m.instanceMatrix.needsUpdate = true; } } }
  abstract update(time: number): void;
  /** Underground lighting for the match's look. */
  mood(_power: number, _red: number, _look: number) { /* maps under an open sky take their light from it */ }
  /** Bring the moving hazard in line with the simulation; `fx` is null when time is standing still. */
  abstract hazard(w: World, time: number, alpha: number, fx: VFX | null): void;
}
export type Arena = Roof | Scenery;
