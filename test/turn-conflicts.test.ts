/** Nada pisa lo que la persona ha escrito: lectura previa, decisiones y conflictos. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { FakeAiTurn } from 'hebra-plugin-api/v2/testing';
import { specTemplate } from '../src/specs/store';
import { beforeSaving, bodyOf, seedSpec } from './helpers';
import { until } from './plugin';
import { call, using, READ, rewriteCall, rewrite, ASK, type Opening, type Pauses, open, switchSpec, editByHand } from './turn-app';

test('el modelo no escribe en una spec que no ha leído', async (t) => {
  const { fake, spec, plugin } = await open(t, { turns: [rewrite('A ciegas'), { text: 'La leo.' }] });
  const before = await bodyOf(fake, spec.id);
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), before);
});

test('leer y escribir en la misma respuesta no pisa lo que el modelo aún no ha visto', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    turns: [using(call('leer_spec_activa'), rewriteCall('Inventado sin leer')), { text: 'La he leído.' }]
  });
  const mine = editByHand(fake, spec.id);
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.deepEqual(plugin.chat.messages('error'), []);
});

test('tras un turno fallido el modelo tiene que volver a leer', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    turns: [READ, { error: 'offline' }, rewrite('De memoria'), { text: 'La leo.' }]
  });
  const before = await bodyOf(fake, spec.id);
  await plugin.say('lee');
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), before);
});

test('exportar no hace que el chat dé por visto lo que ha escrito la persona', async (t) => {
  const { fake, spec, plugin } = await open(t, { turns: [READ, { text: 'Leída.' }, rewrite('Del chat')] });
  await plugin.say('lee');
  const mine = editByHand(fake, spec.id);
  plugin.chat.click('Exportar la spec activa a Markdown');
  await until('termina de exportar', () => fake.recorded.notices.length > 0);
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.equal(plugin.chat.buttons('Mantener lo mío').length, 1);
});

test('pinchar una opción registra la decisión y tampoco da por vista la edición de la persona', async (t) => {
  const { fake, spec, plugin } = await open(t, { turns: [READ, ASK, rewrite('Del chat'), { text: 'La leo antes.' }] });
  await plugin.say('pregunta');
  editByHand(fake, spec.id);
  await plugin.press('Bizum');
  const body = await bodyOf(fake, spec.id);
  assert.match(body, /\*\*¿Cobro\?\*\*: Bizum/);
  assert.ok(body.includes('Escrito a mano') && !body.includes('Del chat'));
});

test('el turno escribe en la spec con la que empezó aunque se abra otra a mitad', async (t) => {
  const pauses: Pauses = {};
  const app = await open(t, { pauses, turns: [READ, rewrite('De pagos'), { text: 'Hecho.' }] });
  const { fake, spec, plugin } = app;
  const other = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  const otherBody = await bodyOf(fake, other.id);
  pauses[2] = () => switchSpec(app, other);
  await plugin.say('escribe');
  assert.ok((await bodyOf(fake, spec.id)).includes('De pagos'));
  assert.equal(await bodyOf(fake, other.id), otherBody);
});

/** Un turno que acaba en conflicto: la persona escribe después de que el modelo lea. */
const openConflict = (t: TestContext, ...after: FakeAiTurn[]) => openConflictWith(t, {}, ...after);

async function openConflictWith(t: TestContext, { wrap }: Pick<Opening, 'wrap'>, ...after: FakeAiTurn[]) {
  const pauses: Pauses = {};
  const app = await open(t, { pauses, wrap, turns: [READ, rewrite('Del chat'), ...after] });
  let mine = '';
  pauses[2] = async () => void (mine = editByHand(app.fake, app.spec.id));
  await app.plugin.say('escribe');
  assert.equal(await bodyOf(app.fake, app.spec.id), mine, 'no se ha escrito nada');
  assert.ok(app.plugin.chat.text.includes('- Escrito a mano') && app.plugin.chat.text.includes('+ Del chat'));
  return { ...app, mine };
}

test('conflicto: mantener lo mío deja la nota como está y se lo cuenta al modelo', async (t) => {
  const { fake, mine, spec, plugin } = await openConflict(t, {}, { text: 'De acuerdo.' });
  await plugin.press('Mantener lo mío');
  assert.equal(await bodyOf(fake, spec.id), mine);
  await plugin.say('sigue');
  assert.ok(JSON.stringify(fake.ai.requests.at(-1)!.items.at(-1)).includes('ha descartado tu cambio'));
});

test('conflicto: aceptar lo del chat escribe su sección sobre el texto de ahora', async (t) => {
  const { fake, spec, plugin } = await openConflict(t, {});
  await plugin.press('Aceptar lo del chat');
  assert.equal(await bodyOf(fake, spec.id), '# Pagos\n\n## Producto\n\nDel chat\n');
});

test('conflicto: si la nota vuelve a cambiar, aceptar no escribe y pregunta otra vez', async (t) => {
  const { fake, spec, plugin } = await openConflict(t, {});
  const again = '# Pagos\n\n## Producto\n\nSegunda edición\n';
  fake.host.touchNote(spec.id, again);
  await plugin.press('Aceptar lo del chat');
  assert.equal(await bodyOf(fake, spec.id), again);
  assert.ok(plugin.chat.text.includes('- Segunda edición'));
  await plugin.press('Aceptar lo del chat');
  assert.ok((await bodyOf(fake, spec.id)).includes('Del chat'));
});

