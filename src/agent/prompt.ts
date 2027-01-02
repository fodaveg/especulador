/**
 * Las instrucciones del modelo: las de la entrevista las pone Soplo y aquí solo va lo propio del
 * plugin. Lo que protege el texto de la persona no está aquí, sino en `specs/store.ts`.
 */
import { specInterviewSystemPrompt } from '@fodaveg/soplo/tasks';
import type { ReadResult } from '../specs/store';

const CONTEXT = `Eres el asistente de «Especulador», un plugin de Hebra. La spec es una nota de Hebra que la persona ve en el editor.

Tus herramientas:
- leer_spec_activa y leer_nota_enlazada leen la spec activa y las notas que esta enlaza, que son las únicas a tu alcance.
- crear_spec, reescribir_seccion, registrar_decision e insertar_mermaid escriben en la spec, sobre un texto que ya has leído. Los diagramas se guardan como código Mermaid.
- preguntar_con_opciones enseña a la persona 2-4 opciones pinchables, con respuesta libre posible, y cierra tu turno.
- exportar_spec saca la spec o una de sus partes a un fichero Markdown.

La opción que la persona pincha queda registrada sola en Decisiones; registrar_decision recoge las que toma en texto libre.
Lo que quieres cambiar en una nota que la persona ha tocado espera a que ella elija, con botones, qué texto se queda.
La exportación es manual: no hay sincronización con el repo.`;

function activeSpecFact(spec: ReadResult | null): string {
  if (spec === null) return 'No hay spec activa.';
  if (spec.kind !== 'ok') return 'La spec activa en este turno no se puede leer ni cambiar.';
  return `Spec activa en este turno: «${spec.note.title}».`;
}

/** Lo propio más la spec de este turno: la persona pudo cambiar de spec desde el anterior. */
export function systemPrompt(spec: ReadResult | null): string {
  return specInterviewSystemPrompt({ context: `${CONTEXT}\n\n${activeSpecFact(spec)}`, version: '2' });
}
