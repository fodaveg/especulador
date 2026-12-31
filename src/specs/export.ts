/**
 * Exportación manual a Markdown (ESP-7). La persona exporta la spec completa o una
 * sección a un fichero `.md` con frontmatter (título, capacidad/sección, estado,
 * fecha y nota de origen). Los diagramas van como código Mermaid (ya viven en el
 * cuerpo; no se toca nada). Sin sync automática: exportar es un acto manual.
 *
 * El fichero se guarda en los archivos de Hebra con `blobPut` + `fileCreate`
 * (capability `vault.write`); el SHA-256 lo calcula el host en `blobPut`.
 */
import type { HebraPluginApi, PluginNote } from 'hebra-plugin-api/v2';
import { ensureSpecsFolder, extractSection } from './store';

export type ExportScope = 'completa' | 'producto' | 'tecnica';

const SECTION_OF_SCOPE: Record<Exclude<ExportScope, 'completa'>, string> = {
  producto: 'Producto',
  tecnica: 'Técnico'
};

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug === '' ? 'spec' : slug;
}

export function buildExportMarkdown(note: PluginNote, scope: ExportScope): string {
  const title = note.title || 'Spec sin título';
  const fecha = new Date().toISOString().slice(0, 10);
  const body = note.body ?? '';
  if (scope === 'completa') {
    return [
      '---',
      `title: ${title}`,
      'type: spec',
      'state: vigente',
      `exported: ${fecha}`,
      `source: hebra://note/${note.id}`,
      '---',
      '',
      body
    ].join('\n');
  }
  const section = SECTION_OF_SCOPE[scope];
  const content = extractSection(body, section);
  if (content == null) {
    throw new Error(`La spec no tiene sección «${section}».`);
  }
  return [
    '---',
    `title: ${title} — ${section}`,
    'type: spec-section',
    `section: ${section}`,
    'state: vigente',
    `exported: ${fecha}`,
    `source: hebra://note/${note.id}`,
    '---',
    '',
    `# ${title} — ${section}`,
    '',
    content,
    ''
  ].join('\n');
}

export function exportFileName(note: PluginNote, scope: ExportScope): string {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const suffix = scope === 'completa' ? '' : `-${scope}`;
  return `${slugify(note.title)}${suffix}-${stamp}.md`;
}

/** Guarda el Markdown como fichero en los archivos de Hebra y devuelve su nombre. */
export async function exportToVaultFile(
  api: HebraPluginApi,
  note: PluginNote,
  scope: ExportScope
): Promise<string> {
  const markdown = buildExportMarkdown(note, scope);
  const bytes = new TextEncoder().encode(markdown);
  const put = await api.vault.blobPut(bytes, { mime: 'text/markdown' });
  const folder = await ensureSpecsFolder(api);
  const name = exportFileName(note, scope);
  await api.vault.fileCreate(folder.id, name, put.sha256);
  return name;
}
