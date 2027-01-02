# Capacidad: arquitectura técnica (observable)

Lo técnico que sí es observable desde fuera: instalación, permisos, seguridad y pruebas.
Los detalles de implementación viven en `changes/mvp/design.md`.

### Requirement: plugin 2.x instalable por URL

Especulador es un plugin contra `hebra-plugin-api` **2.x** (aislado en marco), con
`hebra.json`, `hebra-main.mjs` y `activate(api)`. Está en el catálogo `hebra-plugins` y se
instala desde Ajustes › Plugins; las versiones salen de las releases firmadas de GitHub.

#### Scenario: instalación

Dado el plugin en el catálogo, cuando la persona lo instala, entonces Hebra muestra la hoja de
permisos (capacidades) y el plugin queda activo con su vista en la columna lateral.

### Requirement: sin claves ni red propia

El `hebra.json` pide `apiVersion` `^2.7.0`, `vault.read`, `vault.write`, `workspace` y `ai`. No pide
`secrets` ni `http` ni declara hosts: la IA la da Hebra (`01`). Al arrancar borra el modelo, el
tope y el gasto que guardaron las versiones hasta la 0.1.8.

#### Scenario: clave de una versión anterior

Dado un dispositivo donde una versión anterior guardó la clave de Mistral, cuando se actualiza,
entonces el plugin no la lee ni la borra: sigue en el llavero.

### Requirement: catálogo de herramientas cerrado

El chat solo puede usar estas tools: `leer_spec_activa`, `leer_nota_enlazada`, `crear_spec`,
`reescribir_seccion`, `preguntar_con_opciones`, `registrar_decision`, `insertar_mermaid` y
`exportar_spec`. No hay una de «proponer cambio»: el chat escribe directamente y la persona
solo decide cuando hay un conflicto (`02`).
El modelo no ejecuta código arbitrario ni tools fuera de ese catálogo.

#### Scenario: tool fuera de catálogo

Dado una petición que requiere una tool inexistente, cuando el modelo la intenta, entonces
no se ejecuta y el chat lo resuelve con texto o pregunta.

### Requirement: pruebas sin Hebra

Los tests usan `createFakePluginApiV2` (API en memoria) y no necesitan una Hebra real.
El host aplica los permisos de `hebra.json`, y el turno pasa por el motor y por el
`activate` reales: solo es de mentira lo que contesta la IA de Hebra. Soplo y `hebra-plugin-api` se
declaran por ahora como dependencias `file:` de la máquina de David (ver `docs/RELEASE.md`).

#### Scenario: test del chat

Dado el host falso, cuando se prueba un turno con una tool de edición, entonces se comprueba
cómo queda la nota sin tocar un vault real.
