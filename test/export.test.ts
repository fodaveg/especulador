import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PluginNote } from 'hebra-plugin-api/v2';
import { buildExportMarkdown, exportFileName, exportToVaultFile, slugify } from '../src/specs/export';
import { specTemplate } from '../src/specs/store';
import { makeStubApi } from './helpers';

function note(body: string, title = 'Mi Spec ¿rara?'): PluginNote {
  return { id: 'abc-123', title, body } as PluginNote;
}

test('buildExportMarkdown completa lleva frontmatter y el cuerpo entero', () => {
  const md = buildExportMarkdown(note(specTemplate('Mi Spec ¿rara?')), 'completa');
  assert.ok(md.startsWith('---\ntitle: Mi Spec ¿rara?\ntype: spec\nstate: vigente'));
  assert.ok(md.includes('source: hebra://note/abc-123'));
  assert.ok(md.includes('## Producto'));
  assert.ok(md.includes('## Técnico'));
});

test('buildExportMarkdown de sección técnica; error si la sección no existe', () => {
  const md = buildExportMarkdown(note(specTemplate('T'), 'T'), 'tecnica');
  assert.ok(md.includes('type: spec-section'));
  assert.ok(md.includes('section: Técnico'));
  assert.ok(md.includes('# T — Técnico'));
  assert.throws(() => buildExportMarkdown(note('# Sin secciones\n'), 'tecnica'), /no tiene sección/);
});

test('slugify y exportFileName generan nombres de fichero válidos', () => {
  assert.equal(slugify('Mi Spec ¿rara?'), 'mi-spec-rara');
  assert.equal(slugify('***'), 'spec');
  const name = exportFileName(note(specTemplate('T')), 'tecnica');
  assert.ok(name.endsWith('.md'));
  assert.ok(name.includes('-tecnica-'));
});

test('exportToVaultFile guarda el .md con blobPut + fileCreate', async () => {
  // El host falso no implementa blobPut/fileCreate: stub en memoria.
  const created = note(specTemplate('Mi spec'), 'Mi spec');
  const { api, files } = makeStubApi(created);

  const name = await exportToVaultFile(api, created, 'completa');
  assert.ok(name.endsWith('.md'));
  const saved = files.get(name);
  assert.ok(saved, 'el fichero queda registrado con su sha');
  const text = new TextDecoder().decode(saved!.bytes);
  assert.ok(text.includes('type: spec'));
  assert.ok(text.includes('## Producto'));
});
