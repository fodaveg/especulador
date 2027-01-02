/** Lo que se dice cuando la IA de Hebra falla o corta la respuesta. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PluginAiError, type PluginAiErrorCode } from 'hebra-plugin-api/v2';
import { LINKED_ID, READ, open, linking, readBoth } from './turn-app';

const WITHOUT_RETRY = ['invalid_request', 'task_not_allowed', 'plugin_not_allowed'];

const AI_MESSAGES: Record<PluginAiErrorCode, RegExp> = {
  signed_out: /No hay ninguna cuenta conectada en Hebra/,
  offline: /No hay conexión/,
  quota_exceeded: /Has agotado el cupo de IA de hoy\.$/,
  ai_disabled_for_org: /La IA está apagada en tu organización/,
  note_excluded: /carpeta excluida de la IA/,
  task_not_allowed: /no sirve la entrevista de specs/,
  plugin_not_allowed: /no permite a este plugin usar su IA/,
  invalid_request: /conversación es ya demasiado larga/,
  unavailable: /no está disponible ahora\.$/,
  aborted: /Se ha cancelado la petición/
};

test('cada error de la IA de Hebra se dice en castellano y deja reintentar', async (t) => {
  const { fake, plugin } = await open(t);
  for (const [code, message] of Object.entries(AI_MESSAGES)) {
    fake.ai.enqueue({ error: code as PluginAiErrorCode });
    await plugin.say(code);
    const said = plugin.chat.messages('error').at(-1)!;
    assert.match(said.replace('Reintentar', ''), message);
    assert.equal(said.endsWith('Reintentar'), !WITHOUT_RETRY.includes(code), code);
  }
});

test('una nota que pasa a estar excluida se dice por su nombre', async (t) => {
  const { fake, spec, plugin, locked } = await open(t, { turns: [READ, { text: 'Leída.' }, { error: 'note_excluded' }] });
  await plugin.say('lee');
  locked.add(spec.id);
  await plugin.say('sigue');
  assert.match(plugin.chat.messages('error')[0], /«Pagos» ya no se puede enviar a la IA/);
  assert.equal(fake.ai.requests.length, 3);
});

test('varias notas excluidas se dicen en plural, sin afirmar la causa', async (t) => {
  const { fake, spec, plugin, locked } = await open(t, {
    ...linking,
    turns: [...readBoth, { text: 'Leídas.' }, { error: 'note_excluded' }]
  });
  await plugin.say('lee');
  locked.add(spec.id);
  locked.add(LINKED_ID);
  await plugin.say('sigue');

  const said = plugin.chat.messages('error')[0];
  assert.match(said, /«Pagos», «Enlazada» ya no se pueden enviar a la IA: pueden estar protegidas, en la papelera o en/);
  assert.equal(fake.ai.requests.length, 4);
});

test('sacada de la carpeta excluida, «Reintentar» funciona', async (t) => {
  const { spec, plugin, locked } = await open(t, {
    turns: [READ, { text: 'Leída.' }, { error: 'note_excluded' }, { text: 'Ahora sí.' }]
  });
  await plugin.say('lee');
  locked.add(spec.id);
  await plugin.say('sigue');
  locked.delete(spec.id);
  await plugin.press('Reintentar');

  assert.equal(plugin.chat.messages('error').length, 1);
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Ahora sí.');
});

test('si Hebra sabe cuándo se renueva el cupo, se dice', async (t) => {
  const error = new PluginAiError('quota_exceeded', undefined, { retryAfterSeconds: 5400 });
  const { plugin } = await open(t, { turns: [{ error }] });
  await plugin.say('hola');
  assert.match(plugin.chat.messages('error')[0], /cupo de IA de hoy\. Se renueva en 1 h 30 min\./);
});
