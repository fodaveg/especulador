/**
 * Turnos completos: `activate` de main.ts, motor.ts, Soplo con su tope de gasto y el host falso
 * oficial con los permisos y los servidores de hebra.json. Solo contesta de mentira Mistral.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { FakePluginApiV2 } from 'hebra-plugin-api/v2/testing';
import { specTemplate } from '../src/specs/store';
import { bodyOf, deviceStorage, makeFake, seedSpec } from './helpers';
import { fakeMistral, type MistralStep } from './mistral';
import { startPlugin, until } from './plugin';

const KEY = 'clave-de-prueba-abcd';
const EXPENSIVE = { text: 'Caro.', usage: { prompt_tokens: 1_000_000, completion_tokens: 1000 } };
const READ: MistralStep = { tool: { name: 'leer_spec_activa', input: {} } };
const rewriteCall = (contenido: string) => ({ name: 'reescribir_seccion', input: { seccion: 'Producto', contenido } });
const rewrite = (contenido: string): MistralStep => ({ tool: rewriteCall(contenido) });

/** El plugin abierto con una spec delante y, salvo que se diga, la clave puesta. */
async function open(t: TestContext, { key = KEY, steps = [] as MistralStep[] } = {}) {
  const mistral = fakeMistral(steps);
  const disk = new Map<string, unknown>();
  const fake = makeFake({
    http: (request) => mistral.http(request),
    extensions: { device: () => deviceStorage(disk) }
  });
  const spec = await seedSpec(fake, specTemplate('Pagos'));
  if (key) await fake.api.secrets.set('mistral-api-key', key);
  fake.setActiveNote({ id: spec.id, title: 'Pagos', folderId: spec.folderId } as never);
  await fake.settle();
  const plugin = await startPlugin(fake.api);
  t.after(() => plugin.close());
  await until('la spec abierta es la activa', () => plugin.chat.el.querySelector('select')!.value === spec.id);
  return { fake, mistral, spec, plugin, disk };
}

/** La API que recibe otra ventana de la misma Hebra: los ajustes y el disco son los mismos. */
const otherWindow = (fake: FakePluginApiV2, disk: Map<string, unknown>): HebraPluginApi => ({
  ...fake.api,
  // El host falso es uno solo y no admite dos veces el mismo comando.
  ui: { ...fake.api.ui, registerCommand: () => () => {} },
  storage: { settings: fake.api.storage.settings, device: deviceStorage(disk) } as HebraPluginApi['storage']
});

const editByHand = (fake: FakePluginApiV2, id: string): string => {
  const body = '# Pagos\n\n## Producto\n\nEscrito a mano\n';
  fake.host.touchNote(id, body);
  return body;
};

test('un turno entero lee la spec, la escribe y contesta desde el servidor europeo', async (t) => {
  const { fake, mistral, spec, plugin } = await open(t, {
    steps: [READ, rewrite('Cobrar con tarjeta'), { text: 'Ya está en Producto.' }]
  });
  await plugin.say('Quiero cobrar con tarjeta');

  assert.deepEqual(plugin.chat.messages('error'), []);
  assert.ok((await bodyOf(fake, spec.id)).includes('## Producto\n\nCobrar con tarjeta\n\n## Técnico'));
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Ya está en Producto.');
  const urls = new Set(fake.recorded.httpRequests.map(({ url }) => new URL(url).host));
  assert.deepEqual([...urls], ['api.eu.mistral.ai']);
  assert.equal(mistral.requests[0].model, 'mistral-small-2603');
  assert.ok(!plugin.chat.text.includes('## Técnico'), 'el cuerpo que lee el modelo no se pinta en el chat');
});

test('el segundo turno lleva el historial y el cuerpo de la spec que se leyó', async (t) => {
  const { mistral, plugin } = await open(t, { steps: [READ, { text: 'Leída.' }, { text: 'Sigo.' }] });
  await plugin.say('Léela');
  await plugin.say('Sigue');
  const sent = JSON.stringify(mistral.requests[2].messages);
  assert.ok(sent.includes('Léela') && sent.includes('## Producto') && sent.includes('Leída.'));
});

