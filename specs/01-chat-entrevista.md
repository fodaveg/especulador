# Capacidad: chat de entrevista

El chat que conversa con la persona para construir y mantener la spec.

### Requirement: entrevista para construir la spec

El chat hace preguntas abiertas y con opciones para levantar la spec, y actualiza las
secciones a medida que responde la persona.

#### Scenario: spec desde cero

Dado una spec vacía, cuando la persona responde a las preguntas del chat, entonces el chat
va completando las secciones de producto y técnicas de la spec.

### Requirement: contexto acotado

El agente solo lee la spec activa y las notas que esta enlaza. No lee todo el vault.

#### Scenario: nota enlazada

Dado una spec que enlaza a una nota de decisiones, cuando el chat la necesita, entonces la
lee; si pide una nota no enlazada, no accede a ella en el MVP. Valen los enlaces
`hebra://note/<uuid>` y `https://app.hebra.pro/note/<uuid>`.

#### Scenario: nota enlazada larga

Dado una nota enlazada de más de 8.000 caracteres, cuando el chat la lee, entonces recibe el
principio y el aviso de cuánto le falta, para que no dé por sabido el resto.

### Requirement: una conversación por spec

Lo que va al modelo en un turno es solo lo hablado sobre la spec de ese turno: su historial, las
notas que declara y sus avisos pendientes. Lo hablado sin spec va aparte. La persona sigue viendo en
pantalla todo lo hablado.

#### Scenario: cambiar de spec y volver

Dado una conversación sobre una spec, cuando la persona pasa a otra y escribe, entonces la petición
no lleva nada de la primera y se lee «Ahora hablamos de «<título>». No tengo en cuenta lo hablado de
otras specs.»; cuando vuelve, la conversación sigue donde estaba y el chat lee la spec otra vez antes
de escribir en ella.

#### Scenario: spec creada por el chat

Dado un turno en el que el chat crea una spec, cuando la crea, entonces se queda con ese intercambio
y, si se venía hablando sin spec, también con lo hablado; de otra spec no se lleva nada anterior. No
sale la línea de cambio de spec.

#### Scenario: reintentar o pinchar una opción antigua

Dado una pregunta o un fallo de una spec, cuando la persona pincha la opción o «Reintentar» con otra
spec activa, entonces se usa la conversación de la spec de ese turno.

### Requirement: la IA la da Hebra

El motor es `@fodaveg/soplo`, y cada vuelta se pide a Hebra (`api.ai`, tarea `spec-interview`),
que con la cuenta de la persona la resuelve con Soplo. El plugin no tiene clave, no elige modelo
y no habla con ningún servidor. Con cada petición declara las notas cuyo contenido va en ella,
también las leídas en turnos anteriores. Cada vuelta del chat se pinta entera cuando termina.

#### Scenario: nota que Hebra no deja leer

Dado una spec o una nota enlazada protegida, excluida de la IA o en la papelera, cuando la
persona la abre o el chat la necesita, entonces se dice qué nota es y qué puede hacer, nada de
ella (tampoco su título) llega a la IA y las demás notas siguen sirviendo.

#### Scenario: respuesta con varias vueltas

Dado un turno en el que el chat lee, escribe y luego contesta, cuando acaba cada paso,
entonces la persona ve qué ha hecho en una línea, nunca el cuerpo de la nota que leyó.

#### Scenario: respuesta cortada

Dado una respuesta que llega al límite de longitud, cuando termina, entonces se enseña lo
recibido y se dice que está cortada.

#### Scenario: demasiadas vueltas

Dado un turno que agota sus vueltas, cuando se para, entonces se dice que se ha parado sin
terminar, no que la respuesta fuera larga.

### Requirement: una cosa a la vez

Mientras hay un turno en marcha no se puede empezar otro: se apagan el campo, Enviar,
«Reintentar», las opciones y los botones de un conflicto. El turno queda atado a la spec y al
proyecto con los que empezó, aunque la persona abra otra nota a mitad.

#### Scenario: cambiar de nota a mitad de turno

Dado un turno en marcha sobre una spec, cuando la persona abre otra, entonces lo que escriba
ese turno va a la primera.

### Requirement: coste acotado y errores visibles

El plugin no tiene ajustes. El cupo, el modelo y quién puede usar la IA los decide Hebra con la
cuenta de la persona. Los fallos se muestran en castellano y no borran lo ya escrito. Llevan
«Reintentar» los que repitiendo pueden salir bien.

#### Scenario: la IA no está disponible para esta persona

Dado que no hay cuenta conectada, que la IA está apagada en la organización, que el cupo de hoy
está agotado o que una nota de la conversación está en una carpeta excluida, cuando la persona
escribe, entonces el chat dice cuál de esas causas es y, con el cupo, cuándo se renueva si Hebra
lo sabe. De una nota que no se puede enviar dice cuál es y qué hacer, y deja reintentar.

#### Scenario: conversación nueva

Dado una conversación empezada y ningún turno en marcha, cuando la persona pulsa «Conversación
nueva», entonces se borran los mensajes, lo leído y los cambios pendientes de decidir, y la
siguiente petición no lleva nada de lo anterior. Las notas no cambian.

#### Scenario: fallo de red

Dado un fallo de red a mitad de entrevista, cuando ocurre, entonces se muestra el error con
reintento y lo escrito hasta ese momento se conserva. «Reintentar» repite ese mismo turno, en
su misma spec, sin volver a registrar la decisión que lo originó. Lo que el turno fallido dejó
guardado se le dice a la IA, para que no lo repita.

#### Scenario: conversación larga

Dado una conversación que no cabe en una petición, cuando la persona escribe, entonces se dejan
atrás los turnos más antiguos enteros y el chat vuelve a leer la spec antes de escribir en ella.
