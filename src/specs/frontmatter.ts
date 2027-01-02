/** Frontmatter YAML de las specs: escribirlo bien escapado y combinarlo con el que ya hay. */
import { frontmatterEnd } from './sections';

export type FrontmatterValues = Readonly<Record<string, string>>;

/** Un valor entre comillas dobles (JSON es YAML válido): «Pagos: v2» sin ellas no se puede leer. */
function propertyLines(values: FrontmatterValues): string[] {
  return Object.entries(values).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
}

export function frontmatter(values: FrontmatterValues): string {
  return ['---', ...propertyLines(values), '---'].join('\n');
}

/** Las líneas de `lines` que no son de una clave de `values`, con sus continuaciones. */
function linesOfOtherKeys(lines: readonly string[], values: FrontmatterValues): string[] {
  let keep = true;
  return lines.filter((line) => {
    const key = /^([^\s#:][^:]*):/.exec(line)?.[1].trim();
    if (key !== undefined) keep = !(key in values);
    return keep;
  });
}

/** `body` con `values` en su único frontmatter; conserva las demás propiedades de la persona. */
export function withFrontmatter(body: string, values: FrontmatterValues): string {
  const lines = body.split('\n');
  const end = frontmatterEnd(lines);
  const own = linesOfOtherKeys(lines.slice(1, Math.max(1, end - 1)), values);
  const content = lines.slice(end).join('\n').trimStart();
  return ['---', ...propertyLines(values), ...own, '---', '', content].join('\n');
}
