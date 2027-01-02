/**
 * Secciones de una nota Markdown: localizarlas, leerlas y cambiarlas sin tocar el resto.
 *
 * Un único recorrido (`headingsOf`) decide qué es un encabezado, con `#` o subrayado (Setext), y
 * no toma por tal ni el frontmatter ni nada de dentro de un bloque de código.
 */

/** Un bloque de código con vallas: líneas de apertura y de cierre, las dos incluidas. */
export interface FencedBlock {
  readonly start: number;
  readonly end: number;
  /** Lo que sigue a la valla de apertura (`mermaid`, `sh`…), en minúsculas. */
  readonly language: string;
}

interface Heading {
  /** La primera de sus líneas y cuántas ocupa: una con `#`, dos o más si va subrayado. */
  readonly line: number;
  readonly height: number;
  readonly level: number;
  /** El texto tal cual, para volver a escribirlo, y en minúsculas, para compararlo. */
  readonly text: string;
  readonly title: string;
}

/** Líneas `[start, end)`; de `start` a `contentStart` va el encabezado. */
interface SectionRange {
  readonly start: number;
  readonly contentStart: number;
  readonly end: number;
  readonly level: number;
}

export interface SectionEdit {
  readonly body: string;
  /** `false` si la sección no existía y se ha añadido al final. */
  readonly found: boolean;
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*\r?$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)\r?$/;
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*\r?$/;
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*\r?$/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:\s|$)/;
const QUOTE_OR_TABLE = /^ {0,3}[>|]/;
const INDENTED_CODE = /^(?: {4}|\t)/;
/** Negrita de verdad: los `**` pegados a letras o números (`2**8`) son parte del texto. */
const BOLD = /(?<![\p{L}\p{N}])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\p{L}\p{N}])/gu;

const titleKey = (title: string): string => title.trim().toLowerCase();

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

const headingOf = (line: number, height: number, level: number, text: string): Heading => ({
  line,
  height,
  level,
  text,
  title: titleKey(text)
});

/** Si tras `line` empieza un párrafo nuevo. */
const endsParagraph = (line: string): boolean =>
  line.trim() === '' || HEADING.test(line) || UNDERLINE.test(line) || THEMATIC_BREAK.test(line);

/** Un párrafo con sangría detrás de un elemento de lista sigue siendo parte de él. */
function insideList(lines: readonly string[], start: number): boolean {
  if (!/^[ \t]/.test(lines[start])) return false;
  const owner = lines.slice(0, start).reverse().find((line) => /^\S/.test(line));
  return owner !== undefined && LIST_ITEM.test(owner);
}

/**
 * El encabezado Setext que cierra la línea `underline`: el párrafo que tiene justo encima. No lo es
 * lo que hay sobre un separador, ni una cita, una tabla, un elemento de lista o código sangrado.
 */
function setextHeading(
  lines: readonly string[],
  underline: number,
  isBoundary: (line: number) => boolean
): Heading | null {
  const marker = UNDERLINE.exec(lines[underline])?.[1];
  if (!marker) return null;
  let start = underline;
  while (!isBoundary(start - 1)) start--;
  const paragraph = lines.slice(start, underline);
  const isText =
    paragraph.length > 0 &&
    !paragraph.some((line) => LIST_ITEM.test(line) || QUOTE_OR_TABLE.test(line)) &&
    !INDENTED_CODE.test(paragraph[0]) &&
    !insideList(lines, start);
  if (!isText) return null;
  const text = paragraph.map((line) => line.trim()).join(' ');
  return headingOf(start, paragraph.length + 1, marker[0] === '=' ? 1 : 2, text);
}

/** Los encabezados de `lines` a partir de `firstLine`: por defecto, la que sigue al frontmatter. */
function headingsOf(lines: readonly string[], firstLine = frontmatterEnd(lines)): Heading[] {
  const blocks = fencedBlocks(lines.slice(firstLine)).map(({ start, end }) => ({
    start: start + firstLine,
    end: end + firstLine
  }));
  const inCode = (line: number): boolean => blocks.some(({ start, end }) => line >= start && line <= end);
  const isBoundary = (line: number): boolean => line < firstLine || inCode(line) || endsParagraph(lines[line]);
  return lines.flatMap((text, line) => {
    if (line < firstLine || inCode(line)) return [];
    const match = HEADING.exec(text);
    if (match) return [headingOf(line, 1, match[1].length, match[2].trim())];
    return setextHeading(lines, line, isBoundary) ?? [];
  });
}

