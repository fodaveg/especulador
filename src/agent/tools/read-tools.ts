/** Lectura, acotada a la spec del turno y a las notas que esta enlaza (specs/01). */
import { linkedNoteIds } from '../../specs/links';
import { queueRead } from '../../specs/session';
import { readNote, UNREADABLE } from '../../specs/store';
import { NO_ACTIVE_SPEC, problem, textOf, unresolved, type SpecTool } from './tool';

const MAX_LINKED_BODY_CHARS = 8000;

export const readActiveSpec: SpecTool = {
  def: {
    name: 'leer_spec_activa',
    description:
      'Lee el cuerpo completo de la spec activa (la que se está construyendo con la persona). Hay que leerla antes de escribir en ella.',
    parameters: { type: 'object', properties: {} }
  },
  async run(_input, { api, session, specId }) {
    if (!specId) return NO_ACTIVE_SPEC;
    const read = await readNote(api, specId);
    if (read.kind !== 'ok') return problem(UNREADABLE[read.kind]);
    queueRead(session, read.note);
    return {
      status: 'read',
      output: read.note.body,
      noteId: specId,
      person: { type: 'done', text: `He leído «${read.note.title}».` }
    };
  }
};

function excerpt(body: string): string {
  if (body.length <= MAX_LINKED_BODY_CHARS) return body;
  return `${body.slice(0, MAX_LINKED_BODY_CHARS)}\n\n[CORTADA: has leído ${MAX_LINKED_BODY_CHARS} de ${body.length} caracteres; no des por sabido el resto.]`;
}

export const readLinkedNote: SpecTool = {
  def: {
    name: 'leer_nota_enlazada',
    description:
      'Lee una nota enlazada desde la spec activa: solo los ids de los enlaces hebra://note/<uuid> o https://app.hebra.pro/note/<uuid> de su cuerpo. Una no enlazada se rechaza.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Uuid de la nota enlazada' } },
      required: ['id']
    }
  },
  async run(input, { api, specId }) {
    const id = textOf(input, 'id')?.trim().toLowerCase();
    if (!id) return unresolved('Falta el id de la nota.');
    if (!specId) return NO_ACTIVE_SPEC;
    const spec = await readNote(api, specId);
    if (spec.kind !== 'ok') return problem(UNREADABLE[spec.kind]);
    if (!linkedNoteIds(spec.note.body).includes(id)) {
      return unresolved('Esa nota no está enlazada desde la spec activa, así que no puedes leerla.');
    }
    const linked = await readNote(api, id);
    if (linked.kind !== 'ok') return problem('No se puede leer la nota enlazada: está protegida o ya no existe.');
    return {
      status: 'read',
      output: excerpt(linked.note.body),
      noteId: id,
      person: { type: 'done', text: `He leído la nota enlazada «${linked.note.title}».` }
    };
  }
};
