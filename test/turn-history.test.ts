/** El historial recortado a lo que admite el servidor. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type PluginAiRequest } from 'hebra-plugin-api/v2';
import { bodyOf } from './helpers';
import { LINKED_ID, READ, rewrite, open, linking, readBoth } from './turn-app';

const LIMIT_BYTES = 256 * 1024;

const LIMIT_MESSAGES = 256;

const sizeOf = ({ systemPrompt, items, tools }: PluginAiRequest): number =>
  Buffer.byteLength(JSON.stringify({ systemPrompt, items, tools }));

const fitsTheServer = (request: PluginAiRequest): boolean =>
  sizeOf(request) <= LIMIT_BYTES && request.items.length + 1 <= LIMIT_MESSAGES;

test('una conversación larga se recorta a lo que admite el servidor, y obliga a volver a leer', async (t) => {
  const long = { text: 'canción 🎵 '.repeat(5000) };
  const { fake, spec, plugin } = await open(t, {
    turns: [READ, { text: 'Leída.' }, long, long, long, long, rewrite('De memoria'), { text: 'La leo.' }]
  });
  for (const message of ['lee', 'uno', 'dos', 'tres', 'cuatro']) await plugin.say(message);
  const before = await bodyOf(fake, spec.id);
  await plugin.say('escribe');

  assert.ok(fake.ai.requests.every(fitsTheServer), String(fake.ai.requests.map(sizeOf)));
  assert.ok(!JSON.stringify(fake.ai.requests.at(-1)!.items).includes('"lee"'), 'el turno de la lectura se ha caído');
  assert.equal(await bodyOf(fake, spec.id), before);
  assert.deepEqual(plugin.chat.messages('error'), []);
});

test('el recorte cuenta bytes: los signos de tres bytes no pasan del tope', async (t) => {
  const long = { text: '→—✅'.repeat(13_000) };
  const { fake, plugin } = await open(t, { turns: [long, long, long, { text: 'Fin.' }] });
  for (const message of ['uno', 'dos', 'tres', 'cuatro']) await plugin.say(message);

  assert.ok(fake.ai.requests.every(fitsTheServer), String(fake.ai.requests.map(sizeOf)));
  assert.ok(JSON.stringify(fake.ai.requests.at(-1)!.items).includes('"tres"'), 'lo que cabe se queda');
});

test('una nota leída en un turno ya recortado sigue declarada', async (t) => {
  const long = { text: 'canción 🎵 '.repeat(5000) };
  const { fake, plugin } = await open(t, {
    ...linking,
    turns: [...readBoth, { text: 'Leídas.' }, long, long, long, long, { text: 'Sigo.' }]
  });
  for (const message of ['lee', 'uno', 'dos', 'tres', 'cuatro', 'cinco']) await plugin.say(message);

  const last = fake.ai.requests.at(-1)!;
  assert.ok(!JSON.stringify(last.items).includes('"lee"'), 'el turno de la lectura se ha caído');
  assert.ok(last.noteIds.includes(LINKED_ID));
});

test('una conversación de muchos mensajes no pasa del tope', async (t) => {
  const { fake, plugin } = await open(t, { turns: Array.from({ length: 140 }, () => ({ text: 'Sí.' })) });
  for (let turn = 0; turn < 140; turn++) await plugin.say(`${turn}`);
  assert.ok(fake.ai.requests.every(fitsTheServer));
});