test('sin clave lo dice; puesta en los ajustes, sirve al reintentar sin recargar', async (t) => {
  const { fake, mistral, plugin } = await open(t, { key: '', steps: [{ text: 'Hola.' }] });
  await plugin.say('hola');
  assert.match(plugin.chat.messages('error')[0], /Falta la clave/);
  plugin.chat.click('Abrir ajustes');
  plugin.chat.click('Abrir ajustes');
  assert.equal(plugin.settingsOpened(), 2, 'se pueden volver a abrir si se cerraron sin poner la clave');

  const settings = plugin.openSettings();
  settings.fill('input[type=password]', `  ${KEY}\n`);
  settings.click('Guardar');
  await until('la clave se guarda', () => settings.text.includes('Clave guardada'));
  assert.equal(await fake.api.secrets.get('mistral-api-key'), KEY);
  assert.ok(settings.text.includes('Termina en abcd'));
  assert.ok(!settings.el.innerHTML.includes(KEY) && settings.el.querySelector('input')!.value === '');

  await plugin.press('Reintentar');
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Hola.');
  assert.equal(mistral.requests.length, 1);
});

test('quitar la clave la borra del llavero', async (t) => {
  const { fake, plugin } = await open(t);
  const settings = plugin.openSettings();
  await until('se ve la clave guardada', () => settings.text.includes('Termina en abcd'));
  settings.click('Quitar');
  await until('se quita', () => settings.text.includes('Clave quitada'));
  assert.equal(await fake.api.secrets.get('mistral-api-key'), null);
});

test('al llegar al tope del día no sale nada a la red, ni después de recargar', async (t) => {
  const { fake, mistral, plugin } = await open(t, { steps: [EXPENSIVE, { text: 'Otra vez.' }] });
  const settings = plugin.openSettings();
  settings.fill('input[inputmode=decimal]', '0,1', 'change');
  await until('el tope se guarda', () => settings.text.includes('Tope guardado'));

  await plugin.say('uno');
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Caro.');

  await plugin.close();
  const reloaded = await startPlugin(fake.api);
  t.after(() => reloaded.close());
  await reloaded.say('dos');
  assert.match(reloaded.chat.messages('error')[0], /tope de gasto de hoy/);
  assert.equal(mistral.requests.length, 1, 'la segunda petición no ha salido');
  const shown = reloaded.openSettings();
  await until('se ve lo gastado', () => /Hoy llevas 0,1\d+ USD/.test(shown.text));

  shown.fill('input[inputmode=decimal]', '5', 'change');
  await until('el tope se sube', () => shown.text.includes('Tope guardado'));
  await reloaded.press('Reintentar');
  assert.equal(reloaded.chat.messages('assistant').at(-1), 'Otra vez.');
});

test('lo que gasta una ventana cuenta en la otra, aunque ya estuviera abierta', async (t) => {
  const { fake, mistral, plugin, disk } = await open(t, { steps: [{ text: 'Uno.' }, EXPENSIVE] });
  await fake.api.storage.settings.save({ spendCapUsd: 0.1 });
  await plugin.say('uno');
  const second = await startPlugin(otherWindow(fake, disk));
  t.after(() => second.close());
  await plugin.say('dos');
  await second.say('tres');
  assert.match(second.chat.messages('error')[0], /tope de gasto de hoy/);
  assert.equal(mistral.requests.length, 2);
});

test('dos turnos a la vez en dos ventanas suman los dos gastos', async (t) => {
  let answerFirst = (): void => {};
  const { fake, mistral, plugin, disk } = await open(t, {
    steps: [() => new Promise((resolve) => (answerFirst = () => resolve(EXPENSIVE))), EXPENSIVE]
  });
  const second = await startPlugin(otherWindow(fake, disk));
  t.after(() => second.close());
  plugin.type('uno');
  await until('el primero está en marcha', () => mistral.requests.length === 1);
  await second.say('dos');
  answerFirst();
  await plugin.idle();
  const settings = second.openSettings();
  // Cada uno cuesta unos 0,17 USD.
  await until('se ven los dos gastos', () => /Hoy llevas 0,3\d* USD/.test(settings.text));
});

test('los ajustes que llegan de otro dispositivo no ponen a cero el gasto de este', async (t) => {
  const { fake, mistral, plugin } = await open(t, { steps: [EXPENSIVE] });
  await plugin.say('uno');
  const today = new Date().toISOString().slice(0, 10);
  await fake.api.storage.settings.save({ spendCapUsd: 0.1, spendByDevice: { otro: { day: today, usd: 0 } } });
  await plugin.say('dos');
  assert.match(plugin.chat.messages('error')[0], /tope de gasto de hoy/);
  assert.equal(mistral.requests.length, 1);
});

test('lo que gasta otro dispositivo no cuenta en el tope de este', async (t) => {
  const { fake, plugin } = await open(t, { steps: [{ text: 'Hola.' }] });
  const today = new Date().toISOString().slice(0, 10);
  await fake.api.storage.settings.save({ spendByDevice: { otro: { day: today, usd: 99 } } });
  await plugin.say('hola');
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Hola.');
  const settings = plugin.openSettings();
  await until('dice de qué dispositivo habla', () => settings.text.includes('El tope es por dispositivo'));
});

