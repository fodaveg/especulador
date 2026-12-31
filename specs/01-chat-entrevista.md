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
lee; si pide una nota no enlazada, no accede a ella en el MVP.

### Requirement: motor Soplo con transporte de Hebra

El motor es `@fodaveg/soplo` con su transporte inyectable (`options.fetch`) envolviendo
`api.http.request`. Sin streaming en el MVP: se usa `streamingFromComplete` y el texto
llega completo con el mismo contrato de eventos.

#### Scenario: respuesta sin streaming

Dado un modelo que solo completa, cuando el chat responde, entonces la UI recibe los eventos
con el texto completo y lo pinta igual que si viniera de un stream.

### Requirement: coste acotado y errores visibles

Existe un tope de gasto configurable (Soplo ya trae `spend-cap`/`usage-meter`). Los fallos de
red o de modelo se muestran con opción de reintento y no borran lo ya escrito.

#### Scenario: fallo de red

Dado un fallo de red a mitad de entrevista, cuando ocurre, entonces se muestra el error con
reintento y lo escrito hasta ese momento se conserva.
