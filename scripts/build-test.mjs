import { build } from 'esbuild';
import { readdir, rm } from 'node:fs/promises';

// Compila test/*.test.ts a dist-test/ para ejecutarlos con `node --test`.
// Las fuentes de src/ se bundlean; hebra-plugin-api, soplo y mermaid quedan
// externos y los resuelve Node desde node_modules (mermaid es perezoso: los
// tests que no tocan diagramas nunca lo cargan).
await rm('dist-test', { recursive: true, force: true });
const entries = (await readdir('test'))
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => `test/${f}`);

await build({
  entryPoints: entries,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  outdir: 'dist-test',
  external: ['hebra-plugin-api', 'hebra-plugin-api/*', '@fodaveg/*', 'mermaid', 'happy-dom'],
  logLevel: 'info'
});
