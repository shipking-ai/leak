// Build LEAK character GLBs (rook.glb, cable.glb, blastforge.glb) from CC0 Quaternius packs:
//   - Universal Base Characters[Standard] (Superhero_Male/Female heads, eyes, hair, textures)
//   - Modular Character Outfits - Fantasy[Standard] (Male/Female Ranger outfit, rigged to the same skeleton)
// All three fighters share the 65-joint Quaternius humanoid rig, so the existing clips.glb animation
// clips drive them without any change. Outfit textures are recolored per fighter (violet shadow Rook,
// orange storm Cable, blackened iron + bronze Blastforge) and the fighter identity gear (helmets, cores,
// cable coils, scarf, pauldrons) is attached in code in src/game/gear.ts.
//
// Sources are not committed (too large). Put them at LEAK_SRC (default /tmp/leakassets), see README:
//   ubc/Universal Base Characters[Standard]/...
//   outfits/Exports/glTF (Godot-Unreal)/Outfits/{Male,Female}_Ranger.gltf (+ .bin)
// Run: node scripts/assets/build_fighters.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = process.env.LEAK_SRC || '/tmp/leakassets';
const UBC = path.join(SRC, 'ubc/Universal Base Characters[Standard]');
const BASE_DIR = path.join(UBC, 'Base Characters/Godot - UE');
const HAIR_DIR = path.join(UBC, 'Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)');
const HAIR_TEX = path.join(UBC, 'Hairstyles/Textures');
const OUTF_DIR = path.join(SRC, 'outfits/Exports/glTF (Godot-Unreal)/Outfits');
const OUT = path.join(ROOT, 'public/assets/chars');
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------ glTF I/O
function pad4(n) { return (n + 3) & ~3; }
function loadGltf(file) {
  const dir = path.dirname(file);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const uri = json.buffers?.[0]?.uri;
  const bin = uri ? fs.readFileSync(path.join(dir, decodeURIComponent(uri))) : Buffer.alloc(0);
  return { json, bin, dir };
}
const COMP = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function readAccessor(G, idx) {
  const a = G.json.accessors[idx];
  const acc = { ...a };
  if (a.bufferView === undefined) return { ...acc, data: Buffer.alloc((a.count || 0) * COMP[a.componentType] * NCOMP[a.type]) };
  const bv = G.json.bufferViews[a.bufferView];
  const cs = COMP[a.componentType], nc = NCOMP[a.type], elem = cs * nc;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || elem;
  let data;
  if (stride === elem) data = Buffer.from(G.bin.subarray(base, base + a.count * elem));
  else {
    data = Buffer.alloc(a.count * elem);
    for (let i = 0; i < a.count; i++) G.bin.copy(data, i * elem, base + i * stride, base + i * stride + elem);
  }
  return { ...acc, data };
}
function accFloats(acc) { const f = new Float32Array(acc.count * NCOMP[acc.type]); for (let i = 0; i < f.length; i++) f[i] = acc.data.readFloatLE(i * 4); return f; }
function accIndices(acc) {
  const n = acc.count, out = new Uint32Array(n), cs = COMP[acc.componentType];
  for (let i = 0; i < n; i++) out[i] = cs === 4 ? acc.data.readUInt32LE(i * 4) : cs === 2 ? acc.data.readUInt16LE(i * 2) : acc.data.readUInt8(i);
  return out;
}

class GlbOut {
  constructor() { this.json = { asset: { version: '2.0', generator: 'LEAK fighter build' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] }; this.chunks = []; this.len = 0; }
  bytes(buf) { const o = this.len; this.chunks.push(buf); this.len += buf.length; const pad = pad4(this.len) - this.len; if (pad) { this.chunks.push(Buffer.alloc(pad)); this.len += pad; } return o; }
  addBV(buf, extra = {}) { const o = this.bytes(buf); this.json.bufferViews.push({ buffer: 0, byteOffset: o, byteLength: buf.length, ...extra }); return this.json.bufferViews.length - 1; }
  addAccessor(acc) {
    if (acc._bytes) {
      const acc2 = { bufferView: this.addBV(acc._bytes, acc._bvExtra || {}), componentType: acc.componentType, count: acc.count, type: acc.type };
      if (acc.normalized) acc2.normalized = true;
      if (acc.min) { acc2.min = acc.min; acc2.max = acc.max; }
      this.json.accessors.push(acc2);
    } else {
      const cs = COMP[acc.componentType] * NCOMP[acc.type];
      const buf = Buffer.alloc(acc.count * cs);
      const bv = this.addBV(buf);
      this.json.accessors.push({ bufferView: bv, componentType: acc.componentType, count: acc.count, type: acc.type, ...(acc.normalized ? { normalized: true } : {}), ...(acc.min ? { min: acc.min, max: acc.max } : {}) });
    }
    return this.json.accessors.length - 1;
  }
  addImage(buf, mimeType, name) {
    const bv = this.addBV(buf);
    this.json.images.push({ bufferView: bv, mimeType, name });
    return this.json.images.length - 1;
  }
  addTexture(imgIdx, name) {
    this.json.textures.push({ sampler: 0, source: imgIdx, name });
    return this.json.textures.length - 1;
  }
  addMaterial(m) { this.json.materials.push(m); return this.json.materials.length - 1; }
  write(file) {
    const json = this.json;
    const bin = Buffer.concat(this.chunks);
    json.buffers = [{ byteLength: bin.length }];
    let j = Buffer.from(JSON.stringify(json), 'utf8');
    if (j.length % 4) j = Buffer.concat([j, Buffer.alloc(4 - (j.length % 4), 0x20)]);
    let bn = bin; if (bn.length % 4) bn = Buffer.concat([bn, Buffer.alloc(4 - (bn.length % 4))]);
    const out = Buffer.alloc(12 + 8 + j.length + 8 + bn.length);
    out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
    out.writeUInt32LE(j.length, 12); out.writeUInt32LE(0x4e4f534a, 16); j.copy(out, 20);
    const o = 20 + j.length; out.writeUInt32LE(bn.length, o); out.writeUInt32LE(0x004e4942, o + 4); bn.copy(out, o + 8);
    fs.writeFileSync(file, out);
    return out.length;
  }
}

