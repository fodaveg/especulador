/**
 * Lo común a las herramientas del chat.
 *
 * Una herramienta contesta al modelo (`output`, con la señal de Soplo) y, aparte, puede contar
 * algo a la persona (`person`): a ella nunca le llega el texto pensado para el modelo.
 *
 * Señales: `read`, hizo su trabajo y el modelo puede seguir; `prepared`, cierra el turno y la
 * palabra pasa a la persona; `unresolved`, no se hizo nada y se dice por qué.
 */
import type { ChatToolOutcome } from '@fodaveg/soplo/chat';
import type { ToolDef } from '@fodaveg/soplo/core';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { SpecConflict, SpecSession } from '../../specs/session';
import { unreadableText, type Unreadable } from '../../specs/store';

export interface Option {
  readonly texto: string;
  readonly recommended: boolean;
}

/** Lo que una herramienta cuenta a la persona. */
export type PersonEvent =
  | { type: 'done'; text: string }
  | { type: 'problem'; text: string }
  | { type: 'created'; noteId: string; title: string }
  | { type: 'question'; pregunta: string; opciones: readonly Option[] }
  | { type: 'conflict'; conflict: SpecConflict };

/** Un turno: la spec con la que empezó, aunque la persona abra otra a mitad. */
export interface Turn {
  readonly api: HebraPluginApi;
  readonly session: SpecSession;
  /** Solo la cambia `crear_spec`. */
  specId: string | null;
  /**
   * Lo que se contesta al modelo sobre la opción pinchada que abrió el turno, ya registrada. La persona
   * no ha dicho nada más, así que en ese turno no queda otra decisión que registrar.
   */
  pickedDecision?: ChatToolOutcome;
  /** La carpeta de specs del proyecto con el que empezó el turno; `null` si la persona no la elige. */
  resolveFolder(): Promise<string | null>;
}

/** Algo que una herramienta ha dejado guardado, y la nota a la que toca. */
export interface Write {
  readonly noteId: string;
  readonly text: string;
}

export interface SpecToolOutcome extends ChatToolOutcome {
  readonly written?: Write;
  readonly person?: PersonEvent;
  /** La nota cuyo contenido entra en la conversación con este resultado. */
  readonly noteId?: string;
}

export type ToolInput = Readonly<Record<string, unknown>>;

export interface SpecTool {
  readonly def: ToolDef;
  run(input: ToolInput, turn: Turn): Promise<SpecToolOutcome>;
}

export const unresolved = (output: string): SpecToolOutcome => ({ status: 'unresolved', output });

/** No se ha podido, y la persona también tiene que saberlo. */
export const problem = (output: string): SpecToolOutcome => ({
  ...unresolved(output),
  person: { type: 'problem', text: output }
});

export const done = (output: string): SpecToolOutcome => ({
  status: 'read',
  output,
  person: { type: 'done', text: output }
});

/** Hecho y guardado en la nota `noteId` o junto a ella. */
export const saved = (noteId: string, text: string): SpecToolOutcome => ({
  ...done(text),
  written: { noteId, text }
});

/** La persona sabe qué nota es; al modelo no le llega ni su título, que Hebra puede estar excluyendo. */
export const unreadable = (failure: Unreadable): SpecToolOutcome => ({
  ...unresolved(
    failure.kind === 'missing'
      ? unreadableText(failure)
      : 'NO se ha podido: esa nota no se puede leer ni cambiar. La persona ya sabe cuál es y por qué.'
  ),
  person: { type: 'problem', text: unreadableText(failure) }
});

export const NO_ACTIVE_SPEC = unresolved(
  'No hay spec activa. Crea una con crear_spec o pide a la persona que abra una.'
);

export function textOf(input: ToolInput, key: string): string | undefined {
  const value = input[key];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Los textos no vacíos de una lista; ninguno si no lo es. */
export function textsOf(input: ToolInput, key: string): string[] {
  const value = input[key];
  if (!Array.isArray(value)) return [];
  return value.flatMap((text: unknown) => (typeof text === 'string' && text.trim() !== '' ? [text.trim()] : []));
}
