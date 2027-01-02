/** Los errores, dichos para la persona. */
import { ProviderError } from '@fodaveg/soplo/core';
import { isPluginAiError, PluginAiError, type PluginAiErrorCode, type PluginAiErrorShape } from 'hebra-plugin-api/v2';

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/** Un plazo en horas y minutos, redondeado hacia arriba al minuto. */
function waitText(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds / SECONDS_PER_MINUTE));
  const hours = Math.floor(total / MINUTES_PER_HOUR);
  const minutes = total % MINUTES_PER_HOUR;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** Nombres de notas para enseñar a la persona: «A», «B». */
const quoted = (titles: readonly string[]): string => titles.map((title) => `«${title}»`).join(', ');

/** `note_excluded` con los nombres de las notas que Hebra ya no deja salir. */
export class ExcludedNotesError extends PluginAiError {
  constructor(readonly titles: readonly string[]) {
    super('note_excluded');
  }
}

interface AiErrorText {
  readonly text: string;
  /** Si repetir el mismo turno puede dar otro resultado. */
  readonly retryable: boolean;
  /** Cómo se dice el plazo, si Hebra lo sabe. */
  readonly wait?: (time: string) => string;
}

/** Lo que se dice de una nota que Hebra no deja salir, o de varias. El error no dice por qué. */
const EXCLUDED = {
  one: 'ya no se puede enviar a la IA: puede estar protegida, en la papelera o en una carpeta excluida de la IA. Si está en la papelera o en una carpeta excluida, sácala de ahí en Hebra y reintenta; o pulsa «Conversación nueva» y sigue con otras notas.',
  many: 'ya no se pueden enviar a la IA: pueden estar protegidas, en la papelera o en una carpeta excluida de la IA. Si están en la papelera o en una carpeta excluida, sácalas de ahí en Hebra y reintenta; o pulsa «Conversación nueva» y sigue con otras notas.'
};

/** Por qué no ha salido nada; sin `titles`, no se sabe qué nota es. */
function excludedText(titles: readonly string[]): string {
  const subject = titles.length > 0 ? quoted(titles) : 'una nota leída en esta conversación';
  return `No se ha enviado nada: ${subject} ${titles.length > 1 ? EXCLUDED.many : EXCLUDED.one}`;
}

const AI_ERRORS: Readonly<Record<PluginAiErrorCode, AiErrorText>> = {
  signed_out: {
    text: 'No hay ninguna cuenta conectada en Hebra. Inicia sesión en Hebra y vuelve a intentarlo.',
    retryable: true
  },
  offline: { text: 'No hay conexión. La IA de Hebra necesita red: cuando vuelva, reintenta.', retryable: true },
  quota_exceeded: { text: 'Has agotado el cupo de IA de hoy.', wait: (time) => `Se renueva en ${time}.`, retryable: true },
  ai_disabled_for_org: {
    text: 'La IA está apagada en tu organización, o tu cuenta no está en ninguna. Pide a quien la administra que la encienda o que te añada.',
    retryable: true
  },
  note_excluded: { text: excludedText([]), retryable: true },
  task_not_allowed: { text: 'Esta versión de Hebra no sirve la entrevista de specs. Actualiza Hebra.', retryable: false },
  plugin_not_allowed: {
    text: 'Hebra no permite a este plugin usar su IA. Actualiza Hebra, o desinstala Especulador y vuelve a instalarlo desde su origen oficial.',
    retryable: false
  },
  invalid_request: {
    text: 'Hebra ha rechazado la petición, quizá porque la conversación es ya demasiado larga. Pulsa «Conversación nueva» para empezar otra.',
    retryable: false
  },
  unavailable: {
    text: 'La IA de Hebra no está disponible ahora.',
    wait: (time) => `Prueba dentro de ${time}.`,
    retryable: true
  },
  aborted: { text: 'Se ha cancelado la petición.', retryable: true }
};

function aiErrorText({ code, retryAfterSeconds }: PluginAiErrorShape): string {
  const { text, wait } = AI_ERRORS[code];
  return wait && retryAfterSeconds !== undefined ? `${text} ${wait(waitText(retryAfterSeconds))}` : text;
}

export function canRetry(error: unknown): boolean {
  return !isPluginAiError(error) || AI_ERRORS[error.code].retryable;
}

export function errorText(error: unknown): string {
  if (error instanceof ExcludedNotesError) return excludedText(error.titles);
  if (isPluginAiError(error)) return aiErrorText(error);
  // Lo que queda de Soplo: un turno que no termina como un turno.
  if (error instanceof ProviderError) return 'La IA ha contestado algo que no se entiende.';
  return error instanceof Error ? error.message : String(error);
}
