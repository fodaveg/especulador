import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import {
  appendDecision,
  createSpecSession,
  diffText,
  extractSection,
  readSpec,
  rememberRead,
  replaceSection,
  saveSection,
  specTemplate,
  upsertMermaidBlock
} from '../src/specs/store';
import { makeFake, seedSpec } from './helpers';

test('replaceSection sustituye una sección existente y conserva las demás', () => {
  const body = specTemplate('Mi spec');
  const result = replaceSection(body, 'Producto', 'Contenido nuevo');
  assert.equal(result.found, true);
  assert.ok(result.body.includes('## Producto\n\nContenido nuevo'));
  assert.ok(result.body.includes('## Técnico'));
  assert.ok(result.body.includes('## Decisiones'));
});

test('replaceSection añade la sección al final si no existe', () => {
  const result = replaceSection(specTemplate('T'), 'Nueva', 'X');
  assert.equal(result.found, false);
  assert.ok(result.body.includes('## Nueva'));
});

test('replaceSection no se come la sección siguiente ni sus subsecciones ajenas', () => {
  const multi = '# T\n\n## A\n\ntexto A\n\n### Sub\n\nsub\n\n## B\n\ntexto B\n';
  const result = replaceSection(multi, 'A', 'nuevo A');
  assert.ok(result.body.includes('## B\n\ntexto B'));
  assert.ok(!result.body.includes('texto A'));
});

test('extractSection devuelve el contenido y null si no existe', () => {
  const body = replaceSection(specTemplate('T'), 'Producto', 'Contenido').body;
  assert.equal(extractSection(body, 'Producto'), 'Contenido');
  assert.equal(extractSection(body, 'Inexistente'), null);
});

test('diffText marca solo lo que cambia', () => {
  const diff = diffText('a\nb\nc', 'a\nX\nc');
  assert.ok(diff.includes('- b'));
  assert.ok(diff.includes('+ X'));
  assert.ok(!diff.includes('- a'));
});

test('upsertMermaidBlock inserta, acumula y reemplaza', () => {
  const body = specTemplate('T');
  const code = 'graph TD\n  A-->B';
  const r1 = upsertMermaidBlock(body, 'Técnico', code, false);
  assert.ok(extractSection(r1.body, 'Técnico')!.includes('```mermaid\ngraph TD\n  A-->B\n```'));

  const r2 = upsertMermaidBlock(r1.body, 'Técnico', 'graph LR\n  X-->Y', false);
  assert.equal(extractSection(r2.body, 'Técnico')!.match(/```mermaid/g)!.length, 2);

  const r3 = upsertMermaidBlock(r1.body, 'Técnico', 'graph LR\n  X-->Y', true);
  const sec3 = extractSection(r3.body, 'Técnico')!;
  assert.equal(sec3.match(/```mermaid/g)!.length, 1);
  assert.ok(sec3.includes('graph LR') && !sec3.includes('graph TD'));

  const r4 = upsertMermaidBlock(body, 'Nueva', code, false);
  assert.ok(extractSection(r4.body, 'Nueva')!.includes('```mermaid'));
});

test('saveSection guarda y conserva el resto de la spec', async () => {
  const fake = makeFake();
  const note = await seedSpec(fake, specTemplate('Mi spec'));
  const session = createSpecSession();
  session.activeId = note.id;
  assert.equal((await readSpec(fake.api, session, note.id)).kind, 'ok');

  const result = await saveSection(fake.api, session, note.id, 'Producto', 'Contenido nuevo');
  assert.equal(result.kind, 'saved');
  const after = await fake.api.vault.noteRead(note.id);
  assert.ok(after!.body!.includes('Contenido nuevo'));
  assert.ok(after!.body!.includes('## Técnico'));
});

test('saveSection NO escribe si la nota cambió fuera (stale) y devuelve diff', async () => {
  const fake = makeFake();
  const note = await seedSpec(fake, specTemplate('Mi spec'));
  const session = createSpecSession();
  await readSpec(fake.api, session, note.id);

  fake.host.touchNote(note.id, '# Editado fuera\n');
  const result = await saveSection(fake.api, session, note.id, 'Producto', 'X');
  assert.equal(result.kind, 'stale');
  if (result.kind === 'stale') assert.ok(result.diff.includes('Editado fuera'));
  const after = await fake.api.vault.noteRead(note.id);
  assert.equal(after!.body, '# Editado fuera\n');
});

test('saveSection no toca una nota protegida (locked)', async () => {
  const api = {
    vault: { noteRead: async () => ({ id: 'x', locked: true, body: null }) }
  } as unknown as HebraPluginApi;
  const result = await saveSection(api, createSpecSession(), 'x', 'Producto', 'X');
  assert.equal(result.kind, 'locked');
});

test('saveSection informa de conflicto si el host guarda copia (redirected)', async () => {
  // Stub mínimo de la API 2.x: la última lectura del agente coincide con la nota
  // (no hay stale) y el guardado devuelve `redirected` (copia de conflicto).
  const body = specTemplate('T');
  const note = {
    id: 'x',
    folderId: 'f',
    title: 'T',
    body,
    locked: false,
    createdAt: 0,
    updatedAt: 0,
    favorite: false,
    trashedAt: null,
    archivedAt: null,
    revision: { localSeq: 1, bodySha256: 'h1' }
  };
  const api = {
    vault: {
      noteRead: async () => note,
      noteSave: async () => ({
        outcome: 'redirected',
        id: 'x',
        revision: { localSeq: 2, bodySha256: 'h2' }
      })
    }
  } as unknown as HebraPluginApi;
  const session = createSpecSession();
  rememberRead(session, note);

  const result = await saveSection(api, session, 'x', 'Producto', 'X');
  assert.equal(result.kind, 'conflict');
});

test('appendDecision registra fecha, pregunta y respuesta en Decisiones', async () => {
  const fake = makeFake();
  const note = await seedSpec(fake, specTemplate('T'));
  const session = createSpecSession();
  session.activeId = note.id;
  await readSpec(fake.api, session, note.id);

  const result = await appendDecision(fake.api, session, note.id, '¿Layout?', 'Dos columnas');
  assert.equal(result.kind, 'saved');
  const after = await fake.api.vault.noteRead(note.id);
  const decisions = extractSection(after!.body!, 'Decisiones')!;
  assert.match(decisions, /\d{4}-\d{2}-\d{2} — \*\*¿Layout\?\*\*: Dos columnas/);
});
