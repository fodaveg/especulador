# Capacidad: arquitectura técnica (observable)

Lo técnico que sí es observable desde fuera: instalación, permisos, seguridad y pruebas.
Los detalles de implementación viven en `changes/mvp/design.md`.

### Requirement: plugin 2.x instalable por URL

Especulador es un plugin contra `hebra-plugin-api` **2.x** (aislado en marco), con
`hebra.json`, `hebra-main.mjs` y `activate(api)`. Se instala desde Ajustes › Plugins ›
Añadir por URL de GitHub; entra en el catálogo `hebra-plugins` por PR cuando esté estable.

#### Scenario: instalación

Dado el repo publicado, cuando la persona instala por URL, entonces Hebra muestra la hoja de
permisos (capacidades y hosts) y el plugin queda activo con su vista principal.

### Requirement: secretos y hosts declarados

La API key del modelo se guarda con la capacidad `secrets` de Hebra, y los hosts de la API
van declarados en `network.hosts` del `hebra.json`, visibles al instalar. En web el `http`
va por relé y solo a hosts exactos (por eso web queda fuera del MVP).

#### Scenario: permiso de host

Dado un host no declarado, cuando el plugin intenta llamarlo, entonces se rechaza con
`host-not-declared` sin salir a la red.

### Requirement: catálogo de herramientas cerrado

El chat solo puede usar las tools del MVP: leer spec activa y notas enlazadas, crear spec,
reescribir sección, insertar Mermaid, proponer cambio, preguntar con opciones y exportar.
El modelo no ejecuta código arbitrario ni tools fuera de ese catálogo.

#### Scenario: tool fuera de catálogo

Dado una petición que requiere una tool inexistente, cuando el modelo la intenta, entonces
no se ejecuta y el chat lo resuelve con texto o pregunta.

### Requirement: pruebas sin Hebra

Los tests usan `createFakePluginApiV2` (API en memoria) y no necesitan una Hebra real.
Soplo se declara como dependencia por GitHub, igual que `hebra-plugin-api`.

#### Scenario: test del chat

Dado el host falso, cuando se prueba una vuelta de chat con una tool de edición, entonces se
verifica la llamada a `vault.write` sin tocar un vault real.
