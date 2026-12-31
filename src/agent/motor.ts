/**
 * Motor de conversación de especulador (ESP-3).
 *
 * Cadena: MistralChat (Soplo, transporte inyectado) → tope de gasto → modelo
 * metered. MistralChat ya implementa `StreamingChatModel` y `EndpointPricing`, así
 * que no hace falta `streamingFromComplete`.
 *
 * Secrets (llavero por plugin y dispositivo, nunca se sincronizan):
 * - `mistral-api-key`: clave de la API de Mistral. Obligatoria para conversar.
 * - `spend-cap-usd`: tope de gasto en USD por sesión de Hebra (defecto 5). El tope
 *   vive en memoria: al reiniciar Hebra se reinicia el contador (limitación MVP).
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { MistralChat } from '@fodaveg/soplo/mistral';
import {
  createSpendCap,
  meteredStreamingChatModel,
  type SpendCap,
  type StreamingChatModel
} from '@fodaveg/soplo/core';
import { createHebraFetch } from './hebra-fetch';

export const MISTRAL_API_KEY_SECRET = 'mistral-api-key';
export const SPEND_CAP_USD_SECRET = 'spend-cap-usd';
export const DEFAULT_SPEND_CAP_USD = 5;

export interface Motor {
  readonly model: StreamingChatModel;
  readonly cap: SpendCap;
  spentUsd(): number;
  remainingUsd(): number;
}

export async function readSpendCapUsd(api: HebraPluginApi): Promise<number> {
  const raw = await api.secrets.get(SPEND_CAP_USD_SECRET);
  const parsed = raw == null ? NaN : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SPEND_CAP_USD;
}

export async function hasApiKey(api: HebraPluginApi): Promise<boolean> {
  return (await api.secrets.get(MISTRAL_API_KEY_SECRET)) != null;
}

export class MissingApiKeyError extends Error {
  constructor() {
    super(
      'Falta la clave de Mistral. Guárdala con api.secrets.set("mistral-api-key", …) antes de conversar.'
    );
    this.name = 'MissingApiKeyError';
  }
}

export async function createMotor(api: HebraPluginApi): Promise<Motor> {
  const apiKey = await api.secrets.get(MISTRAL_API_KEY_SECRET);
  if (apiKey == null || apiKey === '') throw new MissingApiKeyError();

  const base = new MistralChat({ apiKey, fetch: createHebraFetch(api) });
  const cap = createSpendCap({ limitUsd: await readSpendCapUsd(api) });
  const model = meteredStreamingChatModel(base, cap.wrap());

  return {
    model,
    cap,
    spentUsd: () => cap.spentUsd(),
    remainingUsd: () => cap.remainingUsd()
  };
}
