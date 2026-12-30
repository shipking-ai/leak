// LEAK cinematic renderer: three.js scene with procedural PBR material library (triplanar tiling,
// albedo / normal / roughness), wet reflective ground (planar reflection with rain ripples), HDR
// sky dome + PMREM environment, moon key light + shadow map, neon point-light pool, rain streaks,
// light shafts, bloom, FXAA and film grade. Same immediate-mode API as before, so arena / FX builders
// keep working unchanged. Characters are loaded and animated in game/characters.ts on this scene.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { FrameEnv, InstOpts, MatName, RenderAPI, RibbonSpec, SkinData } from './renderApi';
import type { Vec3 } from './math';

export type { FrameEnv, InstOpts, MatName, RenderAPI, RibbonSpec, SkinData } from './renderApi';

type Kind = 'cube' | 'sphere' | 'capsule' | 'cone';
type MatKind = 'emissive' | 'facade' | MatName;

const PARTICLE_MAX = 2600;
const MAX_DYN_LIGHTS = 7;

// ------------------------------------------------------------------ small deterministic noise
function h2(x: number, y: number, s: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number, per: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (a: number, b: number) => h2(((a % per) + per) % per, ((b % per) + per) % per, seed);
  const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(u: number, v: number, freq: number, seed: number, oct = 4): number {
  let s = 0, amp = 0.5, norm = 0, f = freq;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(u * f, v * f, f, seed + i * 31); norm += amp; amp *= 0.5; f *= 2; }
  return s / norm;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ procedural PBR texture sets
type TexSet = { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughMap: THREE.CanvasTexture };

function canvasTexture(size: number, fill: (x: number, y: number, u: number, v: number) => [number, number, number, number], srgb: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    const px = fill(x, y, x / size, y / size);
    d[o] = clamp(px[0], 0, 255); d[o + 1] = clamp(px[1], 0, 255); d[o + 2] = clamp(px[2], 0, 255); d[o + 3] = clamp(px[3], 0, 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeTexSet(kind: MatName, size = 256): TexSet {
  const N = size;
  const height = new Float32Array(N * N);
  const albedo = new Float32Array(N * N * 3);
  const rough = new Float32Array(N * N);
  const S = 13;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = y * N + x;
    let lum = 0.68, r = 0.8, hgt = 0.5, cTint: [number, number, number] = [1, 1, 1];
    const n = fbm2(u, v, 4, S + 1, 5);
    const fine = h2(x, y, S + 2);
    switch (kind) {
      case 'concrete': {
        const bl = fbm2(u, v, 2, S + 5, 3);
        lum = 0.60 + 0.11 * (n - 0.5) * 2 + 0.10 * (bl - 0.5) * 2 + (fine - 0.5) * 0.07;
        const pit = fbm2(u, v, 24, S + 9, 2);
        if (pit > 0.7) lum -= (pit - 0.7) * 0.7;
        hgt = 0.45 + 0.5 * n + (fine - 0.5) * 0.25;
        r = 0.84 + 0.12 * (n - 0.5);
        break;
      }
      case 'brick': {
        const rows = 8, cols = 4;
        const row = Math.floor(v * rows), fy = v * rows - row;
        const bx = (u * cols + (row % 2) * 0.5) % 1;
        const colId = Math.floor(u * cols + (row % 2) * 0.5);
        const mortar = bx < 0.035 || bx > 0.965 || fy < 0.07 || fy > 0.93;
        const br = h2(colId % cols, row, S + 4);
        if (mortar) { lum = 0.26 + 0.1 * n; hgt = 0.12 + 0.1 * fine; r = 0.95; }
        else { lum = 0.54 + 0.22 * br + 0.14 * (n - 0.5) + (fine - 0.5) * 0.07; hgt = 0.66 + 0.22 * br + 0.16 * (n - 0.5); r = 0.76 + 0.12 * br; }
        cTint = [1.05, 0.97, 0.93];
        break;
      }
      case 'stone': {
        const sc = 2; const sx = Math.floor(u * sc), sy = Math.floor(v * sc);
        const fx = u * sc - sx, fy = v * sc - sy;
        const grout = fx < 0.022 || fy < 0.022;
        const sr = h2(sx, sy, S + 6);
        if (grout) { lum = 0.24 + 0.08 * n; hgt = 0.1; r = 0.92; }
        else {
          const vein = fbm2(u, v, 7, S + 8, 4);
          lum = 0.56 + 0.15 * sr + 0.2 * (vein - 0.5) + (fine - 0.5) * 0.05;
          hgt = 0.58 + 0.25 * (vein - 0.5) + 0.12 * sr;
          r = 0.36 + 0.2 * sr + 0.12 * vein;
        }
        cTint = [0.96, 0.99, 1.04];
        break;
      }
      case 'tile': {
        const cols = 4; const tx = Math.floor(u * cols), ty = Math.floor(v * cols);
        const fx = u * cols - tx, fy = v * cols - ty;
        const grout = fx < 0.03 || fy < 0.03;
        const tr = h2(tx, ty, S + 10);
        if (grout) { lum = 0.22 + 0.08 * n; hgt = 0.08; r = 0.93; }
        else { lum = 0.58 + 0.16 * tr + 0.14 * (n - 0.5); hgt = 0.7 + 0.1 * (n - 0.5) + 0.08 * tr; r = 0.2 + 0.12 * tr + 0.08 * n; }
        cTint = [0.94, 0.98, 1.05];
        break;
      }
      case 'metal': {
        const brush = fbm2(u, v * 0.22, 12, S + 12, 4);
        const pan = fbm2(u, v * 0.5, 3, S + 15, 3);
        const scratch = fine > 0.985 ? -0.12 : 0;
        lum = 0.62 + 0.16 * (brush - 0.5) * 2 + 0.08 * (pan - 0.5) + scratch;
        hgt = 0.4 + 0.35 * brush + 0.25 * pan;
        r = 0.28 + 0.22 * (brush - 0.5) + 0.12 * pan;
        cTint = [0.95, 0.98, 1.04];
        break;
      }
      case 'darkmetal': {
        const brush = fbm2(u, v * 0.3, 10, S + 17, 4);
        const dent = fbm2(u, v, 5, S + 19, 3);
        lum = 0.4 + 0.14 * (brush - 0.5) * 2 + 0.12 * (dent - 0.5) * 2;
        hgt = 0.45 + 0.3 * brush + 0.3 * dent;
        r = 0.36 + 0.24 * (brush - 0.5) + 0.16 * dent;
        cTint = [0.92, 0.96, 1.05];
        break;
      }
      case 'wood': {
        const planks = 4; const pk = Math.floor(u * planks); const px = u * planks - pk;
        const seam = px < 0.028 || px > 0.972;
        const grain = fbm2(u * 1.0 + pk * 0.37, v * 0.5, 9, S + 21 + pk, 4);
        const gr = fbm2(u * 3 + pk, v * 2, 6, S + 27, 3);
        if (seam) { lum = 0.2; hgt = 0.08; r = 0.9; }
        else { lum = 0.5 + 0.26 * grain + 0.12 * (gr - 0.5) + 0.08 * (h2(pk, 3, S + 24) - 0.5); hgt = 0.5 + 0.4 * grain; r = 0.62 + 0.18 * grain; }
        cTint = [1.04, 0.96, 0.88];
        break;
      }
      case 'paint': {
        const peel = fbm2(u, v, 26, S + 29, 3);
        lum = 0.74 + 0.12 * (n - 0.5) + 0.06 * (peel - 0.5);
        hgt = 0.5 + 0.35 * peel + 0.15 * n;
        r = 0.5 + 0.22 * peel;
        break;
      }
      case 'rubber': {
        const g = fbm2(u, v, 40, S + 31, 2);
        lum = 0.26 + 0.1 * (g - 0.5) + 0.06 * (n - 0.5);
        hgt = 0.5 + 0.4 * g;
        r = 0.86 + 0.1 * (n - 0.5);
        break;
      }
      case 'glass': {
        const streak = fbm2(u * 0.4, v * 3, 5, S + 33, 3);
        const d = fbm2(u, v, 2, S + 35, 3);
        lum = 0.56 + 0.2 * (streak - 0.5) + 0.1 * (d - 0.5);
        hgt = 0.5 + 0.14 * streak + 0.06 * n;
        r = 0.08 + 0.1 * d + 0.05 * n;
        cTint = [0.88, 0.95, 1.06];
        break;
      }
      case 'leaf': {
        const clump = fbm2(u, v, 14, S + 37, 4);
        const cell = fbm2(u, v, 30, S + 39, 2);
        lum = 0.42 + 0.36 * clump + 0.18 * (cell - 0.5);
        hgt = 0.3 + 0.7 * clump;
        r = 0.72 + 0.16 * clump;
        break;
      }
      default: { // roof / asphalt shingle
        const agg = fbm2(u, v, 30, S + 41, 3);
        const big = fbm2(u, v, 3, S + 43, 3);
        lum = 0.4 + 0.2 * (agg - 0.5) * 2 + 0.16 * (big - 0.5) * 2 + (fine - 0.5) * 0.08;
        hgt = 0.4 + 0.5 * agg + 0.2 * big;
        r = 0.58 + 0.2 * agg;
        cTint = [0.94, 0.97, 1.04];
      }
    }
    const i3 = i * 3;
    albedo[i3] = clamp(lum * cTint[0], 0, 1) * 255; albedo[i3 + 1] = clamp(lum * cTint[1], 0, 1) * 255; albedo[i3 + 2] = clamp(lum * cTint[2], 0, 1) * 255;
    height[i] = hgt; rough[i] = clamp(r, 0.04, 1);
  }
  const strength = kind === 'brick' ? 5.5 : kind === 'stone' || kind === 'tile' ? 3.2 : kind === 'wood' ? 3.4 : kind === 'metal' || kind === 'darkmetal' ? 2.2 : kind === 'glass' ? 0.8 : kind === 'concrete' ? 2.4 : 3.0;
  const map = canvasTexture(N, (x, y) => { const i = (y * N + x) * 3; return [albedo[i], albedo[i + 1], albedo[i + 2], 255]; }, true);
  const normalMap = canvasTexture(N, (x, y) => {
    const xm = (x - 1 + N) % N, xp = (x + 1) % N, ym = (y - 1 + N) % N, yp = (y + 1) % N;
    const dx = (height[y * N + xp] - height[y * N + xm]) * strength;
    const dy = (height[yp * N + x] - height[ym * N + x]) * strength;
    const len = Math.hypot(dx, dy, 1);
    return [(-dx / len * 0.5 + 0.5) * 255, (-dy / len * 0.5 + 0.5) * 255, (1 / len * 0.5 + 0.5) * 255, 255];
  }, false);
  const roughMap = canvasTexture(N, (x, y) => { const rv = rough[y * N + x] * 255; return [rv, rv, rv, 255]; }, false);
  return { map, normalMap, roughMap };
}

const MAT_DEFS: Record<MatName, { metal: number; env: number; tri: number; cast: boolean }> = {
  concrete: { metal: 0.02, env: 0.6, tri: 0.3, cast: true },
  brick: { metal: 0.02, env: 0.55, tri: 0.5, cast: true },
  stone: { metal: 0.08, env: 1.05, tri: 0.42, cast: true },
  tile: { metal: 0.1, env: 1.35, tri: 0.75, cast: true },
  metal: { metal: 0.9, env: 1.3, tri: 0.55, cast: true },
  darkmetal: { metal: 0.82, env: 1.15, tri: 0.55, cast: true },
  wood: { metal: 0.02, env: 0.55, tri: 0.8, cast: true },
  paint: { metal: 0.14, env: 0.9, tri: 0.42, cast: true },
  rubber: { metal: 0.0, env: 0.35, tri: 1.1, cast: true },
  glass: { metal: 0.6, env: 1.9, tri: 0.32, cast: false },
  leaf: { metal: 0.0, env: 0.4, tri: 0.72, cast: true },
  roof: { metal: 0.05, env: 0.95, tri: 0.26, cast: true },
};

// World-space triplanar UVs: tiling follows metres, not object size, so one scaled box no longer
// stretches its texture across the whole wall.
function triplanar(mat: THREE.MeshStandardMaterial, scale: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScale = { value: scale };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTriScale;\nvec2 triUV(vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z); return (p.zy * w.x + p.xz * w.y + p.xy * w.z) * uTriScale; }')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec3 triP = (vec4(mvPosition.xyz, 1.0) * viewMatrix).xyz; vec3 triN = inverseTransformDirection(transformedNormal, viewMatrix); vec2 triU = triUV(triP, triN);\n#ifdef USE_MAP\n vMapUv = triU;\n#endif\n#ifdef USE_NORMALMAP\n vNormalMapUv = triU;\n#endif\n#ifdef USE_ROUGHNESSMAP\n vRoughnessMapUv = triU;\n#endif\n}');
  };
  mat.customProgramCacheKey = () => 'tri' + scale;
}

