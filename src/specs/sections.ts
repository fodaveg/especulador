/**
 * Secciones de una nota Markdown: localizarlas, leerlas y cambiarlas sin tocar el resto.
 *
 * Un único recorrido (`findSection`) decide dónde empieza y acaba cada sección, y no toma
 * por encabezado ni el frontmatter ni una línea `# …` dentro de un bloque de código.
 */

/** Un bloque de código con vallas: líneas de apertura y de cierre, las dos incluidas. */
export interface FencedBlock {
  readonly start: number;
  readonly end: number;
  /** Lo que sigue a la valla de apertura (`mermaid`, `sh`…), en minúsculas. */
  readonly language: string;
}

/** Líneas `[start, end)`; la línea `start` es el encabezado. */
interface SectionRange {
  readonly start: number;
  readonly end: number;
  readonly level: number;
}

export interface SectionEdit {
  readonly body: string;
  /** `false` si la sección no existía y se ha añadido al final. */
  readonly found: boolean;
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*\r?$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** Los bloques de código de `lines`. Uno sin cerrar llega hasta el final, como en CommonMark. */
export function fencedBlocks(lines: readonly string[]): FencedBlock[] {
  const blocks: FencedBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const opening = FENCE.exec(lines[index]);
    if (!opening || (opening[1][0] === '`' && opening[2].includes('`'))) {
      index++;
      continue;
    }
    const end = closingLine(lines, index + 1, opening[1]);
    blocks.push({ start: index, end, language: opening[2].trim().toLowerCase() });
    index = end + 1;
  }
  return blocks;
}

function closingLine(lines: readonly string[], from: number, marker: string): number {
  for (let index = from; index < lines.length; index++) {
    const fence = FENCE.exec(lines[index]);
    if (fence && fence[2].trim() === '' && fence[1].startsWith(marker)) return index;
  }
  return lines.length - 1;
}

/** La primera línea tras el frontmatter YAML; 0 si la nota no tiene. */
export function frontmatterEnd(lines: readonly string[]): number {
  if (lines[0]?.trimEnd() !== '---') return 0;
  const closing = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---');
  return closing === -1 ? 0 : closing + 1;
}

/** Los encabezados de `lines` a partir de `firstLine`: por defecto, la que sigue al frontmatter. */
function headingsOf(
  lines: readonly string[],
  firstLine = frontmatterEnd(lines)
): { line: number; level: number; title: string }[] {
  const blocks = fencedBlocks(lines.slice(firstLine)).map(({ start, end }) => ({
    start: start + firstLine,
    end: end + firstLine
  }));
  return lines.flatMap((text, line) => {
    if (line < firstLine || blocks.some(({ start, end }) => line >= start && line <= end)) return [];
    const match = HEADING.exec(text);
    return match ? [{ line, level: match[1].length, title: match[2].trim().toLowerCase() }] : [];
  });
}

function findSection(lines: readonly string[], section: string): SectionRange | null {
  const headings = headingsOf(lines);
  const wanted = section.trim().toLowerCase();
  const index = headings.findIndex(({ title }) => title === wanted);
  if (index === -1) return null;
  const heading = headings[index];
  const next = headings.slice(index + 1).find(({ level }) => level <= heading.level);
  return { start: heading.line, end: next?.line ?? lines.length, level: heading.level };
}

/** Quita las líneas vacías de los extremos sin tocar la sangría de la primera con texto. */
const trimBlankLines = (text: string): string => text.replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd();

/** El texto de una sección, sin su encabezado; `null` si no existe. */
export function extractSection(body: string, section: string): string | null {
  const lines = body.split('\n');
  const range = findSection(lines, section);
  return range ? trimBlankLines(lines.slice(range.start + 1, range.end).join('\n')) : null;
}

/**
 * `content` con sus encabezados por debajo de `level`. Uno de ese nivel o superior partiría la
 * sección: lo que le sigue quedaría fuera y la próxima reescritura lo dejaría repetido.
 */
function nestedUnder(level: number, content: string): string {
  const lines = content.split('\n');
  const headings = headingsOf(lines, 0);
  const shift = level + 1 - Math.min(...headings.map((heading) => heading.level));
  if (shift <= 0) return content;
  for (const heading of headings) {
    lines[heading.line] = lines[heading.line].replace(/#{1,6}/, '#'.repeat(Math.min(6, heading.level + shift)));
  }
  return lines.join('\n');
}

/** El nivel de las secciones que se añaden a una spec. */
const NEW_SECTION_LEVEL = 2;

/** Sustituye el contenido de una sección, o la añade al final si no existe. */
export function replaceSection(body: string, section: string, content: string): SectionEdit {
  const lines = body.split('\n');
  const range = findSection(lines, section);
  const level = range?.level ?? NEW_SECTION_LEVEL;
  const text = nestedUnder(level, trimBlankLines(content));
  if (!range) {
    const heading = `${'#'.repeat(level)} ${section.trim()}`;
    return { body: `${body.trimEnd()}\n\n${heading}\n\n${text}\n`, found: false };
  }
  const edited = [...lines.slice(0, range.start + 1), '', text, '', ...lines.slice(range.end)];
  return { body: edited.join('\n'), found: true };
}

/** Cambia una sección a partir de lo que ya dice (texto vacío si no existe). */
export function editSection(
  body: string,
  section: string,
  edit: (current: string) => string
): SectionEdit {
  return replaceSection(body, section, edit(extractSection(body, section) ?? ''));
}

/** Añade `block` detrás de `current`, con `separator` si ya había algo. */
export function appendBlock(current: string, block: string, separator: string): string {
  return current === '' ? block : `${current}${separator}${block}`;
}

export const oneLine = (text: string): string => text.trim().replace(/\s+/g, ' ');
