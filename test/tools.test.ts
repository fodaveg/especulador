import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PluginNote } from 'hebra-plugin-api/v2';
import type { ChatToolOutcome } from '@fodaveg/soplo/chat';
import { createSpecTools, parseOptionsOutput, OPTIONS_PREFIX } from '../src/agent/tools';
import { createSpecSession, extractSection, listSpecs, specTemplate } from '../src/specs/store';
import { makeFake, makeStubApi, seedSpec } from './helpers';

function outcomeOf(output: unknown): ChatToolOutcome {
  assert.ok(typeof output === 'object' && output !== null && 'status' in output);
  return output as ChatToolOutcome;
}

test('parseOptionsOutput acepta payloads válidos y rechaza los que no', () => {
  const valid = JSON.stringify({
    pregunta: '¿P?',
    opciones: [
      { texto: 'A', recommended: true },
      { texto: 'B', recommended: false }
    ]
  });
  assert.deepEqual(parseOptionsOutput(OPTIONS_PREFIX + valid), {
    pregunta: '¿P?',
    opciones: [
      { texto: 'A', recommended: true },
      { texto: 'B', recommended: false }
    ]
  });
  assert.equal(parseOptionsOutput('texto normal'), null);
  assert.equal(parseOptionsOutput(OPTIONS_PREFIX + '{invalid json'), null);
  assert.equal(
    parseOptionsOutput(OPTIONS_PREFIX + '{"pregunta":"x","opciones":[{"texto":"a"}]}'),
    null,
    'rechaza 1 opción'
  );
});

test('crear_spec crea la nota en especificaciones y la activa', async () => {
  const fake = makeFake();
  const session = createSpecSession();
  const tools = createSpecTools(fake.api, session);
  const tool = tools.find((t) => t.def.name === 'crear_spec')!;

  const out = outcomeOf(await tool.run({ titulo: 'Spec desde test' }, undefined));
  assert.equal(out.status, 'read');
  assert.ok(session.activeId);
  const specs = await listSpecs(fake.api);
  assert.equal(specs.length, 1);
  assert.equal(specs[0].id, session.activeId);
});

test('leer_spec_activa sin spec activa avisa; con spec devuelve el cuerpo', async () => {
  const fake = makeFake();
  const session = createSpecSession();
  const tools = createSpecTools(fake.api, session);
  const tool = tools.find((t) => t.def.name === 'leer_spec_activa')!;

  const empty = outcomeOf(await tool.run({}, undefined));
  assert.equal(empty.status, 'unresolved');

  const note = await seedSpec(fake, specTemplate('T'));
  session.activeId = note.id;
  const out = outcomeOf(await tool.run({}, undefined));
  assert.equal(out.status, 'read');
  assert.ok(out.output.includes('## Producto'));
});

test('reescribir_seccion escribe; si cambió fuera, no escribe y avisa', async () => {
  const fake = makeFake();
  const note = await seedSpec(fake, specTemplate('T'));
  const session = createSpecSession();
  session.activeId = note.id;
  const tools = createSpecTools(fake.api, session);
  const tool = tools.find((t) => t.def.name === 'reescribir_seccion')!;

  // Primera lectura del agente (como haría leer_spec_activa).
  await tools.find((t) => t.def.name === 'leer_spec_activa')!.run({}, undefined);

  const saved = outcomeOf(
    await tool.run({ seccion: 'Producto', contenido: 'Nuevo contenido' }, undefined)
  );
  assert.equal(saved.status, 'read');

  // La persona edita fuera; el agente reintenta con su versión vieja.
  fake.host.touchNote(note.id, '# Editado a mano\n');
  const stale = outcomeOf(
    await tool.run({ seccion: 'Producto', contenido: 'Otro' }, undefined)
  );
  assert.equal(stale.status, 'unresolved');
  assert.ok(stale.output.includes('NO he escrito nada'));
  const after = await fake.api.vault.noteRead(note.id);
  assert.equal(after!.body, '# Editado a mano\n');
});

