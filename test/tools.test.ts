import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC_TOOLS } from '../src/agent/tools';
import type { SpecToolOutcome, Turn } from '../src/agent/tools/tool';
import { deliverReads } from '../src/specs/session';
import { extractSection } from '../src/specs/sections';
import { specTemplate } from '../src/specs/store';
import { beforeSaving, bodyOf, makeFake, makeTurn, rewriting, seedSpec, withFiles } from './helpers';

const LINKED_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

function use(name: string, input: Record<string, unknown>, turn: Turn): Promise<SpecToolOutcome> {
  const tool = SPEC_TOOLS.find(({ def }) => def.name === name);
  assert.ok(tool, `existe ${name}`);
  return tool.run(input, turn);
}

/** Un turno sobre una spec con ese texto, que el modelo ya ha leído. */
async function readSpec(body: string) {
  const fake = makeFake();
  const spec = await seedSpec(fake, body);
  const turn = makeTurn(fake.api, spec.id);
  await use('leer_spec_activa', {}, turn);
  deliverReads(turn.session);
  return { fake, spec, turn };
}

test('sin spec activa, las herramientas que la necesitan lo dicen', async () => {
  const turn = makeTurn(makeFake().api);
  const inputs: Record<string, Record<string, unknown>> = {
    leer_spec_activa: {},
    reescribir_seccion: rewriting('Producto', 'X'),
    registrar_decision: { pregunta: '¿P?', respuesta: 'R' },
    insertar_mermaid: { codigo: 'graph TD' },
    exportar_spec: { alcance: 'completa' }
  };
  for (const [name, input] of Object.entries(inputs)) {
    const outcome = await use(name, input, turn);
    assert.equal(outcome.status, 'unresolved', name);
    assert.match(outcome.output, /No hay spec activa/, name);
  }
});

test('crear_spec no crea nada si la persona no elige carpeta', async () => {
  const fake = makeFake();
  const outcome = await use('crear_spec', { titulo: 'X' }, makeTurn(fake.api));
  assert.equal(outcome.status, 'unresolved');
  assert.equal((await fake.api.vault.notesPage(null, 50, { kind: 'all' })).items.length, 0);
});

test('preguntar_con_opciones cierra el turno con sus opciones; con una sola, no pregunta', async () => {
  const turn = makeTurn(makeFake().api);
  const asked = await use('preguntar_con_opciones', { pregunta: '¿P?', opciones: ['A', 'B'], recommended: 2 }, turn);
  assert.equal(asked.status, 'prepared');
  assert.deepEqual(asked.person, {
    type: 'question',
    pregunta: '¿P?',
    opciones: [
      { texto: 'A', recommended: false },
      { texto: 'B', recommended: true }
    ]
  });
  assert.equal((await use('preguntar_con_opciones', { pregunta: '¿P?', opciones: ['A'] }, turn)).status, 'unresolved');
});

test('leer_nota_enlazada solo lee lo que enlaza la spec y avisa si va cortada', async () => {
  const fake = makeFake({ notes: { [LINKED_ID]: `# Larga\n\n${'a'.repeat(9000)}`, [OTHER_ID]: '# Otra\n' } });
  const spec = await seedSpec(fake, `${specTemplate('T')}\n[larga](https://app.hebra.pro/note/${LINKED_ID})\n`);
  const turn = makeTurn(fake.api, spec.id);

  const linked = await use('leer_nota_enlazada', { id: LINKED_ID }, turn);
  assert.equal(linked.status, 'read');
  assert.match(linked.output, /CORTADA: has leído 8000 de 90\d\d caracteres/);

  const other = await use('leer_nota_enlazada', { id: OTHER_ID }, turn);
  assert.equal(other.status, 'unresolved');
  assert.match(other.output, /no está enlazada/);
});

test('insertar_mermaid no guarda un diagrama que no se puede leer', async () => {
  const fake = makeFake();
  const spec = await seedSpec(fake, specTemplate('T'));
  const turn = makeTurn(fake.api, spec.id);
  await use('leer_spec_activa', {}, turn);
  const before = await bodyOf(fake, spec.id);
  const outcome = await use('insertar_mermaid', { codigo: 'esto no es un diagrama' }, turn);
  assert.equal(outcome.status, 'unresolved');
  assert.match(outcome.output, /no es válido/);
  assert.equal(await bodyOf(fake, spec.id), before);
});

