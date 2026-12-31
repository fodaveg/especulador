import { test } from 'node:test';
import assert from 'node:assert/strict';
import type {
  CompletionRequest,
  CompletionResult,
  StreamEvent,
  StreamingChatModel,
  ToolInvocation
} from '@fodaveg/soplo/core';
import { ChatSession } from '../src/agent/chat';
import { createSpecSession, specTemplate } from '../src/specs/store';
import { makeFake, seedSpec } from './helpers';

function resultOf(
  text: string,
  finish: CompletionResult['finish'] = 'stop',
  toolCalls: ToolInvocation[] = []
): CompletionResult {
  return { text, toolCalls, finish, usage: { inputTokens: 1, outputTokens: 1 }, raw: [] };
}

type Script = (request: CompletionRequest, call: number) => StreamEvent[];

/** Modelo falso con guion: devuelve los eventos que toque en cada llamada. */
function scriptedModel(script: Script): { model: StreamingChatModel; requests: CompletionRequest[] } {
  const requests: CompletionRequest[] = [];
  const model = {
    provider: 'fake',
    async *stream(request: CompletionRequest): AsyncIterable<StreamEvent> {
      // Copia del historial EN EL MOMENTO de la llamada (el array vive y muta).
      requests.push({ ...request, items: [...request.items] });
      for (const event of script(request, requests.length)) yield event;
    }
  };
  return { model: model as unknown as StreamingChatModel, requests };
}

test('ChatSession pinta la respuesta completa y reenvía el historial', async () => {
  const fake = makeFake();
  const { model, requests } = scriptedModel((_req, call) =>
    call === 1
      ? [
          { type: 'text_delta', delta: 'Hola ' },
          { type: 'text_delta', delta: 'mundo' },
          { type: 'finish', result: resultOf('Hola mundo') }
        ]
      : [{ type: 'finish', result: resultOf('Bien') }]
  );
  const chat = new ChatSession(fake.api, createSpecSession(), model, 'fake-model');

  const turn = await chat.send('hola');
  assert.equal(turn.text, 'Hola mundo');
  assert.equal(turn.specTouched, false);
  assert.equal(turn.reports.length, 0);

  await chat.send('¿qué tal?');
  const secondItems = requests[1].items;
  assert.ok(
    secondItems.some(
      (i) => i.type === 'message' && i.role === 'user' && i.content === 'hola'
    ),
    'el segundo turno reenvía el primer mensaje'
  );
});

test('ChatSession ejecuta tools de escritura y marca specTouched', async () => {
  const fake = makeFake();
  const note = await seedSpec(fake, specTemplate('T'));
  const session = createSpecSession();
  session.activeId = note.id;

  const invocation: ToolInvocation = {
    id: 'c1',
    name: 'reescribir_seccion',
    input: { seccion: 'Producto', contenido: 'Nuevo' }
  };
  const { model } = scriptedModel((_req, call) =>
    call === 1
      ? [
          { type: 'tool_call_start', index: 0, id: 'c1', name: 'reescribir_seccion' },
          { type: 'tool_call_end', index: 0, invocation },
          { type: 'finish', result: resultOf('', 'tool_calls', [invocation]) }
        ]
      : [
          { type: 'text_delta', delta: 'Actualizado.' },
          { type: 'finish', result: resultOf('Actualizado.') }
        ]
  );
  const chat = new ChatSession(fake.api, session, model, 'fake-model');

  const turn = await chat.send('actualiza producto');
  assert.equal(turn.text, 'Actualizado.');
  assert.equal(turn.specTouched, true);
  assert.ok(
    turn.reports.some((r) => r.type === 'tool_result' && r.invocation.name === 'reescribir_seccion')
  );
  const after = await fake.api.vault.noteRead(note.id);
  assert.ok(after!.body!.includes('Nuevo'));
});

test('si el turno falla, reintentar no duplica el mensaje en el historial', async () => {
  const fake = makeFake();
  const { model, requests } = scriptedModel((_req, call) => {
    if (call === 1) throw new Error('red caída');
    return [
      { type: 'text_delta', delta: 'Segunda vez va.' },
      { type: 'finish', result: resultOf('Segunda vez va.') }
    ];
  });
  const chat = new ChatSession(fake.api, createSpecSession(), model, 'fake-model');

  await assert.rejects(chat.send('hola'), /red caída/);
  const turn = await chat.send('hola');
  assert.equal(turn.text, 'Segunda vez va.');

  const userMessages = requests[1].items.filter(
    (i) => i.type === 'message' && i.role === 'user' && i.content === 'hola'
  );
  assert.equal(userMessages.length, 1, 'el mensaje no se duplicó tras el fallo');
});
