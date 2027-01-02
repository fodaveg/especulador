/** Lo único de mentira en un turno completo: lo que contesta el servidor de Mistral. */
import type { PluginHttpRequest, PluginHttpResponse } from 'hebra-plugin-api/v2';

interface Answer {
  text?: string;
  tool?: { name: string; input: Record<string, unknown> };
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
  const toolCalls = tool && [
    { index: 0, id: `llamada${call}`, function: { name: tool.name, arguments: JSON.stringify(tool.input) } }
  ];
  const chunks = [
    { choices: [{ index: 0, delta: { role: 'assistant', content: text, ...(toolCalls ? { tool_calls: toolCalls } : {}) }, finish_reason: null }] },
    {
      choices: [{ index: 0, delta: { content: '' }, finish_reason: tool ? 'tool_calls' : finish }],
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
      return { status: 200, headers: { 'content-type': 'text/event-stream' }, text: sse(answer, requests.length) };
    }
  };
}
