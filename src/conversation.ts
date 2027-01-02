/**
 * Lleva la conversación en pantalla: una sola cosa a la vez, venga de un mensaje, de una
 * opción pinchada, de «Reintentar» o de un conflicto por resolver.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { ChatSession, TurnEvent } from './agent/chat';
import { saveOutcome } from './agent/tools/save-outcome';
import type { Turn } from './agent/tools/tool';
import { canRetry, errorText } from './errors';
import { diffText } from './specs/diff';
import { forgetConversation, type SpecConflict } from './specs/session';
import {
  acceptConflict,
  appendDecision,
  conflictCopyText,
  decisionRecordedText,
  discardConflict,
  unreadableText
} from './specs/store';
import type { SpecDesk } from './spec-desk';
import type { ChatScreen, MessageAction } from './ui/chat-view';
import { markdownQuestion, plainQuestion } from './ui/choice-card';

const WELCOME =
  'Hola. Abre una spec en el editor (o crea una con +) y la entrevistamos aquí: la voy escribiendo en la nota mientras hablamos.';

export interface ConversationDeps {
  readonly api: HebraPluginApi;
  readonly desk: SpecDesk;
  readonly chat: ChatSession;
  readonly screen: ChatScreen;
  /** El chat ha creado una spec y ya es la activa. */
  onSpecCreated(): void;
  /** Empieza o acaba algo que habla con el modelo. */
  onBusyChange(busy: boolean): void;
}

type Painters = { [Type in TurnEvent['type']]: (event: Extract<TurnEvent, { type: Type }>, turn: Turn) => void };

export class Conversation {
  #busy = false;

  constructor(private readonly deps: ConversationDeps) {}

