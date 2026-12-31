// The district in 3D, assembled from Poly Haven street scans (CC0) on the layout in cityMap.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, M, surface } from '../bg/roof';
import { WET } from '../engine/rain';
import { BLOCKS, BUILDINGS, Building, CITY, PLAZA, THINGS } from './cityMap';

const BASE = import.meta.env.BASE_URL, H = Math.PI / 2;
/** Building faces: scan, metres per repeat, tint. Neighbours never share one. */
const SKIN: [string, number, number, number][] = [['redbrick', 1.5, 0xc9b4a8, 0.5], ['ashlar', 2.6, 0xd8cdbb, 0.45], ['brownbrick', 1.6, 0xc7b6a4, 0.5], ['render', 4, 0xdccfb4, 0.4], ['redbrick', 1.5, 0x8d7d78, 0.5], ['render', 4, 0xa9b3a9, 0.4], ['brownbrick', 1.6, 0xe6d6bd, 0.4], ['render', 4, 0xc99f74, 0.45]];
const PAINT = [0xe8e6e0, 0xb9bcbe, 0x55595d, 0x1b1d20, 0x1f2f4a, 0x5b1518, 0x233a2e, 0xb8a88a, 0xd8d6d0, 0x7d8387, 0x8a6a1c, 0x3b5d78].map((c) => new THREE.Color(c));
const CLOTH = [[0x7d1f1c, 0xe4d8c0], [0x1f4238, 0xe4d8c0], [0x2b3550, 0xd9d2c4], [0xb07a22, 0xe9dfc9], [0x3b3733, 0xcfc6b4]].map((p) => p.map((c) => new THREE.Color(c)));

