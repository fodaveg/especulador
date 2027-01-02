import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExportMarkdown, exportFileName, slugify } from '../src/specs/export';
import { specTemplate } from '../src/specs/store';

const spec = (body: string, title = 'Pagos: v2') => ({ id: 'abc-123', folderId: 'f', title, body });

test('la spec completa sale con un solo frontmatter, que se puede leer, y con su capacidad', () => {
  const markdown = buildExportMarkdown(spec(specTemplate('Pagos: v2')), 'completa');
  const [, head, body] = markdown.split(/^---$/m);
  assert.equal(markdown.match(/^---$/gm)?.length, 2);
  for (const line of ['title: "Pagos: v2"', 'type: "spec"', 'capability: "pagos-v2"', 'state: "vigente"', 'source: "hebra://note/abc-123"']) {
    assert.equal(head.split('\n').filter((other) => other === line).length, 1, line);
  }
  assert.ok(body.includes('## Producto') && body.includes('## Técnico'));
});

test('las demás propiedades de la persona se conservan', () => {
  const body = '---\ntitle: Viejo\ntags:\n  - pagos\nowner: Ana\n---\n\n# Pagos\n';
  const markdown = buildExportMarkdown(spec(body), 'completa');
  assert.ok(markdown.includes('tags:\n  - pagos\nowner: Ana\n---'));
  assert.ok(!markdown.includes('Viejo'));
});

test('una sección sale sola y dice de qué spec es; si no existe, falla', () => {
  const markdown = buildExportMarkdown(spec('# T\n\n## Técnico\n\nPostgres\n\n## Decisiones\n\nNo\n'), 'tecnica');
  assert.ok(markdown.includes('type: "spec-section"') && markdown.includes('section: "Técnico"'));
  assert.ok(markdown.endsWith('# Pagos: v2: Técnico\n\nPostgres\n'));
  assert.throws(() => buildExportMarkdown(spec('# Sin secciones\n'), 'tecnica'), /no tiene sección/);
});

test('los nombres de fichero son válidos', () => {
  assert.equal(slugify('Mi Spec ¿rara?'), 'mi-spec-rara');
  assert.equal(slugify('***'), 'spec');
  assert.match(exportFileName({ title: 'Pagos: v2' }, 'tecnica'), /^pagos-v2-tecnica-[\d-]+\.md$/);
});
