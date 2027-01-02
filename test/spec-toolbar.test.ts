import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { SpecToolbar } from '../src/ui/spec-toolbar';

test('los tres botones van en un solo grupo, aparte del selector', (t) => {
  const window = new Window();
  t.after(() => window.happyDOM.close());
  const noop = (): void => {};
  const { root } = new SpecToolbar(window.document as unknown as Document, {
    onSelect: noop,
    onCreate: noop,
    onExport: noop,
    onRestart: noop
  });
  const [select, actions, ...rest] = root.children;
  assert.equal(select.tagName, 'SELECT');
  assert.equal(actions.querySelectorAll('button').length, 3);
  assert.equal(rest.length, 0);
});
