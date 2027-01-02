import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { extractSection, replaceSection } from '../src/specs/sections';
import { createSpecSession, type SpecEdit } from '../src/specs/session';
import { appendDecision, listSpecs, markSeen, readNote, specTemplate, writeAsAgent } from '../src/specs/store';
import { bodyOf, makeFake, seedSpec } from './helpers';

const edit: SpecEdit = (body) => replaceSection(body, 'Producto', 'Del chat');

async function seenSpec() {
  const fake = makeFake();
  const spec = await seedSpec(fake, specTemplate('Mi spec'));
  const session = createSpecSession();
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  markSeen(session, read.note);
  return { fake, spec, session };
}

test('writeAsAgent puede escribir dos veces seguidas sin volver a leer', async () => {
  const { fake, spec, session } = await seenSpec();
  assert.deepEqual(await writeAsAgent(fake.api, session, spec.id, edit), { kind: 'saved', found: true });
  const second = await writeAsAgent(fake.api, session, spec.id, (body) => replaceSection(body, 'Técnico', 'Otro'));
  assert.equal(second.kind, 'saved');
  const body = await bodyOf(fake, spec.id);
  assert.ok(body.includes('Del chat') && body.includes('Otro'));
});

test('con un conflicto sin resolver, el modelo no escribe aunque vuelva a leer', async () => {
  const { fake, spec, session } = await seenSpec();
  fake.host.touchNote(spec.id, '# A mano\n');
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'conflict');
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  markSeen(session, read.note);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'pending');
  assert.equal(await bodyOf(fake, spec.id), '# A mano\n');
});

test('si la persona escribe entre la lectura y el guardado, gana su texto y queda un conflicto', async () => {
  const { fake, spec, session } = await seenSpec();
  const vault = {
    ...fake.api.vault,
    noteSave(input: Parameters<HebraPluginApi['vault']['noteSave']>[0]) {
      fake.host.touchNote(spec.id, '# A mano\n');
      return fake.api.vault.noteSave(input);
    }
  };
  const result = await writeAsAgent({ ...fake.api, vault } as HebraPluginApi, session, spec.id, edit);
  assert.equal(result.kind, 'conflict');
  assert.equal(await bodyOf(fake, spec.id), '# A mano\n');
});

test('una nota protegida o borrada no se escribe', async () => {
  const apiWith = (note: unknown) => ({ vault: { noteRead: async () => note } }) as unknown as HebraPluginApi;
  const locked = apiWith({ id: 'x', locked: true, body: null });
  assert.equal((await writeAsAgent(locked, createSpecSession(), 'x', edit)).kind, 'locked');
  assert.equal((await writeAsAgent(apiWith(null), createSpecSession(), 'x', edit)).kind, 'missing');
});

test('appendDecision añade fecha, pregunta y respuesta en una línea', async () => {
  const { fake, spec, session } = await seenSpec();
  await appendDecision(fake.api, session, spec.id, '¿Layout?', 'Dos\ncolumnas');
  await appendDecision(fake.api, session, spec.id, '¿Color?', 'Azul');
  const decisions = extractSection(await bodyOf(fake, spec.id), 'Decisiones')!;
  assert.match(decisions, /^- \d{4}-\d{2}-\d{2} — \*\*¿Layout\?\*\*: Dos columnas\n- \S+ — \*\*¿Color\?\*\*: Azul$/);
});

test('listSpecs trae todas las specs, no solo la primera página', async () => {
  const fake = makeFake();
  const { folderId } = await seedSpec(fake, '# 0');
  for (let index = 1; index <= 250; index++) await fake.api.vault.noteCreate({ folderId, body: `# ${index}` });
  assert.equal((await listSpecs(fake.api, folderId)).length, 251);
});
