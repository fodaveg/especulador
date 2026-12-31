# Propuesta: MVP de especulador

## Por qué

Hacer specs hoy exige herramienta externa (ChatPRD, Notion) o notas sueltas. La persona ya
tiene sus specs y decisiones en Hebra, con Mermaid en el core y una API pública de plugins.
Especulador lleva el chat de specs **dentro de Hebra**, sin otro silo ni lock-in.

## Qué es el MVP

Un plugin 2.x de Hebra con vista de dos columnas (spec a la izquierda, chat plegable a la
derecha) cuyo chat, con motor Soplo, entrevista a la persona y actualiza la spec en la nota
con `vault.write`, con preguntas de opciones pinchables, diagramas Mermaid y exportación
manual a Markdown.

## Capacidades que crea (deltas iniciales)

- `specs/01-chat-entrevista.md`
- `specs/02-edicion-spec.md`
- `specs/03-preguntas-opciones.md`
- `specs/04-diagramas-mermaid.md`
- `specs/05-layout-panel.md`
- `specs/06-exportacion-markdown.md`
- `specs/07-arquitectura-tecnica.md`

## Qué no entra

Integraciones con Fragua/Lumbre (la idea es solo hacer la spec), streaming token a token,
colaboración multiusuario en vivo, UI extraída de Lumbre/Palique, modelo local, web,
sync automática spec↔repo.

## Impacto

- Nuevo repo `/Users/david/code/especulador` y nuevo plugin instalable por URL de GitHub.
- No toca Hebra ni Soplo: solo los consume por su API pública y por dependencia.
- Criterio de éxito: crear una spec conversando con ≥2 Mermaid y 3 decisiones pinchables, y
  editarla a mano después sin que el chat la rompa.
