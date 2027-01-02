/** Lo único de mentira en un turno completo: lo que contesta el servidor de Mistral. */
import type { PluginHttpRequest, PluginHttpResponse } from 'hebra-plugin-api/v2';

interface ToolCall {
  name: string;
  input: Record<string, unknown>;
}

interface Answer {
  /** Un código que no sea 200 es un rechazo de Mistral, sin nada más. */
  status?: number;
  text?: string;
  /** Una llamada, o varias en la misma respuesta (Soplo pide `parallel_tool_calls`). */
  tool?: ToolCall | readonly ToolCall[];
  finish?: 'stop' | 'length';
  usage?: { prompt_tokens: number; completion_tokens: number };
}

/** Lo que Mistral haría en cada petición; puede tocar la biblioteca antes de contestar. */
export type MistralStep = Answer | (() => Answer | Promise<Answer>);

interface MistralRequest {
  model: string;
  messages: { role: string; content: unknown }[];
}

function sse({ text = '', tool, finish = 'stop', usage }: Answer, call: number): string {
  const toolCalls = [tool ?? []].flat().map(({ name, input }, index) => ({
    index,
    id: `llamada${call}x${index}`,
    function: { name, arguments: JSON.stringify(input) }
  }));
  const chunks = [
    { choices: [{ index: 0, delta: { role: 'assistant', content: text, ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}) }, finish_reason: null }] },
    {
      choices: [{ index: 0, delta: { content: '' }, finish_reason: toolCalls.length > 0 ? 'tool_calls' : finish }],
      usage: usage ?? { prompt_tokens: 100, completion_tokens: 20 }
    }
  ];
  return [...chunks.map((chunk) => JSON.stringify(chunk)), '[DONE]'].map((data) => `data: ${data}\n\n`).join('');
}

/** Un servidor con guion: cada petición recibe el paso siguiente. */
export function fakeMistral(steps: readonly MistralStep[]) {
  const requests: MistralRequest[] = [];
  return {
    requests,
    async http(request: PluginHttpRequest): Promise<PluginHttpResponse> {
      requests.push(JSON.parse(String(request.body)) as MistralRequest);
      const step = steps[requests.length - 1];
      if (!step) throw new Error(`Petición ${requests.length} sin guion`);
      const answer = typeof step === 'function' ? await step() : step;
      if (answer.status) return { status: answer.status, headers: {}, text: '{}' };
      return { status: 200, headers: { 'content-type': 'text/event-stream' }, text: sse(answer, requests.length) };
    }
  };
}
