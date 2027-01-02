/**
 * Lectura y escritura de las specs en Hebra (specs/02).
 *
 * Ninguna escritura pisa un cambio de la persona, y lo garantiza este módulo, no el prompt:
 * - El modelo solo escribe sobre un texto que ha visto (`session.seen`). Si la nota cambió
 *   después, queda un conflicto (`session.conflicts`) y decide la persona.
 * - Mientras haya un conflicto pendiente en una nota, el modelo no escribe en ella.
 * - Todo guardado lleva la revisión leída; si choca, Hebra deja una copia y aquí queda
 *   también como conflicto.
 */
import type { HebraPluginApi, PluginNote, PluginNoteListItem } from 'hebra-plugin-api/v2';
import { frontmatter } from './frontmatter';
import { appendBlock, editSection } from './sections';
import {
  sameRevision,
  type ReadableNote,
  type SpecConflict,
  type SpecEdit,
  type SpecSession
} from './session';

const PAGE_SIZE = 200;
const DECISIONS_SECTION = 'Decisiones';

export type UnreadableKind = 'locked' | 'missing';
export type ReadResult = { kind: 'ok'; note: ReadableNote } | { kind: UnreadableKind };

export type SaveResult =
  | { kind: 'saved'; found: boolean }
  /** El modelo todavía no ha leído la nota. */
  | { kind: 'unseen' }
  | { kind: 'conflict'; conflict: SpecConflict }
  /** Ya había un conflicto sin resolver en la nota. */
  | { kind: 'pending' }
  | { kind: UnreadableKind };

/** Todas las notas de la carpeta de especificaciones. */
export async function listSpecs(api: HebraPluginApi, folderId: string): Promise<PluginNoteListItem[]> {
  const specs: PluginNoteListItem[] = [];
  let cursor: string | null = null;
  do {
    const page = await api.vault.notesPage(cursor, PAGE_SIZE, { kind: 'folder', folderId });
    specs.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return specs;
}

/** Lee una nota para el plugin. No cuenta como vista por el modelo: eso es `markSeen`. */
export async function readNote(api: HebraPluginApi, id: string): Promise<ReadResult> {
  const note = await api.vault.noteRead(id);
  if (!note) return { kind: 'missing' };
  if (!isReadable(note)) return { kind: 'locked' };
  return { kind: 'ok', note };
}

const isReadable = (note: PluginNote): note is ReadableNote => !note.locked && note.body != null;

/** El modelo acaba de recibir el cuerpo entero de `note`. */
export function markSeen(session: SpecSession, note: ReadableNote): void {
  session.seen.set(note.id, note.revision);
}

export function specTemplate(title: string, summary = ''): string {
  const sections = ['## Producto', '## Técnico', `## ${DECISIONS_SECTION}`];
  return [frontmatter({ title, type: 'spec' }), `# ${title}`, ...(summary ? [summary] : []), ...sections]
    .join('\n\n')
    .concat('\n');
}

export async function createSpec(
  api: HebraPluginApi,
  session: SpecSession,
  folderId: string,
  title: string,
  summary = ''
): Promise<PluginNote> {
  const note = await api.vault.noteCreate({ folderId, body: specTemplate(title, summary) });
  session.activeId = note.id;
  if (isReadable(note)) markSeen(session, note);
  return note;
}

/** Escribe un cambio del modelo, solo si la nota sigue como él la vio. */
export async function writeAsAgent(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  edit: SpecEdit
): Promise<SaveResult> {
  if (session.conflicts.has(id)) return { kind: 'pending' };
  const read = await readNote(api, id);
  if (read.kind !== 'ok') return read;
  const seen = session.seen.get(id);
  if (!seen) return { kind: 'unseen' };
  if (!sameRevision(seen, read.note.revision)) {
    return { kind: 'conflict', conflict: openConflict(session, read.note, edit) };
  }
  return saveOver(api, session, read.note, edit);
}

/**
 * Añade una decisión (fecha, pregunta y respuesta) a la sección Decisiones. Solo añade una
 * línea al texto de ahora, así que no necesita que el modelo lo haya visto.
 */
export async function appendDecision(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  pregunta: string,
  respuesta: string
): Promise<SaveResult> {
  const read = await readNote(api, id);
  if (read.kind !== 'ok') return read;
  const line = `- ${new Date().toISOString().slice(0, 10)} — **${oneLine(pregunta)}**: ${oneLine(respuesta)}`;
  return saveOver(api, session, read.note, (body) =>
    editSection(body, DECISIONS_SECTION, (current) => appendBlock(current, line, '\n'))
  );
}

const oneLine = (text: string): string => text.trim().replace(/\s+/g, ' ');

/**
 * Guarda `edit` sobre `note` tal como se ha leído. El modelo solo da por visto el resultado
 * si había visto el texto de partida: si no, una edición de la persona pasaría por conocida.
 */
async function saveOver(
  api: HebraPluginApi,
  session: SpecSession,
  note: ReadableNote,
  edit: SpecEdit
): Promise<SaveResult> {
  const edited = edit(note.body);
  const result = await api.vault.noteSave({ id: note.id, body: edited.body, expected: note.revision });
  if (result.outcome === 'redirected') {
    const now = await readNote(api, note.id);
    if (now.kind !== 'ok') return now;
    return { kind: 'conflict', conflict: openConflict(session, now.note, edit) };
  }
  const seen = session.seen.get(note.id);
  if (seen && sameRevision(seen, note.revision)) {
    session.seen.set(note.id, result.revision);
  }
  return { kind: 'saved', found: edited.found };
}

function openConflict(session: SpecSession, note: ReadableNote, edit: SpecEdit): SpecConflict {
  const conflict: SpecConflict = {
    noteId: note.id,
    title: note.title,
    current: { revision: note.revision, body: note.body },
    proposed: edit(note.body).body,
    edit
  };
  session.conflicts.set(note.id, conflict);
  return conflict;
}

/** La persona se queda con su texto: el cambio del chat se descarta. */
export function discardConflict(session: SpecSession, noteId: string): void {
  session.conflicts.delete(noteId);
  session.seen.delete(noteId);
}

/**
 * La persona acepta el cambio del chat sobre el texto que se le ha enseñado. Si ha vuelto a
 * cambiar, no escribe: devuelve el conflicto puesto al día para que decida otra vez.
 */
export async function acceptConflict(
  api: HebraPluginApi,
  session: SpecSession,
  conflict: SpecConflict
): Promise<SaveResult> {
  const read = await readNote(api, conflict.noteId);
  if (read.kind !== 'ok') return read;
  if (!sameRevision(read.note.revision, conflict.current.revision)) {
    return { kind: 'conflict', conflict: openConflict(session, read.note, conflict.edit) };
  }
  const result = await saveOver(api, session, read.note, conflict.edit);
  if (result.kind === 'saved') discardConflict(session, conflict.noteId);
  return result;
}
