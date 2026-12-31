import { createFakePluginApiV2, type FakePluginApiV2 } from 'hebra-plugin-api/v2/testing';
import type { HebraPluginApi, PluginNote } from 'hebra-plugin-api/v2';
import { ensureSpecsFolder, SPECS_FOLDER_NAME } from '../src/specs/store';

/** Fake API 2.x con las capabilities que usa especulador. */
export function makeFake(notes: Record<string, string> = {}): FakePluginApiV2 {
  return createFakePluginApiV2({
    capabilities: ['vault.read', 'vault.write', 'http', 'secrets'],
    notes
  });
}

/** Crea una nota en la carpeta `especificaciones` (creándola si no existe). */
export async function seedSpec(fake: FakePluginApiV2, body: string): Promise<PluginNote> {
  const folder = await ensureSpecsFolder(fake.api);
  return fake.api.vault.noteCreate({ folderId: folder.id, body });
}

/**
 * API 2.x stub en memoria para lo que el host falso no implementa (blobPut,
 * fileCreate): suficiente para probar la exportación a fichero.
 */
export function makeStubApi(note: PluginNote): {
  api: HebraPluginApi;
  files: Map<string, { sha256: string; bytes: Uint8Array }>;
} {
  const files = new Map<string, { sha256: string; bytes: Uint8Array }>();
  const blobs = new Map<string, Uint8Array>();
  const api = {
    vault: {
      rootFolderId: () => 'root',
      foldersList: async () => [
        { id: 'folder-specs', parentId: null, name: SPECS_FOLDER_NAME, createdAt: 0, updatedAt: 0 }
      ],
      folderCreate: async (_parentId: string | null, name: string) => ({
        id: 'folder-specs',
        parentId: null,
        name,
        createdAt: 0,
        updatedAt: 0
      }),
      noteRead: async (id: string) => (id === note.id ? note : null),
      blobPut: async (bytes: Uint8Array) => {
        const sha256 = `sha-${blobs.size + 1}`;
        blobs.set(sha256, bytes);
        return { sha256, byteLength: bytes.length, alreadyPresent: false };
      },
      fileCreate: async (folderId: string, name: string, sha256: string) => {
        files.set(name, { sha256, bytes: blobs.get(sha256)! });
        return {
          id: `file-${files.size}`,
          folderId,
          name,
          sha256,
          byteLength: 0,
          mime: null,
          createdAt: 0,
          updatedAt: 0,
          trashedAt: null
        };
      }
    }
  } as unknown as HebraPluginApi;
  return { api, files };
}
