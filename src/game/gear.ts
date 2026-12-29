// Fighter identity gear: helmets, furnace cores, storm pack, cable coil, hooded scarf and armor
// plates, all attached to the Quaternius humanoid rig in rest pose. The outfits themselves
// (recolored in scripts/assets/build_fighters.mjs) carry the cloth, leather, boots and faces;
// this module adds the hero silhouette and the glowing accents for Rook, Cable and Blastforge.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function attachToBone(root: THREE.Object3D, boneName: string, mesh: THREE.Object3D, worldPos: THREE.Vector3, euler?: THREE.Euler) {
  const bone = root.getObjectByName(boneName);
  if (!bone) return;
  root.add(mesh);
  mesh.position.copy(worldPos);
  if (euler) mesh.rotation.copy(euler);
  root.updateMatrixWorld(true);
  bone.attach(mesh);
}

function std(color: number, rough: number, metal = 0.05, env = 0.8): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: env });
}
function glowMat(color: number, emissive: number, intensity: number, env = 0.65): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.32, metalness: 0.1, envMapIntensity: env });
}

// ---- shared geometry cache + procedural helpers ----------------------------
const geoCache = new Map<string, THREE.BufferGeometry>();
function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}
function rbox(w: number, h: number, d: number, r = 0.02): THREE.BufferGeometry {
  return cached(`rb:${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) * 0.48)));
}

// Tapered tube along a Catmull-Rom curve (horns, flame plumes, molten cracks, glow threads).
function taperTube(pts: [number, number, number][], r0: number, r1: number, radial = 8, segs = 16, pow = 1.1): THREE.BufferGeometry {
  const key = `tt:${JSON.stringify(pts)}|${r0}|${r1}|${radial}|${segs}|${pow}`;
  return cached(key, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const pos: number[] = [], idx: number[] = [], uv: number[] = [];
    let nrm: THREE.Vector3 | null = null;
    const up = new THREE.Vector3(0, 0, 1), alt = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      if (!nrm) { nrm = new THREE.Vector3().crossVectors(tan, up); if (nrm.lengthSq() < 1e-4) nrm.crossVectors(tan, alt); nrm.normalize(); }
      else { nrm.addScaledVector(tan, -nrm.dot(tan)); if (nrm.lengthSq() < 1e-6) nrm.crossVectors(tan, up); nrm.normalize(); }
      const bi = new THREE.Vector3().crossVectors(tan, nrm).normalize();
      const r = r0 + (r1 - r0) * Math.pow(t, pow);
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
        pos.push(c.x + nrm.x * ca + bi.x * sa, c.y + nrm.y * ca + bi.y * sa, c.z + nrm.z * ca + bi.z * sa);
        uv.push(j / radial, t);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = (i + 1) * radial + j, d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  });
}

// Flat cloth ribbon with a vertex-colour gradient (Rook's scarf tails).
function ribbonGeo(
  pts: [number, number, number][], widths: number[], segs = 16,
  colA: [number, number, number] = [0.07, 0.055, 0.13], colB: [number, number, number] = [0.3, 0.13, 0.56],
  normal: [number, number, number] = [0, 0, 1],
): THREE.BufferGeometry {
  const key = `rib:${JSON.stringify(pts)}|${widths}|${segs}|${colA}|${colB}|${normal}`;
  return cached(key, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const n = new THREE.Vector3(...normal).normalize();
    const pos: number[] = [], col: number[] = [], idx: number[] = [], uv: number[] = [];
    const wp = (t: number) => { const f = t * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(f)), u = f - i; return widths[i] + (widths[i + 1] - widths[i]) * u; };
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, c = curve.getPointAt(t), tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(tan, n); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
      const w = wp(t) * 0.5, k = Math.pow(t, 1.6);
      const cr = colA[0] + (colB[0] - colA[0]) * k, cg = colA[1] + (colB[1] - colA[1]) * k, cb = colA[2] + (colB[2] - colA[2]) * k;
      pos.push(c.x - side.x * w, c.y - side.y * w, c.z - side.z * w, c.x + side.x * w, c.y + side.y * w, c.z + side.z * w);
      col.push(cr, cg, cb, cr, cg, cb); uv.push(0, t, 1, t);
    }
    for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  });
}

function kit(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const P = (name: string) => { const b = root.getObjectByName(name); const v = new THREE.Vector3(); if (b) b.getWorldPosition(v); return v; };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // world-space placed, bone-attached mesh (rest pose)
  const put = (bone: string, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    attachToBone(root, bone, m, new THREE.Vector3(x, y, z), new THREE.Euler(rx, ry, rz));
    m.scale.set(sx, sy, sz);
    return m;
  };
  const Y = new THREE.Vector3(0, 1, 0);
  // tapered cylinder between two rest-pose world points, attached to one bone
  const between = (bone: string, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, rTop: number, rBot: number, radial = 12, open = false) => {
    const d = new THREE.Vector3().subVectors(b, a); const len = Math.max(0.001, d.length());
    const geo = cached(`bt:${rTop}|${rBot}|${len.toFixed(4)}|${radial}|${open}`, () => new THREE.CylinderGeometry(rTop, rBot, len, radial, 1, open));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(Y, d.clone().normalize());
    root.add(m); root.updateMatrixWorld(true);
    const boneObj = root.getObjectByName(bone); if (boneObj) boneObj.attach(m);
    return m;
  };
  // group attach point for animated cloth
  const group = (bone: string, at: THREE.Vector3, children: THREE.Object3D[], opts: { sway?: boolean; phase?: number } = {}) => {
    const g = new THREE.Group();
    g.position.copy(at);
    for (const c of children) g.add(c);
    attachToBone(root, bone, g, at.clone());
    if (opts.sway) {
      const list = (root.userData.clothGroups ||= []) as { node: THREE.Object3D; rx: number; rz: number; phase: number }[];
      list.push({ node: g, rx: g.rotation.x, rz: g.rotation.z, phase: opts.phase ?? 0 });
    }
    return g;
  };
  return { P, put, between, group, V };
}

// ============================================================ ROOK — violet shadow
export function dressRook(root: THREE.Object3D, _side: 0 | 1 = 0) {
  const { P, put, group, V } = kit(root);
  const head = P('Head'), neck = P('neck_01'), pel = P('pelvis');
  const hx = head.x, hy = head.y, hz = head.z;
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1c1a2e, roughness: 0.86, metalness: 0.04, envMapIntensity: 0.5, side: THREE.DoubleSide });
  const clothDark = new THREE.MeshStandardMaterial({ color: 0x14121f, roughness: 0.8, metalness: 0.06, envMapIntensity: 0.5, side: THREE.DoubleSide });
  const gun = std(0x211f2c, 0.34, 0.72, 0.9);
  const steel = std(0x3f3a58, 0.32, 0.8, 0.95);
  const violet = glowMat(0x1b0b32, 0x9a5cff, 2.8);
  const violetSoft = glowMat(0x170a2c, 0x7a3cff, 1.4);
  const violetThread = glowMat(0x170a2c, 0x7a3cff, 0.9);
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88, metalness: 0.03, emissive: 0x120927, emissiveIntensity: 0.35, envMapIntensity: 0.4, side: THREE.DoubleSide });

  // face under the hood: band frame, angled violet eye slits, respirator mask, cheek vents
  put('Head', cached('rkBand', () => new THREE.TorusGeometry(0.104, 0.023, 10, 26)), gun, hx, hy + 0.058, hz + 0.004, Math.PI / 2, 0, 0, 1.0, 1.0, 1.08);
  put('Head', rbox(0.17, 0.03, 0.038, 0.013), gun, hx, hy + 0.104, hz + 0.082, 0.2, 0, 0);
  for (const s of [-1, 1]) {
    put('Head', rbox(0.056, 0.015, 0.022, 0.006), violet, hx + s * 0.042, hy + 0.066, hz + 0.114, 0, s * -0.26, s * 0.16);
    put('Head', rbox(0.03, 0.05, 0.05, 0.012), gun, hx + s * 0.082, hy - 0.02, hz + 0.048, Math.PI / 2, s * 0.45, 0);
    put('Head', cached('rkCyl', () => new THREE.CylinderGeometry(0.02, 0.024, 0.05, 10)), steel, hx + s * 0.088, hy - 0.026, hz + 0.068, Math.PI / 2 - 0.15, s * 0.45, 0);
    put('Head', cached('rkCylTip', () => new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10)), violetSoft, hx + s * 0.102, hy - 0.03, hz + 0.088, Math.PI / 2 - 0.15, s * 0.45, 0);
  }
  put('Head', rbox(0.112, 0.072, 0.06, 0.028), clothDark, hx, hy - 0.02, hz + 0.08, -0.12, 0, 0);
  put('Head', rbox(0.066, 0.02, 0.02, 0.008), steel, hx, hy - 0.006, hz + 0.112, -0.12, 0, 0);
  for (const dx of [-0.018, 0, 0.018]) put('Head', rbox(0.007, 0.028, 0.012, 0.003), violetSoft, hx + dx, hy - 0.044, hz + 0.108, -0.12, 0, 0);

  // gathered scarf collar + three long tattered tails with violet glow threads
  put('neck_01', cached('rkScarf', () => new THREE.TorusGeometry(0.112, 0.042, 10, 24)), cloth, neck.x, neck.y + 0.028, neck.z, Math.PI / 2 - 0.1, 0, 0, 1.06, 0.95, 0.98);
  const tailOrigin = V(0, neck.y + 0.01, neck.z - 0.095);
  const tails: THREE.Object3D[] = [];
  const tailDefs: { pts: [number, number, number][]; w: number[] }[] = [
    { pts: [[0.05, 0.0, 0.0], [0.13, -0.18, -0.1], [0.1, -0.48, -0.14], [0.17, -0.78, -0.1], [0.12, -1.04, -0.04]], w: [0.07, 0.102, 0.09, 0.06, 0.014] },
    { pts: [[-0.055, 0.0, -0.01], [-0.13, -0.2, -0.12], [-0.08, -0.52, -0.16], [-0.17, -0.82, -0.11], [-0.1, -1.1, -0.05]], w: [0.065, 0.094, 0.082, 0.054, 0.012] },
    { pts: [[0.0, -0.02, -0.02], [0.015, -0.25, -0.15], [0.03, -0.56, -0.19], [-0.02, -0.86, -0.15], [0.02, -1.14, -0.08]], w: [0.058, 0.084, 0.074, 0.046, 0.01] },
  ];
  for (const d of tailDefs) {
    tails.push(new THREE.Mesh(ribbonGeo(d.pts, d.w), scarfMat));
    const edge: [number, number, number][] = d.pts.map((p, i) => [p[0] + d.w[Math.min(d.w.length - 1, i)] * 0.44, p[1] - 0.005, p[2] + 0.006]);
    tails.push(new THREE.Mesh(taperTube(edge, 0.005, 0.0015, 5, 16), violetThread));
  }
  group('spine_03', tailOrigin, tails, { sway: true, phase: 0.6 });

  // hip crystal, belt charm, daggers and bracer inlays
  const sp = P('spine_03'), sp2 = P('spine_02');
  for (const s of [-1, 1]) put('spine_03', rbox(0.018, 0.2, 0.022, 0.007), violetSoft, sp.x + s * 0.07, sp.y + 0.0, sp.z + 0.132, -0.06, 0, s * -0.16);
  put('spine_02', rbox(0.11, 0.016, 0.02, 0.006), violetSoft, sp2.x, sp2.y + 0.05, sp2.z + 0.126, -0.08, 0, 0);
  put('pelvis', cached('rkCrystal', () => new THREE.OctahedronGeometry(0.045, 0)), violet, pel.x + 0.185, pel.y + 0.03, pel.z + 0.075, 0, 0, 0, 0.75, 1.25, 0.75);
  put('pelvis', cached('rkCrystalRing', () => new THREE.TorusGeometry(0.036, 0.01, 6, 14)), steel, pel.x + 0.185, pel.y + 0.03, pel.z + 0.075, 0, Math.PI / 2, 0);
  for (const s of [-1, 1]) {
    const k = s > 0 ? 'l' : 'r';
    put('pelvis', cached('rkDagger', () => new THREE.CylinderGeometry(0.014, 0.018, 0.26, 8)), steel, pel.x + s * 0.165, pel.y - 0.06, pel.z - 0.075, 0.5, 0, s * 0.55);
    put('pelvis', cached('rkGrip', () => new THREE.CylinderGeometry(0.02, 0.022, 0.08, 8)), gun, pel.x + s * 0.19, pel.y + 0.065, pel.z - 0.03, 0.5, 0, s * 0.55);
    const sh = P('upperarm_' + k), la = P('lowerarm_' + k), wr = P('hand_' + k);
    const mx = (la.x + wr.x) / 2, mz = (la.z + wr.z) / 2;
    put('lowerarm_' + k, rbox(0.115, 0.016, 0.022, 0.007), violetSoft, mx, la.y + 0.062, mz + 0.045, 0, 0, s * 0.04);
    put('lowerarm_' + k, rbox(0.07, 0.012, 0.018, 0.006), gun, mx + s * 0.02, la.y + 0.066, mz - 0.04);
    put('upperarm_' + k, rbox(0.085, 0.014, 0.02, 0.006), violet, sh.x + s * 0.075, sh.y + 0.088, sh.z + 0.075, 0, 0, s * -0.15);
    const ft = P('foot_' + k), kn = P('calf_' + k);
    put('foot_' + k, rbox(0.06, 0.016, 0.024, 0.006), violetSoft, ft.x, ft.y + 0.03, ft.z + 0.15);
    put('calf_' + k, cached('rkKneeRing', () => new THREE.TorusGeometry(0.078, 0.008, 6, 16)), violetSoft, kn.x, kn.y - 0.02, kn.z, Math.PI / 2, 0, 0);
  }
  mergeGear(root);
}

// ============================================================ CABLE — orange storm
export function dressCable(root: THREE.Object3D, _side: 0 | 1 = 0) {
  const { P, put, V } = kit(root);
  const head = P('Head'), sp = P('spine_03'), pel = P('pelvis');
  const hx = head.x, hy = head.y, hz = head.z;
  const hat = std(0xc98512, 0.4, 0.15, 0.95);
  const hatDk = std(0x8f5c0b, 0.46, 0.15, 0.85);
  const rubber = std(0x15161b, 0.86, 0.03, 0.4);
  const steel = std(0x8b949f, 0.3, 0.88, 0.95);
  const gun = std(0x2a2d35, 0.42, 0.7, 0.85);
  const orange = std(0xe8680e, 0.5, 0.15, 0.7);
  const fabric = std(0x272a32, 0.86, 0.03, 0.45);
  const storm = glowMat(0x0a2233, 0x58c4ff, 2.0);
  const stormSoft = glowMat(0x0a2233, 0x58c4ff, 1.1);
  const lens = glowMat(0x223344, 0xcfe9ff, 1.4);
  const glass = new THREE.MeshStandardMaterial({ color: 0x0e141c, roughness: 0.12, metalness: 0.55, envMapIntensity: 1.2 });

  // ---- hard hat: lathe dome, rolled brim, center ridge, vents, headlamp, goggles up on the front
  const baseY = hy + 0.104;
  put('Head', cached('cbDome', () => new THREE.LatheGeometry([[0.152, 0], [0.158, 0.016], [0.154, 0.05], [0.142, 0.088], [0.118, 0.118], [0.083, 0.136], [0.04, 0.144], [0.001, 0.147]].map(([r, y]) => new THREE.Vector2(r, y)), 28)), hat, hx, baseY, hz + 0.004, 0, 0, 0, 0.99, 1, 1.12);
  put('Head', cached('cbBrim', () => new THREE.CylinderGeometry(0.164, 0.178, 0.03, 28)), hatDk, hx, baseY + 0.002, hz + 0.03, 0.08, 0, 0, 1.0, 1, 1.15);
  put('Head', cached('cbBrimEdge', () => new THREE.TorusGeometry(0.176, 0.011, 8, 28)), hat, hx, baseY - 0.011, hz + 0.024, Math.PI / 2 + 0.08, 0, 0, 1.0, 1.15, 1.0);
  put('Head', rbox(0.046, 0.036, 0.27, 0.018), hatDk, hx, baseY + 0.14, hz + 0.004, 0.02, 0, 0);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) put('Head', rbox(0.012, 0.032, 0.055, 0.005), rubber, hx + s * 0.146, baseY + 0.056, hz - 0.055 + k * 0.036, 0, s * 0.5, 0);
  put('Head', cached('cbLamp', () => new THREE.CylinderGeometry(0.036, 0.041, 0.058, 14)), gun, hx, baseY + 0.085, hz + 0.176, Math.PI / 2, 0, 0);
  put('Head', cached('cbLens', () => new THREE.CylinderGeometry(0.027, 0.027, 0.014, 14)), lens, hx, baseY + 0.085, hz + 0.208, Math.PI / 2, 0, 0);
  put('Head', cached('cbStrap', () => new THREE.TorusGeometry(0.15, 0.012, 8, 28)), rubber, hx, baseY + 0.096, hz + 0.004, Math.PI / 2, 0, 0, 0.99, 1, 1.12);
  for (const s of [-1, 1]) {
    put('Head', cached('cbGogRim', () => new THREE.TorusGeometry(0.031, 0.009, 8, 18)), steel, hx + s * 0.045, baseY + 0.106, hz + 0.165, -0.42, s * 0.13, 0);
    put('Head', cached('cbGogLens', () => new THREE.CylinderGeometry(0.027, 0.027, 0.012, 14)), glass, hx + s * 0.045, baseY + 0.106, hz + 0.167, 1.15, s * 0.13, 0);
  }

  // ---- chest harness: diagonal strap, buckle, radio, pouch
  const fz = 0.15;
  put('spine_03', rbox(0.052, 0.52, 0.022, 0.01), rubber, sp.x, sp.y - 0.02, sp.z + fz, 0, 0, -0.62);
  put('spine_03', rbox(0.072, 0.062, 0.03, 0.012), steel, sp.x + 0.005, sp.y - 0.02, sp.z + fz + 0.014);
  put('spine_03', rbox(0.078, 0.1, 0.048, 0.016), fabric, sp.x - 0.095, sp.y + 0.075, sp.z + fz + 0.02, 0, 0, -0.25);
  put('spine_03', rbox(0.082, 0.028, 0.052, 0.01), orange, sp.x - 0.103, sp.y + 0.113, sp.z + fz + 0.02, 0, 0, -0.25);
  put('spine_03', rbox(0.062, 0.095, 0.045, 0.016), gun, sp.x + 0.105, sp.y + 0.01, sp.z + fz + 0.006, 0, 0, 0.16);
  put('spine_03', rbox(0.01, 0.06, 0.012, 0.004), stormSoft, sp.x + 0.128, sp.y + 0.03, sp.z + fz + 0.032, 0, 0, 0.16);
  put('spine_03', cached('cbAnt', () => new THREE.CylinderGeometry(0.007, 0.009, 0.11, 6)), rubber, sp.x + 0.088, sp.y + 0.105, sp.z + fz + 0.01, 0, 0, 0.2);
  put('spine_03', cached('cbAntTip', () => new THREE.SphereGeometry(0.013, 8, 6)), stormSoft, sp.x + 0.077, sp.y + 0.158, sp.z + fz + 0.01);

  // ---- storm pack: battery box, glowing cells, exhaust pipes, orange cap
  const bkZ = sp.z - 0.178;
  put('spine_03', rbox(0.255, 0.31, 0.125, 0.036), gun, sp.x, sp.y + 0.005, bkZ);
  put('spine_03', rbox(0.2, 0.05, 0.02, 0.01), steel, sp.x, sp.y + 0.135, bkZ - 0.066);
  put('spine_03', rbox(0.235, 0.045, 0.11, 0.014), orange, sp.x, sp.y + 0.145, bkZ + 0.006);
  for (const s of [-1, 1]) {
    put('spine_03', cached('cbCell', () => new THREE.CylinderGeometry(0.031, 0.031, 0.155, 12)), storm, sp.x + s * 0.066, sp.y + 0.01, bkZ - 0.075);
    put('spine_03', cached('cbCap', () => new THREE.CylinderGeometry(0.038, 0.038, 0.024, 12)), steel, sp.x + s * 0.066, sp.y + 0.098, bkZ - 0.075);
    put('spine_03', cached('cbCap', () => new THREE.CylinderGeometry(0.038, 0.038, 0.024, 12)), steel, sp.x + s * 0.066, sp.y - 0.078, bkZ - 0.075);
    put('spine_03', cached('cbPipe', () => new THREE.CylinderGeometry(0.028, 0.036, 0.15, 10)), steel, sp.x + s * 0.09, sp.y + 0.205, sp.z - 0.165, 0.38, 0, 0);
  }
  put('spine_03', rbox(0.06, 0.04, 0.06, 0.015), rubber, sp.x, sp.y + 0.172, bkZ - 0.01);

  // ---- shoulder cable coil (three braided loops) with a live blue core
  const cx = sp.x - 0.165, cy = sp.y + 0.175, cz = sp.z - 0.12;
  for (let k = 0; k < 3; k++) {
    put('spine_03', cached('cbCoil', () => new THREE.TorusGeometry(0.112, 0.023, 9, 26)), rubber, cx - k * 0.011, cy - k * 0.012, cz - k * 0.018, 1.05 + k * 0.05, 0.42, 0.5 + k * 0.06);
  }
  put('spine_03', cached('cbCoilGlow', () => new THREE.TorusGeometry(0.112, 0.0075, 8, 26)), storm, cx - 0.016, cy - 0.016, cz - 0.026, 1.13, 0.42, 0.6);
  put('spine_03', rbox(0.05, 0.075, 0.04, 0.012), steel, cx - 0.01, cy + 0.105, cz - 0.02, 0.2, 0.3, 0.3);
  put('spine_03', cached('cbCoilCore', () => new THREE.SphereGeometry(0.035, 12, 10)), storm, cx - 0.01, cy + 0.005, cz - 0.035);
  put('spine_03', taperTube([[cx - 0.02, cy - 0.1, cz - 0.02], [sp.x - 0.13, sp.y + 0.05, bkZ - 0.05], [sp.x - 0.08, sp.y - 0.05, bkZ - 0.06]], 0.021, 0.019, 8, 12), rubber, 0, 0, 0);

  // ---- utility belt with buckle, pouches, wrench and a spare cell
  put('pelvis', cached('cbBelt', () => new THREE.TorusGeometry(0.188, 0.036, 8, 24)), rubber, pel.x, pel.y + 0.078, pel.z, Math.PI / 2, 0, 0, 1.03, 0.86, 1.02);
  put('pelvis', rbox(0.078, 0.068, 0.028, 0.012), steel, pel.x, pel.y + 0.078, pel.z + 0.153);
  for (const [dx, dz, ry] of [[-0.155, 0.06, 0.75], [0.15, 0.05, -0.75], [-0.06, -0.13, 0.2]] as [number, number, number][]) {
    put('pelvis', rbox(0.09, 0.105, 0.055, 0.018), fabric, pel.x + dx, pel.y + 0.0, pel.z + dz, 0, ry, 0);
    put('pelvis', rbox(0.094, 0.032, 0.06, 0.01), orange, pel.x + dx, pel.y + 0.038, pel.z + dz, 0, ry, 0);
    put('pelvis', cached('cbSnap', () => new THREE.SphereGeometry(0.011, 8, 6)), steel, pel.x + dx * 1.14, pel.y + 0.022, pel.z + dz + 0.026, 0, ry, 0);
  }
  put('pelvis', cached('cbWrench', () => new THREE.BoxGeometry(0.1, 0.02, 0.035)), steel, pel.x + 0.185, pel.y - 0.02, pel.z + 0.04, 0.2, 0.3, 1.15);
  put('pelvis', cached('cbWrenchHead', () => new THREE.TorusGeometry(0.03, 0.012, 8, 14, Math.PI * 1.45)), steel, pel.x + 0.235, pel.y - 0.06, pel.z + 0.06, 0.2, 0.3, 0.9);
  put('pelvis', cached('cbSpare', () => new THREE.CylinderGeometry(0.024, 0.024, 0.12, 10)), storm, pel.x - 0.185, pel.y - 0.01, pel.z + 0.05, 0.15, 0, 0.12);

  // ---- arms and legs: forearm storm inlays, knuckle plates, knee pads, steel toes
  for (const [k, s] of [['l', 1], ['r', -1]] as [string, number][]) {
    const la = P('lowerarm_' + k), wr = P('hand_' + k), kn = P('calf_' + k), ft = P('foot_' + k);
    const fx = (la.x + wr.x) / 2, fz2 = (la.z + wr.z) / 2;
    put('lowerarm_' + k, rbox(0.115, 0.016, 0.022, 0.007), s > 0 ? stormSoft : gun, fx, la.y + 0.06, fz2 + 0.05, 0, 0, s * 0.04);
    put('hand_' + k, rbox(0.105, 0.034, 0.085, 0.014), gun, wr.x, wr.y + 0.05, wr.z + 0.03);
    put('hand_' + k, rbox(0.085, 0.016, 0.018, 0.006), s > 0 ? stormSoft : steel, wr.x, wr.y + 0.07, wr.z + 0.062);
    put('calf_' + k, rbox(0.132, 0.14, 0.072, 0.03), gun, kn.x, kn.y + 0.03, kn.z + 0.085, -0.1, 0, 0);
    put('calf_' + k, rbox(0.115, 0.024, 0.022, 0.008), orange, kn.x, kn.y + 0.088, kn.z + 0.126, -0.1, 0, 0);
    put('foot_' + k, rbox(0.15, 0.05, 0.06, 0.016), steel, ft.x, ft.y + 0.015, ft.z + 0.16);
  }
  mergeGear(root);
}

// ============================================================ BLASTFORGE — molten iron (P2 ice-blue mirror)
export function dressBlastforge(root: THREE.Object3D, side: 0 | 1) {
  const { P, put, between } = kit(root);
  const blue = side === 1;
  const head = P('Head'), neck = P('neck_01'), sp = P('spine_03'), sp2 = P('spine_02'), sp1 = P('spine_01'), pel = P('pelvis');
  const hx = head.x, hy = head.y, hz = head.z;
  const iron = std(0x4c4754, 0.4, 0.72, 1.0);
  const ironDk = std(0x2a2630, 0.46, 0.62, 0.9);
  const bronze = std(0xa56b2c, 0.32, 0.9, 0.95);
  const bronzeHi = std(0xdba45a, 0.26, 0.92, 1.0);
  const hot = glowMat(blue ? 0x163049 : 0x3d1b06, blue ? 0xc4e8ff : 0xffd27a, 3.0);
  const ember = glowMat(blue ? 0x0e233a : 0x2c0e04, blue ? 0x4faaff : 0xff7a22, 2.1);
  const emberDk = glowMat(blue ? 0x0a1a2e : 0x1e0903, blue ? 0x2f7dff : 0xe0460c, 1.5);
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1c181c, roughness: 0.9, metalness: 0.03, envMapIntensity: 0.4, side: THREE.DoubleSide });
  const clothTip: [number, number, number] = blue ? [0.16, 0.36, 0.8] : [0.42, 0.18, 0.05];

  // ---- horned furnace helm
  put('Head', cached('bfCoif', () => new THREE.SphereGeometry(0.185, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.8)), ironDk, hx, hy + 0.06, hz, 0, 0, 0, 1.04, 1.08, 1.08);
  put('Head', cached('bfFace', () => new THREE.SphereGeometry(0.154, 20, 14, Math.PI / 2 - 1.05, 2.1, Math.PI * 0.3, Math.PI * 0.52)), iron, hx, hy + 0.045, hz, 0, 0, 0, 1.0, 1.06, 1.04);
  put('Head', rbox(0.22, 0.055, 0.055, 0.02), bronze, hx, hy + 0.108, hz + 0.128, -0.16, 0, 0);
  put('Head', rbox(0.038, 0.105, 0.055, 0.015), ironDk, hx, hy + 0.018, hz + 0.166, -0.12, 0, 0);
  for (const s of [-1, 1]) {
    put('Head', rbox(0.074, 0.032, 0.022, 0.008), ironDk, hx + s * 0.05, hy + 0.064, hz + 0.148, 0, s * -0.24, 0);
    put('Head', rbox(0.06, 0.02, 0.024, 0.007), hot, hx + s * 0.05, hy + 0.064, hz + 0.158, 0, s * -0.24, s * 0.17);
    put('Head', rbox(0.05, 0.135, 0.1, 0.022), bronze, hx + s * 0.137, hy + 0.018, hz + 0.028, 0, s * 0.18, 0);
    put('Head', cached('bfEar', () => new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14)), bronze, hx + s * 0.176, hy + 0.052, hz + 0.012, 0, 0, Math.PI / 2);
    put('Head', cached('bfEarDot', () => new THREE.CylinderGeometry(0.02, 0.02, 0.014, 12)), ember, hx + s * 0.192, hy + 0.052, hz + 0.012, 0, 0, Math.PI / 2);
    put('Head', taperTube([[hx + s * 0.1, hy + 0.135, hz - 0.01], [hx + s * 0.19, hy + 0.215, hz - 0.07], [hx + s * 0.255, hy + 0.34, hz - 0.13], [hx + s * 0.245, hy + 0.47, hz - 0.21]], 0.052, 0.006, 10, 16, 1.25), bronze, 0, 0, 0);
    put('Head', cached('bfHornBand', () => new THREE.TorusGeometry(0.052, 0.014, 8, 16)), bronzeHi, hx + s * 0.112, hy + 0.15, hz - 0.022, 0.9, 0, s * -0.6);
  }
  put('Head', rbox(0.112, 0.08, 0.034, 0.012), ironDk, hx, hy - 0.058, hz + 0.135);
  put('Head', rbox(0.088, 0.055, 0.016, 0.006), emberDk, hx, hy - 0.058, hz + 0.148);
  for (let k = -2; k <= 2; k++) put('Head', rbox(0.014, 0.082, 0.024, 0.006), bronze, hx + k * 0.026, hy - 0.058, hz + 0.16);
  put('Head', cached('bfCrest', () => new THREE.ConeGeometry(0.034, 0.12, 6)), bronzeHi, hx, hy + 0.19, hz + 0.11, 0.55, 0, 0);
  put('Head', cached('bfGorget', () => new THREE.TorusGeometry(0.142, 0.042, 10, 22)), bronze, hx, neck.y + 0.015, neck.z + 0.005, Math.PI / 2, 0, 0, 1.02, 1.0, 1.04);

  // ---- flame crown (group "blastHair" is scaled by FighterRig during Awakening)
  const hair = new THREE.Group(); hair.name = 'blastHair';
  const plumes: { pts: [number, number, number][]; r0: number; hot?: boolean }[] = [
    { pts: [[0, 0.04, 0.0], [0.01, 0.24, -0.03], [0.05, 0.44, -0.1], [0.02, 0.62, -0.2]], r0: 0.075, hot: true },
    { pts: [[-0.085, 0.03, -0.02], [-0.15, 0.2, -0.07], [-0.19, 0.38, -0.15], [-0.16, 0.54, -0.24]], r0: 0.062 },
    { pts: [[0.085, 0.03, -0.02], [0.15, 0.2, -0.07], [0.19, 0.38, -0.15], [0.17, 0.52, -0.24]], r0: 0.062 },
    { pts: [[-0.045, 0.0, -0.08], [-0.08, 0.16, -0.16], [-0.06, 0.32, -0.25], [-0.1, 0.46, -0.33]], r0: 0.052 },
    { pts: [[0.05, 0.0, -0.08], [0.08, 0.15, -0.16], [0.07, 0.3, -0.25], [0.11, 0.43, -0.33]], r0: 0.052 },
    { pts: [[0.0, 0.02, -0.06], [0.0, 0.16, -0.12], [0.01, 0.3, -0.19], [0.0, 0.42, -0.27]], r0: 0.045, hot: true },
    { pts: [[-0.12, 0.02, 0.01], [-0.21, 0.12, -0.03], [-0.26, 0.24, -0.09], [-0.25, 0.35, -0.16]], r0: 0.04, hot: true },
    { pts: [[0.12, 0.02, 0.01], [0.21, 0.12, -0.03], [0.26, 0.24, -0.09], [0.25, 0.34, -0.16]], r0: 0.04, hot: true },
  ];
  for (const p of plumes) hair.add(new THREE.Mesh(taperTube(p.pts, p.r0, 0.004, 7, 16, 1.25), p.hot ? hot : ember));
  attachToBone(root, 'Head', hair, new THREE.Vector3(hx, hy + 0.17, hz - 0.055));

  // ---- torso: breastplate, sternum, furnace core, molten cracks, ab plates, back plate + exhaust stacks
  put('spine_03', cached('bfChest', () => new THREE.SphereGeometry(0.27, 22, 14, Math.PI / 2 - 0.98, 1.96, Math.PI * 0.25, Math.PI * 0.55)), iron, hx, sp.y - 0.045, sp.z, 0, 0, 0, 1.0, 1.05, 0.74);
  put('spine_03', rbox(0.34, 0.1, 0.11, 0.04), bronze, sp.x, sp.y + 0.115, sp.z + 0.115, -0.2, 0, 0);
  put('spine_03', cached('bfCollar', () => new THREE.CylinderGeometry(0.185, 0.215, 0.06, 22)), ironDk, sp.x, sp.y + 0.172, sp.z);
  const coreY = sp.y - 0.01, coreZ = sp.z + 0.2;
  put('spine_03', cached('bfCoreBack', () => new THREE.CylinderGeometry(0.09, 0.09, 0.035, 22)), ironDk, sp.x, coreY, coreZ, Math.PI / 2, 0, 0);
  put('spine_03', cached('bfCoreRing', () => new THREE.TorusGeometry(0.108, 0.036, 10, 26)), bronze, sp.x, coreY, coreZ + 0.02);
  put('spine_03', cached('bfCoreInner', () => new THREE.TorusGeometry(0.079, 0.014, 8, 22)), bronzeHi, sp.x, coreY, coreZ + 0.05);
  put('spine_03', cached('bfCoreGlow', () => new THREE.SphereGeometry(0.062, 16, 12)), hot, sp.x, coreY, coreZ + 0.045);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    put('spine_03', cached('bfBolt', () => new THREE.SphereGeometry(0.015, 8, 6)), bronzeHi, sp.x + Math.cos(a) * 0.108, coreY + Math.sin(a) * 0.108, coreZ + 0.052);
  }
  put('spine_03', rbox(0.012, 0.17, 0.012, 0.004), ironDk, sp.x, coreY, coreZ + 0.098);
  put('spine_03', rbox(0.17, 0.012, 0.012, 0.004), ironDk, sp.x, coreY, coreZ + 0.1);
  // molten cracks across the cuirass
  put('spine_03', taperTube([[sp.x + 0.1, sp.y + 0.03, 0.185], [sp.x + 0.155, sp.y + 0.095, 0.175], [sp.x + 0.2, sp.y + 0.14, 0.13], [sp.x + 0.235, sp.y + 0.17, 0.07]], 0.014, 0.004, 5, 12, 1.2), ember, 0, 0, 0);
  put('spine_03', taperTube([[sp.x - 0.1, sp.y - 0.015, 0.19], [sp.x - 0.15, sp.y - 0.085, 0.17], [sp.x - 0.185, sp.y - 0.14, 0.12]], 0.013, 0.004, 5, 12, 1.2), ember, 0, 0, 0);
  put('spine_03', taperTube([[sp.x - 0.04, sp.y + 0.115, 0.19], [sp.x - 0.075, sp.y + 0.16, 0.165], [sp.x - 0.11, sp.y + 0.175, 0.12]], 0.012, 0.004, 5, 12, 1.2), emberDk, 0, 0, 0);
  // ab plates
  put('spine_02', rbox(0.25, 0.072, 0.055, 0.022), iron, sp2.x, sp2.y + 0.045, sp2.z + 0.132, -0.08, 0, 0);
  put('spine_02', rbox(0.2, 0.018, 0.022, 0.008), bronze, sp2.x, sp2.y + 0.085, sp2.z + 0.155);
  put('spine_01', rbox(0.235, 0.07, 0.055, 0.022), iron, sp1.x, sp1.y + 0.025, sp1.z + 0.122, -0.06, 0, 0);
  put('spine_01', rbox(0.19, 0.016, 0.02, 0.007), bronze, sp1.x, sp1.y + 0.062, sp1.z + 0.145);
  put('spine_02', taperTube([[sp2.x + 0.055, sp2.y + 0.06, 0.14], [sp2.x + 0.02, sp2.y, 0.165], [sp2.x + 0.075, sp2.y - 0.06, 0.14]], 0.012, 0.004, 5, 10, 1.2), emberDk, 0, 0, 0);
  // back plate and exhaust stacks
  put('spine_03', rbox(0.33, 0.28, 0.09, 0.04), iron, sp.x, sp.y - 0.01, sp.z - 0.125);
  put('spine_03', rbox(0.05, 0.26, 0.035, 0.015), bronze, sp.x, sp.y - 0.01, sp.z - 0.175);
  for (const s of [-1, 1]) {
    put('spine_03', cached('bfStack', () => new THREE.CylinderGeometry(0.042, 0.052, 0.17, 12)), ironDk, sp.x + s * 0.115, sp.y + 0.2, sp.z - 0.16, -0.45, 0, 0);
    put('spine_03', cached('bfStackRim', () => new THREE.TorusGeometry(0.046, 0.012, 8, 16)), bronze, sp.x + s * 0.115, sp.y + 0.285, sp.z - 0.2, -0.45 + Math.PI / 2, 0, 0);
    put('spine_03', cached('bfStackGlow', () => new THREE.CylinderGeometry(0.036, 0.036, 0.014, 12)), ember, sp.x + s * 0.115, sp.y + 0.288, sp.z - 0.202, -0.45, 0, 0);
  }

  // ---- belt, buckle gem, tassets and tattered back cloth
  put('pelvis', cached('bfBelt', () => new THREE.TorusGeometry(0.2, 0.046, 10, 24)), bronze, pel.x, pel.y + 0.085, pel.z, Math.PI / 2, 0, 0, 1.02, 0.84, 1.02);
  put('pelvis', rbox(0.125, 0.11, 0.045, 0.02), ironDk, pel.x, pel.y + 0.085, pel.z + 0.14);
  put('pelvis', cached('bfBuckleGem', () => new THREE.OctahedronGeometry(0.045, 0)), hot, pel.x, pel.y + 0.085, pel.z + 0.172, 0, 0, 0, 0.8, 1.1, 0.55);
  put('pelvis', rbox(0.165, 0.24, 0.045, 0.022), iron, pel.x, pel.y - 0.075, pel.z + 0.145, 0.12, 0, 0);
  put('pelvis', rbox(0.12, 0.02, 0.02, 0.007), bronze, pel.x, pel.y + 0.02, pel.z + 0.172, 0.12, 0, 0);
  put('pelvis', rbox(0.02, 0.15, 0.02, 0.007), emberDk, pel.x, pel.y - 0.075, pel.z + 0.172, 0.12, 0, 0);
  for (const s of [-1, 1]) {
    put('pelvis', rbox(0.13, 0.21, 0.045, 0.022), iron, pel.x + s * 0.185, pel.y - 0.05, pel.z + 0.02, 0, s * -0.5, s * 0.1);
    put('pelvis', rbox(0.1, 0.018, 0.022, 0.007), bronze, pel.x + s * 0.19, pel.y + 0.01, pel.z + 0.04, 0, s * -0.5, s * 0.1);
    const ribbonPts: [number, number, number][] = [[s * 0.07, 0.0, -0.13], [s * 0.1, -0.24, -0.17], [s * 0.07, -0.46, -0.15], [s * 0.11, -0.64, -0.12]];
    put('pelvis', ribbonGeo(ribbonPts, [0.12, 0.14, 0.11, 0.03], 12, [0.08, 0.07, 0.08], clothTip), cloth, pel.x, pel.y - 0.01, pel.z, 0, 0, 0);
  }

  // ---- shoulders, arms, gauntlets and legs
  for (const [k, s] of [['l', 1], ['r', -1]] as [string, number][]) {
    const sh = P('upperarm_' + k), el = P('lowerarm_' + k), wr = P('hand_' + k);
    const sideSign = s;
    const dir = new THREE.Vector3().subVectors(el, sh).normalize();
    const hx2 = wr.x + dir.x * 0.075, hy2 = wr.y, hz2 = wr.z + 0.01;
    // layered pauldron: dome + rim + lower plate + spike + ember inlay
    put('upperarm_' + k, cached('bfPauld1', () => new THREE.SphereGeometry(0.175, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58)), iron, sh.x + sideSign * 0.02, sh.y + 0.062, sh.z, 0, 0, 0, 1.12, 0.82, 1.1);
    put('upperarm_' + k, cached('bfPauldRim', () => new THREE.TorusGeometry(0.168, 0.03, 9, 22)), bronze, sh.x + sideSign * 0.02, sh.y + 0.03, sh.z, Math.PI / 2, 0, 0, 1.12, 1.1, 1);
    put('upperarm_' + k, cached('bfPauld2', () => new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), bronze, sh.x + sideSign * 0.1, sh.y - 0.01, sh.z, 0, 0, sideSign * -0.55, 1.05, 0.78, 1.08);
    put('upperarm_' + k, cached('bfSpike', () => new THREE.ConeGeometry(0.04, 0.15, 7)), bronzeHi, sh.x + sideSign * 0.175, sh.y + 0.075, sh.z - 0.02, 0, 0, sideSign * -0.95);
    put('upperarm_' + k, rbox(0.1, 0.016, 0.024, 0.007), emberDk, sh.x + sideSign * 0.06, sh.y + 0.088, sh.z + 0.105, 0, 0, sideSign * -0.1);
    put('upperarm_' + k, rbox(0.14, 0.096, 0.02, 0.008), ironDk, sh.x + sideSign * 0.115, sh.y - 0.055, sh.z + 0.085, 0, sideSign * 0.35, sideSign * -0.25);
    // upper-arm sleeve and vambrace
    between('upperarm_' + k, iron, new THREE.Vector3(sh.x + dir.x * 0.02, sh.y + dir.y * 0.02, sh.z + dir.z * 0.02), new THREE.Vector3(el.x - dir.x * 0.02, el.y - dir.y * 0.02, el.z - dir.z * 0.02), 0.088, 0.078, 12);
    between('lowerarm_' + k, iron, new THREE.Vector3(el.x + dir.x * 0.01, el.y + dir.y * 0.01, el.z + dir.z * 0.01), new THREE.Vector3(wr.x - dir.x * 0.03, wr.y - dir.y * 0.03, wr.z - dir.z * 0.03), 0.098, 0.086, 12);
    put('lowerarm_' + k, cached('bfBand', () => new THREE.TorusGeometry(0.094, 0.018, 8, 18)), bronze, el.x + dir.x * 0.09, el.y + dir.y * 0.09, el.z + dir.z * 0.09, 0, Math.PI / 2, 0);
    put('lowerarm_' + k, cached('bfBand', () => new THREE.TorusGeometry(0.094, 0.018, 8, 18)), bronzeHi, wr.x - dir.x * 0.075, wr.y - dir.y * 0.075, wr.z - dir.z * 0.075, 0, Math.PI / 2, 0);
    put('lowerarm_' + k, rbox(0.14, 0.014, 0.02, 0.006), emberDk, (el.x + wr.x) / 2, (el.y + wr.y) / 2 + 0.092, (el.z + wr.z) / 2 + 0.02, 0, 0, sideSign * 0.04);
    // heavy gauntlet
    put('hand_' + k, rbox(0.22, 0.13, 0.16, 0.045), iron, hx2, hy2, hz2);
    put('hand_' + k, rbox(0.075, 0.05, 0.135, 0.02), bronze, wr.x + dir.x * 0.145, wr.y + 0.055, wr.z + 0.045);
    for (const dz of [-0.042, 0, 0.042]) put('hand_' + k, rbox(0.028, 0.014, 0.02, 0.005), ember, wr.x + dir.x * 0.16, wr.y + 0.083, wr.z + 0.045 + dz);
    put('hand_' + k, rbox(0.07, 0.075, 0.06, 0.02), ironDk, wr.x + dir.x * 0.03, wr.y - 0.015, wr.z + 0.105);

    // legs
    const th = P('thigh_' + k), kn = P('calf_' + k), ft = P('foot_' + k), bl = P('ball_' + k);
    between('thigh_' + k, iron, new THREE.Vector3(th.x, th.y - 0.01, th.z), new THREE.Vector3(kn.x, kn.y + 0.1, kn.z), 0.118, 0.104, 12);
    put('thigh_' + k, cached('bfThBand', () => new THREE.TorusGeometry(0.118, 0.018, 8, 18)), bronze, th.x, th.y - 0.06, th.z, Math.PI / 2, 0, 0);
    put('thigh_' + k, rbox(0.14, 0.14, 0.03, 0.012), bronze, th.x, (th.y + kn.y) / 2 + 0.02, th.z + 0.1, -0.05, 0, 0);
    put('thigh_' + k, rbox(0.018, 0.16, 0.02, 0.006), emberDk, th.x + s * 0.05, (th.y + kn.y) / 2 + 0.02, th.z + 0.1, -0.05, 0, 0.12);
    put('calf_' + k, rbox(0.145, 0.155, 0.095, 0.036), iron, kn.x, kn.y + 0.02, kn.z + 0.075, -0.06, 0, 0);
    put('calf_' + k, cached('bfKneeSpike', () => new THREE.ConeGeometry(0.036, 0.11, 7)), bronzeHi, kn.x, kn.y + 0.065, kn.z + 0.13, 1.2, 0, 0);
    put('calf_' + k, rbox(0.1, 0.016, 0.02, 0.006), emberDk, kn.x, kn.y + 0.02, kn.z + 0.128, -0.06, 0, 0);
    between('calf_' + k, iron, new THREE.Vector3(kn.x, kn.y - 0.06, kn.z), new THREE.Vector3(ft.x, ft.y + 0.06, ft.z), 0.112, 0.098, 12);
    put('calf_' + k, rbox(0.045, 0.3, 0.04, 0.016), bronze, kn.x, (kn.y + ft.y) / 2, kn.z + 0.095, 0.06, 0, 0);
    put('calf_' + k, cached('bfAnkleBand', () => new THREE.TorusGeometry(0.104, 0.02, 8, 18)), bronze, ft.x, ft.y + 0.08, ft.z, Math.PI / 2, 0, 0);
    put('calf_' + k, taperTube([[kn.x + s * 0.06, kn.y - 0.1, kn.z + 0.07], [kn.x + s * 0.075, kn.y - 0.2, kn.z + 0.06], [kn.x + s * 0.06, kn.y - 0.3, kn.z + 0.05]], 0.01, 0.003, 5, 8, 1.1), emberDk, 0, 0, 0);
    put('foot_' + k, rbox(0.17, 0.095, 0.15, 0.035), bronze, ft.x, ft.y - 0.005, ft.z + 0.125, -0.05, 0, 0);
    put('foot_' + k, rbox(0.16, 0.08, 0.09, 0.03), iron, ft.x, ft.y + 0.055, ft.z - 0.09);
    put('ball_' + k, rbox(0.16, 0.055, 0.1, 0.022), bronzeHi, bl.x, bl.y + 0.02, bl.z + 0.06);
  }
  mergeGear(root);
}

// Collapse all static gear meshes attached to skeleton bones into one SkinnedMesh per material.
// Each vertex is fully weighted to its owning bone, so the gear follows the 65-joint animation exactly
// as before, but a rig renders 7-10 skinned meshes instead of 100+ separate bone-child meshes.
function mergeGear(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((o) => { if (!found && (o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh; });
  const base = found as THREE.SkinnedMesh | null;
  if (!base) return;
  const skel = base.skeleton;
  const boneIdx = new Map<THREE.Object3D, number>();
  skel.bones.forEach((b, i) => boneIdx.set(b, i));
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const mat4 = new THREE.Matrix4();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const remove: THREE.Mesh[] = [];
  for (const bone of skel.bones) {
    for (const child of [...bone.children]) {
      const ch = child as THREE.Mesh;
      if (!ch.isMesh || (ch as unknown as THREE.SkinnedMesh).isSkinnedMesh) continue;
      const mat = ch.material as THREE.Material;
      if (Array.isArray(mat)) continue;
      ch.updateWorldMatrix(true, false);
      mat4.multiplyMatrices(rootInv, ch.matrixWorld);
      const src = ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone();
      src.applyMatrix4(mat4);
      const pos = src.getAttribute('position'), nrm = src.getAttribute('normal'), uv = src.getAttribute('uv'), col = src.getAttribute('color');
      if (!pos || !nrm) { src.dispose(); continue; }
      const n = pos.count;
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.array), 3));
      out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm.array), 3));
      const uvArr = uv ? new Float32Array(uv.array) : new Float32Array(n * 2);
      out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      if (col) out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col.array), col.itemSize));
      const si = new Float32Array(n * 4), sw = new Float32Array(n * 4);
      const bi = boneIdx.get(bone) ?? 0;
      for (let k = 0; k < n; k++) { si[k * 4] = bi; sw[k * 4] = 1; }
      out.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      const list = byMat.get(mat);
      if (list) list.push(out); else byMat.set(mat, [out]);
      remove.push(ch);
      src.dispose();
    }
  }
  for (const m of remove) m.parent?.remove(m);
  for (const [mat, geos] of byMat) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) {
      for (const g of geos) { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; root.add(m); }
      continue;
    }
    for (const g of geos) if (g !== merged) g.dispose();
    merged.computeBoundingSphere();
    const sm = new THREE.SkinnedMesh(merged, mat);
    sm.name = 'gear_' + (mat.name || 'mat');
    sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false;
    root.add(sm);
    root.updateMatrixWorld(true);
    sm.bind(skel, base.bindMatrix.clone());
  }
}
