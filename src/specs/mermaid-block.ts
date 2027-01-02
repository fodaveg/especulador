/** Bloques ` ```mermaid ` dentro de una sección de la spec. */
import { appendBlock, editSection, fencedBlocks, type SectionEdit } from './sections';

const blockOf = (code: string): string => `\`\`\`mermaid\n${code.trim()}\n\`\`\``;

/** Añade un diagrama al final de la sección. */
export function appendMermaidBlock(body: string, section: string, code: string): SectionEdit {
  return editSection(body, section, (current) => appendBlock(current, blockOf(code), '\n\n'));
}

/** Sustituye el primer diagrama de la sección; si no hay ninguno, lo añade. */
export function replaceMermaidBlock(body: string, section: string, code: string): SectionEdit {
  return editSection(body, section, (current) => {
    const lines = current.split('\n');
    const previous = fencedBlocks(lines).find(({ language }) => language === 'mermaid');
    if (!previous) return appendBlock(current, blockOf(code), '\n\n');
    return [...lines.slice(0, previous.start), blockOf(code), ...lines.slice(previous.end + 1)].join('\n');
  });
}