/** Scanned masonry laid in world space, so courses run on from one wall panel to the next. */
function masonry(d: THREE.Texture, n: THREE.Texture, size: number, tint: number, grime: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: d, normalMap: n, color: tint, roughness: 1, side: THREE.FrontSide }); m.color.multiplyScalar(1.5);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWetness = WET;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vWp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vWn = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
      #else
        vWp = (modelMatrix * vec4(position, 1.0)).xyz; vWn = mat3(modelMatrix) * normal;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vWp, vWn; uniform float uWetness; vec2 wUv; vec3 wT, wN;
      float gh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        wN = normalize(vWn); bool sideways = abs(wN.x) > abs(wN.z); wT = sideways ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
        wUv = (abs(wN.y) > 0.7 ? vWp.xz : vec2(sideways ? vWp.z : vWp.x, vWp.y)) / ${size.toFixed(2)};
        diffuseColor.rgb *= texture2D(map, wUv).rgb;
        { float along = sideways ? vWp.z : vWp.x, big = gn(wUv * 0.37 + 3.1), drip = gn(vec2(along * 2.6, vWp.y * 0.16 + 9.0)), under = smoothstep(0.55, 0.0, fract((vWp.y + 0.12) / 3.0)) * 0.0 + smoothstep(0.75, 1.0, fract(vWp.y / 3.0)) * 0.35, foot = smoothstep(1.4, 0.0, vWp.y);
          diffuseColor.rgb *= 1.0 - ${grime.toFixed(2)} * clamp(big * 0.45 + drip * drip * 0.7 + under + foot * 0.6, 0.0, 1.0); diffuseColor.rgb *= 1.0 - 0.2 * uWetness * (0.5 + 0.5 * drip); }`)
      .replace('#include <roughnessmap_fragment>', 'vec3 mTex = texture2D(normalMap, wUv).xyz; float roughnessFactor = clamp(mTex.b * 1.05 - 0.12 * uWetness, 0.3, 1.0);')
      .replace('#include <normal_fragment_maps>', '{ vec2 b = (mTex.xy * 2.0 - 1.0) * 1.1; vec3 up = abs(wN.y) > 0.7 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0); normal = normalize((viewMatrix * vec4(normalize(wN + wT * b.x + up * b.y), 0.0)).xyz); }');
  };
  m.customProgramCacheKey = () => `masonry${size}|${grime}`; return m;
}
/** Shop windows: photographs of real rooms with a little depth, so they slide behind the glass as you walk past. */
function windows(rooms: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x070809, roughness: 0.05, metalness: 0, emissive: 0xffffff, emissiveMap: rooms, envMapIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute vec3 aCell; varying vec3 vCell; varying vec3 vWp, vWn; varying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vCell = aCell; vWp = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal; vQ = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vCell, vWp, vWn; varying vec2 vQ;').replace('#include <emissivemap_fragment>', `
      { vec3 V = normalize(cameraPosition - vWp), T = normalize(cross(vec3(0.0, 1.0, 0.0), vWn)); float dn = max(0.18, dot(V, vWn)); vec2 q = 0.5 + (vQ - 0.5) * 0.74 - vec2(dot(V, T) * 0.17, V.y * 0.2) / dn * 0.62; float out1 = max(abs(q.x - 0.5), abs(q.y - 0.5)); q = clamp(q, 0.012, 0.988);
        vec3 room = texture2D(emissiveMap, vCell.xy + q * 0.25).rgb; float edge = smoothstep(0.0, 0.05, vQ.x) * smoothstep(1.0, 0.95, vQ.x) * smoothstep(0.0, 0.1, vQ.y) * smoothstep(1.0, 0.86, vQ.y);
        totalEmissiveRadiance = room * room * vec3(1.05, 0.96, 0.84) * vCell.z * mix(0.45, 1.0, edge) * smoothstep(0.62, 0.48, out1); }`);
  };
  return m;
}
/** Soft round light, used for the pools under lamps and in front of lit shops. */
function pool(): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, l = g.createRadialGradient(64, 64, 2, 64, 64, 64); for (const [k, a] of [[0, 1], [0.25, 0.62], [0.55, 0.2], [0.8, 0.05], [1, 0]]) l.addColorStop(k, `rgba(255,255,255,${a})`); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.fillStyle = l; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); }

export class City {
  readonly group = new THREE.Group(); ready = false; private lights: THREE.PointLight[] = []; private heads: THREE.Vector3[] = []; private fine: [THREE.InstancedMesh, number][] = [];
  constructor(private lite: boolean) { this.group.visible = false; }

  async load(onProgress?: (f: number) => void) {
    if (this.ready) { onProgress?.(1); return; }
    const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder); gl.register((p) => { (p as unknown as { textureLoader: THREE.Loader }).textureLoader = new THREE.TextureLoader(); return { name: 'plain-images' }; });
    const tl = new THREE.TextureLoader(), names = ['roof/tar', 'roof/wall', 'roof/metal', ...['redbrick', 'brownbrick', 'ashlar', 'render', 'setts', 'slabs', 'flags'].map((k) => 'city/' + k)], T: Record<string, THREE.Texture> = {}; let n = 0; const tick = () => onProgress?.(Math.min(1, ++n / 25));
    const wide = (f: string) => tl.loadAsync(`${BASE}assets/city/${f}.webp`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; T[f] = t; tick(); });
    const libs = await Promise.all([gl.loadAsync(`${BASE}assets/city/street.glb`), gl.loadAsync(`${BASE}assets/roof/props.glb`), gl.loadAsync(`${BASE}assets/city/plaza.glb`), wide('rooms'), wide('signs'), ...names.flatMap((k) => ['d', 'n'].map((s) => tl.loadAsync(`${BASE}assets/${k}_${s}.webp`).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (s === 'd') t.colorSpace = THREE.SRGBColorSpace; T[k.split('/')[1] + s] = t; tick(); })))]) as unknown as { scene: THREE.Object3D }[];
    tick(); this.build(libs.slice(0, 3).map((l) => l.scene), T); this.ready = true;
  }

  private build(libs: THREE.Object3D[], T: Record<string, THREE.Texture>) {
    const G = this.group, skins = SKIN.map(([k, size, tint, grime]) => masonry(T[k + 'd'], T[k + 'n'], size, tint, grime)); libs.forEach((l) => l.updateMatrixWorld(true));
    const cache = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; l: THREE.Matrix4 }[]>();
    const parts = (n: string) => { let r = cache.get(n); if (!r) { r = []; (libs.map((l) => l.getObjectByName(n)).find(Boolean))?.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) r!.push({ g: e.geometry, m: e.material as THREE.Material, l: e.matrixWorld.clone() }); }); cache.set(n, r); } return r; };
    const lit = new Map<THREE.Material, THREE.Material>(), glow = (m: THREE.Material) => { let r = lit.get(m) as THREE.MeshStandardMaterial | undefined; if (!r) { r = (m as THREE.MeshStandardMaterial).clone(); r.transparent = false; r.opacity = 1; r.color.set(0x2a2018); r.emissive.set(0xf0a860); r.emissiveIntensity = 0.42; r.roughness = 0.25; lit.set(m, r); } return r; };
    for (const n of ['nWide', 'nDouble', 'nSmall', 'door']) for (const p of parts(n)) if (/glass/.test(p.m.name)) { const m = p.m as THREE.MeshStandardMaterial; m.transparent = false; m.opacity = 1; m.color.set(0x1b2126); m.roughness = 0.06; m.metalness = 0.3; m.envMapIntensity = 1.3; }
    // instances are grouped by map square so whole streets drop out of view together
    const bins = new Map<string, { n: string; on: boolean; skin: number; mats: THREE.Matrix4[]; cols: THREE.Color[] }>();
    const add = (n: string, m: THREE.Matrix4, c?: THREE.Color, on = false, skin = -1) => { const e = m.elements, k = `${n}|${on}|${skin}|${Math.round(e[12] / 42)}|${Math.round(e[14] / 40)}`; let b = bins.get(k); if (!b) bins.set(k, b = { n, on, skin, mats: [], cols: [] }); b.mats.push(m); b.cols.push(c ?? new THREE.Color(1, 1, 1)); };
    const put = (g: THREE.BufferGeometry[], m: THREE.Material, cast = false) => { if (!g.length) return; const e = new THREE.Mesh(mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)))!, m); e.castShadow = cast; e.receiveShadow = true; G.add(e); };
    let s = 777; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;

    // ---- buildings
    const core: THREE.BufferGeometry[] = [], shopG: THREE.BufferGeometry[] = [], signG: THREE.BufferGeometry[] = [], frameG: THREE.BufferGeometry[] = [], awnG: THREE.BufferGeometry[] = [], spill: THREE.BufferGeometry[] = [], shutG: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
    const quad = (w: number, h: number, u0: number, v0: number, u1: number, v1: number) => { const g = new THREE.PlaneGeometry(w, h), t = g.getAttribute('uv'); for (let i = 0; i < 4; i++) t.setXY(i, u0 + (u1 - u0) * t.getX(i), v0 + (v1 - v0) * t.getY(i)); return g; };
    const shops: [number, number][][] = Array.from({ length: 16 }, () => []);
    /** The shop whose nearest twin is farthest away. */
    const next = (x: number, z: number) => { let best = 0, far = -1; const o = Math.floor(r() * 16); for (let q = 0; q < 16; q++) { const k = (q + o) % 16, d = Math.min(1e6, ...shops[k].map(([a, c]) => Math.hypot(a - x, c - z))); if (d > far) { far = d; best = k; } } shops[best].push([x, z]); return best; };
    const tinted = (g: THREE.BufferGeometry, c: THREE.Color) => { const a = new Float32Array(g.getAttribute('position').count * 3); for (let j = 0; j < a.length; j += 3) c.toArray(a, j); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const facade = (b: Building, f: string, skin: number) => {
      const horiz = f === 'n' || f === 's', len = horiz ? b.x1 - b.x0 : b.z1 - b.z0, n = Math.round(len / 3), yaw = { s: 0, n: Math.PI, e: H, w: -H }[f]!, inner = Math.abs(b.x0) < CITY.x && Math.abs(b.z0) < CITY.z, white = new THREE.Color(1, 1, 1);
      const at = (i: number, y: number, out = 0) => { const u = (i + 0.5) * 3 - len / 2, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, lx = u * Math.cos(yaw) + (((horiz ? b.z1 - b.z0 : b.x1 - b.x0) / 2) + out) * Math.sin(yaw), lz = -u * Math.sin(yaw) + (((horiz ? b.z1 - b.z0 : b.x1 - b.x0) / 2) + out) * Math.cos(yaw); return M(cx + lx, y, cz + lz, yaw); };
      const style = Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? 'Small' : r() < 0.16 ? '' : ['Wide', 'Double', 'Small'][(b.tone + i) % 3])); let i = 0; const door = 1 + Math.floor(r() * Math.max(1, n - 2));
      while (i < n) { // ground floor
        const w = i !== door && i + 1 < n && i + 1 !== door && r() < 0.66 ? 2 : 1;
        if (w === 2) {
          const m = at(i, 0).multiply(M(1.5, 0, 0)), k = next(m.elements[12], m.elements[14]), q = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => g.clone().rotateX(rx).translate(x, y, z).applyMatrix4(m), open = r() < 0.8;
          if (open) { const g = quad(5.1, 2.1, 0, 0, 1, 1), on = 0.75 + r() * 0.5; g.setAttribute('aCell', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 4 }, () => [(k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 4, on]).flat()), 3)); shopG.push(q(g, 0, 1.6, 0.02)); spill.push(tinted(q(new THREE.PlaneGeometry(6.4, 4.4), 0, 0.024, 1.5, -H), new THREE.Color(0.17, 0.125, 0.075).multiplyScalar(on))); } else shutG.push(q(quad(5.1, 2.4, 0, 0, 2.2, 1), 0, 1.4, 0.04));
          for (const [x0, x1, y0, y1, z] of [[-3, -2.55, 0, 3, 0.16], [2.55, 3, 0, 3, 0.16], [-2.55, 2.55, 0, 0.55, 0.12], [-2.55, 2.55, 2.62, 3, 0.14], ...(open ? [[-0.9, -0.82, 0.55, 2.62, 0.09], [0.82, 0.9, 0.55, 2.62, 0.09], [-2.55, 2.55, 2.12, 2.17, 0.08]] : [])]) frameG.push(box(x0, x1, y0, y1, 0, z).applyMatrix4(m));
          signG.push(q(quad(5.4, 0.62, (k % 2) / 2, 1 - (Math.floor(k / 2) + 1) / 8, (k % 2) / 2 + 0.5, 1 - Math.floor(k / 2) / 8), 0, 3.02, 0.24)); frameG.push(box(-2.75, 2.75, 2.67, 3.37, 0.02, 0.22).applyMatrix4(m));
          if (r() < 0.5) { const [c0, c1] = CLOTH[(k * 7 + skin) % CLOTH.length], N = 13, w = 5.3 / N, plain = r() < 0.4; for (let j = 0; j < N; j++) { const x = -2.65 + (j + 0.5) * w, c = plain || j % 2 === 0 ? c0 : c1; awnG.push(tinted(q(new THREE.PlaneGeometry(w, 1.36), x, 2.36, 0.76, -H + 0.46), c), tinted(q(new THREE.PlaneGeometry(w, 0.24 + (j % 2) * 0.03), x, 1.94, 1.37), c)); } }
          i += 2; continue;
        }
        const d = i === door, st = d ? 'Door' : style[i] || ''; add(st ? 'w' + st : 'wall', at(i, 0), white, false, skin); if (d) add('door', at(i, 0)); else { if (st) add('n' + st, at(i, 0), undefined, r() < 0.22); add('base', at(i, 0)); } i++;
      }
      for (let i = 0; i < n; i++) { add('cornice', at(i, 3)); for (let y = 1; y < b.floors; y++) { const st = style[i]; add(st ? 'w' + st : 'wall', at(i, y * 3), white, false, skin); if (st) add('n' + st, at(i, y * 3), undefined, r() < 0.15); else if (inner && r() < 0.1) add('ac', at(i, y * 3 + 0.9, 0.24)); } add('crown', at(i, b.floors * 3 - 0.06)); }
      for (const e of [0, n]) for (let y = 0; y < b.floors; y++) add('pier', at(e - 0.5, y * 3).multiply(M(e ? -1.63 : -1.38, 0, 0)));
      if (inner && f !== 'n' && n > 4 && r() < 0.5) { const c = 2 + Math.floor(r() * (n - 4)); for (let y = 1; y < b.floors; y++) { add('fireDeck', at(c, y * 3 - 2.62 + 2.6, 0.72)); if (y < b.floors - 1) add('fireStair', at(c, y * 3 + 0.05, 0.75)); } }
    };
    let last = -1; const kind = (b: Building) => { let k = (b.tone + Math.floor(r() * 3)) % SKIN.length; while (SKIN[k][0] === (last < 0 ? '' : SKIN[last][0])) k = (k + 1) % SKIN.length; return (last = k); };
    for (const b of BUILDINGS) {
      const skin = kind(b); for (let q = 0; q < 2; q++) { const cx = b.x0 + 1.4 + r() * (b.x1 - b.x0 - 3), cz = b.z0 + 1 + r() * (b.z1 - b.z0 - 2.4), top = b.floors * 3 + 1.6 + r(); core.push(box(cx, cx + 0.9, b.floors * 3, top, cz, cz + 0.6)); }
      const h = b.floors * 3; core.push(box(b.x0 + 0.26, b.x1 - 0.26, 0, h - 0.05, b.z0 + 0.26, b.z1 - 0.26)); roofs.push(box(b.x0, b.x1, h - 0.06, h + 0.62, b.z0, b.z0 + 0.3), box(b.x0, b.x1, h - 0.06, h + 0.62, b.z1 - 0.3, b.z1), box(b.x0, b.x0 + 0.3, h - 0.06, h + 0.62, b.z0, b.z1), box(b.x1 - 0.3, b.x1, h - 0.06, h + 0.62, b.z0, b.z1), box(b.x0 + 3, b.x0 + 6, h, h + 2.4, b.z0 + 4, b.z0 + 8));
      for (const f of b.faces) facade(b, f, skin);
      // bare party wall where a taller building looks over its neighbour
      const nb = BUILDINGS.find((o) => o !== b && o.z0 === b.z0 && o.z1 === b.z1 && (o.x0 === b.x1 || o.x1 === b.x0)), east = nb && nb.x0 === b.x1; if (nb && nb.floors < b.floors) for (let z = b.z0 + 1.5; z < b.z1; z += 3) for (let y = nb.floors; y < b.floors; y++) add('wall', M(east ? b.x1 : b.x0, y * 3, z, east ? H : -H), undefined, false, skin);
    }
    const plain = surface(T.walld, T.walln, { tint: 0x9b948a, grime: 0.6 }), dark = surface(T.metald, T.metaln, { tint: 0x4a4742, grime: 0.45 }); put(core, plain, true); put(roofs, plain); put(frameG, dark);
    put(shopG, windows(T.rooms)); put(signG, new THREE.MeshStandardMaterial({ map: T.signs, roughness: 0.62, emissiveMap: T.signs, emissive: 0xffe2b8, emissiveIntensity: 0.42 })); put(shutG, surface(T.metald, T.metaln, { tint: 0x9aa3a0, grime: 0.55 }));
    put(awnG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), true);

    // ---- ground
    const road = surface(T.tard, T.tarn, { tint: 0xb9b7b4, grime: 0.35, wet: 0.4, gloss: 0.16 }), pave = surface(T.slabsd, T.slabsn, { tint: 0xc2bdb4, grime: 0.45, wet: 0.26, gloss: 0.2 }), square = surface(T.settsd, T.settsn, { tint: 0xb9aea0, grime: 0.42, wet: 0.24, gloss: 0.2 }), flags = surface(T.flagsd, T.flagsn, { tint: 0xc9c0b2, grime: 0.4, wet: 0.24, gloss: 0.2 });
    const flat = (x0: number, x1: number, z0: number, z1: number, y: number, uv = 0.22) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-H).translate((x0 + x1) / 2, y, (z0 + z1) / 2), p = g.getAttribute('position'), t = g.getAttribute('uv'); for (let i = 0; i < 4; i++) t.setXY(i, p.getX(i) * uv, p.getZ(i) * uv); return g; };
    const { x: CX, z: CZ } = CITY, W = 2.6, SL = 0.5, walks: THREE.BufferGeometry[] = [], curbs: THREE.BufferGeometry[] = [], paint: THREE.BufferGeometry[] = [];
    put([flat(-CX - 2, CX + 2, -CZ - 2, CZ + 2, -0.03, 0.16)], road);
    const ring = (x0: number, x1: number, z0: number, z1: number) => { for (const [a, b, c, d] of [[x0, x1, z0, z0 + 0.16], [x0, x1, z1 - 0.16, z1], [x0, x0 + 0.16, z0, z1], [x1 - 0.16, x1, z0, z1]]) curbs.push(box(a, b, -0.03, 0.035, c, d)); };
    // blocks that share an alley share one pavement
    for (const [x0, x1, z0, z1] of [...[-1, 1].flatMap((s) => [-1, 1].map((t) => [t < 0 ? -63 : 6, t < 0 ? -6 : 63, s < 0 ? -60 : 33, s < 0 ? -33 : 60])), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => [t < 0 ? -63 : 36, t < 0 ? -36 : 63, s < 0 ? -30 : 6, s < 0 ? -6 : 30]))]) { walks.push(flat(x0 - W, x1 + W, z0 - W, z1 + W, 0.004, SL)); ring(x0 - W, x1 + W, Math.abs(z0) === 30 ? z0 - 0.5 : z0 - W, Math.abs(z1) === 30 ? z1 + 0.5 : z1 + W); }
    walks.push(flat(-CX, CX, -CZ, -CZ + W, 0.004, SL), flat(-CX, CX, CZ - W, CZ, 0.004, SL), flat(-CX, -CX + W, -CZ + W, CZ - W, 0.004, SL), flat(CX - W, CX, -CZ + W, CZ - W, 0.004, SL)); curbs.push(box(-CX + W, CX - W, -0.03, 0.035, -CZ + W - 0.16, -CZ + W), box(-CX + W, CX - W, -0.03, 0.035, CZ - W, CZ - W + 0.16), box(-CX + W - 0.16, -CX + W, -0.03, 0.035, -CZ + W, CZ - W), box(CX - W, CX - W + 0.16, -0.03, 0.035, -CZ + W, CZ - W));
    put(walks, pave); put([flat(-PLAZA.x, PLAZA.x, -PLAZA.z, PLAZA.z, 0.008, 0.36)], square); ring(-PLAZA.x, PLAZA.x, -PLAZA.z, PLAZA.z); put(curbs, plain);
    // fan-laid setts, framed in flagstone, with flagged paths leading in from the four streets to a round court
    { const off = (m: THREE.Material, k: number) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; return m; }, U = 0.55, F: THREE.BufferGeometry[] = [], uv = (g: THREE.BufferGeometry) => { const p = g.getAttribute('position'), t = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) * U, p.getZ(i) * U); return g; };
      for (const s of [-1, 1]) F.push(flat(-PLAZA.x + 0.16, PLAZA.x - 0.16, s * 19.9 - 0.95, s * 19.9 + 0.95, 0.0105, U), flat(s * 22.9 - 0.95, s * 22.9 + 0.95, -18.95, 18.95, 0.0105, U), flat(-1.8, 1.8, s > 0 ? 8.9 : -18.95, s > 0 ? 18.95 : -8.9, 0.0105, U), flat(s > 0 ? 8.9 : -21.95, s > 0 ? 21.95 : -8.9, -1.8, 1.8, 0.0105, U));
      F.push(uv(new THREE.CircleGeometry(9.3, 96).rotateX(-H).translate(0, 0.012, 0))); put(F, off(flags, 1));
      const ringG = (a: number, b: number, y: number) => new THREE.RingGeometry(a, b, 128).rotateX(-H).translate(0, y, 0);
      put([uv(ringG(9.3, 9.95, 0.012)), uv(ringG(3.1, 3.4, 0.0135))], off(surface(T.slabsd, T.slabsn, { tint: 0x57514a, grime: 0.35, wet: 0.24, gloss: 0.2 }), 2));
      put([ringG(8.78, 8.86, 0.0145), ringG(3.22, 3.27, 0.015), ...Array.from({ length: 16 }, (_, i) => new THREE.PlaneGeometry(i % 4 ? 0.05 : 0.09, 1.1).rotateX(-H).translate(0, 0.0145, -8.2).rotateY((i * Math.PI) / 8))], off(new THREE.MeshStandardMaterial({ color: 0x9c7a3c, roughness: 0.34, metalness: 0.85 }), 3)); }
    const dash = (x: number, z: number, w: number, d: number) => paint.push(flat(x - w / 2, x + w / 2, z - d / 2, z + d / 2, -0.018)); for (const s of [-1, 1]) { for (let v = -60; v <= 60; v += 4) { if (Math.abs(v) > 4) dash(v, s * 66, 2, 0.12); dash(s * 69 * 0.985, v, 0.12, 2); if (Math.abs(v) > 38 && Math.abs(v) < 58) { dash(0, v, 0.12, 2); dash(v + s, 0, 2, 0.12); } if (Math.abs(v) < 26) { if (Math.abs(v) > 4) { dash(v, s * 26, 2, 0.12); if (Math.abs(v) < 22) dash(s * 29, v, 0.12, 2); } } } for (let i = -3; i < 4; i++) { dash(i * 0.95, s * 25.8, 0.5, 6.6); dash(s * 28.8, i * 0.95, 6.6, 0.5); dash(i * 0.95, s * 65.8, 0.5, 6.2); } }
    { const m = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, transparent: true, depthWrite: false }); // paint that has been driven over for years
      m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position.xz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n varying vec2 vP; float ph(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ph(i), ph(i+vec2(1,0)), f.x), mix(ph(i+vec2(0,1)), ph(i+vec2(1,1)), f.x), f.y); }`).replace('#include <map_fragment>', 'diffuseColor.a *= smoothstep(0.25, 0.62, pn(vP * 1.3) * 0.45 + pn(vP * 9.0) * 0.35 + pn(vP * 34.0) * 0.3) * 0.8;'); }; put(paint, m); }
    // soft dark where walls meet the ground
    { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 64); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.62)'); g.fillStyle = l; g.fillRect(0, 0, 4, 64); const ao: THREE.BufferGeometry[] = []; const strip = (x: number, z: number, len: number, yaw: number) => ao.push(new THREE.PlaneGeometry(len, 1.7).rotateX(-H).rotateY(yaw + Math.PI).translate(x + Math.sin(yaw) * 0.85, 0.02, z + Math.cos(yaw) * 0.85));
      for (const b of BLOCKS) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; strip(cx, b.z1, b.x1 - b.x0, 0); strip(cx, b.z0, b.x1 - b.x0, Math.PI); strip(b.x1, cz, b.z1 - b.z0, H); strip(b.x0, cz, b.z1 - b.z0, -H); } strip(0, -CZ, CX * 2, 0); strip(0, CZ, CX * 2, Math.PI); strip(-CX, 0, CZ * 2, H); strip(CX, 0, CZ * 2, -H); const e = new THREE.Mesh(mergeGeometries(ao)!, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); G.add(e); }

    // ---- street furniture
    const scale: Record<string, number> = { planter: 2, bench: 1.45, bags: 1.45, bin: 1.12, crate: 1.05, lamppost: 1.12, cart: 1.05, hydrant: 1, treeA: 1.05, treeB: 1 };
    const lamps: THREE.BufferGeometry[] = [];
    for (const t of THINGS) {
      if (t.k === 'statue') { add('statue', M(t.x, 0, t.z)); add('plaque', M(t.x, 0, t.z)); const st: THREE.BufferGeometry[] = []; for (const [h, y0, y1] of [[2.15, 0, 0.17], [1.72, 0.17, 0.34], [1.3, 0.34, 0.5], [1.08, 0.5, 1.38], [1.2, 1.38, 1.55]]) st.push(box(t.x - h, t.x + h, y0, y1, t.z - h, t.z + h)); put(st, masonry(T.ashlard, T.ashlarn, 2.6, 0xb3aca0, 0.5), true); continue; }
      const car = t.k === 'sedan' || t.k === 'hatch' || t.k === 'van', cloth = t.k === 'parasol', tree = t.k[0] === 't', m = M(t.x, car ? -0.03 : 0, t.z, t.yaw, tree ? scale[t.k] * (0.86 + t.tone * 0.32) : scale[t.k] ?? 1);
      add(t.k, m, car ? PAINT[Math.floor(t.tone * PAINT.length)] : cloth ? CLOTH[Math.floor(t.tone * 3)][Math.floor(t.tone * 7) % 2] : undefined); if (tree) add('grate', M(t.x, 0.005, t.z));
      if (t.k === 'planter') for (const o of [-0.62, 0.62]) add('shrub', M(t.x + Math.cos(t.yaw) * o, 0.78, t.z - Math.sin(t.yaw) * o, t.yaw + o * 2, [1.05, 2.1, 2.6]));
      if (t.k === 'lamppost') { this.heads.push(new THREE.Vector3(t.x, 4.05, t.z)); lamps.push(tinted(new THREE.PlaneGeometry(8.5, 8.5).rotateX(-H).translate(t.x, 0.026, t.z), new THREE.Color(0.2, 0.125, 0.06))); }
    }
    { const m = new THREE.MeshBasicMaterial({ map: pool(), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 }), e = new THREE.Mesh(mergeGeometries([...lamps, ...spill].map((g) => (g.index ? g.toNonIndexed() : g)))!, m); e.renderOrder = 2; G.add(e); }
    this.festoon(); G.add(new THREE.HemisphereLight(0x9db2d6, 0x8a6a4a, 0.85));
    for (let v = -52; v < 60; v += 21) for (const s of [-1, 1]) { add('manhole', M(v, -0.075, s * 64.5, v)); add('manhole', M(s * 67, -0.075, v, v)); }
    const facadePart = /^(w|nW|nD|nS|door|cornice|crown|base|pier|fire|ac$|grate|plaque)/, tmp = new THREE.Matrix4();
    for (const b of bins.values()) for (const p of parts(b.n)) { if (/bulb/.test(p.m.name)) continue; const glass = b.on && /glass/.test(p.m.name), im = new THREE.InstancedMesh(p.g, glass ? glow(p.m) : b.skin >= 0 && /plaster/.test(p.m.name) ? skins[b.skin] : p.m, b.mats.length), tint = p.m.name === 'paint' || p.m.name === 'canvas'; b.mats.forEach((m, i) => { im.setMatrixAt(i, tmp.multiplyMatrices(m, p.l)); if (tint) im.setColorAt(i, b.cols[i]); }); im.receiveShadow = true; im.castShadow = !facadePart.test(b.n) || (!this.lite && /fire/.test(b.n)); im.computeBoundingSphere(); G.add(im); const far = /^(cornice|base|pier|manhole|hydrant|bench|shrub|bags|bin|bollard|grate|cafe|board|ac)/.test(b.n) ? 55 : /^(crown|fire|crate|planter|parasol|signal|tree)/.test(b.n) ? 95 : this.lite && b.n[0] === 'n' ? 70 : 0; if (far) this.fine.push([im, this.lite ? far * 0.65 : far]); }
    { const g = new THREE.SphereGeometry(0.13, 10, 8), im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1.5) }), this.heads.length); this.heads.forEach((h, i) => im.setMatrixAt(i, M(h.x, h.y - 0.35, h.z))); im.frustumCulled = false; G.add(im); }
    for (let i = 0; i < (this.lite ? 2 : 4); i++) { const l = new THREE.PointLight(0xffb873, 22, 13, 1.6); G.add(l); this.lights.push(l); }
    G.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
    for (const l of this.lights) l.matrixAutoUpdate = true;
  }
  /** Strings of bulbs from lamp to lamp, hung a little slack. */
  private festoon() {
    const wire: number[] = [], at: THREE.Vector3[] = [], runs = [[-22, -20.4, -8, -20.4], [8, -20.4, 22, -20.4], [-23.4, -9, -8, -20.4], [23.4, -9, 8, -20.4], [-23.4, 9, -23.4, -9], [23.4, 9, 23.4, -9], [-22, 20.4, -23.4, 9], [22, 20.4, 23.4, 9], [-8, 20.4, -23.4, 9], [-8, 20.4, 8, 20.4], [8, 20.4, 23.4, 9]];
    for (const [x0, z0, x1, z1] of runs) { const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 0.62), sag = 0.35 + len * 0.035; let a: THREE.Vector3 | null = null; for (let i = 0; i <= n; i++) { const t = i / n, p = new THREE.Vector3(x0 + (x1 - x0) * t, 4.55 - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t); if (a) wire.push(a.x, a.y, a.z, p.x, p.y, p.z); a = p; if (i && i < n) at.push(p); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); this.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x0c0b0a })));
    const b = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 7, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 0.95) }), at.length); at.forEach((p, i) => b.setMatrixAt(i, M(p.x, p.y - 0.075, p.z))); b.frustumCulled = false; this.group.add(b);
  }
  /** The few real lights follow the player from lamp to lamp. */
  update(x: number, z: number) { if (!this.group.visible || !this.heads.length) return; const near = [...this.heads].sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2); for (const [m, far] of this.fine) { const s = m.boundingSphere!; m.visible = Math.hypot(s.center.x - x, s.center.z - z) - s.radius < far; } this.lights.forEach((l, i) => { l.position.set(near[i].x, near[i].y - 0.45, near[i].z); l.updateMatrixWorld(); }); }
}
