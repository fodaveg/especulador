/** Los errores, dichos para la persona. */
import { ProviderError, UsageLimitError, type ProviderErrorCode } from '@fodaveg/soplo/core';
import { MissingApiKeyError } from './agent/motor';
import { DamagedSpendError } from './agent/spend';

const UNEXPECTED_RESPONSE = 'Mistral ha contestado algo que no se entiende.';

const PROVIDER_ERRORS: Readonly<Record<ProviderErrorCode, string>> = {
  rate_limited: 'Mistral pide esperar: demasiadas peticiones seguidas. Prueba en un momento.',
  unauthorized: 'Mistral no acepta la clave. Revísala en los ajustes de Especulador.',
  bad_request: 'Mistral ha rechazado la petición.',
  http: UNEXPECTED_RESPONSE,
  unavailable: 'No se ha podido hablar con Mistral. Comprueba la conexión.',
  timeout: 'Mistral ha tardado demasiado en contestar.',
  invalid_response: UNEXPECTED_RESPONSE,
  truncated: 'La respuesta de Mistral ha llegado cortada.',
  route_not_allowed: 'Especulador ha intentado usar una ruta de Mistral no permitida.'
};

/** Si `error` se arregla en los ajustes del plugin: la clave, el tope o el registro del gasto. */
export const isFixedInSettings = (error: unknown): boolean =>
  error instanceof MissingApiKeyError ||
  error instanceof UsageLimitError ||
  error instanceof DamagedSpendError ||
  (error instanceof ProviderError && error.code === 'unauthorized');

export function errorText(error: unknown): string {
  if (error instanceof ProviderError) return PROVIDER_ERRORS[error.code];
  if (error instanceof UsageLimitError) {
    return 'Este mensaje no cabe en lo que queda del tope de gasto de hoy. Puedes subirlo en los ajustes de Especulador.';
  }
  return error instanceof Error ? error.message : String(error);
}
