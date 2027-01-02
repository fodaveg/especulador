/** Lo que propone el chat y la persona no ha confirmado, marcado línea a línea dentro de una sección. */
import { insertBeforeSubsections, oneLine, unpunctuated } from './sections';

const MARK = 'Propuesta sin confirmar:';

const BOLD = /\*\*(.+?)\*\*/g;
const BULLET = /^(?:[-*+]|\d+[.)])\s+/;
/** La marca del código o la que el modelo haya puesto por su cuenta. */
const ANY_MARK = /^propuesta(?: sin confirmar)?:\s*/i;

/** Lo que dice una línea, sin viñeta o número, negrita, marca ni punto final. */
const plainLine = (line: string): string =>
  unpunctuated(oneLine(line).replace(BOLD, '$1').replace(BULLET, '').replace(ANY_MARK, ''));

/**
 * `content` con las propuestas que aún no están en él, cada una con su marca. Las que están sin
 * marca se dan por confirmadas: no se vuelven a proponer.
 */
export function withProposals(content: string, proposals: readonly string[]): string {
  const present = new Set(content.split('\n').map(plainLine));
  const missing = [...new Set(proposals.map(plainLine))].filter((text) => text !== '' && !present.has(text));
  if (missing.length === 0) return content;
  return insertBeforeSubsections(content, missing.map((text) => `- ${MARK} ${text}`).join('\n'));
}
