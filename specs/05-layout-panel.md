# Capacidad: layout de la vista

Distribución de la vista principal del plugin.

### Requirement: spec a la izquierda, chat a la derecha plegable

La vista principal (`ui.view.main`) muestra la spec a la **izquierda** con el ancho principal
y el chat a la **derecha** en un panel de ~380–420 px **plegable**.

#### Scenario: plegar el chat

Dado el chat abierto, cuando la persona lo pliega, entonces la spec ocupa todo el ancho
disponible y el chat queda como botón para reabrirlo.

### Requirement: iPhone/iPad sin dos columnas apretadas

En iPhone y iPad no hay dos columnas lado a lado: la spec va primero y el chat se abre como
hoja o pestaña.

#### Scenario: iPhone

Dado la vista en iPhone, cuando la persona quiere hablar con el chat, entonces este se abre
como hoja sobre la spec, sin comprimir el documento.

### Requirement: detalles de interface cuidables

Foco visible, hit area de 44 px en táctil, números tabulares en cifras que cambian, tema
claro y oscuro del sistema, y animaciones interruptibles y discretas (nada de motion como
único feedback).

#### Scenario: teclado y táctil

Dado un control pequeño en iPad, cuando se usa con el dedo, entonces su área de pulsación es
de al menos 44×44 px y el foco se ve al navegar con teclado en Mac.