test('con el registro de gasto dañado no se envía nada, se dice y se puede reiniciar', async (t) => {
  const { fake, mistral, plugin } = await open(t, { steps: [{ text: 'Hola.' }, { text: 'Otra vez.' }] });
  await plugin.say('hola');
  const { spendByDevice } = (await fake.api.storage.settings.load<{ spendByDevice: Record<string, unknown> }>())!;
  const [device] = Object.keys(spendByDevice);
  await fake.api.storage.settings.save({ spendByDevice: { [device]: { day: 'ayer', usd: 'mucho' } } });

  await plugin.say('dos');
  assert.match(plugin.chat.messages('error')[0], /está dañado.*Reinícialo en los ajustes/);
  assert.equal(plugin.chat.buttons('Abrir ajustes').length, 1);
  assert.equal(mistral.requests.length, 1);

  const settings = plugin.openSettings();
  await until('ofrece reiniciar', () => settings.buttons('Reiniciar el gasto de hoy')[0]?.hidden === false);
  settings.click('Reiniciar el gasto de hoy');
  await until('se reinicia', () => settings.text.includes('Gasto de hoy reiniciado'));
  assert.ok(settings.buttons('Reiniciar el gasto de hoy')[0].hidden);
  await plugin.press('Reintentar');
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Otra vez.');
});

test('si Mistral no acepta la clave, se dice y se ofrecen los ajustes; si pide esperar, solo reintentar', async (t) => {
  const { plugin } = await open(t, { steps: [{ status: 401 }, { status: 429 }, { text: 'Ya.' }] });
  await plugin.say('hola');
  assert.match(plugin.chat.messages('error')[0], /no acepta la clave/);
  assert.equal(plugin.chat.buttons('Abrir ajustes').length, 1);
  await plugin.say('otra');
  assert.match(plugin.chat.messages('error')[1], /pide esperar/);
  assert.equal(plugin.chat.buttons('Abrir ajustes').length, 1, 'esperar no se arregla en los ajustes');
  await plugin.press('Reintentar');
  assert.equal(plugin.chat.messages('assistant').at(-1), 'Ya.');
});

test('cerrar y volver a abrir el panel deja la conversación viva', async (t) => {
  const { plugin } = await open(t, { key: '', steps: [{ text: 'Hola.' }, { text: 'Sigo aquí.' }] });
  await plugin.say('uno');
  const settings = plugin.openSettings();
  settings.fill('input[type="password"]', KEY);
  settings.click('Guardar');
  await until('se guarda', () => settings.text.includes('Clave guardada'));

  plugin.reopenChat();
  await plugin.press('Reintentar');
  await plugin.say('dos');
  assert.deepEqual(plugin.chat.messages('user'), ['uno', 'dos']);
  assert.deepEqual(plugin.chat.messages('assistant').slice(-2), ['Hola.', 'Sigo aquí.']);
});

test('un tope que no es un número mayor que cero no se guarda', async (t) => {
  const { fake, plugin } = await open(t);
  const settings = plugin.openSettings();
  settings.fill('input[inputmode=decimal]', 'mucho', 'change');
  await until('se rechaza', () => settings.text.includes('Se queda el que había'));
  assert.equal((await fake.api.storage.settings.load<{ spendCapUsd?: number }>())?.spendCapUsd, undefined);
  assert.equal(settings.el.querySelector<HTMLInputElement>('input[inputmode=decimal]')!.value, '5');
});

test('el modelo elegido en los ajustes vale desde el siguiente mensaje', async (t) => {
  const { mistral, plugin } = await open(t, { steps: [{ text: 'Uno.' }, { text: 'Dos.' }] });
  await plugin.say('uno');
  const settings = plugin.openSettings();
  settings.fill('select', 'mistral-large-4', 'change');
  await until('el modelo se guarda', () => settings.text.includes('Modelo guardado'));
  await plugin.say('dos');
  assert.deepEqual(mistral.requests.map(({ model }) => model), ['mistral-small-2603', 'mistral-large-4']);
});

test('el modelo no escribe en una spec que no ha leído', async (t) => {
  const { fake, spec, plugin } = await open(t, { steps: [rewrite('A ciegas'), { text: 'La leo.' }] });
  const before = await bodyOf(fake, spec.id);
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), before);
});

