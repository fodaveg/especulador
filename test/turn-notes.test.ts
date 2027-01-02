/** Qué notas viajan en `noteIds` y qué pasa con las que no se pueden leer. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specTemplate } from '../src/specs/store';
import { seedSpec } from './helpers';
import { until } from './plugin';
import { LINKED_ID, READ, open, switchSpec, idsOf, linking, readBoth } from './turn-app';

test('cada petición lleva las notas de la conversación de su spec, también las de turnos anteriores', async (t) => {
  const app = await open(t, { ...linking, turns: [...readBoth, { text: 'Leídas.' }, { text: 'Sigo.' }, { text: 'Vuelvo.' }] });
  const { fake, spec, plugin } = app;
  await plugin.say('lee');
  const other = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  await switchSpec(app, other);
  await plugin.say('sigue');
  await switchSpec(app, spec);
  await plugin.say('vuelve');
  assert.deepEqual(fake.ai.requests.map(idsOf), [
    [spec.id],
    [spec.id],
    [spec.id, LINKED_ID].sort(),
    [other.id],
    [spec.id, LINKED_ID].sort()
  ]);
});

test('lo leído en un turno que falla no está en el historial ni en noteIds', async (t) => {
  const { fake, spec, plugin } = await open(t, { ...linking, turns: [...readBoth, { error: 'offline' }, { text: 'Hola.' }] });
  await plugin.say('lee');
  await plugin.say('hola');
  assert.deepEqual(idsOf(fake.ai.requests.at(-1)!), [spec.id]);
});

test('una spec que Hebra no deja leer se dice por su nombre y no llega a la IA', async (t) => {
  const { fake, spec, plugin, locked } = await open(t, { turns: [READ, { text: 'No puedo.' }] });
  locked.add(spec.id);
  await plugin.say('léela');
  assert.match(plugin.chat.messages('tool-warn')[0], /«Pagos» no se puede leer.*carpeta excluida de la IA/);
  const sent = JSON.stringify(fake.ai.requests);
  assert.ok(!sent.includes('«Pagos»') && !sent.includes('## Producto'));
  assert.deepEqual(fake.ai.requests.flatMap(idsOf), []);
});

test('al abrir una spec que no se puede leer se avisa, y las demás siguen funcionando', async (t) => {
  const app = await open(t, { turns: [READ, { text: 'Leída.' }] });
  const { fake, plugin, locked } = app;
  const hidden = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  locked.add(hidden.id);
  await switchSpec(app, hidden);
  await until('avisa', () => fake.recorded.notices.length > 0);
  assert.match(String(JSON.stringify(fake.recorded.notices)), /no se puede leer ni cambiar/);
  assert.match(plugin.chat.el.querySelector('select')!.textContent!, /Otra \(no disponible\)/);

  const usable = await seedSpec(fake, specTemplate('Buena'), 'Tercer proyecto');
  await switchSpec(app, usable);
  await plugin.say('léela');
  assert.deepEqual(plugin.chat.messages('error'), []);
  assert.deepEqual(idsOf(fake.ai.requests.at(-1)!), [usable.id]);
});

test('una spec excluida se avisa una vez mientras siga siendo la nota activa', async (t) => {
  const app = await open(t);
  const { fake, locked } = app;
  const hidden = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  const second = await seedSpec(fake, specTemplate('Segunda'), 'Tercer proyecto');
  locked.add(hidden.id).add(second.id);
  const warned = (title: string): number =>
    fake.recorded.notices.filter((notice) => JSON.stringify(notice).includes(`«${title}»`)).length;
  const show = ({ id, folderId }: typeof hidden, title: string): void =>
    fake.setActiveNote({ id, title, folderId } as never);

  // Hebra vuelve a avisar de la misma nota cada vez que la repinta.
  show(hidden, 'Otra');
  show(hidden, 'Otra');
  await until('avisa', () => warned('Otra') > 0);
  show(hidden, 'Otra');
  show(second, 'Segunda');
  await until('avisa de la segunda', () => warned('Segunda') > 0);
  assert.equal(warned('Otra'), 1);

  show(hidden, 'Otra');
  await until('al volver a ella avisa otra vez', () => warned('Otra') === 2);
});

test('una nota enlazada que no se puede leer se dice y no entra en noteIds', async (t) => {
  const { fake, spec, plugin, locked } = await open(t, { ...linking, turns: [...readBoth, { text: 'Sigo sin ella.' }] });
  locked.add(LINKED_ID);
  await plugin.say('lee');
  assert.match(plugin.chat.messages('tool-warn')[0], /«Enlazada» no se puede leer/);
  assert.deepEqual(idsOf(fake.ai.requests.at(-1)!), [spec.id]);
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Sigo sin ella.');
});

test('una nota leída que pasa a estar excluida se deja atrás con una conversación nueva', async (t) => {
  const { fake, spec, plugin } = await open(t, { turns: [READ, { text: 'Leída.' }, { error: 'note_excluded' }, { text: 'Hola.' }] });
  await plugin.say('lee');
  await plugin.say('sigue');
  assert.match(plugin.chat.messages('error')[0], /pulsa «Conversación nueva»/);

  plugin.chat.click('Conversación nueva');
  assert.deepEqual(plugin.chat.messages('user'), []);
  assert.deepEqual(plugin.chat.messages('error'), []);
  await plugin.say('empezamos');

  const last = fake.ai.requests.at(-1)!;
  assert.equal(last.items.length, 1);
  assert.deepEqual(idsOf(last), [spec.id], 'solo la spec activa, que va en las instrucciones');
});
