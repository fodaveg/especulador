# Capacidad: exportación a Markdown

Sacar la spec (o sus secciones técnicas) de Hebra para que viva con el código.

### Requirement: exportación manual a Markdown

La persona puede exportar la spec completa o una sección a un fichero Markdown con
frontmatter (título, capacidad, estado vigente/historial, fecha). Los diagramas van como
código Mermaid, no como imagen.

#### Scenario: exportar sección técnica

Dado una spec con sección técnica, cuando la persona exporta esa sección, entonces se genera
un `.md` con su frontmatter y su contenido, listo para copiar al repo del proyecto.

### Requirement: sin sincronización automática en el MVP

La exportación es manual e iniciada por la persona. No hay sync automática spec↔repo ni
OpenSpec completo en el MVP (queda como opción posterior).

#### Scenario: no hay sync

Dado una spec exportada, cuando la spec cambia en Hebra, entonces el fichero exportado no se
modifica solo: la persona decide volver a exportar.