// pack a source accessor into a tight payload buffer + write it through an output accessor
function pushAccessor(out, G, srcIdx, remap = null, keepAttrs = null) {
  const acc = readAccessor(G, srcIdx);
  let data = acc.data;
  if (remap) {
    const cs = COMP[acc.componentType] * NCOMP[acc.type];
    const buf = Buffer.alloc(remap.length * cs);
    for (let i = 0; i < remap.length; i++) acc.data.copy(buf, i * cs, remap[i] * cs, remap[i] * cs + cs);
    data = buf;
  }
  const meta = { componentType: acc.componentType, count: remap ? remap.length : acc.count, type: acc.type };
  if (acc.normalized) meta.normalized = true;
  if (acc.min) { meta.min = acc.min; meta.max = acc.max; }
  return out.addAccessor({ ...meta, _bytes: data });
}

// rebuild one primitive, optionally keeping only triangles that pass keepTri(pos[3 verts]) and/or replacing its material
function buildPrim(out, G, prim, outMatIdx, keepTri = null, attrMap = {}) {
  const attrsSrc = prim.attributes;
  const indicesAcc = readAccessor(G, prim.indices);
  const idx = accIndices(indicesAcc);
  const posAcc = readAccessor(G, attrsSrc.POSITION);
  const pos = accFloats(posAcc);
  let trisKept = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (!keepTri || keepTri(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2], pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2])) trisKept.push(a, b, c);
  }
  const use = new Set(trisKept);
  const remapOld = new Map(); const remap = [];
  // remap maps new index -> old index
  const oldToNew = new Map();
  for (const v of use) { oldToNew.set(v, remap.length); remap.push(v); }
  const newAttrs = {};
  for (const [name, srcIdx] of Object.entries(attrsSrc)) {
    const target = attrMap[name];
    if (target === null) continue; // drop
    // default: keep core attributes, drop extra color/uv sets
    const keep = target !== undefined ? true : ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0', 'TANGENT'].includes(name);
    if (!keep) continue;
    const outName = target || name;
    const acc = readAccessor(G, srcIdx);
    // Indices below are always renumbered through oldToNew, so the vertices must always be written in
    // that same order. Writing them unremapped shuffles every triangle and shreds the mesh.
    const meta = pushAccessor(out, G, srcIdx, remap);
    if (outName === 'POSITION') {
      // recompute bounds from kept vertices
      const cs = COMP[acc.componentType] * NCOMP[acc.type];
      let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (const oi of remap) for (let k = 0; k < 3; k++) { const v = acc.data.readFloatLE(oi * cs + k * 4); if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
      out.json.accessors[meta].min = mn; out.json.accessors[meta].max = mx;
    }
    newAttrs[outName] = meta;
  }
  // new index accessor
  const newIdx = new Uint32Array(trisKept.length);
  for (let i = 0; i < trisKept.length; i++) newIdx[i] = oldToNew.get(trisKept[i]);
  const useU16 = remap.length < 65535;
  const ib = Buffer.alloc(newIdx.length * (useU16 ? 2 : 4));
  for (let i = 0; i < newIdx.length; i++) useU16 ? ib.writeUInt16LE(newIdx[i], i * 2) : ib.writeUInt32LE(newIdx[i], i * 4);
  const idxAcc = out.addAccessor({ _bytes: ib, componentType: useU16 ? 5123 : 5125, count: newIdx.length, type: 'SCALAR' });
  return { attributes: newAttrs, indices: idxAcc, material: outMatIdx, mode: prim.mode ?? 4 };
}

function cloneNodes(G) { return JSON.parse(JSON.stringify(G.json.nodes)); }

// ------------------------------------------------------------------ image helpers
async function rawRGB(file, size) {
  const { data } = await sharp(file).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return data; // RGB
}
async function encodeWebp(rgb, size, quality = 88) {
  return sharp(rgb, { raw: { width: size, height: size, channels: 3 } }).webp({ quality, effort: 4, smartSubsample: true }).toBuffer();
}
async function encImgFile(file, size, quality) {
  const { data } = await sharp(file).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { buf: await encodeWebp(data, size, quality), mime: 'image/webp' };
}

