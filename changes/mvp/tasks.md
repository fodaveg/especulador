# Tasks del MVP

- [ ] T1. Setup del plugin: `hebra.json` (apiVersion 2.x, capabilities `vault.read`,
  `vault.write`, `http`, `secrets`, `editor`; `network.hosts` del proveedor), build con
  `hebraShared()` y esqueleto `activate(api)`.
- [ ] T2. Vista principal `ui.view.main`: spec a la izquierda, chat plegable a la derecha;
  en iPhone/iPad chat como hoja. Comando «nueva spec».
- [ ] T3. Motor: dependencia de Soplo, adaptador `api.http.request` → `fetch`, modelo con
  `streamingFromComplete`, API key desde `secrets`, tope de gasto configurable.
- [ ] T4. Tools de edición: leer spec activa y enlazadas, crear spec en `especificaciones`,
  reescribir sección; versión de Hebra antes de cada escritura y aviso con diff si la nota
  cambió fuera.
- [ ] T5. Preguntas con 2–4 opciones + `recommended` + texto libre; registro en la sección
  `Decisiones` de la spec.
- [ ] T6. Insertar/actualizar bloques Mermaid con validación previa; render por el core.
- [ ] T7. Exportación manual a Markdown con frontmatter (spec completa o sección técnica).
- [ ] T8. Tests con `createFakePluginApiV2` para T3–T7 y prueba manual en Mac e iPhone.
- [ ] T9. Empaquetado instalable por URL de GitHub (`hebra.json` + `hebra-main.mjs` +
  `hebra-styles.css` si hace falta) y PR al catálogo `hebra-plugins` cuando esté estable.

## Fuera del MVP (no tasks)

Integraciones Fragua/Lumbre, streaming token a token, multiusuario en vivo, UI de
Lumbre/Palique, modelo local, web, sync automática spec↔repo.
