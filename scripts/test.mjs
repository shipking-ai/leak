// Runs the headless rule tests: the one-on-one duel, the Battlegrounds brawl and the walkable district.
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const dir = mkdtempSync(join(tmpdir(), 'leak-test-')); let bad = 0;
for (const n of ['simtest', 'bgtest', 'citytest']) {
  const outfile = join(dir, n + '.mjs'); await build({ entryPoints: [`scripts/${n}.ts`], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
  const r = spawnSync('node', [outfile], { encoding: 'utf8' }); process.stdout.write(r.stdout + r.stderr); if (r.status) bad++;
}
process.exit(bad ? 1 : 0);
