/** Los errores, dichos para la persona. */
import { ProviderError } from '@fodaveg/soplo/core';
import { isPluginAiError, type PluginAiErrorCode, type PluginAiErrorShape } from 'hebra-plugin-api/v2';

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

interface AiErrorText {
  readonly text: string;
  /** Cómo se dice el plazo, si Hebra lo sabe. */
  readonly wait?: (time: string) => string;
}

const AI_ERRORS: Readonly<Record<PluginAiErrorCode, AiErrorText>> = {
  signed_out: { text: 'No hay ninguna cuenta conectada en Hebra. Inicia sesión en Hebra y vuelve a intentarlo.' },
  offline: { text: 'No hay conexión. La IA de Hebra necesita red: cuando vuelva, reintenta.' },
  quota_exceeded: { text: 'Has agotado el cupo de IA de hoy.', wait: (time) => `Se renueva en ${time}.` },
  ai_disabled_for_org: { text: 'La IA está apagada en tu organización, o tu cuenta no está en ninguna.' },
  note_excluded: {
    text: 'No se ha enviado nada. Hebra recuerda las notas que Especulador ha leído desde que arrancó, y alguna está en una carpeta excluida de la IA (o ya no se puede comprobar). Sácala de esa carpeta, o desactiva y vuelve a activar Especulador para que la olvide: la conversación empezará de cero.'
  },
  task_not_allowed: { text: 'Esta versión de Hebra no sirve la entrevista de specs. Actualiza Hebra.' },
  plugin_not_allowed: { text: 'Hebra no permite a este plugin usar su IA.' },
  invalid_request: {
    text: 'Hebra ha rechazado la petición, quizá porque la conversación es ya demasiado larga. Desactiva y vuelve a activar Especulador para empezar otra.'
  },
  unavailable: { text: 'La IA de Hebra no está disponible ahora.', wait: (time) => `Prueba dentro de ${time}.` },
  aborted: { text: 'Se ha cancelado la petición.' }
};

function aiErrorText({ code, retryAfterSeconds }: PluginAiErrorShape): string {
  const { text, wait } = AI_ERRORS[code];
  return wait && retryAfterSeconds !== undefined ? `${text} ${wait(waitText(retryAfterSeconds))}` : text;
}

export function errorText(error: unknown): string {
  if (isPluginAiError(error)) return aiErrorText(error);
  // Lo que queda de Soplo: un turno que no termina como un turno.
  if (error instanceof ProviderError) return 'La IA ha contestado algo que no se entiende.';
  return error instanceof Error ? error.message : String(error);
}
