/**
 * Lectura y escritura de las specs en Hebra (specs/02).
 *
 * Ninguna escritura pisa un cambio de la persona, y lo garantiza este módulo, no el prompt:
 * - El modelo solo escribe sobre un texto que ha visto (`session.seen`). Si la nota cambió
 *   después, queda un conflicto (`session.conflicts`) y decide la persona.
 * - Mientras haya un conflicto pendiente en una nota, el modelo no escribe en ella.
 * - La sección Decisiones solo cambia al registrar una (`appendDecision`), tampoco al aceptar un conflicto.
 * - Todo guardado lleva la revisión leída; si choca, Hebra deja una copia y aquí queda
 *   también como conflicto.
 */
import type { HebraPluginApi, PluginNote, PluginNoteListItem, PluginNoteRevision } from 'hebra-plugin-api/v2';
import { frontmatter } from './frontmatter';
import {
  appendBlock,
  editSection,
  extractSection,
  extractSections,
  oneLine,
  unpunctuated,
  withoutBold,
  type SectionEdit
} from './sections';
import {
  markWritten,
  requireReread,
  sameRevision,
  type ReadableNote,
  type SpecConflict,
  type SpecEdit,
  type SpecSession
} from './session';

const PAGE_SIZE = 200;
const DECISIONS_SECTION = 'Decisiones';

/**
 * Una nota que no se puede usar. `locked` es también como Hebra entrega una nota de una carpeta
 * excluida de la IA o de la papelera: sin su texto.
 */
export type Unreadable = { kind: 'locked'; title: string } | { kind: 'missing' };

export const titleOrUntitled = (title: string): string => title || '(sin título)';

/** Por qué no se puede usar una nota y qué puede hacer la persona. */
export function unreadableText(failure: Unreadable): string {
  if (failure.kind === 'missing') return 'La nota ya no existe.';
  return `«${titleOrUntitled(failure.title)}» no se puede leer ni cambiar: está protegida, en la papelera o en una carpeta excluida de la IA. Si está en la papelera o en una carpeta excluida, sácala de ahí en Hebra; si está protegida, sigue con otra nota.`;
}

export type ReadResult = { kind: 'ok'; note: ReadableNote } | Unreadable;

/** Cómo acaba un guardado que ya se ha decidido hacer. */
export type WriteResult =
  /** `repeated`: ya estaba apuntado y no se ha escrito nada nuevo. */
  | { kind: 'saved'; found: boolean; revision: PluginNoteRevision; repeated?: true }
  | { kind: 'conflict'; conflict: SpecConflict }
  /** El cambio del modelo tocaba una sección Decisiones. `copyOf`: la nota de la que Hebra ha dejado copia. */
  | { kind: 'decisions'; copyOf?: string }
  | Unreadable;

export type SaveResult =
  | WriteResult
  /** El modelo todavía no ha leído la nota. */
  | { kind: 'unseen' }
  /** Ya había un conflicto sin resolver en la nota. */
  | { kind: 'pending' };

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

/** Lee una nota para el plugin. No cuenta como vista por el modelo: eso es `queueRead`. */
export async function readNote(api: HebraPluginApi, id: string): Promise<ReadResult> {
  const note = await api.vault.noteRead(id);
  if (!note) return { kind: 'missing' };
  if (!isReadable(note)) return { kind: 'locked', title: note.title };
  return { kind: 'ok', note };
}

const isReadable = (note: PluginNote): note is ReadableNote => !note.locked && note.body != null;

export function specTemplate(title: string): string {
  const sections = ['## Producto', '## Técnico', `## ${DECISIONS_SECTION}`];
  return [frontmatter({ title, type: 'spec' }), `# ${title}`, ...sections].join('\n\n').concat('\n');
}

export async function createSpec(
  api: HebraPluginApi,
  session: SpecSession,
  folderId: string,
  title: string
): Promise<PluginNote> {
  // En varias líneas, lo que sigue a la primera entraría en la nota como requisito.
  const note = await api.vault.noteCreate({ folderId, body: specTemplate(oneLine(title)) });
  session.activeId = note.id;
  markWritten(session, note.id, note.revision);
  return note;
}

/** Escribe un cambio del modelo, solo si la nota sigue como él la vio. */
export async function writeAsAgent(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  edit: (body: string) => SectionEdit
): Promise<SaveResult> {
  if (session.conflicts.has(id)) return { kind: 'pending' };
  const read = await readNote(api, id);
  if (read.kind !== 'ok') return read;
  const seen = session.seen.get(id);
  if (!seen) return { kind: 'unseen' };
  const allowed = keepingDecisions(edit);
  if (!sameRevision(seen, read.note.revision)) return openConflict(session, read.note, allowed);
  const result = await saveOver(api, session, read.note, allowed);
  if (result.kind === 'saved') markWritten(session, id, result.revision);
  return result;
}

/**
 * `edit`, sin admitirse donde cambiaría una sección Decisiones. La guarda va con el cambio y no con
 * quien lo aplica, porque un conflicto lo vuelve a aplicar más tarde sobre otro texto. Se compara el
 * resultado y no el encabezado pedido: también se llega a ella por un subapartado suyo, por el título
 * de la nota o con otro «Decisiones» delante.
 */
