/**
 * Tools del chat para las specs (ESP-4 + ESP-5). Catálogo cerrado del MVP:
 * leer spec activa, leer nota enlazada, crear spec, reescribir sección,
 * preguntar con opciones pinchables y registrar decisión.
 *
 * Contexto acotado (spec 01): el agente solo lee la spec activa y las notas que esta
 * enlaza con `hebra://note/<uuid>`; cualquier otra petición devuelve `unresolved`.
 *
 * Señales de las tools (contrato de Soplo):
 * - `read`: hizo su trabajo y el modelo PUEDE seguir en el mismo turno (escrituras
 *   normales: así se encadenan varias en una vuelta).
 * - `prepared`: cierra el turno. La usa `preguntar_con_opciones` a propósito: la
 *   conversación pausa hasta que la persona responda pinchando o con texto libre.
 * - `unresolved`: no se hizo nada (conflicto, nota protegida, no enlazada…) con el
 *   motivo y el diff para que el modelo se lo transmita a la persona.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { ChatToolOutcome, ConversationTool } from '@fodaveg/soplo/chat';
import { validateMermaid } from './mermaid';
import { exportToVaultFile, type ExportScope } from '../specs/export';
import {
  appendDecision,
  createSpec,
  extractLinkedNoteIds,
  readSpec,
  saveBody,
  saveSection,
  upsertMermaidBlock,
  type SaveResult,
  type SpecSession
} from '../specs/store';

const MAX_LINKED_BODY_CHARS = 8000;

/** Prefijo del output de `preguntar_con_opciones` que la UI reconoce para pintar botones. */
export const OPTIONS_PREFIX = 'ESP_OPTIONS ';

export interface OptionsPayload {
  pregunta: string;
  opciones: { texto: string; recommended: boolean }[];
}

/** Parsea el output de la tool de opciones; null si no trae un payload válido. */
export function parseOptionsOutput(output: string): OptionsPayload | null {
  if (!output.startsWith(OPTIONS_PREFIX)) return null;
  try {
    const raw = JSON.parse(output.slice(OPTIONS_PREFIX.length)) as Partial<OptionsPayload>;
    if (typeof raw.pregunta !== 'string' || !Array.isArray(raw.opciones)) return null;
    const opciones = raw.opciones
      .map((o) => ({
        texto: typeof o?.texto === 'string' ? o.texto : '',
        recommended: o?.recommended === true
      }))
      .filter((o) => o.texto !== '');
    if (opciones.length < 2 || opciones.length > 4) return null;
    return { pregunta: raw.pregunta, opciones };
  } catch {
    return null;
  }
}

