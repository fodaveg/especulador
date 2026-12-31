# Release de especulador (pendiente de ejecutar con autorización de David)

El paquete instalable está listo y verificado con `npm run package`:
`dist-release/` contiene `hebra.json` (con SHA-256 reales en `files`), `hebra-main.mjs`
(bundle autocontenido: Soplo y Mermaid van dentro) y `hebra-styles.css`.

## Lo que falta para publicar (acciones externas, requieren a David)

1. **Crear el repo `fodaveg/especulador` en GitHub** y subir la rama integrada a `main`.
   Hoy el repo local no tiene remoto y en GitHub no existe.
2. **Tag `0.1.0` y release** con los tres assets sueltos de `dist-release/` (nunca un zip).
   Referencia: el workflow de `fodaveg/jdex-manager` (`.github/workflows/release.yml`).
3. **Firmar `hebra.json`** para generar `hebra.json.minisig` con la clave privada
   minisign de David (nunca en CI; Hebra solo instala releases firmadas). Es el paso
   `npm run release:sign-publish -- <tag>` del proceso de jdex-manager, pendiente de
   adaptar a este repo.
4. **Publicar la release** (inmutable) y comprobar que tiene los 4 assets.
5. **PR al catálogo** `fodaveg/hebra-plugins`: añadir la entrada de
   `docs/catalog-entry.json` a `plugins.json`. David revisa el PR.

## Limitaciones conocidas del candidato 0.1.0

- **Dependencias del repo fuente:** `@fodaveg/soplo` vive en `git.dualhand.com`
  (no existe `fodaveg/soplo` en GitHub) y `hebra-plugin-api` es público en GitHub.
  `package.json` mantiene las deps `file:` de desarrollo. El artefacto instalable NO
  las necesita (va todo en el bundle), pero si se quiere un repo público construible
  hace falta publicar Soplo en GitHub o apuntar las deps a dualhand. Decisión de David.
- **Bundle ~7,4 MB** por Mermaid entero (carga perezosa en runtime, pero el asset pesa).
  Optimizable post-MVP con chunks.
- **QA manual en Hebra real (Mac e iPhone) pendiente** (ESP-8): instalar por URL y
  recorrer el criterio MVP (crear spec conversando, ≥2 Mermaid, 3 decisiones pinchables,
  editar a mano después).
- Sin llamada real a Mistral verificada en este entorno (falta configurar el secreto
  `mistral-api-key` en Hebra para probar el chat de verdad).
