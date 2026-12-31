// The district in 3D, assembled from Poly Haven street scans (CC0) on the layout in cityMap.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, M, surface } from '../bg/roof';
import { BLOCKS, BUILDINGS, Building, CITY, PLAZA, THINGS } from './cityMap';

const BASE = import.meta.env.BASE_URL, FONT = '"Barlow Condensed", "Arial Narrow", sans-serif', H = Math.PI / 2;
const TONES = [0xe6dac2, 0xd09a80, 0xf2ece0, 0xb9cbc6, 0xe0c596, 0xc9c2ba], AWN = ['#a8321f', '#2f4a43', '#c98a2b', '#2d3b55', '#6d2f3a', '#d9cfba'];
const SHOPS = ['Dex Noodle Bar', 'Late Laundry', 'Second Storey Records', 'Pawn and Loan', 'Mabel Bakes', 'Copy Shop 24h', 'Corner Barber', 'Fourteen Boxing'];

function signs(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!, bg = ['#a8321f', '#1f3d4a', '#17130f', '#b98420', '#efe8da', '#2b4a35', '#8a2230', '#17130f'], fg = ['#f6ecd9', '#f3e7c8', '#e8c25c', '#17130f', '#8a2f22', '#efe8da', '#f6ecd9', '#d8432b'];
  g.textBaseline = 'middle'; SHOPS.forEach((n, i) => { g.fillStyle = bg[i]; g.fillRect(0, i * 128, 1024, 128); g.fillStyle = fg[i]; g.font = `${i % 2 ? 700 : 800} 92px ${FONT}`; g.fillText(n, 40, i * 128 + 68, 944); }); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(30,20,12,${Math.random() * 0.13})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 5, 8 + Math.random() * 60); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Eight lit shop interiors seen through the window. */
