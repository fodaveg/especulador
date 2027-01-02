# Capacidad: diagramas Mermaid

Diagramas como código dentro de la spec, renderizados por el core de Hebra.

### Requirement: bloques Mermaid en la nota

El chat puede insertar y actualizar bloques ` ```mermaid ` dentro de la spec. Hebra los
renderiza con el Mermaid que ya trae el core.

#### Scenario: insertar diagrama

Dado una spec sin diagramas, cuando el chat propone un diagrama de flujo y la persona lo
acepta, entonces se inserta el bloque `mermaid` y se ve renderizado en la nota.

### Requirement: código, no imagen

Los diagramas se guardan como código Mermaid en la nota (no como imagen), para que entren en
el diff, en las versiones y en la exportación.

#### Scenario: versionado

Dado un diagrama insertado, cuando la persona abre el historial, entonces ve el código del
diagrama en cada versión.

### Requirement: validación antes de insertar

Si el código Mermaid no es válido, el chat lo detecta y no lo inserta: avisa y propone
corregirlo.

#### Scenario: Mermaid inválido

Dado un bloque con sintaxis incorrecta, cuando el chat lo va a insertar, entonces no lo
inserta y muestra el error con una propuesta de corrección.
