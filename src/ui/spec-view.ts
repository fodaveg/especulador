/**
 * Vista de la spec (ESP-4): selector de specs de la carpeta `especificaciones` y
 * render MINIMO y seguro de Markdown (solo lectura; sin HTML entrante: todo con
 * textContent). Los bloques Mermaid se muestran como texto hasta ESP-6.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { listSpecs, readSpec, type SpecSession } from '../specs/store';

export interface SpecViewRefs {
  readonly root: HTMLElement;
  readonly select: HTMLSelectElement;
  readonly newButton: HTMLButtonElement;
  readonly exportButton: HTMLButtonElement;
  readonly body: HTMLElement;
}

export function buildSpecView(doc: Document): SpecViewRefs {
  const root = doc.createElement('div');
  root.className = 'esp-spec-view';

  const toolbar = doc.createElement('div');
  toolbar.className = 'esp-spec-toolbar';
  const select = doc.createElement('select');
  select.className = 'esp-spec-select';
  select.setAttribute('aria-label', 'Spec activa');
  const newButton = doc.createElement('button');
  newButton.type = 'button';
  newButton.className = 'esp-button';
  newButton.textContent = 'Nueva spec';
  const exportButton = doc.createElement('button');
  exportButton.type = 'button';
  exportButton.className = 'esp-button';
  exportButton.textContent = 'Exportar .md';
  exportButton.setAttribute('aria-label', 'Exportar la spec activa a Markdown');
  toolbar.append(select, newButton, exportButton);

  const body = doc.createElement('div');
  body.className = 'esp-spec-body esp-markdown';

  root.append(toolbar, body);
  return { root, select, newButton, exportButton, body };
}

export async function refreshSpecList(
  api: HebraPluginApi,
  refs: SpecViewRefs,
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
  const active = session.activeId && specs.some((s) => s.id === session.activeId)
    ? session.activeId
    : specs[0].id;
  session.activeId = active;
  refs.select.value = active;
}

/** Render mínimo por bloques: encabezados, listas, código y párrafos. Seguro: textContent. */
export function renderMarkdownInto(el: HTMLElement, markdown: string): void {
  const doc = el.ownerDocument;
  el.replaceChildren();
  const lines = markdown.split('\n');
  let paragraph: string[] = [];
  let list: HTMLUListElement | null = null;
  let code: string[] | null = null;
  let codeLang = '';

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    const p = doc.createElement('p');
    p.textContent = paragraph.join(' ');
    el.append(p);
    paragraph = [];
  };
  const flushList = (): void => {
    if (!list) return;
    el.append(list);
    list = null;
  };
  const flushCode = (): void => {
    if (!code) return;
    const pre = doc.createElement('pre');
    pre.className = 'esp-code';
    const codeEl = doc.createElement('code');
    codeEl.textContent = code.join('\n');
    pre.append(codeEl);
    if (codeLang === 'mermaid') {
      const note = doc.createElement('p');
      note.className = 'esp-placeholder';
      note.textContent = 'Diagrama Mermaid (su render llega en ESP-6).';
      el.append(note);
    }
    el.append(pre);
    code = null;
    codeLang = '';
  };

  for (const line of lines) {
    const fence = /^```(\w*)/.exec(line);
    if (fence) {
      if (code) {
        flushCode();
      } else {
        flushParagraph();
        flushList();
        code = [];
        codeLang = fence[1];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const h = doc.createElement(`h${Math.min(heading[1].length + 1, 6)}`);
      h.textContent = heading[2];
      el.append(h);
      continue;
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (item) {
      flushParagraph();
      list ??= doc.createElement('ul');
      const li = doc.createElement('li');
      li.textContent = item[1];
      list.append(li);
      continue;
    }
    if (line.trim() === '') {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  flushParagraph();
  flushList();
  flushCode();
}

export async function renderActiveSpec(
  api: HebraPluginApi,
  refs: SpecViewRefs,
  session: SpecSession
): Promise<void> {
  if (!session.activeId) {
    refs.body.replaceChildren();
    const p = refs.body.ownerDocument.createElement('p');
    p.className = 'esp-placeholder';
    p.textContent = 'No hay spec activa. Crea una con «Nueva spec» o pide al chat que la cree.';
    refs.body.append(p);
    return;
  }
  const result = await readSpec(api, session, session.activeId);
  if (result.kind === 'ok') {
    renderMarkdownInto(refs.body, result.note.body ?? '');
    return;
  }
  refs.body.replaceChildren();
  const p = refs.body.ownerDocument.createElement('p');
  p.className = 'esp-placeholder';
  p.textContent =
    result.kind === 'locked'
      ? 'Esta spec está protegida (nota bloqueada) y no se puede mostrar ni editar.'
      : 'La spec activa ya no existe. Selecciona otra o crea una nueva.';
  refs.body.append(p);
}
