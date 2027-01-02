import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakePluginApiV2 } from 'hebra-plugin-api/v2/testing';
import { createHebraFetch } from '../src/agent/hebra-fetch';

test('createHebraFetch adapta la request a api.http.request y la response a Response', async () => {
  const fake = createFakePluginApiV2({
    capabilities: ['http'],
    hosts: ['api.eu.mistral.ai'],
    http: async () => ({
      status: 201,
      headers: { 'content-type': 'application/json' },
      text: '{"ok":true}'
    })
  });
  const fetch = createHebraFetch(fake.api);
  const res = await fetch('https://api.eu.mistral.ai/v1/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"model":"x"}'
  });
  assert.equal(res.status, 201);
  assert.equal(await res.text(), '{"ok":true}');
  await fake.settle();

  const recorded = fake.recorded.httpRequests[0];
  assert.equal(recorded.url, 'https://api.eu.mistral.ai/v1/chat');
  assert.equal(recorded.method, 'POST');
  assert.equal(recorded.body, '{"model":"x"}');
  assert.equal(recorded.headers?.['content-type'], 'application/json');
});

test('createHebraFetch rechaza si la señal ya viene abortada', async () => {
  const fake = createFakePluginApiV2({ capabilities: ['http'] });
  const fetch = createHebraFetch(fake.api);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    fetch('https://api.eu.mistral.ai/v1/chat', { signal: controller.signal }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  );
  await fake.settle();
  assert.equal(fake.recorded.httpRequests.length, 0, 'no llegó a llamar al host');
});
