# Release de especulador

## 0.1.0 — PUBLICADA (31 dic 2026)

- Repo público: https://github.com/fodaveg/especulador (main integrado, tag `0.1.0`).
- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.1.0
  con `hebra.json`, `hebra-main.mjs`, `hebra-styles.css` y `hebra.json.minisig`.
- Clave de firma: `~/.config/hebra-plugin-signing/especulador.key` (generada con
  `firmar-release-plugin.mjs --generar-clave`; sin contraseña, permisos 600).
- PR al catálogo con la `signingKey`: https://github.com/fodaveg/hebra-plugins/pull/2
  — **pendiente de que David lo revise y merzee**. Hasta entonces Hebra no instala
  el plugin: verifica la firma contra el índice y «añadir por URL» está cerrado para
  repos fuera del índice (by-url.ts).
- Evidencia de deploy enlazada en las tareas ESP-1…ESP-9 de Fragua.

## Reproducir el paquete

`npm run package` genera `dist-release/` (hebra.json con SHA-256 reales en `files`,
hebra-main.mjs, hebra-styles.css) y verifica que los hashes coinciden con los bytes.
Para una release nueva: tag, `gh release create <tag> --draft` con los tres assets,
`node ~/code/hebra/scripts/firmar-release-plugin.mjs --plugin especulador --repo
fodaveg/especulador --tag <tag>` y publicar el draft.

## Limitaciones conocidas del candidato 0.1.0

- **Dependencias del repo fuente:** `@fodaveg/soplo` vive en `git.dualhand.com`
  (no existe `fodaveg/soplo` en GitHub) y `hebra-plugin-api` es público en GitHub.
  `package.json` mantiene las deps `file:` de desarrollo. El artefacto instalable NO
  las necesita (va todo en el bundle), pero un repo público construible desde cero
  necesitaría publicar Soplo en GitHub o apuntar las deps a dualhand. Decisión pendiente.
- **Bundle ~7,4 MB** por Mermaid entero (carga perezosa en runtime, pero el asset pesa).
  Optimizable post-MVP con chunks.
- **QA manual en Hebra real (Mac e iPhone) pendiente**: instalar tras el merge del PR
  del catálogo, configurar el secreto `mistral-api-key` y recorrer el criterio MVP
  (crear spec conversando, ≥2 Mermaid, 3 decisiones pinchables, editar a mano después).
- Sin llamada real a Mistral verificada en este entorno.
