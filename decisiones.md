# especulador — decisiones y huecos (31 dic 2026)

Plugin de Hebra (API 2.x) con chat que entrevista y actualiza specs en vivo.
Carpeta del proyecto: `/Users/david/code/especulador`.

## Decidido por David (31 dic 2026)

- **Layout:** sustituido el mismo día por ESP-10 (más abajo): chat en la columna lateral de
  Hebra y la spec como nota normal en el editor. Vigente en `specs/05`.
- **Integración:** plugin de Hebra contra `hebra-plugin-api` **2.x** (aislado en marco;
  plantilla en `hebra-plugin-api/template`; spec en `docs/SPEC-PLUGINS-EXTERNOS.md`).
- **La spec vive en Hebra** como nota Markdown; el plugin escribe con `vault.write`
  (notas protegidas: `note-locked`).
- **Diagramas:** Mermaid, ya en el core de Hebra; el plugin escribe bloques `mermaid`.
- **Motor del chat:** `@fodaveg/soplo` como lógica. El transporte propio a Mistral y la clave en
  `secrets` quedan sustituidos por la IA de Hebra (más abajo, ESP-16).
- **1. UI del chat:** nueva en la superficie del plugin (Soplo no tiene UI); no se extrae la
  de Lumbre/Palique en el MVP.
- **2. Privacidad:** lo que se envía al modelo pasa por Hebra y Soplo (ESP-16); el plugin no
  habla con Mistral.
- **3. Alcance:** specs de **producto Y técnicas**.
- **4. Concurrencia:** el chat detecta ediciones externas y **avisa antes de sobrescribir**
  (`specs/02`). La API no deja crear versiones: ver «Desviaciones de implementación».
- **5. Criterio MVP:** crear una spec desde cero conversando, con ≥2 Mermaid y 3 decisiones
  pinchables, y editarla a mano después sin que el chat la rompa.
- **6. Plataformas del MVP:** **macOS + iPhone/iPad primero; web después** (en web `http` va
  por un relé limitado a hosts exactos de `network.hosts`). Confirmado por David. (Lo de `http` y
  `network.hosts`, sustituido por ESP-16: el plugin ya no sale a la red.)
- **7. Usuarios:** el plugin es **para cada cuenta de usuario** (cada instalación de Hebra con
  su vault y sus specs). No hay colaboración en vivo entre usuarios en el MVP. Aclarado por
  David: no se refiere a varios usuarios en el mismo PC.
- **8. Estructura de docs:** **varios docs por capacidad**, respetando **OpenSpec**: spec por
  capacidad con `Requirement`/`Scenario` (comportamiento observable), y cada cambio con
  `proposal` + deltas + `design.md` + `tasks.md`. En Hebra: una nota por capacidad enlazadas
  desde una nota índice, con `spec-keeper` (vigente/historial). Condición de David: «mientras
  se respete OpenSpec».

## Defaults fijados por el agente (escritos en la spec, salvo objeción)

- Tools del chat cerradas en el MVP: el catálogo está en `specs/07`. «Proponer cambio» no se
  llegó a hacer: el chat escribe directamente. Si hace falta, lo decide David.
- Contexto del agente: spec activa + notas enlazadas, no todo el vault.
- El gasto lo limita el cupo de la cuenta en Soplo (ESP-16); el plugin no tiene tope propio.
- Listas de requisitos justificadas en specs: cada requisito es objeto de trabajo.
- Instalación por URL de GitHub; entrada en el catálogo `hebra-plugins` cuando esté estable.
- Tests con `createFakePluginApiV2`. Soplo y `hebra-plugin-api`, de momento, por `file:`
  (`docs/RELEASE.md`).

## Integraciones con Fragua/Lumbre: decididas (31 dic)

- David: «no creo que sea necesario. la idea es solo hacer la spec». **Fuera del MVP** y no
  se retomarán salvo que él lo pida.

## Spec definitiva escrita (31 dic)

