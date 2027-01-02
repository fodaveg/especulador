# Diseño técnico del MVP

> Sustituido por ESP-16 (0.2.0, `decisiones.md`) lo que este documento dice de la clave, `http`,
> `network.hosts`, los ajustes y el tope de gasto. Se conserva como histórico del MVP.

Detalles de implementación. Lo observable está en `specs/`; aquí solo el cómo.

## Estructura del repo

```
especulador/
  hebra.json            # apiVersion ^2.x, capabilities, network.hosts, icon
  hebra-main.mjs        # empaquetado del plugin (no se versiona)
  src/
    main.ts             # activate(api): monta las piezas y las registra en Hebra
    conversation.ts     # un turno cada vez: enviar, opción, reintentar, conflicto
    spec-desk.ts        # las specs del proyecto abierto y cuál es la activa
    agent/              # motor sobre Soplo, ajustes y catálogo cerrado de tools
    specs/              # secciones, frontmatter, lectura y escritura, carpeta, exportación
    ui/                 # chat, barra, tarjetas, diálogo de carpeta y ajustes
  test/                 # createFakePluginApiV2
  specs/  changes/  decisiones.md
```

## Decisiones técnicas

- **Plugin 2.x aislado:** todo por la API vía `MessagePort`; la UI se pinta en superficies
  con `mount(el)` (otro `document`: nada de `instanceof HTMLElement` entre marcos).
- **Motor:** `@fodaveg/soplo`. `runChat` con catálogo cerrado de tools; `prepared` cierra el
  turno cuando la palabra es de la persona (una pregunta o un conflicto).
- **Transporte:** adaptador fino que convierte `api.http.request` en el `fetch` que espera
  `HttpTransport` (`options.fetch`). Hebra contesta de una vez, con un
  plazo máximo de 60 s: el SSE de Mistral llega entero.
- **Secretos:** API key con la capacidad `secrets`; hosts del proveedor en `network.hosts`.
- **Edición:** antes de escribir se compara la revisión de la nota con la que leyó el modelo;
  si cambió, no se escribe y decide la persona (`specs/02`).
- **Mermaid:** el chat escribe bloques ` ```mermaid ` en la nota; validación de sintaxis antes
  de insertar; el render lo hace el core de Hebra.
- **UI:** chat en la columna lateral de Hebra; la spec, en el editor (`specs/05`).
- **Coste:** `DailyBudgetMeter` de Soplo, guardado en los ajustes del plugin.

## Dependencias

- `hebra-plugin-api` (v2.x) como devDependency para tipos y build, y `@fodaveg/soplo` como
  dependencia de ejecución; las dos por `file:` mientras David no decida otra cosa.
- `mermaid`, solo para validar el código antes de insertarlo: lo pinta Hebra.

## Verificación

- Tests con `createFakePluginApiV2`: vuelta de chat con tool de edición, aviso de
  concurrencia, preguntas con opciones, exportación.
- Prueba manual en Mac e iPhone con una Hebra real antes de dar el MVP por bueno.
