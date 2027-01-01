// Runs the headless rule tests: the one-on-one duel, the Battlegrounds brawl, the walkable district, earned
// fighters, endless fights over the network and the animation file. They share nothing, so they run side by side.
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
const dir = mkdtempSync(join(tmpdir(), 'leak-test-')); let bad = 0;
const run = (args) => new Promise((done) => execFile('node', args, { encoding: 'utf8', maxBuffer: 1 << 26 }, (err, out, errOut) => { process.stdout.write(out + errOut); if (err) bad++; done(); }));
await Promise.all([run(['scripts/cliptest.mjs']), ...['simtest', 'bgtest', 'citytest', 'unlocktest', 'plazatest', 'endlesstest'].map(async (n) => {
  const outfile = join(dir, n + '.mjs'); await build({ entryPoints: [`scripts/${n}.ts`], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
  await run([outfile]);
})]);
process.exit(bad ? 1 : 0);
