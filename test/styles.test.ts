import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('los botones deshabilitados, también los de la barra, se ven apagados', () => {
  const css = readFileSync('hebra-styles.css', 'utf8');
  assert.match(css, /\.esp-toolbar-button:disabled,\s*\.esp-button:disabled\s*\{\s*opacity/);
});
