// Turn the Blender exports (<name>_raw.glb, after cipher_rebase.py) into the files the game loads.
//   node scripts/assets/pack_fighters.mjs <dir with name_based.glb + name.scale> <out dir> [names...]
// Writes <name>.glb (full detail) and <name>-lite.glb (phones and crowded brawls), meshopt-compressed.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, textureCompress, meshopt, cloneDocument } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
const [dir, out, ...only] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
for (const name of only.length ? only : ['rook', 'cable', 'blastforge', 'cipher', 'bloodking', 'voltstrike', 'halfsword', 'coldforge', 'epochus', 'lavaeyes', 'skullbash', 'shipking', 'wockee', 'cassian', 'silhouette', 'widow', 'vex', 'gunner', 'echo', 'marcus', 'reflect', 'gravity', 'voidbane', 'spinover', 'og', 'au', 'sup', 'f88', 'f666', 'robo', 'prime', 'weak', 'atomic', 'oblivion', 'ante', 'farid', 'architect', 'prism']) {
  const src = await io.read(`${dir}/${name}_based.glb`);
  // hands and heads are a little larger than life; the clips only rotate, so a rest scale survives every pose
  const scale = Object.fromEntries(fs.readFileSync(`${dir}/${name}.scale`, 'utf8').trim().split(',').filter(Boolean).map((s) => s.split(':')));
  for (const n of src.getRoot().listNodes()) { const k = scale[n.getName()]; if (k) n.setScale([+k, +k, +k]); }
  for (const [suffix, budget, size, err] of [['', 46000, 2048, 0.0012], ['wockee', 'cassian', 'silhouette', 'widow', 'vex', 'gunner', 'echo', 'marcus', 'reflect', 'gravity', 'voidbane', 'spinover', 'og', 'au', 'sup', 'f88', 'f666', 'robo', 'prime', 'weak', 'atomic', 'oblivion', 'ante', 'farid', 'architect', 'prism'].includes(name) ? ['-lite', 30000, 1024, 0.003] : ['-lite', 14000, 1024, 0.008]]) {
    const d = cloneDocument(src); const n = tris(d);
    await d.transform(dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, budget / n), error: err }), prune({ keepLeaves: true }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: suffix ? 78 : 86 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(`${out}/${name}${suffix}.glb`, d);
    console.log(name + suffix, Math.round(n), '->', Math.round(tris(d)), 'tris', (fs.statSync(`${out}/${name}${suffix}.glb`).size / 1024) | 0, 'KB');
  }
}
