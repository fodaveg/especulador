/**
 * Turnos completos: `activate` de main.ts, motor.ts, Soplo y el host falso oficial con los
 * permisos de hebra.json. Solo contesta de mentira la IA de Hebra.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC_INTERVIEW_MAX_ROUNDS } from '@fodaveg/soplo/tasks';
import { PluginAiError, type HebraPluginApi, type PluginAiErrorCode, type PluginAiRequest } from 'hebra-plugin-api/v2';
import type { FakeAiReply, FakeAiTurn, FakePluginApiV2 } from 'hebra-plugin-api/v2/testing';
import { createMotor, CHOSEN_BY_HOST } from '../src/agent/motor';
import { specTemplate } from '../src/specs/store';
import { bodyOf, DECLARED, deviceStorage, makeFake, orderProblems, seedSpec, withFiles, withLocked } from './helpers';
import { startPlugin, until } from './plugin';

const LINKED_ID = '0b6f0c1e-1f5a-4c1b-9d2e-3a4b5c6d7e8f';

const call = (name: string, input: Record<string, unknown> = {}) => ({ name, input });
const using = (...toolCalls: ReturnType<typeof call>[]): FakeAiReply => ({ toolCalls });
const READ = using(call('leer_spec_activa'));
const rewriteCall = (contenido: string) => call('reescribir_seccion', { seccion: 'Producto', contenido });
const rewrite = (contenido: string): FakeAiReply => using(rewriteCall(contenido));
const ASK = using(call('preguntar_con_opciones', { pregunta: '¿Cobro?', opciones: ['Tarjeta', 'Bizum'] }));

const WITHOUT_RETRY = ['invalid_request', 'task_not_allowed', 'plugin_not_allowed'];

/** Lo que pasa antes de que salga la petición número n (la primera es la 1). */
type Pauses = Record<number, () => Promise<void>>;

function pausing(api: HebraPluginApi, pauses: Pauses): HebraPluginApi {
  let sent = 0;
  const ai: HebraPluginApi['ai'] = {
    ...api.ai,
    async *stream(request, options) {
      await pauses[++sent]?.();
      yield* api.ai.stream(request, options);
    }
  };
  return { ...api, ai };
}

interface Opening {
  turns?: readonly FakeAiTurn[];
  body?: string;
  notes?: Record<string, string>;
  pauses?: Pauses;
}

/** El plugin abierto con una spec delante. Lo que se meta en `locked` deja de poder leerse. */
async function open(t: TestContext, { turns = [], body = specTemplate('Pagos'), notes, pauses = {} }: Opening = {}) {
  const fake = makeFake({ ai: { turns }, notes });
  const locked = new Set<string>();
  const spec = await seedSpec(fake, body);
  fake.setActiveNote({ id: spec.id, title: 'Pagos', folderId: spec.folderId } as never);
  await fake.settle();
  const { api, files } = withFiles(withLocked(pausing(fake.api, pauses), locked));
  const plugin = await startPlugin(api);
  t.after(() => plugin.close());
  // Ninguna petición de ningún test puede ser una que Mistral rechace.
  t.after(() => assert.deepEqual(fake.ai.requests.flatMap(({ items }) => orderProblems(items)), []));
  await until('la spec abierta es la activa', () => plugin.chat.el.querySelector('select')!.value === spec.id);
  return { fake, spec, plugin, locked, files };
}

type App = Awaited<ReturnType<typeof open>>;

/** Pone delante otra spec, de otro proyecto, y espera a que el chat la tome. */
async function switchSpec({ fake, plugin }: App, other: { id: string; folderId: string }): Promise<void> {
  fake.setActiveNote({ id: other.id, title: 'Otra', folderId: other.folderId } as never);
  await until('la otra pasa a ser la activa', () => plugin.chat.el.querySelector('select')!.value === other.id);
}

const idsOf = ({ noteIds }: PluginAiRequest): string[] => [...noteIds].sort();

const editByHand = (fake: FakePluginApiV2, id: string): string => {
  const body = '# Pagos\n\n## Producto\n\nEscrito a mano\n';
  fake.host.touchNote(id, body);
  return body;
};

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

const linking = { body: `${specTemplate('Pagos')}\nhebra://note/${LINKED_ID}\n`, notes: { [LINKED_ID]: '# Enlazada\n' } };
const readBoth = [READ, using(call('leer_nota_enlazada', { id: LINKED_ID }))];

test('cada petición lleva las notas de esta conversación, también las de turnos anteriores', async (t) => {
  const app = await open(t, { ...linking, turns: [...readBoth, { text: 'Leídas.' }, { text: 'Sigo.' }] });
  const { fake, spec, plugin } = app;
  await plugin.say('lee');
  const other = await seedSpec(fake, specTemplate('Otra'), 'Otro proyecto');
  await switchSpec(app, other);
  await plugin.say('sigue');
  assert.deepEqual(fake.ai.requests.map(idsOf), [
    [spec.id],
    [spec.id],
    [spec.id, LINKED_ID].sort(),
    [spec.id, LINKED_ID, other.id].sort()
  ]);
});