function str(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Traduce el resultado de una escritura a la señal que lee el modelo. */
function writeOutcome(
  result: SaveResult,
  okOutput: (saved: Extract<SaveResult, { kind: 'saved' }>) => string
): ChatToolOutcome {
  switch (result.kind) {
    case 'saved':
      return { status: 'read', output: okOutput(result) };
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
          status: 'read',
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
        return writeOutcome(result, (saved) =>
          saved.found
            ? `Sección «${seccion}» actualizada en la spec activa.`
            : `La sección «${seccion}» no existía; la he añadido al final de la spec activa.`
        );
      }
    },
    {
      def: {
        name: 'preguntar_con_opciones',
        description:
          'Formula una pregunta con 2-4 opciones pinchables (una puede ir marcada como recomendada) y deja que la persona responda también en texto libre. Al llamarla TU TURNO TERMINA: no continúes hasta que la persona responda.',
        parameters: {
          type: 'object',
          properties: {
            pregunta: { type: 'string', description: 'Enunciado de la pregunta' },
            opciones: {
              type: 'array',
              items: { type: 'string' },
              minItems: 2,
              maxItems: 4,
              description: 'Entre 2 y 4 opciones'
            },
            recommended: {
              type: 'number',
              description: 'Posición (desde 1) de la opción que recomiendas; opcional'
            }
          },
          required: ['pregunta', 'opciones']
        }
      },
      async run(input) {
        const pregunta = str(input, 'pregunta');
        const raw = input['opciones'];
        const opciones = Array.isArray(raw)
          ? raw.filter((o): o is string => typeof o === 'string' && o.trim() !== '')
          : [];
        if (!pregunta || opciones.length < 2 || opciones.length > 4) {
          return {
            status: 'unresolved',
            output: 'La pregunta necesita un enunciado y entre 2 y 4 opciones.'
          };
        }
        const recommended =
          typeof input['recommended'] === 'number' ? Math.trunc(input['recommended']) : 0;
        const payload: OptionsPayload = {
          pregunta,
          opciones: opciones.map((texto, index) => ({
            texto,
            recommended: recommended === index + 1
          }))
        };
        // prepared a propósito: cierra el turno y la UI pinta los botones; la
        // conversación retoma cuando la persona pinche una opción o escriba.
        return { status: 'prepared', output: OPTIONS_PREFIX + JSON.stringify(payload) };
      }
    },
    {
      def: {
        name: 'registrar_decision',
        description:
          'Registra en la sección Decisiones de la spec activa una decisión que la persona haya tomado en TEXTO LIBRE (queda fecha, pregunta y respuesta). No la uses para opciones pinchables: esas ya se registran solas al pinchar.',
        parameters: {
          type: 'object',
          properties: {
            pregunta: { type: 'string', description: 'La pregunta que se respondió' },
            respuesta: { type: 'string', description: 'La decisión tomada, en texto libre' }
          },
          required: ['pregunta', 'respuesta']
        }
      },
      async run(input) {
        const pregunta = str(input, 'pregunta');
        const respuesta = str(input, 'respuesta');
        if (!pregunta || !respuesta) {
          return { status: 'unresolved', output: 'Faltan la pregunta o la respuesta.' };
        }
        if (!session.activeId) {
          return { status: 'unresolved', output: 'No hay spec activa donde registrar la decisión.' };
        }
        const result = await appendDecision(api, session, session.activeId, pregunta, respuesta);
        return writeOutcome(result, () => 'Decisión registrada en la sección Decisiones.');
      }
    },
    {
      def: {
        name: 'insertar_mermaid',
        description:
          'Inserta un bloque ```mermaid en una sección de la spec activa (por defecto Técnico); con reemplaza=true sustituye el primer bloque mermaid existente de la sección. El código se valida con el parser de Mermaid ANTES de insertar: si no es válido no se inserta nada y se devuelve el error para corregirlo.',
        parameters: {
          type: 'object',
          properties: {
            codigo: { type: 'string', description: 'Código Mermaid del diagrama, solo el código (sin las vallas de bloque)' },
            seccion: { type: 'string', description: 'Sección donde insertar; por defecto Técnico' },
            reemplaza: {
              type: 'boolean',
              description: 'Sustituir el primer bloque mermaid existente de la sección'
            }
          },
          required: ['codigo']
        }
      },
      async run(input) {
        const codigo = str(input, 'codigo');
        if (!codigo) {
          return { status: 'unresolved', output: 'Falta el código del diagrama.' };
        }
        const valid = await validateMermaid(codigo);
        if (!valid.ok) {
          return {
            status: 'unresolved',
            output: `El código Mermaid no es válido y NO se ha insertado nada: ${valid.error}. Corrige el código y vuelve a intentarlo.`
          };
        }
        if (!session.activeId) {
          return { status: 'unresolved', output: 'No hay spec activa donde insertar el diagrama.' };
        }
        const seccion = str(input, 'seccion') ?? 'Técnico';
        const reemplaza = input['reemplaza'] === true;
        const result = await saveBody(api, session, session.activeId, (body) =>
          upsertMermaidBlock(body, seccion, codigo, reemplaza)
        );
        return writeOutcome(
          result,
          () => `Diagrama Mermaid ${reemplaza ? 'actualizado' : 'insertado'} en la sección «${seccion}».`
        );
      }
    },
    {
      def: {
        name: 'exportar_spec',
        description:
          'Exporta la spec activa a un fichero Markdown con frontmatter en los archivos de Hebra (alcance: completa, producto o tecnica). Es manual: no hay sync automática. Úsala cuando la persona pida sacar la spec o una sección para llevarla al repo.',
        parameters: {
          type: 'object',
          properties: {
            alcance: {
              type: 'string',
              enum: ['completa', 'producto', 'tecnica'],
              description: 'Qué se exporta'
            }
          },
          required: ['alcance']
        }
      },
      async run(input) {
        const alcance = str(input, 'alcance');
        if (alcance !== 'completa' && alcance !== 'producto' && alcance !== 'tecnica') {
          return { status: 'unresolved', output: 'Alcance no válido: completa, producto o tecnica.' };
        }
        if (!session.activeId) {
          return { status: 'unresolved', output: 'No hay spec activa que exportar.' };
        }
        const read = await readSpec(api, session, session.activeId);
        if (read.kind !== 'ok') {
          return { status: 'unresolved', output: `No se puede leer la spec activa (${read.kind}).` };
        }
        try {
          const name = await exportToVaultFile(api, read.note, alcance);
          return {
            status: 'read',
            output: `Exportado como «${name}» en los archivos de Hebra (carpeta especificaciones).`
          };
        } catch (error) {
          return {
            status: 'unresolved',
            output: `No se pudo exportar: ${error instanceof Error ? error.message : String(error)}`
          };
        }
      }
    }
  ];
}