// ------------------------------------------------------------------ colour helpers
function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, mx ? d / mx : 0, mx];
}
const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
function colAt(base, lum, ref = 0.28, gamma = 0.95, lo = 0.3, hi = 1.9) {
  const k = Math.max(lo, Math.min(hi, Math.pow(Math.max(0.004, lum) / ref, gamma)));
  return [base[0] * k, base[1] * k, base[2] * k];
}

// Rasterize part masks + world positions in the outfit's UV space (1024²).
function rasterizeOutfit(G, W, H, outfitMatName) {
  const partIdx = new Uint8Array(W * H).fill(255);
  const world = new Float32Array(W * H * 3);
  const parts = [];
  const partId = (name) => { let i = parts.indexOf(name); if (i < 0) { parts.push(name); i = parts.length - 1; } return i; };
  for (let mi = 0; mi < G.json.meshes.length; mi++) {
    const mesh = G.json.meshes[mi];
    const node = G.json.nodes.find((n) => n.mesh === mi);
    const nm = (node?.name || mesh.name || '');
    let part = 'Other';
    if (/Body_Belt/i.test(nm)) part = 'Belt';
    else if (/Bracer/i.test(nm)) part = 'Bracer';
    else if (/Pauldron/i.test(nm)) part = 'Pauldron';
    else if (/Head_Hood/i.test(nm)) part = 'Hood';
    else if (/Feet/i.test(nm)) part = 'Feet';
    else if (/Legs/i.test(nm)) part = 'Legs';
    else if (/Arms/i.test(nm)) part = 'Arms';
    else if (/Body/i.test(nm)) part = 'Body';
    for (const prim of mesh.primitives) {
      if (G.json.materials[prim.material].name !== outfitMatName) continue;
      const pi = partId(part) & 255;
      const pos = accFloats(readAccessor(G, prim.attributes.POSITION));
      const uv = accFloats(readAccessor(G, prim.attributes.TEXCOORD_0));
      const idx = accIndices(readAccessor(G, prim.indices));
      for (let t = 0; t < idx.length; t += 3) {
        const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
        const x0 = uv[i0 * 2] * W, y0 = uv[i0 * 2 + 1] * H;
        const x1 = uv[i1 * 2] * W, y1 = uv[i1 * 2 + 1] * H;
        const x2 = uv[i2 * 2] * W, y2 = uv[i2 * 2 + 1] * H;
        const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
        const miny = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
        const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(den) < 1e-9) continue;
        for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) {
          const cx = px + 0.5, cy = py + 0.5;
          const a = ((y1 - y2) * (cx - x2) + (x2 - x1) * (cy - y2)) / den;
          const b = ((y2 - y0) * (cx - x2) + (x0 - x2) * (cy - y2)) / den;
          const c = 1 - a - b;
          if (a < -0.02 || b < -0.02 || c < -0.02) continue;
          const o = py * W + px;
          partIdx[o] = pi;
          world[o * 3] = pos[i0 * 3] * a + pos[i1 * 3] * b + pos[i2 * 3] * c;
          world[o * 3 + 1] = pos[i0 * 3 + 1] * a + pos[i1 * 3 + 1] * b + pos[i2 * 3 + 1] * c;
          world[o * 3 + 2] = pos[i0 * 3 + 2] * a + pos[i1 * 3 + 2] * b + pos[i2 * 3 + 2] * c;
        }
      }
    }
  }
  return { partIdx, world, parts };
}

// second small helper: recolor a texture by luminance only into a palette pair
function lumRecolor(rgb, size, base, ref, gamma = 0.95, target = null, strength = 1) {
  const out = Buffer.alloc(rgb.length);
  const b2 = typeof base === 'number' ? hex(base) : base;
  const t2 = target ? (typeof target === 'number' ? hex(target) : target) : null;
  for (let i = 0; i < size * size; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const c = colAt(b2, lum, ref, gamma);
    let rr = c[0], gg = c[1], bb = c[2];
    if (t2) {
      const [, s, v] = rgb2hsv(r, g, b);
      const k = clamp01((v - 0.55) / 0.4) * strength;
      rr = rr * (1 - k) + t2[0] * (0.55 + v * 0.6) * k;
      gg = gg * (1 - k) + t2[1] * (0.55 + v * 0.6) * k;
      bb = bb * (1 - k) + t2[2] * (0.55 + v * 0.6) * k;
    }
    out[i * 3] = Math.max(0, Math.min(255, rr)); out[i * 3 + 1] = Math.max(0, Math.min(255, gg)); out[i * 3 + 2] = Math.max(0, Math.min(255, bb));
  }
  return out;
}

