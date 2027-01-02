# Capacidad: arquitectura técnica (observable)

Lo técnico que sí es observable desde fuera: instalación, permisos, seguridad y pruebas.
Los detalles de implementación viven en `changes/mvp/design.md`.

### Requirement: plugin 2.x instalable por URL

Especulador es un plugin contra `hebra-plugin-api` **2.x** (aislado en marco), con
`hebra.json`, `hebra-main.mjs` y `activate(api)`. Está en el catálogo `hebra-plugins` y se
instala desde Ajustes › Plugins; las versiones salen de las releases firmadas de GitHub.

#### Scenario: instalación

Dado el plugin en el catálogo, cuando la persona lo instala, entonces Hebra muestra la hoja de
permisos (capacidades y hosts) y el plugin queda activo con su vista en la columna lateral.

### Requirement: secretos y hosts declarados

La clave de Mistral se guarda con la capacidad `secrets` de Hebra (el llavero) y no se vuelve a
enseñar entera: solo sus cuatro últimos caracteres. Los hosts de la API van declarados en `network.hosts` del `hebra.json`, visibles al instalar. En web el `http`
va por relé y solo a hosts exactos (por eso web queda fuera del MVP).

#### Scenario: permiso de host

Dado un host no declarado, cuando el plugin intenta llamarlo, entonces se rechaza con
`host-not-declared` sin salir a la red. El único declarado es `api.eu.mistral.ai`.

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
El host aplica los permisos y los hosts de `hebra.json`, y el turno pasa por el motor y por el
`activate` reales: solo es de mentira lo que contesta Mistral. Soplo y `hebra-plugin-api` se
declaran por ahora como dependencias `file:` de la máquina de David (ver `docs/RELEASE.md`).

#### Scenario: test del chat

Dado el host falso, cuando se prueba un turno con una tool de edición, entonces se comprueba
cómo queda la nota sin tocar un vault real.
