/**
 * El Markdown de un mensaje del modelo como nodos del DOM. `marked` solo trocea: aquí se pinta, y
 * el texto entra siempre como texto. El modelo lee notas de terceros, así que no hay HTML, ni
 * imágenes, ni enlaces pulsables, ni nada que se cargue de fuera: lo que no se sabe pintar sale
 * tal como vino.
 */
import { Lexer, Tokenizer, type Token, type Tokens } from 'marked';
import { element, scrollablePre } from './dom';

interface Kinds {
  blockquote: Tokens.Blockquote;
  br: Tokens.Br;
  code: Tokens.Code;
  codespan: Tokens.Codespan;
  del: Tokens.Del;
  em: Tokens.Em;
  escape: Tokens.Escape;
  heading: Tokens.Heading;
  hr: Tokens.Hr;
  html: Tokens.HTML | Tokens.Tag;
  link: Tokens.Link;
  list: Tokens.List;
  paragraph: Tokens.Paragraph;
  space: Tokens.Space;
  strong: Tokens.Strong;
  table: Tokens.Table;
  text: Tokens.Text;
}

type Painted = (Node | string)[];
type Painters = { [Kind in keyof Kinds]: (token: Kinds[Kind], doc: Document) => Painted };

/**
 * Las definiciones de enlace (`[a]: dirección`) son texto como otro cualquiera: como definiciones,
 * `marked` descarta las repetidas y ese texto no se vería.
 */
class DefinitionsAsText extends Tokenizer {
  override def(): undefined {
    return undefined;
  }
}

/** El texto tal como vino, con sus saltos de línea. */
const raw = (doc: Document, source: string): HTMLElement => element(doc, 'p', 'esp-md-raw', source.trimEnd());

function paint(tokens: readonly Token[], doc: Document): Painted {
  return tokens.flatMap((token) => {
    const painter = PAINTERS[token.type as keyof Kinds] as ((token: Token, doc: Document) => Painted) | undefined;
    return painter ? painter(token, doc) : [token.raw];
  });
}

function wrap<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, tokens: readonly Token[], doc: Document): Painted {
  return [element(doc, tag, '', ...paint(tokens, doc))];
}

function listItem(item: Tokens.ListItem, loose: boolean, doc: Document): HTMLElement {
  // En una lista espaciada, cada bloque de texto es un párrafo.
  const tokens = loose ? item.tokens.map((token) => (token.type === 'text' ? { ...token, type: 'paragraph' } : token)) : item.tokens;
  const el = element(doc, 'li', item.task ? 'esp-md-task' : '', ...paint(tokens as Token[], doc));
  if (item.task) {
    // Dentro del primer párrafo: delante de él, la casilla se quedaría sola en su línea.
    const first = el.firstChild;
    const line = first?.nodeName === 'P' ? (first as HTMLElement) : el;
    line.prepend(item.checked ? '☑ ' : '☐ ');
  }
  return el;
}

/** El texto del enlace y su dirección, los dos como texto. */
function link({ href, text, tokens }: Tokens.Link, doc: Document): Painted {
  const bare = !href || [text, `http://${text}`, `mailto:${text}`].includes(href);
  return bare ? paint(tokens, doc) : [...paint(tokens, doc), ` (${href})`];
}

const PAINTERS: Painters = {
  blockquote: ({ tokens }, doc) => wrap('blockquote', tokens, doc),
  br: (_token, doc) => [doc.createElement('br')],
  code: ({ text }, doc) => [scrollablePre(doc, 'esp-md-pre', 'Código', text)],
  codespan: ({ text }, doc) => [element(doc, 'code', '', text)],
  del: ({ tokens }, doc) => wrap('del', tokens, doc),
  em: ({ tokens }, doc) => wrap('em', tokens, doc),
  escape: ({ text }) => [text],
  // Por debajo de los títulos de Hebra: el primer nivel de un mensaje es un h3.
  heading: ({ depth, tokens }, doc) => wrap(`h${Math.min(depth + 2, 6)}` as 'h3', tokens, doc),
  hr: (_token, doc) => [doc.createElement('hr')],
  html: ({ block, raw: source }, doc) => [block ? raw(doc, source) : source],
  link,
  list: ({ ordered, start, loose, items }, doc) => {
    const list = element(doc, ordered ? 'ol' : 'ul', '', ...items.map((item) => listItem(item, loose, doc)));
    if (ordered && start !== 1) list.setAttribute('start', String(start));
    return [list];
  },
  paragraph: ({ tokens }, doc) => wrap('p', tokens, doc),
  space: () => [],
  strong: ({ tokens }, doc) => wrap('strong', tokens, doc),
  table: ({ raw: source }, doc) => [scrollablePre(doc, 'esp-md-pre', 'Tabla', source.trimEnd())],
  text: ({ text, tokens }, doc) => (tokens ? paint(tokens, doc) : [text])
};

/** Los nodos de `source`. Si anida tanto que agota la pila, el texto sin formato. */
export function renderMarkdown(doc: Document, source: string): Painted {
  try {
    // `breaks`: un salto de línea del modelo se ve como tal.
    return paint(Lexer.lex(source, { gfm: true, breaks: true, tokenizer: new DefinitionsAsText() }), doc);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return [raw(doc, source)];
  }
}

/** Una caja con `source` pintado. */
export function markdownBlock(doc: Document, className: string, source: string): HTMLDivElement {
  return element(doc, 'div', `${className} esp-md`, ...renderMarkdown(doc, source));
}
