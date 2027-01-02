import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { renderMarkdown } from '../src/ui/markdown';

/** El Markdown pintado en una caja. */
function render(t: TestContext, source: string): HTMLElement {
  const window = new Window();
  t.after(() => window.happyDOM.close());
  const doc = window.document as unknown as Document;
  const box = doc.createElement('div');
  box.append(...renderMarkdown(doc, source));
  return box;
}

const texts = (box: HTMLElement, selector: string): string[] =>
  [...box.querySelectorAll(selector)].map((el) => el.textContent ?? '');

test('negrita, cursiva y código salen con formato, sin sus marcas', (t) => {
  const box = render(t, 'Las secciones **Producto** y *Técnico* usan `a<b>`.');
  assert.deepEqual(texts(box, 'strong'), ['Producto']);
  assert.deepEqual(texts(box, 'em'), ['Técnico']);
  assert.deepEqual(texts(box, 'code'), ['a<b>']);
  assert.equal(box.textContent, 'Las secciones Producto y Técnico usan a<b>.');
});

test('párrafos, saltos de línea, encabezados y bloques de código', (t) => {
  const box = render(t, '# Resumen\n\nUno\ndos\n\nTres\n\n```js\nconst a = "**no**";\n```');
  assert.deepEqual(texts(box, 'h3'), ['Resumen']);
  assert.equal(box.querySelectorAll('p').length, 2);
  assert.equal(box.querySelectorAll('br').length, 1);
  assert.deepEqual(texts(box, 'pre'), ['const a = "**no**";']);
  assert.equal(box.querySelector('pre')!.tabIndex, 0);
});

test('listas anidadas, numeradas, de tareas y espaciadas', (t) => {
  const box = render(t, '- uno\n  - **dos**\n- [x] hecha\n\n3. a\n\n   otro párrafo\n\n4. b');
  assert.deepEqual(texts(box, 'ul ul li'), ['dos']);
  assert.deepEqual(texts(box, 'li.esp-md-task'), ['☑ hecha']);
  assert.equal(box.querySelector('ol')!.getAttribute('start'), '3');
  assert.deepEqual(texts(box, 'ol li:first-child p'), ['a', 'otro párrafo']);
});

test('en una lista de tareas espaciada la casilla va dentro del primer párrafo', (t) => {
  const box = render(t, '- [ ] a\n\n- [x] b');
  assert.deepEqual(texts(box, 'li.esp-md-task > p'), ['☐ a', '☑ b']);
  assert.deepEqual(texts(box, 'li.esp-md-task'), ['☐ a', '☑ b']);
});

test('una negrita sin cerrar se queda como se escribió', (t) => {
  assert.equal(render(t, 'Falta **cerrar').textContent, 'Falta **cerrar');
});

test('el HTML y las imágenes salen como texto: no se crea ningún elemento ni se carga nada', (t) => {
  const source = '<img src=x onerror="alert(1)">\n\n<script>alert(2)</script>\n\nHola <b>tú</b> ![foto](https://ejemplo.com/a.png)';
  const box = render(t, source);
  assert.equal(box.querySelectorAll('img, script, b, [src], [onerror]').length, 0);
  for (const literal of ['<img src=x onerror="alert(1)">', '<script>alert(2)</script>', '<b>tú</b>', '![foto](https://ejemplo.com/a.png)']) {
    assert.ok(box.textContent!.includes(literal), literal);
  }
});

test('las tablas salen como texto de ancho fijo', (t) => {
  assert.deepEqual(texts(render(t, '|a|b|\n|-|-|\n|1|2|'), 'pre'), ['|a|b|\n|-|-|\n|1|2|']);
});

test('las definiciones de enlace salen todas, también las repetidas', (t) => {
  const box = render(t, '[a]: uno\n[a]: dos\n\nver [a]\n\n[a]: tres');
  for (const line of ['[a]: uno', '[a]: dos', 'ver [a]', '[a]: tres']) assert.ok(box.textContent!.includes(line), line);
});

test('un enlace es texto más su dirección, sin nada que pulsar', (t) => {
  const box = render(t, '[la **guía**](https://ejemplo.com/g?a=1), https://ejemplo.com, www.ejemplo.com y <a@ejemplo.com>');
  assert.equal(
    box.textContent,
    'la guía (https://ejemplo.com/g?a=1), https://ejemplo.com, www.ejemplo.com y a@ejemplo.com'
  );
  assert.equal(box.querySelectorAll('a, button, [href], [role], [tabindex]').length, 0);
});

test('un enlace que no es web enseña su dirección igual', (t) => {
  const box = render(t, '[pulsa](javascript:alert(1)) o [nota](hebra://note/1)');
  assert.equal(box.textContent, 'pulsa (javascript:alert(1)) o nota (hebra://note/1)');
});

for (const [name, source] of [
  ['citas', `${'>'.repeat(3000)} x`],
  ['listas', `${'- '.repeat(1500)}x`]
]) {
  test(`${name} anidadas hasta agotar la pila: sale el texto tal cual`, (t) => {
    const box = render(t, source);
    assert.equal(box.textContent, source);
    assert.equal(box.children.length, 1);
  });
}

test('un fallo al pintar que no es de pila no se calla', () => {
  const doc = {
    createElement() {
      throw new TypeError('roto');
    }
  } as unknown as Document;
  assert.throws(() => renderMarkdown(doc, 'hola'), TypeError);
});
