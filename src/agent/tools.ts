/**
 * Tools del chat para las specs (ESP-4). Catálogo cerrado del MVP:
 * leer spec activa, leer nota enlazada, crear spec y reescribir sección.
 *
 * Contexto acotado (spec 01): el agente solo lee la spec activa y las notas que esta
 * enlaza con `hebra://note/<uuid>`; cualquier otra petición devuelve `unresolved`.
 *
 * Las tools de escritura devuelven `ChatToolOutcome`: `prepared` si escribieron,
 * `unresolved` si no escribieron nada (conflicto, nota protegida, no enlazada…) con el
 * motivo y el diff para que el modelo se lo transmita a la persona.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { ConversationTool } from '@fodaveg/soplo/chat';
import {
  createSpec,
  extractLinkedNoteIds,
  readSpec,
  saveSection,
  type SpecSession
} from '../specs/store';

const MAX_LINKED_BODY_CHARS = 8000;

function str(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

export function createSpecTools(api: HebraPluginApi, session: SpecSession): ConversationTool[] {
  return [
    {
      def: {
        name: 'leer_spec_activa',
        description:
          'Lee el cuerpo completo de la spec activa (la que se está construyendo con la persona). Úsala antes de proponer cambios.',
        parameters: { type: 'object', properties: {} }
      },
      async run() {
        if (!session.activeId) {
          return {
            status: 'unresolved',
            output: 'No hay spec activa. Crea una con crear_spec o pide a la persona que seleccione una.'
          };
        }
        const result = await readSpec(api, session, session.activeId);
        if (result.kind !== 'ok') {
          return { status: 'unresolved', output: `No se puede leer la spec activa (${result.kind}).` };
        }
        return { status: 'read', output: result.note.body ?? '' };
      }
    },
    {
      def: {
        name: 'leer_nota_enlazada',
        description:
          'Lee una nota enlazada desde la spec activa (solo ids hebra://note/<uuid> que aparezcan en su cuerpo). Si pides una no enlazada, se rechaza.',
        parameters: {
          type: 'object',
          properties: { id: { type: 'string', description: 'Uuid de la nota enlazada' } },
          required: ['id']
        }
      },
      async run(input) {
        const id = str(input, 'id');
        if (!id) return { status: 'unresolved', output: 'Falta el id de la nota.' };
        const active = session.activeId ? await readSpec(api, session, session.activeId) : null;
        const linked =
          active?.kind === 'ok' ? extractLinkedNoteIds(active.note.body ?? '') : [];
        if (!linked.includes(id)) {
          return {
            status: 'unresolved',
            output: 'Esa nota no está enlazada desde la spec activa; en el MVP no puedo leerla.'
          };
        }
        const result = await readSpec(api, session, id);
        if (result.kind !== 'ok') {
          return { status: 'unresolved', output: `No se puede leer la nota (${result.kind}).` };
        }
        const body = result.note.body ?? '';
        return {
          status: 'read',
          output: body.slice(0, MAX_LINKED_BODY_CHARS)
        };
      }
    },
    {
      def: {
        name: 'crear_spec',
        description:
          'Crea una spec nueva en la carpeta especificaciones con su frontmatter y las secciones base (Producto, Técnico, Decisiones) y la deja como spec activa.',
        parameters: {
          type: 'object',
          properties: {
            titulo: { type: 'string', description: 'Título de la spec' },
            resumen: { type: 'string', description: 'Resumen breve opcional' }
          },
          required: ['titulo']
        }
      },
      async run(input) {
        const titulo = str(input, 'titulo');
        if (!titulo) return { status: 'unresolved', output: 'Falta el título de la spec.' };
        const note = await createSpec(api, session, titulo, str(input, 'resumen') ?? '');
        return {
          status: 'prepared',
          output: `Spec creada «${note.title}» (id ${note.id}) y seleccionada como activa.`
        };
      }
    },
    {
      def: {
        name: 'reescribir_seccion',
        description:
          'Reescribe una sección de la spec activa (Producto, Técnico, Decisiones u otra por su encabezado). Si la nota se editó fuera del chat desde tu última lectura, NO escribe: devuelve el diff para avisar a la persona.',
        parameters: {
          type: 'object',
          properties: {
            seccion: { type: 'string', description: 'Título del encabezado de la sección' },
            contenido: { type: 'string', description: 'Contenido Markdown nuevo de la sección' }
          },
          required: ['seccion', 'contenido']
        }
      },
      async run(input) {
        const seccion = str(input, 'seccion');
        const contenido = str(input, 'contenido');
        if (!seccion || !contenido) {
          return { status: 'unresolved', output: 'Faltan la sección o el contenido.' };
        }
        if (!session.activeId) {
          return { status: 'unresolved', output: 'No hay spec activa sobre la que escribir.' };
        }
        const result = await saveSection(api, session, session.activeId, seccion, contenido);
        switch (result.kind) {
          case 'saved':
            return {
              status: 'prepared',
              output: result.found
                ? `Sección «${seccion}» actualizada en la spec activa.`
                : `La sección «${seccion}» no existía; la he añadido al final de la spec activa.`
            };
          case 'stale':
            return {
              status: 'unresolved',
              output: `La nota se editó fuera del chat desde mi última lectura. NO he escrito nada. Diff de lo que cambió fuera:\n${result.diff}\nPregunta a la persona cómo proceder (mantener lo manual, que relea y reintente, o fusionar a mano).`
            };
          case 'conflict':
            return {
              status: 'unresolved',
              output: `El guardado chocó con un cambio concurrente; Hebra guardó una copia de conflicto. NO he sobrescrito nada. Diff intentado:\n${result.diff}`
            };
          case 'locked':
            return {
              status: 'unresolved',
              output: 'La spec está protegida (nota bloqueada) y no se puede modificar.'
            };
          case 'missing':
            return { status: 'unresolved', output: 'La spec activa ya no existe.' };
        }
      }
    }
  ];
}