/** Las secciones con ese título, en el orden de la nota; una puede estar dentro de otra. */
function findSections(lines: readonly string[], section: string): SectionRange[] {
  const headings = headingsOf(lines);
  const wanted = titleKey(section);
  return headings.flatMap(({ line, height, level, title }, index) => {
    if (title !== wanted) return [];
    const next = headings.slice(index + 1).find((heading) => heading.level <= level);
    return [{ start: line, contentStart: line + height, end: next?.line ?? lines.length, level }];
  });
}

/** Quita las líneas vacías de los extremos sin tocar la sangría de la primera con texto. */
const trimBlankLines = (text: string): string => text.replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd();

/** El texto de cada sección con ese título, sin su encabezado. */
export function extractSections(body: string, section: string): string[] {
  const lines = body.split('\n');
  return findSections(lines, section).map(({ contentStart, end }) =>
    trimBlankLines(lines.slice(contentStart, end).join('\n'))
  );
}

/** El texto de la primera sección con ese título, sin su encabezado; `null` si no existe. */
export const extractSection = (body: string, section: string): string | null =>
  extractSections(body, section)[0] ?? null;

/**
 * `content` con sus encabezados por debajo de `level`. Uno de ese nivel o superior partiría la
 * sección: lo que le sigue quedaría fuera y la próxima reescritura lo dejaría repetido.
 */
function nestedUnder(level: number, content: string): string {
  const lines = content.split('\n');
  const headings = headingsOf(lines, 0);
  const shift = level + 1 - Math.min(...headings.map((heading) => heading.level));
  if (shift <= 0) return content;
  // De abajo arriba: un encabezado subrayado pasa a ocupar una línea y movería los de después.
  for (const { line, height, level, text } of headings.reverse()) {
    const marks = '#'.repeat(Math.min(6, level + shift));
    lines.splice(line, height, height === 1 ? lines[line].replace(/#{1,6}/, marks) : `${marks} ${text}`);
  }
  return lines.join('\n');
}

/** `content` sin el encabezado de su propia sección, si empieza por él. */
export function withoutOwnHeading(section: string, content: string): string {
  const lines = trimBlankLines(content).split('\n');
  const first = headingsOf(lines, 0).at(0);
  if (first?.line !== 0 || first.title !== titleKey(section)) return content;
  return trimBlankLines(lines.slice(first.height).join('\n'));
}

/** El nivel de las secciones que se añaden a una spec. */
const NEW_SECTION_LEVEL = 2;

/** Sustituye el contenido de una sección, o la añade al final si no existe. */
export function replaceSection(body: string, section: string, content: string): SectionEdit {
  const lines = body.split('\n');
  const range = findSections(lines, section).at(0);
  const level = range?.level ?? NEW_SECTION_LEVEL;
  const text = nestedUnder(level, trimBlankLines(content));
  if (!range) {
    const heading = `${'#'.repeat(level)} ${section.trim()}`;
    return { body: `${body.trimEnd()}\n\n${heading}\n\n${text}\n`, found: false };
  }
  const edited = [...lines.slice(0, range.contentStart), '', text, '', ...lines.slice(range.end)];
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

/** Añade `block` a un contenido antes de su primer subapartado: detrás, quedaría dentro del último. */
export function insertBeforeSubsections(content: string, block: string): string {
  const lines = content.split('\n');
  const first = headingsOf(lines, 0).at(0)?.line ?? lines.length;
  const intro = trimBlankLines(lines.slice(0, first).join('\n'));
  return appendBlock(appendBlock(intro, block, '\n\n'), lines.slice(first).join('\n'), '\n\n').trimEnd();
}

export const oneLine = (text: string): string => text.trim().replace(/\s+/g, ' ');

export const unpunctuated = (text: string): string => text.replace(/[.\s]+$/, '');

export const withoutBold = (text: string): string => text.replace(BOLD, '$1');
