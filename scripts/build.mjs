// Build the LEAK site: Vite for the procedural WebGL2 client, esbuild for the D1 referee Worker.
import { build as viteBuild } from 'vite';
import { build as esbuild } from 'esbuild';
import { mkdirSync } from 'node:fs';

mkdirSync('dist/worker', { recursive: true });

await viteBuild();

await esbuild({
  entryPoints: ['server/worker.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: 'dist/worker/index.js',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
});

console.log('LEAK build complete: dist/client + dist/worker/index.js');