// ------------------------------------------------------------------ facade textures (albedo + lit windows)
function makeFacadeTextures(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const S = 512, cols = 6, rows = 8;
  const cA = document.createElement('canvas'); cA.width = cA.height = S;
  const cE = document.createElement('canvas'); cE.width = cE.height = S;
  const a = cA.getContext('2d')!, e = cE.getContext('2d')!;
  a.fillStyle = '#1a2232'; a.fillRect(0, 0, S, S);
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  // wall panel joints
  for (let i = 0; i < 9; i++) { a.fillStyle = 'rgba(6,9,15,.55)'; a.fillRect(0, i * 64 - 1, S, 3); }
  for (let i = 0; i < 4; i++) { a.fillStyle = 'rgba(255,255,255,.035)'; a.fillRect(i * 148, 0, 2, S); }
  const cw = S / cols, ch = S / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * cw + cw * 0.17, y = r * ch + ch * 0.2, w = cw * 0.66, h = ch * 0.56;
    const rnd = h2(c, r, 77), lit = h2(c, r, 91) < 0.46;
    // frame
    a.fillStyle = '#0b0f18'; a.fillRect(x - 4, y - 4, w + 8, h + 8);
    a.fillStyle = '#2b3648'; a.fillRect(x - 3, y - 3, w + 6, 2);
    if (lit) {
      const warm = h2(c, r, 53) > 0.32;
      const gr = a.createLinearGradient(x, y, x, y + h);
      gr.addColorStop(0, warm ? '#ffe2ac' : '#b8e2ff'); gr.addColorStop(0.6, warm ? '#f0b468' : '#6fa8dc'); gr.addColorStop(1, warm ? '#9c5a2a' : '#2f4f78');
      a.fillStyle = gr; a.fillRect(x, y, w, h);
      const k = 0.55 + 0.45 * rnd;
      const eg = e.createLinearGradient(x, y, x, y + h);
      eg.addColorStop(0, warm ? `rgba(255,214,150,${k})` : `rgba(150,210,255,${k})`);
      eg.addColorStop(0.65, warm ? `rgba(235,150,80,${k * 0.85})` : `rgba(85,150,220,${k * 0.8})`);
      eg.addColorStop(1, warm ? `rgba(120,60,25,${k * 0.6})` : `rgba(30,60,110,${k * 0.55})`);
      e.fillStyle = eg; e.fillRect(x, y, w, h);
      // blinds / silhouette bands
      const bands = 2 + Math.floor(rnd * 3);
      for (let b = 0; b < bands; b++) {
        const by = y + h * (b / bands) + 2;
        a.fillStyle = 'rgba(20,18,22,.35)'; a.fillRect(x, by, w, h * 0.04);
        e.fillStyle = 'rgba(0,0,0,.42)'; e.fillRect(x, by, w, h * 0.04);
      }
      if (rnd > 0.6) { const sx = x + w * (0.25 + rnd * 0.45), sw = w * 0.12; a.fillStyle = 'rgba(10,10,14,.55)'; a.fillRect(sx, y + h * 0.42, sw, h * 0.58); e.fillStyle = 'rgba(0,0,0,.6)'; e.fillRect(sx, y + h * 0.42, sw, h * 0.58); }
    } else {
      const gr = a.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, '#0c1524'); gr.addColorStop(0.5, '#152238'); gr.addColorStop(1, '#0a101d');
      a.fillStyle = gr; a.fillRect(x, y, w, h);
      a.fillStyle = 'rgba(150,190,255,.10)'; a.beginPath(); a.moveTo(x + 5, y + h); a.lineTo(x + w * 0.42, y); a.lineTo(x + w * 0.62, y); a.lineTo(x + w * 0.17, y + h); a.fill();
      e.fillStyle = `rgba(22,42,70,${0.25 + rnd * 0.3})`; e.fillRect(x, y, w, h);
    }
    // mullions
    a.fillStyle = '#0c111b'; a.fillRect(x + w / 2 - 1.5, y, 3, h); a.fillRect(x, y + h * 0.42, w, 2.5);
    e.fillStyle = '#000'; e.fillRect(x + w / 2 - 1.5, y, 3, h); e.fillRect(x, y + h * 0.42, w, 2.5);
    // sill
    a.fillStyle = '#344054'; a.fillRect(x - 6, y + h + 3, w + 12, 4);
  }
  // AC units on a few windows
  for (let k = 0; k < 9; k++) {
    const x = h2(k, 3, 12) * (S - 40), y = Math.floor(h2(k, 5, 19) * rows) * ch + ch * 0.72;
    a.fillStyle = '#232c3b'; a.fillRect(x, y, 34, 22); a.fillStyle = '#0b1019'; a.fillRect(x + 4, y + 4, 12, 14);
  }
  const map = new THREE.CanvasTexture(cA); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissive = new THREE.CanvasTexture(cE); emissive.colorSpace = THREE.SRGBColorSpace; emissive.anisotropy = 4;
  return { map, emissive };
}

