/**
 * La conversación con el modelo: el historial en memoria y `runChat` de Soplo con las
 * herramientas de specs. Cada turno sale como una serie de sucesos para la persona, en el
 * orden en que pasan; el texto no llega letra a letra, sino entero al cerrar cada vuelta.
 */
import { runChat, type ChatEnd } from '@fodaveg/soplo/chat';
import type { ModelItem, StreamingChatModel } from '@fodaveg/soplo/core';
import { SPEC_INTERVIEW_MAX_ROUNDS } from '@fodaveg/soplo/tasks';
import { deliverReads, forgetReads, forgetSeen, type SpecSession } from '../specs/session';
import { readNote, titleOrUntitled } from '../specs/store';
import { namingExcluded } from './excluded';
import { ChatHistory, closedReply, seenText } from './history';
import { CHOSEN_BY_HOST } from './motor';
import { systemPrompt } from './prompt';
import { conversationTools } from './tools';
import type { PersonEvent, Turn, Write } from './tools/tool';

/** Un suceso del turno: lo que dice el modelo o lo que cuenta una herramienta. */
export type TurnEvent = { type: 'text'; text: string } | PersonEvent;

/** El modelo de un turno; `noteIds` da las notas cuyo contenido va en cada petición. */
export type MotorFactory = (noteIds: () => readonly string[]) => StreamingChatModel;

/** Qué se dice cuando la respuesta queda a medias, según el tope que la ha cortado. */
const CUT_SHORT: Partial<Record<ChatEnd['reason'], TurnEvent>> = {
  max_output: { type: 'problem', text: 'La respuesta se ha cortado por larga. Pide que siga, o que lo haga por partes.' },
  max_rounds: {
    type: 'problem',
    text: 'La IA ha dado demasiadas vueltas y se ha parado sin terminar. Mira la nota y pide solo lo que falte.'
  }
};
const NO_ANSWER: TurnEvent = { type: 'problem', text: 'La IA ha terminado sin contestar nada. Prueba a decirlo de otra forma.' };

/**
 * `model` con cada petición recortada a lo que cabe. Lo que va en ella es lo que el modelo tiene
 * delante: si algo se ha caído tiene que volver a leer, y lo leído ahora cuenta como visto.
 */
const fittingHistory = (model: StreamingChatModel, history: ChatHistory, session: SpecSession): StreamingChatModel => ({
  provider: model.provider,
  stream(request, options) {
    const items = history.fit(request, () => forgetSeen(session));
    deliverReads(session);
    return model.stream({ ...request, items }, options);
  }
});

/** Algo decidido fuera del chat sobre una nota, cuyo título va en el aviso. */
interface News {
  readonly text: string;
  readonly noteId: string;
}

/** Lo que un turno va dejando mientras corre. */
interface TurnRecord {
  /** Las notas cuyo contenido entra en la conversación. */
  readonly noteIds: Set<string>;
  readonly writes: Write[];
  /** Lo que ha visto la persona que no sea texto del modelo. */
  readonly seen: string[];
}

export class ChatSession {
  readonly #history = new ChatHistory();
  /**
   * Las notas cuyo contenido ha entrado en la conversación. Solo crece: un turno que se sigue
   * enviando puede resumir lo leído en otro que ya se ha recortado.
   */
  readonly #declared = new Set<string>();
  /** Lo que el modelo tiene que saber en el próximo turno y no está en el historial. */
  #news: News[] = [];

  constructor(private readonly createMotor: MotorFactory) {}

  tellModel(text: string, noteId: string): void {
    this.#news.push({ text, noteId });
  }

  /** Empieza de cero: sin historial, sin notas leídas y sin avisos pendientes. */
  reset(): void {
    this.#history.clear();
    this.#declared.clear();
    this.#news = [];
  }

  /**
   * Corre un turno. Si falla, no queda en el historial: el modelo tendrá que volver a leer y en el
   * próximo turno sabrá lo que sí se escribió.
   */
  async *send(text: string, turn: Turn): AsyncGenerator<TurnEvent, void, undefined> {
    const record: TurnRecord = { noteIds: new Set(this.#news.map(({ noteId }) => noteId)), writes: [], seen: [] };
    const noteIds = (): string[] => [...new Set([...this.#declared, ...record.noteIds])];
    const model = fittingHistory(this.createMotor(noteIds), this.#history, turn.session);
    const message: ModelItem = {
      type: 'message',
      role: 'user',
      content: [...this.#news.map((news) => `[Aviso de Especulador: ${news.text}]`), text].join('\n\n')
    };
    try {
      const end = yield* this.#converse(model, turn, [...this.#history.items, message], record);
      this.#history.add([message, ...closedReply(end, record.seen)]);
      for (const noteId of record.noteIds) this.#declared.add(noteId);
      this.#news = [];
    } catch (error) {
      forgetReads(turn.session);
      await this.#tellWrites(turn.api, record.writes);
      throw await namingExcluded(error, turn.api, noteIds());
    }
  }

  /** Lo escrito en un turno que ha fallado, para que el siguiente sepa qué está hecho y en qué spec. */
  async #tellWrites(api: Turn['api'], writes: readonly Write[]): Promise<void> {
    for (const { noteId, text } of writes) {
      // Si no se puede leer, se cuenta sin el nombre: perder el aviso haría repetir la escritura.
      const read = await readNote(api, noteId).catch(() => null);
      const where = read?.kind === 'ok' ? ` en la spec «${titleOrUntitled(read.note.title)}»` : '';
      this.tellModel(`un turno falló, pero esto ya quedó hecho y guardado${where}: ${text}`, noteId);
    }
  }

  async *#converse(
    model: StreamingChatModel,
    turn: Turn,
    items: ModelItem[],
    record: TurnRecord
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
      tell: (event) => {
        waiting.push(event);
        record.seen.push(seenText(event));
      },
      include: (noteId) => record.noteIds.add(noteId),
      wrote: (write) => record.writes.push(write)
    });
    const instructions = await this.#instructions(turn);
    if (instructions.noteId) record.noteIds.add(instructions.noteId);
    const request = { ...CHOSEN_BY_HOST, systemPrompt: instructions.systemPrompt, items };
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
    const cut = CUT_SHORT[end.reason];
    if (cut) yield cut;
    else if (silent) yield NO_ANSWER;
    return end;
  }

  /** Las instrucciones del turno y, si nombran la spec activa, su nota: el título viaja en ellas. */
  async #instructions(turn: Turn): Promise<{ systemPrompt: string; noteId?: string }> {
    const spec = turn.specId ? await readNote(turn.api, turn.specId) : null;
    return { systemPrompt: systemPrompt(spec), ...(spec?.kind === 'ok' ? { noteId: spec.note.id } : {}) };
  }
}
