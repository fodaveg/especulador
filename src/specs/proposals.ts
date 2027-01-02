/** Lo que propone el chat y la persona no ha confirmado, marcado línea a línea dentro de una sección. */
import { insertBeforeSubsections, oneLine, unpunctuated } from './sections';

const MARK = 'Propuesta sin confirmar:';

/** Negrita de verdad: los `**` pegados a letras o números (`2**8`) son parte del texto. */
const BOLD = /(?<![\p{L}\p{N}])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\p{L}\p{N}])/gu;
/** Con una o dos cifras: «2027. Se abre la reserva» empieza por un año, no es una numeración. */
const BULLET = /^(?:[-*+]|\d{1,2}[.)])\s+/;
const CHECKBOX = /^\[[ xX]\]\s*/;
/** La marca del código o la que el modelo haya puesto por su cuenta, sola o en negrita. */
const ANY_MARK = /^(\*\*)?propuesta(?: sin confirmar)?(\*\*:|:\*\*|:)\s*/i;

const withoutBullet = (line: string): string => oneLine(line).replace(BULLET, '');

/** Si la negrita envuelve también lo propuesto, su apertura se queda. */
const withoutMark = (text: string): string =>
  text.replace(ANY_MARK, (_mark, bold: string | undefined, end: string) => (bold && end === ':' ? bold : ''));

/** Lo que se guarda de una propuesta: sin viñeta o número ni marca. */
const savedText = (line: string): string => withoutMark(withoutBullet(line));

/** Por lo que se comparan dos líneas: además, sin negrita, casilla, punto final ni mayúsculas. */
const comparisonKey = (line: string): string =>
  unpunctuated(
    withoutMark(withoutBullet(oneLine(line).replace(BOLD, '$1')).replace(CHECKBOX, '')).replace(CHECKBOX, '')
  ).toLowerCase();

const isMarked = (line: string): boolean => ANY_MARK.test(withoutBullet(line).replace(CHECKBOX, ''));

/** `lines` sin las propuestas marcadas que ya están también confirmadas, sin marca. */
function withoutSuperseded(lines: readonly string[]): string[] {
  const confirmed = new Set(lines.filter((line) => !isMarked(line)).map(comparisonKey));
  return lines.filter((line) => !isMarked(line) || !confirmed.has(comparisonKey(line)));
}

/**
 * `content` con las propuestas que aún no están en él, cada una con su marca. Las que están sin
 * marca se dan por confirmadas: no se vuelven a proponer ni se quedan repetidas con ella.
 */
export function withProposals(content: string, proposals: readonly string[]): string {
  const lines = withoutSuperseded(content.split('\n'));
  const taken = new Set(lines.map(comparisonKey));
  const missing: string[] = [];
  for (const proposal of proposals) {
    const key = comparisonKey(proposal);
    if (key === '' || taken.has(key)) continue;
    taken.add(key);
    missing.push(`- ${MARK} ${savedText(proposal)}`);
  }
  const kept = lines.join('\n');
  return missing.length === 0 ? kept : insertBeforeSubsections(kept, missing.join('\n'));
}
