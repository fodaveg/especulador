import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withProposals } from '../src/specs/proposals';

const MARKED = '- Propuesta sin confirmar: Avisar por correo';

test('una propuesta se guarda con una sola marca, la escriba el modelo como la escriba', () => {
  for (const proposal of [
    'Avisar por correo',
    ' Avisar por\ncorreo ',
    'Propuesta: Avisar por correo',
    MARKED,
    '* **Propuesta sin confirmar:** Avisar por correo',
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

const marked = (text: string): string => `- Propuesta sin confirmar: ${text}`;

test('de una propuesta solo se quitan la viñeta o el número y la marca', () => {
  for (const [proposal, saved] of [
    ['2027. Se abre la reserva online', '2027. Se abre la reserva online'],
    ['Potencias como 2**8 y 2**16', 'Potencias como 2**8 y 2**16'],
    ['12) Avisar **siempre** por correo.', 'Avisar **siempre** por correo.'],
    ['**Propuesta sin confirmar: Avisar por correo**', '**Avisar por correo**']
  ]) {
    assert.equal(withProposals('Requisito', [proposal]), `Requisito\n\n${marked(saved)}`, proposal);
  }
});

test('un año al principio no es una numeración al comparar', () => {
  const content = '2026. Se cierra el club';
  assert.equal(withProposals(content, ['2027. Se cierra el club']), `${content}\n\n${marked('2027. Se cierra el club')}`);
});

test('al comparar no cuentan las mayúsculas ni la casilla', () => {
  for (const content of ['- [ ] Avisar por correo', '- [x] AVISAR POR CORREO', marked('[X] avisar por correo')]) {
    assert.equal(withProposals(content, ['Avisar por correo']), content, content);
  }
});

test('confirmada y marcada a la vez, queda solo la confirmada', () => {
  const content = `- Avisar por correo\n${marked('avisar por correo.')}\n${marked('Otra')}\n- Repetida\n- Repetida`;
  assert.equal(withProposals(content, []), `- Avisar por correo\n${marked('Otra')}\n- Repetida\n- Repetida`);
});
