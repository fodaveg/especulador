import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC_TOOLS } from '../src/agent/tools';
import type { SpecToolOutcome, Turn } from '../src/agent/tools/tool';
import { specTemplate } from '../src/specs/store';
import { bodyOf, makeFake, makeTurn, seedSpec, withFiles } from './helpers';

const LINKED_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

function use(name: string, input: Record<string, unknown>, turn: Turn): Promise<SpecToolOutcome> {
  const tool = SPEC_TOOLS.find(({ def }) => def.name === name);
  assert.ok(tool, `existe ${name}`);
  return tool.run(input, turn);
}

test('sin spec activa, las herramientas que la necesitan lo dicen', async () => {
  const turn = makeTurn(makeFake().api);
  const inputs: Record<string, Record<string, unknown>> = {
    leer_spec_activa: {},
    reescribir_seccion: { seccion: 'Producto', contenido: 'X' },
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
