/**
 * La conversación con el modelo: el historial en memoria y `runChat` de Soplo con las
 * herramientas de specs. Cada turno sale como una serie de sucesos para la persona, en el
 * orden en que pasan; el texto no llega letra a letra, sino entero al cerrar cada vuelta.
 */
import { isTruncatingEnd, runChat, type ChatEnd } from '@fodaveg/soplo/chat';
import type { ModelItem, StreamingChatModel } from '@fodaveg/soplo/core';
import { SPEC_INTERVIEW_MAX_ROUNDS } from '@fodaveg/soplo/tasks';
import { deliverReads, forgetReads, type SpecSession } from '../specs/session';
import { readNote } from '../specs/store';
import { CHOSEN_BY_HOST } from './motor';
import { systemPrompt } from './prompt';
import { conversationTools } from './tools';
import type { PersonEvent, Turn } from './tools/tool';

/** Un suceso del turno: lo que dice el modelo o lo que cuenta una herramienta. */
export type TurnEvent = { type: 'text'; text: string } | PersonEvent;

/** El modelo de un turno; `noteIds` da las notas cuyo contenido va en cada petición. */
export type MotorFactory = (noteIds: () => readonly string[]) => StreamingChatModel;

const TRUNCATED: TurnEvent = {
  type: 'problem',
  text: 'La respuesta se ha cortado por larga. Pide que siga, o que lo haga por partes.'
};
const NO_ANSWER: TurnEvent = { type: 'problem', text: 'La IA ha terminado sin contestar nada. Prueba a decirlo de otra forma.' };

/** `model`; cada petición lleva dentro todo lo leído, así que al salir el modelo ya lo ha visto. */
const deliveringReads = (model: StreamingChatModel, session: SpecSession): StreamingChatModel => ({
  provider: model.provider,
  stream(request, options) {
    deliverReads(session);
    return model.stream(request, options);
  }
});

/** Algo decidido fuera del chat sobre una nota, cuyo título va en el aviso. */
interface News {
  readonly text: string;
  readonly noteId: string;
}

export class ChatSession {
  readonly #items: ModelItem[] = [];
  /** Las notas cuyo contenido está en el historial. */
  #noteIds: ReadonlySet<string> = new Set();
  /** Lo que ha decidido la persona fuera del chat y el modelo tiene que saber en el próximo turno. */
  #news: News[] = [];

  constructor(private readonly createMotor: MotorFactory) {}

  tellModel(text: string, noteId: string): void {
    this.#news.push({ text, noteId });
  }

  /** Empieza de cero: sin historial, sin notas leídas y sin avisos pendientes. */
  reset(): void {
    this.#items.length = 0;
    this.#noteIds = new Set();
    this.#news = [];
  }

  /** Corre un turno. Si falla, el historial queda como antes, y el modelo tendrá que volver a leer. */
  async *send(text: string, turn: Turn): AsyncGenerator<TurnEvent, void, undefined> {
    const noteIds = new Set([...this.#noteIds, ...this.#news.map(({ noteId }) => noteId)]);
    const model = deliveringReads(this.createMotor(() => [...noteIds]), turn.session);
    const message: ModelItem = {
      type: 'message',
      role: 'user',
      content: [...this.#news.map((news) => `[Aviso de Especulador: ${news.text}]`), text].join('\n\n')
    };
    try {
      const end = yield* this.#converse(model, turn, [...this.#items, message], noteIds);
      this.#items.push(message, ...end.items);
      this.#noteIds = noteIds;
      this.#news = [];
    } catch (error) {
      forgetReads(turn.session);
      throw error;
    }
  }

  async *#converse(
    model: StreamingChatModel,
    turn: Turn,
    items: ModelItem[],
    noteIds: Set<string>
  ): AsyncGenerator<TurnEvent, ChatEnd, undefined> {
    const waiting: TurnEvent[] = [];
    let text = '';
    let silent = true;
    let end: ChatEnd | undefined;
    /** Lo dicho hasta ahora: primero el texto de la vuelta y luego lo que hicieron sus herramientas. */
    function* flush(): Generator<TurnEvent> {
      const said: TurnEvent[] = text.trim() === '' ? [] : [{ type: 'text', text: text.trim() }];
      text = '';
      const events = [...said, ...waiting.splice(0)];
      if (events.length > 0) silent = false;
      yield* events;
    }

    const tools = conversationTools(turn, {
      tell: (event) => waiting.push(event),
      include: (noteId) => noteIds.add(noteId)
    });
    const request = { ...CHOSEN_BY_HOST, systemPrompt: await this.#systemPrompt(turn, noteIds), items };
    for await (const event of runChat({ model, tools }, request, { maxRounds: SPEC_INTERVIEW_MAX_ROUNDS })) {
      if (event.type === 'text_delta') text += event.delta;
      else if (event.type === 'chat_end') end = event;
      else if (event.type === 'tool_result') yield* flush();
      else if (event.type === 'tool_error') {
        waiting.push({ type: 'problem', text: `El chat no ha podido completar una acción (${event.invocation.name}).` });
        yield* flush();
      }
    }
    yield* flush();
    if (!end) throw new Error('La conversación ha terminado sin cerrarse.');
    if (isTruncatingEnd(end.reason)) yield TRUNCATED;
    else if (silent) yield NO_ANSWER;
    return end;
  }

  /** Las instrucciones del turno. El título de la spec activa viaja en ellas, así que su nota cuenta. */
  async #systemPrompt(turn: Turn, noteIds: Set<string>): Promise<string> {
    const spec = turn.specId ? await readNote(turn.api, turn.specId) : null;
    if (spec?.kind === 'ok') noteIds.add(spec.note.id);
    return systemPrompt(spec);
  }
}
