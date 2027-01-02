import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffText } from '../src/specs/diff';
import { linkedNoteIds } from '../src/specs/links';
import { appendMermaidBlock, replaceMermaidBlock } from '../src/specs/mermaid-block';
import { extractSection, replaceSection } from '../src/specs/sections';
import { specTemplate } from '../src/specs/store';

test('replaceSection sustituye la sección y deja igual las demás', () => {
  const result = replaceSection(specTemplate('Mi spec'), 'Producto', 'Contenido nuevo');
  assert.equal(result.found, true);
  assert.ok(result.body.includes('## Producto\n\nContenido nuevo\n\n## Técnico\n\n## Decisiones'));
});

test('replaceSection añade la sección al final si no existe', () => {
  const result = replaceSection(specTemplate('T'), 'Nueva', 'X');
  assert.equal(result.found, false);
  assert.ok(result.body.endsWith('## Nueva\n\nX\n'));
});

test('replaceSection se lleva las subsecciones y nada más', () => {
  const body = '# T\n\n## A\n\ntexto A\n\n### Sub\n\nsub\n\n## B\n\ntexto B\n';
  assert.equal(replaceSection(body, 'A', 'nuevo').body, '# T\n\n## A\n\nnuevo\n\n## B\n\ntexto B\n');
});

test('un comentario «# …» dentro de un bloque de código no es un encabezado', () => {
  const code = '```sh\n# Producto\npnpm dev\n```';
  const body = `# T\n\n## Técnico\n\n${code}\n\nsigue\n\n## Producto\n\nviejo\n`;
  assert.equal(extractSection(body, 'Técnico'), `${code}\n\nsigue`);
  assert.equal(replaceSection(body, 'Producto', 'nuevo').body, `# T\n\n## Técnico\n\n${code}\n\nsigue\n\n## Producto\n\nnuevo\n`);
});

test('cambiar una sección no toca las líneas en blanco del resto', () => {
  const other = '## B\n\n```py\na = 1\n\n\n\nb = 2\n```\n';
  assert.ok(replaceSection(`## A\n\nviejo\n\n${other}`, 'A', 'nuevo').body.endsWith(other));
});

test('los diagramas se acumulan, o sustituyen al primero de la sección', () => {
  const first = appendMermaidBlock(specTemplate('T'), 'Técnico', 'graph TD\n  A-->B').body;
  const two = appendMermaidBlock(first, 'Técnico', 'graph LR\n  X-->Y').body;
  assert.equal(extractSection(two, 'Técnico')!.match(/```mermaid/g)!.length, 2);
  assert.equal(appendMermaidBlock(two, 'Técnico', 'graph LR\n  X-->Y').body, two, 'el mismo diagrama no se duplica');
  const replaced = replaceMermaidBlock(first, 'Técnico', 'graph LR\n  X-->Y').body;
  assert.equal(extractSection(replaced, 'Técnico'), '```mermaid\ngraph LR\n  X-->Y\n```');
});

test('un diagrama con «$&» se guarda tal cual', () => {
  const body = appendMermaidBlock(specTemplate('T'), 'Técnico', 'graph TD\n  A-->B').body;
  const code = 'graph TD\n  A["$& y $1"]-->B';
  assert.ok(replaceMermaidBlock(body, 'Técnico', code).body.includes(code));
});

test('diffText marca solo lo que cambia y lo enseña entero', () => {
  assert.equal(diffText('a\nb\nc', 'a\nX\nc'), '- b\n+ X');
  const long = (word: string) => Array.from({ length: 70 }, (_, index) => `${word} ${index}`);
  const diff = diffText(long('antes').join('\n'), long('después').join('\n')).split('\n');
  assert.deepEqual(diff, [...long('- antes'), ...long('+ después')]);
});

test('linkedNoteIds reconoce las dos formas de enlace y no repite', () => {
  const [a, b] = ['11111111-1111-4111-8111-111111111111', 'AAAAAAAA-2222-4222-8222-222222222222'];
  const body = `[a](hebra://note/${a}) [b](https://app.hebra.pro/note/${b}) hebra://note/${a}`;
  assert.deepEqual(linkedNoteIds(body), [a, b.toLowerCase()]);
});

test('los encabezados del contenido quedan por debajo de la sección: reescribir no duplica', () => {
  const content = '## Descripción\n\ntexto\n\n```md\n## ejemplo\n```\n\n### Detalle\n\nmás';
  const once = replaceSection(specTemplate('T'), 'Producto', content).body;
  assert.ok(once.includes('## Producto\n\n### Descripción\n\ntexto\n\n```md\n## ejemplo\n```\n\n#### Detalle\n\nmás\n\n## Técnico'));
  assert.equal(replaceSection(once, 'Producto', content).body, once);
});

test('una sección nueva tampoco se parte con sus propios encabezados', () => {
  const result = replaceSection(specTemplate('T'), 'Nueva', '# Uno\n\n## Dos');
  assert.equal(extractSection(result.body, 'Nueva'), '### Uno\n\n#### Dos');
});

const DECIDED = '- Se paga en el club';

test('un encabezado subrayado es un encabezado, con su nivel y sus dos líneas', () => {
  const body = `# T\n\nTécnico\n---\n\nviejo\n\nDecisiones\n---\n\n${DECIDED}\n`;
  assert.equal(extractSection(body, 'Técnico'), 'viejo');
  assert.equal(extractSection(body, 'Decisiones'), DECIDED);
  assert.equal(replaceSection(body, 'Técnico', 'nuevo').body, body.replace('viejo', 'nuevo'));
  const levelOne = `## A\n\nviejo\n\nDecisiones\n===\n\n${DECIDED}\n`;
  assert.equal(replaceSection(levelOne, 'A', 'nuevo').body, levelOne.replace('viejo', 'nuevo'));
  assert.equal(extractSection('Técnico\r\n---\r\n\r\nx\r\n', 'Técnico'), 'x');
});

test('los subapartados subrayados del contenido bajan de nivel', () => {
  const result = replaceSection(specTemplate('T'), 'Producto', 'Uno\n===\n\na\n\nDos\n---\n\nb');
  assert.equal(extractSection(result.body, 'Producto'), '### Uno\n\na\n\n#### Dos\n\nb');
});

test('lo que no es un encabezado subrayado no parte la sección', () => {
  for (const content of [
    'texto\n\n---\n\nmás',
    '```md\nDecisiones\n---\n```',
    '| a |\n| - |\n| b |\n---',
    '> cita\n---',
    '> cita\nsigue\n---',
    '- elemento\n---',
    '1. elemento\nsigue\n---',
    '- elemento\n\n  Decisiones\n---',
    '    código\n---'
  ]) {
    const body = `## A\n\n${content}\n\n## B\n\nb\n`;
    assert.equal(extractSection(body, 'A'), content, content);
  }
  assert.equal(extractSection('---\ntitle: x\n---\n\ntexto', 'title: x'), null);
});

test('un bloque de código se reconoce también con finales de línea CRLF', () => {
  const code = '```sh\r\n# instalar\r\npnpm i\r\n```';
  const body = `## Técnico\r\n\r\n${code}\r\n\r\nsigue\r\n\r\n## Producto\r\n\r\nx\r\n`;
  assert.equal(extractSection(body, 'Técnico'), `${code}\r\n\r\nsigue`);
});