// ------------------------------------------------------------------ fighter configs
// Each config selects source meshes and texture transforms. Gear that is built in code
// (helmets, cores, coils, scarf) is added in src/game/characters.ts.
const FIGHTERS = {
  rook: {
    outfit: 'Female_Ranger.gltf', outfitMat: 'MI_Ranger', handsMat: 'MI_Regular_Female',
    base: 'Superhero_Female_FullBody.gltf', baseMat: 'MI_Superhero_Female', headMat: 'MI_Hair_2', headCropY: 1.44,
    skipOutfit: [/Head_Hood/i],
    hair: ['Hair_Long.gltf'], extraBase: [],
    bodyScale: 1.0,
  },
  cable: {
    outfit: 'Male_Ranger.gltf', outfitMat: 'MI_Ranger', handsMat: 'MI_Regular_Male',
    base: 'Superhero_Male_FullBody.gltf', baseMat: 'MI_Superhero_Male', headMat: 'MI_Hair_1', headCropY: 1.50,
    skipOutfit: [/Head_Hood/i],
    hair: ['Hair_SimpleParted.gltf', 'Hair_Beard.gltf'], extraBase: [],
    bodyScale: 1.0,
  },
  blastforge: {
    outfit: 'Male_Ranger.gltf', outfitMat: 'MI_Ranger', handsMat: 'MI_Regular_Male',
    base: 'Superhero_Male_FullBody.gltf', baseMat: 'MI_Superhero_Male', headMat: 'MI_Hair_1', headCropY: 1.50,
    skipOutfit: [/Head_Hood/i],
    hair: [], extraBase: [],
    bodyScale: 1.0,
  },
};

// ---- outfit texture recolors (r,g,b, part, world) -> new rgb
function makeOutfitRecolor(name, masks) {
  const { partIdx, world, parts } = masks;
  const P = (part, x, y, z) => { void x; void z; return part; };
  return (rgb, size) => {
    const out = Buffer.alloc(rgb.length);
    for (let i = 0; i < size * size; i++) {
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const [h, s, v] = rgb2hsv(r, g, b);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const part = parts[partIdx[i]] || 'Other';
      const x = world[i * 3], y = world[i * 3 + 1], z = world[i * 3 + 2];
      let c;
      if (name === 'rook') {
        // deep indigo shadow cloth + violet-tinted steel
        const cloth = hex(0x191524), leather = hex(0x221b31), steel = hex(0x6d5a99), trim = hex(0x9a6cff);
        if (part === 'Hood') c = lum > 0.45 ? colAt(hex(0x2a2144), lum, 0.4, 1.0) : colAt(hex(0x15111f), lum, 0.2, 0.95);
        else if (part === 'Pauldron' || part === 'Bracer') c = lum > 0.38 ? colAt(steel, lum, 0.35, 1.0) : colAt(hex(0x231d33), lum, 0.22, 0.95);
        else if (part === 'Belt') c = lum > 0.32 ? colAt(trim, lum, 0.42, 1.0, 0.35, 1.4) : colAt(leather, lum, 0.24);
        else if (part === 'Feet') c = lum > 0.42 ? colAt(hex(0x4a3d6e), lum, 0.42) : colAt(hex(0x14111c), lum, 0.22);
        else if (s < 0.16 && lum > 0.3) c = colAt(hex(0x7a6aa6), lum, 0.4);
        else if (h > 70 && h < 175) c = colAt(hex(0x1b1627), lum, 0.26);  // green leather -> dark indigo
        else c = colAt(hex(0x241d36), lum, 0.26);                          // brown leather -> violet-charcoal
        // subtle violet weave / seams on cloth
        if (part === 'Body' || part === 'Arms' || part === 'Legs') {
          const weave = 0.94 + 0.06 * Math.sin((x * 190 + y * 70)) * Math.sin((y * 210 - z * 60));
          c = [c[0] * weave, c[1] * weave, c[2] * weave];
        }
        if (part === 'Body' && z > 0.09 && y > 1.15 && y < 1.37 && Math.abs(x) < 0.012) c = mix(c, hex(0x9a6cff), 0.55); // chest rune seam
      } else if (name === 'cable') {
        // hi-vis orange storm workwear, silver reflective bands, slate trousers, steel-toed boots
        const orange = hex(0xf06a12), orangeHi = hex(0xffa03a), silver = hex(0xdfe8ee);
        if (part === 'Body' || part === 'Arms') {
          c = colAt(orange, lum, 0.27, 0.9, 0.45, 1.45);
          // brighter seams (source bright brown/gold)
          if (lum > 0.45 && s > 0.45) c = mix(c, orangeHi, 0.4);
          // reflective bands: waist + chest + shoulder verticals (torso) / wrist (arms)
          let refl = 0;
          if (part === 'Body') {
            if (y > 1.045 && y < 1.115 && Math.abs(x) < 0.24) refl = 1;
            if (y > 1.315 && y < 1.375 && Math.abs(x) < 0.24) refl = 1;
            if (Math.abs(x) > 0.075 && Math.abs(x) < 0.125 && y > 1.24 && y < 1.6) refl = 1;
          } else {
            if (Math.abs(x) > 0.585 && Math.abs(x) < 0.65) refl = 1;
            if (Math.abs(x) > 0.275 && Math.abs(x) < 0.325) refl = 1;
          }
          if (refl) {
            const k = 0.78 + 0.22 * Math.sin(x * 300 + y * 240 + z * 180);
            c = [silver[0] * k, silver[1] * k, silver[2] * k];
          }
        } else if (part === 'Legs') {
          c = colAt(hex(0x252b38), lum, 0.25, 0.95, 0.5, 1.7);
          if (y > 0.6 && y < 0.71 && z > -0.02) c = mix(c, hex(0x14161c), 0.75); // knee pad
          if (y > 0.6 && y < 0.615 && z > -0.02) c = mix(c, orange, 0.8);
        } else if (part === 'Feet') {
          c = lum > 0.36 ? colAt(hex(0x3a3330), lum, 0.34) : colAt(hex(0x18171b), lum, 0.2);
          if (z > 0.085 && y < 0.095) c = colAt(silver, lum * 0.8 + 0.2, 0.5, 0.8, 0.6, 1.1); // steel toe
          if (y < 0.032) c = colAt(hex(0x0f0e11), lum, 0.2);
          if (y > 0.305 && y < 0.36) c = mix(c, silver, 0.85); // reflective ankle band
        } else if (part === 'Bracer') {
          c = colAt(hex(0x3b404b), lum, 0.3, 0.95, 0.5, 1.5);
          if (Math.abs(x) < 0.66 && Math.abs(x) > 0.6) c = mix(c, orange, 0.75);
        } else if (part === 'Pauldron') {
          c = colAt(hex(0x3a404b), lum, 0.3, 0.95, 0.5, 1.5);
          if (y > 1.49 && x > 0.2) c = mix(c, orange, 0.7);
        } else if (part === 'Belt') {
          c = lum > 0.3 ? colAt(hex(0x8a939e), lum, 0.38) : colAt(hex(0x15161b), lum, 0.22);
        } else c = colAt(hex(0x2c303a), lum, 0.26);
      } else {
        // blastforge: blackened iron + bronze trim, ember heat in recesses
        const iron = hex(0x222027), ironDark = hex(0x131216), bronze = hex(0x9a6631), bronzeHi = hex(0xd19a55);
        const neutral = s < 0.2 && lum > 0.3;
        if (part === 'Pauldron' || part === 'Bracer') {
          c = neutral || lum > 0.34 ? colAt(lum > 0.48 ? bronzeHi : bronze, lum, 0.42, 1.0, 0.4, 1.25) : colAt(ironDark, lum, 0.24);
        } else if (part === 'Belt') {
          c = lum > 0.33 ? colAt(bronze, lum, 0.42, 1.0, 0.4, 1.25) : colAt(ironDark, lum, 0.22);
        } else if (part === 'Feet') {
          c = lum > 0.34 ? colAt(hex(0x3a3437), lum, 0.36) : colAt(ironDark, lum, 0.2);
          if ((z > 0.08 && y < 0.105) || (y > 0.3 && y < 0.34)) c = colAt(bronze, lum, 0.4, 0.95, 0.5, 1.25);
          if (y < 0.032) c = colAt(hex(0x0b0b0e), lum, 0.2);
        } else if (part === 'Legs') {
          c = neutral && lum > 0.42 ? colAt(hex(0x58545c), lum, 0.44) : colAt(iron, lum, 0.24, 0.95, 0.45, 1.5);
        } else if (part === 'Arms') {
          c = neutral && lum > 0.44 ? colAt(hex(0x66606a), lum, 0.45) : colAt(iron, lum, 0.24, 0.95, 0.45, 1.5);
        } else {
          c = neutral && lum > 0.44 ? colAt(hex(0x6e6872), lum, 0.45) : colAt(iron, lum, 0.24, 0.95, 0.45, 1.5);
        }
        // faint heat weathering
        const heat = 0.06 * Math.sin(x * 210 + y * 90) * Math.sin(y * 170 - z * 120);
        c = [c[0] * (1 + heat * 2.2), c[1] * (1 + heat), c[2] * (1 - heat * 0.5)];
      }
      out[i * 3] = Math.max(0, Math.min(255, c[0])); out[i * 3 + 1] = Math.max(0, Math.min(255, c[1])); out[i * 3 + 2] = Math.max(0, Math.min(255, c[2]));
    }
    return out;
  };
}

