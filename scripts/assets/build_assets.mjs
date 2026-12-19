// Build LEAK round-6 character assets from CC0 Quaternius packs.
// Sources (see public/assets/licenses/):
//   Universal Base Characters[Standard].zip       (Quaternius, CC0 1.0)
//   Universal Animation Library[Standard].zip     (Quaternius, CC0 1.0)
//   Universal Animation Library 2[Standard].zip   (Quaternius, CC0 1.0)
// Run: node scripts/assets/build_assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = process.env.QUAT || '/tmp/prev';
const OUT = path.join(ROOT, 'public/assets');
fs.mkdirSync(path.join(OUT, 'chars'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'anim'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'licenses'), { recursive: true });

// ---------------------------------------------------------------- GLB helpers
function readGlb(file) {
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const binStart = 20 + jl + 8;
  return { json, bin: b.subarray(binStart) };
}
function pad4(n) { return (n + 3) & ~3; }
function writeGlb(file, json, bin) {
  let j = Buffer.from(JSON.stringify(json), 'utf8');
  if (j.length % 4) j = Buffer.concat([j, Buffer.alloc(4 - (j.length % 4), 0x20)]);
  let bn = bin;
  if (bn.length % 4) bn = Buffer.concat([bn, Buffer.alloc(4 - (bn.length % 4))]);
  const out = Buffer.alloc(12 + 8 + j.length + 8 + bn.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(j.length, 12); out.writeUInt32LE(0x4e4f534a, 16); j.copy(out, 20);
  let o = 20 + j.length;
  out.writeUInt32LE(bn.length, o); out.writeUInt32LE(0x004e4942, o + 4); bn.copy(out, o + 8);
  fs.writeFileSync(file, out);
  return out.length;
}

// ------------------------------------------------------- base character model
const baseDir = path.join(SRC, 'basex/Universal Base Characters[Standard]/Base Characters/Godot - UE');
const gltf = JSON.parse(fs.readFileSync(path.join(baseDir, 'Superhero_Male_FullBody.gltf'), 'utf8'));
const baseBin = fs.readFileSync(path.join(baseDir, 'Superhero_Male_FullBody.bin'));

async function recolorBody(src, kind) {
  const img = sharp(src).resize(1024, 1024, { fit: 'fill' });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  const out = Buffer.from(data);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const i = (y * w + x) * ch;
      // keep the face and eye UV island as real skin; everything else becomes cloth
      const face = u > 0.015 && u < 0.335 && v > 0.02 && v < 0.365;
      if (face) continue;
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const isBrief = b > r * 1.03 && lum < 0.42; // original dark blue-grey briefs island
      let rr, gg, bb;
      if (kind === 'rook') {
        if (isBrief) {
          // deep violet woven waist panel
          const f = 0.55 + lum * 1.6;
          rr = 0.30 * f; gg = 0.12 * f; bb = 0.56 * f;
        } else {
          // charcoal techwear with a faint violet sheen and stitched hex noise
          const f = 0.42 + lum * 1.15;
          const hex = (Math.sin(u * 190 + v * 80) * Math.sin(v * 210 - u * 70)) * 0.05 + 0.5;
          const seam = Math.abs(Math.sin((u * 9 + v * 13) * Math.PI)) < 0.045 ? 0.22 : 0;
          rr = 0.115 * f + 0.045 * hex + 0.25 * seam;
          gg = 0.11 * f + 0.02 * hex + 0.08 * seam;
          bb = 0.155 * f + 0.09 * hex + 0.45 * seam;
        }
      } else {
        if (isBrief) {
          const f = 0.5 + lum * 1.4;
          rr = 0.10 * f; gg = 0.13 * f; bb = 0.20 * f;
        } else {
          // hi-vis orange workwear with a lighter seam grid
          const f = 0.62 + lum * 1.25;
          const seam = Math.abs(Math.sin((u * 10 - v * 12) * Math.PI)) < 0.04 ? 0.18 : 0;
          rr = 1.00 * f + seam * 0.4;
          gg = 0.40 * f + seam * 0.35;
          bb = 0.055 * f + seam * 0.1;
        }
      }
      out[i] = Math.max(0, Math.min(255, Math.round(rr * 255)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(gg * 255)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(bb * 255)));
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: ch } });
}

