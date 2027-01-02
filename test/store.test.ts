import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { extractSection, replaceSection } from '../src/specs/sections';
import { createSpecSession, deliverReads, queueRead, type ReadableNote, type SpecSession } from '../src/specs/session';
import { acceptConflict, appendDecision, decisionRecordedText, listSpecs, readNote, specTemplate, writeAsAgent } from '../src/specs/store';
import { beforeSaving, bodyOf, makeFake, seedSpec } from './helpers';

const edit = (body: string) => replaceSection(body, 'Producto', 'Del chat');

function modelReads(session: SpecSession, note: ReadableNote): void {
  queueRead(session, note);
  deliverReads(session);
}

async function seenSpec(body = specTemplate('Mi spec')) {
  const fake = makeFake();
  const spec = await seedSpec(fake, body);
  const session = createSpecSession();
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  modelReads(session, read.note);
  return { fake, spec, session };
}

test('writeAsAgent puede escribir dos veces seguidas sin volver a leer', async () => {
  const { fake, spec, session } = await seenSpec();
  const first = await writeAsAgent(fake.api, session, spec.id, edit);
  assert.ok(first.kind === 'saved' && first.found);
  const second = await writeAsAgent(fake.api, session, spec.id, (body) => replaceSection(body, 'Técnico', 'Otro'));
  assert.equal(second.kind, 'saved');
  const body = await bodyOf(fake, spec.id);
  assert.ok(body.includes('Del chat') && body.includes('Otro'));
});

test('una lectura que todavía no ha salido hacia el modelo no le deja escribir', async () => {
  const fake = makeFake();
  const spec = await seedSpec(fake, specTemplate('Mi spec'));
  const session = createSpecSession();
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  queueRead(session, read.note);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'unseen');
  deliverReads(session);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'saved');
});

test('leer y escribir dos veces en la misma respuesta no inventa un conflicto después', async () => {
  const { fake, spec, session } = await seenSpec();
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  queueRead(session, read.note);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'saved');
  deliverReads(session);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'saved');
});

test('tras registrar una decisión hay que volver a leer: el modelo no puede borrarla sin verla', async () => {
  const { fake, spec, session } = await seenSpec();
  await appendDecision(fake.api, session, spec.id, '¿Color?', 'Azul');
  const erase = (body: string) => replaceSection(body, 'Decisiones', 'Ninguna');
  assert.equal((await writeAsAgent(fake.api, session, spec.id, erase)).kind, 'unseen');
  assert.ok((await bodyOf(fake, spec.id)).includes('Azul'));
});

test('con un conflicto sin resolver, el modelo no escribe aunque vuelva a leer', async () => {
  const { fake, spec, session } = await seenSpec();
  fake.host.touchNote(spec.id, '# A mano\n');
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'conflict');
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  modelReads(session, read.note);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'pending');
  assert.equal(await bodyOf(fake, spec.id), '# A mano\n');
});

test('si la persona escribe entre la lectura y el guardado, gana su texto y queda un conflicto', async () => {
  const { fake, spec, session } = await seenSpec();
  const api = beforeSaving(fake.api, () => fake.host.touchNote(spec.id, '# A mano\n'));
  const result = await writeAsAgent(api, session, spec.id, edit);
  assert.equal(result.kind, 'conflict');
  assert.equal(await bodyOf(fake, spec.id), '# A mano\n');
});

test('aceptar un conflicto no borra una decisión apuntada mientras estaba pendiente', async () => {
  const body = '# T\n\n## Técnico\n\n### Decisiones\n\n- Se paga en el club\n';
  const { fake, spec, session } = await seenSpec(body);
  fake.host.touchNote(spec.id, body.replace('# T', '# T\n\nA mano'));
  const keeping = 'Nuevo\n\n### Decisiones\n\n- Se paga en el club';
  const pending = await writeAsAgent(fake.api, session, spec.id, (text) => replaceSection(text, 'Técnico', keeping));
  assert.ok(pending.kind === 'conflict');
  await appendDecision(fake.api, session, spec.id, '¿Color?', 'Azul');
  const before = await bodyOf(fake, spec.id);
  assert.equal((await acceptConflict(fake.api, session, pending.conflict)).kind, 'decisions');
  assert.equal(await bodyOf(fake, spec.id), before);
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

const decisionsOf = async (fake: Parameters<typeof bodyOf>[0], id: string): Promise<string[]> =>
  extractSection(await bodyOf(fake, id), 'Decisiones')!.split('\n');

test('registrar otra vez la misma decisión no la duplica ni obliga a releer', async () => {
  const { fake, spec, session } = await seenSpec();
  await appendDecision(fake.api, session, spec.id, '¿Color?', 'Azul');
  const read = await readNote(fake.api, spec.id);
  assert.ok(read.kind === 'ok');
  modelReads(session, read.note);

  assert.equal((await appendDecision(fake.api, session, spec.id, '¿Color?', 'Azul')).kind, 'saved');
  await appendDecision(fake.api, session, spec.id, '¿Color?', 'Azul.');
  assert.equal((await decisionsOf(fake, spec.id)).length, 1);
  assert.equal((await writeAsAgent(fake.api, session, spec.id, edit)).kind, 'saved');
});

test('una pregunta con negrita queda con una sola y no se duplica al repetirla', async () => {
  const { fake, spec, session } = await seenSpec();
  const question = '¿Cómo se **reparten** 2**8 turnos?';
  await appendDecision(fake.api, session, spec.id, question, 'Por sorteo');
  await appendDecision(fake.api, session, spec.id, question, 'Por sorteo');
  const decisions = await decisionsOf(fake, spec.id);
  assert.equal(decisions.length, 1);
  assert.ok(decisions[0].endsWith('— **¿Cómo se reparten 2**8 turnos?**: Por sorteo'));
  assert.match(decisionRecordedText(question), /«¿Cómo se reparten 2\*\*8 turnos\?»/);
});

test('volver a una respuesta anterior sí se apunta', async () => {
  const { fake, spec, session } = await seenSpec();
  for (const answer of ['Azul', 'Rojo', 'Azul']) {
    await appendDecision(fake.api, session, spec.id, '¿Color?', answer);
  }
  assert.equal((await decisionsOf(fake, spec.id)).length, 3);
});