function makeHandsRecolor(name) {
  const cfg = {
    rook: { base: hex(0x1d1830), ref: 0.3, gamma: 0.95, target: hex(0x3a2a66) },
    cable: { base: hex(0x2a2522), ref: 0.3, gamma: 0.95, target: hex(0x4a3d32) },
    blastforge: { base: hex(0x241f1e), ref: 0.3, gamma: 0.95, target: hex(0x8a5a2c) },
  }[name];
  return (rgb, size) => lumRecolor(rgb, size, cfg.base, cfg.ref, cfg.gamma, cfg.target, 0.55);
}
function makeSkinRecolor(name) {
  // skin multiplier + shadow lift, keeps lips/eyebrows readable
  const cfg = {
    rook: { mul: [0.95, 0.9, 1.05], lift: -0.02 },
    cable: { mul: [1.08, 0.94, 0.82], lift: 0.0 },
    blastforge: { mul: [0.52, 0.47, 0.45], lift: -0.02 },
  }[name];
  return (rgb, size) => {
    const out = Buffer.alloc(rgb.length);
    for (let i = 0; i < size * size; i++) {
      out[i * 3] = Math.max(0, Math.min(255, rgb[i * 3] * cfg.mul[0] + cfg.lift * 255));
      out[i * 3 + 1] = Math.max(0, Math.min(255, rgb[i * 3 + 1] * cfg.mul[1] + cfg.lift * 255));
      out[i * 3 + 2] = Math.max(0, Math.min(255, rgb[i * 3 + 2] * cfg.mul[2] + cfg.lift * 255));
    }
    return out;
  };
}
function makeEyeRecolor(name) {
  if (name === 'cable') return (rgb) => rgb;
  const target = name === 'rook' ? hex(0xb07cff) : hex(0xff6a22);
  return (rgb, size) => {
    const out = Buffer.from(rgb);
    for (let i = 0; i < size * size; i++) {
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const [h, s, v] = rgb2hsv(r, g, b);
      if (s > 0.12 && v > 0.08 && h < 70) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const k = Math.max(0.35, Math.min(1.25, lum / 0.35));
        out[i * 3] = Math.min(255, target[0] * k); out[i * 3 + 1] = Math.min(255, target[1] * k); out[i * 3 + 2] = Math.min(255, target[2] * k);
      }
    }
    return out;
  };
}
function makeHairRecolor(name) {
  const cfg = {
    rook: { base: hex(0x191524), ref: 0.3, gamma: 0.95, target: hex(0x3a2a66) },
    cable: { base: hex(0x241a15), ref: 0.3, gamma: 0.95, target: hex(0x4a3324) },
    blastforge: { base: hex(0x1a1618), ref: 0.3, gamma: 0.95 },
  }[name];
  return (rgb, size) => lumRecolor(rgb, size, cfg.base, cfg.ref, cfg.gamma, cfg.target || null, 0.4);
}