test('leer y escribir en la misma respuesta no pisa lo que el modelo aún no ha visto', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    steps: [{ tool: [{ name: 'leer_spec_activa', input: {} }, rewriteCall('Inventado sin leer')] }, { text: 'La he leído.' }]
  });
  const mine = editByHand(fake, spec.id);
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.deepEqual(plugin.chat.messages('error'), []);
});

test('tras un turno fallido el modelo tiene que volver a leer', async (t) => {
  const broken: MistralStep = () => {
    throw new Error('sin red');
  };
  const { fake, spec, plugin } = await open(t, { steps: [READ, broken, rewrite('De memoria'), { text: 'La leo.' }] });
  const before = await bodyOf(fake, spec.id);
  await plugin.say('lee');
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), before);
});

test('exportar no hace que el chat dé por visto lo que ha escrito la persona', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    steps: [READ, { text: 'Leída.' }, rewrite('Del chat')]
  });
  await plugin.say('lee');
  const mine = editByHand(fake, spec.id);
  plugin.chat.click('Exportar la spec activa a Markdown');
  await until('termina de exportar', () => fake.recorded.notices.length > 0);
  await plugin.say('escribe');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.equal(plugin.chat.buttons('Mantener lo mío').length, 1);
});

test('pinchar una opción registra la decisión y tampoco da por vista la edición de la persona', async (t) => {
  const { fake, spec, plugin } = await open(t, {
    steps: [
      READ,
      { tool: { name: 'preguntar_con_opciones', input: { pregunta: '¿Cobro?', opciones: ['Tarjeta', 'Bizum'] } } },
      rewrite('Del chat'),
      { text: 'La leo antes.' }
    ]
  });
  await plugin.say('pregunta');
  editByHand(fake, spec.id);
  await plugin.press('Bizum');
  const body = await bodyOf(fake, spec.id);
  assert.match(body, /\*\*¿Cobro\?\*\*: Bizum/);
  assert.ok(body.includes('Escrito a mano') && !body.includes('Del chat'));
});

test('el turno escribe en la spec con la que empezó aunque se abra otra a mitad', async (t) => {
  const steps: MistralStep[] = [READ];
  const { fake, spec, plugin } = await open(t, { steps });
  const other = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  const otherBody = await bodyOf(fake, other.id);
  steps.push(
    async () => {
      fake.setActiveNote({ id: other.id, title: 'Otra', folderId: other.folderId } as never);
      await until('la otra pasa a ser la activa', () => plugin.chat.el.querySelector('select')!.value === other.id);
      return { tool: { name: 'reescribir_seccion', input: { seccion: 'Producto', contenido: 'De pagos' } } };
    },
    { text: 'Hecho.' }
  );
  await plugin.say('escribe');
  assert.ok((await bodyOf(fake, spec.id)).includes('De pagos'));
  assert.equal(await bodyOf(fake, other.id), otherBody);
});

/** Un turno que acaba en conflicto: la persona escribe después de que el modelo lea. */
async function openConflict(t: TestContext, ...after: MistralStep[]) {
  const steps: MistralStep[] = [READ];
  const app = await open(t, { steps });
  let mine = '';
  steps.push(
    () => {
      mine = editByHand(app.fake, app.spec.id);
      return { tool: { name: 'reescribir_seccion', input: { seccion: 'Producto', contenido: 'Del chat' } } };
    },
    ...after
  );
  await app.plugin.say('escribe');
  assert.equal(await bodyOf(app.fake, app.spec.id), mine, 'no se ha escrito nada');
  assert.ok(app.plugin.chat.text.includes('- Escrito a mano') && app.plugin.chat.text.includes('+ Del chat'));
  return { ...app, mine };
}

test('conflicto: mantener lo mío deja la nota como está y se lo cuenta al modelo', async (t) => {
  const { fake, mistral, mine, spec, plugin } = await openConflict(t, { text: 'De acuerdo.' });
  await plugin.press('Mantener lo mío');
  assert.equal(await bodyOf(fake, spec.id), mine);
  await plugin.say('sigue');
  assert.ok(JSON.stringify(mistral.requests.at(-1)!.messages.at(-1)).includes('ha descartado tu cambio'));
});

test('conflicto: aceptar lo del chat escribe su sección sobre el texto de ahora', async (t) => {
  const { fake, spec, plugin } = await openConflict(t);
  await plugin.press('Aceptar lo del chat');
  assert.equal(await bodyOf(fake, spec.id), '# Pagos\n\n## Producto\n\nDel chat\n');
});