- `specs/`: `00-vision` + capacidades 01–07 (chat, edición, preguntas, Mermaid, layout,
  exportación, arquitectura técnica), con `Requirement`/`Scenario` al estilo OpenSpec.
- `changes/mvp/`: `proposal.md`, `design.md`, `tasks.md` (T1–T9).

## Huecos técnicos abiertos (menores)

- Streaming real del chat: `http` de Hebra es request/response; sin token a token en el MVP.
  (Sustituido por ESP-16: el turno llega por `api.ai`; el chat sigue pintando por vueltas.)
- Permisos por carpeta: `vault.write` es por capacidad; verificar en §8 de
  `SPEC-PLUGINS-EXTERNOS.md` si se puede limitar a `especificaciones/`.

## Alta de proyecto (31 dic 2026)

- **Hebra/JDex:** ID **21.37 Especulador** (categoría 21 Productos de software propios). Nota
  en el JDex y carpeta creadas; descripción, «Dónde vive» y «Relacionado» rellenos.
- **Fragua:** proyecto `especulador` (prefix **ESP**, repo previsto `fodaveg/especulador`,
  realm personal, **parent hebra**), con notas del proyecto. David de Responsable.
- **Tareas del MVP creadas:** **ESP-1–ESP-9** (T1–T9 de `changes/mvp/tasks.md`), en backlog,
  con acceptance derivada de las specs y estimaciones IA/persona/conjunta (proyecto nuevo:
  estimadas sin ajustar por desviación; aiOversightPercent 10).

## Desviaciones de implementación (ESP-4, 31 dic 2026)

