/**
 * El plugin abierto para probar turnos completos: `activate` de main.ts, motor.ts, Soplo y el host
 * falso oficial con los permisos de hebra.json. Solo contesta de mentira la IA de Hebra.
 */
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { type HebraPluginApi, type PluginAiRequest } from 'hebra-plugin-api/v2';
import type { FakeAiReply, FakeAiTurn, FakePluginApiV2 } from 'hebra-plugin-api/v2/testing';
import { specTemplate } from '../src/specs/store';
import { makeFake, orderProblems, rewriting, seedSpec, withFiles, withLocked } from './helpers';
import { startPlugin, until } from './plugin';

export const LINKED_ID = '0b6f0c1e-1f5a-4c1b-9d2e-3a4b5c6d7e8f';

export const call = (name: string, input: Record<string, unknown> = {}) => ({ name, input });

export const using = (...toolCalls: ReturnType<typeof call>[]): FakeAiReply => ({ toolCalls });

export const READ = using(call('leer_spec_activa'));

export const rewriteCall = (contenido: string) => call('reescribir_seccion', rewriting('Producto', contenido));

export const rewrite = (contenido: string): FakeAiReply => using(rewriteCall(contenido));

export const ASK = using(call('preguntar_con_opciones', { pregunta: '¿Cobro?', opciones: ['Tarjeta', 'Bizum'] }));

/** Lo que pasa antes de que salga la petición número n (la primera es la 1). */
export type Pauses = Record<number, () => Promise<void>>;

export function pausing(api: HebraPluginApi, pauses: Pauses): HebraPluginApi {
  let sent = 0;
  const ai: HebraPluginApi['ai'] = {
    ...api.ai,
    async *stream(request, options) {
      await pauses[++sent]?.();
      yield* api.ai.stream(request, options);
    }
  };
  return { ...api, ai };
}

export interface Opening {
  turns?: readonly FakeAiTurn[];
  body?: string;
  notes?: Record<string, string>;
  pauses?: Pauses;
  /** Para que el host falle donde el test quiera. */
  wrap?: (api: HebraPluginApi) => HebraPluginApi;
}

/** El plugin abierto con una spec delante. Lo que se meta en `locked` deja de poder leerse. */
export async function open(t: TestContext, { turns = [], body = specTemplate('Pagos'), notes, pauses = {}, wrap = (api) => api }: Opening = {}) {
  const fake = makeFake({ ai: { turns }, notes });
  const locked = new Set<string>();
  const spec = await seedSpec(fake, body);
  fake.setActiveNote({ id: spec.id, title: 'Pagos', folderId: spec.folderId } as never);
  await fake.settle();
  const { api, files } = withFiles(wrap(withLocked(pausing(fake.api, pauses), locked)));
  const plugin = await startPlugin(api);
  t.after(() => plugin.close());
  // Ninguna petición de ningún test puede ser una que Mistral rechace.
  t.after(() => assert.deepEqual(fake.ai.requests.flatMap(({ items }) => orderProblems(items)), []));
  await until('la spec abierta es la activa', () => plugin.chat.el.querySelector('select')!.value === spec.id);
  return { fake, spec, plugin, locked, files };
}

export type App = Awaited<ReturnType<typeof open>>;

/** Pone delante otra spec, de otro proyecto, y espera a que el chat la tome. */
export async function switchSpec({ fake, plugin }: App, other: { id: string; folderId: string }): Promise<void> {
  fake.setActiveNote({ id: other.id, title: 'Otra', folderId: other.folderId } as never);
  await until('la otra pasa a ser la activa', () => plugin.chat.el.querySelector('select')!.value === other.id);
}

export const idsOf = ({ noteIds }: PluginAiRequest): string[] => [...noteIds].sort();

export const editByHand = (fake: FakePluginApiV2, id: string): string => {
  const body = '# Pagos\n\n## Producto\n\nEscrito a mano\n';
  fake.host.touchNote(id, body);
  return body;
};

/** Una spec que enlaza una nota, y los dos turnos que las leen. */
export const linking = { body: `${specTemplate('Pagos')}\nhebra://note/${LINKED_ID}\n`, notes: { [LINKED_ID]: '# Enlazada\n' } };

export const readBoth = [READ, using(call('leer_nota_enlazada', { id: LINKED_ID }))];