test('Decisiones no cambia ni con reescribir_seccion ni con insertar_mermaid, se llegue a ella como se llegue', async () => {
  const { fake, spec, turn } = await readSpec(`${specTemplate('T')}\n### Antiguas\n\n- Se paga en el club\n`);
  const before = await bodyOf(fake, spec.id);
  const attempts: [string, Record<string, unknown>][] = [
    ['reescribir_seccion', rewriting(' DECISIONES ', '- Inventada')],
    ['reescribir_seccion', rewriting('Antiguas', '- Inventada')],
    ['reescribir_seccion', rewriting('T', 'Todo nuevo')],
    ['reescribir_seccion', rewriting('Producto', '## Decisiones\n\n- Inventada')],
    ['insertar_mermaid', { seccion: 'decisiones', codigo: 'graph TD\n  A-->B' }]
  ];
  for (const [name, input] of attempts) {
    const outcome = await use(name, input, turn);
    assert.equal(outcome.status, 'unresolved', JSON.stringify(input));
    assert.match(outcome.output, /solo cambia con registrar_decision/);
    assert.equal(await bodyOf(fake, spec.id), before);
  }
  assert.equal((await use('reescribir_seccion', rewriting('Producto', 'Nuevo'), turn)).status, 'read');
  assert.equal((await use('registrar_decision', { pregunta: '¿P?', respuesta: 'R' }, turn)).status, 'read');
  assert.match(await bodyOf(fake, spec.id), /## Producto\n\nNuevo[^]*\*\*¿P\?\*\*: R/);
});

test('con dos secciones Decisiones en la nota, ninguna cambia al reescribir', async () => {
  const body = '# T\n\n## Producto\n\n### Decisiones\n\n- Una\n\n## Decisiones\n\n### Antiguas\n\n- Se paga en el club\n';
  const { fake, spec, turn } = await readSpec(body);
  const outcome = await use('reescribir_seccion', rewriting('Antiguas', '- Inventada'), turn);
  assert.equal(outcome.status, 'unresolved');
  assert.equal(await bodyOf(fake, spec.id), body);
});

test('se puede reescribir con escenarios una sección que acaba en un subapartado Decisiones', async () => {
  const kept = '### Decisiones\n\n- Se paga en el club';
  const { fake, spec, turn } = await readSpec(`# T\n\n## Técnico\n\nx\n\n${kept}\n`);
  const outcome = await use('reescribir_seccion', rewriting('Técnico', `x\n\n${kept}`, ['Dado A, cuando B, entonces C']), turn);
  assert.equal(outcome.status, 'read');
  assert.equal(
    extractSection(await bodyOf(fake, spec.id), 'Técnico'),
    `x\n\n- Propuesta sin confirmar: Dado A, cuando B, entonces C\n\n${kept}`
  );
});

test('sin una lista de textos en escenarios y en sugerencias no se escribe, y se dice', async () => {
  const { fake, spec, turn } = await readSpec(specTemplate('T'));
  const before = await bodyOf(fake, spec.id);
  for (const input of [
    rewriting('Producto', 'R', 'Dado A'),
    rewriting('Producto', 'R', [], ['Avisar', 7]),
    { seccion: 'Producto', contenido: 'R' }
  ]) {
    const outcome = await use('reescribir_seccion', input, turn);
    assert.equal(outcome.status, 'unresolved', JSON.stringify(input));
    assert.match(outcome.output, /listas de textos/);
    assert.equal(await bodyOf(fake, spec.id), before);
  }
});

test('crear_spec no escribe en la nota más texto del modelo que el título', async () => {
  const fake = makeFake();
  const { folderId } = await seedSpec(fake, '# Otra');
  const outcome = await use('crear_spec', { titulo: 'T', resumen: 'Con códigos QR' }, makeTurn(fake.api, null, folderId));
  assert.equal(await bodyOf(fake, outcome.noteId!), specTemplate('T'));
});

test('reescribir_seccion guarda escenarios y sugerencias marcados detrás de los requisitos, sin repetirlos', async () => {
  const { fake, spec, turn } = await readSpec(specTemplate('T'));
  const escenarios = ['Dado un socio, cuando reserva, entonces queda apuntada'];
  const sugerencias = ['Avisar por correo'];
  const saved = [
    'Se reserva pista.',
    '',
    '- Propuesta sin confirmar: Dado un socio, cuando reserva, entonces queda apuntada',
    '- Propuesta sin confirmar: Avisar por correo'
  ].join('\n');

  await use('reescribir_seccion', rewriting('Producto', 'Se reserva pista.', escenarios, sugerencias), turn);
  assert.equal(extractSection(await bodyOf(fake, spec.id), 'Producto'), saved);
  await use('reescribir_seccion', rewriting('Producto', saved, escenarios, sugerencias), turn);
  assert.equal(extractSection(await bodyOf(fake, spec.id), 'Producto'), saved);
});

test('reescribir_seccion sin contenido añade las propuestas y conserva lo que ya decía la sección', async () => {
  const { fake, spec, turn } = await readSpec('# T\n\n## Producto\n\n- Se reserva pista.\n\n## Técnico\n');
  const proposal = '- Propuesta sin confirmar: Avisar por correo';
  const expected = { Técnico: proposal, Producto: `- Se reserva pista.\n\n${proposal}` };
  for (const [seccion, text] of Object.entries(expected)) {
    const outcome = await use('reescribir_seccion', rewriting(seccion, '', [], ['Avisar por correo']), turn);
    assert.equal(outcome.status, 'read', seccion);
    assert.equal(extractSection(await bodyOf(fake, spec.id), seccion), text);
  }
  const withoutKey = { seccion: 'Técnico', escenarios: [], sugerencias: ['Con copia'] };
  assert.equal((await use('reescribir_seccion', withoutKey, turn)).status, 'read');
  assert.match(await bodyOf(fake, spec.id), /Avisar por correo[^]*Avisar por correo[^]*Con copia/);
});

test('en un conflicto, reescribir_seccion sin contenido añade las propuestas al texto de ahora', async () => {
  const { fake, spec, turn } = await readSpec('# T\n\n## Producto\n\n- Se reserva pista.\n');
  fake.host.touchNote(spec.id, '# T\n\n## Producto\n\n- Se reserva sala.\n');
  const { person } = await use('reescribir_seccion', rewriting('Producto', '', [], ['Avisar por correo']), turn);
  assert.ok(person?.type === 'conflict');
  const accepted = person.conflict.edit('# T\n\n## Producto\n\n- Se reserva aula.\n');
  assert.equal(
    extractSection(accepted!.body, 'Producto'),
    '- Se reserva aula.\n\n- Propuesta sin confirmar: Avisar por correo'
  );
});

test('reescribir_seccion sin contenido ni propuestas no escribe nada', async () => {
  const { fake, spec, turn } = await readSpec('# T\n\n## Producto\n\n- Se reserva pista.\n');
  const before = await bodyOf(fake, spec.id);
  for (const input of [rewriting('Producto', ''), rewriting('Producto', ' ', [''], [' ']), rewriting('Nueva', '')]) {
    assert.equal((await use('reescribir_seccion', input, turn)).status, 'unresolved', JSON.stringify(input));
    assert.equal(await bodyOf(fake, spec.id), before);
  }
});

test('exportar_spec deja la sección en la carpeta de la spec y rechaza otro alcance', async () => {
  const fake = makeFake();
  const spec = await seedSpec(fake, specTemplate('T'));
  const { api, files } = withFiles(fake.api);
  const turn = makeTurn(api, spec.id);
  assert.equal((await use('exportar_spec', { alcance: 'tecnica' }, turn)).status, 'read');
  const [[name, file]] = [...files];
  assert.match(name, /^t-tecnica-.*\.md$/);
  assert.equal(file.folderId, spec.folderId);
  assert.equal((await use('exportar_spec', { alcance: 'todo' }, turn)).status, 'unresolved');
});

test('crear_spec deja en una línea un título con saltos: no cuela requisitos', async () => {
  const fake = makeFake();
  const { folderId } = await seedSpec(fake, '# Otra');
  const outcome = await use('crear_spec', { titulo: 'T\n\n## Producto\n\nCon códigos QR' }, makeTurn(fake.api, null, folderId));
  assert.equal(await bodyOf(fake, outcome.written!.noteId), specTemplate('T ## Producto Con códigos QR'));
});

test('el contenido que repite el encabezado de su sección no lo duplica y las propuestas van detrás', async () => {
  const { fake, spec, turn } = await readSpec(specTemplate('T'));
  await use('reescribir_seccion', rewriting('Producto', '## Producto\n\nX', [], ['Avisar']), turn);
  const body = await bodyOf(fake, spec.id);
  assert.ok(body.includes('## Producto\n\nX\n\n- Propuesta sin confirmar: Avisar\n\n## Técnico'), body);
});

test('un contenido que es solo el encabezado no vacía la sección', async () => {
  const { fake, spec, turn } = await readSpec(specTemplate('T'));
  const outcome = await use('reescribir_seccion', rewriting('Producto', '## Producto\n'), turn);
  assert.equal(outcome.status, 'unresolved');
  assert.equal(await bodyOf(fake, spec.id), specTemplate('T'));
});

test('rechazado por Decisiones tras un cambio de la persona, el modelo sabe que tiene que releer', async () => {
  const { fake, spec, turn } = await readSpec(specTemplate('T'));
  fake.host.touchNote(spec.id, specTemplate('A mano'));
  const outcome = await use('reescribir_seccion', rewriting('Decisiones', 'Inventada'), turn);
  assert.match(outcome.output, /leer_spec_activa/);
});

test('si Hebra aparta el cambio en una copia y ya no se admite, la persona lo sabe', async () => {
  const { fake, spec, turn } = await readSpec(specTemplate('T'));
  const mine = '# T\n\n## Técnico\n\n### Decisiones\n\n- Se paga en el club\n';
  const api = beforeSaving(turn.api, () => fake.host.touchNote(spec.id, mine));
  const outcome = await use('reescribir_seccion', rewriting('Técnico', 'Del chat'), { ...turn, api });
  assert.equal(outcome.status, 'unresolved');
  assert.equal(await bodyOf(fake, spec.id), mine);
  assert.ok(outcome.person?.type === 'problem');
  assert.match(outcome.person.text, /copia de conflicto de «T»/);
});
