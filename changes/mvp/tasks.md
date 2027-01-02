# Tasks del MVP

> Sustituido por ESP-16 (0.2.0, `decisiones.md`) lo que este documento dice de la clave, `http`,
> `network.hosts`, los ajustes y el tope de gasto. Se conserva como histórico del MVP.

- [x] T1. Setup del plugin: `hebra.json` (apiVersion 2.x, capabilities `vault.read`,
  `vault.write`, `http`, `secrets`, `workspace`; `network.hosts` del proveedor), build con
  `hebraShared()` y esqueleto `activate(api)`.
- [x] T2. Chat en la columna lateral de Hebra y spec en el editor (`specs/05`). Comando
  «nueva spec».
- [x] T3. Motor: dependencia de Soplo, adaptador `api.http.request` → `fetch`, clave,
  modelo y tope de gasto en los ajustes. Falta probar una llamada real a Mistral.
- [x] T4. Tools de edición: leer spec activa y enlazadas, crear spec en `especificaciones`,
  reescribir sección; solo se escribe sobre lo leído, y aviso con diff y tres salidas si la
  nota cambió fuera.
- [x] T5. Preguntas con 2–4 opciones + `recommended` + texto libre; registro en la sección
  `Decisiones` de la spec.
- [x] T6. Insertar/actualizar bloques Mermaid con validación previa; render por el core.
- [x] T7. Exportación manual a Markdown con frontmatter (spec completa o sección técnica).
- [ ] T8. Tests con `createFakePluginApiV2` para T3–T7 (hechos) y prueba manual en Mac e iPhone
  (pendiente).
- [x] T9. Empaquetado instalable por URL de GitHub (`hebra.json` + `hebra-main.mjs` +
  `hebra-styles.css` si hace falta) y PR al catálogo `hebra-plugins` cuando esté estable.

## Fuera del MVP (no tasks)

Integraciones Fragua/Lumbre, streaming token a token, multiusuario en vivo, UI de
Lumbre/Palique, modelo local, web, sync automática spec↔repo.
