/**
 * Lo que el chat sabe de cada spec: qué texto ha visto el modelo y qué cambios suyos
 * esperan a que la persona decida. Vive en memoria, como la conversación.
 */
import type { PluginNote, PluginNoteRevision } from 'hebra-plugin-api/v2';
import type { SectionEdit } from './sections';

/**
 * Un cambio sobre el cuerpo de la nota; se puede volver a aplicar sobre un texto más nuevo.
 * `null` si en ese texto cambiaría una sección que el modelo no puede tocar.
 */
export type SpecEdit = (body: string) => SectionEdit | null;

/** Una nota que se puede leer entera (ni protegida ni sin cuerpo). */
export type ReadableNote = PluginNote & { body: string };

export interface ShownText {
  readonly revision: PluginNoteRevision;
  readonly body: string;
}

/** Un cambio del chat que no se ha escrito porque la persona tocó la nota entretanto. */
export interface SpecConflict {
  readonly noteId: string;
  readonly title: string;
  /** Lo que dice la nota ahora: la versión que se enseña y la única sobre la que se puede aceptar. */
  readonly current: ShownText;
  /** Cómo quedaría la nota con el cambio del chat. */
  readonly proposed: string;
  readonly edit: SpecEdit;
}

export interface SpecSession {
  /** La spec elegida en la barra o abierta en el editor; un turno en marcha no la consulta. */
  activeId: string | null;
  /** La última revisión de cada nota que HA LEÍDO EL MODELO, no la última que ha leído el plugin. */
  readonly seen: Map<string, PluginNoteRevision>;
  /** Lecturas que todavía no le han llegado: salen hacia él en la próxima petición. */
  readonly unsent: Map<string, PluginNoteRevision>;
  readonly conflicts: Map<string, SpecConflict>;
}

export function createSpecSession(): SpecSession {
  return { activeId: null, seen: new Map(), unsent: new Map(), conflicts: new Map() };
}

/** El cuerpo entero de `note` va en la próxima petición al modelo. */
export function queueRead(session: SpecSession, note: ReadableNote): void {
  session.unsent.set(note.id, note.revision);
}

/** Sale una petición con todo lo leído: desde ahora el modelo lo ha visto. */
export function deliverReads(session: SpecSession): void {
  for (const [id, revision] of session.unsent) session.seen.set(id, revision);
  session.unsent.clear();
}

/** El modelo conoce el texto `revision` porque lo ha escrito él; una lectura anterior ya no cuenta. */
export function markWritten(session: SpecSession, noteId: string, revision: PluginNoteRevision): void {
  session.seen.set(noteId, revision);
  session.unsent.delete(noteId);
}

/** El modelo tiene que volver a leer la nota antes de escribir en ella. */
export function requireReread(session: SpecSession, noteId: string): void {
  session.seen.delete(noteId);
  session.unsent.delete(noteId);
}

/** El modelo ya no tiene delante lo que había visto: tiene que volver a leer antes de escribir. */
export function forgetSeen(session: SpecSession): void {
  session.seen.clear();
}

/** El turno ha fallado y sus lecturas no quedan en el historial. */
export function forgetReads(session: SpecSession): void {
  session.seen.clear();
  session.unsent.clear();
}

/** La conversación se borra: nada leído ni por decidir. Para escribir habrá que volver a leer. */
export function forgetConversation(session: SpecSession): void {
  forgetReads(session);
  session.conflicts.clear();
}

export const sameRevision = (a: PluginNoteRevision, b: PluginNoteRevision): boolean =>
  a.localSeq === b.localSeq && a.bodySha256 === b.bodySha256;
