/** Turnos que fallan o quedan sin cerrar: reintentar sin repetir lo hecho. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC_INTERVIEW_MAX_ROUNDS } from '@fodaveg/soplo/tasks';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { FakeAiTurn } from 'hebra-plugin-api/v2/testing';
import { bodyOf, orderProblems } from './helpers';
import { call, using, READ, rewriteCall, rewrite, ASK, open, type Pauses } from './turn-app';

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

test('si no se puede leer la spec al contar lo escrito, se cuenta igual y llega el error del turno', async (t) => {
  // La decisión va detrás: apuntarla obliga a releer antes de reescribir.
  const both = using(
    rewriteCall('Con tarjeta'),
    call('registrar_decision', { pregunta: '¿Cobro?', respuesta: 'Sí' })
  );
  const pauses: Pauses = {};
  let broken = false;
  const wrap = (api: HebraPluginApi): HebraPluginApi => ({
    ...api,
    vault: {
      ...api.vault,
      noteRead: (id) => (broken ? Promise.reject(new Error('La biblioteca no contesta')) : api.vault.noteRead(id))
    }
  });
  const { fake, plugin } = await open(t, { pauses, wrap, turns: [READ, both, { error: 'offline' }, { text: 'Vale.' }] });
  pauses[3] = async () => void (broken = true);
  await plugin.say('hazlo');
  assert.match(plugin.chat.messages('error').at(-1)!, /No hay conexión/);
  broken = false;
  await plugin.press('Reintentar');

  const [message] = fake.ai.requests.at(-1)!.items;
  assert.ok(message!.type === 'message');
  assert.match(message.content, /quedó hecho y guardado: Decisión registrada[^\n]*«¿Cobro\?»/);
  assert.match(message.content, /quedó hecho y guardado: Sección «Producto» actualizada/);
});

test('una respuesta cortada o vacía se dice', async (t) => {
  const { plugin } = await open(t, { turns: [{ text: 'Empiezo y', finish: 'max_output' }, {}] });
  await plugin.say('largo');
  assert.ok(plugin.chat.messages('assistant').includes('Empiezo y'));
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /cortado/);
  await plugin.say('nada');
  assert.match(plugin.chat.messages('tool-warn').at(-1)!, /sin contestar/);
});
