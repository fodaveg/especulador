/** Un turno de principio a fin: historial, panel, cancelación y arranque. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC_INTERVIEW_MAX_ROUNDS } from '@fodaveg/soplo/tasks';
import { type HebraPluginApi } from 'hebra-plugin-api/v2';
import { createMotor, CHOSEN_BY_HOST } from '../src/agent/motor';
import { extractSection } from '../src/specs/sections';
import { specTemplate } from '../src/specs/store';
import { bodyOf, deviceStorage, makeFake, orderProblems, seedSpec, DECLARED } from './helpers';
import { startPlugin, until } from './plugin';
import { call, using, READ, rewrite, ASK, open, idsOf } from './turn-app';

test('un turno entero lee la spec, la escribe y contesta, sin clave y sin salir a la red', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    turns: [READ, rewrite('Cobrar con tarjeta'), { text: 'Ya está en Producto.' }]
  });
  await plugin.say('Quiero cobrar con tarjeta');

  assert.deepEqual(plugin.chat.messages('error'), []);
  assert.ok((await bodyOf(fake, spec.id)).includes('## Producto\n\nCobrar con tarjeta\n\n## Técnico'));
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Ya está en Producto.');
  assert.deepEqual([...DECLARED], ['vault.read', 'vault.write', 'workspace', 'ai']);
  assert.equal(fake.recorded.httpRequests.length, 0);
  const [first] = fake.ai.requests;
  assert.equal(first.task, 'spec-interview');
  assert.match(first.systemPrompt, /Spec activa en este turno: «Pagos»/);
  assert.ok(first.tools?.some(({ name }) => name === 'leer_spec_activa'));
  assert.deepEqual(idsOf(first), [spec.id]);
  assert.ok(!plugin.chat.text.includes('## Técnico'), 'el cuerpo que lee el modelo no se pinta en el chat');
});

test('el segundo turno lleva el historial y el cuerpo de la spec que se leyó', async (t) => {
  const { fake, plugin } = await open(t, { turns: [READ, { text: 'Leída.' }, { text: 'Sigo.' }] });
  await plugin.say('Léela');
  await plugin.say('Sigue');
  const sent = JSON.stringify(fake.ai.requests[2].items);
  assert.ok(sent.includes('Léela') && sent.includes('## Producto') && sent.includes('Leída.'));
});

test('el cierre de una pregunta dice la pregunta y sus opciones', async (t) => {
  const { fake, plugin } = await open(t, { turns: [ASK, { text: 'Vale.' }] });
  await plugin.say('pregunta');
  await plugin.say('ninguna de las dos');
  const closing = fake.ai.requests[1].items.at(-2)!;
  assert.deepEqual(closing, { type: 'message', role: 'assistant', content: 'He preguntado: ¿Cobro?\nOpciones: Tarjeta / Bizum\nLa persona todavía no ha elegido ninguna.' });
});

test('con un turno en marcha no se puede pedir una conversación nueva', async (t) => {
  let answer: (() => void) | undefined;
  const { plugin } = await open(t, { turns: [{ text: 'Ya.' }], pauses: { 1: () => new Promise((resolve) => (answer = resolve)) } });
  plugin.type('hola');
  await until('la petición está retenida', () => answer !== undefined);
  assert.ok(plugin.chat.buttons('Conversación nueva')[0].disabled);
  answer!();
  await plugin.idle();
  assert.ok(!plugin.chat.buttons('Conversación nueva')[0].disabled);
});

test('cancelar una petición la corta también en Hebra', async () => {
  const fake = makeFake({ ai: { turns: [{ text: 'Empiezo', hang: true }] } });
  const controller = new AbortController();
  const request = { ...CHOSEN_BY_HOST, systemPrompt: 'x', items: [{ type: 'message', role: 'user', content: 'hola' }] as const };
  const stream = createMotor(fake.api, () => []).stream({ ...request, items: [...request.items] }, { signal: controller.signal });
  await assert.rejects(
    async () => {
      for await (const event of stream) if (event.type === 'text_delta') controller.abort();
    },
    { code: 'aborted' }
  );
  await until('Hebra deja de generar', () => fake.ai.running() === 0);
});

test('lo que guardaron las versiones con clave propia se limpia al arrancar', async (t) => {
  const disk = new Map<string, unknown>([['device-id', 'x'], ['spend', {}]]);
  const fake = makeFake();
  await fake.api.storage.settings.save({ model: 'mistral-large-4', spendCapUsd: 1, spendByDevice: {}, other: 1 });
  // Heredado y no copiado: copiar `storage` tocaría `indexedDB`, que el host falso no ofrece.
  const storage: HebraPluginApi['storage'] = Object.create(fake.api.storage, { device: { value: deviceStorage(disk) } });
  const plugin = await startPlugin({ ...fake.api, storage });
  t.after(() => plugin.close());
  await until('se limpia el disco', () => disk.size === 0);
  await fake.settle();
  assert.deepEqual(await fake.api.storage.settings.load(), { other: 1 });
});

test('cerrar y volver a abrir el panel deja la conversación viva', async (t) => {
  const { plugin } = await open(t, { turns: [{ error: 'offline' }, { text: 'Hola.' }, { text: 'Sigo aquí.' }] });
  await plugin.say('uno');
  plugin.reopenChat();
  await plugin.press('Reintentar');
  await plugin.say('dos');
  assert.deepEqual(plugin.chat.messages('user'), ['uno', 'dos']);
  assert.deepEqual(plugin.chat.messages('assistant').slice(-2), ['Hola.', 'Sigo aquí.']);
});

test('sin proyecto conocido, crear una spec pregunta la carpeta; cancelar no crea nada', async (t) => {
  const { fake, plugin } = await open(t);
  const loose = await fake.api.vault.noteCreate({ folderId: 'root', body: '# Suelta' });
  fake.setActiveNote({ id: loose.id, title: 'Suelta', folderId: 'root' } as never);
  await fake.settle();

  plugin.chat.click('Nueva spec');
  await until('sale el diálogo', () => plugin.dialogs.length === 1);
  assert.equal(plugin.dialogs[0].buttons('Proyecto / especificaciones').length, 1);
  plugin.dialogs[0].click('Cancelar');
  await fake.settle();
  assert.equal(fake.recorded.openedNotes.length, 0);

  plugin.chat.click('Nueva spec');
  await until('sale otra vez', () => plugin.dialogs.length === 2);
  plugin.dialogs[1].click('Proyecto / especificaciones');
  await until('se abre la spec nueva', () => fake.recorded.openedNotes.length === 1);
});

test('la spec que crea el chat se abre, queda activa y va al proyecto de la nota abierta', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    turns: [using(call('crear_spec', { titulo: 'Avisos: v2' })), { text: 'Creada.' }]
  });
  await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  await plugin.say('crea una de avisos');
  await until('se abre', () => fake.recorded.openedNotes.length === 1);
  const created = await fake.api.vault.noteRead(fake.recorded.openedNotes[0].id);
  assert.equal(created?.folderId, spec.folderId);
  assert.equal(created?.title, 'Avisos: v2');
  assert.ok(fake.ai.requests.at(-1)!.noteIds.includes(created!.id));
  await until('sale en la barra', () => plugin.chat.el.querySelector('select')!.value === created!.id);
});

test('una conversación con un id de llamada repetido y sin contestar se rechaza', () => {
  const open = { type: 'function_call', callId: 'abc', name: 'leer_spec_activa', argumentsJson: '{}' } as const;
  assert.ok(orderProblems([open, open]).includes('id de llamada repetido: abc'));
});

test('con las vueltas agotadas no se dice que la respuesta era larga', async (t) => {
  const { plugin } = await open(t, { turns: Array.from({ length: SPEC_INTERVIEW_MAX_ROUNDS }, () => READ) });
  await plugin.say('lee sin parar');
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /demasiadas vueltas/);
});

test('si el modelo vuelve a registrar la opción pinchada con otra redacción, queda una sola vez', async (t) => {
  const again = using(call('registrar_decision', { pregunta: '¿Cómo se cobra?', respuesta: 'Con Bizum' }));
  const { fake, spec, plugin } = await open(t, { turns: [ASK, again, { text: 'Apuntado.' }, again, { text: 'Cambiado.' }] });
  await plugin.say('pregunta');
  await plugin.press('Bizum');

  const told = plugin.chat.messages('tool-ok').filter((text) => text.includes('Decisión registrada'));
  assert.equal(told.length, 1);
  assert.match(JSON.stringify(fake.ai.requests.at(-1)!.items.at(-1)), /Decisión registrada[^"]*«¿Cobro\?»/);
  const decisions = async () => extractSection(await bodyOf(fake, spec.id), 'Decisiones')!.split('\n');
  assert.equal((await decisions()).length, 1);

  await plugin.say('mejor apúntalo de otra forma');
  assert.equal((await decisions()).length, 2, 'en el turno siguiente ya se puede registrar otra');
});
