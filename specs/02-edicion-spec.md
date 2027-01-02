# Capacidad: edición de la spec

Cómo el chat crea y actualiza la nota de la spec en Hebra sin romper el trabajo manual.

### Requirement: crear y actualizar con `vault.write`

El chat crea specs nuevas en la carpeta `especificaciones` del proyecto de la nota abierta (la
más cercana subiendo por sus carpetas) y actualiza secciones de las existentes mediante la
capacidad `vault.write` de la API 2.x.

#### Scenario: crear spec

Dado el comando «nueva spec», cuando se ejecuta, entonces se crea la nota en la
`especificaciones` del proyecto, con su frontmatter y secciones base, y se abre en el editor.

#### Scenario: no se sabe de qué proyecto es

Dado que no hay nota abierta, o su proyecto no tiene carpeta `especificaciones`, cuando se va
a crear una spec, entonces se pregunta a la persona en cuál va (con la ruta de cada una) o si
se crea. Si cancela, no se crea nada.

### Requirement: el chat solo escribe sobre el texto que ha leído

Antes de cada escritura se compara la revisión de la nota con la última que **leyó el
modelo**. Si no la ha leído, no escribe. Lo comprueba el código, no las instrucciones del
modelo. Las lecturas que hace el plugin por su cuenta (exportar, registrar una decisión) no
cuentan como lectura del modelo. Una lectura cuenta cuando sale hacia el modelo la petición que
la lleva: si en la misma respuesta pide leer y escribir, no se escribe.

La API de Hebra no deja que un plugin cree versiones, así que esta es la protección; el
historial de la nota es el que Hebra lleva por su cuenta.

#### Scenario: escribir sin leer

Dado una spec que el chat no ha leído, cuando intenta escribir en ella, entonces la nota no
cambia y el chat tiene que leerla antes.

### Requirement: aviso antes de sobrescribir ediciones manuales

Si la persona editó la nota desde la última lectura del modelo, el chat **avisa y no
sobrescribe** sin confirmación. Hasta que ella elija, no escribe nada más en esa nota.

Registrar una decisión es distinto: añade una línea al texto de ese momento y no toca lo demás.
Después, el modelo tiene que volver a leer la nota antes de escribir en ella.

#### Scenario: edición concurrente

Dado que la persona editó una sección a mano mientras el chat preparaba un cambio, cuando el
chat va a escribir, entonces muestra el aviso con el diff y opciones: mantener lo manual,
aceptar lo del chat, o fusionar a mano. No escribe hasta que ella elija.

- **Mantener lo mío**: el cambio del chat se descarta.
- **Aceptar lo del chat**: se aplica su sección sobre el texto de ahora. Si la nota ha vuelto a
  cambiar, no se escribe y se enseña el diff nuevo.
- **Fusionar a mano**: se abre la nota y el texto del chat queda a la vista para copiarlo.

### Requirement: lo que propone el chat va marcado

Los requisitos de una sección son lo que ha dicho la persona. Los escenarios y las sugerencias del
chat se guardan detrás, antes del primer subapartado, cada uno con la marca «Propuesta sin
confirmar:», que la pone el código. Una propuesta que ya está en los requisitos sin marca se da por
confirmada y no se repite, y si además estaba marcada, se queda solo la confirmada. La nota nueva solo lleva el título y las secciones vacías.

#### Scenario: sugerencia del chat

Dado que el chat reescribe una sección y añade una sugerencia suya, cuando se guarda, entonces la
sugerencia aparece detrás de los requisitos con su marca.

#### Scenario: propuesta confirmada

Dado que el chat pasa una propuesta a los requisitos y la vuelve a mandar como sugerencia, cuando se
guarda, entonces aparece una sola vez y sin marca.

### Requirement: Decisiones solo cambia al registrar una

Ningún cambio del chat en otra sección modifica una sección `Decisiones`, tampoco a través de un
subapartado suyo o del título de la nota, ni al aceptar un conflicto. Lo comprueba el código.

#### Scenario: reescribir Decisiones

Dado una spec con decisiones, cuando el chat intenta reescribir esa sección o poner en ella un
diagrama, entonces la nota no cambia y el chat recibe que solo cambia registrando una decisión.

#### Scenario: aceptar un cambio que ahora tocaría Decisiones

Dado un conflicto pendiente y una nota que ha cambiado, cuando la persona acepta lo del chat y eso
cambiaría `Decisiones`, entonces se queda el texto de la nota, el cambio se descarta y ella lee por qué.

### Requirement: una sección no se parte

Los encabezados que traiga el contenido nuevo de una sección quedan por debajo del encabezado de
la sección.

#### Scenario: reescribir con subapartados

Dado un contenido con encabezados del mismo nivel que la sección, cuando el chat la reescribe dos
veces, entonces la nota no repite ningún apartado.

### Requirement: notas protegidas intactas

Las notas protegidas por Hebra (`note-locked`) no se modifican; el chat lo informa.

#### Scenario: nota protegida

Dado una spec marcada como protegida, cuando el chat intenta escribir, entonces recibe
`note-locked`, no modifica nada y se lo dice a la persona.
