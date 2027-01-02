/**
 * Motor de conversación: Mistral por la red de Hebra, con el tope de gasto diario delante.
 *
 * Se hace uno por turno con los ajustes de ese momento: poner la clave, subir el tope o
 * cambiar de modelo vale para el siguiente mensaje, sin recargar Hebra.
 */
import { DailyBudgetMeter, meteredStreamingChatModel, type StreamingChatModel } from '@fodaveg/soplo/core';
import { MISTRAL_EU_BASE_URL, MistralChat } from '@fodaveg/soplo/mistral';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { createHebraFetch } from './hebra-fetch';
import { readApiKey, type Settings, type SettingsStore } from './settings';

export interface Motor {
  readonly model: StreamingChatModel;
  readonly modelName: string;
}

export class MissingApiKeyError extends Error {
  constructor() {
    super('Falta la clave de Mistral. Ponla en los ajustes de Especulador y vuelve a intentarlo.');
    this.name = 'MissingApiKeyError';
  }
}

/** El medidor del gasto de hoy: el mismo para cobrar un turno y para enseñarlo en los ajustes. */
export const spendMeter = ({ spendCapUsd }: Settings, { spendStore }: SettingsStore): DailyBudgetMeter =>
  new DailyBudgetMeter({ dailyBudgetUsd: spendCapUsd, store: spendStore });

export async function createMotor(api: HebraPluginApi, store: SettingsStore): Promise<Motor> {
  const apiKey = await readApiKey(api);
  if (!apiKey) throw new MissingApiKeyError();
  const settings = await store.read();
  const mistral = new MistralChat({
    apiKey,
    // El servidor europeo, que es el que declara `network.hosts` en hebra.json.
    baseUrl: MISTRAL_EU_BASE_URL,
    fetch: createHebraFetch(api)
  });
  return {
    model: meteredStreamingChatModel(mistral, spendMeter(settings, store)),
    modelName: settings.model
  };
}
