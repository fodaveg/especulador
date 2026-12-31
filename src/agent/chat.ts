/**
 * Sesión de chat de especulador (ESP-4): historial en memoria + `runChat` de Soplo
 * con las tools de specs. Sin streaming token a token en la UI (decisión de producto):
 * se consumen todos los eventos y el texto se pinta completo al final del turno.
 *
 * Desviación menor documentada: no se usa `streamingFromComplete` porque `MistralChat`
 * ya implementa `StreamingChatModel` de forma nativa; el contrato de eventos es el mismo.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { runChat, type ChatEnd, type ToolReport } from '@fodaveg/soplo/chat';
import type { ModelItem, StreamingChatModel } from '@fodaveg/soplo/core';
import { createSpecTools, OPTIONS_PREFIX } from './tools';
import type { SpecSession } from '../specs/store';

export const MODEL_SECRET = 'mistral-model';
export const DEFAULT_MODEL = 'mistral-small-latest';

export async function readModelName(api: HebraPluginApi): Promise<string> {
  const raw = await api.secrets.get(MODEL_SECRET);
  return raw && raw.trim() !== '' ? raw.trim() : DEFAULT_MODEL;
}

const SYSTEM_PROMPT = `Eres el entrevistador de specs de «Especulador», un plugin de Hebra.
Tu trabajo: construir y mantener una spec de producto Y técnica conversando con la persona.

Reglas:
- Haz preguntas de una en una y ve actualizando la spec con lo que responda; no vuelques
  un cuestionario entero de golpe.
- Cuando la persona deba elegir entre varias alternativas, usa preguntar_con_opciones con
  2-4 opciones (marca recommended si tienes una preferencia): tu turno terminará y la
  conversación retomará con su respuesta. También puede responder en texto libre.
- Al pinchar una opción, la decisión YA se registra sola en la sección Decisiones; no uses
  registrar_decision para esas. Usa registrar_decision solo para decisiones que la persona
  tome en texto libre.
- Usa leer_spec_activa antes de proponer cambios y reescribir_seccion para persistirlos.
- La spec sigue OpenSpec: requisitos con escenarios observables (Dado/Cuando/Entonces),
  en las secciones Producto y Técnico; las decisiones van en Decisiones.
- Solo lees la spec activa y las notas que esta enlaza; no inventes contenido de notas
  que no hayas leído.
- Si una tool devuelve un conflicto o una nota protegida, no reintentes por tu cuenta:
  cuéntaselo a la persona con el diff y deja que ella decida.
- Cuando la persona pida llevarse la spec o una sección al repo, usa exportar_spec
  (completa, producto o tecnica); la exportación es manual, no hay sync automática.
- Para diagramas, usa insertar_mermaid: el código se valida antes de insertarse; si
  vuelve un error, corrígelo y reintenta. Los diagramas se guardan como código.
- Responde en español, breve y concreto. Si no hay spec activa, ofrece crear una.`;

export interface ChatTurn {
  text: string;
  reports: ToolReport[];
  /** True si alguna tool de escritura tocó la spec (para refrescar la vista). */
  specTouched: boolean;
}

const WRITE_TOOLS = new Set(['crear_spec', 'reescribir_seccion']);

export class ChatSession {
  readonly #items: ModelItem[] = [];

  constructor(
    private readonly api: HebraPluginApi,
    private readonly specs: SpecSession,
    private readonly model: StreamingChatModel,
    private readonly modelName: string
  ) {}

  async send(text: string): Promise<ChatTurn> {
    this.#items.push({ type: 'message', role: 'user', content: text });
    try {
      return await this.#runTurn();
    } catch (error) {
      // El turno falló: desencolamos el mensaje para que reintentar no lo duplique.
      this.#items.pop();
      throw error;
    }
  }

  async #runTurn(): Promise<ChatTurn> {
    const tools = createSpecTools(this.api, this.specs);
    const reports: ToolReport[] = [];
    let delta = '';
    let end: ChatEnd | null = null;

    for await (const event of runChat(
      { model: this.model, tools },
      {
        model: this.modelName,
        systemPrompt: SYSTEM_PROMPT,
        items: this.#items,
        maxOutputTokens: 2048
      },
      { maxRounds: 6 }
    )) {
      if (event.type === 'text_delta') delta += event.delta;
      else if (event.type === 'tool_result' || event.type === 'tool_error') reports.push(event);
      else if (event.type === 'chat_end') end = event;
    }

    if (end) this.#items.push(...end.items);

    const specTouched = reports.some(
      (r) => r.type === 'tool_result' && WRITE_TOOLS.has(r.invocation.name)
    );
    // El payload de opciones lo pinta la UI como botones; no cuenta como texto.
    const visible = reports.filter(
      (r) => !(r.type === 'tool_result' && r.output.startsWith(OPTIONS_PREFIX))
    );
    const text2 = delta || end?.lastResult.text || (visible.length > 0 ? summaryOf(visible) : '');
    return { text: text2, reports, specTouched };
  }
}

function summaryOf(reports: ToolReport[]): string {
  if (reports.length === 0) return '(sin respuesta)';
  return reports
    .map((r) =>
      r.type === 'tool_result' ? `${r.invocation.name}: ${r.output}` : `${r.invocation.name}: error (${r.code})`
    )
    .join('\n');
}
