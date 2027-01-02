/** Una conversación por spec: lo hablado de una no llega al modelo cuando se habla de otra. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { PluginAiRequest } from 'hebra-plugin-api/v2';
import type { FakeAiTurn } from 'hebra-plugin-api/v2/testing';
import { ChatSession, type TurnEvent } from '../src/agent/chat';
import { createMotor } from '../src/agent/motor';
import type { Turn } from '../src/agent/tools/tool';
import { createSpecSession } from '../src/specs/session';
import { specTemplate } from '../src/specs/store';
import { bodyOf, makeFake, orderProblems, seedProject, seedSpec } from './helpers';
import { ASK, READ, call, editByHand, open, rewrite, switchSpec, using, type Opening, type Pauses } from './turn-app';

const sentIn = (request: PluginAiRequest): string => JSON.stringify(request.items);

const switched = (title: string): string =>
  `Ahora hablamos de «${title}». No tengo en cuenta lo hablado de otras specs.`;

/** El plugin abierto con «Pagos» delante y otra spec, «Reservas», en otro proyecto. */
async function openTwo(t: TestContext, opening: Opening) {
  const app = await open(t, opening);
  const other = await seedSpec(app.fake, specTemplate('Reservas'), 'Otro proyecto');
  return { ...app, other };
}

const switchLines = (app: Awaited<ReturnType<typeof openTwo>>): string[] =>
  app.plugin.chat.messages('tool-ok').filter((text) => text.startsWith('Ahora hablamos'));

test('un turno sobre otra spec no lleva nada de la anterior, y al volver sigue donde estaba', async (t) => {
  const app = await openTwo(t, { turns: [READ, { text: 'App para Android.' }, { text: 'Dime.' }, { text: 'Sigo.' }] });
  const { fake, spec, other, plugin } = app;
  await plugin.say('cobros con tarjeta');
  assert.deepEqual(switchLines(app), [], 'en el primer turno no sale');

  await switchSpec(app, other);
  await plugin.say('reservas de pistas');
  const onOther = sentIn(fake.ai.requests.at(-1)!);
  for (const text of ['cobros con tarjeta', 'App para Android', '## Producto', '«Pagos»']) {
    assert.ok(!onOther.includes(text), `«${text}» es de la otra spec`);
  }
  assert.deepEqual(switchLines(app), [switched('Reservas')]);

  await switchSpec(app, spec);
  await plugin.say('seguimos');
  const back = sentIn(fake.ai.requests.at(-1)!);
  assert.ok(back.includes('cobros con tarjeta') && back.includes('App para Android') && back.includes('## Producto'));
  assert.ok(!back.includes('reservas de pistas'));
  assert.deepEqual(switchLines(app), [switched('Reservas'), switched('Pagos')]);
  assert.equal(plugin.chat.messages('user').length, 3, 'en pantalla sigue todo');

  plugin.chat.click('Conversación nueva');
  await switchSpec(app, other);
  await plugin.say('de cero');
  assert.equal(fake.ai.requests.at(-1)!.items.length, 1);
  assert.deepEqual(switchLines(app), []);
});

test('al volver a una spec hay que leerla otra vez antes de escribir', async (t) => {
  const app = await openTwo(t, { turns: [READ, { text: 'Leída.' }, { text: 'Dime.' }, rewrite('De memoria'), { text: 'La leo.' }] });
  const { fake, spec, other, plugin } = app;
  await plugin.say('lee');
  const before = await bodyOf(fake, spec.id);
  await switchSpec(app, other);
  await plugin.say('hola');
  await switchSpec(app, spec);
  await plugin.say('escribe');

  assert.equal(await bodyOf(fake, spec.id), before);
  assert.match(sentIn(fake.ai.requests.at(-1)!), /todavía no has leído esta spec/);
});

