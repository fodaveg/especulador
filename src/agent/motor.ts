/**
 * Motor de conversación: la IA de Hebra (`api.ai`) con la forma del modelo en streaming de Soplo.
 *
 * Cada vuelta es una petición a Hebra, que con la cuenta de la persona la resuelve con Soplo. El
 * plugin no tiene clave ni elige modelo, tope de salida ni a quién se apunta el gasto.
 */
import type { CompletionRequest, StreamingChatModel } from '@fodaveg/soplo/core';
import { SPEC_INTERVIEW_TASK } from '@fodaveg/soplo/tasks';
import type { HebraPluginApi, PluginAiItem, PluginAiRequest } from 'hebra-plugin-api/v2';

/** Lo que `runChat` exige en cada petición y aquí decide Hebra: no sale del plugin. */
export const CHOSEN_BY_HOST = { model: 'hebra', maxOutputTokens: 0 } as const;

export class HostWithoutAiError extends Error {
  constructor() {
    super('Esta versión de Hebra no ofrece su IA a los plugins. Actualiza Hebra y vuelve a intentarlo.');
    this.name = 'HostWithoutAiError';
  }
}

function aiRequest(request: CompletionRequest, noteIds: readonly string[]): PluginAiRequest {
  const { systemPrompt, items, tools, toolChoice } = request;
  return {
    task: SPEC_INTERVIEW_TASK.id,
    systemPrompt,
    // El historial de este chat solo lleva texto y herramientas; Hebra rechaza cualquier otra parte.
    items: items as PluginAiItem[],
    ...(tools ? { tools } : {}),
    ...(toolChoice ? { toolChoice } : {}),
    noteIds
  };
}

/** `noteIds` se consulta al enviar cada vuelta: una herramienta puede haber leído otra nota. */
export function createMotor(api: HebraPluginApi, noteIds: () => readonly string[]): StreamingChatModel {
  if (!api.has('ai')) throw new HostWithoutAiError();
  return {
    provider: 'hebra',
    stream: (request, options) => api.ai.stream(aiRequest(request, noteIds()), { signal: options?.signal })
  };
}
