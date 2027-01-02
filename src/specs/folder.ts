/**
 * En qué carpeta van las specs: la «especificaciones» del proyecto de la nota abierta. Si no
 * se puede saber, lo decide la persona (`FolderChooser`); nunca se coge una al azar.
 */
import type { HebraPluginApi, PluginFolder } from 'hebra-plugin-api/v2';

export const SPECS_FOLDER_NAME = 'especificaciones';

export interface FolderCandidate {
  readonly id: string;
  /** La ruta entera: hay una «especificaciones» por proyecto y el nombre solo no las distingue. */
  readonly path: string;
}

export interface FolderQuestion {
  readonly candidates: readonly FolderCandidate[];
  /** Dónde se crearía una nueva: la carpeta de la nota abierta, o la raíz. */
  readonly parent: FolderCandidate;
}

export type FolderChoice = { kind: 'use'; folderId: string } | { kind: 'create' } | { kind: 'cancel' };
export type FolderChooser = (question: FolderQuestion) => Promise<FolderChoice>;

const isSpecsFolder = (folder: PluginFolder | undefined): boolean =>
  folder?.name.trim().toLowerCase() === SPECS_FOLDER_NAME;

/**
 * La carpeta de especificaciones más cercana subiendo desde `noteFolderId`. La raíz solo vale
 * para una nota que esté en la raíz: lo que cuelga de ella no es de ningún proyecto.
 */
export function nearestSpecsFolder(
  folders: readonly PluginFolder[],
  noteFolderId: string | null,
  rootId: string
): string | null {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const parentOf = (folder: PluginFolder): string => folder.parentId ?? rootId;
  let id = noteFolderId;
  while (id !== null && (id !== rootId || id === noteFolderId)) {
    const folder = byId.get(id);
    if (isSpecsFolder(folder)) return id;
    const child = folders.find((entry) => entry.id !== rootId && parentOf(entry) === id && isSpecsFolder(entry));
    if (child) return child.id;
    id = folder && id !== rootId ? parentOf(folder) : null;
  }
  return null;
}

function pathOf(folders: readonly PluginFolder[], id: string, rootId: string): string {
  const names: string[] = [];
  let folder = folders.find((entry) => entry.id === id);
  while (folder && folder.id !== rootId) {
    names.unshift(folder.name);
    const { parentId }: PluginFolder = folder;
    folder = folders.find((entry) => entry.id === parentId);
  }
  return names.join(' / ') || 'la raíz de la biblioteca';
}

export class SpecsFolder {
  /** Lo que eligió la persona para las notas de cada carpeta (`null`, sin nota abierta). */
  readonly #chosen = new Map<string | null, string>();

  constructor(
    private readonly api: HebraPluginApi,
    private readonly choose: FolderChooser
  ) {}

  /** La carpeta para `noteFolderId` sin preguntar; `null` si no se sabe. */
  async find(noteFolderId: string | null): Promise<string | null> {
    return this.#findIn(await this.api.vault.foldersList(), noteFolderId);
  }

  /** La carpeta para `noteFolderId`, preguntando si no se sabe; `null` si la persona cancela. */
  async resolve(noteFolderId: string | null): Promise<string | null> {
    const folders = await this.api.vault.foldersList();
    const known = this.#findIn(folders, noteFolderId);
    if (known !== null) return known;
    const question = this.#questionFor(folders, noteFolderId);
    const choice = await this.choose(question);
    if (choice.kind === 'cancel') return null;
    const folderId = choice.kind === 'use' ? choice.folderId : await this.#create(question.parent.id);
    this.#chosen.set(noteFolderId, folderId);
    return folderId;
  }

  /** Si `folderId` es una carpeta de especificaciones, del proyecto que sea. */
  async isSpecs(folderId: string): Promise<boolean> {
    const folders = await this.api.vault.foldersList();
    return isSpecsFolder(folders.find(({ id }) => id === folderId));
  }

  #findIn(folders: readonly PluginFolder[], noteFolderId: string | null): string | null {
    const chosen = this.#chosen.get(noteFolderId);
    if (chosen !== undefined && folders.some(({ id }) => id === chosen)) return chosen;
    return nearestSpecsFolder(folders, noteFolderId, this.api.vault.rootFolderId());
  }

  #questionFor(folders: readonly PluginFolder[], noteFolderId: string | null): FolderQuestion {
    const rootId = this.api.vault.rootFolderId();
    const candidate = (id: string): FolderCandidate => ({ id, path: pathOf(folders, id, rootId) });
    return {
      candidates: folders.filter(isSpecsFolder).map(({ id }) => candidate(id)),
      parent: candidate(noteFolderId ?? rootId)
    };
  }

  async #create(parentId: string): Promise<string> {
    return (await this.api.vault.folderCreate(parentId, SPECS_FOLDER_NAME)).id;
  }
}
