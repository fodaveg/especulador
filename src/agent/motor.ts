/**
 * Motor de conversación: Mistral por la red de Hebra, con el tope de gasto diario delante.
 *
 * Se hace uno por turno con los ajustes de ese momento: poner la clave, subir el tope o
 * cambiar de modelo vale para el siguiente mensaje, sin recargar Hebra.
 */
import { DailyBudgetMeter, meteredStreamingChatModel, type StreamingChatModel, type UsageMeter } from '@fodaveg/soplo/core';
import { MISTRAL_EU_BASE_URL, MistralChat } from '@fodaveg/soplo/mistral';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { createHebraFetch } from './hebra-fetch';
import { readApiKey, type SettingsStore } from './settings';
import type { SpendLedger } from './spend';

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

/**
 * El tope del día. Cada reserva relee el tope y lo gastado: el medidor de Soplo lo lee una sola
 * vez, y otra ventana puede haber gastado entretanto.
 */
const dailyMeter = (store: SettingsStore, ledger: SpendLedger): UsageMeter => ({
  async reserve(estimate) {
    const { spendCapUsd } = await store.read();
    return new DailyBudgetMeter({ dailyBudgetUsd: spendCapUsd, store: ledger.openStore() }).reserve(estimate);
  }
});

export async function createMotor(api: HebraPluginApi, store: SettingsStore, ledger: SpendLedger): Promise<Motor> {
  const apiKey = await readApiKey(api);
  if (!apiKey) throw new MissingApiKeyError();
  const { model: modelName } = await store.read();
  const mistral = new MistralChat({
    apiKey,
    // El servidor europeo, que es el que declara `network.hosts` en hebra.json.
    baseUrl: MISTRAL_EU_BASE_URL,
    fetch: createHebraFetch(api)
  });
  return {
    model: meteredStreamingChatModel(mistral, dailyMeter(store, ledger)),
    modelName
  };
}
