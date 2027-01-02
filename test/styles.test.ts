import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('hebra-styles.css', 'utf8');

// Estas dos solo miran lo que declara la hoja; cómo se ve se mide en un navegador.
test('la hoja declara que la barra puede partirse y el ancho base del selector', () => {
  assert.match(css, /\.esp-toolbar\s*\{[^}]*flex-wrap: wrap;/);
  assert.match(css, /\.esp-select\s*\{[^}]*flex: 1 1 10rem;/);
});

test('la hoja declara los espacios del Markdown y el desplazamiento del texto de ancho fijo', () => {
  assert.match(css, /\.esp-md\s*\{\s*white-space: normal;/);
  assert.match(css, /\.esp-options-detail,\s*\.esp-md-pre\s*\{\s*overflow: auto;/);
});

test('los botones deshabilitados, también los de la barra, se ven apagados', () => {
  assert.match(css, /\.esp-toolbar-button:disabled,\s*\.esp-button:disabled\s*\{\s*opacity/);
});
