# Diseño técnico del MVP

Detalles de implementación. Lo observable está en `specs/`; aquí solo el cómo.

## Estructura del repo

```
especulador/
  hebra.json            # apiVersion ^2.x, capabilities, network.hosts, icon
  hebra-main.mjs        # empaquetado del plugin
  src/
    main.ts             # activate(api): registra vista principal y comando «nueva spec»
    view/               # superficie de dos columnas (spec izquierda, chat derecha plegable)
    chat/               # UI del chat: burbujas, opciones pinchables, input
    agent/              # bucle de entrevista sobre Soplo + catálogo cerrado de tools
    tools/              # leer nota/enlazadas, crear spec, reescribir sección, Mermaid,
                        # propor cambio, preguntar con opciones, exportar
    spec/               # frontmatter, secciones, índice, Decisiones, exportación Markdown
  test/                 # createFakePluginApiV2
  specs/  changes/  decisiones.md
```

## Decisiones técnicas

- **Plugin 2.x aislado:** todo por la API vía `MessagePort`; la UI se pinta en superficies
  con `mount(el)` (otro `document`: nada de `instanceof HTMLElement` entre marcos).
- **Motor:** `@fodaveg/soplo` por dependencia GitHub. `runChat` con catálogo cerrado de tools
  y `ChatToolOutcome` `prepared` para proponer cambios sin aplicarlos.
- **Transporte:** adaptador fino que convierte `api.http.request` en el `fetch` que espera
  `HttpTransport` (`options.fetch`). Como no hay streaming, el modelo se envuelve con
  `streamingFromComplete`: mismo contrato de eventos, texto completo de golpe.
- **Secretos:** API key con la capacidad `secrets`; hosts del proveedor en `network.hosts`.
- **Edición:** cada escritura del chat crea versión de Hebra antes; antes de escribir se
  comprueba si la nota cambió fuera (`onActiveNoteChange`/topics) y, si cambió, se avisa con
  diff y no se sobrescribe sin confirmación.
- **Mermaid:** el chat escribe bloques ` ```mermaid ` en la nota; validación de sintaxis antes
  de insertar; el render lo hace el core de Hebra.
- **UI:** construida nueva en la superficie (Soplo no tiene UI). Spec a la izquierda, chat
  plegable a la derecha (~380–420 px); en iPhone/iPad el chat es hoja/pestaña.
- **Coste:** tope configurable con `spend-cap`/`usage-meter` de Soplo.

## Dependencias

- `hebra-plugin-api` (GitHub, v2.x) como devDependency para tipos y build.
- `@fodaveg/soplo` (GitHub) como dependencia de ejecución.
- Mermaid no se añade: lo renderiza Hebra.

## Verificación

- Tests con `createFakePluginApiV2`: vuelta de chat con tool de edición, aviso de
  concurrencia, preguntas con opciones, exportación.
- Prueba manual en Mac e iPhone con una Hebra real antes de dar el MVP por bueno.