test('preguntar_con_opciones devuelve prepared con payload pinchable', async () => {
  const fake = makeFake();
  const tools = createSpecTools(fake.api, createSpecSession());
  const tool = tools.find((t) => t.def.name === 'preguntar_con_opciones')!;

  const out = outcomeOf(
    await tool.run(
      { pregunta: '¿Layout?', opciones: ['Dos columnas', 'Pestañas'], recommended: 1 },
      undefined
    )
  );
  assert.equal(out.status, 'prepared');
  const payload = parseOptionsOutput(out.output);
  assert.ok(payload);
  assert.equal(payload!.opciones.length, 2);
  assert.equal(payload!.opciones[0].recommended, true);
  assert.equal(payload!.opciones[1].recommended, false);

  const invalid = outcomeOf(await tool.run({ pregunta: '¿P?', opciones: ['solo una'] }, undefined));
  assert.equal(invalid.status, 'unresolved');
});

test('registrar_decision añade la decisión en texto libre a Decisiones', async () => {
  const fake = makeFake();
  const note = await seedSpec(fake, specTemplate('T'));
  const session = createSpecSession();
  session.activeId = note.id;
  const tools = createSpecTools(fake.api, session);
  await tools.find((t) => t.def.name === 'leer_spec_activa')!.run({}, undefined);

  const tool = tools.find((t) => t.def.name === 'registrar_decision')!;
  const out = outcomeOf(
    await tool.run({ pregunta: '¿Base de datos?', respuesta: 'SQLite local' }, undefined)
  );
  assert.equal(out.status, 'read');
  const after = await fake.api.vault.noteRead(note.id);
  assert.ok(extractSection(after!.body!, 'Decisiones')!.includes('SQLite local'));
});

test('leer_nota_enlazada solo lee notas enlazadas desde la spec activa', async () => {
  // Ids UUID como los de Hebra real (el host falso genera ids que no lo son).
  const LINKED_ID = '11111111-1111-4111-8111-111111111111';
  const OTHER_ID = '22222222-2222-4222-8222-222222222222';
  const fake = makeFake({
    [LINKED_ID]: '# Nota de decisiones\n\nTexto enlazado.',
    [OTHER_ID]: '# Otra nota\n'
  });
  const spec = await seedSpec(
    fake,
    `${specTemplate('T')}\nVer [decisiones](hebra://note/${LINKED_ID}).\n`
  );
  const session = createSpecSession();
  session.activeId = spec.id;
  const tools = createSpecTools(fake.api, session);
  const tool = tools.find((t) => t.def.name === 'leer_nota_enlazada')!;

  const ok = outcomeOf(await tool.run({ id: LINKED_ID }, undefined));
  assert.equal(ok.status, 'read');
  assert.ok(ok.output.includes('Texto enlazado'));

  const rejected = outcomeOf(await tool.run({ id: OTHER_ID }, undefined));
  assert.equal(rejected.status, 'unresolved');
  assert.ok(rejected.output.includes('no está enlazada'));
});

test('exportar_spec exporta por alcance y rechaza alcances inválidos', async () => {
  // Stub: el host falso no implementa blobPut/fileCreate.
  const note = { id: 'abc-123', title: 'T', body: specTemplate('T') } as PluginNote;
  const { api, files } = makeStubApi(note);
  const session = createSpecSession();
  session.activeId = note.id;
  const tools = createSpecTools(api, session);
  const tool = tools.find((t) => t.def.name === 'exportar_spec')!;

  const out = outcomeOf(await tool.run({ alcance: 'tecnica' }, undefined));
  assert.equal(out.status, 'read');
  assert.ok([...files.keys()].some((n) => n.endsWith('.md') && n.includes('-tecnica-')));

  const bad = outcomeOf(await tool.run({ alcance: 'todo' }, undefined));
  assert.equal(bad.status, 'unresolved');
});