- **Versiones de Hebra:** la API 2.x no expone creación de versiones ("lo irreversible…,
  versiones no está" en `PluginVault`). La red de seguridad implementada es el control de
  concurrencia (`expected` revision + diff si cambió fuera) y la copia de conflicto
  automática del host (`redirected`). Si David quiere versiones explícitas, hay que pedirlas
  a la API de Hebra.
- **Índice:** no se enlaza la spec nueva desde una nota índice (no hay convención fija);
  queda en la carpeta `especificaciones` y visible en el selector del plugin.
- **Enlaces:** se resuelven `hebra://note/<uuid>` y `https://app.hebra.pro/note/<uuid>`; los
  `[[wikilinks]]` no se leen en el MVP.
- **Motor:** no se usa `streamingFromComplete` porque `MistralChat` ya implementa
  `StreamingChatModel`; la UI no pinta token a token (decisión de producto intacta).
- **Modelo por defecto:** `mistral-small-2603`, que se cambia en los ajustes (2 ene 2027; antes
  era `mistral-small-latest`, sin precio en Soplo, y el tope rechazaba todos los mensajes).

## ESP-5 (31 dic 2026)

- **Preguntas con opciones:** tool `preguntar_con_opciones` (2–4 opciones, `recommended`
  por posición desde 1); la pregunta llega a la pantalla como un suceso con sus datos
  (`PersonEvent`), no como texto que haya que volver a leer; su status `prepared` cierra el turno a propósito (pausa hasta respuesta).
  Texto libre siempre disponible con el input del chat.
- **Registro determinista:** al pinchar una opción, la UI añade la decisión a `Decisiones`
  (fecha, pregunta, opción) con `appendDecision`; el modelo NO la duplica (prompt).
  `registrar_decision` queda para decisiones en texto libre.
- **Cambio sobre ESP-4:** `crear_spec` y `reescribir_seccion` pasan de `prepared` a `read`
  para poder encadenar varias escrituras en un mismo turno (antes cerraban el turno si
  eran las únicas tools de la vuelta).

## ESP-7 (31 dic 2026)

- **Exportación manual:** botón «Exportar .md» (spec completa) y tool `exportar_spec`
  (completa / producto / tecnica) para secciones a petició de la persona en el chat.
  El `.md` se guarda en los archivos de Hebra (carpeta especificaciones) con
  `blobPut` + `fileCreate`; el SHA-256 lo calcula el host. Frontmatter con title,
  type, state: vigente, exported y source (hebra://note/<id>). Sin sync automática.

## ESP-6 (31 dic 2026)

- **Mermaid real:** dependencia `mermaid@11` para validar con `mermaid.parse` antes de
  insertar (tool `insertar_mermaid`, con `reemplaza` para actualizar el primer bloque de
  la sección) y renderizar a SVG en el panel de lectura (`securityLevel: 'strict'`).
- **Limitación conocida:** el bundle pasa a ~7,4 MB por llevar mermaid entero. A optimizar
  post-MVP (carga perezosa por chunks) si molesta en instalación o arranque.

## ESP-8 (31 dic 2026)

- **Tests (entonces):** 28 tests con `node --test` sobre `createFakePluginApiV2`
  (`hebra-plugin-api/v2/testing`): store (concurrencia stale/locked/redirected con
  `host.touchNote` y stubs), tools (incl. opciones y enlaces con UUIDs), exportación
  (stub de blobPut/fileCreate, que el host falso no implementa), ChatSession con modelo
  guionizado (historial, specTouched, reintento sin duplicar) y hebra-fetch (hosts
  declarados, abort). `npm test` compila con esbuild a `dist-test/` y ejecuta.
- **Limitaciones de los tests:** el fake v2 no ofrece superficies (ui.registerView) ni
  blobPut/fileCreate; el montaje de la vista se verificó en Chromium real y queda QA
  manual en Hebra. `insertar_mermaid` se verificó en Chromium (mermaid needs DOM), no en Node.
- **Pendiente de David (QA manual):** instalar el plugin en Hebra real y recorrer Mac e
  iPhone (no hay autoridad para instalar en su Hebra desde aquí).
- mermaid pasa a import perezoso (no carga al arrancar ni en tests que no lo usan).

## ESP-9 (31 dic 2026)

- **Empaquetado:** `npm run package` (scripts/package.mjs) genera `dist-release/` con
  hebra.json (SHA-256 reales en `files`, `shared: {}`), hebra-main.mjs y
  hebra-styles.css, y verifica que los SHAs coinciden con los bytes. Formato de assets
  sueltos de release, como jdex-manager.
- **Hallazgo:** `@fodaveg/soplo` NO existe en GitHub (vive en git.dualhand.com);
  hebra-plugin-api sí es público. Las deps `file:` se mantienen: el instalable no las
  necesita (bundle autocontenido). Repo público construible: decisión pendiente de David.
- **No publicado:** crear repo, tag, release, firma minisig (clave privada de David) y
  PR al catálogo requieren su autorización. Proceso en docs/RELEASE.md; entrada de
  catálogo preparada en docs/catalog-entry.json.

## ESP-10 — rediseño de superficie tras QA real (31 dic 2026)

- **Fallo:** la vista `placement:'main'` monta el contenido solo en la columna del
  editor y deja la lista de secciones en la 2; el layout de dos columnas quedó roto
  (breakpoint de 864px siempre en modo «narrow»). Causa: se verificó con HTML a
  1440px que no representa al host real y no se contrastó el layout con David antes
  de implementar (las specs escritas no recogían su especificación).
- **Decisión de David:** chat en la sidebar derecha que ya existe (`placement:
  'column'`, patrón jdex-manager) y la spec como nota normal en el editor.
- **Cambios:** vista main eliminada; `especulador-chat` en column con toolbar
  (selector de spec, + nueva, ↓ exportar) y chat; `workspace` añadida a capabilities;
  nueva spec se abre con `workspace.openNote`; la spec activa sigue a la nota activa
  del editor cuando está en `especificaciones` (resolveActiveSpecId); el render
  Markdown y el render Mermaid salen del plugin (los hace el core en la nota); la
  validación Mermaid se mantiene para la tool. specs/05 reescrita.
- **UI:** variables de rol nativas de Hebra (--paper/--ink/--muted/--accent/--line/
  --space-*/--radius-control/--type-ui-*) en lugar de Canvas/CanvasText genéricos.

## ESP-11 — pulido de UI con gradientdeck + make-interfaces-feel-better (31 dic 2026)

- Modo Operate sobre el design system de Hebra (Extend): se heredan tokens, no se
  inventa dirección. Firma del producto: la spec activa visible y «Escribiendo en…».
- Iconos Unicode («+», «↓», «✓», «⚠») sustituidos por SVG inline de Lucide con
  currentColor; el estado de las tools va por borde de color + texto (el texto ya
  dice qué pasó; el color no es el único canal).
- Hit areas de toolbar a 40px (44px con pointer:coarse); scale(0.96) on press;
  transiciones por propiedad (nunca `all`); antialiased; text-wrap: pretty.
- Verificado con capturas Chromium a 380px en tema claro y oscuro.

## ESP-13 — altura y radios del panel de columna (31 dic 2026)

- **Causa (verificada en el host):** las vistas `column` se montan con fit 'auto'
  (hebra-plugin-api/src/v2/host-dispatch.ts): el iframe se dimensiona AL CONTENIDO.
  fit 'fill' solo existe para placement 'home'. No hay API para pedir fill en column
  ni para leer la altura del inspector desde el frame aislado. height:100% no
  resolvía y el panel se encogía arriba; el bloque exterior iba sin radios.
- **Arreglo:** root con altura de trabajo explícita (780px), mensajes con scroll
  interno e input siempre abajo del panel; border-radius var(--radius-ui) +
  overflow hidden para las esquinas. Verificado con capturas (input abajo y radios
  con fondo contrastado). Altura 100% real del inspector requeriría que Hebra
  ofrezca fit 'fill' para columnas (cambio en Hebra, no en el plugin).

## ESP-14 — fit 'fill' real: cambio en Hebra (API 2.6.0) + plugin adaptativo (31 dic 2026)

- **Decisión de David:** «cambialo» sobre la oferta de cambiar Hebra para ofrecer
  fit 'fill' en columnas (la altura 100% real no era posible solo en el plugin).
- **Hebra (rama vibe/esp14-fit-fill, commit 870465859):** campo opcional `fit` en
  PluginViewDefinition ('auto' por defecto, 'fill' opt-in, solo column/dialog).
  Cadena: tipo → wire (protocol.ts) → validación y envío (frame-api.ts) → espec de
  superficie y propagación al registro (host-dispatch.ts) → RegisteredModuleView.fit
  (host-ui.ts) → ContextModuleTab.fit (LibraryApp) → data-fit + CSS en
  LibraryContextPanel (tabpanel height:100%, module-el flex:1; la cadena de alturas
  es definida: .lv1-context 100% → cuerpo flex:1 → tabpanel → el → marco 100%).
  En el diálogo (ModuleViewSlot) la altura ya era definida (grid 1fr): sin CSS nuevo.
  Versión 2.5.1 → 2.6.0 (version.ts, PLUGIN_API_VERSION, package.json,
  plugins-origins-config.mjs, boot.js regenerado). Test nuevo frame-view-fit.test.ts
  (3 casos end-to-end con frame-api + dispatcher + registro reales); 1840 tests en
  verde y svelte-check limpio. API 2.6.0 publicada al repo público con
  plugin-api-publish.mjs (rama vibe/api-2.6.0, commit 79e84c1).
- **Plugin (0.1.5):** adaptativo en runtime con apiVersionAtLeast(api.apiVersion, 2, 6)
  (src/version.ts, con test): anfitrión >= 2.6.0 → registerView con fit 'fill' y root
  con clase esp-fill (height:100%); anfitrión anterior → no se pide fill y el root
  cae a la altura de trabajo de ESP-13 (780px). Así la 0.1.5 no queda rota en una
  Hebra vieja ni exige versión mínima en el manifiesto.
- **Lección ESP-13 (aprender de ella):** el apaño de 780px fijos se verificó solo
  contra un preview estático y en ventanas bajas recortaba el input (QA real de
  David). Desde entonces: verificar la cadena CSS completa a alturas corta y larga,
  no solo el componente aislado.

## Repaso de la 0.1.7 (2 ene 2027)

El chat no había contestado nunca: el manifiesto declaraba `api.mistral.ai`, Soplo llama a
`api.eu.mistral.ai`, y el modelo por defecto no tenía precio. Los tests pasaban porque ninguno
cruzaba el motor con el manifiesto. Decidido:

- **Servidor:** el europeo, y es el único host declarado.
- **Modelo por defecto:** `mistral-small-2603`. En los ajustes salen solo los modelos de chat de
  Mistral servidos en Europa y con precio en Soplo: sin precio no hay tope.
- **Ajustes:** clave (al llavero, nunca entera en pantalla), modelo y tope, con lo gastado hoy.
  Valen desde el siguiente mensaje, sin recargar.
- **Tope:** pasa de ser por sesión, en memoria, a ser por día (UTC), por dispositivo y guardado:
  recargar Hebra lo ponía a cero. El total de cada dispositivo va en `storage.settings` porque
  `storage.device` no sirve solo: cada ventana lee la copia de cuando arrancó y no ve lo que
  gasta la otra. En `storage.device` va una segunda copia, por si los ajustes que llegan de otro
  dispositivo pisan el total; vale la más alta.
- **Concurrencia:** la revisión que cuenta es la que leyó el MODELO. Antes valía la última que
  había leído el plugin, así que exportar o pinchar una opción daba por vista una edición de la
  persona y el siguiente cambio la pisaba. El turno queda atado a la spec con la que empezó.
  Y la ha leído cuando sale la petición que lleva el texto, no al ejecutar la herramienta: Soplo
  pide `parallel_tool_calls`, y leer y reescribir en la misma respuesta escribía a ciegas.
- **Conflicto:** las tres salidas de `specs/02`; mientras no elija, el chat no escribe ahí.
- **Carpeta:** la `especificaciones` del proyecto de la nota abierta; si no se sabe, se pregunta.
  Antes se cogía la primera con ese nombre.
- **Permisos:** fuera `editor` y `background`, que no se usaban.
- **Tests:** un turno completo pasa por `activate`, el motor y el tope reales sobre el host falso
  oficial, con los permisos y los hosts de `hebra.json` (`test/turn.test.ts`).

Pendiente de David: si un diagrama (o cualquier cambio) se propone antes de escribirlo
(`specs/04` dice «la persona lo acepta»; hoy se escribe directamente).

## ESP-16 — la IA la da Hebra (0.2.0, 2 ene 2027)

- **Decisión de David:** Soplo es la IA de toda la suite. El plugin pide cada turno a Hebra
  (`api.ai`, API 2.7.0) y Hebra, con la persona con sesión iniciada, lo resuelve con Soplo.
  Sustituye a los ajustes, el host europeo, el modelo por defecto y el tope de la 0.1.8.
- **Fuera:** clave, `secrets`, `http`, `network.hosts`, selector de modelo, tope de gasto y el
  panel de ajustes, que se quedaba vacío.
- **Tarea y prompt:** `spec-interview` de Soplo. El plugin solo añade sus hechos: quién es, sus
  herramientas, la spec activa, las opciones pinchables y la exportación manual.
- **`noteIds`:** las notas cuyo contenido está en la conversación, también las de turnos
  anteriores. Hebra solo comprueba las declaradas. La lista solo crece hasta «Conversación nueva»:
  un turno que se sigue enviando puede resumir lo leído en otro ya recortado.
- **Conversación nueva:** un botón de la barra borra el historial, lo leído y los conflictos sin
  resolver. Es una de las salidas cuando una nota ya leída pasa a estar excluida (`note_excluded`);
  la otra es sacarla de ahí y pulsar «Reintentar».
- **Historial:** cada turno se cierra con un mensaje del asistente, así el modelo sabe después qué
  preguntó o hizo y no queda el de la persona tras el resultado de una herramienta
  (`mistral-small-2603` lo aceptaba el 2 ene 2027; el cierre se mantiene por otras plantillas). Se
  recorta por turnos enteros a 256 KiB, medidos en bytes, y 256 mensajes. Si un turno falla, el siguiente sabe lo que sí quedó guardado.
- **Escritura repetida:** los encabezados del contenido de una sección se bajan por debajo del
  suyo (uno igual o superior la partía y cada reescritura duplicaba), y registrar otra vez la
  última respuesta de una pregunta no añade línea (un turno que se repite la volvía a registrar).
- **Datos antiguos:** modelo, tope y gasto se borran al arrancar. La clave queda en el llavero del
  dispositivo: borrarla exigiría seguir pidiendo `secrets`.

- **Versión y permiso:** `apiVersion` `^2.7.0` y `ai` obligatoria: una Hebra anterior se queda en
  la 0.1.8 y nadie acepta el permiso sin ver su texto. Con eso sobra la adaptación a Hebra
  anterior a la 2.6 (altura fija del panel).
- **Notas que Hebra no deja leer** (protegidas, excluidas de la IA o en la papelera): llegan sin
  texto. La persona ve cuál es y qué puede hacer; al modelo no le llega ni su título, y las demás
  notas siguen sirviendo.

## ESP-17 — la spec recoge lo que ha dicho la persona (2 ene 2027)

- **Propuestas aparte:** `reescribir_seccion` separa los requisitos (`contenido`) de lo que pone el
  modelo (`escenarios` y `sugerencias`), y el código marca lo segundo. Medido con
  `mistral-small-2603`: pedirle que marcara él lo suyo, o que citara antes lo dicho, no bastaba.
- **Reparto:** qué es un requisito y qué una propuesta lo dicen las instrucciones de Soplo (6.9.1), y
  los parámetros de la herramienta lo repiten en corto. Medido: con la definición solo en Soplo casi
  dejaba de proponer escenarios.
- **Decisiones:** se comparan todas las secciones con ese título antes y después del cambio, no el
  encabezado pedido, porque también se llega a ellas por un subapartado o por el título de la nota. La
  guarda viaja con el cambio: se aplica igual al aceptar un conflicto.
- **Propuestas:** se comparan líneas enteras, sin viñeta, negrita, marca ni punto final. La que ya está
  sin marca se da por confirmada.
- **Sección sin requisitos:** `reescribir_seccion` acepta `contenido` vacío si trae escenarios o
  sugerencias, y los añade a lo que la sección diga al guardar. Antes lo rechazaba y el modelo
  reintentaba pasando sus sugerencias a requisitos, ya sin marca (2 de 18 conversaciones).
- **Texto de `contenido`:** se queda la versión que nombra las propuestas confirmadas, también un
  escenario. La base con la que se eligió sobre la más corta no se sostiene. La combinación final
  (f5b2da2 con Soplo 6.9.1) se midió con 23 conversaciones por modelo. Small 4: 3 con inventos sin
  marcar, recoge todos los datos en 8 de 20 y conserva las pendientes en 1 de 3. Large 4 razonando
  poco: 1 de 23, 20 de 20 y 3 de 3, a 2,3 veces el coste por conversación. El cambio de modelo está
  pendiente de David.
- **`crear_spec` no lleva resumen:** era una vía de texto del modelo sin marcar.
- **Opción pinchada:** la registra el plugin y el modelo volvía a llamar a `registrar_decision`. En
  ese turno la herramienta contesta lo ya registrado, sin comparar textos.
- **Una conversación por spec:** el historial, las notas declaradas y los avisos van por spec
  (`agent/threads.ts`), y al cambiar hay que releer. Con un historial único, en el repaso con Mistral
  el modelo llevó requisitos de una spec a otra y borró uno («App para móviles Android.»).
