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

### Requirement: motor Soplo con transporte de Hebra

El motor es `@fodaveg/soplo` con su transporte inyectable (`options.fetch`) envolviendo
`api.http.request`. Habla con el servidor europeo de Mistral (`api.eu.mistral.ai`). El `http`
de Hebra es petición y respuesta, así que el texto no llega letra a letra: cada vuelta del
chat se pinta entera cuando termina.

#### Scenario: respuesta con varias vueltas

Dado un turno en el que el chat lee, escribe y luego contesta, cuando acaba cada paso,
entonces la persona ve qué ha hecho en una línea, nunca el cuerpo de la nota que leyó.

#### Scenario: respuesta cortada

Dado una respuesta que llega al límite de longitud, cuando termina, entonces se enseña lo
recibido y se dice que está cortada.

### Requirement: una cosa a la vez

Mientras hay un turno en marcha no se puede empezar otro: se apagan el campo, Enviar,
«Reintentar», las opciones y los botones de un conflicto. El turno queda atado a la spec y al
proyecto con los que empezó, aunque la persona abra otra nota a mitad.

#### Scenario: cambiar de nota a mitad de turno

Dado un turno en marcha sobre una spec, cuando la persona abre otra, entonces lo que escriba
ese turno va a la primera.

### Requirement: coste acotado y errores visibles

La clave, el modelo y el tope de gasto se ponen en los ajustes del plugin y valen desde el
siguiente mensaje, sin recargar Hebra. El tope es por día (hora UTC) y por dispositivo: suma
lo de todas sus ventanas y no cuenta lo de otros. Recargar no lo pone a cero, y los ajustes
enseñan lo gastado hoy. Los fallos de red o de modelo se muestran con opción de reintento y no
borran lo ya escrito.

#### Scenario: tope alcanzado

Dado un mensaje que no cabe en lo que queda del tope del día, cuando se envía, entonces no
sale nada a la red, se dice y se ofrece abrir los ajustes.

#### Scenario: registro de gasto dañado

Dado un registro del gasto de hoy que no se puede leer, cuando se envía un mensaje, entonces no
sale nada a la red, se dice, y los ajustes ofrecen «Reiniciar el gasto de hoy».

#### Scenario: falta la clave

Dado un plugin recién instalado, cuando la persona escribe, entonces el chat dice que falta la
clave y ofrece abrir los ajustes; al ponerla, «Reintentar» ya funciona.

#### Scenario: fallo de red

Dado un fallo de red a mitad de entrevista, cuando ocurre, entonces se muestra el error con
reintento y lo escrito hasta ese momento se conserva. «Reintentar» repite ese mismo turno, en
su misma spec, sin volver a registrar la decisión que lo originó.
