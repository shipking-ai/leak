// Every animation in clips.glb must be real motion: unit rotations, and hips that stay near the body.
import fs from 'node:fs';
const d = fs.readFileSync(new URL('../public/assets/anim/clips.glb', import.meta.url)), n = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + n).toString()), B = d.subarray(28 + n), bad = [];
for (const a of j.animations) for (const c of a.channels) {
  const x = j.accessors[a.samplers[c.sampler].output], o = (j.bufferViews[x.bufferView].byteOffset || 0) + (x.byteOffset || 0), rot = c.target.path === 'rotation', w = rot ? 4 : 3;
  for (let k = 0; k < x.count; k++) { const v = Array.from({ length: w }, (_, i) => rot ? B.readInt16LE(o + (k * 4 + i) * 2) / 32767 : B.readFloatLE(o + (k * 3 + i) * 4)), l = Math.hypot(...v); if (rot ? !(Math.abs(l - 1) < 0.01) : !(l < 12)) { bad.push(a.name); break; } }
}
const names = new Set(j.animations.map((a) => a.name)), src = ['fighter', 'characters'].map((f) => fs.readFileSync(new URL(`../src/game/${f}.ts`, import.meta.url), 'utf8')).join('') + fs.readFileSync(new URL('../src/bg/choreo.ts', import.meta.url), 'utf8');
const missing = [...new Set([...src.matchAll(/\b(?:c|clip|idle): '([a-z_0-9]+)'/g)].map((m) => m[1]))].filter((c) => !names.has(c));
const ok = (t, c, x) => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}${c ? '' : ' ' + x}`); if (!c) process.exitCode = 1; };
ok(`all ${names.size} animations are sound`, !bad.length, [...new Set(bad)]); ok('every animation the fighters ask for exists', !missing.length, missing);
