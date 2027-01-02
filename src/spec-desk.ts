/**
 * Las specs del proyecto en el que está la persona: cuáles hay, cuál es la activa, crear una
 * y exportarla. Es lo que comparten la barra, los comandos y los turnos del chat.
 */
import type { HebraPluginApi, PluginNoteListItem } from 'hebra-plugin-api/v2';
import type { Turn } from './agent/tools/tool';
import { exportToVaultFile } from './specs/export';
import type { SpecsFolder } from './specs/folder';
import type { SpecSession } from './specs/session';
import { createSpec, listSpecs, readNote, unreadableText } from './specs/store';

export class SpecDesk {
  #titles = new Map<string, string>();
  /** La nota activa de la que ya se ha avisado: Hebra repite el aviso de cambio sin que la nota cambie. */
  #warnedId: string | null = null;

  constructor(
    private readonly api: HebraPluginApi,
    readonly session: SpecSession,
    private readonly folder: SpecsFolder
  ) {}

  /** Un turno atado a `specId` y al proyecto de la nota abierta en este momento. */
  startTurn(specId: string | null): Turn {
    const { api, session, folder } = this;
    const noteFolderId = this.#openNoteFolderId();
    return { api, session, specId, resolveFolder: () => folder.resolve(noteFolderId) };
  }

  /**
   * La nota abierta pasa a ser la spec activa si está en una carpeta de especificaciones. Con
   * cualquier otra se mantiene la última, para no perder el hilo del chat.
   *
   * Devuelve lo que la persona tiene que saber si la que acaba de abrir no se puede usar, una
   * sola vez mientras siga siendo la nota activa.
   */
  async followOpenNote(): Promise<string | null> {
    const note = this.api.workspace.activeNote();
    if (note?.id !== this.#warnedId) this.#warnedId = null;
    if (!note || !(await this.folder.isSpecs(note.folderId))) return null;
    if (this.api.workspace.activeNote()?.id !== note.id) return null;
    this.session.activeId = note.id;
    const read = await readNote(this.api, note.id);
    if (read.kind !== 'locked' || this.#warnedId === note.id) return null;
    this.#warnedId = note.id;
    return unreadableText(read);
  }

  /** Las specs del proyecto de la nota abierta, con la activa siempre entre ellas. */
  async list(): Promise<Pick<PluginNoteListItem, 'id' | 'title' | 'locked'>[]> {
    const { activeId } = this.session;
    const active = activeId ? await this.api.vault.noteRead(activeId) : null;
    if (!active) this.session.activeId = null;
    const folderId = (await this.folder.find(this.#openNoteFolderId())) ?? active?.folderId ?? null;
    const inFolder = folderId === null ? [] : await listSpecs(this.api, folderId);
    const specs = !active || inFolder.some(({ id }) => id === active.id) ? inFolder : [active, ...inFolder];
    this.#titles = new Map(specs.map(({ id, title }) => [id, title]));
    return specs;
  }

  /** El título de una spec de la última lista. */
  titleOf(specId: string | null): string | undefined {
    return specId === null ? undefined : this.#titles.get(specId);
  }

  /** Crea una spec en blanco y la abre en el editor; `false` si la persona no elige carpeta. */
  async createBlank(): Promise<boolean> {
    const folderId = await this.folder.resolve(this.#openNoteFolderId());
    if (folderId === null) return false;
    const title = `Nueva spec ${new Date().toLocaleDateString('es-ES')}`;
    this.open((await createSpec(this.api, this.session, folderId, title)).id);
    return true;
  }

  open(specId: string): void {
    this.session.activeId = specId;
    this.api.workspace.openNote(specId);
  }

  /** Exporta entera la spec activa y devuelve el nombre del fichero. */
  async exportActive(): Promise<string> {
    const { activeId } = this.session;
    if (!activeId) throw new Error('No hay spec activa que exportar.');
    const read = await readNote(this.api, activeId);
    if (read.kind !== 'ok') throw new Error(unreadableText(read));
    return exportToVaultFile(this.api, read.note, 'completa');
  }

  #openNoteFolderId(): string | null {
    return this.api.workspace.activeNote()?.folderId ?? null;
  }
}