// ------------------------------------------------------------------ wet ground shader (reflector)
const WetGroundShader = {
  name: 'LeakWetGround',
  uniforms: {
    color: { value: null as THREE.Color | null },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: new THREE.Matrix4() },
    uTime: { value: 0 },
    uMode: { value: 0 },
    uFlash: { value: 0 },
    uFogDensity: { value: 0.016 },
    uFogColor: { value: new THREE.Color(0x0d182a) },
    uAmbient: { value: new THREE.Color(0.16, 0.19, 0.27) },
    uContact: { value: new THREE.Vector4(0, 0, 0, 0) },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uMode, uFlash, uFogDensity;
    uniform vec3 uFogColor, uAmbient;
    uniform vec4 uContact;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
    vec2 ripples(vec2 p, float t, float density) {
      vec2 n = vec2(0.0);
      vec2 q = p * density;
      vec2 cell = floor(q);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 c = cell + vec2(float(i), float(j));
        float rnd = hash21(c + 1.3);
        vec2 center = c + vec2(0.22 + 0.56 * hash21(c + 3.1), 0.22 + 0.56 * hash21(c + 9.7));
        float age = fract(t * (0.65 + 0.5 * rnd) + rnd * 7.0);
        vec2 d = q - center;
        float dist = length(d);
        float rad = age * 0.72;
        float ring = sin((dist - rad) * 42.0) * exp(-46.0 * abs(dist - rad)) * smoothstep(0.92, 0.1, age) * (1.0 - age);
        n += (d / max(dist, 1e-3)) * ring;
      }
      return n;
    }
    void main() {
      vec2 p = vWorldPos.xz;
      float m = uMode;
      // ---- plaza stone slabs / roof asphalt
      float tileSize = 1.72;
      vec2 tp = p / tileSize;
      vec2 tf = fract(tp), ti = floor(tp);
      float edge = min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y));
      float grout = smoothstep(0.03, 0.008, edge);
      float slabRnd = hash21(ti + 1.7);
      float grain = fbm(p * 3.1);
      float fine = vnoise(p * 23.0);
      vec3 tileCol = mix(vec3(0.075, 0.085, 0.105), vec3(0.165, 0.175, 0.2), slabRnd) * (0.7 + 0.42 * grain + 0.16 * fine);
      tileCol = mix(tileCol * 0.5, tileCol, grout);
      // wet tile bevel highlight
      tileCol += vec3(0.05, 0.06, 0.075) * smoothstep(0.05, 0.012, abs(edge - 0.035)) * 0.5;
      float sp = hash21(floor(p * 120.0));
      float agg = fbm(p * 2.4);
      float seam = smoothstep(0.012, 0.0, abs(fract(p.x * 0.11 + 0.3) - 0.5)) * 0.3;
      float slab = smoothstep(0.022, 0.004, abs(fract(p.x * 0.21 + 0.13) - 0.5)) + smoothstep(0.022, 0.004, abs(fract(p.y * 0.21 + 0.07) - 0.5));
      vec3 aspCol = vec3(0.058, 0.065, 0.084) * (0.66 + 0.5 * agg + 0.36 * sp) - seam * 0.025 - slab * 0.016;
      vec3 base = mix(tileCol, aspCol, m);

      // ---- arena markings (plaza only): cyan ring + amber hazard band, worn by traffic
      vec2 dp = p - vec2(0.0, 0.9);
      float rr = length(dp);
      float wear = 0.5 + 0.5 * smoothstep(0.34, 0.68, fbm(p * 5.0));
      float ang = atan(dp.y, dp.x);
      float ringBand = smoothstep(0.085, 0.07, abs(rr - 6.02));
      float ringCore = smoothstep(0.022, 0.008, abs(rr - 6.02));
      float hz = smoothstep(0.055, 0.04, abs(rr - 6.44)) * step(0.5, fract(ang * 6.0 + rr * 0.5));
      float inner = smoothstep(0.008, 0.002, abs(rr - 5.35)) * 0.5;
      vec3 paintCol = vec3(0.035, 0.42, 0.62) * (0.75 + 0.35 * wear);
      base = mix(base, paintCol, ringBand * 0.78 * wear * (1.0 - m));
      base = mix(base, vec3(0.9, 0.62, 0.16), hz * 0.7 * wear * (1.0 - m));
      base = mix(base, vec3(0.3, 0.62, 0.78), inner * wear * (1.0 - m));

      // ---- puddles and damp sheen
      float pudN = fbm(p * 0.21 + vec2(3.0, 1.0));
      float pudN2 = fbm(p * 0.55 + vec2(-7.0, 2.0));
      float puddle = smoothstep(0.59, 0.73, pudN * 0.72 + pudN2 * 0.34);
      float damp = smoothstep(0.3, 0.62, fbm(p * 0.14 + vec2(9.0, 4.0)));
      float puddleMask = max(puddle, 0.0);
      base *= mix(1.0, 0.66, puddleMask);
      base *= mix(0.88, 1.0, damp);

      // ---- rain ripples + puddle normal wobble
      vec2 rip = ripples(p, uTime, 1.25);
      float pn1 = vnoise(p * 6.0 + uTime * 0.13) - 0.5;
      float pn2 = vnoise(p * 6.0 - vec2(3.7, 1.1) - uTime * 0.11) - 0.5;
      vec2 distort = rip * (0.0035 + puddleMask * 0.006) + vec2(pn1, pn2) * 0.011 * (0.3 + puddleMask);

      vec2 ruv = vUv.xy / max(vUv.w, 1e-4);
      ruv += distort;
      // wide, soft reflection taps: a wet street, not a mirror
      vec3 refl = texture2D(tDiffuse, clamp(ruv, vec2(0.001), vec2(0.999))).rgb * 0.28;
      refl += texture2D(tDiffuse, clamp(ruv + vec2(0.010, 0.005) + distort * 2.0, vec2(0.001), vec2(0.999))).rgb * 0.18;
      refl += texture2D(tDiffuse, clamp(ruv - vec2(0.010, 0.005) - distort * 2.0, vec2(0.001), vec2(0.999))).rgb * 0.18;
      refl += texture2D(tDiffuse, clamp(ruv + vec2(-0.003, 0.014), vec2(0.001), vec2(0.999))).rgb * 0.18;
      refl += texture2D(tDiffuse, clamp(ruv + vec2(0.005, -0.012), vec2(0.001), vec2(0.999))).rgb * 0.18;
      refl *= 0.78;

      vec3 V = normalize(cameraPosition - vWorldPos);
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.2);
      float mirror = mix(0.06, 0.62, puddleMask);
      float reflAmt = clamp((mirror + fres * 0.22) * mix(0.45, 1.0, damp), 0.0, 0.66);

      // soft contact occlusion under both fighters
      float occ = 0.0;
      for (int k = 0; k < 2; k++) {
        vec2 fc = k == 0 ? uContact.xy : uContact.zw;
        vec2 dd = (p - fc) * vec2(1.0, 1.35);
        occ = max(occ, smoothstep(0.9, 0.12, length(dd)));
      }
      vec3 baseLit = base * uAmbient * (1.0 - 0.7 * occ);
      vec3 col = mix(baseLit, refl * vec3(0.92, 0.97, 1.04), reflAmt * (1.0 - 0.3 * occ));
      // ring paint glow + wet glints
      col += vec3(0.05, 0.42, 0.62) * ringCore * 0.9 * (1.0 - m) * (0.5 + 0.5 * uFlash);
      float glint = clamp(length(rip), 0.0, 1.3);
      col += vec3(0.32, 0.42, 0.58) * glint * 0.07 * (0.35 + puddleMask) * (0.5 + 0.5 * damp);
      col += vec3(0.55, 0.66, 0.9) * uFlash * 0.06 * puddleMask;

      float dist = length(cameraPosition - vWorldPos);
      float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
      col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// ------------------------------------------------------------------ moody studio environment for PMREM
