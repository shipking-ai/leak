// The Battlegrounds roof in 3D, built from the same layout the simulation collides with (map.ts). Surfaces and
// props are Poly Haven scans (CC0); the surrounding blocks are generated so every edge has a real drop behind it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAP, HALF, MAPS, PROP, PropKind, PROPS, SOLIDS, TANK } from './map';
import { Yard } from './yard';
import { RAIN_TIME, RIPPLES, WET } from '../engine/rain';

const BASE = import.meta.env.BASE_URL;
export const M = (x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
export const PROP_SCALE: Record<PropKind, number> = { crate: 1.05, barrel: 1.12, drum: 1.15, gas: 1.45, ac: 1.4, barrier: 1, bin: 1.12, generator: 1.4, utility: 1.2, bags: 1.45 };

/** Box whose UVs are in metres, so every wall shows the scan at the same size. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, uv = 0.33): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); t.setXY(i, (ax > 0.5 ? p.getZ(i) : p.getX(i)) * uv, (ay > 0.5 ? p.getZ(i) : p.getY(i)) * uv); }
  return g;
}

/** Our scans store normal XY plus roughness in one texture. */
export function surface(d: THREE.Texture, n: THREE.Texture, o: { tint?: number; rough?: number; metal?: number; grime?: number; wet?: number; /** roughness of standing water */ gloss?: number } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: d, normalMap: n, color: o.tint ?? 0xffffff, metalness: o.metal ?? 0, roughness: o.rough ?? 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGrime = { value: o.grime ?? 0.35 }; s.uniforms.uWetness = WET; s.uniforms.uRainT = RAIN_TIME;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vWp; uniform float uGrime, uWetness, uRainT; float gUp;
      float gh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); } ${RIPPLES}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float w = gn(vec2(vWp.x + vWp.z, vWp.y * 0.18) * 2.3) * 0.6 + gn(vWp.xz * 0.45 + vWp.y) * 0.4; float foot = smoothstep(0.55, 0.0, vWp.y) * 0.5; diffuseColor.rgb *= 1.0 - uGrime * clamp(w * 0.9 + foot, 0.0, 1.0); gUp = smoothstep(0.6, 0.95, abs(normalize(cross(dFdx(vWp), dFdy(vWp))).y)); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0 - uWetness * mix(0.14, 0.34, gUp);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D(normalMap, vNormalMapUv).b; /*deck*/' + (o.wet ? ` float gWet = smoothstep(${(1 - o.wet).toFixed(2)}, ${(1.12 - o.wet).toFixed(2)}, gn(vWp.xz * 0.21) * 0.7 + gn(vWp.xz * 0.9) * 0.3); roughnessFactor = mix(roughnessFactor, ${(o.gloss ?? 0.07).toFixed(2)}, gWet * 0.85); diffuseColor.rgb *= 1.0 - gWet * 0.42;` : '') + ' roughnessFactor *= 1.0 - 0.4 * uWetness * gUp;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + (o.gloss ? '\n reflectedLight.directSpecular /= 1.0 + 3.0 * max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.b);' : ''))
      .replace('#include <normal_fragment_maps>', 'vec3 mapN; mapN.xy = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale' + (o.wet ? ' * (1.0 - gWet * 0.9)' : '') + '; mapN.xy = mapN.xy * (1.0 - 0.35 * uWetness * gUp) + ripples(vWp.xz) * smoothstep(0.03, 0.008, length(fwidth(vWp.xz))) * uWetness * gUp * ' + (o.wet ? 'max(0.12, gWet)' : '0.12') + '; mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);');
  };
  // three.js tells shaders apart by the text above, which is the same for every surface; the options have to be part of the key
  m.customProgramCacheKey = () => `surface ${o.wet ?? 0} ${o.gloss ?? 0}`;
  return m;
}

