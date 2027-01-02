/** Lo que propone el chat y la persona no ha confirmado, marcado línea a línea dentro de una sección. */
import { appendBlock, oneLine } from './sections';

const MARK = 'Propuesta sin confirmar:';

/** La marca que el modelo haya puesto por su cuenta. */
const OWN_MARK = /^propuesta(?: sin confirmar)?:\s*/i;

/** `content` con las propuestas detrás, cada una con su marca; la que ya está en `content` no se repite. */
export function withProposals(content: string, proposals: readonly string[]): string {
  const lines = proposals
    .map((proposal) => `- ${MARK} ${oneLine(proposal).replace(OWN_MARK, '')}`)
    .filter((line) => !content.includes(line));
  return lines.length === 0 ? content : appendBlock(content.trimEnd(), lines.join('\n'), '\n\n');
}
