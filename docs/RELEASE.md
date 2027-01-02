# Release de especulador

## 0.2.1 — PUBLICADA (2 ene 2027)

- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.2.1
- Cada spec tiene su propia conversación: lo hablado de una ya no se mezcla con otra.
- Lo que propone el chat y no has confirmado va marcado como «Propuesta sin confirmar:».
- La sección Decisiones solo cambia al registrar una decisión: aceptar un cambio del chat no la
  toca.
- También se reconocen los títulos subrayados con guiones.
- Las respuestas del chat se ven con sus negritas y sus listas.
- El selector de spec se lee bien.
- Enviar funciona en Chrome.
- Límite conocido: el chat aún puede olvidar un dato o añadir algo sin marcar, así que conviene
  repasar la spec.
- Probado el 2 ene 2027 en Hebra (navegador) con hebra-server, Soplo y Mistral reales en local. Sin
  comprobar: la app instalada en Mac e iPhone.
- Por aclarar: en Chrome, al escribir en la nota con el chat trabajando, Hebra avisa a veces de que el
  panel toma el foco, y lo devuelve. No se sabe si es del plugin o de la prueba.

## 0.2.0 — PUBLICADA (2 ene 2027)

- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.2.0
- La IA la da Hebra (`api.ai`, API 2.7.0) con la cuenta de la persona: fuera la clave de Mistral,
  el modelo, el tope de gasto y los ajustes del plugin.
- Permisos: se quitan `secrets`, `http` y el host; se pide `ai`.
- La barra tiene «Conversación nueva», que deja atrás el historial.
- Las notas protegidas, excluidas de la IA o en la papelera se dicen por su nombre y no llegan a
  la IA.
- La clave guardada por versiones anteriores se queda en el llavero: borrarla exigiría seguir
  pidiendo `secrets`. Quien no la use más puede revocarla en la consola de Mistral.
- Necesita antes: Hebra con la API 2.7.0 y Soplo 6.9.0 desplegados (`apiVersion` `^2.7.0`: una
  Hebra anterior se queda en la 0.1.8).
- Probado el 2 ene 2027 en Hebra (navegador) con hebra-server, Soplo y Mistral reales en local:
  conversa, escribe la spec y gasta el cupo de la cuenta. Sin comprobar: la app instalada en Mac e
  iPhone, el login de Sumego y los dos últimos arreglos de avisos repetidos dentro de Hebra.
- Conocido: el chat enseña el Markdown sin dar formato y el selector de spec queda estrecho en
  escritorio.

## 0.1.8 — PUBLICADA (2 ene 2027)

- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.1.8
- El chat contesta: host europeo declarado, modelo con precio, clave y tope en los ajustes.
- Ninguna escritura pisa a la persona, conflicto con tres salidas, carpeta por proyecto y el
  resto del repaso de la 0.1.7 (`decisiones.md`).
- Icono `compass` (Hebra no tiene `sparkles` y pintaba un hueco) y desplegable, errores y opciones
  largas con su espacio.
- El tope de gasto es por dispositivo y suma todas sus ventanas.
- En el iPhone el chat ya no se queda en una línea, y al volver a abrir el panel sigue respondiendo.
- Cambia el host que se pide al instalar (`api.eu.mistral.ai`) y se quitan dos permisos.
- Sin comprobar: la llamada real a Mistral (no hay clave en el entorno de trabajo).

## 0.1.7 — PUBLICADA (1 ene 2027)

- Controles alineados también en WebKit, el motor real de Hebra: el `select` ignoraba
  `min-height` y quedaba más bajo que los botones.
- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.1.7

## 0.1.6 — PUBLICADA (1 ene 2027)

- ESP-15: norma de controles única alineada a los tokens del anfitrión. Medido en
  Chrome headless con los tokens reales de Hebra (panel de 360 px): antes el input
  era de 16 px/64 px (`--type-ui-field-touch` sin condicional) junto a un Enviar de
  40 px/12 px y opciones de 44 px; ahora todos los controles comparten
  `--hit-pointer`/`--hit-touch` (32/44 px), `--type-ui-sm`/`--type-ui-md` (16 px solo
  con puntero grueso) y `--radius-control`. Input con `rows=1` y auto-crecimiento
  (máx 132 px), alineado con Enviar en reposo.
- De paso: `npm test` usaba `node --test dist-test/`, que en Node 24 resuelve el
  directorio como módulo y falla antes de correr nada; ahora usa el glob.
- Verificado: typecheck limpio, 33/33 tests, `npm run package` verificado, y
  comparación renderizada antes/después (capturas en /tmp/esp-preview de la sesión).
- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.1.6
  con `hebra.json`, `hebra-main.mjs`, `hebra-styles.css` y `hebra.json.minisig`
  (misma clave del catálogo; el catálogo no cambia: las versiones salen de las
  releases de GitHub).
- Rama de trabajo: `vibe/repaso-ui` (worktree de sesión), integrada en main como
  `8c02c53`.

## 0.1.0 — PUBLICADA (31 dic 2026)

- Repo público: https://github.com/fodaveg/especulador (main integrado, tag `0.1.0`).
- Release firmada: https://github.com/fodaveg/especulador/releases/tag/0.1.0
  con `hebra.json`, `hebra-main.mjs`, `hebra-styles.css` y `hebra.json.minisig`.
- Clave de firma: `~/.config/hebra-plugin-signing/especulador.key` (generada con
  `firmar-release-plugin.mjs --generar-clave`; sin contraseña, permisos 600).
- PR al catálogo con la `signingKey`: https://github.com/fodaveg/hebra-plugins/pull/2,
  integrado el 31 dic 2026. Hebra verifica la firma contra el índice, y «añadir por URL» está
  cerrado para repos fuera de él (by-url.ts).
- Evidencia de deploy enlazada en las tareas ESP-1…ESP-9 de Fragua.

## Reproducir el paquete

`npm run package` genera `dist-release/` (hebra.json con SHA-256 reales en `files`,
hebra-main.mjs, hebra-styles.css) y verifica que los hashes coinciden con los bytes.
Para una release nueva: tag, `gh release create <tag> --draft` con los tres assets,
`node ~/code/hebra/scripts/firmar-release-plugin.mjs --plugin especulador --repo
fodaveg/especulador --tag <tag>` y publicar el draft.

## Limitaciones conocidas

- **Dependencias del repo fuente:** `@fodaveg/soplo` vive en `git.dualhand.com`
  (no existe `fodaveg/soplo` en GitHub) y `hebra-plugin-api` es público en GitHub.
  `package.json` mantiene las deps `file:` de desarrollo. El artefacto instalable NO
  las necesita (va todo en el bundle), pero un repo público construible desde cero
  necesitaría publicar Soplo en GitHub o apuntar las deps a dualhand. Decisión pendiente.
- **Bundle ~7,4 MB** por Mermaid entero (carga perezosa en runtime, pero el asset pesa).
  Optimizable post-MVP con chunks.
- **QA manual en Hebra real (Mac e iPhone) pendiente**: instalar desde el catálogo,
  con la cuenta iniciada y recorrer el criterio MVP
  (crear spec conversando, ≥2 Mermaid, 3 decisiones pinchables, editar a mano después).
- Sin llamada real a la IA de Hebra verificada en este entorno.
