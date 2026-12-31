import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { apiVersionAtLeast } from '../src/version';

describe('apiVersionAtLeast', () => {
  it('true cuando el anfitrión llega o supera la versión pedida', () => {
    assert.equal(apiVersionAtLeast('2.6.0', 2, 6), true);
    assert.equal(apiVersionAtLeast('2.6.1', 2, 6), true);
    assert.equal(apiVersionAtLeast('2.7.0', 2, 6), true);
    assert.equal(apiVersionAtLeast('3.0.0', 2, 6), true);
  });

  it('false cuando el anfitrión se queda por debajo', () => {
    assert.equal(apiVersionAtLeast('2.5.1', 2, 6), false);
    assert.equal(apiVersionAtLeast('2.0.0', 2, 6), false);
    assert.equal(apiVersionAtLeast('1.8.0', 2, 6), false);
  });

  it('false con una versión que no se puede leer', () => {
    assert.equal(apiVersionAtLeast('', 2, 6), false);
    assert.equal(apiVersionAtLeast('desconocida', 2, 6), false);
  });
});