test('lo leído en un turno que falla no está en el historial ni en noteIds', async (t) => {
  const { fake, spec, plugin } = await open(t, { ...linking, turns: [...readBoth, { error: 'offline' }, { text: 'Hola.' }] });
  await plugin.say('lee');
  await plugin.say('hola');
  assert.deepEqual(idsOf(fake.ai.requests.at(-1)!), [spec.id]);
});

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

test('un turno que falla tras decidir y escribir no duplica la decisión al reintentar', async (t) => {
  const both = using(
    call('registrar_decision', { pregunta: '¿Cancelación?', respuesta: '24 horas antes' }),
    rewriteCall('Se cancela hasta 24 horas antes')
  );
  const { fake, spec, plugin } = await open(t, {
    turns: [READ, both, { error: 'unavailable' }, READ, both, READ, both, { text: 'Hecho.' }]
  });
  await plugin.say('decide y escribe');
  await plugin.press('Reintentar');

  const body = await bodyOf(fake, spec.id);
  assert.equal(body.split('**¿Cancelación?**').length, 2);
  assert.ok(body.includes('Se cancela hasta 24 horas antes'));
});

/** Turnos que acaban en la salida de una herramienta, o sin decir nada. */
const UNCLOSED: Record<string, FakeAiTurn[]> = {
  'una pregunta con opciones': [ASK],
  'las vueltas agotadas': Array.from({ length: SPEC_INTERVIEW_MAX_ROUNDS }, () => READ),
  'un corte sin texto': [READ, { finish: 'max_output' }],
  'una respuesta vacía': [{}],
  'una respuesta vacía tras leer': [READ, {}]
};

for (const [name, turns] of Object.entries(UNCLOSED)) {
  test(`tras ${name}, la persona puede seguir`, async (t) => {
    const { fake, plugin } = await open(t, { turns: [...turns, { text: 'Sigo.' }] });
    await plugin.say('uno');
    await plugin.say('dos');
    const items = fake.ai.requests.at(-1)!.items;
    assert.equal(items.at(-1)!.type, 'message');
    assert.deepEqual(orderProblems(items), []);
    assert.equal(plugin.chat.messages('assistant').at(-1), 'Sigo.');
  });
}

test('el cierre de una pregunta dice la pregunta y sus opciones', async (t) => {
  const { fake, plugin } = await open(t, { turns: [ASK, { text: 'Vale.' }] });
  await plugin.say('pregunta');
  await plugin.say('ninguna de las dos');
  const closing = fake.ai.requests[1].items.at(-2)!;
  assert.deepEqual(closing, { type: 'message', role: 'assistant', content: 'He preguntado: ¿Cobro?\nOpciones: Tarjeta / Bizum' });
});

/** Cada herramienta que guarda algo, y con qué lo cuenta al turno siguiente. */
const WRITES: Record<string, { turns: FakeAiTurn[]; told: RegExp }> = {
  crear_spec: { turns: [using(call('crear_spec', { titulo: 'Avisos' }))], told: /Spec «Avisos» creada/ },
  reescribir_seccion: { turns: [READ, rewrite('Con tarjeta')], told: /Sección «Producto» actualizada/ },
  registrar_decision: {
    turns: [READ, using(call('registrar_decision', { pregunta: '¿Cobro?', respuesta: 'Sí' }))],
    told: /Decisión registrada en la sección Decisiones: «¿Cobro\?»/
  },
  insertar_mermaid: {
    turns: [READ, using(call('insertar_mermaid', { codigo: 'flowchart TD\n  A --> B' }))],
    told: /Diagrama guardado en la sección «Técnico»/
  },
  exportar_spec: { turns: [using(call('exportar_spec', { alcance: 'completa' }))], told: /Exportado «/ }
};

for (const [tool, { turns, told }] of Object.entries(WRITES)) {
  test(`si el turno falla después de ${tool}, el siguiente sabe que ya está hecho`, async (t) => {
    const { fake, plugin } = await open(t, { turns: [...turns, { error: 'offline' }, { text: 'Vale.' }] });
    await plugin.say('hazlo');
    await plugin.press('Reintentar');
    const sent = fake.ai.requests.at(-1)!;
    assert.equal(sent.items.length, 1);
    const [message] = sent.items;
    assert.ok(message.type === 'message');
    assert.match(message.content, /\[Aviso de Especulador: un turno falló, pero esto ya quedó hecho/);
    assert.match(message.content, told);
    assert.match(message.content, /guardado en la spec «(Pagos|Avisos)»: /);
    assert.ok(sent.noteIds.length > 0);
  });
}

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

test('si Hebra sabe cuándo se renueva el cupo, se dice', async (t) => {
  const error = new PluginAiError('quota_exceeded', undefined, { retryAfterSeconds: 5400 });
  const { plugin } = await open(t, { turns: [{ error }] });
  await plugin.say('hola');
  assert.match(plugin.chat.messages('error')[0], /cupo de IA de hoy\. Se renueva en 1 h 30 min\./);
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
async function openConflict(t: TestContext, ...after: FakeAiTurn[]) {
  const pauses: Pauses = {};
  const app = await open(t, { pauses, turns: [READ, rewrite('Del chat'), ...after] });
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
  plugin.chat.fill('form textarea', 'esto no se ha enviado');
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

test('una respuesta cortada o vacía se dice', async (t) => {
  const { plugin } = await open(t, { turns: [{ text: 'Empiezo y', finish: 'max_output' }, {}] });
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