function makeEnvScene(): THREE.Scene {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(20, 24, 16);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 20;
    const t = clamp(y * 0.5 + 0.5, 0, 1);
    // deep blue zenith -> dusky violet horizon -> dark warm floor
    const r = 0.03 + 0.24 * Math.pow(1 - Math.abs(y), 3) + (y < 0 ? 0.08 : 0.0);
    const g = 0.05 + 0.16 * Math.pow(1 - Math.abs(y), 3) + (y < 0 ? 0.03 : 0.03);
    const b = 0.11 + 0.26 * Math.pow(1 - Math.abs(y), 3) - (y < 0 ? 0.02 : 0.0);
    col[i * 3] = r * t; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (x: number, y: number, z: number, w: number, h: number, color: number, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(-7, 7, 4, 9, 3.5, 0x9fc8ff, 5.5);   // cool overhead key
  panel(8, 5, -2, 6, 5, 0xff4fa8, 4.0);   // magenta neon wash
  panel(-9, 3, -5, 5, 4, 0x3fd8ff, 3.6);  // cyan neon wash
  panel(5, 2, 8, 5, 2.5, 0xff9a3c, 3.2);  // warm shop glow
  panel(0, -7, 0, 24, 24, 0x141a28, 1.0); // dark wet floor bounce
  return s;
}

// ------------------------------------------------------------------ post grade + FXAA
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uVignette: { value: 0.62 },
    uGrain: { value: 0.018 },
    uSat: { value: 1.02 },
    uContrast: { value: 1.05 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Vector3(1, 1, 1) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uSat, uContrast, uFlash;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec3 col;
      // very light edge chromatic split (kept tiny so edges stay crisp)
      col.r = texture2D(tDiffuse, vUv + c * r2 * 0.003).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - c * r2 * 0.003).b;
      // filmic contrast + saturation
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      // teal shadows, warm highlights
      vec3 shadowTint = vec3(0.93, 1.0, 1.10);
      vec3 highTint = vec3(1.06, 1.0, 0.94);
      col *= mix(shadowTint, highTint, smoothstep(0.08, 0.72, dot(col, vec3(0.3333))));
      col += vec3(0.008, 0.014, 0.028) * (1.0 - smoothstep(0.0, 0.4, dot(col, vec3(0.3333))));
      // flash
      col += uFlashColor * uFlash * 0.06;
      // vignette
      float vig = smoothstep(1.02, 0.32, length(c * vec2(1.05, 1.15)) * 1.3);
      col *= mix(1.0, 0.4 + 0.6 * vig, uVignette);
      // film grain
      float g = hash(vUv * vec2(1280.0, 720.0) + fract(uTime) * 71.0) - 0.5;
      col += g * uGrain * (0.55 + 0.6 * (1.0 - l));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

const FXAAShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, resolution: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 resolution; varying vec2 vUv;
    void main() {
      vec2 inv = 1.0 / resolution;
      vec3 rgbNW = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * inv).rgb;
      vec3 rgbNE = texture2D(tDiffuse, vUv + vec2(1.0, -1.0) * inv).rgb;
      vec3 rgbSW = texture2D(tDiffuse, vUv + vec2(-1.0, 1.0) * inv).rgb;
      vec3 rgbSE = texture2D(tDiffuse, vUv + vec2(1.0, 1.0) * inv).rgb;
      vec3 rgbM = texture2D(tDiffuse, vUv).rgb;
      vec3 luma = vec3(0.299, 0.587, 0.114);
      float lNW = dot(rgbNW, luma), lNE = dot(rgbNE, luma), lSW = dot(rgbSW, luma), lSE = dot(rgbSE, luma), lM = dot(rgbM, luma);
      float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
      float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
      float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
      float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
      dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * inv;
      vec3 rgbA = 0.5 * (texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
      vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, vUv + dir * -0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);
      float lB = dot(rgbB, luma);
      vec3 res = (lB < lMin || lB > lMax) ? rgbA : rgbB;
      gl_FragColor = vec4(res, 1.0);
    }`,
};

// ------------------------------------------------------------------ sky dome shader
const SKY_FRAG = /* glsl */`
  varying vec3 vDir;
  uniform float uTime, uFlash;
  float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(13.1, 7.7); a *= 0.5; } return s; }
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float az = atan(d.z, d.x);
    vec3 top = vec3(0.007, 0.014, 0.036);
    vec3 mid = vec3(0.025, 0.045, 0.095);
    vec3 hor = mix(vec3(0.12, 0.07, 0.13), vec3(0.05, 0.095, 0.16), smoothstep(-0.7, 0.7, d.x));
    // city glow domes: magenta downtown to the left, cyan harbour to the right, warm sodium behind
    hor += vec3(0.42, 0.13, 0.28) * exp(-pow((az + 1.55) * 1.15, 2.0)) * 0.75;
    hor += vec3(0.07, 0.30, 0.44) * exp(-pow((az - 0.95) * 1.25, 2.0)) * 0.7;
    hor += vec3(0.38, 0.20, 0.08) * exp(-pow((az - 3.05) * 1.4, 2.0)) * 0.4;
    vec3 col = mix(hor, mid, smoothstep(0.0, 0.2, h));
    col = mix(col, top, smoothstep(0.16, 0.75, h));
    // heavy storm cloud deck, lit from below by the city
    vec2 cp = d.xz / max(0.09, abs(h) + 0.24) * 1.2;
    float c1 = fbm(cp + vec2(uTime * 0.014, uTime * 0.004));
    float c2 = fbm(cp * 2.2 - vec2(uTime * 0.02, 0.0) + 5.0);
    float cloud = smoothstep(0.4, 0.78, c1 * 0.74 + c2 * 0.32);
    vec3 cloudCol = mix(vec3(0.022, 0.032, 0.06), vec3(0.135, 0.095, 0.15), smoothstep(0.0, 0.32, h));
    cloudCol += vec3(0.20, 0.09, 0.2) * exp(-max(h, 0.0) * 5.0) * 0.55;
    cloudCol += vec3(0.04, 0.12, 0.18) * cloud * exp(-max(h, 0.0) * 2.5) * 0.5;
    col = mix(col, cloudCol, cloud * smoothstep(-0.03, 0.16, h) * 0.86);
    // lightning lights the cloud deck
    col += vec3(0.55, 0.68, 1.0) * uFlash * (0.1 + 0.75 * cloud) * (0.35 + 0.65 * clamp(h, 0.0, 1.0));
    // haze band at horizon
    col = mix(col, hor * 0.85, exp(-max(h, 0.0) * 16.0) * 0.6);
    gl_FragColor = vec4(col, 1.0);
  }`;

const SHAFT_FRAG = /* glsl */`
  varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  uniform vec3 uColor; uniform float uTime, uIntensity;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  void main() {
    float v = pow(clamp(vUv.y, 0.0, 1.0), 1.7);
    float facing = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.4);
    float streak = 0.55 + 0.45 * sin(vUv.x * 34.0 + uTime * 0.35) * sin(vUv.x * 13.0 - uTime * 0.22 + 1.7);
    float motes = 0.78 + 0.22 * sin(vUv.x * 110.0 + vUv.y * 8.0 + uTime * 0.8);
    float a = v * facing * streak * motes * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
  }`;

const RAIN_VERT = /* glsl */`
  attribute float aSeed;
  attribute float aTip;
  uniform float uTime;
  varying float vA;
  void main() {
    float speed = 15.0 + aSeed * 9.0;
    float len = 0.35 + aSeed * 0.5;
    vec3 base = position;
    float yy = mod(base.y - uTime * speed, 16.0);
    float xx = mod(base.x - uTime * 1.3 - cameraPosition.x + 11.0, 22.0) - 11.0 + cameraPosition.x;
    float zz = mod(base.z - cameraPosition.z + 11.0, 22.0) - 11.0 + cameraPosition.z;
    vec3 p = vec3(xx, yy, zz);
    if (aTip > 0.5) p += vec3(-0.09, len, 0.0);
    vA = mix(0.3, 1.0, aSeed) * (aTip > 0.5 ? 0.35 : 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const RAIN_FRAG = /* glsl */`
  uniform float uOpacity; uniform vec3 uColor; varying float vA;
  void main() { gl_FragColor = vec4(uColor * uOpacity * vA, uOpacity * vA); }`;

// ------------------------------------------------------------------ instanced buckets
class Bucket {
  mesh: THREE.InstancedMesh | null = null;
  count = 0;
  cap = 0;
  constructor(private scene: THREE.Scene, private geo: THREE.BufferGeometry, private mat: THREE.Material, private casts: boolean) {}
  private make(cap: number) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry = this.geo; }
    this.cap = cap;
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false;
    m.castShadow = this.casts; m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    this.scene.add(m); this.mesh = m;
  }
  add(matrix: THREE.Matrix4, r: number, g: number, b: number) {
    if (!this.mesh) this.make(96);
    if (this.count >= this.cap) {
      const old = this.mesh!;
      const oldMat = new Float32Array(old.instanceMatrix.array as Float32Array);
      const oldCol = new Float32Array(old.instanceColor!.array as Float32Array);
      const oldCount = this.count, oldCap = this.cap;
      this.make(this.cap * 2);
      (this.mesh!.instanceMatrix.array as Float32Array).set(oldMat.subarray(0, oldCap * 16));
      (this.mesh!.instanceColor!.array as Float32Array).set(oldCol.subarray(0, oldCount * 3));
    }
    const m = this.mesh!;
    const arr = m.instanceMatrix.array as Float32Array;
    matrix.toArray(arr, this.count * 16);
    const col = m.instanceColor!.array as Float32Array;
    col[this.count * 3] = r; col[this.count * 3 + 1] = g; col[this.count * 3 + 2] = b;
    this.count++;
  }
  finalize() {
    const m = this.mesh;
    if (!m) return;
    m.count = this.count;
    m.visible = this.count > 0;
    if (this.count > 0) {
      m.instanceMatrix.needsUpdate = true;
      (m.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
  }
  begin() { this.count = 0; }
}

export class ThreeRenderer implements RenderAPI {
  canvas: HTMLCanvasElement;
  width = 1; height = 1; dpr = 1;
  stage = '';
  externalSkins = true;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(44, 1, 0.08, 460);
  webgl: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private fxaa!: ShaderPass;
  private grade!: ShaderPass;
  private sun!: THREE.DirectionalLight;
  private rimA!: THREE.DirectionalLight;
  private rimB!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private flashLight!: THREE.PointLight;
  private dynLights: THREE.PointLight[] = [];
  private skyDome!: THREE.Mesh;
  private envMap!: THREE.Texture;
  private fog = new THREE.FogExp2(0x0d182a, 0.0155);
  private ground!: Reflector;
  private groundUniforms!: typeof WetGroundShader.uniforms;
  private buckets = new Map<string, Bucket>();
  private geos: Record<Kind, THREE.BufferGeometry>;
  private mats: Record<MatKind, THREE.Material> = {} as Record<MatKind, THREE.Material>;
  private ribbons: RibbonSpec[] = [];
  private ribbonGeo!: THREE.BufferGeometry;
  private ribbonPos!: Float32Array;
  private ribbonCol!: Float32Array;
  private ribbonCap = 0;
  private particleGeo!: THREE.InstancedBufferGeometry;
  private particlePos!: THREE.InstancedBufferAttribute;
  private particleCol!: THREE.InstancedBufferAttribute;
  private tmpM = new THREE.Matrix4();
  private tmpP = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private tmpS = new THREE.Vector3();
  private tmpQ2 = new THREE.Quaternion();
  private tmpDir = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private sunVec = new THREE.Vector3();
  private ribbonMesh: THREE.Mesh | null = null;
  private particleMesh: THREE.Mesh | null = null;
  private rain!: THREE.LineSegments;
  private shafts: THREE.Mesh[] = [];
  private shaftMats: THREE.ShaderMaterial[] = [];
  private lowPower: boolean;
  private rainDrops = 1600;
  /** Effect cost tier: 0 = full, 1 = light, 2 = lightest. Render resolution never changes. */
  private quality = -1;
  private baseQuality = 0;
  private lastT = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.lowPower = (navigator.maxTouchPoints ?? 0) > 0 || window.matchMedia('(pointer: coarse)').matches;
    this.webgl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.webgl.setPixelRatio(1);
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.02;
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFSoftShadowMap;

    // ---- geometries
    this.geos = {
      cube: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(0.5, 20, 14),
      capsule: new THREE.CapsuleGeometry(0.25, 0.5, 5, 12),
      cone: new THREE.ConeGeometry(0.5, 1, 16),
    };

    // ---- PBR material library with procedural textures + triplanar tiling
    const facadeTex = makeFacadeTextures();
    const facadeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: facadeTex.map, emissive: 0xffffff, emissiveMap: facadeTex.emissive, emissiveIntensity: 1.8,
      roughness: 0.68, metalness: 0.08, envMapIntensity: 0.55,
    });
    this.mats.facade = facadeMat;
    this.mats.emissive = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    for (const name of Object.keys(MAT_DEFS) as MatName[]) {
      const def = MAT_DEFS[name];
      const tex = makeTexSet(name, name === 'brick' || name === 'concrete' || name === 'stone' ? 384 : 256);
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff, map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughMap,
        roughness: 1.0, metalness: def.metal, envMapIntensity: def.env,
        normalScale: new THREE.Vector2(name === 'brick' || name === 'stone' ? 1.15 : 0.85, name === 'brick' || name === 'stone' ? 1.15 : 0.85),
      });
      m.name = name;
      triplanar(m, def.tri);
      this.mats[name] = m;
    }

    // ---- sky dome + environment
    const pmrem = new THREE.PMREMGenerator(this.webgl);
    const envScene = makeEnvScene();
    this.envMap = pmrem.fromScene(envScene, 0.035).texture;
    envScene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.72;
    pmrem.dispose();

    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(320, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uTime: { value: 0 }, uFlash: { value: 0 } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 wp = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: SKY_FRAG,
      }),
    );
    this.skyDome.frustumCulled = false; this.skyDome.renderOrder = -100;
    this.scene.add(this.skyDome);
    this.scene.fog = this.fog;

    // ---- lights
    this.sun = new THREE.DirectionalLight(0xbfd4ff, 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -15; sc.right = 15; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 70;
    this.sun.shadow.bias = -0.00035; this.sun.shadow.normalBias = 0.03;
    this.sun.target.position.set(0, 0.8, 0.4);
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.rimA = new THREE.DirectionalLight(0x6fe0ff, 1.45); this.rimA.position.set(-7, 5.5, -9); this.rimA.target.position.set(0, 1.1, 0.4);
    this.rimB = new THREE.DirectionalLight(0xff5fae, 1.2); this.rimB.position.set(8, 4.2, -7); this.rimB.target.position.set(0, 1.0, 0.4);
    this.scene.add(this.rimA, this.rimA.target, this.rimB, this.rimB.target);
    this.hemi = new THREE.HemisphereLight(0x40588c, 0x2a2228, 0.55);
    this.scene.add(this.hemi);
    for (let i = 0; i < MAX_DYN_LIGHTS; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 20, 2);
      l.position.set(0, 2, 2);
      this.scene.add(l); this.dynLights.push(l);
    }
    this.flashLight = this.dynLights[0];

    // ---- wet reflective ground
    const rw = this.lowPower ? 384 : 640;
    const rh = Math.round(rw * 9 / 16);
    this.ground = new Reflector(new THREE.PlaneGeometry(150, 140), {
      textureWidth: rw, textureHeight: rh, clipBias: 0.004, multisample: 0, color: 0xffffff,
      shader: WetGroundShader as any,
    });
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, 0.004, 7);
    this.ground.matrixAutoUpdate = false; this.ground.updateMatrix();
    this.groundUniforms = (this.ground.material as THREE.ShaderMaterial).uniforms as typeof WetGroundShader.uniforms;
    this.scene.add(this.ground);

    // ---- camera-facing particle quads
    const pg = new THREE.InstancedBufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    pg.setIndex([0, 1, 2, 2, 1, 3]);
    this.particlePos = new THREE.InstancedBufferAttribute(new Float32Array(PARTICLE_MAX * 4), 4); this.particlePos.setUsage(THREE.DynamicDrawUsage);
    this.particleCol = new THREE.InstancedBufferAttribute(new Float32Array(PARTICLE_MAX * 4), 4); this.particleCol.setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('aPosSize', this.particlePos); pg.setAttribute('aColor', this.particleCol);
    pg.instanceCount = 0;
    this.particleGeo = pg;
    const particleMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { uCamR: { value: new THREE.Vector3(1, 0, 0) }, uCamU: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: `attribute vec4 aPosSize; attribute vec4 aColor; uniform vec3 uCamR, uCamU; varying vec2 vUv; varying vec4 vColor;
        void main(){ vUv = position.xy; vec3 wp = aPosSize.xyz + (uCamR * position.x + uCamU * position.y) * aPosSize.w; vColor = aColor; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vColor; void main(){ float r = length(vUv); if (r > 1.0) discard; float soft = smoothstep(1.0, 0.15, r); float core = smoothstep(0.55, 0.0, r); gl_FragColor = vec4(vColor.rgb * (soft * 0.6 + core * 0.9), vColor.a * soft); }`,
    });
    this.particleMesh = new THREE.Mesh(pg, particleMat);
    this.particleMesh.frustumCulled = false; this.particleMesh.renderOrder = 20;
    this.scene.add(this.particleMesh);

    // ---- ribbons
    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `attribute vec4 aColor; varying vec4 vColor; void main(){ vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec4 vColor; void main(){ gl_FragColor = vColor; }`,
    }));
    this.ribbonMesh.frustumCulled = false; this.ribbonMesh.renderOrder = 21;
    this.ribbonMesh.visible = false;
    this.scene.add(this.ribbonMesh);

    // ---- rain streak lines (always around the camera)
    const DROPS = this.lowPower ? 900 : 1600;
    this.rainDrops = DROPS;
    const rp = new Float32Array(DROPS * 2 * 3), rs = new Float32Array(DROPS * 2), rt = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const x = (h2(i, 1, 9) - 0.5) * 22, y = h2(i, 2, 9) * 16, z = (h2(i, 3, 9) - 0.5) * 22;
      for (let k = 0; k < 2; k++) { const o = i * 2 + k; rp[o * 3] = x; rp[o * 3 + 1] = y; rp[o * 3 + 2] = z; rs[o] = h2(i, 5, 9); rt[o] = k; }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('aSeed', new THREE.BufferAttribute(rs, 1));
    rg.setAttribute('aTip', new THREE.BufferAttribute(rt, 1));
    const rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.42 }, uColor: { value: new THREE.Color(0.42, 0.56, 0.82) } },
      vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG,
    });
    this.rain = new THREE.LineSegments(rg, rainMat);
    this.rain.frustumCulled = false; this.rain.renderOrder = 30;
    this.scene.add(this.rain);

    // ---- volumetric light shafts (fake god rays from the skyline neon)
    const shaftGeo = new THREE.CylinderGeometry(0.5, 5.6, 15, 24, 1, true);
    const shaftDefs: { x: number; z: number; rx: number; rz: number; col: number; k: number }[] = [
      { x: -4.6, z: -3.4, rx: 0.28, rz: 0.1, col: 0xff4fae, k: 0.11 },
      { x: 1.1, z: -3.0, rx: 0.24, rz: -0.06, col: 0x59d6ff, k: 0.09 },
      { x: 5.6, z: -3.6, rx: 0.26, rz: -0.14, col: 0xffa24a, k: 0.075 },
    ];
    for (const sd of shaftDefs) {
      const sm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uColor: { value: new THREE.Color(sd.col) }, uTime: { value: 0 }, uIntensity: { value: sd.k } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: SHAFT_FRAG,
      });
      const m = new THREE.Mesh(shaftGeo, sm);
      m.position.set(sd.x, 6.2, sd.z); m.rotation.set(sd.rx, 0, sd.rz); m.renderOrder = 15; m.frustumCulled = false;
      this.scene.add(m); this.shafts.push(m); this.shaftMats.push(sm);
    }

    // ---- post chain: HDR render -> bloom -> ACES/sRGB -> FXAA -> film grade
    this.composer = new EffectComposer(this.webgl);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(960, 540), 0.42, 0.55, 0.98);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fxaa = new ShaderPass(FXAAShader); this.composer.addPass(this.fxaa);
    this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade);
    this.baseQuality = this.lowPower ? 1 : 0;
    this.setQuality(this.baseQuality);
  }

  get qualityTier(): number { return Math.max(0, this.quality); }
  get minQualityTier(): number { return this.baseQuality; }

  /** Switch effect-cost tier (0 full, 1 light, 2 lightest). Sharpness wins: DPR / render size are never reduced. */
  setQuality(q: number) {
    const nq = Math.max(this.baseQuality, Math.min(2, Math.round(q)));
    if (nq === this.quality) return;
    this.quality = nq;
    const sm = nq === 0 ? (this.lowPower ? 1024 : 2048) : nq === 1 ? 1024 : 512;
    if (this.sun.shadow.mapSize.x !== sm) {
      this.sun.shadow.mapSize.set(sm, sm);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.applyQualitySizes();
  }

  private applyQualitySizes() {
    const q = Math.max(0, this.quality);
    // fewer rain streaks on lighter tiers
    const dropK = q === 0 ? 1 : q === 1 ? 0.55 : 0.3;
    this.rain.geometry.setDrawRange(0, Math.max(120, Math.round(this.rainDrops * dropK)) * 2);
    // bloom glow is blurry by nature: blur it at half resolution on lighter tiers (same look, less fill cost)
    if (this.bloom) {
      const bk = q === 0 ? 1 : 0.5;
      this.bloom.setSize(Math.max(2, Math.floor(this.width * bk)), Math.max(2, Math.floor(this.height * bk)));
    }
    // planar reflection RT stays small: wet ground reflections are soft anyway
    const rw = q === 0 ? (this.lowPower ? 384 : Math.min(768, Math.max(448, Math.round(this.width * 0.5)))) : q === 1 ? 320 : 224;
    const rh = Math.max(140, Math.round(rw * this.height / Math.max(1, this.width)));
    if (this.ground) this.ground.getRenderTarget().setSize(rw, rh);
    // FXAA only where pixels are sparse (1x screens); at 2x-3x native DPR it only softens edges
    if (this.fxaa) this.fxaa.enabled = this.dpr < 1.5;
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.width = Math.max(1, Math.floor(cssW * dpr));
    this.height = Math.max(1, Math.floor(cssH * dpr));
    this.dpr = dpr;
    this.webgl.setPixelRatio(dpr);
    this.webgl.setSize(cssW, cssH, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(cssW, cssH);
    this.camera.aspect = cssW / Math.max(1, cssH);
    this.camera.updateProjectionMatrix();
    (this.fxaa.material as THREE.ShaderMaterial).uniforms.resolution.value.set(this.width, this.height);
    this.applyQualitySizes();
  }

  private bucket(kind: Kind, matKind: MatKind): Bucket {
    const key = kind + ':' + matKind;
    let b = this.buckets.get(key);
    if (!b) {
      const casts = matKind !== 'emissive' && !(matKind === 'glass');
      b = new Bucket(this.scene, this.geos[kind], this.mats[matKind], casts);
      this.buckets.set(key, b);
    }
    return b;
  }

  private addInst(kind: Kind, o: InstOpts, pos: THREE.Vector3, quat: THREE.Quaternion, scl: THREE.Vector3) {
    const gloss = o.gloss ?? 0.25;
    let mk: MatKind;
    if (o.matId === 1) mk = 'emissive';
    else if (o.matId === 3) mk = 'facade';
    else if (o.mat) mk = o.mat;
    else mk = gloss >= 0.68 ? 'metal' : gloss >= 0.34 ? 'paint' : 'concrete';
    this.tmpM.compose(pos, quat, scl);
    let r = o.color[0], g = o.color[1], b = o.color[2];
    if (mk === 'emissive') { const k = o.intensity ?? 1; r *= k; g *= k; b *= k; }
    else if (mk === 'facade') {
      // facade material carries its own wall/window colours: instance colour only picks a building tone
      const t = h2(Math.round((o.seed ?? 1) * 37), 5, 3);
      const warm = h2(Math.round((o.seed ?? 1) * 53), 8, 7) > 0.5;
      const k = 0.62 + t * 0.42;
      r = k * (warm ? 1.04 : 0.92); g = k * 0.98; b = k * (warm ? 0.9 : 1.06);
    }
    this.bucket(kind, mk).add(this.tmpM, r, g, b);
  }
  begin() {
    for (const b of this.buckets.values()) b.begin();
    this.ribbons.length = 0;
  }
  setSkin(_key: string, _data: SkinData) { /* fighters are real models, see characters.ts */ }
  drawSkin(_key: string, _bones: Float32Array) { /* no-op */ }
  cube(pos: Vec3, scale: Vec3, o: InstOpts) {
    this.tmpP.set(pos[0], pos[1], pos[2]); this.tmpS.set(scale[0], scale[1], scale[2]);
    if (o.rot) this.tmpQ.setFromEuler(new THREE.Euler(o.rot[0], o.rot[1], o.rot[2])); else this.tmpQ.identity();
    this.addInst('cube', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  sphere(pos: Vec3, diam: number | Vec3, o: InstOpts) {
    this.tmpP.set(pos[0], pos[1], pos[2]);
    if (typeof diam === 'number') this.tmpS.set(diam, diam, diam); else this.tmpS.set(diam[0], diam[1], diam[2]);
    if (o.rot) this.tmpQ.setFromEuler(new THREE.Euler(o.rot[0], o.rot[1], o.rot[2])); else this.tmpQ.identity();
    this.addInst('sphere', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  capsule(a: Vec3, b: Vec3, r: number, o: InstOpts, r2?: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
    this.tmpDir.set(dx / len, dy / len, dz / len);
    this.tmpQ.setFromUnitVectors(this.up, this.tmpDir);
    this.tmpP.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.tmpS.set(r * 4, len, (r2 ?? r) * 4);
    this.addInst('capsule', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  cone(base: Vec3, tip: Vec3, r: number, o: InstOpts) {
    const dx = tip[0] - base[0], dy = tip[1] - base[1], dz = tip[2] - base[2];
    const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
    this.tmpDir.set(dx / len, dy / len, dz / len);
    this.tmpQ.setFromUnitVectors(this.up, this.tmpDir);
    this.tmpP.set((base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2);
    this.tmpS.set(r * 2, len, r * 2);
    this.addInst('cone', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  ribbon(spec: RibbonSpec) { if (spec.pts.length >= 2) this.ribbons.push(spec); }

  private buildRibbonData(camPos: Vec3): number {
    const out: number[] = [];
    for (const rb of this.ribbons) {
      const pts = rb.pts, n = pts.length;
      const sides: [number, number, number][] = [];
      for (let i = 0; i < n; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
        const tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2];
        const vx = pts[i][0] - camPos[0], vy = pts[i][1] - camPos[1], vz = pts[i][2] - camPos[2];
        let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
        const sl = Math.hypot(sx, sy, sz) || 1;
        sx /= sl; sy /= sl; sz /= sl;
        sides.push([sx, sy, sz]);
      }
      const vert = (i: number, sign: number): number[] => {
        const w = (rb.widths[i] ?? 0.1) * 0.5, p = pts[i], s = sides[i];
        const c = rb.colors[i] ?? [1, 1, 1, 1];
        const a = Math.max(0, Math.min(1, c[3]));
        return [p[0] + s[0] * w * sign, p[1] + s[1] * w * sign, p[2] + s[2] * w * sign, c[0] * a, c[1] * a, c[2] * a, rb.additive ? 0 : a];
      };
      for (let i = 0; i < n - 1; i++) {
        const a = vert(i, -1), b = vert(i, 1), c = vert(i + 1, 1), d = vert(i + 1, -1);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    const verts = out.length / 7;
    if (!verts) return 0;
    if (verts > this.ribbonCap) {
      this.ribbonCap = Math.max(verts, 6000);
      this.ribbonPos = new Float32Array(this.ribbonCap * 3);
      this.ribbonCol = new Float32Array(this.ribbonCap * 4);
      this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPos, 3).setUsage(THREE.DynamicDrawUsage));
      this.ribbonGeo.setAttribute('aColor', new THREE.BufferAttribute(this.ribbonCol, 4).setUsage(THREE.DynamicDrawUsage));
    }
    for (let i = 0; i < verts; i++) {
      this.ribbonPos[i * 3] = out[i * 7]; this.ribbonPos[i * 3 + 1] = out[i * 7 + 1]; this.ribbonPos[i * 3 + 2] = out[i * 7 + 2];
      this.ribbonCol[i * 4] = out[i * 7 + 3]; this.ribbonCol[i * 4 + 1] = out[i * 7 + 4]; this.ribbonCol[i * 4 + 2] = out[i * 7 + 5]; this.ribbonCol[i * 4 + 3] = out[i * 7 + 6];
    }
    this.ribbonGeo.setDrawRange(0, verts);
    (this.ribbonGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    return verts;
  }

  render(env: FrameEnv, particles: Float32Array, particleCount: number) {
    const cam = env.camera;
    const plaza = env.day > 0.5;
    this.lastT = env.time;
    // camera
    this.camera.fov = (cam.fov * 180) / Math.PI;
    this.camera.aspect = env.aspect;
    this.camera.near = 0.08; this.camera.far = 460;
    this.camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    if (cam.roll) this.camera.rotateZ(cam.roll);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    // ---- atmosphere
    const fogCol = plaza ? new THREE.Color(0.035, 0.058, 0.105) : new THREE.Color(0.026, 0.043, 0.085);
    this.fog.color.copy(fogCol);
    this.fog.density = plaza ? 0.0135 : 0.0145;
    this.scene.environmentIntensity = plaza ? 0.72 : 0.7;
    const skyU = (this.skyDome.material as THREE.ShaderMaterial).uniforms;
    skyU.uTime.value = env.time; skyU.uFlash.value = env.skyFlash;
    this.skyDome.position.set(cam.pos[0], 0, cam.pos[2]);

    // ---- lights: cool moon key + cyan/magenta skyline rims + soft ambient
    this.sunVec.set(env.sunDir[0], env.sunDir[1], env.sunDir[2]).normalize();
    const sc = env.sunColor;
    const smax = Math.max(0.001, Math.max(sc[0], sc[1], sc[2]));
    this.sun.color.setRGB(sc[0] / smax, sc[1] / smax, sc[2] / smax);
    this.sun.intensity = 2.35;
    this.sun.position.copy(this.sunVec).multiplyScalar(30).add(this.sun.target.position);
    this.sun.target.position.set(env.camera.target[0] * 0.5, 0.6, 0.3);
    this.sun.target.updateMatrixWorld();
    this.rimA.color.setRGB(0.42, 0.86, 1.0); this.rimA.intensity = plaza ? 1.45 : 1.15;
    this.rimB.color.setRGB(1.0, 0.36, 0.72); this.rimB.intensity = plaza ? 1.2 : 1.05;
    this.hemi.color.setRGB(0.26, 0.36, 0.62); this.hemi.groundColor.setRGB(0.18, 0.14, 0.18); this.hemi.intensity = 0.62;
    this.webgl.toneMappingExposure = env.exposure;

    // neon point-light pool from the main loop (key fill, sign pools, awakenings, impact flashes)
    const lights = env.lights;
    for (let i = 0; i < MAX_DYN_LIGHTS; i++) {
      const l = this.dynLights[i];
      const src = lights[i];
      if (!src) { l.intensity = 0; continue; }
      const c = src.color;
      const avg = (c[0] + c[1] + c[2]) / 3;
      l.color.setRGB(c[0] / Math.max(0.001, avg), c[1] / Math.max(0.001, avg), c[2] / Math.max(0.001, avg));
      l.intensity = avg * 15;
      l.distance = Math.max(6, src.radius * 1.7);
      l.decay = 2;
      l.position.set(src.pos[0], src.pos[1], src.pos[2]);
    }
    if (env.flash > 0) {
      // impact flash aims from the flash colour, overriding the first pool light when no closer one exists
      this.dynLights[MAX_DYN_LIGHTS - 1].color.setRGB(env.flashColor[0], env.flashColor[1], env.flashColor[2]);
      this.dynLights[MAX_DYN_LIGHTS - 1].intensity = Math.max(this.dynLights[MAX_DYN_LIGHTS - 1].intensity, env.flash * 10);
    }

    // ---- wet ground
    const allowEnv = this.stage === '' || this.stage === 'inst';
    this.ground.visible = allowEnv;
    const gu = this.groundUniforms;
    gu.uTime.value = env.time;
    gu.uMode.value = plaza ? 0 : 1;
    gu.uFlash.value = env.skyFlash + env.flash * 2;
    gu.uFogDensity.value = this.fog.density;
    gu.uFogColor.value.copy(fogCol);
    gu.uAmbient.value.setRGB(plaza ? 0.34 : 0.32, plaza ? 0.38 : 0.36, plaza ? 0.5 : 0.46);
    gu.uContact.value.set(env.shadows[0], 0.05, env.shadows[1], 0.05);

    // ---- light shafts + rain
    for (let i = 0; i < this.shafts.length; i++) {
      const sm = this.shafts[i];
      sm.visible = allowEnv && this.stage !== 'fx' && this.quality < 2;
      const u = this.shaftMats[i].uniforms;
      u.uTime.value = env.time + i * 2.1;
      u.uIntensity.value = (plaza ? [0.06, 0.046, 0.038] : [0.045, 0.035, 0.06])[i] * (0.75 + 0.25 * Math.sin(env.time * 0.35 + i * 1.7)) + env.flash * 0.06;
    }
    (this.rain.material as THREE.ShaderMaterial).uniforms.uTime.value = env.time;
    (this.rain.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (0.36 + env.rain * 0.22) * (this.lowPower ? 0.85 : 1);
    this.rain.visible = allowEnv && env.rain > 0.02 && this.stage !== 'fx';

    // ---- bloom + post uniforms
    this.bloom.strength = env.bloom * (plaza ? 0.8 : 0.7);
    this.bloom.radius = 0.55; this.bloom.threshold = 0.98;
    const gr = this.grade.uniforms;
    gr.uTime.value = env.time;
    gr.uFlash.value = env.flash;
    gr.uFlashColor.value.set(env.flashColor[0], env.flashColor[1], env.flashColor[2]);
    gr.uSat.value = 0.98 + env.awakenAmt * 0.08 - env.finalBlow * 0.12;
    gr.uContrast.value = 1.06 + env.finalBlow * 0.04;
    gr.uVignette.value = 0.62 + env.finalBlow * 0.12;

    // finalize instance buckets
    for (const b of this.buckets.values()) { if (allowEnv) b.finalize(); else { b.count = 0; b.finalize(); } }

    // particles
    if (this.particleMesh) {
      const n = Math.min(particleCount, PARTICLE_MAX);
      if (n > 0) {
        const pa = this.particlePos.array as Float32Array, ca = this.particleCol.array as Float32Array;
        for (let i = 0; i < n; i++) {
          const s = i * 8, d = i * 4;
          pa[d] = particles[s]; pa[d + 1] = particles[s + 1]; pa[d + 2] = particles[s + 2]; pa[d + 3] = particles[s + 3];
          ca[d] = particles[s + 4]; ca[d + 1] = particles[s + 5]; ca[d + 2] = particles[s + 6]; ca[d + 3] = particles[s + 7];
        }
        this.particlePos.needsUpdate = true; this.particleCol.needsUpdate = true;
        this.particleGeo.instanceCount = n;
        const e = this.camera.matrixWorld.elements;
        const u = (this.particleMesh.material as THREE.ShaderMaterial).uniforms;
        u.uCamR.value.set(e[0], e[1], e[2]); u.uCamU.value.set(e[4], e[5], e[6]);
        this.particleMesh.visible = true;
      } else this.particleMesh.visible = false;
    }
    if (this.ribbonMesh) {
      const v = this.buildRibbonData(cam.pos);
      this.ribbonMesh.visible = v > 0;
    }

    this.composer.render();
  }
}
