# Capacidad: layout de la vista

**Vigente desde ESP-10 (31 dic 2026, decisión de David tras QA real).** Sustituye al
layout anterior de «spec y chat dentro de una vista main del plugin», que no seguía la
especificación de David y rompía la experiencia de Hebra.

Distribución real de especulador en Hebra:

### Requirement: el chat vive en la sidebar derecha de Hebra

El chat se registra con `placement: 'column'` (la columna lateral que ya existe en
Hebra, el mismo patrón que jdex-manager). No hay vista `main` propia ni panel de spec
dentro del plugin.

#### Scenario: abrir el chat

Dado Hebra abierto, cuando David activa la vista «Especulador» de la columna lateral,
entonces ve la barra de spec activa y el chat, con los estilos nativos de Hebra.

### Requirement: la spec es una nota normal en el editor

La spec vive como nota Markdown en la carpeta `especificaciones` y se abre en el
editor con `workspace.openNote`. El chat la actualiza con `vault.write`; Hebra la
repinta sola cuando el editor está ocioso (`reloadIfIdle`) y no la pisa si David la
está editando a mano (el control de concurrencia avisa con diff).

#### Scenario: spec en vivo

Dado una spec abierta en el editor, cuando el chat escribe una sección, entonces la
nota se actualiza en el editor sin que David tenga que recargar.

### Requirement: la spec activa sigue a la nota abierta

Cuando la nota activa del editor está en `especificaciones`, esa es la spec activa
del chat (`workspace.onActiveNoteChange`), sea del proyecto que sea. Si David abre otra cosa, se
mantiene la última spec activa para no perder el hilo. Sin ninguna abierta, la barra no elige
una por él. La barra lista todas las specs del proyecto de la nota abierta.

#### Scenario: cambiar de nota

Dado una spec activa, cuando David abre otra spec de la carpeta en el editor, entonces
el chat pasa a trabajar sobre esa spec.

### Requirement: detalles de interface cuidables

Foco visible, hit area de 44 px en táctil, números tabulares en cifras que cambian,
tema claro y oscuro del sistema (variables de rol de Hebra: `--paper`, `--ink`,
`--muted`, `--accent`, `--line`, `--space-*`, `--radius-*`, `--type-ui-*`), y
animaciones interruptibles y discretas.

#### Scenario: teclado y táctil

Dado un control pequeño en iPad, cuando se usa con el dedo, entonces su área de
pulsación es de al menos 44×44 px y el foco se ve al navegar con teclado en Mac.

### Requirement: el panel ocupa todo el alto del inspector (ESP-14, API 2.6.0)

La vista se registra con `fit: 'fill'` cuando el anfitrión implementa la API 2.6.0
(`src/ui/panel-size.ts`), y el root mide el 100%: el marco ocupa todo el alto del hueco, los mensajes scrollean
dentro y el input queda siempre abajo. Con un anfitrión anterior no se pide `fit`
y el root cae a la altura de trabajo de ESP-13 (780px), para no romperse.

En un teléfono el panel es una hoja que mide lo que su contenido, así que `fill` no tiene alto
que llenar: el chat se quedaba en una línea. Ahí el panel mide el 60% del alto de la pantalla.

#### Scenario: iPhone

Dado un iPhone, cuando David abre la vista «Especulador», entonces ve varios mensajes y el campo
de texto entero sin ampliar la vista.

### Requirement: cerrar el panel no pierde la conversación

El panel es uno para toda la sesión. Cerrarlo no corta un turno, y al volver a abrirlo siguen los
mensajes y todos sus botones responden.

#### Scenario: volver a abrir el chat

Dado un chat con mensajes, cuando se cierra el panel y se vuelve a abrir, entonces se ve la misma
conversación y se puede enviar otro mensaje.

#### Scenario: Hebra con API 2.6.0 o superior

Dado un Hebra que implementa fit 'fill' en columnas, cuando David abre la vista
«Especulador», entonces el panel llena la pestaña del inspector a cualquier altura
de ventana, sin recortar el input ni dejar huecos.

#### Scenario: Hebra anterior a la API 2.6.0

Dado un Hebra sin fit 'fill' en columnas, cuando David abre la vista «Especulador»,
entonces el panel se ve como en la 0.1.4 (altura de trabajo de 780px), sin romperse.
