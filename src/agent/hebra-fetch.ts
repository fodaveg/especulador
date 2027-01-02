/**
 * `fetch` sobre `api.http.request` de Hebra.
 *
 * Soplo recibe el transporte por constructor; dentro del marco aislado del plugin no hay red
 * directa, así que toda llamada sale por la capacidad `http`, que solo deja pasar los hosts
 * de `network.hosts` de hebra.json.
 *
 * `api.http.request` no se puede cancelar: si la señal se aborta, quien llama deja de esperar,
 * pero la petición ya enviada sigue su curso.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';

/** El plazo más largo que admite Hebra; sin pedirlo son 30 s, poco para reescribir una sección. */
const HTTP_TIMEOUT_MS = 60_000;

const NULL_BODY_STATUS: ReadonlySet<number> = new Set([204, 304]);

function abortable<T>(pending: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) return pending;
  return new Promise((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** El cuerpo de la petición: Soplo lo manda siempre serializado. */
function textBody(body: BodyInit | null | undefined): string | undefined {
  if (body == null || typeof body === 'string') return body ?? undefined;
  throw new TypeError('Especulador solo envía cuerpos de texto.');
}

export function createHebraFetch(api: HebraPluginApi): typeof fetch {
  return async (input, init) => {
    init?.signal?.throwIfAborted();
    const response = await abortable(
      api.http.request({
        url: input instanceof Request ? input.url : String(input),
        method: init?.method ?? 'GET',
        headers: Object.fromEntries(new Headers(init?.headers)),
        body: textBody(init?.body),
        timeoutMs: HTTP_TIMEOUT_MS
      }),
      init?.signal
    );
    return new Response(NULL_BODY_STATUS.has(response.status) ? null : response.text, {
      status: response.status,
      headers: response.headers
    });
  };
}