function keepingDecisions(edit: (body: string) => SectionEdit): SpecEdit {
  return (body) => {
    const edited = edit(body);
    return sameDecisions(body, edited.body) ? edited : null;
  };
}

function sameDecisions(before: string, after: string): boolean {
  const old = extractSections(before, DECISIONS_SECTION);
  const now = extractSections(after, DECISIONS_SECTION);
  return old.length === now.length && old.every((text, index) => text === now[index]);
}

/**
 * La pregunta de una decisión como se apunta y se cuenta: en una línea y sin negrita propia, que en
 * la nota partiría la suya y en un aviso saldría como `**`.
 */
const decisionQuestion = (pregunta: string): string => withoutBold(oneLine(pregunta));

/** Con qué se cuenta que una decisión ha quedado apuntada. */
export const decisionRecordedText = (pregunta: string): string =>
  `Decisión registrada en la sección ${DECISIONS_SECTION}: «${decisionQuestion(pregunta)}».`;

/** Con qué se cuenta que Hebra ha apartado en una copia lo que no se ha podido guardar en la nota. */
export const conflictCopyText = (title: string): string =>
  `La nota cambió mientras se guardaba y Hebra ha dejado una copia de conflicto de «${titleOrUntitled(title)}» con el texto del chat.`;

/**
 * Añade una decisión (fecha, pregunta y respuesta) a la sección Decisiones. Solo añade una
 * línea al texto de ahora, así que no necesita que el modelo lo haya visto; para escribir
 * después sí tiene que volver a leer, o borraría una decisión que no conoce.
 */
export async function appendDecision(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  pregunta: string,
  respuesta: string
): Promise<WriteResult> {
  const read = await readNote(api, id);
  if (read.kind !== 'ok') return read;
  const question = `— **${decisionQuestion(pregunta)}**: `;
  const entry = `${question}${oneLine(respuesta)}`;
  // Un turno que se repite vuelve a registrar lo mismo: ni se duplica ni obliga a releer.
  if (alreadyDecided(read.note.body, question, entry)) {
    return { kind: 'saved', found: true, revision: read.note.revision, repeated: true };
  }
  const line = `- ${new Date().toISOString().slice(0, 10)} ${entry}`;
  const result = await saveOver(api, session, read.note, (body) =>
    editSection(body, DECISIONS_SECTION, (current) => appendBlock(current, line, '\n'))
  );
  requireReread(session, id);
  return result;
}

/** Si lo último apuntado sobre la pregunta de `entry`, del día que sea, es esa respuesta, con o sin punto final. */
function alreadyDecided(body: string, question: string, entry: string): boolean {
  const lines = extractSection(body, DECISIONS_SECTION)?.split('\n') ?? [];
  const latest = lines.filter((line) => line.includes(question)).at(-1);
  return latest !== undefined && unpunctuated(latest).endsWith(unpunctuated(entry));
}

/** Guarda `edit` sobre `note` tal como se ha leído. */
async function saveOver(
  api: HebraPluginApi,
  session: SpecSession,
  note: ReadableNote,
  edit: SpecEdit
): Promise<WriteResult> {
  const edited = edit(note.body);
  if (!edited) return { kind: 'decisions' };
  const result = await api.vault.noteSave({ id: note.id, body: edited.body, expected: note.revision });
  if (result.outcome === 'redirected') {
    const now = await readNote(api, note.id);
    if (now.kind !== 'ok') return now;
    const opened = openConflict(session, now.note, edit);
    return opened.kind === 'decisions' ? { ...opened, copyOf: now.note.title } : opened;
  }
  return { kind: 'saved', found: edited.found, revision: result.revision };
}

/** Deja el cambio a la espera de que la persona decida, si se puede aplicar sobre `note`. */
function openConflict(session: SpecSession, note: ReadableNote, edit: SpecEdit): WriteResult {
  const edited = edit(note.body);
  if (!edited) return { kind: 'decisions' };
  const conflict: SpecConflict = {
    noteId: note.id,
    title: note.title,
    current: { revision: note.revision, body: note.body },
    proposed: edited.body,
    edit
  };
  session.conflicts.set(note.id, conflict);
  return { kind: 'conflict', conflict };
}

/** La persona se queda con su texto: el cambio del chat se descarta. */
export function discardConflict(session: SpecSession, noteId: string): void {
  session.conflicts.delete(noteId);
  requireReread(session, noteId);
}

/**
 * La persona acepta el cambio del chat sobre el texto que se le ha enseñado. Si ha vuelto a
 * cambiar, no escribe: devuelve el conflicto puesto al día para que decida otra vez.
 */
export async function acceptConflict(
  api: HebraPluginApi,
  session: SpecSession,
  conflict: SpecConflict
): Promise<WriteResult> {
  const read = await readNote(api, conflict.noteId);
  if (read.kind !== 'ok') return read;
  if (!sameRevision(read.note.revision, conflict.current.revision)) {
    return openConflict(session, read.note, conflict.edit);
  }
  const result = await saveOver(api, session, read.note, conflict.edit);
  if (result.kind === 'saved') discardConflict(session, conflict.noteId);
  return result;
}