test('conflicto: si la nota vuelve a cambiar, aceptar no escribe y pregunta otra vez', async (t) => {
  const { fake, spec, plugin } = await openConflict(t);
  const again = '# Pagos\n\n## Producto\n\nSegunda edición\n';
  fake.host.touchNote(spec.id, again);
  await plugin.press('Aceptar lo del chat');
  assert.equal(await bodyOf(fake, spec.id), again);
  assert.ok(plugin.chat.text.includes('- Segunda edición'));
  await plugin.press('Aceptar lo del chat');
  assert.ok((await bodyOf(fake, spec.id)).includes('Del chat'));
});

test('conflicto: fusionar a mano abre la nota y deja el texto del chat para copiar', async (t) => {
  const { fake, mine, spec, plugin } = await openConflict(t);
  await plugin.press('Fusionar a mano');
  await fake.settle();
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.equal(fake.recorded.openedNotes.at(-1)?.id, spec.id);
  const offered = plugin.chat.el.querySelector<HTMLTextAreaElement>('textarea[readonly]')!;
  assert.ok(offered.value.includes('Del chat'));
});

test('con un turno en marcha no se puede empezar otro por ninguna vía', async (t) => {
  let answer = (): void => {};
  const { fake, mistral, spec, plugin } = await open(t, {
    steps: [
      { tool: { name: 'preguntar_con_opciones', input: { pregunta: '¿Cobro?', opciones: ['Tarjeta', 'Bizum'] } } },
      () => new Promise((resolve) => (answer = () => resolve({ text: 'Listo.' })))
    ]
  });
  await plugin.say('pregunta');
  plugin.type('mejor lo escribo');
  await until('la petición sale', () => mistral.requests.length === 2);
  assert.ok(plugin.chat.text.includes('Escribiendo en «Pagos»'));
  assert.ok(plugin.chat.buttons('Tarjeta')[0].disabled);
  plugin.type('y otra cosa');
  answer();
  await plugin.idle();
  assert.equal(mistral.requests.length, 2);
  assert.ok(!(await bodyOf(fake, spec.id)).includes('Tarjeta'));
});

test('reintentar repite el mismo turno, en su spec y sin registrar dos veces la decisión', async (t) => {
  const steps: MistralStep[] = [
    { tool: { name: 'preguntar_con_opciones', input: { pregunta: '¿Cobro?', opciones: ['Tarjeta', 'Bizum'] } } },
    () => {
      throw new Error('sin red');
    },
    READ,
    rewrite('Con tarjeta'),
    { text: 'Hecho.' }
  ];
  const { fake, mistral, spec, plugin } = await open(t, { steps });
  const other = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  await plugin.say('pregunta');
  await plugin.press('Tarjeta');
  assert.equal(plugin.chat.messages('error').length, 1);

  fake.setActiveNote({ id: other.id, title: 'Otra', folderId: other.folderId } as never);
  await until('la otra pasa a ser la activa', () => plugin.chat.el.querySelector('select')!.value === other.id);
  plugin.chat.fill('form textarea', 'esto no se ha enviado');
  await plugin.press('Reintentar');

  const users = mistral.requests.at(-1)!.messages.filter(({ role }) => role === 'user');
  assert.equal(users.length, 2, 'el mensaje fallido no se queda duplicado en el historial');
  assert.ok(JSON.stringify(users.at(-1)).includes('Tarjeta'));
  const body = await bodyOf(fake, spec.id);
  assert.equal(body.match(/\*\*¿Cobro\?\*\*/g)?.length, 1);
  assert.ok(body.includes('Con tarjeta'));
  assert.ok(!(await bodyOf(fake, other.id)).includes('Con tarjeta'));
  assert.ok(plugin.chat.buttons('Reintentar')[0].disabled, 'el botón gastado no repite el turno');
});

test('una respuesta cortada o vacía se dice', async (t) => {
  const { plugin } = await open(t, { steps: [{ text: 'Empiezo y', finish: 'length' }, { text: '' }] });
  await plugin.say('largo');
  assert.ok(plugin.chat.messages('assistant').includes('Empiezo y'));
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /cortado/);
  await plugin.say('nada');
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /sin contestar/);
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
    steps: [{ tool: { name: 'crear_spec', input: { titulo: 'Avisos: v2' } } }, { text: 'Creada.' }]
  });
  await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  await plugin.say('crea una de avisos');
  await until('se abre', () => fake.recorded.openedNotes.length === 1);
  const created = await fake.api.vault.noteRead(fake.recorded.openedNotes[0].id);
  assert.equal(created?.folderId, spec.folderId);
  assert.equal(created?.title, 'Avisos: v2');
  await until('sale en la barra', () => plugin.chat.el.querySelector('select')!.value === created!.id);
});
