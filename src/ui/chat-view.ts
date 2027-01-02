/**
 * Vista del chat: los mensajes, el campo de texto y el estado. Solo pinta y avisa de lo que
 * hace la persona; quién puede hablar en cada momento lo decide `conversation.ts`.
 */
import { buildChoiceCard, type ChoiceCard } from './choice-card';
import { button, element, icon, isSpent, listen, spend, type IconName } from './dom';
import { renderMarkdown, type OpenLink } from './markdown';

export type MessageKind = 'user' | 'assistant' | 'tool-ok' | 'tool-warn' | 'error';

/** Un botón dentro de un mensaje: vale una sola vez; si vuelve a hacer falta, llega otro mensaje. */
export interface MessageAction {
  readonly label: string;
  run(): void;
}

/** Lo que necesita una conversación para mostrarse. */
export interface ChatScreen {
  say(kind: MessageKind, text: string, ...actions: MessageAction[]): void;
  ask(card: ChoiceCard): void;
  /** Un texto largo para copiar a mano, con su botón. */
  offerText(label: string, text: string, copy: () => void): void;
  /** Quita todos los mensajes. */
  clear(): void;
  /** Con un texto, nadie más puede hablar hasta que se pase `null`. */
  setBusy(label: string | null): void;
}

/** Icono por tipo de mensaje: el estado nunca va solo por color. */
const STATUS_ICONS: Partial<Record<MessageKind, IconName>> = {
  'tool-ok': 'check',
  'tool-warn': 'triangleAlert',
  error: 'triangleAlert'
};

/** Alto máximo del campo, unas 6 líneas; a partir de ahí se desplaza por dentro. */
const MAX_INPUT_HEIGHT = 132;

export class ChatView implements ChatScreen {
  readonly root: HTMLElement;
  readonly #messages: HTMLElement;
  readonly #status: HTMLElement;
  readonly #input: HTMLTextAreaElement;
  readonly #sendButton: HTMLButtonElement;
  readonly #openLink: OpenLink;
  #busy = false;
  /** Si la persona estaba en el chat al empezar: a quien ya escribe en la nota no se le quita el cursor. */
  #ownedFocus = false;

  constructor(doc: Document, onSend: (text: string) => void, openLink: OpenLink) {
    this.#openLink = openLink;
    this.#messages = element(doc, 'div', 'esp-chat-messages');
    this.#messages.setAttribute('role', 'log');
    this.#messages.setAttribute('aria-live', 'polite');
    this.#status = element(doc, 'div', 'esp-chat-status');
    this.#status.setAttribute('aria-live', 'polite');

    this.#input = element(doc, 'textarea', 'esp-chat-input');
    this.#input.rows = 1;
    this.#input.placeholder = '¿Qué quieres especificar?';
    this.#input.setAttribute('aria-label', 'Mensaje para el chat');
    // Sin formulario: el marco de Hebra no lleva `allow-forms` y en Chromium nunca llega `submit`.
    const send = (): void => this.#send(onSend);
    this.#sendButton = button(doc, 'esp-button esp-send', send, 'Enviar');
    this.#listenToInput(send);
    const composer = element(doc, 'div', 'esp-chat-composer', this.#input, this.#sendButton);
    this.root = element(doc, 'div', 'esp-chat-view', this.#messages, this.#status, composer);
  }

  #send(onSend: (text: string) => void): void {
    const text = this.#input.value.trim();
    if (!text || this.#busy) return;
    this.#input.value = '';
    this.fitInput();
    onSend(text);
  }

  #listenToInput(send: () => void): void {
    listen(this.#input, 'input', () => this.fitInput());
    listen(this.#input, 'keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      send();
    });
  }

  /** Ajusta el alto del campo a su texto. También al montar: en un panel estrecho el texto de ayuda envuelve. */
  fitInput(): void {
    this.#input.style.height = 'auto';
    this.#input.style.height = `${Math.min(this.#input.scrollHeight, MAX_INPUT_HEIGHT)}px`;
  }

  say(kind: MessageKind, text: string, ...actions: MessageAction[]): void {
    const doc = this.root.ownerDocument;
    const bubble = element(doc, 'div', `esp-msg esp-msg-${kind}`);
    const iconName = STATUS_ICONS[kind];
    if (iconName) {
      const status = icon(doc, iconName);
      status.classList.add('esp-msg-icon');
      bubble.append(status);
    }
    // Solo lo del modelo es Markdown: lo de la persona y los avisos salen como se escribieron.
    bubble.append(kind === 'assistant' ? this.#markdown(text, 'esp-msg-text') : element(doc, 'span', 'esp-msg-text', text));
    if (kind === 'error') bubble.setAttribute('role', 'alert');
    if (actions.length > 0) bubble.append(this.#actionRow(actions));
    this.#append(bubble);
  }

  #markdown(text: string, className: string): HTMLElement {
    const doc = this.root.ownerDocument;
    return element(doc, 'div', `${className} esp-md`, ...renderMarkdown(doc, text, this.#openLink));
  }

  #actionRow(actions: readonly MessageAction[]): HTMLElement {
    const doc = this.root.ownerDocument;
    const buttons = actions.map(({ label, run }) => {
      const onClick = (): void => {
        spend(el);
        run();
      };
      const el = button(doc, 'esp-button', onClick, label);
      return el;
    });
    return element(doc, 'span', 'esp-msg-actions', ...buttons);
  }

  ask(card: ChoiceCard): void {
    const doc = this.root.ownerDocument;
    const question = card.textFormat === 'markdown' ? this.#markdown(card.text, 'esp-options-text') : undefined;
    this.#append(element(doc, 'div', 'esp-msg esp-msg-assistant esp-msg-card', buildChoiceCard(doc, card, question)));
  }

  offerText(label: string, text: string, copy: () => void): void {
    const doc = this.root.ownerDocument;
    const field = element(doc, 'textarea', 'esp-chat-input esp-copy-text');
    field.readOnly = true;
    field.rows = 8;
    field.value = text;
    field.setAttribute('aria-label', label);
    this.#append(
      element(doc, 'div', 'esp-msg esp-msg-assistant esp-msg-card', label, field, button(doc, 'esp-button', copy, 'Copiar'))
    );
  }

  clear(): void {
    this.#messages.replaceChildren();
  }

  setBusy(label: string | null): void {
    const { activeElement } = this.root.ownerDocument;
    this.#busy = label !== null;
    if (this.#busy) this.#ownedFocus = this.root.contains(activeElement);
    this.#status.textContent = label ?? '';
    this.#input.disabled = this.#busy;
    this.#sendButton.disabled = this.#busy;
    this.#disableActions();
    if (!this.#busy && this.#ownedFocus && this.root.ownerDocument.hasFocus()) this.#input.focus();
  }

  /** Los botones de los mensajes también hablan con el modelo: se apagan con el resto. */
  #disableActions(): void {
    for (const el of this.#messages.querySelectorAll('button')) {
      el.disabled = this.#busy || isSpent(el);
    }
  }

  #append(message: HTMLElement): void {
    this.#messages.append(message);
    this.#disableActions();
    message.scrollIntoView({ block: 'end' });
  }
}
