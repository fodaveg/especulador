/**
 * La conversación con el modelo: el historial en memoria y `runChat` de Soplo con las
 * herramientas de specs. Cada turno sale como una serie de sucesos para la persona, en el
 * orden en que pasan; el texto no llega letra a letra, sino entero al cerrar cada vuelta.
 */
import { isTruncatingEnd, runChat, type ChatEnd } from '@fodaveg/soplo/chat';
import type { ModelItem, StreamingChatModel } from '@fodaveg/soplo/core';
import { deliverReads, forgetReads, type SpecSession } from '../specs/session';
import type { Motor } from './motor';
import { systemPrompt } from './prompt';
import { conversationTools } from './tools';
import type { PersonEvent, Turn } from './tools/tool';

const MAX_OUTPUT_TOKENS = 4096;
const MAX_ROUNDS = 8;

/** Un suceso del turno: lo que dice el modelo o lo que cuenta una herramienta. */
export type TurnEvent = { type: 'text'; text: string } | PersonEvent;

const TRUNCATED: TurnEvent = {
  type: 'problem',
  text: 'La respuesta se ha cortado por larga. Pide que siga, o que lo haga por partes.'
};
const NO_ANSWER: TurnEvent = { type: 'problem', text: 'Mistral ha terminado sin contestar nada. Prueba a decirlo de otra forma.' };

/** `model`; cada petición lleva dentro todo lo leído, así que al salir el modelo ya lo ha visto. */
const deliveringReads = (model: StreamingChatModel, session: SpecSession): StreamingChatModel => ({
  provider: model.provider,
  stream(request, options) {
    deliverReads(session);
    return model.stream(request, options);
  }
});

export class ChatSession {
  readonly #items: ModelItem[] = [];
  /** Lo que ha decidido la persona fuera del chat y el modelo tiene que saber en el próximo turno. */
  #news: string[] = [];

  constructor(private readonly createMotor: () => Promise<Motor>) {}

  tellModel(news: string): void {
    this.#news.push(news);
  }

  /** Corre un turno. Si falla, el historial queda como antes, y el modelo tendrá que volver a leer. */
  async *send(text: string, turn: Turn): AsyncGenerator<TurnEvent, void, undefined> {
    const motor = await this.createMotor();
    const message: ModelItem = {
      type: 'message',
      role: 'user',
      content: [...this.#news.map((news) => `[Aviso de Especulador: ${news}]`), text].join('\n\n')
    };
    try {
      const end = yield* this.#converse(motor, turn, [...this.#items, message]);
      this.#items.push(message, ...end.items);
      this.#news = [];
    } catch (error) {
      forgetReads(turn.session);
      throw error;
    }
  }

  async *#converse(motor: Motor, turn: Turn, items: ModelItem[]): AsyncGenerator<TurnEvent, ChatEnd, undefined> {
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

    const specTitle = turn.specId ? ((await turn.api.vault.noteRead(turn.specId))?.title ?? null) : null;
    const tools = conversationTools(turn, (event) => waiting.push(event));
    const request = { model: motor.modelName, systemPrompt: systemPrompt(specTitle), items, maxOutputTokens: MAX_OUTPUT_TOKENS };
    const model = deliveringReads(motor.model, turn.session);
    for await (const event of runChat({ model, tools }, request, { maxRounds: MAX_ROUNDS })) {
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
}
