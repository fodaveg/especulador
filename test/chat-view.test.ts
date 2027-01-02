import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { ChatView } from '../src/ui/chat-view';
import { markdownQuestion, plainQuestion } from '../src/ui/choice-card';

/** La vista sola, montada, con lo que ha enviado la persona. */
function mount(t: TestContext) {
  const window = new Window();
  t.after(() => window.happyDOM.close());
  const doc = window.document as unknown as Document;
  const sent: string[] = [];
  const view = new ChatView(doc, (text) => sent.push(text));
  doc.body.append(view.root);
  const input = view.root.querySelector('textarea')!;
  const send = view.root.querySelector<HTMLButtonElement>('.esp-send')!;
  const enter = (): void => {
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }) as unknown as Event);
  };
  return { view, input, send, enter, sent };
}

test('«Enviar» envía con el clic y no depende de un formulario', (t) => {
  const { view, input, send, sent } = mount(t);
  input.value = 'hola';
  send.click();
  assert.deepEqual(sent, ['hola']);
  // El marco de Hebra no lleva `allow-forms`: nada puede esperar a un `submit`.
  assert.equal(send.type, 'button');
  assert.equal(view.root.querySelector('form'), null);
});

test('Intro envía una sola vez y vacía el campo', (t) => {
  const { input, enter, sent } = mount(t);
  input.value = 'hola';
  enter();
  enter();
  assert.deepEqual(sent, ['hola']);
  assert.equal(input.value, '');
});

test('el registro sigue siendo `log`, y solo el mensaje del asistente se pinta como Markdown', (t) => {
  const { view } = mount(t);
  view.say('user', '**mío**');
  view.say('assistant', '**suyo**');
  view.say('tool-warn', '**aviso**');
  const log = view.root.querySelector('[role="log"]')!;
  assert.deepEqual([...log.querySelectorAll('strong')].map((el) => el.textContent), ['suyo']);
  assert.ok(log.textContent!.includes('**mío**') && log.textContent!.includes('**aviso**'));
});

test('la pregunta del modelo se pinta; las demás tarjetas salen en texto plano', (t) => {
  const { view } = mount(t);
  view.ask({ question: markdownQuestion('¿**Cobro**?'), choices: [] });
  view.ask({ question: plainQuestion('Has cambiado «**Pagos**»'), choices: [] });
  const [asked, conflict] = view.root.querySelectorAll('.esp-options-text');
  assert.equal(asked.querySelector('strong')!.textContent, 'Cobro');
  assert.equal(conflict.textContent, 'Has cambiado «**Pagos**»');
});

