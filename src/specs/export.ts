/**
 * Exportación manual a Markdown (specs/06): la spec completa o una sección, a un `.md` con un
 * solo frontmatter. Los diagramas van como código, que es como viven en la nota.
 *
 * El fichero se guarda en la carpeta de la propia spec, en los archivos de Hebra.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { frontmatter, withFrontmatter, type FrontmatterValues } from './frontmatter';
import { extractSection } from './sections';
import type { ReadableNote } from './session';

type ExportableNote = Pick<ReadableNote, 'id' | 'title' | 'body' | 'folderId'>;

/** La sección que exporta cada alcance; `null`, la spec entera. */
const SECTION_OF_SCOPE = { completa: null, producto: 'Producto', tecnica: 'Técnico' } as const;

export type ExportScope = keyof typeof SECTION_OF_SCOPE;
export const EXPORT_SCOPES = Object.keys(SECTION_OF_SCOPE) as ExportScope[];

export const isExportScope = (value: unknown): value is ExportScope =>
  typeof value === 'string' && Object.hasOwn(SECTION_OF_SCOPE, value);

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'spec' : slug;
}

export function buildExportMarkdown(note: ExportableNote, scope: ExportScope): string {
  const title = note.title || 'Spec sin título';
  const origin: FrontmatterValues = {
    capability: slugify(title),
    state: 'vigente',
    exported: new Date().toISOString().slice(0, 10),
    source: `hebra://note/${note.id}`
  };
  const section = SECTION_OF_SCOPE[scope];
  if (section === null) return withFrontmatter(note.body, { title, type: 'spec', ...origin });

  const content = extractSection(note.body, section);
  if (content === null) throw new Error(`La spec no tiene sección «${section}».`);
  const heading = `${title}: ${section}`;
  const values = { title: heading, type: 'spec-section', section, ...origin };
  return `${frontmatter(values)}\n\n# ${heading}\n\n${content}\n`;
}

export function exportFileName(note: Pick<ExportableNote, 'title'>, scope: ExportScope): string {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const suffix = SECTION_OF_SCOPE[scope] === null ? '' : `-${scope}`;
  return `${slugify(note.title)}${suffix}-${stamp}.md`;
}

/** Guarda el Markdown junto a la spec y devuelve el nombre del fichero. */
export async function exportToVaultFile(
  api: HebraPluginApi,
  note: ExportableNote,
  scope: ExportScope
): Promise<string> {
  const bytes = new TextEncoder().encode(buildExportMarkdown(note, scope));
  const blob = await api.vault.blobPut(bytes, { mime: 'text/markdown' });
  const name = exportFileName(note, scope);
  await api.vault.fileCreate(note.folderId, name, blob.sha256);
  return name;
}
