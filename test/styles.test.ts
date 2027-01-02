import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('hebra-styles.css', 'utf8');

test('en una columna estrecha los botones bajan y el título del selector se lee', () => {
  assert.match(css, /\.esp-toolbar\s*\{[^}]*flex-wrap: wrap;/);
  assert.match(css, /\.esp-select\s*\{[^}]*flex: 1 1 10rem;/);
});

test('un mensaje pintado no repite los saltos de línea y su código ancho se desplaza', () => {
  assert.match(css, /\.esp-md\s*\{\s*white-space: normal;/);
  assert.match(css, /\.esp-options-detail,\s*\.esp-md-pre\s*\{\s*overflow: auto;/);
});

test('los botones deshabilitados, también los de la barra, se ven apagados', () => {
  assert.match(css, /\.esp-toolbar-button:disabled,\s*\.esp-button:disabled\s*\{\s*opacity/);
});