/** Paint on the deck: worn court markings, keep-clear hatching and stencils. R = white, G = signal orange. */
function paintMask(): THREE.CanvasTexture {
  const W = 2048, H = 1593, k = W / (HALF.x * 2), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const X = (x: number) => (x + HALF.x) * k, Z = (z: number) => (z + HALF.z) * k; g.lineCap = 'butt';
  g.strokeStyle = '#f00'; g.lineWidth = 0.16 * k; g.beginPath(); g.arc(X(0), Z(0), 5.4 * k, 0, 7); g.stroke(); g.lineWidth = 0.07 * k; g.beginPath(); g.arc(X(0), Z(0), 5.05 * k, 0, 7); g.stroke();
  g.strokeRect(X(-9), Z(-9.6), 18 * k, 19.2 * k); g.beginPath(); g.moveTo(X(-9), Z(0)); g.lineTo(X(-5.4), Z(0)); g.moveTo(X(5.4), Z(0)); g.lineTo(X(9), Z(0)); g.stroke();
  g.fillStyle = '#f00'; g.save(); g.translate(X(0), Z(0.15)); g.scale(1, 1.12); g.font = `800 ${6.6 * k}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('14', 0, 0); g.globalCompositeOperation = 'destination-out'; for (const x of [-1.27, 1.2]) g.fillRect(x * k, -4 * k, 0.16 * k, 8 * k); g.restore();
  g.save(); g.beginPath(); g.rect(X(GAP.x0 - 0.6), Z(12.2), (GAP.x1 - GAP.x0 + 1.2) * k, 1.8 * k); g.clip(); g.strokeStyle = '#0f0'; g.lineWidth = 0.42 * k; for (let i = -4; i < 14; i++) { g.beginPath(); g.moveTo(X(-6 + i * 0.95), Z(14.4)); g.lineTo(X(-3.4 + i * 0.95), Z(11.8)); g.stroke(); } g.restore();
  g.font = `700 ${0.95 * k}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.fillStyle = '#0f0'; g.fillText('KEEP CLEAR', X(0.1), Z(11.55)); g.fillStyle = '#f00'; g.save(); g.translate(X(9.2), Z(-5.9)); g.fillText('STAIR B', 3 * k, 0); g.restore();
  g.save(); g.translate(X(-9.75), Z(0)); g.rotate(-Math.PI / 2); g.fillText('PLANT DECK', 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
}
/** The hoarding over the north wall: a big pasted poster, sun-bleached and torn. */
export function poster(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 640; const g = c.getContext('2d')!; g.fillStyle = '#d8432b'; g.fillRect(0, 0, 1536, 640);
  g.fillStyle = '#efe8da'; g.font = '800 640px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textBaseline = 'alphabetic'; { const w = g.measureText('LEAK').width; g.save(); g.translate(48, 545); g.scale(1400 / w, 1.06); g.fillText('LEAK', 0, 0); g.restore(); }
  g.fillStyle = '#17130f'; g.fillRect(0, 578, 1536, 62); g.fillStyle = '#efe8da'; g.font = '600 40px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText('Roof 14. Every night until somebody stays down.', 56, 623);
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(20,14,10,${0.05 + r() * 0.06})`; g.fillRect(i * 192 - 1, 0, 3, 640); } for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '235,226,210' : '30,20,15'},${r() * 0.1})`; const x = r() * 1536; g.fillRect(x, r() * 640, 1 + r() * 5, 20 + r() * 190); }
  g.fillStyle = '#8f8a82'; for (const [x, y, w] of [[1390, 0, 146], [0, 470, 60], [700, 0, 90]]) { g.beginPath(); g.moveTo(x, y); for (let i = 0; i <= 8; i++) g.lineTo(x + (w * i) / 8, y + 20 + r() * 80 * Math.sin((i / 8) * Math.PI)); g.lineTo(x + w, y); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** What the distance fades to, and the share of windows left dark. Both follow the sky of the match. */
export const HAZE = { value: new THREE.Color(0.115, 0.108, 0.125) }, DARK = { value: 0.9 };
/** Blocks of flats and offices with some windows lit. `shift` is how far the whole row has moved along x. */
export function towers(shift: { value: number } = { value: 0 }) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    mat.onBeforeCompile = (sh) => { sh.uniforms.uShift = shift; sh.uniforms.uHaze = HAZE; sh.uniforms.uDark = DARK;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn; flat varying float vId;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n { mat4 q = modelMatrix * instanceMatrix; vWp = (q * vec4(position, 1.0)).xyz; vWn = normal; vId = fract(instanceMatrix[3][0] * 0.137 + instanceMatrix[3][2] * 0.071); }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n uniform float uShift, uDark; uniform vec3 uHaze; varying vec3 vWp, vWn; flat varying float vId; float ch(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } vec3 gLit;')
        .replace('#include <map_fragment>', `gLit = vec3(0.0); if (abs(vWn.y) < 0.5) { vec2 u = vec2(abs(vWn.x) > 0.5 ? vWp.z : vWp.x - uShift, vWp.y) / vec2(2.4 + vId * 1.6, 3.4); vec2 id = floor(u), f = fract(u); vec2 aa = fwidth(u) * 1.2; float soft = clamp(max(aa.x, aa.y) * 1.4, 0.0, 1.0);
            float win = smoothstep(0.17 - aa.x, 0.17 + aa.x, f.x) * smoothstep(0.83 + aa.x, 0.83 - aa.x, f.x) * smoothstep(0.24 - aa.y, 0.24 + aa.y, f.y) * smoothstep(0.84 + aa.y, 0.84 - aa.y, f.y); win = mix(win, 0.4, soft); float h = ch(id + vId * 91.0);
            diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.2 * ch(id * 1.7)), vec3(0.035, 0.045, 0.06) + uHaze * uHaze * 1.1, win * 0.88); diffuseColor.rgb *= 0.86 + 0.14 * step(0.06, f.y); float on = step(uDark, h) * win * (1.0 - soft * 0.8); gLit = mix(vec3(1.5, 0.82, 0.34), vec3(0.85, 0.95, 1.05), step(0.95, h)) * on * (0.45 + 0.8 * ch(id + 3.0)); }
          else diffuseColor.rgb *= 0.55;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gLit;')
        .replace('#include <opaque_fragment>', '{ float hz = 1.0 - exp(-max(0.0, length(vWp.xz) - 20.0) * 0.0062 - max(0.0, -vWp.y - 10.0) * 0.012); outgoingLight = mix(outgoingLight, uHaze, clamp(hz, 0.0, 0.96)); }\n #include <opaque_fragment>');
    };    return mat;
}

export interface RoofKit { lib: THREE.Object3D; street: THREE.Object3D; T: Record<string, THREE.Texture> }
let kitP: Promise<RoofKit> | null = null;
/** The scans every brawl map is built from, fetched once. */
export function roofKit(onProgress?: (f: number) => void): Promise<RoofKit> { kitP ??= fetchKit(onProgress); return kitP.then((k) => { onProgress?.(1); return k; }, (e) => { kitP = null; throw e; }); }
async function fetchKit(onProgress?: (f: number) => void): Promise<RoofKit> {
    const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder); gl.register((p) => { (p as unknown as { textureLoader: THREE.Loader }).textureLoader = new THREE.TextureLoader(); return { name: 'plain-images' }; });
    const tl = new THREE.TextureLoader(), names = ['floor', 'tar', 'wall', 'metal', 'brick', 'deck', 'lawn'], tex: Record<string, THREE.Texture> = {}; let done = 0; const tick = () => onProgress?.(++done / 16);
    const [glb, street] = await Promise.all([gl.loadAsync(`${BASE}assets/roof/props.glb`).then((g) => { tick(); return g; }), gl.loadAsync(`${BASE}assets/city/street.glb`).then((g) => { tick(); return g; }), document.fonts?.load('800 40px "Barlow Condensed"').catch(() => null), document.fonts?.load('600 40px "Barlow Condensed"').catch(() => null),
      ...names.flatMap((n) => ['d', 'n'].map((s) => tl.loadAsync(`${BASE}assets/roof/${n}_${s}.webp`).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (s === 'd') t.colorSpace = THREE.SRGBColorSpace; tex[n + s] = t; tick(); })))]) as [Awaited<ReturnType<GLTFLoader['loadAsync']>>, Awaited<ReturnType<GLTFLoader['loadAsync']>>, ...unknown[]];
    return { lib: glb.scene, street: street.scene, T: tex };
}

export class Roof {
  readonly group = new THREE.Group(); ready = false; yard!: Yard;
  private inst: { m: THREE.InstancedMesh; local: THREE.Matrix4; ids: number[] }[] = [];
  private time = { value: 0 }; private bulbs!: THREE.InstancedMesh; readonly lamps: THREE.PointLight[] = [];
  constructor(private lite: boolean) { this.group.visible = false; }

  async load(onProgress?: (f: number) => void) {
    if (this.ready) { onProgress?.(1); return; }
    const kit = await roofKit(onProgress); this.build(kit.lib, kit.street, kit.T); this.ready = true;
  }

  private build(lib: THREE.Object3D, street: THREE.Object3D, T: Record<string, THREE.Texture>) {
    const G = this.group; lib.updateMatrixWorld(true); street.updateMatrixWorld(true);
    const wall = surface(T.walld, T.walln, { tint: 0xb9b4ab, grime: 0.5 }), brick = surface(T.brickd, T.brickn, { tint: 0xd9c8bd, grime: 0.4 }), metal = surface(T.metald, T.metaln, { tint: 0xa9b3b0, metal: 0.55, rough: 0.8, grime: 0.55 }), cap = new THREE.MeshStandardMaterial({ color: 0x4a4b4a, metalness: 0.7, roughness: 0.55 }), dark = new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.6, roughness: 0.6 });
    const put = (g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material, shadow = true) => { const e = new THREE.Mesh(Array.isArray(g) ? mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)))! : g, m); e.castShadow = shadow; e.receiveShadow = true; G.add(e); return e; };

    // ---- deck
    const fm = surface(T.floord, T.floorn, { tint: 0xffffff, grime: 0.15 }), paint = paintMask(), prev = fm.onBeforeCompile;
    fm.onBeforeCompile = (s, r) => {
      prev.call(fm, s, r); Object.assign(s.uniforms, { uTar: { value: T.tard }, uTarN: { value: T.tarn }, uPaint: { value: paint } });
      s.fragmentShader = s.fragmentShader.replace('varying vec3 vWp;', 'varying vec3 vWp; uniform sampler2D uTar, uTarN, uPaint; float gTar, gPud, gInk;')
        .replace('#include <map_fragment>', `
          vec2 wp = vWp.xz; float big = gn(wp * 0.16 + 3.0) * 0.6 + gn(wp * 0.5) * 0.28 + gn(wp * 1.7) * 0.12; gTar = smoothstep(0.52, 0.56, big + 0.1 * smoothstep(9.0, 15.0, max(abs(wp.x) - 1.0, abs(wp.y) + 2.0)));
          vec2 pan = abs(fract(wp / 4.5) - 0.5) * 4.5; float joint = smoothstep(0.035, 0.012, 2.25 - max(pan.x, pan.y)) ;
          vec3 con = texture2D(map, vMapUv).rgb * vec3(1.9, 1.82, 1.7) * (0.74 + 0.5 * gn(floor(wp / 4.5) * 3.1)) * (0.8 + 0.4 * gn(wp * 0.7 + 9.0)); vec3 tar = texture2D(uTar, wp * 0.42).rgb * 0.85;
          vec3 a = mix(con * (1.0 - joint * 0.75), tar, gTar); vec4 pm = texture2D(uPaint, vec2(wp.x / ${(HALF.x * 2).toFixed(1)} + 0.5, 0.5 - wp.y / ${(HALF.z * 2).toFixed(1)}));
          float wear = smoothstep(0.3, 0.62, gn(wp * 3.0) * 0.5 + gn(wp * 11.0) * 0.3 + gn(wp * 0.8) * 0.35); gInk = max(pm.r, pm.g) * mix(0.18, 0.92, wear); a = mix(a, pm.g > pm.r ? vec3(0.72, 0.19, 0.05) : vec3(0.72, 0.7, 0.64), gInk);
          gPud = smoothstep(0.6 - 0.1 * uWetness, 0.72 - 0.07 * uWetness, gn(wp * 0.33 + 21.0) * 0.72 + gn(wp * 1.3) * 0.28); a *= mix(1.0, 0.5, gPud); float e = min(${HALF.x.toFixed(1)} - abs(wp.x), ${HALF.z.toFixed(1)} - abs(wp.y)); a *= mix(0.5, 1.0, smoothstep(0.0, 0.9, e)); diffuseColor.rgb = a;`)
        .replace('/*deck*/', 'roughnessFactor = mix(mix(texture2D(normalMap, vNormalMapUv).b, texture2D(uTarN, vWp.xz * 0.42).b, gTar), 0.62, gInk); roughnessFactor = mix(roughnessFactor, 0.07, gPud);').replace('* gUp * 0.12;', '* gUp * max(0.12, gPud);')
        .replace('mapN.xy = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0)', 'mapN.xy = (mix(texture2D(normalMap, vNormalMapUv).xy, texture2D(uTarN, vWp.xz * 0.42).xy, gTar) * 2.0 - 1.0) * (1.0 - 0.96 * gPud)');
    };
    put(box(-HALF.x, HALF.x, -0.5, 0, -HALF.z, HALF.z, 0.4), fm, false);
    put(box(-HALF.x - 0.45, HALF.x + 0.45, -48, -0.5, -HALF.z - 0.45, HALF.z + 0.45), brick, false);

    // ---- structures from the collision map
    const by: Record<string, THREE.BufferGeometry[]> = { concrete: [], brick: [], metal: [], parapet: [] }, caps: THREE.BufferGeometry[] = [];
    for (const s of SOLIDS) { if (!by[s.mat] || s.mat === 'parapet') continue; by[s.mat].push(box(s.x0, s.x1, s.b ?? 0, s.h, s.z0, s.z1)); if (s.b === undefined || s.mat === 'brick') caps.push(box(s.x0 - 0.09, s.x1 + 0.09, s.h - 0.07, s.h + 0.03, s.z0 - 0.09, s.z1 + 0.09)); }
    put([...by.concrete, ...by.parapet], wall); put(by.brick, brick); put(by.metal, metal); put(caps, cap);
    // broken edge: ragged parapet ends, loose blocks and bent bars
    const rub = (x: number, y: number, z: number, s: number, r: number) => { const g = new THREE.DodecahedronGeometry(s, 0), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 1.2, p.getY(i) * 0.75, p.getZ(i)); g.rotateY(r).rotateX(r * 0.6).translate(x, y, z); return g; };
    put([rub(GAP.x0, 0.3, 14.15, 0.42, 1), rub(GAP.x0 + 0.35, 0.1, 13.9, 0.26, 2), rub(GAP.x1, 0.34, 14.2, 0.44, 4), rub(GAP.x1 - 0.4, 0.08, 14, 0.22, 5), rub(GAP.x1 - 0.8, 0.04, 14.25, 0.15, 3), rub(GAP.x0 + 0.9, 0.04, 14.2, 0.14, 7), rub(GAP.x0, 0.75, 14.2, 0.25, 9), rub(GAP.x1 + 0.05, 0.72, 14.2, 0.24, 11)], wall);
    const bar = (x: number, y: number, z: number, ry: number, bend: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.4, 0.02, 0), new THREE.Vector3(0.8, bend, 0.1), new THREE.Vector3(1, bend * 2.1, 0.16)]), 8, 0.014, 5).rotateY(ry).translate(x, y, z);
    put([bar(GAP.x0, 0.55, 14.1, 0.15, 0.12), bar(GAP.x0, 0.35, 14.3, -0.2, -0.08), bar(GAP.x0, 0.8, 14.25, 0, 0.2), bar(GAP.x1, 0.6, 14.2, 3.0, -0.1), bar(GAP.x1, 0.4, 14.1, 3.3, 0.14)], new THREE.MeshStandardMaterial({ color: 0x5b3423, metalness: 0.6, roughness: 0.75 }));

    // ---- water tank
    const tk: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(TANK.r, TANK.r, TANK.h - 0.9, 28, 1).translate(TANK.x, 0.55 + (TANK.h - 0.9) / 2, TANK.z)]; for (const g of tk) { const u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 4, u.getY(i)); } put(tk, metal);
    put([new THREE.ConeGeometry(TANK.r + 0.15, 0.55, 28).translate(TANK.x, TANK.h - 0.08, TANK.z), ...[0.8, 1.7, 2.6].map((y) => new THREE.TorusGeometry(TANK.r + 0.02, 0.035, 6, 32).rotateX(Math.PI / 2).translate(TANK.x, y, TANK.z)), ...[0, 1, 2, 3].map((i) => box(TANK.x + (i & 1 ? 0.95 : -1.1), TANK.x + (i & 1 ? 1.1 : -0.95), 0, 0.6, TANK.z + (i & 2 ? 0.95 : -1.1), TANK.z + (i & 2 ? 1.1 : -0.95)))], cap);

    // ---- hoarding
    const bx = -2.6, bz = -HALF.z - 0.9, bw = 6.2, by0 = 2.1, by1 = 7.3, face = new THREE.Mesh(new THREE.PlaneGeometry(bw * 2, by1 - by0).translate(bx, (by0 + by1) / 2, bz + 0.12), new THREE.MeshStandardMaterial({ map: poster(), roughness: 0.82, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 })); face.receiveShadow = true; G.add(face);
    const struts: THREE.BufferGeometry[] = [box(bx - bw - 0.12, bx + bw + 0.12, by0 - 0.14, by0, bz, bz + 0.22), box(bx - bw - 0.12, bx + bw + 0.12, by1, by1 + 0.12, bz, bz + 0.22), box(bx - bw - 0.12, bx + bw + 0.12, by0 - 0.3, by0 - 0.24, bz + 0.1, bz + 0.85)]; for (let i = 0; i <= 4; i++) { const x = bx - bw + (i * bw) / 2; struts.push(box(x - 0.07, x + 0.07, -0.5, by1, bz - 0.12, bz + 0.02)); struts.push(new THREE.BoxGeometry(0.09, 6.2, 0.09).rotateX(0.5).translate(x, 3.6, bz - 1.4)); struts.push(box(x - 0.03, x + 0.03, by0 - 0.3, by0 - 0.24, bz, bz + 1.2)); } put(struts, dark);

    // ---- scanned dressing that never breaks
    const deco: [string, THREE.Matrix4][] = [
      ['door', M(12.55, 0, -7.36, 0, [1.55, 1.05, 1])], ['lamp', M(11.2, 2.15, -7.33, 0, 1.3)], ['lamp', M(14.1, 2.15, -7.33, 0, 1.3)], ['power', M(9.42, 1.6, -8.2, -1.57, 1.3)], ['utility', M(15.75, 0, -11, 1.57, 1.1)],
      ['light', M(9.4, 3.1, -7.6, 0.6, 1.4)], ['light', M(15.3, 3.1, -7.6, -0.5, 1.4)], ['light', M(11.9, 2.1, 5.7, -2.4, 1.4)], ['light', M(-10.8, 1.1, -4.9, 0.8, 1.4)],
      ['tyre', M(17.3, 0, 12.8, 0.4, 1.15, -1.57)], ['tyre', M(17.25, 0.17, 12.85, 1.4, 1.15, -1.57)], ['tyre', M(16.5, 0, 13.4, 0.1, 1.15, -1.57)], ['cement', M(-11, 0, 13.2, 0.4, 1.2)], ['cement', M(-10.9, 0.2, 13.2, 0.9, 1.2)], ['cement', M(-10.3, 0, 13.4, 1.3, 1.2)], ['cement', M(5.6, 0, 13.3, 0.2, 1.2)],
      ...[0, 1, 2].map((i): [string, THREE.Matrix4] => ['duct', M(-16.6, 1.1, -2.2 + i * 1.8, 0, 1)]), ...[0, 1, 2, 3].map((i): [string, THREE.Matrix4] => ['duct', M(-15.3 + i * 1.8, 0, -13.35, 1.57, 1)]), ...[0, 1, 2].map((i): [string, THREE.Matrix4] => ['duct', M(17.55, 0, -9.6 + i * 1.8, 0, 1)]),
      ...[0, 1, 2, 3].map((i): [string, THREE.Matrix4] => ['pipe', M(15.75, 0.4, 5.9 + i * 1.95, 0, 1, 1.57)]), ['pipe', M(9.35, 0, -7.55, 0, 1)], ['pipe', M(9.35, 1.95, -7.55, 0, [1, 0.6, 1])], ['pipe', M(-13.2, 0.35, 11.6, 0, 1, 1.57)],
    ];
    const cache = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; l: THREE.Matrix4 }[]>();
    const parts = (n: string) => { let r = cache.get(n); if (!r) { r = []; const h = lib.getObjectByName(n) ?? street.getObjectByName(n); h?.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) r!.push({ g: e.geometry, m: e.material as THREE.Material, l: e.matrixWorld.clone() }); }); cache.set(n, r); } return r; };
    const inst = (n: string, mats: THREE.Matrix4[], ids: number[]) => { for (const p of parts(n)) { const im = new THREE.InstancedMesh(p.g, p.m, mats.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; const t = new THREE.Matrix4(); mats.forEach((m, i) => im.setMatrixAt(i, t.multiplyMatrices(m, p.l))); G.add(im); if (ids.length) this.inst.push({ m: im, local: p.l, ids }); } };
    for (const n of new Set(deco.map((d) => d[0]))) inst(n, deco.filter((d) => d[0] === n).map((d) => d[1]), []);
    for (const k of new Set(PROPS.map((p) => p.k))) { const ids = PROPS.map((_, i) => i).filter((i) => PROPS[i].k === k); inst(k, ids.map((i) => this.propM(i)), ids); }

    this.yard = new Yard(T, this.lite, MAPS.roof); this.yard.build((n, m) => inst(n, m, [])); G.add(this.yard.group);

    // ---- festoon lights
    const wires: THREE.BufferGeometry[] = [], pts: THREE.Vector3[] = [], span = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) => { const c = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -sag, 0)), b); wires.push(new THREE.TubeGeometry(c, 20, 0.012, 4)); for (let i = 1; i < n; i++) pts.push(c.getPoint(i / n)); };
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), posts = [V(-9.8, 5, -8.6), V(-9.8, 5, 8.8), V(9.8, 5, 9.6)]; for (const p of posts) put(new THREE.CylinderGeometry(0.05, 0.07, 5, 8).translate(p.x, 2.5, p.z), dark);
    span(posts[0], V(9.6, 4.6, -7.6), 1.1, 13); span(posts[0], posts[1], 1.2, 12); span(posts[1], posts[2], 1.3, 13); span(posts[2], V(9.6, 4.6, -7.6), 1.2, 12); put(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 8).translate(9.6, 3.85, -7.6), dark); for (const p of [V(-12.7, 2.4, 20.2), V(12.7, 2.4, 20.2), V(12.7, 2.4, 34.7)]) put(new THREE.CylinderGeometry(0.05, 0.06, 4.8, 8).translate(p.x, 0, p.z), dark); { const a = V(-7.6, 0.6, 29.8), b = V(-12.7, 2.4, 20.2), c = V(12.7, 2.4, 20.2), d = V(12.7, 2.4, 34.7); span(b, c, 1, 22); span(c, d, 0.7, 13); span(a, c, 0.9, 18); span(a, d, 0.8, 18); span(b, a, 0.6, 9); } put(wires, dark, false);
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 3.1, 1.35) }), pts.length); pts.forEach((p, i) => this.bulbs.setMatrixAt(i, M(p.x, p.y - 0.12, p.z))); this.bulbs.frustumCulled = false; G.add(this.bulbs);
    for (const [x, y, z, i, c] of (this.lite ? [[12.6, 3, -6.5, 14, 0xffb670], [0, 1.4, 27, 18, 0xffbd78]] : [[12.6, 2.9, -6.4, 16, 0xffb670], [-9.4, 4.2, 0, 16, 0xffc182], [0, 4.2, -12.2, 26, 0xffd8ac], [0, 1.6, 27.5, 24, 0xffbd78], [8.5, 1, 29, 12, 0xffb066]]) as number[][]) { const l = new THREE.PointLight(c, i, 15, 1.6); l.position.set(x, y, z); G.add(l); this.lamps.push(l); }
    this.city();
  }

  /** Blocks around the roof, most of them lower, with offices still lit. */
  private city() {
    let s = 20261; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const list: [THREE.Matrix4, THREE.Color][] = [], cols = [0x8d7a68, 0xa09a8e, 0x6f6a66, 0x9c6e58, 0xb5a893, 0x5e6166];
    for (let gx = -7; gx <= 7; gx++) for (let gz = -7; gz <= 7; gz++) {
      const x = gx * 44 + (r() - 0.5) * 8, z = gz * 38 + (r() - 0.5) * 8; if (Math.abs(gx) < 1 && (gz === 0 || gz === 1)) continue; const d = Math.hypot(x, z), w = 25 + r() * 11, l = 21 + r() * 9, near = d < 60;
      const top = near ? -4 - r() * 17 : -7 - r() * 24; list.push([M(x, (top - 50) / 2, z, 0, [w, top + 50, l]), new THREE.Color(cols[Math.floor(r() * cols.length)]).multiplyScalar(0.34 + r() * 0.3)]);
      for (let i = 0, n = Math.floor(r() * 4); i < n; i++) list.push([M(x + (r() - 0.5) * w * 0.7, top + 1, z + (r() - 0.5) * l * 0.7, 0, [2 + r() * 5, 2 + r() * 3, 2 + r() * 4]), new THREE.Color(0x55524e)]);
    }
    const mat = towers();

    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length); list.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); im.frustumCulled = false; this.group.add(im);
    const st = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -49, 0), new THREE.MeshBasicMaterial({ color: 0x24211f })); this.group.add(st);
  }

  private propM(i: number, k = 1) { const p = PROPS[i]; return M(p.x, p.y ?? 0, p.z, p.yaw, PROP_SCALE[p.k] * k); }
  /** Show, hide or grow back one breakable prop. */
  prop(i: number, k: number) { const t = new THREE.Matrix4(); for (const s of this.inst) { const n = s.ids.indexOf(i); if (n >= 0) { s.m.setMatrixAt(n, t.multiplyMatrices(this.propM(i, Math.max(k, 0.0001)), s.local)); s.m.instanceMatrix.needsUpdate = true; } } }
  update(time: number) { this.time.value = time; }
  private tall: THREE.InstancedMesh | null = null; private paint: THREE.Mesh | null = null;
  /** The sundown sky was photographed with its own skyline. Under the other two the near towers are built. */
  mood(_power: number, _red: number, look: number) {
    if (!this.tall) {
      let n = 4711; const r = () => (n = (n * 16807) % 2147483647) / 2147483647, N = 34, m = this.tall = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), towers(), N * 2), t = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
      for (let i = 0; i < N; i++) { const a = (i / N) * 6.283 + r() * 0.12, d = 58 + r() * 74, h = 52 + r() ** 2 * 62, w = 11 + r() * 13, e = 11 + r() * 13, x = Math.cos(a) * d, z = Math.sin(a) * d; c.setHSL(0.06 + r() * 0.08, 0.08 + r() * 0.12, 0.24 + r() * 0.2); t.compose(new THREE.Vector3(x, -42, z), q, new THREE.Vector3(w, h, e)); m.setMatrixAt(i * 2, t); m.setColorAt(i * 2, c); t.compose(new THREE.Vector3(x + (r() - 0.5) * 3, -42 + h, z + (r() - 0.5) * 3), q, new THREE.Vector3(w * 0.55, 3 + r() * 9, e * 0.55)); m.setMatrixAt(i * 2 + 1, t); m.setColorAt(i * 2 + 1, c); }
      m.frustumCulled = false; this.group.add(m);
    }
    this.tall.visible = look > 0;
    if (!this.paint) { // somebody painted a ring up here years ago and a lot of people have been dropped on it since
      const k = document.createElement('canvas'); k.width = k.height = 1024; const g = k.getContext('2d')!; g.translate(512, 512); g.lineWidth = 26; g.strokeStyle = '#d8cbb0'; g.beginPath(); g.arc(0, 0, 470, 0, 7); g.stroke(); g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 432, 0, 7); g.stroke(); g.fillStyle = '#b3261a'; for (let i = 0; i < 24; i++) { g.save(); g.rotate((i / 24) * 6.283); g.fillRect(-9, -430, 18, i % 6 ? 34 : 92); g.restore(); }
      g.fillStyle = '#c0291b'; g.beginPath(); g.moveTo(0, -250); g.lineTo(96, -64); g.lineTo(44, -64); g.lineTo(44, 64); g.lineTo(-44, 64); g.lineTo(-44, -64); g.lineTo(-96, -64); g.fill(); g.fillStyle = '#d8cbb0'; g.font = '800 250px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LEVEL 9', 0, 200, 640);
      g.globalCompositeOperation = 'destination-out'; let n = 99; const r = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5200; i++) { const x = (r() - 0.5) * 1024, y = (r() - 0.5) * 1024, s = r() ** 3 * 15 + 0.8; g.globalAlpha = 0.25 + r() * 0.75; g.beginPath(); g.ellipse(x, y, s * (1 + r() * 2), s, r() * 3, 0, 7); g.fill(); } for (let i = 0; i < 110; i++) { g.globalAlpha = 0.5 + r() * 0.4; g.lineWidth = 1 + r() * 4; g.strokeStyle = '#000'; const x = (r() - 0.5) * 900, y = (r() - 0.5) * 900, a = r() * 6.3, l = 30 + r() * 150; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 20, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
      const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = this.paint = new THREE.Mesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.8, roughness: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.position.set(0, 0.006, 0); m.receiveShadow = true; m.renderOrder = -1; this.group.add(m);
    }
  }
  /** Hazards here are drawn by the yard. */
  hazard() {}
}
export { PROP };
