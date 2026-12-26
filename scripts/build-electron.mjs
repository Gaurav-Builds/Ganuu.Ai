import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';

mkdirSync('dist-electron', { recursive: true });

await Promise.all([
  build({
    entryPoints: ['electron/main.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: 'dist-electron/main.cjs',
    external: ['electron'],
    sourcemap: true,
  }),
  build({
    entryPoints: ['electron/preload.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: 'dist-electron/preload.cjs',
    external: ['electron'],
    sourcemap: true,
  }),
]);

console.log('Electron main & preload compiled successfully.');
