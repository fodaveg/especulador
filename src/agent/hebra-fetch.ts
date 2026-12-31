/**
 * Adaptador de `fetch` (API estándar) a `api.http.request` de Hebra 2.x.
 *
 * Soplo inyecta el transporte por constructor (`ProviderOptions.fetch`); dentro del
 * marco aislado del plugin no hay red directa, así que toda llamada sale por la
 * capability `http` de Hebra, que aplica el allowlist de `network.hosts` de hebra.json.
 *
 * Limitaciones deliberadas del MVP:
 * - `AbortSignal` no se propaga: `api.http.request` no acepta signal. Se respeta el
 *   `timeoutMs` de la init y se lanza si la señal ya venía abortada.
 * - El cuerpo se envía como texto (Soplo serializa JSON a string; es lo único que
 *   necesitaremos). Otros BodyInit se decodifican con TextDecoder cuando es posible.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';

type FetchInput = string | URL | Request;

function inputUrl(input: FetchInput): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function inputMethod(input: FetchInput): string | undefined {
  if (typeof input === 'object' && 'method' in input && typeof input.method === 'string') {
    return input.method;
  }
  return undefined;
}

function headersToRecord(headers: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  new Headers(headers).forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

async function bodyToText(body: BodyInit | null | undefined): Promise<string | undefined> {
  if (body == null) return undefined;
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(body);
  if (ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
  }
  throw new Error(`especulador: BodyInit no soportado por api.http.request: ${typeof body}`);
}

export function createHebraFetch(api: HebraPluginApi): typeof fetch {
  return (async (input: FetchInput, init?: RequestInit): Promise<Response> => {
    if (init?.signal?.aborted) {
      throw new DOMException('The operation was aborted', 'AbortError');
    }
    const headers = {
      ...headersToRecord(
        typeof input === 'object' && 'headers' in input ? input.headers : undefined
      ),
      ...headersToRecord(init?.headers)
    };
    const body = await bodyToText(init?.body);
    const res = await api.http.request({
      url: inputUrl(input),
      method: init?.method ?? inputMethod(input) ?? 'GET',
      headers,
      body,
      timeoutMs: (init as RequestInit & { timeoutMs?: number } | undefined)?.timeoutMs
    });
    // Response no admite cuerpo con status 204/304; el resto va como texto plano.
    const nullBody = res.status === 204 || res.status === 304;
    return new Response(nullBody ? null : res.text, {
      status: res.status,
      headers: res.headers
    });
  }) as typeof fetch;
}
