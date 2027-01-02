/**
 * La conversación con el modelo, una por spec (`threads.ts`), y `runChat` de Soplo con las
 * herramientas de specs. Cada turno sale como una serie de sucesos para la persona, en el
 * orden en que pasan; el texto no llega letra a letra, sino entero al cerrar cada vuelta.
 */
import { runChat, type ChatEnd } from '@fodaveg/soplo/chat';
import type { ModelItem, StreamingChatModel } from '@fodaveg/soplo/core';
import { SPEC_INTERVIEW_MAX_ROUNDS } from '@fodaveg/soplo/tasks';
import { deliverReads, forgetReads, forgetSeen } from '../specs/session';
import { readNote, titleOrUntitled, type ReadResult } from '../specs/store';
import { namingExcluded } from './excluded';
import { closedReply, seenText } from './history';
import { CHOSEN_BY_HOST } from './motor';
import { systemPrompt } from './prompt';
import { SpecThreads } from './threads';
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

/** Lo que lee la persona cuando su mensaje va sobre otra spec que el anterior. */
const switchedTo = (spec: ReadResult | null): TurnEvent[] =>
  spec === null || spec.kind === 'missing'
    ? []
    : [
        {
          type: 'done',
          text: `Ahora hablamos de «${titleOrUntitled(spec.kind === 'ok' ? spec.note.title : spec.title)}». No tengo en cuenta lo hablado de otras specs.`
        }
      ];

/**
 * `model` con cada petición hecha de lo hablado sobre la spec del turno, que `crear_spec` puede
 * cambiar a medias, y recortada a lo que cabe. De `request` solo se toma lo del turno en curso, que
 * empieza en `turnStart`. Lo que va en ella es lo que el modelo tiene delante: si algo se ha caído
 * tiene que volver a leer, y lo leído ahora cuenta como visto.
 */
const fromThread = (model: StreamingChatModel, threads: SpecThreads, turn: Turn, turnStart: number): StreamingChatModel => ({
  provider: model.provider,
  stream(request, options) {
    const { history } = threads.of(turn.specId);
    const whole = { ...request, items: [...history.items, ...request.items.slice(turnStart)] };
    const items = history.fit(whole, () => forgetSeen(turn.session));
    deliverReads(turn.session);
    return model.stream({ ...request, items }, options);
  }
});

/** Lo que un turno va dejando mientras corre. */
interface TurnRecord {
  /** Las notas cuyo contenido entra en la conversación. */
  readonly noteIds: Set<string>;
  readonly writes: Write[];
  /** Lo que ha visto la persona que no sea texto del modelo. */
  readonly seen: string[];
}

export class ChatSession {
  readonly #threads = new SpecThreads();

  constructor(private readonly createMotor: MotorFactory) {}

  /** `noteId` es la spec de la que trata: el aviso espera a su conversación. */
  tellModel(text: string, noteId: string): void {
    this.#threads.of(noteId).news.push(text);
  }

  /** Empieza de cero: sin historiales, sin notas leídas y sin avisos pendientes. */
  reset(): void {
    this.#threads.clear();
  }

  /**
   * Corre un turno en la conversación de su spec. Si falla, no queda en el historial: el modelo
   * tendrá que volver a leer y en el próximo turno sabrá lo que sí se escribió.
   */
  async *send(text: string, turn: Turn): AsyncGenerator<TurnEvent, void, undefined> {
    const changed = this.#threads.enter(turn.specId);
    // Lo leído en otra conversación no está delante del modelo en esta.
    if (changed) forgetReads(turn.session);
    const thread = this.#threads.of(turn.specId);
    const news = thread.news.map((pending) => `[Aviso de Especulador: ${pending}]`);
    const record: TurnRecord = { noteIds: new Set(news.length > 0 && turn.specId ? [turn.specId] : []), writes: [], seen: [] };
    const noteIds = (): string[] => [...new Set([...this.#threads.of(turn.specId).declared, ...record.noteIds])];
    const model = fromThread(this.createMotor(noteIds), this.#threads, turn, thread.history.items.length);
    const message: ModelItem = { type: 'message', role: 'user', content: [...news, text].join('\n\n') };
    try {
      const spec = turn.specId ? await readNote(turn.api, turn.specId) : null;
      if (changed) yield* switchedTo(spec);
      const end = yield* this.#converse(model, turn, spec, [...thread.history.items, message], record);
      // La spec del turno puede no ser ya la del principio.
      const { history, declared } = this.#threads.of(turn.specId);
      history.add([message, ...closedReply(end, record.seen)]);
      for (const noteId of record.noteIds) declared.add(noteId);
      thread.news = [];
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
    spec: ReadResult | null,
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

    const origin = turn.specId;
    const tools = conversationTools(turn, {
      tell: (event) => {
        if (event.type === 'created') this.#threads.created(event.noteId, origin);
        waiting.push(event);
        record.seen.push(seenText(event));
      },
      include: (noteId) => record.noteIds.add(noteId),
      wrote: (write) => record.writes.push(write)
    });
    // Las instrucciones nombran la spec activa: el título viaja en ellas y su nota se declara.
    if (spec?.kind === 'ok') record.noteIds.add(spec.note.id);
    const request = { ...CHOSEN_BY_HOST, systemPrompt: systemPrompt(spec), items };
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
}