const bodyTex = path.join(baseDir, 'T_Superhero_Male_Dark.png');
const rookJpg = await (await recolorBody(bodyTex, 'rook')).jpeg({ quality: 88 }).toBuffer();
const cableWebp = await (await recolorBody(bodyTex, 'cable')).webp({ quality: 90 }).toBuffer();
await sharp(cableWebp).toFile(path.join(OUT, 'chars/cable.webp'));
await sharp(rookJpg).toFile(path.join(OUT, 'chars/rook_preview.jpg'));

// compress the remaining textures and embed everything in one GLB
const imgJobs = [
  [gltf.images[0].uri, 256, 78],
  [gltf.images[1].uri, 256, 82],
  [gltf.images[2].uri, 128, 78],
  [gltf.images[3].uri, 128, 84],
  [gltf.images[4].uri, 512, 82],
  ['__rook_body__', 1024, 88],
  [gltf.images[6].uri, 512, 78],
];
function srcImage(uri) {
  const candidates = [uri, uri.replace(/_png\.png$/, '.png'), uri.replace(/_Dark\.png$/, '_Dark_BaseColor.png')];
  for (const c of candidates) { const f = path.join(baseDir, c); if (fs.existsSync(f)) return f; }
  throw new Error('missing texture ' + uri);
}
const chunks = [baseBin];
let blen = pad4(baseBin.length);
if (blen !== baseBin.length) chunks.push(Buffer.alloc(blen - baseBin.length));
const newImages = [];
for (let k = 0; k < gltf.images.length; k++) {
  const [name, size, q] = imgJobs[k];
  const buf = name === '__rook_body__'
    ? rookJpg
    : await sharp(srcImage(name)).resize(size, size, { fit: 'fill' }).jpeg({ quality: q }).toBuffer();
  const bv = { buffer: 0, byteOffset: blen, byteLength: buf.length };
  gltf.bufferViews.push(bv);
  chunks.push(buf); blen += pad4(buf.length);
  if (blen !== chunks.reduce((a, c) => a + c.length, 0)) chunks.push(Buffer.alloc(blen - chunks.reduce((a, c) => a + c.length, 0)));
  // bufferView index for this image
  gltf.images[k] = { mimeType: 'image/jpeg', name: gltf.images[k].name, bufferView: gltf.bufferViews.length - 1 };
}
const outBin = Buffer.concat(chunks);
gltf.buffers = [{ byteLength: outBin.length }];
gltf.asset = { ...gltf.asset, generator: 'LEAK asset build (Quaternius CC0 base character)' };
delete gltf.samplers?.[0]?.name;
const glbLen = writeGlb(path.join(OUT, 'chars/fighter_base.glb'), gltf, outBin);
console.log('fighter_base.glb', (glbLen / 1024).toFixed(0) + ' KB', 'cable.webp', (cableWebp.length / 1024).toFixed(0) + ' KB');
fs.rmSync(path.join(OUT, 'chars/rook_preview.jpg'), { force: true });

