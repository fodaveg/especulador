import { build } from 'esbuild';
import { hebraShared } from 'hebra-plugin-api/build';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';

// Empaqueta lo que Hebra instala por URL desde la release de GitHub:
// hebra.json + hebra-main.mjs + hebra-styles.css (assets sueltos, nunca un zip).
// 1) build del bundle; 2) SHA-256 reales en hebra.json → files; 3) dist-release/
// con los tres assets; 4) verificación de que los SHAs del manifiesto coinciden
// con los bytes empaquetados. La firma hebra.json.minisig se hace aparte, con la
// clave privada de David (docs/RELEASE.md): aquí no se firma nada.

const sha256 = async (file) =>
  'sha256:' + createHash('sha256').update(await readFile(file)).digest('hex');

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: 'hebra-main.mjs',
  plugins: [hebraShared()],
  logLevel: 'info'
});

const manifest = JSON.parse(await readFile('hebra.json', 'utf8'));
manifest.files = {
  'hebra-main.mjs': await sha256('hebra-main.mjs'),
  'hebra-styles.css': await sha256('hebra-styles.css')
};
await writeFile('hebra.json', JSON.stringify(manifest, null, 2) + '\n');

await rm('dist-release', { recursive: true, force: true });
await mkdir('dist-release');
for (const file of ['hebra.json', 'hebra-main.mjs', 'hebra-styles.css']) {
  await writeFile(`dist-release/${file}`, await readFile(file));
}

const packed = JSON.parse(await readFile('dist-release/hebra.json', 'utf8'));
for (const [file, expected] of Object.entries(packed.files)) {
  const actual = await sha256(`dist-release/${file}`);
  if (actual !== expected) throw new Error(`SHA-256 no coincide en ${file}`);
}
console.log(`dist-release/ verificado (v${packed.version}):`, Object.keys(packed.files).join(', '));
