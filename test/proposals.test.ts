import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withProposals } from '../src/specs/proposals';

const MARKED = '- Propuesta sin confirmar: Avisar por correo';

test('una propuesta se guarda con una sola marca, la escriba el modelo como la escriba', () => {
  for (const proposal of [
    'Avisar por correo',
    ' Avisar por\ncorreo. ',
    'Propuesta: Avisar por correo',
    MARKED,
    '* **Propuesta sin confirmar:** Avisar por correo',
    '**Propuesta sin confirmar: Avisar por correo**',
    '1. Avisar por correo'
  ]) {
    assert.equal(withProposals('Requisito', [proposal]), `Requisito\n\n${MARKED}`, proposal);
  }
});

test('una propuesta que ya está en el contenido, con marca o confirmada, no se añade', () => {
  for (const content of [MARKED, `${MARKED}.`, '* Propuesta sin confirmar: Avisar por correo', '- **Avisar por correo**', 'Avisar por correo.']) {
    assert.equal(withProposals(content, ['Avisar por correo']), content);
  }
});

test('las repetidas entre sí salen una vez y las vacías, ninguna', () => {
  assert.equal(withProposals('Requisito', ['Avisar por correo', ' ', '- Avisar por correo.']), `Requisito\n\n${MARKED}`);
});

test('una propuesta contenida en otra más larga no se pierde', () => {
  assert.equal(withProposals(`${MARKED} al club`, ['Avisar por correo']), `${MARKED} al club\n\n${MARKED}`);
});

test('las propuestas van antes del primer subapartado', () => {
  const sub = '### Decisiones\n\n- Se paga en el club';
  assert.equal(withProposals(`Requisito\n\n${sub}`, ['Avisar por correo']), `Requisito\n\n${MARKED}\n\n${sub}`);
  assert.equal(withProposals(sub, ['Avisar por correo']), `${MARKED}\n\n${sub}`);
});
