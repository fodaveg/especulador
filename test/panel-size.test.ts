import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelSize } from '../src/ui/panel-size';

test('en la columna el panel llena el hueco', () => {
  assert.deepEqual(panelSize({ width: 1440, height: 900 }), { fit: 'fill', height: '100%' });
  assert.deepEqual(panelSize({ width: 820, height: 1180 }), { fit: 'fill', height: '100%' });
});

test('en la hoja de un teléfono el alto lo pone el plugin', () => {
  assert.deepEqual(panelSize({ width: 393, height: 852 }), { fit: 'auto', height: '511px' });
});
