/**
 * Barra de la spec activa: qué spec es, «nueva spec» y «exportar». La spec no se pinta aquí:
 * es una nota normal de Hebra, abierta en el editor.
 */
import type { PluginNoteListItem } from 'hebra-plugin-api/v2';
import { titleOrUntitled } from '../specs/store';
import { button, element, icon, listen, type IconName } from './dom';

export interface ToolbarHandlers {
  onSelect(specId: string): void;
  onCreate(): void;
  onExport(): void;
  onRestart(): void;
}

function iconButton(doc: Document, label: string, name: IconName, onClick: () => void): HTMLButtonElement {
  const el = button(doc, 'esp-toolbar-button', onClick, icon(doc, name));
  el.title = label;
  el.setAttribute('aria-label', label);
  return el;
}

export class SpecToolbar {
  readonly root: HTMLElement;
  readonly #select: HTMLSelectElement;
  readonly #restart: HTMLButtonElement;

  constructor(doc: Document, handlers: ToolbarHandlers) {
    this.#select = element(doc, 'select', 'esp-select');
    this.#select.setAttribute('aria-label', 'Spec activa');
    listen(this.#select, 'change', () => {
      if (this.#select.value) handlers.onSelect(this.#select.value);
    });
    this.#restart = iconButton(doc, 'Conversación nueva', 'messageSquarePlus', handlers.onRestart);
    // Juntos, para que en una columna estrecha bajen los tres y no uno suelto.
    const actions = element(
      doc,
      'div',
      'esp-toolbar-actions',
      iconButton(doc, 'Nueva spec', 'plus', handlers.onCreate),
      iconButton(doc, 'Exportar la spec activa a Markdown', 'arrowDownToLine', handlers.onExport),
      this.#restart
    );
    this.root = element(doc, 'div', 'esp-toolbar', this.#select, actions);
  }

  /** Con un turno en marcha no se puede empezar otra conversación. */
  setBusy(busy: boolean): void {
    this.#restart.disabled = busy;
  }

  /** Enseña `specs` con `activeId` elegida. Sin ninguna activa no elige por la persona. */
  show(specs: readonly Pick<PluginNoteListItem, 'id' | 'title' | 'locked'>[], activeId: string | null): void {
    const placeholder = { id: '', title: specs.length === 0 ? '(sin specs)' : 'Elige una spec', locked: false };
    const entries = activeId === null ? [placeholder, ...specs] : specs;
    this.#select.replaceChildren(
      ...entries.map(({ id, title, locked }) => {
        const label = locked ? `${titleOrUntitled(title)} (no disponible)` : titleOrUntitled(title);
        const option = element(this.#select.ownerDocument, 'option', '', label);
        option.value = id;
        return option;
      })
    );
    this.#select.value = activeId ?? '';
    this.#select.disabled = specs.length === 0;
  }
}
