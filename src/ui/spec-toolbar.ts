/**
 * Barra de la spec activa para la columna del chat (ESP-10, pulido ESP-11).
 *
 * La spec YA NO se renderiza dentro del plugin: es una nota normal de Hebra que se
 * abre en el editor (workspace.openNote) y que Hebra repinta sola cuando el chat la
 * escribe (reloadIfIdle). Aquí solo queda el selector de spec activa y las acciones
 * «nueva spec» y «exportar».
 *
 * Iconos: SVG inline con los paths de Lucide (ISC), stroke currentColor y estados
 * por CSS (un solo SVG por icono, recoloreado por estado; nada de caracteres
 * Unicode como iconos).
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { listSpecs, type SpecSession } from '../specs/store';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Icono Lucide inline: paths con stroke currentColor, sin relleno. */
export function lucideIcon(doc: Document, paths: readonly string[]): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('esp-icon');
  for (const d of paths) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Lucide «plus». */
const PLUS = ['M5 12h14', 'M12 5v14'];
/** Lucide «arrow-down-to-line». */
const ARROW_DOWN_TO_LINE = ['M12 17V3', 'm6 11 6 6 6-6', 'M19 21H5'];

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
  newButton.title = 'Nueva spec';
  newButton.setAttribute('aria-label', 'Nueva spec');
  newButton.append(lucideIcon(doc, PLUS));

  const exportButton = doc.createElement('button');
  exportButton.type = 'button';
  exportButton.className = 'esp-toolbar-button';
  exportButton.title = 'Exportar la spec activa a Markdown';
  exportButton.setAttribute('aria-label', 'Exportar la spec activa a Markdown');
  exportButton.append(lucideIcon(doc, ARROW_DOWN_TO_LINE));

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
