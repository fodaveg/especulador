# Capacidad: edición de la spec

Cómo el chat crea y actualiza la nota de la spec en Hebra sin romper el trabajo manual.

### Requirement: crear y actualizar con `vault.write`

El chat crea specs nuevas en la carpeta `especificaciones` y actualiza secciones de las
existentes mediante la capacidad `vault.write` de la API 2.x.

#### Scenario: crear spec

Dado el comando «nueva spec», cuando la persona lo confirma, entonces se crea la nota en
`especificaciones` con su frontmatter y secciones base, y queda enlazada desde el índice.

### Requirement: versión antes de cada escritura del chat

Antes de cada escritura del chat se crea una versión de Hebra de la nota.

#### Scenario: deshacer

Dado un cambio del chat que no gusta, cuando la persona abre el historial de la nota,
entonces puede volver a la versión anterior a esa escritura.

### Requirement: aviso antes de sobrescribir ediciones manuales

Si la persona editó la nota fuera del chat desde la última lectura del agente
(`onActiveNoteChange` / topics), el chat **avisa y no sobrescribe** sin confirmación.

#### Scenario: edición concurrente

Dado que la persona editó una sección a mano mientras el chat preparaba un cambio, cuando el
chat va a escribir, entonces muestra el aviso con el diff y opciones: mantener lo manual,
aceptar lo del chat, o fusionar a mano. No escribe hasta que ella elija.

### Requirement: notas protegidas intactas

Las notas protegidas por Hebra (`note-locked`) no se modifican; el chat lo informa.

#### Scenario: nota protegida

Dado una spec marcada como protegida, cuando el chat intenta escribir, entonces recibe
`note-locked`, no modifica nada y se lo dice a la persona.
