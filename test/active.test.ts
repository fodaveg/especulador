import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveActiveSpecId } from '../src/specs/active';

const FOLDER = 'folder-specs';

test('la nota abierta en especificaciones pasa a ser la spec activa', () => {
  assert.equal(
    resolveActiveSpecId({ id: 'n1', folderId: FOLDER }, FOLDER, 'vieja'),
    'n1'
  );
});

test('si abre otra carpeta o nada, se mantiene la última spec activa', () => {
  assert.equal(
    resolveActiveSpecId({ id: 'n2', folderId: 'otra' }, FOLDER, 'vieja'),
    'vieja'
  );
  assert.equal(resolveActiveSpecId(null, FOLDER, 'vieja'), 'vieja');
  assert.equal(resolveActiveSpecId(null, FOLDER, null), null);
});