function interiors(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d')!; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 8; i++) { const x = (i % 4) * 512, y = Math.floor(i / 4) * 512, warm = i % 3 !== 1; g.save(); g.beginPath(); g.rect(x, y, 512, 512); g.clip(); const l = g.createLinearGradient(0, y, 0, y + 512); l.addColorStop(0, warm ? '#ffdca0' : '#dfeef2'); l.addColorStop(0.55, warm ? '#b9793b' : '#7f9aa0'); l.addColorStop(1, '#2b1b10'); g.fillStyle = l; g.fillRect(x, y, 512, 512);
    for (let k = 0; k < 4; k++) { const sy = y + 130 + k * 78; for (let q = x + 26; q < x + 486;) { const w = 9 + r() * 26, h = 22 + r() * 40; if (r() < 0.86) { g.fillStyle = `hsl(${r() * 60 + (r() < 0.3 ? 180 : 0)},${25 + r() * 35}%,${18 + r() * 38}%)`; g.fillRect(q, sy - h, w, h); } q += w + 3; } g.fillStyle = '#3a2413'; g.fillRect(x + 18, sy, 476, 8); }
    g.fillStyle = '#24160c'; g.fillRect(x, y + 418, 512, 94); g.fillStyle = '#4e3018'; g.fillRect(x, y + 410, 512, 12); for (const q of [110, 256, 402]) { const m = g.createRadialGradient(x + q, y + 40, 4, x + q, y + 40, 150); m.addColorStop(0, 'rgba(255,248,225,1)'); m.addColorStop(0.12, 'rgba(255,226,170,.75)'); m.addColorStop(1, 'rgba(255,210,150,0)'); g.fillStyle = m; g.fillRect(x, y, 512, 300); } if (r() < 0.7) { g.fillStyle = 'rgba(20,12,8,.85)'; const q = x + 120 + r() * 260; g.beginPath(); g.arc(q, y + 290, 27, 0, 7); g.fill(); g.fillRect(q - 40, y + 322, 80, 130); } g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class City {
  readonly group = new THREE.Group(); ready = false; private lights: THREE.PointLight[] = []; private heads: THREE.Vector3[] = []; private fine: [THREE.InstancedMesh, number][] = [];
  constructor(private lite: boolean) { this.group.visible = false; }

  async load(onProgress?: (f: number) => void) {
    if (this.ready) { onProgress?.(1); return; }
    const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder); gl.register((p) => { (p as unknown as { textureLoader: THREE.Loader }).textureLoader = new THREE.TextureLoader(); return { name: 'plain-images' }; });
    const tl = new THREE.TextureLoader(), names = ['floor', 'tar', 'wall', 'metal'], T: Record<string, THREE.Texture> = {}; let n = 0; const tick = () => onProgress?.(++n / 10);
    const [a, b] = await Promise.all([gl.loadAsync(`${BASE}assets/city/street.glb`), gl.loadAsync(`${BASE}assets/roof/props.glb`), ...names.flatMap((k) => ['d', 'n'].map((s) => tl.loadAsync(`${BASE}assets/roof/${k}_${s}.webp`).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (s === 'd') t.colorSpace = THREE.SRGBColorSpace; T[k + s] = t; tick(); }))), document.fonts?.load(`800 40px "Barlow Condensed"`).catch(() => null)]) as unknown as { scene: THREE.Object3D }[];
    tick(); this.build([a.scene, b.scene], T); this.ready = true;
  }

  private build(libs: THREE.Object3D[], T: Record<string, THREE.Texture>) {
    const G = this.group, wash = (i: number) => new THREE.Color(TONES[i]).multiplyScalar(2.1); libs.forEach((l) => l.updateMatrixWorld(true));
    const cache = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; l: THREE.Matrix4 }[]>();
    const parts = (n: string) => { let r = cache.get(n); if (!r) { r = []; (libs[0].getObjectByName(n) ?? libs[1].getObjectByName(n))?.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) r!.push({ g: e.geometry, m: e.material as THREE.Material, l: e.matrixWorld.clone() }); }); cache.set(n, r); } return r; };
    const lit = new Map<THREE.Material, THREE.Material>(), glow = (m: THREE.Material) => { let r = lit.get(m) as THREE.MeshStandardMaterial | undefined; if (!r) { r = (m as THREE.MeshStandardMaterial).clone(); r.transparent = false; r.opacity = 1; r.color.set(0x3a2a18); r.emissive.set(0xffb060); r.emissiveIntensity = 0.75; r.roughness = 0.25; lit.set(m, r); } return r; };
    for (const n of ['nWide', 'nDouble', 'nSmall', 'door']) for (const p of parts(n)) if (/glass/.test(p.m.name)) { const m = p.m as THREE.MeshStandardMaterial; m.transparent = false; m.opacity = 1; m.color.set(0x1b2126); m.roughness = 0.06; m.metalness = 0.3; m.envMapIntensity = 1.3; }
    for (const n of ['wall', 'wWide', 'wDouble', 'wSmall', 'wDoor']) for (const p of parts(n)) if (/plaster/.test(p.m.name)) { p.m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.45, 0.15))), 0.8);'); }; }
    // instances are grouped by map square so whole streets drop out of view together
    const bins = new Map<string, { n: string; on: boolean; mats: THREE.Matrix4[]; cols: THREE.Color[] }>();
    const add = (n: string, m: THREE.Matrix4, c?: THREE.Color, on = false) => { const e = m.elements, k = `${n}|${on}|${Math.round(e[12] / 42)}|${Math.round(e[14] / 40)}`; let b = bins.get(k); if (!b) bins.set(k, b = { n, on, mats: [], cols: [] }); b.mats.push(m); b.cols.push(c ?? new THREE.Color(1, 1, 1)); };
    const put = (g: THREE.BufferGeometry[], m: THREE.Material, cast = false) => { if (!g.length) return; const e = new THREE.Mesh(mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)))!, m); e.castShadow = cast; e.receiveShadow = true; G.add(e); };
    let s = 777; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;

    // ---- buildings
    const core: THREE.BufferGeometry[] = [], shopG: THREE.BufferGeometry[] = [], signG: THREE.BufferGeometry[] = [], frameG: THREE.BufferGeometry[] = [], awnG: THREE.BufferGeometry[] = [], shutG: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
    const quad = (w: number, h: number, u0: number, v0: number, u1: number, v1: number) => { const g = new THREE.PlaneGeometry(w, h), t = g.getAttribute('uv'); for (let i = 0; i < 4; i++) t.setXY(i, u0 + (u1 - u0) * t.getX(i), v0 + (v1 - v0) * t.getY(i)); return g; };
    const facade = (b: Building, f: string) => {
      const horiz = f === 'n' || f === 's', len = horiz ? b.x1 - b.x0 : b.z1 - b.z0, n = Math.round(len / 3), yaw = { s: 0, n: Math.PI, e: H, w: -H }[f]!, inner = Math.abs(b.x0) < CITY.x && Math.abs(b.z0) < CITY.z, tone = wash(b.tone);
      const at = (i: number, y: number, out = 0) => { const u = (i + 0.5) * 3 - len / 2, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, lx = u * Math.cos(yaw) + (((horiz ? b.z1 - b.z0 : b.x1 - b.x0) / 2) + out) * Math.sin(yaw), lz = -u * Math.sin(yaw) + (((horiz ? b.z1 - b.z0 : b.x1 - b.x0) / 2) + out) * Math.cos(yaw); return M(cx + lx, y, cz + lz, yaw); };
      const style = Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? 'Small' : r() < 0.16 ? '' : ['Wide', 'Double', 'Small'][(b.tone + i) % 3])); let i = 0; const door = 1 + Math.floor(r() * Math.max(1, n - 2));
      while (i < n) { // ground floor
        const w = i !== door && i + 1 < n && i + 1 !== door && r() < 0.66 ? 2 : 1;
        if (w === 2) {
          const k = Math.floor(r() * 8), m = at(i, 0).multiply(M(1.5, 0, 0)), q = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => g.clone().rotateX(rx).translate(x, y, z).applyMatrix4(m), open = r() < 0.72, u = (k % 4) / 4, v = k < 4 ? 0.5 : 0;
          if (open) shopG.push(q(quad(5.1, 2.1, u, v + 0.08, u + 0.25, v + 0.5), 0, 1.6, 0.02)); else shutG.push(q(quad(5.1, 2.4, 0, 0, 2.2, 1), 0, 1.4, 0.04));
          for (const [x0, x1, y0, y1, z] of [[-3, -2.55, 0, 3, 0.16], [2.55, 3, 0, 3, 0.16], [-2.55, 2.55, 0, 0.55, 0.12], [-2.55, 2.55, 2.62, 3, 0.14], ...(open ? [[-0.9, -0.82, 0.55, 2.62, 0.09], [0.82, 0.9, 0.55, 2.62, 0.09], [-2.55, 2.55, 2.12, 2.17, 0.08]] : [])]) frameG.push(box(x0, x1, y0, y1, 0, z).applyMatrix4(m));
          signG.push(q(quad(5.4, 0.62, 0, 1 - (k + 1) / 8, 1, 1 - k / 8), 0, 3.02, 0.24)); frameG.push(box(-2.75, 2.75, 2.67, 3.37, 0.02, 0.22).applyMatrix4(m));
          if (r() < 0.55) { const g = new THREE.BoxGeometry(5.3, 0.04, 1.25), c = new THREE.Color(AWN[Math.floor(r() * 6)]), a = new Float32Array(g.getAttribute('position').count * 3); for (let j = 0; j < a.length; j += 3) c.toArray(a, j); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); awnG.push(g.rotateX(0.42).translate(0, 2.42, 0.78).applyMatrix4(m)); }
          i += 2; continue;
        }
        const d = i === door, st = d ? 'Door' : style[i] || ''; add(st ? 'w' + st : 'wall', at(i, 0), tone); if (d) add('door', at(i, 0)); else { if (st) add('n' + st, at(i, 0), undefined, r() < 0.3); add('base', at(i, 0)); } i++;
      }
      for (let i = 0; i < n; i++) { add('cornice', at(i, 3)); for (let y = 1; y < b.floors; y++) { const st = style[i]; add(st ? 'w' + st : 'wall', at(i, y * 3), tone); if (st) add('n' + st, at(i, y * 3), undefined, r() < 0.2); } add('crown', at(i, b.floors * 3 - 0.06)); }
      for (const e of [0, n]) for (let y = 0; y < b.floors; y++) add('pier', at(e - 0.5, y * 3).multiply(M(e ? -1.63 : -1.38, 0, 0)));
      if (inner && f !== 'n' && n > 4 && r() < 0.5) { const c = 2 + Math.floor(r() * (n - 4)); for (let y = 1; y < b.floors; y++) { add('fireDeck', at(c, y * 3 - 2.62 + 2.6, 0.72)); if (y < b.floors - 1) add('fireStair', at(c, y * 3 + 0.05, 0.75)); } }
    };
    for (const b of BUILDINGS) {
      const h = b.floors * 3; core.push(box(b.x0 + 0.26, b.x1 - 0.26, 0, h - 0.05, b.z0 + 0.26, b.z1 - 0.26)); roofs.push(box(b.x0, b.x1, h - 0.06, h + 0.62, b.z0, b.z0 + 0.3), box(b.x0, b.x1, h - 0.06, h + 0.62, b.z1 - 0.3, b.z1), box(b.x0, b.x0 + 0.3, h - 0.06, h + 0.62, b.z0, b.z1), box(b.x1 - 0.3, b.x1, h - 0.06, h + 0.62, b.z0, b.z1), box(b.x0 + 3, b.x0 + 6, h, h + 2.4, b.z0 + 4, b.z0 + 8));
      for (const f of b.faces) facade(b, f);
      // bare party wall where a taller building looks over its neighbour
      const nb = BUILDINGS.find((o) => o !== b && o.z0 === b.z0 && o.z1 === b.z1 && (o.x0 === b.x1 || o.x1 === b.x0)), east = nb && nb.x0 === b.x1; if (nb && nb.floors < b.floors) for (let z = b.z0 + 1.5; z < b.z1; z += 3) for (let y = nb.floors; y < b.floors; y++) add('wall', M(east ? b.x1 : b.x0, y * 3, z, east ? H : -H), wash(b.tone));
    }
    const plain = surface(T.walld, T.walln, { tint: 0x9b948a, grime: 0.6 }), dark = surface(T.metald, T.metaln, { tint: 0x4a4742, grime: 0.45 }); put(core, plain, true); put(roofs, plain); put(frameG, dark);
    const inside = interiors(); put(shopG, new THREE.MeshStandardMaterial({ map: inside, emissiveMap: inside, emissive: 0xffffff, emissiveIntensity: 0.62, color: 0x555555, roughness: 0.08, envMapIntensity: 0.9 })); put(signG, new THREE.MeshStandardMaterial({ map: signs(), roughness: 0.7 })); put(shutG, surface(T.metald, T.metaln, { tint: 0x9aa3a0, grime: 0.55 }));
    put(awnG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), true);

    // ---- ground
    const road = surface(T.tard, T.tarn, { tint: 0xb9b7b4, grime: 0.35, wet: 0.5 }), pave = surface(T.floord, T.floorn, { tint: 0xc4beb4, grime: 0.4, wet: 0.35 }), square = surface(T.floord, T.floorn, { tint: 0xc9b8a0, grime: 0.34, wet: 0.5 });
    const flat = (x0: number, x1: number, z0: number, z1: number, y: number, uv = 0.22) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-H).translate((x0 + x1) / 2, y, (z0 + z1) / 2), p = g.getAttribute('position'), t = g.getAttribute('uv'); for (let i = 0; i < 4; i++) t.setXY(i, p.getX(i) * uv, p.getZ(i) * uv); return g; };
    const { x: CX, z: CZ } = CITY, W = 2.6, walks: THREE.BufferGeometry[] = [], curbs: THREE.BufferGeometry[] = [], paint: THREE.BufferGeometry[] = [];
    put([flat(-CX - 2, CX + 2, -CZ - 2, CZ + 2, -0.03, 0.16)], road);
    const ring = (x0: number, x1: number, z0: number, z1: number) => { for (const [a, b, c, d] of [[x0, x1, z0, z0 + 0.16], [x0, x1, z1 - 0.16, z1], [x0, x0 + 0.16, z0, z1], [x1 - 0.16, x1, z0, z1]]) curbs.push(box(a, b, -0.03, 0.035, c, d)); };
    // blocks that share an alley share one pavement
    for (const [x0, x1, z0, z1] of [...[-1, 1].flatMap((s) => [-1, 1].map((t) => [t < 0 ? -63 : 6, t < 0 ? -6 : 63, s < 0 ? -60 : 33, s < 0 ? -33 : 60])), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => [t < 0 ? -63 : 36, t < 0 ? -36 : 63, s < 0 ? -30 : 6, s < 0 ? -6 : 30]))]) { walks.push(flat(x0 - W, x1 + W, z0 - W, z1 + W, 0.004)); ring(x0 - W, x1 + W, Math.abs(z0) === 30 ? z0 - 0.5 : z0 - W, Math.abs(z1) === 30 ? z1 + 0.5 : z1 + W); }
    walks.push(flat(-CX, CX, -CZ, -CZ + W, 0.004), flat(-CX, CX, CZ - W, CZ, 0.004), flat(-CX, -CX + W, -CZ + W, CZ - W, 0.004), flat(CX - W, CX, -CZ + W, CZ - W, 0.004)); curbs.push(box(-CX + W, CX - W, -0.03, 0.035, -CZ + W - 0.16, -CZ + W), box(-CX + W, CX - W, -0.03, 0.035, CZ - W, CZ - W + 0.16), box(-CX + W - 0.16, -CX + W, -0.03, 0.035, -CZ + W, CZ - W), box(CX - W, CX - W + 0.16, -0.03, 0.035, -CZ + W, CZ - W));
    put(walks, pave); put([flat(-PLAZA.x, PLAZA.x, -PLAZA.z, PLAZA.z, 0.008, 0.3)], square); ring(-PLAZA.x, PLAZA.x, -PLAZA.z, PLAZA.z); put(curbs, plain);
    // laid stone: joints every three metres, a dark border and a dark apron round the court
    { const joint: THREE.BufferGeometry[] = [], band: THREE.BufferGeometry[] = []; for (let v = -21; v <= 21; v += 3) joint.push(flat(v - 0.025, v + 0.025, -PLAZA.z + 1.5, PLAZA.z - 1.5, 0.011)); for (let v = -18; v <= 18; v += 3) joint.push(flat(-PLAZA.x + 1.5, PLAZA.x - 1.5, v - 0.025, v + 0.025, 0.011));
      for (const s of [-1, 1]) { band.push(flat(-PLAZA.x + 0.2, PLAZA.x - 0.2, s * 20.05 - 0.55, s * 20.05 + 0.55, 0.0115, 0.3), flat(s * 23.05 - 0.55, s * 23.05 + 0.55, -19.5, 19.5, 0.0115, 0.3), flat(-19.5, 19.5, s * 17.4 - 0.2, s * 17.4 + 0.2, 0.0115, 0.3), flat(s * 20.4 - 0.2, s * 20.4 + 0.2, -17.6, 17.6, 0.0115, 0.3)); }
      const disc = new THREE.RingGeometry(9.0, 10.1, 96).rotateX(-H).translate(0, 0.012, 0), dp = disc.getAttribute('position'), dt = disc.getAttribute('uv'); for (let i = 0; i < dp.count; i++) dt.setXY(i, dp.getX(i) * 0.3, dp.getZ(i) * 0.3); band.push(disc);
      const off = (m: THREE.Material, k: number) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; return m; }; put(joint, off(new THREE.MeshStandardMaterial({ color: 0x3b352d, roughness: 0.95 }), 1)); put(band, off(surface(T.floord, T.floorn, { tint: 0x6f655a, grime: 0.4, wet: 0.4 }), 2)); }
    const dash = (x: number, z: number, w: number, d: number) => paint.push(flat(x - w / 2, x + w / 2, z - d / 2, z + d / 2, -0.018)); for (const s of [-1, 1]) { for (let v = -60; v <= 60; v += 4) { dash(v, s * 66, 2, 0.12); dash(s * 69 * 0.985, v, 0.12, 2); if (Math.abs(v) > 38 && Math.abs(v) < 58) { dash(0, v, 0.12, 2); dash(v + s, 0, 2, 0.12); } if (Math.abs(v) < 26) { dash(v, s * 26, 2, 0.12); if (Math.abs(v) < 22) dash(s * 29, v, 0.12, 2); } } for (let i = -3; i < 4; i++) { dash(i * 0.95, s * 25.8, 0.5, 6.6); dash(s * 28.8, i * 0.95, 6.6, 0.5); dash(i * 0.95, s * 65.8, 0.5, 6.2); } }
    put(paint, new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
    // painted court in the middle of the plaza, where duels happen
    put([new THREE.RingGeometry(8.7, 8.95, 96).rotateX(-H).translate(0, 0.014, 0), new THREE.RingGeometry(8.3, 8.38, 96).rotateX(-H).translate(0, 0.014, 0), flat(-0.06, 0.06, -8.3, 8.3, 0.014)], new THREE.MeshStandardMaterial({ color: 0xa8402c, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3 }));
    // soft dark where walls meet the ground
    { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 64); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.62)'); g.fillStyle = l; g.fillRect(0, 0, 4, 64); const ao: THREE.BufferGeometry[] = []; const strip = (x: number, z: number, len: number, yaw: number) => ao.push(new THREE.PlaneGeometry(len, 1.7).rotateX(-H).rotateY(yaw + Math.PI).translate(x + Math.sin(yaw) * 0.85, 0.02, z + Math.cos(yaw) * 0.85));
      for (const b of BLOCKS) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; strip(cx, b.z1, b.x1 - b.x0, 0); strip(cx, b.z0, b.x1 - b.x0, Math.PI); strip(b.x1, cz, b.z1 - b.z0, H); strip(b.x0, cz, b.z1 - b.z0, -H); } strip(0, -CZ, CX * 2, 0); strip(0, CZ, CX * 2, Math.PI); strip(-CX, 0, CZ * 2, H); strip(CX, 0, CZ * 2, -H); const e = new THREE.Mesh(mergeGeometries(ao)!, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); G.add(e); }

    // ---- street furniture
    const scale: Record<string, number> = { planter: 2, bench: 1.45, bags: 1.45, bin: 1.12, crate: 1.05, lamppost: 1.12, cart: 1.05, hydrant: 1, car: 1 };
    for (const t of THINGS) { if (t.k === 'sculpture') { this.letters(t.x, t.z, put); continue; } const m = M(t.x, 0, t.z, t.yaw, scale[t.k]); add(t.k, m, t.k === 'car' ? new THREE.Color().setHSL(0.08 + t.tone * 0.5, 0.18, 0.5 + t.tone * 0.35) : undefined); if (t.k === 'planter') for (const o of [-0.62, 0.62]) add('shrub', M(t.x + Math.cos(t.yaw) * o, 0.78, t.z - Math.sin(t.yaw) * o, t.yaw + o * 2, [1.05, 2.1, 2.6])); if (t.k === 'lamppost') this.heads.push(new THREE.Vector3(t.x, 4.05, t.z)); }
    for (let v = -52; v < 60; v += 21) for (const s of [-1, 1]) { add('manhole', M(v, -0.075, s * 64.5, v)); add('manhole', M(s * 67, -0.075, v, v)); }
    const facadePart = /^(w|n|door|cornice|crown|base|pier|fire)/, tmp = new THREE.Matrix4();
    for (const b of bins.values()) for (const p of parts(b.n)) { if (/bulb/.test(p.m.name)) continue; const glass = b.on && /glass/.test(p.m.name), im = new THREE.InstancedMesh(p.g, glass ? glow(p.m) : p.m, b.mats.length), tint = b.n === 'car' || (/plaster/.test(p.m.name) && b.n[0] === 'w'); b.mats.forEach((m, i) => { im.setMatrixAt(i, tmp.multiplyMatrices(m, p.l)); if (tint) im.setColorAt(i, b.cols[i]); }); im.receiveShadow = true; im.castShadow = !facadePart.test(b.n) || (!this.lite && /fire/.test(b.n)); im.computeBoundingSphere(); G.add(im); const far = /^(cornice|base|pier|manhole|hydrant|bench|shrub|bags|bin)/.test(b.n) ? 55 : /^(crown|fire|crate|planter)/.test(b.n) ? 95 : this.lite && b.n[0] === 'n' ? 70 : 0; if (far) this.fine.push([im, this.lite ? far * 0.65 : far]); }
    { const g = new THREE.SphereGeometry(0.13, 10, 8), im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1.5) }), this.heads.length); this.heads.forEach((h, i) => im.setMatrixAt(i, M(h.x, h.y - 0.35, h.z))); im.frustumCulled = false; G.add(im); }
    for (let i = 0; i < (this.lite ? 2 : 4); i++) { const l = new THREE.PointLight(0xffb873, 22, 13, 1.6); G.add(l); this.lights.push(l); }
    G.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
    for (const l of this.lights) l.matrixAutoUpdate = true;
  }
  /** LEAK in steel letters taller than a person, at the head of the plaza. */
  private letters(x: number, z: number, put: (g: THREE.BufferGeometry[], m: THREE.Material, cast?: boolean) => void) {
    const g: THREE.BufferGeometry[] = [], D = 0.42, b = (cx: number, y0: number, y1: number, w: number, dx = 0) => g.push(box(x + cx - w / 2 + dx, x + cx + w / 2 + dx, y0, y1, z - D, z + D)), bar = (cx: number, cy: number, len: number, a: number) => g.push(new THREE.BoxGeometry(0.62, len, D * 2).rotateZ(a).translate(x + cx, cy, z));
    b(-4.1, 0.3, 3.5, 0.62); b(-3.25, 0.3, 0.92, 1.1); b(-1.75, 0.3, 3.5, 0.62); for (const y of [0.3, 1.6, 2.9]) b(-0.95, y, y + 0.6, 1.0); bar(0.98, 1.9, 3.3, -0.2); bar(1.62, 1.9, 3.3, 0.2); b(1.3, 1.0, 1.5, 0.9); b(3.05, 0.3, 3.5, 0.62); bar(3.85, 2.65, 1.95, -0.52); bar(3.9, 1.15, 1.95, 0.5);
    put(g, new THREE.MeshStandardMaterial({ color: 0xb03420, roughness: 0.42, metalness: 0.15 }), true); put([box(x - 4.9, x + 4.9, 0, 0.3, z - 0.75, z + 0.75)], new THREE.MeshStandardMaterial({ color: 0x5d5850, roughness: 0.9 }), true);
  }
  /** The few real lights follow the player from lamp to lamp. */
  update(x: number, z: number) { if (!this.group.visible || !this.heads.length) return; const near = [...this.heads].sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2); for (const [m, far] of this.fine) { const s = m.boundingSphere!; m.visible = Math.hypot(s.center.x - x, s.center.z - z) - s.radius < far; } this.lights.forEach((l, i) => { l.position.set(near[i].x, near[i].y - 0.45, near[i].z); l.updateMatrixWorld(); }); }
}
