// Packs Poly Haven models (CC0) into one file of light rooftop props: one node per prop, 512 px WebP textures.
//   node scripts/assets/pack_props.mjs <dir of downloaded glTFs> public/assets/roof/props.glb
//   node scripts/assets/pack_props.mjs <dir of downloaded glTFs> public/assets/city/street.glb street
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { copyToDocument, dedup, flatten, join, meshopt, normals, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [src, out, which] = process.argv.slice(2);
// name: [model, nodes to keep (prefix match, empty = all), triangles, texture size]
const ROOF = {
  ac: ['exterior_aircon_unit', ['exterior_aircon_unit'], 3200, 512, true], drum: ['Barrel_01', [], 1800, 512], barrel: ['barrel_03', [], 1300, 512], crate: ['wooden_crate_02', [], 2200, 512],
  gas: ['propane_tank', [], 1500, 256], generator: ['portable_generator', [], 4200, 512], barrier: ['concrete_road_barrier_02', [], 1500, 512], utility: ['utility_box_02', [], 2000, 512],
  bin: ['metal_trash_can', ['metal_trash_can_rust', 'metal_trash_can_rust_handle_left', 'metal_trash_can_rust_handle_right', 'metal_trash_can_rust_lid'], 2200, 512, true], bags: ['trashbag', [], 1200, 256], cement: ['cement_bag', [], 600, 256],
  light: ['security_light', [], 1300, 256], lamp: ['industrial_wall_lamp', [], 1200, 256], power: ['power_box_01', [], 1600, 256], tyre: ['old_tyre', [], 1200, 256], door: ['rollershutter_door', ['rollershutter_door_graffiti'], 500, 512, true],
  duct: ['modular_airduct_rectangular_01', ['modular_airduct_rectangular_01_tripple_01'], 900, 512, true], ductc: ['modular_airduct_rectangular_01', ['modular_airduct_rectangular_01_corner_02'], 900, 512, true], ductu: ['modular_airduct_rectangular_01', ['modular_airduct_rectangular_01_bend_01'], 900, 512, true],
  pipe: ['modular_industrial_pipes_01', ['modular_industrial_pipes_01_pipe02'], 400, 512, true], pipec: ['modular_industrial_pipes_01', ['modular_industrial_pipes_01_pipe06'], 500, 512, true],
};
const F = 'modular_urban_apartments_facade', tile = (n, tris) => [F, [n], tris, 1024, true, true];
// Facade tiles are 3 m modules: they keep their own origin (left edge moved to the middle) so walls and windows line up.
const STREET = {
  wall: tile('wall_standard_standard_01', 2), wWide: tile('wall_window_centered_large_02', 90), wDouble: tile('wall_window_centered_double_02', 90), wSmall: tile('wall_window_centered_small_02', 90), wDoor: tile('wall_door_centered_large_01', 90),
  nWide: tile('window_centered_large_02', 190), nDouble: tile('window_centered_double_02', 240), nSmall: tile('window_centered_small_02', 150), door: tile('door_centered_large_01', 320),
  cornice: tile('cornice_standard_standard_01', 18), crown: tile('crown_standard_standard_01', 110), base: tile('base_standard_01', 8), pier: tile('wall_pier_standard_01', 16),
  car: ['covered_car', [], 4200, 1024], hydrant: ['fire_hydrant', ['fire_hydrant', 'fire_hydrant_cap_01', 'fire_hydrant_cap_02', 'fire_hydrant_cap_03', 'fire_hydrant_chain'], 1500, 256, true], lamppost: ['street_lamp_01', [], 2600, 512], bench: ['painted_wooden_bench', [], 630, 512], planter: ['planter_box_02', [], 1400, 512], shrub: ['shrub_03', [], 5200, 512], cart: ['CoffeeCart_01', [], 7000, 512], manhole: ['water_manhole_cover', [], 260, 512],
  fireDeck: ['modular_fire_escape', ['modular_fire_escape_platform_middle', 'modular_fire_escape_railing_middle'], 700, 512, true, false, 0.08], fireStair: ['modular_fire_escape', ['modular_fire_escape_stairs'], 800, 512, true, false, 0.08],
};
const LIST = which === 'street' ? STREET : ROOF;
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const dst = new Document(); const buf = dst.createBuffer(), scene = dst.createScene('props');
for (const [name, [model, keep, tris, tex, exact, raw, loose]] of Object.entries(LIST)) {
  const d = await io.read(`${src}/${model}/${model}.gltf`), root = d.getRoot();
  await d.transform(flatten());
  for (const n of root.listNodes()) if (keep.length && !(exact ? keep.includes(n.getName()) : keep.some((k) => n.getName().startsWith(k)))) n.dispose();
  const count = () => root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
  await d.transform(prune({ keepAttributes: false }), weld());
  // rest each prop on the floor at the origin
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const M = n.getWorldMatrix(); for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'), v = [0, 0, 0]; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { const w = M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]; lo[k] = Math.min(lo[k], w); hi[k] = Math.max(hi[k], w); } } } }
  if (raw) for (const n of root.listNodes()) n.setTranslation([1.5, 0, 0]);
  else for (const n of root.listNodes()) { const t = n.getTranslation(); if (!n.getParentNode()) n.setTranslation([t[0] - (lo[0] + hi[0]) / 2, t[1] - lo[1], t[2] - (lo[2] + hi[2]) / 2]); }
  // boxy street parts: split normals stop the simplifier, so drop them, merge, reduce and shade flat again
  const flat = raw || loose; if (flat) { for (const m of root.listMeshes()) for (const q of m.listPrimitives()) { q.setAttribute('NORMAL', null); q.setAttribute('TANGENT', null); } await d.transform(weld()); }
  const before = count(); if (before > tris) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / before, error: loose ?? (raw ? 0.12 : 0.02) }));
  if (flat) await d.transform(normals({ overwrite: true }), weld());
  await d.transform(join({ keepNamed: false }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 82 }), prune());
  const holder = dst.createNode(name); scene.addChild(holder);
  const nodes = root.listNodes().filter((n) => n.getMesh()), map = copyToDocument(dst, d, nodes);
  for (const n of nodes) { const c = map.get(n); holder.addChild(c); }
  console.log(name.padEnd(10), before | 0, '->', count() | 0, hi.map((h, k) => (h - lo[k]).toFixed(2)).join(' x '));
}
for (const b of dst.getRoot().listBuffers()) if (b !== buf) b.dispose();
for (const a of dst.getRoot().listAccessors()) a.setBuffer(buf);
await dst.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, dst);
