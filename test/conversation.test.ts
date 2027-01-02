/** Lo que `Conversation` garantiza por sí sola, sin contar con que la pantalla apague los botones. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChatSession } from '../src/agent/chat';
import { Conversation } from '../src/conversation';
import { SpecDesk } from '../src/spec-desk';
import { SpecsFolder } from '../src/specs/folder';
import { createSpecSession } from '../src/specs/session';
import type { ChatScreen } from '../src/ui/chat-view';
import { makeFake } from './helpers';

test('con un turno en marcha, otro mensaje no empieza aunque llegue', async () => {
  const { api } = makeFake();
  const desk = new SpecDesk(api, createSpecSession(), new SpecsFolder(api, async () => ({ kind: 'cancel' })));
  const sent: string[] = [];
  let finish = (): void => {};
  const chat = {
    async *send(text: string) {
      sent.push(text);
      await new Promise<void>((resolve) => (finish = resolve));
    }
  } as unknown as ChatSession;
  const screen: ChatScreen = { say() {}, ask() {}, offerText() {}, clear() {}, setBusy() {} };
  const conversation = new Conversation({ api, desk, chat, screen, onSpecCreated() {}, onBusyChange() {} });

  const first = conversation.send('uno');
  await conversation.send('dos');
  assert.deepEqual(sent, ['uno']);
  finish();
  await first;
});