// ------------------------------------------------------------------ fighter build
async function buildFighter(name) {
  const cfg = FIGHTERS[name];
  const out = new GlbOut();
  const outfitG = loadGltf(path.join(OUTF_DIR, cfg.outfit));
  const baseG = loadGltf(path.join(BASE_DIR, cfg.base));
  const hairGs = cfg.hair.map((f) => ({ file: f, G: loadGltf(path.join(HAIR_DIR, f)) }));

  // --- textures first (needs outfit UV masks)
  const TEX = 1024;
  const outfitBaseSrc = path.join(OUTF_DIR, 'T_Ranger_BaseColor.png');
  const outfitNormSrc = path.join(OUTF_DIR, 'T_Ranger_Normal.png');
  const outfitOrmeSrc = path.join(OUTF_DIR, 'T_Ranger_ORM.png');
  const masks = rasterizeOutfit(outfitG, TEX, TEX, cfg.outfitMat);
  const outfitRGB = makeOutfitRecolor(name, masks)(await rawRGB(outfitBaseSrc, TEX), TEX);
  const outfitBase = await encodeWebp(outfitRGB, TEX, 88);
  if (process.env.LEAK_DUMP_TEX) await sharp(outfitRGB, { raw: { width: TEX, height: TEX, channels: 3 } }).png().toFile(`/tmp/leakassets/thumbs/${name}-outfit-base.png`);
  const outfitNorm = await encImgFile(outfitNormSrc, TEX, 86);
  const outfitOrm = await encImgFile(outfitOrmeSrc, 512, 84);

  const handsBase = await encodeWebp(makeHandsRecolor(name)(await rawRGB(path.join(OUTF_DIR, cfg.handsMat === 'MI_Regular_Female' ? 'T_Regular_Female_Dark_BaseColor.png' : 'T_Regular_Male_Dark_BaseColor.png'), 1024), 1024), 1024, 86);
  const handsNorm = await encImgFile(path.join(OUTF_DIR, cfg.handsMat === 'MI_Regular_Female' ? 'T_Regular_Female_Normal.png' : 'T_Regular_Male_Normal.png'), 512, 84);

  // head textures from the base model gltf images
  function imgFile(G, uri) {
    const cands = [uri, uri.replace(/_png\.png$/, '.png'), uri.replace(/_Dark\.png$/, '_Dark_BaseColor.png')];
    for (const c of cands) { const f = path.join(G.dir, c); if (fs.existsSync(f)) return f; }
    throw new Error('missing image ' + uri);
  }
  const baseImages = baseG.json.images.map((im) => imgFile(baseG, im.uri));
  const findBaseImg = (re) => baseImages.find((f) => re.test(path.basename(f)));
  const faceBaseSrc = findBaseImg(/Superhero_(Male|Female)_/i) || findBaseImg(/Superhero/i);
  const faceNormSrc = findBaseImg(/Superhero.*Normal/i);
  const faceRoughSrc = findBaseImg(/Superhero.*Roughness/i);
  const eyeBaseSrc = findBaseImg(/T_Eye_Brown/i);
  const eyeNormSrc = findBaseImg(/T_Eye_Normal/i);
  const hairBaseSrc = findBaseImg(/T_Hair_/i);
  const hairNormSrc = baseImages.find((f) => /T_Hair_.*Normal/i.test(path.basename(f)));
  // fall back to the base model's own material images when name patterns differ
  const mImgs = (matName) => {
    const mat = baseG.json.materials.find((m) => m.name === matName);
    const tex = (ti) => baseG.json.textures[ti]?.source;
    const imgIdx = (ref) => tex(ref?.index);
    return {
      base: imgIdx(mat?.pbrMetallicRoughness?.baseColorTexture) ?? null,
      norm: imgIdx(mat?.normalTexture) ?? null,
      orm: imgIdx(mat?.pbrMetallicRoughness?.metallicRoughnessTexture) ?? null,
    };
  };
  const headTex = mImgs(cfg.baseMat), eyeTex = mImgs('MI_Eyes'), browTex = mImgs(cfg.headMat);
  const baseSrc = (i) => (i === null || i === undefined ? null : baseImages[i]);
  const headBaseImg = baseSrc(headTex.base), headNormImg = baseSrc(headTex.norm), headOrmImg = baseSrc(headTex.orm);
  const eyeBaseImg = baseSrc(eyeTex.base), eyeNormImg = baseSrc(eyeTex.norm);
  const hairBaseImg = baseSrc(browTex.base), hairNormImg = baseSrc(browTex.norm);
  const hTex = (re, alt) => { const found = baseImages.find((f) => re.test(path.basename(f))); return found || alt; };
  const headBaseBuf = await encodeWebp(makeSkinRecolor(name)(await rawRGB(headBaseImg, 1024), 1024), 1024, 90);
  const headNormBuf = await encImgFile(headNormImg || hTex(/Superhero.*Normal/i, headNormImg), 512, 84);
  const headOrmBuf = await encImgFile(headOrmImg || headRoughSrc, 512, 82);
  const eyeBaseBuf = await encodeWebp(makeEyeRecolor(name)(await rawRGB(eyeBaseImg || eyeBaseSrc, 256), 256), 256, 88);
  const eyeNormBuf = await encImgFile(eyeNormImg || eyeNormSrc, 128, 80);
  const hairBaseBuf = await encodeWebp(makeHairRecolor(name)(await rawRGB(hairBaseImg || hairBaseSrc, 512), 512), 512, 88);
  const hairNormBuf = await encImgFile(hairNormImg || hairNormSrc, 512, 82);

  // --- images + textures
  let img, tex;
  const imgOutfitBase = out.addImage(outfitBase, 'image/webp', 'outfit_base'); const texOutfitBase = out.addTexture(imgOutfitBase, 'outfit_base');
  const imgOutfitNorm = out.addImage(outfitNorm.buf, outfitNorm.mime, 'outfit_normal'); const texOutfitNorm = out.addTexture(imgOutfitNorm, 'outfit_normal');
  const imgOutfitOrm = out.addImage(outfitOrm.buf, outfitOrm.mime, 'outfit_orm'); const texOutfitOrm = out.addTexture(imgOutfitOrm, 'outfit_orm');
  const imgHandsBase = out.addImage(handsBase, 'image/webp', 'hands_base'); const texHandsBase = out.addTexture(imgHandsBase, 'hands_base');
  const imgHandsNorm = out.addImage(handsNorm.buf, handsNorm.mime, 'hands_normal'); const texHandsNorm = out.addTexture(imgHandsNorm, 'hands_normal');
  const imgHeadBase = out.addImage(headBaseBuf, 'image/webp', 'head_base'); const texHeadBase = out.addTexture(imgHeadBase, 'head_base');
  const imgHeadNorm = out.addImage(headNormBuf.buf, headNormBuf.mime, 'head_normal'); const texHeadNorm = out.addTexture(imgHeadNorm, 'head_normal');
  const imgHeadOrm = out.addImage(headOrmBuf.buf, headOrmBuf.mime, 'head_orm'); const texHeadOrm = out.addTexture(imgHeadOrm, 'head_orm');
  const imgEyeBase = out.addImage(eyeBaseBuf, 'image/webp', 'eye_base'); const texEyeBase = out.addTexture(imgEyeBase, 'eye_base');
  const imgEyeNorm = out.addImage(eyeNormBuf.buf, eyeNormBuf.mime, 'eye_normal'); const texEyeNorm = out.addTexture(imgEyeNorm, 'eye_normal');
  const imgHairBase = out.addImage(hairBaseBuf, 'image/webp', 'hair_base'); const texHairBase = out.addTexture(imgHairBase, 'hair_base');
  const imgHairNorm = out.addImage(hairNormBuf.buf, hairNormBuf.mime, 'hair_normal'); const texHairNorm = out.addTexture(imgHairNorm, 'hair_normal');

  // --- materials
  const matOutfit = out.addMaterial({ name: 'MI_Outfit', doubleSided: true, normalTexture: { index: texOutfitNorm }, pbrMetallicRoughness: { baseColorTexture: { index: texOutfitBase }, metallicRoughnessTexture: { index: texOutfitOrm } } });
  const matHands = out.addMaterial({ name: 'MI_Hands', doubleSided: true, normalTexture: { index: texHandsNorm }, pbrMetallicRoughness: { baseColorTexture: { index: texHandsBase }, metallicFactor: name === 'blastforge' ? 0.55 : 0.05, roughnessFactor: name === 'blastforge' ? 0.45 : 0.72 } });
  const matHead = out.addMaterial({ name: 'MI_Head', doubleSided: true, normalTexture: { index: texHeadNorm }, pbrMetallicRoughness: { baseColorTexture: { index: texHeadBase }, metallicFactor: 0.0, metallicRoughnessTexture: { index: texHeadOrm } } });
  const matEyes = out.addMaterial({ name: 'MI_Eyes', doubleSided: true, normalTexture: { index: texEyeNorm }, pbrMetallicRoughness: { baseColorTexture: { index: texEyeBase }, metallicFactor: 0.0, roughnessFactor: 0.35 } });
  const matHair = out.addMaterial({ name: 'MI_Hair', doubleSided: true, normalTexture: { index: texHairNorm }, pbrMetallicRoughness: { baseColorTexture: { index: texHairBase }, metallicFactor: 0.0, roughnessFactor: 0.82 } });

  // --- nodes: copy host (outfit) skeleton; wire Armature children
  const nodes = cloneNodes(outfitG);
  const armatureIdx = nodes.findIndex((n) => n.name === 'Armature');
  if (armatureIdx < 0) throw new Error('no Armature in ' + cfg.outfit);
  const rootBoneIdx = nodes.findIndex((n) => n.name === 'root');
  const armChildren = [rootBoneIdx];
  out.json.nodes = nodes;
  out.json.jsonScenes = null;
  out.json.scenes = [{ name: 'Scene', nodes: [armatureIdx] }];
  const addMeshNode = (nodeName, meshJson) => {
    const meshIdx = out.json.meshes.push(meshJson) - 1;
    const nodeIdx = out.json.nodes.push({ name: nodeName, mesh: meshIdx, skin: 0 }) - 1;
    armChildren.push(nodeIdx);
  };

  // host outfit meshes (skipping excluded ones)
  for (let mi = 0; mi < outfitG.json.meshes.length; mi++) {
    const mesh = outfitG.json.meshes[mi];
    const node = outfitG.json.nodes.find((n) => n.mesh === mi);
    const nm = node?.name || mesh.name || `mesh${mi}`;
    if (cfg.skipOutfit.some((re) => re.test(nm))) continue;
    const prims = [];
    for (const prim of mesh.primitives) {
      const sm = outfitG.json.materials[prim.material].name;
      const matName = sm === cfg.outfitMat ? 'MI_Outfit' : sm === cfg.handsMat ? 'MI_Hands' : null;
      if (!matName) continue;
      const outMat = matName === 'MI_Outfit' ? matOutfit : matHands;
      prims.push(buildPrim(out, outfitG, prim, outMat));
    }
    if (prims.length) addMeshNode(nm, { name: nm, primitives: prims });
  }
  // base model: cropped head + eyes + eyebrows
  for (let mi = 0; mi < baseG.json.meshes.length; mi++) {
    const mesh = baseG.json.meshes[mi];
    const node = baseG.json.nodes.find((n) => n.mesh === mi);
    const nm = node?.name || mesh.name || `base${mi}`;
    const prims = [];
    for (const prim of mesh.primitives) {
      const sm = baseG.json.materials[prim.material].name;
      if (sm === cfg.baseMat) {
        prims.push(buildPrim(out, baseG, prim, matHead, (ax, ay, az, bx, by, bz, cx, cy, cz) => (ay + by + cy) / 3 >= cfg.headCropY));
      } else if (sm === 'MI_Eyes') {
        prims.push(buildPrim(out, baseG, prim, matEyes));
      } else {
        prims.push(buildPrim(out, baseG, prim, matHair));
      }
    }
    if (prims.length) addMeshNode(nm, { name: nm, primitives: prims });
  }
  // extra hair meshes
  for (const { file, G } of hairGs) {
    for (let mi = 0; mi < G.json.meshes.length; mi++) {
      const mesh = G.json.meshes[mi];
      const node = G.json.nodes.find((n) => n.mesh === mi);
      const nm = node?.name || mesh.name || file.replace('.gltf', '');
      const prims = mesh.primitives.map((prim) => buildPrim(out, G, prim, matHair));
      addMeshNode(nm, { name: nm, primitives: prims });
    }
  }
  out.json.nodes[armatureIdx].children = armChildren;

  // skin: copy host skin, remap inverseBindMatrices accessor into output
  const skin = JSON.parse(JSON.stringify(outfitG.json.skins[0]));
  const ibm = readAccessor(outfitG, outfitG.json.skins[0].inverseBindMatrices);
  const ibmAcc = out.addAccessor({ _bytes: ibm.data, componentType: ibm.componentType, count: ibm.count, type: ibm.type });
  skin.inverseBindMatrices = ibmAcc;
  out.json.skins = [skin];

  // stats
  let verts = 0, tris = 0;
  for (const m of out.json.meshes) for (const p of m.primitives) { verts += out.json.accessors[p.attributes.POSITION].count; tris += out.json.accessors[p.indices].count / 3; }
  const file = path.join(OUT, `${name}.glb`);
  const bytes = out.write(file);
  console.log(`${name}.glb: ${(bytes / 1024).toFixed(0)} KB, ${verts} verts, ${Math.round(tris)} tris, ${out.json.meshes.length} mesh nodes, ${out.json.images.length} images, ${out.json.materials.length} materials`);
  fs.rmSync(path.join(OUT, 'cable.webp'), { force: true });
  return { name, bytes, verts, tris };
}

for (const name of Object.keys(FIGHTERS)) await buildFighter(name);
