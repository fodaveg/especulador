/**
 * El Markdown de un mensaje del modelo como nodos del DOM. `marked` solo trocea: aquí se pinta, y
 * el texto entra siempre como texto. El modelo lee notas de terceros, así que no hay HTML, ni
 * imágenes, ni nada que se cargue de fuera: lo que no se sabe pintar sale tal como vino.
 */
import { Lexer, type Token, type Tokens } from 'marked';
import { element, inlineButton, scrollablePre } from './dom';

export type OpenLink = (url: string) => void;

interface Painting {
  readonly doc: Document;
  readonly openLink: OpenLink;
}

interface Kinds {
  blockquote: Tokens.Blockquote;
  br: Tokens.Br;
  code: Tokens.Code;
  codespan: Tokens.Codespan;
  def: Tokens.Def;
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
type Painters = { [Kind in keyof Kinds]: (token: Kinds[Kind], painting: Painting) => Painted };

/** Lo que abre Hebra, que además pide permiso: el resto de direcciones se quedan en texto. */
const WEB_URL = /^https?:\/\//i;

/** Lo que no tiene pintor propio, con sus saltos de línea. */
const raw = (doc: Document, source: string): HTMLElement => element(doc, 'p', 'esp-md-raw', source.trimEnd());

function paint(tokens: readonly Token[], painting: Painting): Painted {
  return tokens.flatMap((token) => {
    const painter = PAINTERS[token.type as keyof Kinds] as ((token: Token, painting: Painting) => Painted) | undefined;
    return painter ? painter(token, painting) : [token.raw];
  });
}

function wrap<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, tokens: readonly Token[], painting: Painting): Painted {
  return [element(painting.doc, tag, '', ...paint(tokens, painting))];
}

function listItem(item: Tokens.ListItem, loose: boolean, painting: Painting): HTMLElement {
  // En una lista espaciada, cada bloque de texto es un párrafo.
  const tokens = loose ? item.tokens.map((token) => (token.type === 'text' ? { ...token, type: 'paragraph' } : token)) : item.tokens;
  const mark = item.task ? [item.checked ? '☑ ' : '☐ '] : [];
  return element(painting.doc, 'li', item.task ? 'esp-md-task' : '', ...mark, ...paint(tokens as Token[], painting));
}

/** Un enlace enseña siempre su dirección; si es web, la dirección es el botón que la abre. */
function link({ href, text, raw: source, tokens }: Tokens.Link, painting: Painting): Painted {
  if (!WEB_URL.test(href)) return [source];
  const address = inlineButton(painting.doc, 'esp-link', () => painting.openLink(href), href);
  const bare = href === text || href === `http://${text}`;
  return bare ? [address] : [...paint(tokens, painting), ' (', address, ')'];
}

const PAINTERS: Painters = {
  blockquote: ({ tokens }, painting) => wrap('blockquote', tokens, painting),
  br: (_token, { doc }) => [doc.createElement('br')],
  code: ({ text }, { doc }) => [scrollablePre(doc, 'esp-md-pre', 'Código', text)],
  codespan: ({ text }, { doc }) => [element(doc, 'code', '', text)],
  def: ({ raw: source }, { doc }) => [raw(doc, source)],
  del: ({ tokens }, painting) => wrap('del', tokens, painting),
  em: ({ tokens }, painting) => wrap('em', tokens, painting),
  escape: ({ text }) => [text],
  // Por debajo de los títulos de Hebra: el primer nivel de un mensaje es un h3.
  heading: ({ depth, tokens }, painting) => wrap(`h${Math.min(depth + 2, 6)}` as 'h3', tokens, painting),
  hr: (_token, { doc }) => [doc.createElement('hr')],
  html: ({ block, raw: source }, { doc }) => [block ? raw(doc, source) : source],
  link,
  list: ({ ordered, start, loose, items }, painting) => {
    const list = element(painting.doc, ordered ? 'ol' : 'ul', '', ...items.map((item) => listItem(item, loose, painting)));
    if (ordered && start !== 1) list.setAttribute('start', String(start));
    return [list];
  },
  paragraph: ({ tokens }, painting) => wrap('p', tokens, painting),
  space: () => [],
  strong: ({ tokens }, painting) => wrap('strong', tokens, painting),
  table: ({ raw: source }, { doc }) => [scrollablePre(doc, 'esp-md-pre', 'Tabla', source.trimEnd())],
  text: ({ text, tokens }, painting) => (tokens ? paint(tokens, painting) : [text])
};

/** Los nodos de `source`. `openLink` es lo único que un enlace puede hacer, y solo al pulsarlo. */
export function renderMarkdown(doc: Document, source: string, openLink: OpenLink): Painted {
  // `breaks`: un salto de línea del modelo se ve como tal.
  return paint(Lexer.lex(source, { gfm: true, breaks: true }), { doc, openLink });
}