test('un aviso sobre otra spec espera a la conversación de esa spec', async (t) => {
  const pauses: Pauses = {};
  const app = await openTwo(t, { pauses, turns: [READ, rewrite('Del chat'), { text: 'Dime.' }, { text: 'Sigo.' }] });
  const { fake, spec, other, plugin } = app;
  pauses[2] = async () => void editByHand(fake, spec.id);
  await plugin.say('escribe');
  await switchSpec(app, other);
  await plugin.press('Mantener lo mío');

  await plugin.say('hola');
  assert.ok(!sentIn(fake.ai.requests.at(-1)!).includes('Aviso de Especulador'));
  await switchSpec(app, spec);
  await plugin.say('seguimos');
  assert.match(sentIn(fake.ai.requests.at(-1)!), /Aviso de Especulador: en «Pagos» la persona se ha quedado/);
});

test('pinchar una opción antigua usa la conversación de su spec, no la de la activa', async (t) => {
  const app = await openTwo(t, { turns: [ASK, { text: 'Dime.' }, { text: 'Apuntado.' }] });
  const { fake, other, plugin } = app;
  await plugin.say('cobros');
  await switchSpec(app, other);
  await plugin.say('reservas de pistas');
  await plugin.press('Tarjeta');

  const picked = sentIn(fake.ai.requests.at(-1)!);
  assert.ok(picked.includes('cobros') && !picked.includes('reservas de pistas'));
  assert.deepEqual(switchLines(app), [switched('Reservas'), switched('Pagos')]);
});

const CREATE = using(call('crear_spec', { titulo: 'Avisos' }));

/** La conversación sin pantalla, para empezar sin ninguna spec. */
async function withoutScreen(t: TestContext, turns: readonly FakeAiTurn[]) {
  const fake = makeFake({ ai: { turns } });
  const { specsId } = await seedProject(fake, 'Proyecto');
  const chat = new ChatSession((noteIds) => createMotor(fake.api, noteIds));
  const session = createSpecSession();
  /** Lo que ve la persona en un turno sobre `specId`; devuelve también la spec en la que acaba. */
  const say = async (text: string, specId: string | null) => {
    const turn: Turn = { api: fake.api, session, specId, resolveFolder: async () => specsId };
    const events: TurnEvent[] = [];
    for await (const event of chat.send(text, turn)) events.push(event);
    return { specId: turn.specId, events };
  };
  t.after(() => assert.deepEqual(fake.ai.requests.flatMap(({ items }) => orderProblems(items)), []));
  return { fake, specsId, say };
}

const noSwitchLine = (events: readonly TurnEvent[]): boolean =>
  !events.some((event) => event.type === 'done' && event.text.startsWith('Ahora hablamos'));

test('lo hablado sin spec pasa a la que se crea, y deja de estar sin spec', async (t) => {
  const { fake, say } = await withoutScreen(t, [{ text: 'Cuéntame.' }, CREATE, { text: 'Creada.' }, { text: 'Sigo.' }, { text: 'Dime.' }]);
  await say('quiero avisos por correo', null);
  const { specId } = await say('créala', null);
  const next = await say('sigue', specId);
  assert.ok(sentIn(fake.ai.requests.at(-1)!).includes('quiero avisos por correo'));
  assert.ok(noSwitchLine(next.events), 'la acaba de crear el chat');

  await say('otra cosa', null);
  assert.equal(fake.ai.requests.at(-1)!.items.length, 1);
});

test('la spec que se crea hablando de otra se queda con ese intercambio y sin lo anterior', async (t) => {
  const { fake, specsId, say } = await withoutScreen(t, [{ text: 'Anotado.' }, CREATE, { text: 'Creada.' }, { text: 'Sigo.' }, { text: 'Dime.' }]);
  const pagos = await fake.api.vault.noteCreate({ folderId: specsId, body: specTemplate('Pagos') });
  await say('cobros con tarjeta', pagos.id);
  const { specId } = await say('abre otra para los avisos', pagos.id);
  const afterCreating = sentIn(fake.ai.requests.at(-1)!);
  assert.ok(afterCreating.includes('abre otra') && !afterCreating.includes('cobros con tarjeta'));

  const next = await say('sigue', specId);
  const onNew = sentIn(fake.ai.requests.at(-1)!);
  assert.ok(onNew.includes('abre otra') && !onNew.includes('cobros con tarjeta'));
  assert.ok(noSwitchLine(next.events));

  await say('volvemos', pagos.id);
  const back = sentIn(fake.ai.requests.at(-1)!);
  assert.ok(back.includes('cobros con tarjeta') && !back.includes('abre otra'));
});
