/**
 * El historial de la conversación, por turnos enteros: lo que va al modelo, cómo se cierra y
 * qué se recorta para caber en los topes de Hebra.
 */
import { trimHistory, type ChatEnd } from '@fodaveg/soplo/chat';
import type { CompletionRequest, ModelItem } from '@fodaveg/soplo/core';
import type { PersonEvent } from './tools/tool';

/** Topes del servidor por petición: bytes entre mensajes y herramientas, y número de mensajes. */
const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_MESSAGES = 256;

const bytesOf = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

/** Lo que queda en bytes para el historial tras las instrucciones y las herramientas. */
const bytesLeft = ({ systemPrompt, tools = [] }: CompletionRequest): number =>
  MAX_REQUEST_BYTES - bytesOf(systemPrompt) - bytesOf(tools);

/**
 * Los turnos de `items` que caben, con las instrucciones como un mensaje más. `trimHistory` mide
 * caracteres y no los bytes del servidor: mientras sobren, se le pide un turno menos.
 */
function fittingItems(items: readonly ModelItem[], maxBytes: number): ModelItem[] {
  let kept = trimHistory(items, { maxItems: MAX_MESSAGES - 1 });
  while (bytesOf(kept) > maxBytes) {
    const fewer = trimHistory(kept, { maxItems: kept.length - 1 });
    // El turno en curso va siempre, quepa o no.
    if (fewer.length === kept.length) break;
    kept = fewer;
  }
  return kept;
}

/** Lo que la persona vio de un suceso, dicho para el modelo. Un aviso puede nombrar una nota que no debe salir. */
const SEEN: { [Type in PersonEvent['type']]: (event: Extract<PersonEvent, { type: Type }>) => string } = {
  done: ({ text }) => text,
  problem: () => 'He avisado a la persona de que algo no se ha podido hacer.',
  created: ({ title }) => `He creado la spec «${title}».`,
  question: ({ pregunta, opciones }) =>
    `He preguntado: ${pregunta}\nOpciones: ${opciones.map(({ texto }) => texto).join(' / ')}\nLa persona todavía no ha elegido ninguna.`,
  conflict: () => 'La persona está eligiendo entre su texto y mi cambio; no he escrito nada.'
};

export const seenText = (event: PersonEvent): string =>
  (SEEN[event.type] as (event: PersonEvent) => string)(event);

const isEmptyRound = ({ lastResult }: ChatEnd): boolean =>
  lastResult.text.trim() === '' && lastResult.toolCalls.length === 0;

/**
 * La respuesta como queda en el historial: sin la vuelta que no dijo ni pidió nada y, si no acaba
 * en algo dicho por el asistente, cerrada con lo que vio la persona (`seen`). Así el modelo sabe en
 * el turno siguiente qué se preguntó o se hizo, y ningún mensaje del usuario queda detrás de la
 * salida de una herramienta, orden que algunas plantillas de Mistral no admiten.
 */
export function closedReply(end: ChatEnd, seen: readonly string[]): ModelItem[] {
  const empty: readonly unknown[] = isEmptyRound(end) ? end.lastResult.raw : [];
  const items = end.items.filter((item) => item.type !== 'raw' || !empty.includes(item.value));
  const last = items.at(-1);
  if (last && last.type !== 'function_call_output') return items;
  const content = seen.join('\n') || 'No he contestado nada.';
  return [...items, { type: 'message', role: 'assistant', content }];
}

export class ChatHistory {
  /** Cada turno entero: empieza en el mensaje de la persona. */
  #exchanges: (readonly ModelItem[])[] = [];

  get items(): ModelItem[] {
    return this.#exchanges.flat();
  }

  add(items: readonly ModelItem[]): void {
    this.#exchanges.push(items);
  }

  clear(): void {
    this.#exchanges = [];
  }

  /**
   * Los ítems de `request` que caben. Lo que se quede fuera se olvida también aquí; `onDrop`
   * avisa de que el modelo ya no tiene delante algo que tenía.
   */
  fit(request: CompletionRequest, onDrop: () => void): ModelItem[] {
    const items = fittingItems(request.items, bytesLeft(request));
    const kept = new Set(items);
    const remaining = this.#exchanges.filter((exchange) => kept.has(exchange[0]!));
    if (remaining.length < this.#exchanges.length) {
      this.#exchanges = remaining;
      onDrop();
    }
    return items;
  }
}
