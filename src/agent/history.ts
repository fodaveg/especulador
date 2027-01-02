/**
 * El historial de la conversación, por turnos enteros: lo que va al modelo, qué notas lleva
 * dentro cada turno, cómo se cierra y qué se recorta para caber en los topes de Hebra.
 */
import { trimHistory, type ChatEnd, type HistoryBudget } from '@fodaveg/soplo/chat';
import type { CompletionRequest, ModelItem } from '@fodaveg/soplo/core';
import type { PersonEvent } from './tools/tool';

/** Topes del servidor por petición: bytes entre mensajes y herramientas, y número de mensajes. */
const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_MESSAGES = 256;
/** `trimHistory` mide caracteres y el servidor bytes: una tilde ocupa dos y un emoji, dos por unidad. */
const BYTES_PER_CHAR = 2;

const bytesOf = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

/** Lo que queda para el historial tras las instrucciones (un mensaje más) y las herramientas. */
const budgetOf = ({ systemPrompt, tools = [] }: CompletionRequest): HistoryBudget => ({
  maxItems: MAX_MESSAGES - 1,
  maxChars: Math.floor((MAX_REQUEST_BYTES - bytesOf(systemPrompt) - bytesOf(tools)) / BYTES_PER_CHAR)
});

/** Lo que la persona vio de un suceso, dicho para el modelo. Un aviso puede nombrar una nota que no debe salir. */
const SEEN: { [Type in PersonEvent['type']]: (event: Extract<PersonEvent, { type: Type }>) => string } = {
  done: ({ text }) => text,
  problem: () => 'He avisado a la persona de que algo no se ha podido hacer.',
  created: ({ title }) => `He creado la spec «${title}».`,
  question: ({ pregunta, opciones }) =>
    `He preguntado: ${pregunta}\nOpciones: ${opciones.map(({ texto }) => texto).join(' / ')}`,
  conflict: () => 'La persona está eligiendo entre su texto y mi cambio; no he escrito nada.'
};

export const seenText = (event: PersonEvent): string =>
  (SEEN[event.type] as (event: PersonEvent) => string)(event);

const isEmptyRound = ({ lastResult }: ChatEnd): boolean =>
  lastResult.text.trim() === '' && lastResult.toolCalls.length === 0;

/**
 * La respuesta como queda en el historial: sin la vuelta que no dijo ni pidió nada y, si no acaba
 * en algo dicho por el asistente, cerrada con lo que vio la persona (`seen`). Mistral rechaza un
 * mensaje del usuario justo detrás de la salida de una herramienta.
 */
export function closedReply(end: ChatEnd, seen: readonly string[]): ModelItem[] {
  const empty: readonly unknown[] = isEmptyRound(end) ? end.lastResult.raw : [];
  const items = end.items.filter((item) => item.type !== 'raw' || !empty.includes(item.value));
  const last = items.at(-1);
  if (last && last.type !== 'function_call_output') return items;
  const content = seen.join('\n') || 'No he contestado nada.';
  return [...items, { type: 'message', role: 'assistant', content }];
}

/** Un turno entero: empieza en el mensaje de la persona. */
interface Exchange {
  readonly items: readonly ModelItem[];
  /** Las notas cuyo contenido entró en este turno. */
  readonly noteIds: ReadonlySet<string>;
}

export class History {
  #exchanges: Exchange[] = [];

  get items(): ModelItem[] {
    return this.#exchanges.flatMap(({ items }) => items);
  }

  get noteIds(): string[] {
    return this.#exchanges.flatMap(({ noteIds }) => [...noteIds]);
  }

  add(items: readonly ModelItem[], noteIds: ReadonlySet<string>): void {
    this.#exchanges.push({ items, noteIds });
  }

  clear(): void {
    this.#exchanges = [];
  }

  /**
   * Los ítems de `request` que caben. Lo que se quede fuera se olvida también aquí; `onDrop`
   * avisa de que el modelo ya no tiene delante algo que tenía.
   */
  fit(request: CompletionRequest, onDrop: () => void): ModelItem[] {
    const items = trimHistory(request.items, budgetOf(request));
    const kept = new Set(items);
    const remaining = this.#exchanges.filter((exchange) => kept.has(exchange.items[0]!));
    if (remaining.length < this.#exchanges.length) {
      this.#exchanges = remaining;
      onDrop();
    }
    return items;
  }
}
