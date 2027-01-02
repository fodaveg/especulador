import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { renderMarkdown } from '../src/ui/markdown';

/** El Markdown pintado en una caja, y las direcciones que se han pedido abrir. */
function render(t: TestContext, source: string): { box: HTMLElement; opened: string[] } {
  const window = new Window();
  t.after(() => window.happyDOM.close());
  const doc = window.document as unknown as Document;
  const opened: string[] = [];
  const box = doc.createElement('div');
  box.append(...renderMarkdown(doc, source, (url) => opened.push(url)));
  return { box, opened };
}

const texts = (box: HTMLElement, selector: string): string[] =>
  [...box.querySelectorAll(selector)].map((el) => el.textContent ?? '');

test('negrita, cursiva y código salen con formato, sin sus marcas', (t) => {
  const { box } = render(t, 'Las secciones **Producto** y *Técnico* usan `a<b>`.');
  assert.deepEqual(texts(box, 'strong'), ['Producto']);
  assert.deepEqual(texts(box, 'em'), ['Técnico']);
  assert.deepEqual(texts(box, 'code'), ['a<b>']);
  assert.equal(box.textContent, 'Las secciones Producto y Técnico usan a<b>.');
});

test('párrafos, saltos de línea, encabezados y bloques de código', (t) => {
  const { box } = render(t, '# Resumen\n\nUno\ndos\n\nTres\n\n```js\nconst a = "**no**";\n```');
  assert.deepEqual(texts(box, 'h3'), ['Resumen']);
  assert.equal(box.querySelectorAll('p').length, 2);
  assert.equal(box.querySelectorAll('br').length, 1);
  assert.deepEqual(texts(box, 'pre'), ['const a = "**no**";']);
  assert.equal(box.querySelector('pre')!.tabIndex, 0);
});

test('listas anidadas, numeradas, de tareas y espaciadas', (t) => {
  const { box } = render(t, '- uno\n  - **dos**\n- [x] hecha\n\n3. a\n\n   otro párrafo\n\n4. b');
  assert.deepEqual(texts(box, 'ul ul li'), ['dos']);
  assert.deepEqual(texts(box, 'li.esp-md-task'), ['☑ hecha']);
  assert.equal(box.querySelector('ol')!.getAttribute('start'), '3');
  assert.deepEqual(texts(box, 'ol li:first-child p'), ['a', 'otro párrafo']);
});

test('una negrita sin cerrar se queda como se escribió', (t) => {
  assert.equal(render(t, 'Falta **cerrar').box.textContent, 'Falta **cerrar');
});

test('el HTML y las imágenes salen como texto: no se crea ningún elemento ni se carga nada', (t) => {
  const source = '<img src=x onerror="alert(1)">\n\n<script>alert(2)</script>\n\nHola <b>tú</b> ![foto](https://ejemplo.com/a.png)';
  const { box } = render(t, source);
  assert.equal(box.querySelectorAll('img, script, b, [src], [onerror]').length, 0);
  for (const literal of ['<img src=x onerror="alert(1)">', '<script>alert(2)</script>', '<b>tú</b>', '![foto](https://ejemplo.com/a.png)']) {
    assert.ok(box.textContent!.includes(literal), literal);
  }
});

test('lo que no tiene pintor no se pierde: tablas y definiciones', (t) => {
  const { box } = render(t, '|a|b|\n|-|-|\n|1|2|\n\n[nota]: esto-importa');
  assert.deepEqual(texts(box, 'pre'), ['|a|b|\n|-|-|\n|1|2|']);
  assert.ok(box.textContent!.includes('[nota]: esto-importa'));
});

test('un enlace web enseña su dirección y solo se abre al pulsarla', (t) => {
  const { box, opened } = render(t, 'Mira [la **guía**](https://ejemplo.com/g?a=1) y https://ejemplo.com');
  assert.equal(box.textContent, 'Mira la guía (https://ejemplo.com/g?a=1) y https://ejemplo.com');
  assert.equal(box.querySelectorAll('a, [href]').length, 0);
  assert.deepEqual(opened, []);
  const address = box.querySelector<HTMLElement>('[role="button"]')!;
  assert.equal(address.tabIndex, 0);
  address.click();
  const view = box.ownerDocument.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  address.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.deepEqual(opened, ['https://ejemplo.com/g?a=1', 'https://ejemplo.com/g?a=1']);
});

test('un enlace que no es web se queda en texto', (t) => {
  const { box } = render(t, '[pulsa](javascript:alert(1)) o [nota](hebra://note/1)');
  assert.equal(box.querySelectorAll('[role="button"], a').length, 0);
  assert.equal(box.textContent, '[pulsa](javascript:alert(1)) o [nota](hebra://note/1)');
});
