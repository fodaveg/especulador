import { build } from 'esbuild';
import { hebraShared } from 'hebra-plugin-api/build';

/**
 * Empaqueta src/main.ts en `hebra-main.mjs`, el único módulo ES que Hebra carga (hebra.json → main).
 * hebraShared() evita duplicar los módulos que Hebra presta; en 2.x `shared` está vacío, así que
 * no hace nada y mantiene el build alineado con la plantilla.
 */
export const bundlePlugin = () =>
  build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    outfile: 'hebra-main.mjs',
    plugins: [hebraShared()],
    logLevel: 'info'
  });
