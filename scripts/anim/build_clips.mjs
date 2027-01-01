// Merge LEAK's original clips with retargeted CC0 fight animations into one compact clips.glb.
//   node scripts/anim/build_clips.mjs <base clips.glb> <rig glb> <out.glb> samples.json ...
// Samples come from scripts/anim/sample_clips.py (armature-space matrices + rest pose per frame).
// Rotations are stored as normalized int16; only the pelvis keeps a translation track.
import fs from 'node:fs';
import * as THREE from 'three';

const [baseFile, rigFile, outFile, ...sampleFiles] = process.argv.slice(2);
// lock: 'xz' removes travel (the sim moves the fighter), 'xyz' also removes height (the sim jumps).
// trim: [start, end] seconds. rename keeps old clips that are superseded out of the file.
const CFG = {
  fight_idle: { lock: 'drift' }, jab_l: {}, jab_r: {}, kick_front: {}, kick_round: {}, kick_side: {}, kick_spin: {},
  hook: {}, hook_rec: {}, cross: {}, dual_cross: {}, dual_combo: {}, overhead: {}, ground_pound: { lock: 'xyz-up' },
  blast: {}, power_up: {}, power_burst: { trim: [0, 2.4] }, levitate: { lock: 'xyz' }, air_slash: { lock: 'xyz' }, jump_attack: { lock: 'xyz' },
  jump_start: { lock: 'xyz' }, jump_air: { lock: 'xyz' }, jump_land: { lock: 'xz' }, land3: { lock: 'xz' }, backflip: { lock: 'xz' }, nin_idle: { lock: 'xyz' },
  walk_back: { lock: 'xz' }, dodge_back: { lock: 'xz' }, hit_head: {}, dizzy: {}, victory: {}, victory2: {}, angry: {}, foldarms: {}, shakeoff: {},
  death_b: { lock: 'none' }, death_c: { lock: 'none' }, dab: {}, dance: {}, dance2: {}, greet: { trim: [0, 3.2] }, clap: {}, sit: { lock: 'none' },
  sword_idle: { lock: 'drift' }, sword_a: {}, sword_b: {}, sword_c: {}, sword_dash: {}, sword_air: { lock: 'xyz' }, stab: {}, thrust: {}, swing2h: {}, slam2h: {}, sword_guard: {}, spell: {},
};
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function glb(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n);
  if (json.extensionsUsed?.includes('EXT_meshopt_compression')) throw new Error(`${file} is compressed: pass the unpacked rig, or every bone is read from garbage`);
  return { json, get(i) {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0), c = a.count * NC[a.type], out = new Float32Array(c);
    if (a.componentType === 5126) for (let k = 0; k < c; k++) out[k] = bin.readFloatLE(o + k * 4);
    else if (a.componentType === 5122) for (let k = 0; k < c; k++) out[k] = Math.max(-1, bin.readInt16LE(o + k * 2) / 32767);
    else throw new Error('componentType ' + a.componentType);
    return out;
  } };
}
const base = glb(baseFile), rig = glb(rigFile);
const skin = rig.json.skins[0], ibm = rig.get(skin.inverseBindMatrices);
const tgtRest = {}, parent = {};
skin.joints.forEach((j, i) => {
  const m = new THREE.Matrix4().fromArray(ibm, i * 16).invert(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(p, q, s); tgtRest[rig.json.nodes[j].name] = { p, q };
});
rig.json.nodes.forEach((n) => (n.children || []).forEach((c) => { const cn = rig.json.nodes[c].name; if (tgtRest[cn]) parent[cn] = tgtRest[n.name] ? n.name : null; }));
const order = []; const visit = (n) => { if (order.includes(n)) return; if (parent[n]) visit(parent[n]); order.push(n); }; Object.keys(tgtRest).forEach(visit);

const fresh = new Set(sampleFiles.flatMap((f) => Object.keys(JSON.parse(fs.readFileSync(f, 'utf8'))))); // clips not in the samples are carried over from the base file
const nodes = base.json.nodes, nodeIdx = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
const out = { asset: { version: '2.0', generator: 'LEAK clip builder' }, scene: 0, scenes: base.json.scenes, nodes: JSON.parse(JSON.stringify(nodes)), accessors: [], bufferViews: [], buffers: [], animations: [] };
const chunks = []; let len = 0;
function acc(buf, componentType, type, count, extra = {}) {
  out.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: buf.length });
  chunks.push(buf); len += buf.length; const pad = (4 - (len % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); len += pad; }
  out.accessors.push({ bufferView: out.bufferViews.length - 1, componentType, count, type, ...extra }); return out.accessors.length - 1;
}
const f32 = (a) => Buffer.from(Float32Array.from(a).buffer);
function addAnim(name, times, rots, pelvis) {
  const an = { name, samplers: [], channels: [] };
  const T = acc(f32(times), 5126, 'SCALAR', times.length, { min: [times[0]], max: [times[times.length - 1]] });
  const T1 = acc(f32([0]), 5126, 'SCALAR', 1, { min: [0], max: [0] });
  const push = (node, path, input, output) => { an.samplers.push({ input, output, interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: nodeIdx[node], path } }); };
  for (const [bone, qs] of Object.entries(rots)) {
    let still = true;
    for (let k = 4; k < qs.length && still; k++) if (Math.abs(qs[k] - qs[k % 4]) > 6e-4) still = false;
    const src = still ? qs.slice(0, 4) : qs, b = Buffer.alloc(src.length * 2);
    for (let k = 0; k < src.length; k++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(src[k] * 32767))), k * 2);
    push(bone, 'rotation', still ? T1 : T, acc(b, 5122, 'VEC4', src.length / 4, { normalized: true }));
  }
  push('pelvis', 'translation', T, acc(f32(pelvis), 5126, 'VEC3', pelvis.length / 3));
  out.animations.push(an);
}
// ---- original clips, resampled to rotation-only tracks at 30 fps
for (const a of base.json.animations) {
  if (fresh.has(a.name)) continue;
  const dur = Math.max(...a.samplers.map((s) => base.json.accessors[s.input].max[0])), n = Math.max(2, Math.round(dur * 30) + 1);
  const times = Array.from({ length: n }, (_, i) => (dur * i) / (n - 1)), rots = {}; let pel = null;
  for (const c of a.channels) {
    const s = a.samplers[c.sampler], t = base.get(s.input), v = base.get(s.output), bone = nodes[c.target.node].name;
    if (c.target.path === 'rotation') {
      const r = [], prev = new THREE.Quaternion(); let have = false;
      for (const x of times) {
        let k = 0; while (k < t.length - 2 && t[k + 1] < x) k++;
        const k2 = Math.min(k + 1, t.length - 1), u = t[k2] > t[k] ? Math.min(1, Math.max(0, (x - t[k]) / (t[k2] - t[k]))) : 0;
        const q = new THREE.Quaternion().fromArray(v, k * 4).slerp(new THREE.Quaternion().fromArray(v, k2 * 4), u);
        if (have && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev.copy(q); have = true; r.push(q.x, q.y, q.z, q.w);
      }
      rots[bone] = r;
    } else if (c.target.path === 'translation' && bone === 'pelvis') {
      pel = [];
      for (const x of times) {
        let k = 0; while (k < t.length - 2 && t[k + 1] < x) k++;
        const k2 = Math.min(k + 1, t.length - 1), u = t[k2] > t[k] ? Math.min(1, Math.max(0, (x - t[k]) / (t[k2] - t[k]))) : 0;
        for (let d = 0; d < 3; d++) pel.push(v[k * 3 + d] * (1 - u) + v[k2 * 3 + d] * u);
      }
    }
  }
  addAnim(a.name, times, rots, pel);
}
// ---- retargeted clips
const C = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), Ci = C.clone().invert();
const info = {};
for (const f of sampleFiles) for (const [name, clip] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) {
  const cfg = CFG[name]; if (!cfg) continue;
  const srcName = (b) => (clip.rest[b] ? b : b === 'Head' ? 'head' : null);
  const restQ = {}, restP = {};
  for (const [b, m] of Object.entries(clip.rest)) {
    const M = new THREE.Matrix4().set(...m.flat()), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    M.decompose(p, q, s); restQ[b] = C.clone().multiply(q); restP[b] = p.applyQuaternion(C);
  }
  // rest-pose correction: rotate each target bone's rest so it points the way the source rest does
  const childOf = {}; for (const b of order) if (parent[b] && !childOf[parent[b]] && !/leaf|index|pinky|ring|thumb/.test(b)) childOf[parent[b]] = b;
  const fix = {}; let worst = [0, ''];
  for (const b of order) {
    fix[b] = new THREE.Quaternion(); const c = childOf[b]; if (!c || !srcName(b) || !srcName(c) || b === 'pelvis' || b === 'root') continue;
    const dt = tgtRest[c].p.clone().sub(tgtRest[b].p).normalize(), ds = restP[srcName(c)].clone().sub(restP[srcName(b)]).normalize();
    fix[b].setFromUnitVectors(dt, ds); const ang = (dt.angleTo(ds) * 180) / Math.PI; if (ang > worst[0]) worst = [ang, b];
  }
  const nAll = clip.frames.length, dt = clip.dur / (nAll - 1);
  const [t0, t1] = cfg.trim || [0, clip.dur], i0 = Math.round(t0 / dt), i1 = Math.min(nAll - 1, Math.round(t1 / dt)), n = i1 - i0 + 1;
  const times = Array.from({ length: n }, (_, i) => i * dt), rots = {}, pel = [], reach = [];
  const scale = tgtRest.pelvis.p.y / restP.pelvis.y;
  const P = (i, b) => new THREE.Vector3(...clip.frames[i][b].slice(4)).applyQuaternion(C);
  const pf = P(i0, 'pelvis'), pl = P(i1, 'pelvis');
  for (let i = i0; i <= i1; i++) {
    const G = {}, u = (i - i0) / Math.max(1, n - 1);
    for (const b of order) {
      const s = srcName(b); let g = tgtRest[b].q.clone();
      if (s && b !== 'root') {
        const now = C.clone().multiply(new THREE.Quaternion(...clip.frames[i][s].slice(0, 4)));
        g = now.multiply(restQ[s].clone().invert()).multiply(fix[b]).multiply(tgtRest[b].q);
      }
      G[b] = g;
      const local = parent[b] ? G[parent[b]].clone().invert().multiply(g) : g.clone();
      const r = (rots[b] ||= []); if (r.length && r.at(-4) * local.x + r.at(-3) * local.y + r.at(-2) * local.z + r.at(-1) * local.w < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      r.push(local.x, local.y, local.z, local.w);
    }
    const p = P(i, 'pelvis'), d = p.clone().sub(restP.pelvis); const L = cfg.lock ?? 'drift';
    if (L === 'drift') { d.x = p.x - (pf.x + (pl.x - pf.x) * u); d.z = p.z - (pf.z + (pl.z - pf.z) * u); }
    else if (L !== 'none') { d.x = 0; d.z = 0; if (L === 'xyz') d.y = 0; if (L === 'xyz-up') d.y = Math.min(0, d.y); }
    const w = tgtRest.pelvis.p.clone().addScaledVector(d, scale);
    if (parent.pelvis) { w.sub(tgtRest[parent.pelvis].p).applyQuaternion(tgtRest[parent.pelvis].q.clone().invert()); }
    pel.push(w.x, w.y, w.z);
    const fwd = ['hand_l', 'hand_r', 'foot_l', 'foot_r'].map((b) => P(i, b).z - p.z), low = Math.min(P(i, 'hand_l').y, P(i, 'hand_r').y);
    reach.push([...fwd, low]);
  }
  for (const r of Object.values(rots)) for (let k = 0; k < r.length; k += 4) if (Math.abs(Math.hypot(r[k], r[k + 1], r[k + 2], r[k + 3]) - 1) > 0.01) throw new Error(name + ' has a broken rotation');
  if (pel.some((v) => !(Math.abs(v) < 8))) throw new Error(name + ' sends the pelvis to ' + pel.find((v) => !(Math.abs(v) < 8)));
  addAnim(name, times, rots, pel);
  const best = [0, 1, 2, 3].map((k) => { let m = 0; reach.forEach((r, i) => { if (r[k] > reach[m][k]) m = i; }); return `${['hL', 'hR', 'fL', 'fR'][k]} ${reach[m][k].toFixed(2)}@${(times[m] / times.at(-1)).toFixed(2)}`; });
  let lo = 0; reach.forEach((r, i) => { if (r[4] < reach[lo][4]) lo = i; });
  info[name] = `${times.at(-1).toFixed(2)}s ${best.join('  ')}  low ${reach[lo][4].toFixed(2)}@${(times[lo] / times.at(-1)).toFixed(2)}  restfix ${worst[0].toFixed(0)}° ${worst[1]}`;
}
for (const [k, v] of Object.entries(info)) console.log(k.padEnd(13), v);
out.buffers = [{ byteLength: len }];
let j = Buffer.from(JSON.stringify(out)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
const bin = Buffer.concat(chunks), h = Buffer.alloc(20), h2 = Buffer.alloc(8);
h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + bin.length, 8); h.writeUInt32LE(j.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outFile, Buffer.concat([h, j, h2, bin]));
console.log(outFile, ((28 + j.length + bin.length) / 1024).toFixed(0) + ' KB', out.animations.length + ' clips');