  readonly #painters: Painters = {
    text: ({ text }) => this.deps.screen.say('assistant', text),
    done: ({ text }) => this.deps.screen.say('tool-ok', text),
    problem: ({ text }) => this.deps.screen.say('tool-warn', text),
    created: ({ noteId, title }) => {
      this.deps.screen.say('tool-ok', `Spec «${title}» creada.`);
      this.deps.desk.open(noteId);
      this.deps.onSpecCreated();
    },
    question: ({ pregunta, opciones }, { specId }) =>
      this.deps.screen.ask({
        question: markdownQuestion(pregunta),
        choices: opciones.map(({ texto, recommended }) => ({
          label: texto,
          recommended,
          pick: () => void this.#answer(pregunta, texto, specId)
        })),
        hint: 'O escribe tu respuesta abajo (texto libre).'
      }),
    conflict: ({ conflict }) => this.#askAbout(conflict)
  };

  greet(): void {
    this.deps.screen.say('assistant', WELCOME);
  }

  /** Borra la conversación y empieza otra. Con un turno en marcha no hace nada. */
  restart(): void {
    if (this.#busy) return;
    this.deps.chat.reset();
    forgetConversation(this.deps.desk.session);
    this.deps.screen.clear();
    this.greet();
  }

  send(text: string): Promise<void> {
    const turn = this.deps.desk.startTurn(this.deps.desk.session.activeId);
    return this.#exclusively(turn.specId, async () => {
      this.deps.screen.say('user', text);
      await this.#runTurn(text, turn);
    });
  }

  /** La persona pincha una opción: se apunta en la spec de la PREGUNTA y sigue la conversación. */
  #answer(pregunta: string, respuesta: string, specId: string | null): Promise<void> {
    return this.#exclusively(specId, async () => {
      this.deps.screen.say('user', respuesta);
      const turn = this.deps.desk.startTurn(specId);
      if (specId) await this.#recordDecision(turn, specId, pregunta, respuesta);
      await this.#runTurn(respuesta, turn);
    });
  }

  async #recordDecision(turn: Turn, specId: string, pregunta: string, respuesta: string): Promise<void> {
    try {
      const result = await appendDecision(turn.api, turn.session, specId, pregunta, respuesta);
      const { person, status, output } = saveOutcome(result, specId, () => decisionRecordedText(pregunta));
      // Con `prepared`, `registrar_decision` cerraría el turno sin que nadie le conteste a la persona.
      turn.pickedDecision = { status: status === 'prepared' ? 'unresolved' : status, output };
      if (person) this.#show(person, turn);
    } catch (error) {
      this.deps.screen.say('tool-warn', `No se ha podido registrar la decisión: ${errorText(error)}`);
    }
  }

  async #runTurn(text: string, turn: Turn): Promise<void> {
    try {
      for await (const event of this.deps.chat.send(text, turn)) this.#show(event, turn);
    } catch (error) {
      const retry: MessageAction = {
        label: 'Reintentar',
        run: () => void this.#exclusively(turn.specId, () => this.#runTurn(text, turn))
      };
      this.deps.screen.say('error', errorText(error), ...(canRetry(error) ? [retry] : []));
    }
  }

  #show(event: TurnEvent, turn: Turn): void {
    (this.#painters[event.type] as (event: TurnEvent, turn: Turn) => void)(event, turn);
  }

  /** Las tres salidas de specs/02. Hasta que elija una, el chat no escribe en esa nota. */
  #askAbout(conflict: SpecConflict): void {
    const choice = (label: string, decide: (conflict: SpecConflict) => Promise<void>) => ({
      label,
      pick: () => void this.#decide(conflict, decide)
    });
    this.deps.screen.ask({
      question: plainQuestion(
        `Has cambiado «${conflict.title}» mientras el chat trabajaba. No he escrito nada. Esto es lo que quería cambiar sobre tu texto de ahora:`
      ),
      detail: diffText(conflict.current.body, conflict.proposed),
      choices: [
        choice('Mantener lo mío', async (pending) => this.#keepMine(pending)),
        choice('Aceptar lo del chat', (pending) => this.#acceptChat(pending)),
        choice('Fusionar a mano', async (pending) => this.#mergeByHand(pending))
      ]
    });
  }

  /** Si la decisión no se puede aplicar, se vuelve a preguntar: el conflicto sigue pendiente. */
  #decide(conflict: SpecConflict, decide: (conflict: SpecConflict) => Promise<void>): Promise<void> {
    return this.#exclusively(conflict.noteId, async () => {
      try {
        await decide(conflict);
      } catch (error) {
        this.deps.screen.say('tool-warn', `No se ha podido: ${errorText(error)}`);
        this.#askAbout(conflict);
      }
    });
  }

  #keepMine({ noteId, title }: SpecConflict): void {
    discardConflict(this.deps.desk.session, noteId);
    this.deps.chat.tellModel(`en «${title}» la persona se ha quedado con su texto y ha descartado tu cambio. Léela otra vez antes de escribir.`, noteId);
    this.deps.screen.say('tool-ok', 'Se queda tu texto. El cambio del chat se descarta.');
  }

  async #acceptChat(conflict: SpecConflict): Promise<void> {
    const { api, desk, chat, screen } = this.deps;
    const result = await acceptConflict(api, desk.session, conflict);
    if (result.kind === 'saved') {
      chat.tellModel(`en «${conflict.title}» la persona ha aceptado tu cambio y ya está guardado. Léela otra vez antes de escribir.`, conflict.noteId);
      screen.say('tool-ok', 'Cambio del chat guardado sobre tu texto.');
    } else if (result.kind === 'conflict') {
      screen.say('tool-warn', 'La nota ha vuelto a cambiar y no he escrito nada. Mira cómo quedaría ahora.');
      this.#askAbout(result.conflict);
    } else if (result.kind === 'decisions') {
      chat.tellModel(`tu cambio en «${conflict.title}» se ha descartado porque ahora cambiaría la sección Decisiones. Léela otra vez antes de escribir.`, conflict.noteId);
      const copy = result.copyOf === undefined ? '' : ` ${conflictCopyText(result.copyOf)}`;
      this.#drop(conflict, `No he guardado el cambio del chat: con tu texto de ahora cambiaría la sección Decisiones, que solo cambia al registrar una decisión. Se queda tu texto.${copy}`);
    } else {
      this.#drop(conflict, `${unreadableText(result)} El cambio del chat no se ha guardado.`);
    }
  }

  /** El cambio del chat ya no se puede aplicar: se descarta y la persona lee por qué. */
  #drop({ noteId }: SpecConflict, warning: string): void {
    discardConflict(this.deps.desk.session, noteId);
    this.deps.screen.say('tool-warn', warning);
  }

  #mergeByHand({ noteId, title, proposed }: SpecConflict): void {
    const { api, desk, chat, screen } = this.deps;
    discardConflict(desk.session, noteId);
    chat.tellModel(`en «${title}» la persona va a fusionar tu cambio a mano. Léela otra vez antes de escribir.`, noteId);
    desk.open(noteId);
    screen.offerText('Así quedaría con el cambio del chat. Copia lo que quieras a la nota:', proposed, () =>
      void api.clipboard.writeText(proposed).then(
        () => api.ui.notice('Especulador: texto copiado'),
        (error: unknown) => api.ui.notice(`Especulador: no se ha podido copiar (${errorText(error)})`)
      )
    );
  }

  async #exclusively(specId: string | null, task: () => Promise<void>): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    this.deps.onBusyChange(true);
    const title = this.deps.desk.titleOf(specId);
    this.deps.screen.setBusy(title ? `Escribiendo en «${title}»…` : 'Pensando…');
    try {
      await task();
    } finally {
      this.#busy = false;
      this.deps.onBusyChange(false);
      this.deps.screen.setBusy(null);
    }
  }
}
