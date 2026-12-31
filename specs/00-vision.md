# especulador — Visión y alcance (MVP)

Plugin de Hebra (API 2.x) con un chat que entrevista a la persona y actualiza una spec en vivo.
La spec es el artefacto principal; el chat es la herramienta para construirla.

## Usuarios

- Cada cuenta de usuario con su propia instalación de Hebra, su vault y sus specs.
- MVP: uso personal (David). Sin colaboración en vivo entre usuarios.

## Plataformas

- MVP: **macOS + iPhone/iPad**. Web queda para después: allí `http` va por un relé limitado a
  hosts exactos de `network.hosts`.

## Criterio de éxito del MVP

Crear una spec desde cero conversando, con al menos 2 diagramas Mermaid y 3 decisiones
respondidas pinchando, y editarla a mano después sin que el chat la rompa.

## Fuera del MVP

- Integraciones con Fragua/Lumbre u otros productos: **la idea es solo hacer la spec**.
- Streaming token a token (el `http` de Hebra es request/response).
- Colaboración multiusuario en vivo; extraer la UI de Lumbre/Palique; opción local del modelo.
- Sincronización automática spec↔repo: la exportación es manual.

## Estructura de los docs (OpenSpec)

- `specs/`: una spec por capacidad, con `Requirement`/`Scenario` y solo comportamiento
  observable. Son la verdad vigente.
- `changes/<cambio>/`: `proposal.md`, deltas en `specs/`, `design.md` (lo técnico) y
  `tasks.md`. Los cambios son deltas hasta aplicarse y archivarse.
- Lo técnico de implementación vive en `design.md`, no mezclado en las specs de comportamiento.
