/**
 * Barra de la spec activa para la columna del chat (ESP-10).
 *
 * La spec YA NO se renderiza dentro del plugin: es una nota normal de Hebra que se
 * abre en el editor (workspace.openNote) y que Hebra repinta sola cuando el chat la
 * escribe (reloadIfIdle). Aquí solo queda el selector de spec activa y las acciones
 * «nueva spec» y «exportar».
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { listSpecs, type SpecSession } from '../specs/store';

export interface SpecToolbarRefs {
  readonly root: HTMLElement;
  readonly select: HTMLSelectElement;
  readonly newButton: HTMLButtonElement;
  readonly exportButton: HTMLButtonElement;
}

export function buildSpecToolbar(doc: Document): SpecToolbarRefs {
  const root = doc.createElement('div');
  root.className = 'esp-toolbar';

  const select = doc.createElement('select');
  select.className = 'esp-toolbar-select';
  select.setAttribute('aria-label', 'Spec activa');

  const newButton = doc.createElement('button');
  newButton.type = 'button';
  newButton.className = 'esp-toolbar-button';
  newButton.textContent = '+';
  newButton.title = 'Nueva spec';
  newButton.setAttribute('aria-label', 'Nueva spec');

  const exportButton = doc.createElement('button');
  exportButton.type = 'button';
  exportButton.className = 'esp-toolbar-button';
  exportButton.textContent = '↓';
  exportButton.title = 'Exportar la spec activa a Markdown';
  exportButton.setAttribute('aria-label', 'Exportar la spec activa a Markdown');

  root.append(select, newButton, exportButton);
  return { root, select, newButton, exportButton };
}

export async function refreshSpecList(
  api: HebraPluginApi,
  refs: SpecToolbarRefs,
  session: SpecSession
): Promise<void> {
  const specs = await listSpecs(api);
  refs.select.replaceChildren();
  if (specs.length === 0) {
    const option = refs.select.ownerDocument.createElement('option');
    option.value = '';
    option.textContent = '(sin specs)';
    refs.select.append(option);
    refs.select.disabled = true;
    return;
  }
  refs.select.disabled = false;
  for (const spec of specs) {
    const option = refs.select.ownerDocument.createElement('option');
    option.value = spec.id;
    option.textContent = spec.title || '(sin título)';
    refs.select.append(option);
  }
  const active =
    session.activeId && specs.some((s) => s.id === session.activeId)
      ? session.activeId
      : specs[0].id;
  session.activeId = active;
  refs.select.value = active;
}
