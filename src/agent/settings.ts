/**
 * Ajustes de Especulador: la clave de Mistral, el modelo y el tope de gasto diario.
 *
 * - La clave va al llavero (`secrets`): por dispositivo, nunca se sincroniza ni vuelve entera
 *   a la pantalla.
 * - El modelo, el tope y lo gastado por cada dispositivo (`spend.ts`) van a
 *   `storage.settings`: recargar Hebra no pone el gasto a cero.
 */
import { hasPrice, modelsWithCapability } from '@fodaveg/soplo/core';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';

const API_KEY_SECRET = 'mistral-api-key';
const VISIBLE_KEY_CHARS = 4;

export const DEFAULT_MODEL = 'mistral-small-2603';
export const DEFAULT_SPEND_CAP_USD = 5;

export interface ModelChoice {
  readonly id: string;
  readonly label: string;
}

/** Los modelos que se pueden elegir: de chat, servidos en Europa y con precio (sin él no hay tope). */
export const MODEL_CHOICES: readonly ModelChoice[] = modelsWithCapability('chat')
  .filter(
    ({ id, provider, status, regions }) =>
      provider === 'mistral' &&
      status !== 'deprecated' &&
      regions?.available.includes('eu') === true &&
      hasPrice(id)
  )
  .map(({ id, label }) => ({ id, label: label.replace(/ \(chat\)$/, '') }));

export interface Settings {
  readonly model: string;
  readonly spendCapUsd: number;
  /** El registro de cada dispositivo, tal como se guardó: lo comprueba `spend.ts` al leerlo. */
  readonly spendByDevice: Readonly<Record<string, unknown>>;
}

export const isSpendCap = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const isModelChoice = (value: unknown): value is string =>
  MODEL_CHOICES.some(({ id }) => id === value);

/** Lo guardado, con el valor por defecto en lo que falte o ya no valga. */
function settingsOf(saved: Partial<Record<keyof Settings, unknown>> | null): Settings {
  return {
    model: isModelChoice(saved?.model) ? saved.model : DEFAULT_MODEL,
    spendCapUsd: isSpendCap(saved?.spendCapUsd) ? saved.spendCapUsd : DEFAULT_SPEND_CAP_USD,
    spendByDevice: { ...(saved?.spendByDevice as Record<string, unknown> | undefined) }
  };
}

export class SettingsStore {
  #lastUpdate: Promise<void> = Promise.resolve();

  constructor(private readonly api: HebraPluginApi) {}

  async read(): Promise<Settings> {
    return settingsOf(await this.api.storage.settings.load());
  }

  /**
   * Cambia solo lo que devuelve `change`, que recibe lo guardado en ese momento. De una en
   * una: el panel y un turno pueden guardar a la vez.
   */
  update(change: (current: Settings) => Partial<Settings>): Promise<void> {
    const update = this.#lastUpdate.then(async () => {
      const current = await this.read();
      await this.api.storage.settings.save({ ...current, ...change(current) });
    });
    this.#lastUpdate = update.catch(() => {});
    return update;
  }
}

export const readApiKey = (api: HebraPluginApi): Promise<string | null> =>
  api.secrets.get(API_KEY_SECRET);

export class InvalidApiKeyError extends Error {
  constructor() {
    super('Esa clave no vale: no puede llevar espacios ni acentos. Cópiala otra vez entera.');
    this.name = 'InvalidApiKeyError';
  }
}

export async function saveApiKey(api: HebraPluginApi, typed: string): Promise<void> {
  const key = typed.trim();
  if (!/^[\x21-\x7e]+$/.test(key)) throw new InvalidApiKeyError();
  await api.secrets.set(API_KEY_SECRET, key);
}

export const clearApiKey = (api: HebraPluginApi): Promise<void> => api.secrets.clear(API_KEY_SECRET);

/** Lo justo para reconocer la clave guardada sin enseñarla. */
export const keyHint = (key: string): string =>
  key.length > VISIBLE_KEY_CHARS * 2 ? `Termina en ${key.slice(-VISIBLE_KEY_CHARS)}` : 'Guardada';