// --------------------------------------------------------- animation library
const baseGltfNames = gltf.nodes.map((n) => n.name);
const A = readGlb(path.join(SRC, 'ual1x/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb'));
const B = readGlb(path.join(SRC, 'ual2x/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb'));
const CLIPS = [
  ['Idle_Loop', 'idle', A], ['Pistol_Idle_Loop', 'idle_ready', A], ['Walk_Loop', 'walk', A], ['Jog_Fwd_Loop', 'jog', A], ['Sprint_Loop', 'run', A],
  ['Shield_Dash', 'dash', B], ['Idle_Shield_Loop', 'block', B], ['Punch_Jab', 'light1', A], ['Punch_Cross', 'light2', A],
  ['Melee_Hook', 'light3', B], ['OverhandThrow', 'heavy', B], ['Hit_Chest', 'hit', A], ['Hit_Knockback', 'knockback', B],
  ['Death01', 'ko', A], ['LayToIdle', 'getup', B], ['Idle_Shield_Break', 'awaken', B], ['Spell_Simple_Idle_Loop', 'awaken_idle', A],
];
const outJson = {
  asset: { version: '2.0', generator: 'LEAK animation merge (Quaternius UAL 1 + 2, CC0)' },
  scene: 0, scenes: [{ nodes: [0] }],
  nodes: JSON.parse(JSON.stringify(A.json.nodes)),
  accessors: [], bufferViews: [], buffers: [], animations: [],
};
const outChunks = [];
let olen = 0;
function addAcc(G, accIdx) {
  const acc = G.json.accessors[accIdx];
  const bv = G.json.bufferViews[acc.bufferView];
  const compSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType];
  const nComp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const elemSize = compSize * nComp;
  const stride = bv.byteStride && bv.byteStride !== elemSize ? bv.byteStride : 0;
  let raw;
  if (acc.byteOffset === undefined && bv.byteOffset !== undefined && !stride) {
    raw = G.bin.subarray(bv.byteOffset, bv.byteOffset + acc.count * elemSize);
  } else if (stride) {
    raw = Buffer.alloc(acc.count * elemSize);
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    for (let i = 0; i < acc.count; i++) G.bin.copy(raw, i * elemSize, start + i * stride, start + i * stride + elemSize);
  } else {
    raw = G.bin.subarray((bv.byteOffset || 0) + (acc.byteOffset || 0), (bv.byteOffset || 0) + (acc.byteOffset || 0) + acc.count * elemSize);
  }
  outJson.bufferViews.push({ buffer: 0, byteOffset: olen, byteLength: raw.length });
  const buf = Buffer.from(raw);
  outChunks.push(buf);
  const padded = pad4(raw.length);
  if (padded > raw.length) outChunks.push(Buffer.alloc(padded - raw.length));
  olen += padded;
  outJson.accessors.push({ bufferView: outJson.bufferViews.length - 1, componentType: acc.componentType, count: acc.count, type: acc.type, ...(acc.min ? { min: acc.min } : {}), ...(acc.max ? { max: acc.max } : {}) });
  return outJson.accessors.length - 1;
}
for (const [srcName, dstName, G] of CLIPS) {
  const anim = G.json.animations.find((a) => a.name === srcName);
  if (!anim) { console.error('MISSING clip', srcName); process.exit(1); }
  // Cache is per clip: sampler indices are local to each source animation.
  const cache = new Map();
  const samplers = []; const channels = [];
  for (const c of anim.channels) {
    const s = anim.samplers[c.sampler];
    const key = (G === A ? 'A' : 'B') + ':' + srcName + ':' + c.sampler;
    let acc = cache.get(key);
    if (acc === undefined) {
      acc = { input: addAcc(G, s.input), output: addAcc(G, s.output), interpolation: s.interpolation || 'LINEAR' };
      cache.set(key, acc);
    }
    const si = samplers.length;
    samplers.push({ ...acc });
    channels.push({ sampler: si, target: { node: c.target.node, path: c.target.path } });
  }
  // sanity check: every track must target a joint that exists on the base character
  const baseNames = new Set(baseGltfNames);
  for (const ch of channels) {
    const nm = outJson.nodes[ch.target.node]?.name;
    if (!baseNames.has(nm)) throw new Error(`clip ${dstName}: channel targets unknown bone ${nm}`);
  }
  outJson.animations.push({ name: dstName, samplers, channels });
}
// strip mesh/skin refs from the animation-only skeleton nodes and point the scene at the root node
for (const n of outJson.nodes) { delete n.mesh; delete n.skin; delete n.weights; }
const rootIdx = outJson.nodes.findIndex((n) => n.name === 'root');
outJson.scenes = [{ nodes: [rootIdx >= 0 ? rootIdx : 0] }];
outJson.buffers = [{ byteLength: olen }];
const clipBin = Buffer.concat(outChunks);
const clipLen = writeGlb(path.join(OUT, 'anim/clips.glb'), outJson, clipBin);
console.log('clips.glb', (clipLen / 1024).toFixed(0) + ' KB', outJson.animations.map((a) => a.name).join(', '));

// ------------------------------------------------------------------ licenses
fs.copyFileSync(path.join(SRC, 'basex/Universal Base Characters[Standard]/License_Standard.txt'), path.join(OUT, 'licenses/Quaternius-Universal-Base-Characters-CC0.txt'));
fs.copyFileSync(path.join(SRC, 'ual1x/Universal Animation Library[Standard]/License.txt'), path.join(OUT, 'licenses/Quaternius-Universal-Animation-Library-CC0.txt'));
fs.copyFileSync(path.join(SRC, 'ual2x/Universal Animation Library 2[Standard]/License.txt'), path.join(OUT, 'licenses/Quaternius-Universal-Animation-Library-2-CC0.txt'));
console.log('licenses copied');
