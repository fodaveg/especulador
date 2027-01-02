import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelSize } from '../src/ui/panel-size';

const MAC = { width: 1440, height: 900 };

test('en la columna el panel llena el hueco, o cae a una altura fija en una Hebra anterior', () => {
  assert.deepEqual(panelSize('2.6.0', MAC), { fit: 'fill', height: '100%' });
  assert.deepEqual(panelSize('2.5.0', MAC), { fit: 'auto', height: '780px' });
  assert.deepEqual(panelSize('2.6.0', { width: 820, height: 1180 }), { fit: 'fill', height: '100%' });
});

test('en la hoja de un teléfono el alto lo pone el plugin', () => {
  assert.deepEqual(panelSize('2.6.0', { width: 393, height: 852 }), { fit: 'auto', height: '511px' });
});
