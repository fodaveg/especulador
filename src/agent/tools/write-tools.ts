/** Escritura en la spec del turno. Ninguna pisa un cambio de la persona (`specs/store.ts`). */
import { appendMermaidBlock, replaceMermaidBlock } from '../../specs/mermaid-block';
import { withProposals } from '../../specs/proposals';
import { editSection, withoutOwnHeading } from '../../specs/sections';
import { appendDecision, createSpec, decisionRecordedText, writeAsAgent } from '../../specs/store';
import { validateMermaid } from '../mermaid';
import { saveOutcome } from './save-outcome';
import { NO_ACTIVE_SPEC, textOf, textsOf, unresolved, type SpecTool } from './tool';

export const createSpecTool: SpecTool = {
  def: {
    name: 'crear_spec',
    description:
      'Crea una spec nueva en la carpeta de especificaciones del proyecto, con las secciones base (Producto, Técnico, Decisiones), y la deja como spec activa.',
    parameters: {
      type: 'object',
      properties: {
        titulo: { type: 'string', description: 'Título de la spec' }
      },
      required: ['titulo']
    }
  },
  async run(input, turn) {
    const titulo = textOf(input, 'titulo');
    if (!titulo) return unresolved('Falta el título de la spec.');
    const folderId = await turn.resolveFolder();
    if (folderId === null) {
      return unresolved('NO se ha creado: la persona no ha elegido en qué carpeta va la spec.');
    }
    const note = await createSpec(turn.api, turn.session, folderId, titulo);
    turn.specId = note.id;
    return {
      status: 'read',
      output: `Spec creada: «${note.title}». Es la spec activa.`,
      noteId: note.id,
      written: { noteId: note.id, text: `Spec «${note.title}» creada.` },
      person: { type: 'created', noteId: note.id, title: note.title }
    };
  }
};

export const rewriteSection: SpecTool = {
  def: {
    name: 'reescribir_seccion',
    description:
      'Reescribe una sección de la spec activa (Producto, Técnico u otra por su encabezado, menos Decisiones). La sustituye entera: las propuestas que ya tenía y siguen sin confirmar se vuelven a enviar en su lista. Exige haberla leído antes. Si la persona cambió la nota después de tu lectura, no escribe y decide ella.',
    parameters: {
      type: 'object',
      properties: {
        seccion: { type: 'string', description: 'Título del encabezado de la sección' },
        contenido: {
          type: 'string',
          description:
            'Los requisitos de la sección entera, en Markdown y sin su encabezado: los que ya tenía, lo que ha dicho la persona, con todos sus datos, y las propuestas que ha confirmado, también un escenario, ya sin marca. Lo que tú has preguntado y ella no ha contestado no es un requisito. Si no ha dicho nada para esta sección, se deja vacío'
        },
        escenarios: {
          type: 'array',
          items: { type: 'string' },
          description:
            'El escenario observable de cada requisito, en una línea: «Dado …, cuando …, entonces …». Lo redactas tú, así que se guarda marcado como propuesta sin confirmar'
        },
        sugerencias: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Las funciones, datos, límites o tecnologías que se te ocurren a ti. Se guardan marcadas como propuesta sin confirmar'
        }
      },
      required: ['seccion', 'escenarios', 'sugerencias']
    }
  },
  async run(input, { api, session, specId }) {
    const seccion = textOf(input, 'seccion');
    if (!seccion) return unresolved('Falta la sección.');
    const requisitos = withoutOwnHeading(seccion, textOf(input, 'contenido') ?? '');
    const escenarios = textsOf(input, 'escenarios');
    const sugerencias = textsOf(input, 'sugerencias');
    if (!escenarios || !sugerencias) {
      return unresolved('NO se ha escrito nada: escenarios y sugerencias van como listas de textos, vacías si no hay ninguno.');
    }
    const proposals = [...escenarios, ...sugerencias];
    if (!requisitos && proposals.every((text) => text.trim() === '')) {
      return unresolved('NO se ha escrito nada: no hay requisitos, escenarios ni sugerencias.');
    }
    if (!specId) return NO_ACTIVE_SPEC;
    // Sin requisitos nuevos, las propuestas se añaden a lo que la sección diga al guardar.
    const result = await writeAsAgent(api, session, specId, (body) =>
      editSection(body, seccion, (current) => withProposals(requisitos || current, proposals))
    );
    return saveOutcome(result, specId, ({ found }) =>
      found ? `Sección «${seccion}» actualizada.` : `Sección «${seccion}» añadida al final de la spec.`
    );
  }
};

export const recordDecision: SpecTool = {
  def: {
    name: 'registrar_decision',
    description:
      'Apunta en la sección Decisiones de la spec activa (fecha, pregunta y respuesta) una decisión de producto: algo sobre lo que hará o cómo será lo especificado, elegido por la persona en TEXTO LIBRE. Lo que propones o recomiendas sigue siendo una pregunta abierta mientras ella no lo elija, y lo que dice sobre la propia entrevista no es una decisión de producto. La opción que pincha la apunta el plugin. Lo decidido, también una propuesta que confirma, se escribe además en su sección con reescribir_seccion.',
    parameters: {
      type: 'object',
      properties: {
        pregunta: { type: 'string', description: 'La pregunta sobre el producto que la persona ha contestado' },
        respuesta: { type: 'string', description: 'Las palabras de la persona tal como las dijo, sin añadidos ni deducciones' }
      },
      required: ['pregunta', 'respuesta']
    }
  },
  async run(input, { api, session, specId, pickedDecision }) {
    if (pickedDecision) return pickedDecision;
    const pregunta = textOf(input, 'pregunta');
    const respuesta = textOf(input, 'respuesta');
    if (!pregunta || !respuesta) return unresolved('Faltan la pregunta o la respuesta.');
    if (!specId) return NO_ACTIVE_SPEC;
    const result = await appendDecision(api, session, specId, pregunta, respuesta);
    return saveOutcome(result, specId, () => decisionRecordedText(pregunta));
  }
};

export const insertMermaid: SpecTool = {
  def: {
    name: 'insertar_mermaid',
    description:
      'Inserta un diagrama Mermaid en una sección de la spec activa (por defecto Técnico); con reemplaza=true sustituye el primero de la sección. Exige haber leído la spec. El código se valida ANTES: si no es válido no se inserta nada y se devuelve el error para corregirlo.',
    parameters: {
      type: 'object',
      properties: {
        codigo: { type: 'string', description: 'Código Mermaid del diagrama, sin las vallas de bloque' },
        seccion: { type: 'string', description: 'Sección donde insertar; por defecto Técnico' },
        reemplaza: { type: 'boolean', description: 'Sustituir el primer diagrama de la sección' }
      },
      required: ['codigo']
    }
  },
  async run(input, { api, session, specId }) {
    const codigo = textOf(input, 'codigo');
    if (!codigo) return unresolved('Falta el código del diagrama.');
    if (!specId) return NO_ACTIVE_SPEC;
    const valid = await validateMermaid(codigo);
    if (!valid.ok) {
      return unresolved(`El código Mermaid no es válido y NO se ha insertado nada: ${valid.error}. Corrígelo y vuelve a intentarlo.`);
    }
    const seccion = textOf(input, 'seccion') ?? 'Técnico';
    const upsert = input['reemplaza'] === true ? replaceMermaidBlock : appendMermaidBlock;
    const result = await writeAsAgent(api, session, specId, (body) => upsert(body, seccion, codigo));
    return saveOutcome(result, specId, () => `Diagrama guardado en la sección «${seccion}».`);
  }
};
