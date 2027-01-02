# Capacidad: preguntas con opciones pinchables

Cómo el chat pregunta y cómo queda registrada cada decisión en la spec.

### Requirement: preguntas con 2–4 opciones y respuesta libre

El chat puede formular una pregunta con 2 a 4 opciones, una marcada como `recommended`
(posición del agente, desde 1), y permitir siempre respuesta en texto libre.

#### Scenario: pinchar una opción

Dado una pregunta con opciones, cuando la persona pincha una, entonces se toma como respuesta
y el chat continúa la entrevista con ella.

#### Scenario: texto libre

Dado una pregunta con opciones, cuando la persona escribe otra cosa, entonces se toma como
respuesta libre y el chat la tiene en cuenta.

### Requirement: la decisión queda en la spec

Cada decisión respondida se registra en la sección `Decisiones` de la spec: fecha, pregunta y
opción elegida (o texto libre). Si la última respuesta apuntada a esa pregunta ya es esa, no se
añade otra línea. Una opción pinchada la registra el plugin: en ese turno el chat no puede registrar
ninguna más, aunque redacte la pregunta de otra forma.

#### Scenario: trazabilidad

Dado una decisión pinchada, cuando se guarda, entonces la spec muestra en `Decisiones` qué se
decidió y cuándo, y la sección afectada queda actualizada.
