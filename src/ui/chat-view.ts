/**
 * Vista del chat (ESP-4): mensajes, input con envío y estados de error con reintento.
 * Sin streaming token a token: cada respuesta se pinta completa al final del turno.
 */
export interface ChatViewRefs {
  readonly root: HTMLElement;
  readonly messages: HTMLElement;
  readonly input: HTMLTextAreaElement;
  readonly sendButton: HTMLButtonElement;
  readonly status: HTMLElement;
}

export type MessageKind = 'user' | 'assistant' | 'tool-ok' | 'tool-warn' | 'error';

export function buildChatView(
  doc: Document,
  handlers: {
    onSend(text: string): Promise<void>;
    onRetry(text: string): Promise<void>;
    /** Texto de estado mientras el turno corre (p. ej. «Escribiendo en «X»…»). */
    busyLabel?: () => string;
  }
): ChatViewRefs {
  const root = doc.createElement('div');
  root.className = 'esp-chat-view';

  const messages = doc.createElement('div');
  messages.className = 'esp-chat-messages';
  messages.setAttribute('role', 'log');
  messages.setAttribute('aria-live', 'polite');

  const status = doc.createElement('div');
  status.className = 'esp-chat-status';
  status.setAttribute('aria-live', 'polite');

  const form = doc.createElement('form');
  form.className = 'esp-chat-form';
  const input = doc.createElement('textarea');
  input.className = 'esp-chat-input';
  input.rows = 2;
  input.placeholder = 'Cuéntame qué quieres especificar…';
  input.setAttribute('aria-label', 'Mensaje para el chat');
  const sendButton = doc.createElement('button');
  sendButton.type = 'submit';
  sendButton.className = 'esp-button esp-send';
  sendButton.textContent = 'Enviar';
  form.append(input, sendButton);

  let lastText = '';
  let busy = false;

  const submit = async (): Promise<void> => {
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true;
    lastText = text;
    input.value = '';
    input.disabled = true;
    sendButton.disabled = true;
    status.textContent = handlers.busyLabel?.() ?? 'Pensando…';
    addMessage(refs, 'user', text);
    try {
      await handlers.onSend(text);
    } finally {
      busy = false;
      input.disabled = false;
      sendButton.disabled = false;
      status.textContent = '';
      input.focus();
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submit();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  });

  root.append(messages, status, form);

  const refs: ChatViewRefs = { root, messages, input, sendButton, status };

  // Reintento de errores: la burbuja de error guarda el texto que falló.
  refs.root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.classList.contains('esp-retry')) {
      void handlers.onRetry(lastText);
    }
  });

  return refs;
}

export function addMessage(refs: ChatViewRefs, kind: MessageKind, text: string): void {
  const doc = refs.messages.ownerDocument;
  const bubble = doc.createElement('div');
  bubble.className = `esp-msg esp-msg-${kind}`;
  bubble.textContent = text;
  if (kind === 'error') {
    const retry = doc.createElement('button');
    retry.type = 'button';
    retry.className = 'esp-button esp-retry';
    retry.textContent = 'Reintentar';
    bubble.append(retry);
  }
  refs.messages.append(bubble);
  bubble.scrollIntoView({ block: 'end' });
}

export function setStatus(refs: ChatViewRefs, text: string): void {
  refs.status.textContent = text;
}

export interface OptionItem {
  texto: string;
  recommended: boolean;
}

/**
 * Pregunta con opciones pinchables (ESP-5). Al pinchar, los botones se deshabilitan
 * (una sola respuesta), se pinta la opción como mensaje de usuario y se avisa con
 * onPick. La respuesta en texto libre sigue siendo el input de abajo.
 */
export function addOptionsMessage(
  refs: ChatViewRefs,
  pregunta: string,
  opciones: OptionItem[],
  onPick: (texto: string) => void
): void {
  const doc = refs.messages.ownerDocument;
  const bubble = doc.createElement('div');
  bubble.className = 'esp-msg esp-msg-assistant esp-options';

  const question = doc.createElement('p');
  question.textContent = pregunta;
  bubble.append(question);

  const list = doc.createElement('div');
  list.className = 'esp-options-list';
  for (const option of opciones) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = option.recommended
      ? 'esp-button esp-option esp-option-recommended'
      : 'esp-button esp-option';
    button.textContent = option.recommended ? `★ ${option.texto}` : option.texto;
    button.addEventListener('click', () => {
      list.querySelectorAll('button').forEach((b) => {
        b.disabled = true;
      });
      const chosen = doc.createElement('div');
      chosen.className = 'esp-msg esp-msg-user';
      chosen.textContent = option.texto;
      refs.messages.append(chosen);
      chosen.scrollIntoView({ block: 'end' });
      onPick(option.texto);
    });
    list.append(button);
  }
  bubble.append(list);

  const hint = doc.createElement('p');
  hint.className = 'esp-placeholder';
  hint.textContent = 'O escribe tu respuesta abajo (texto libre).';
  bubble.append(hint);

  refs.messages.append(bubble);
  bubble.scrollIntoView({ block: 'end' });
}
