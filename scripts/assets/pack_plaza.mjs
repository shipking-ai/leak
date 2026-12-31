// Packs the original street models (scripts/blender/plaza_build.py) and two Poly Haven cafe pieces (CC0) for the plaza.
//   node scripts/assets/pack_plaza.mjs <plaza_raw.glb> <dir of downloaded glTFs> public/assets/city/plaza.glb
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { copyToDocument, dedup, flatten, join, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [raw, src, out] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const dst = new Document(), buf = dst.createBuffer(), scene = dst.createScene('plaza');
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
const take = (name, d) => { const h = dst.createNode(name); scene.addChild(h); const nodes = d.getRoot().listNodes().filter((n) => n.getMesh()), map = copyToDocument(dst, d, nodes); for (const n of nodes) h.addChild(map.get(n)); };
const own = await io.read(raw); await own.transform(weld());
for (const n of own.getRoot().listNodes().filter((q) => q.getMesh())) { const h = dst.createNode(n.getName()); scene.addChild(h); const c = copyToDocument(dst, own, [n]).get(n); c.setName(n.getName() + '_mesh'); h.addChild(c); }
for (const [name, model, max] of [['cafe', 'outdoor_table_chair_set_01', 5200], ['board', 'standing_chalkboard_01', 900]]) {
  const d = await io.read(`${src}/${model}/${model}.gltf`), root = d.getRoot(); await d.transform(flatten(), prune({ keepAttributes: false }), weld());
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const M = n.getWorldMatrix(); for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'), v = [0, 0, 0]; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { const w = M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]; lo[k] = Math.min(lo[k], w); hi[k] = Math.max(hi[k], w); } } } }
  for (const n of root.listNodes()) { const t = n.getTranslation(); n.setTranslation([t[0] - (lo[0] + hi[0]) / 2, t[1] - lo[1], t[2] - (lo[2] + hi[2]) / 2]); }
  const b = tris(d); if (b > max) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: max / b, error: 0.02 }));
  await d.transform(join({ keepNamed: false }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }), prune()); take(name, d); console.log(name, b | 0, '->', tris(d) | 0, hi.map((h, k) => (h - lo[k]).toFixed(2)).join(' x '));
}
for (const b of dst.getRoot().listBuffers()) if (b !== buf) b.dispose(); for (const a of dst.getRoot().listAccessors()) a.setBuffer(buf);
await dst.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' })); await io.write(out, dst); console.log(dst.getRoot().listNodes().filter((n) => !n.getMesh()).map((n) => n.getName()).join(' '), tris(dst));
