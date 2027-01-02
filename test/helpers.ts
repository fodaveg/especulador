import { readFileSync } from 'node:fs';
import { createFakePluginApiV2, type FakePluginApiV2, type FakePluginApiV2Options } from 'hebra-plugin-api/v2/testing';
import type { HebraPluginApi, PluginAiItem, PluginCapability, PluginDeviceStorage, PluginNote } from 'hebra-plugin-api/v2';
import type { Turn } from '../src/agent/tools/tool';
import { SPECS_FOLDER_NAME } from '../src/specs/folder';
import { createSpecSession } from '../src/specs/session';

interface Manifest {
  capabilities: { required: PluginCapability[] };
}

/** El manifiesto de verdad: el host falso aplica sus permisos, como Hebra. */
const manifest = JSON.parse(readFileSync('hebra.json', 'utf8')) as Manifest;

export const DECLARED: readonly PluginCapability[] = manifest.capabilities.required;

/**
 * `storage.device` como en Hebra: cada marco lee la copia que recibió al arrancar y escribe en
 * el disco, que es común.
 */
export function deviceStorage(disk: Map<string, unknown>): PluginDeviceStorage {
  const mirror = new Map(disk);
  return {
    get: <T>(key: string) => (mirror.get(key) as T | undefined) ?? null,
    set(key, value) {
      mirror.set(key, value);
      disk.set(key, value);
    },
    remove(key) {
      mirror.delete(key);
      disk.delete(key);
    },
    flush: async () => {}
  };
}

export function makeFake(options: FakePluginApiV2Options = {}): FakePluginApiV2 {
  return createFakePluginApiV2({
    capabilities: DECLARED,
    extensions: { device: () => deviceStorage(new Map()) },
    ...options
  });
}

interface Message {
  readonly role: string;
  readonly content?: string;
  readonly tool_calls?: readonly { readonly id: string }[];
  readonly callId?: string;
}

function messageOf(item: PluginAiItem): Message {
  if (item.type === 'raw') return item.value as Message;
  if (item.type === 'message') return item;
  if (item.type === 'function_call') return { role: 'assistant', tool_calls: [{ id: item.callId }] };
  return { role: 'tool', callId: item.callId };
}

/** Por qué Mistral o el servidor rechazarían esta conversación; vacío si la aceptan. */
export function orderProblems(items: readonly PluginAiItem[]): string[] {
  const problems: string[] = [];
  const pending = new Set<string>();
  let previous = '';
  for (const { role, content, tool_calls: calls = [], callId } of items.map(messageOf)) {
    if (role === 'tool') {
      if (!pending.delete(callId!)) problems.push(`resultado sin llamada: ${callId}`);
    } else {
      if (pending.size > 0) problems.push(`llamada sin resultado antes de ${role}`);
      if (role === 'user' && previous === 'tool') problems.push('user detrás de tool');
      if (role === 'assistant' && !content && calls.length === 0) problems.push('assistant vacío');
    }
    for (const { id } of calls) {
      if (pending.has(id)) problems.push(`id de llamada repetido: ${id}`);
      pending.add(id);
    }
    previous = role;
  }
  if (pending.size > 0) problems.push('llamada sin resultado al final');
  return problems;
}

/** Una carpeta de proyecto con su `especificaciones` dentro; devuelve los dos ids. */
export async function seedProject(fake: FakePluginApiV2, name: string): Promise<{ id: string; specsId: string }> {
  const { id } = await fake.api.vault.folderCreate('root', name);
  const specs = await fake.api.vault.folderCreate(id, SPECS_FOLDER_NAME);
  return { id, specsId: specs.id };
}

/** Una nota en la carpeta `especificaciones` de un proyecto nuevo. */
export async function seedSpec(fake: FakePluginApiV2, body: string, project = 'Proyecto'): Promise<PluginNote> {
  const { specsId } = await seedProject(fake, project);
  return fake.api.vault.noteCreate({ folderId: specsId, body });
}

export function makeTurn(api: HebraPluginApi, specId: string | null = null, folderId: string | null = null): Turn {
  return { api, session: createSpecSession(), specId, resolveFolder: async () => folderId };
}

/** Lo que el modelo manda a `reescribir_seccion`. */
export const rewriting = (seccion: string, contenido: string, escenarios: unknown = [], sugerencias: unknown = []) => ({
  seccion,
  contenido,
  escenarios,
  sugerencias
});

/** `api` con algo que pasa justo antes de cada guardado, cuando el plugin ya ha leído la nota. */
export function beforeSaving(api: HebraPluginApi, act: () => void): HebraPluginApi {
  const noteSave: HebraPluginApi['vault']['noteSave'] = (input) => {
    act();
    return api.vault.noteSave(input);
  };
  return { ...api, vault: { ...api.vault, noteSave } };
}

export async function bodyOf(fake: FakePluginApiV2, id: string): Promise<string> {
  return (await fake.api.vault.noteRead(id))?.body ?? '';
}

/**
 * `api` como la ve el plugin cuando Hebra no le deja leer las notas de `ids` (protegidas,
 * excluidas de la IA o en la papelera): marcadas `locked` y sin texto.
 */
export function withLocked(api: HebraPluginApi, ids: ReadonlySet<string>): HebraPluginApi {
  const vault = {
    ...api.vault,
    async noteRead(id: string) {
      const note = await api.vault.noteRead(id);
      return note && ids.has(id) ? { ...note, locked: true, body: null } : note;
    },
    async notesPage(...args: Parameters<HebraPluginApi['vault']['notesPage']>) {
      const page = await api.vault.notesPage(...args);
      return { ...page, items: page.items.map((item) => (ids.has(item.id) ? { ...item, locked: true } : item)) };
    }
  };
  return { ...api, vault };
}

/** `api` con ficheros en memoria: `vault.blobPut` es lo que el host falso no implementa. */
export function withFiles(api: HebraPluginApi): {
  api: HebraPluginApi;
  files: Map<string, { folderId: string; text: string }>;
} {
  const files = new Map<string, { folderId: string; text: string }>();
  const blobs = new Map<string, Uint8Array>();
  const vault = {
    ...api.vault,
    async blobPut(bytes: Uint8Array) {
      const sha256 = `sha-${blobs.size + 1}`;
      blobs.set(sha256, bytes);
      return { sha256, byteLength: bytes.length, alreadyPresent: false };
    },
    async fileCreate(folderId: string, name: string, sha256: string) {
      files.set(name, { folderId, text: new TextDecoder().decode(blobs.get(sha256)) });
      return { id: `file-${files.size}`, folderId, name, sha256 };
    }
  };
  return { api: { ...api, vault } as unknown as HebraPluginApi, files };
}
