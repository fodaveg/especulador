/**
 * Lo que el chat sabe de cada spec: qué texto ha visto el modelo y qué cambios suyos
 * esperan a que la persona decida. Vive en memoria, como la conversación.
 */
import type { PluginNote, PluginNoteRevision } from 'hebra-plugin-api/v2';
import type { SectionEdit } from './sections';

/** Un cambio sobre el cuerpo de la nota; se puede volver a aplicar sobre un texto más nuevo. */
export type SpecEdit = (body: string) => SectionEdit;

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
  readonly conflicts: Map<string, SpecConflict>;
}

export function createSpecSession(): SpecSession {
  return { activeId: null, seen: new Map(), conflicts: new Map() };
}

export const sameRevision = (a: PluginNoteRevision, b: PluginNoteRevision): boolean =>
  a.localSeq === b.localSeq && a.bodySha256 === b.bodySha256;
