// Runs the headless rule tests: the one-on-one duel, the Battlegrounds brawl, the walkable district
// and earned fighters. They share nothing, so they run side by side.
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
const dir = mkdtempSync(join(tmpdir(), 'leak-test-')); let bad = 0;
await Promise.all(['simtest', 'bgtest', 'citytest', 'unlocktest'].map(async (n) => {
  const outfile = join(dir, n + '.mjs'); await build({ entryPoints: [`scripts/${n}.ts`], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
  await new Promise((done) => execFile('node', [outfile], { encoding: 'utf8', maxBuffer: 1 << 26 }, (err, out, errOut) => { process.stdout.write(out + errOut); if (err) bad++; done(); }));
}));
process.exit(bad ? 1 : 0);