test('conflicto: si aceptar cambiaría ahora Decisiones, se descarta y la persona lee por qué', async (t) => {
  const { fake, spec, plugin } = await openConflict(t, {}, READ, rewrite('Otra vez'), { text: 'Hecho.' });
  const mine = '# Pagos\n\n## Producto\n\nMío\n\n### Decisiones\n\n- Se paga en el club\n';
  fake.host.touchNote(spec.id, mine);
  await plugin.press('Aceptar lo del chat');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /Decisiones, que solo cambia al registrar una decisión/);
  assert.ok(plugin.chat.buttons('Aceptar lo del chat').every((button) => button.disabled), 'no se vuelve a preguntar');
  await plugin.say('sigue');
  assert.match(JSON.stringify(fake.ai.requests.at(-1)!.items), /se ha descartado porque ahora cambiaría la sección Decisiones/);
});

test('conflicto: tras descartarse por Decisiones, el modelo vuelve a leer y escribe en esa nota', async (t) => {
  const kept = '### Decisiones\n\n- Se paga en el club';
  const again = rewrite(`Del chat otra vez\n\n${kept}`);
  const { fake, spec, plugin } = await openConflict(t, READ, again, { text: 'Hecho.' });
  fake.host.touchNote(spec.id, `# Pagos\n\n## Producto\n\nMío\n\n${kept}\n`);
  await plugin.press('Aceptar lo del chat');
  await plugin.say('sigue');
  assert.ok((await bodyOf(fake, spec.id)).includes('Del chat otra vez'));
});

test('conflicto: si Hebra aparta lo aceptado en una copia y ya no se admite, la persona lo sabe', async (t) => {
  let race = (): void => {};
  const wrap: Opening['wrap'] = (api) => beforeSaving(api, () => race());
  const { fake, spec, plugin } = await openConflictWith(t, { wrap }, {});
  const mine = '# Pagos\n\n## Producto\n\n### Decisiones\n\n- Se paga en el club\n';
  race = () => fake.host.touchNote(spec.id, mine);
  await plugin.press('Aceptar lo del chat');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /copia de conflicto de «/);
});

test('conflicto al pinchar una opción: si el modelo la registra otra vez, el turno sigue y contesta', async (t) => {
  let race = (): void => {};
  const again = using(call('registrar_decision', { pregunta: '¿Cómo se cobra?', respuesta: 'Con Bizum' }));
  const { fake, spec, plugin } = await open(t, {
    turns: [ASK, again, { text: 'Elige qué texto se queda.' }],
    wrap: (api) => beforeSaving(api, () => race())
  });
  await plugin.say('pregunta');
  race = () => void editByHand(fake, spec.id);
  await plugin.press('Bizum');
  assert.equal(plugin.chat.buttons('Aceptar lo del chat').length, 1);
  assert.ok(plugin.chat.text.includes('Elige qué texto se queda.'));
});

test('conflicto: fusionar a mano abre la nota y deja el texto del chat para copiar', async (t) => {
  const { fake, mine, spec, plugin } = await openConflict(t, {});
  await plugin.press('Fusionar a mano');
  await fake.settle();
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.equal(fake.recorded.openedNotes.at(-1)?.id, spec.id);
  const offered = plugin.chat.el.querySelector<HTMLTextAreaElement>('textarea[readonly]')!;
  assert.ok(offered.value.includes('Del chat'));
});

test('con un turno en marcha no se puede empezar otro por ninguna vía', async (t) => {
  let answer: (() => void) | undefined;
  const { fake, spec, plugin } = await open(t, {
    turns: [ASK, { text: 'Listo.' }],
    pauses: { 2: () => new Promise((resolve) => (answer = resolve)) }
  });
  await plugin.say('pregunta');
  plugin.type('mejor lo escribo');
  await until('la petición está retenida', () => answer !== undefined);
  assert.ok(plugin.chat.text.includes('Escribiendo en «Pagos»'));
  assert.ok(plugin.chat.buttons('Tarjeta')[0].disabled);
  plugin.type('y otra cosa');
  answer!();
  await plugin.idle();
  assert.equal(fake.ai.requests.length, 2);
  assert.ok(!(await bodyOf(fake, spec.id)).includes('Tarjeta'));
});

test('reintentar repite el mismo turno, en su spec y sin registrar dos veces la decisión', async (t) => {
  const app = await open(t, { turns: [ASK, { error: 'offline' }, READ, rewrite('Con tarjeta'), { text: 'Hecho.' }] });
  const { fake, spec, plugin } = app;
  const other = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  await plugin.say('pregunta');
  await plugin.press('Tarjeta');
  assert.equal(plugin.chat.messages('error').length, 1);

  await switchSpec(app, other);
  plugin.chat.fill('.esp-chat-composer textarea', 'esto no se ha enviado');
  await plugin.press('Reintentar');

  const users = fake.ai.requests.at(-1)!.items.filter((item) => item.type === 'message' && item.role === 'user');
  assert.equal(users.length, 2, 'el mensaje fallido no se queda duplicado en el historial');
  assert.ok(JSON.stringify(users.at(-1)).includes('Tarjeta'));
  const body = await bodyOf(fake, spec.id);
  assert.equal(body.match(/\*\*¿Cobro\?\*\*/g)?.length, 1);
  assert.ok(body.includes('Con tarjeta'));
  assert.ok(!(await bodyOf(fake, other.id)).includes('Con tarjeta'));
  assert.ok(plugin.chat.buttons('Reintentar')[0].disabled, 'el botón gastado no repite el turno');
});
