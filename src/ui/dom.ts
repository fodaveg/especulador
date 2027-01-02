/** Piezas de DOM que comparten la barra, el chat, las tarjetas y los ajustes. */
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Iconos Lucide (ISC) por sus trazos: un SVG que toma el color del texto. */
export const ICONS = {
  plus: ['M5 12h14', 'M12 5v14'],
  arrowDownToLine: ['M12 17V3', 'm6 11 6 6 6-6', 'M19 21H5'],
  check: ['M20 6 9 17l-5-5'],
  triangleAlert: [
    'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z',
    'M12 9v4',
    'M12 17h.01'
  ],
  star: [
    'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z'
  ]
} as const;

export type IconName = keyof typeof ICONS;

export function icon(doc: Document, name: IconName): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  const attributes = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  };
  for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
  svg.classList.add('esp-icon');
  for (const d of ICONS[name]) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export function element<Tag extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: Tag,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[Tag] {
  const el = doc.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}

const SPENT = 'data-spent';

/** Apaga para siempre un botón que solo se puede usar una vez. */
export function spend(el: HTMLButtonElement): void {
  el.disabled = true;
  el.setAttribute(SPENT, '');
}

export const isSpent = (el: HTMLButtonElement): boolean => el.hasAttribute(SPENT);

/** Un botón normal:nunca envía el formulario en el que esté. */
export function button(
  doc: Document,
  className: string,
  onClick: () => void,
  ...children: (Node | string)[]
): HTMLButtonElement {
  const el = element(doc, 'button', className, ...children);
  el.type = 'button';
  el.addEventListener('click', onClick);
  return el;
}
