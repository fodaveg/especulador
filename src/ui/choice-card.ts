/**
 * Tarjeta con botones para que decida la persona: una pregunta del chat, un conflicto con su
 * nota o la carpeta de las specs. Admite una sola respuesta.
 */
import { button, element, icon, scrollablePre, spend } from './dom';
import { markdownBlock } from './markdown';

export interface Choice {
  readonly label: string;
  readonly recommended?: boolean;
  pick(): void;
}

/** La pregunta de una tarjeta: cada quien dice cómo se pinta la suya. */
export type Question = (doc: Document) => HTMLElement;

const QUESTION_CLASS = 'esp-options-text';

export const plainQuestion =
  (text: string): Question =>
  (doc) =>
    element(doc, 'p', QUESTION_CLASS, text);

/** Para lo que ha escrito el modelo: se pinta como sus mensajes. */
export const markdownQuestion =
  (text: string): Question =>
  (doc) =>
    markdownBlock(doc, QUESTION_CLASS, text);

export interface ChoiceCard {
  readonly question: Question;
  /** Texto de ancho fijo bajo la pregunta: el diff de un conflicto. */
  readonly detail?: string;
  readonly choices: readonly Choice[];
  readonly hint?: string;
}

function choiceButton(doc: Document, choice: Choice, onPick: () => void): HTMLButtonElement {
  const el = button(doc, 'esp-button esp-option', onPick);
  if (choice.recommended) {
    el.classList.add('esp-option-recommended');
    el.append(icon(doc, 'star'));
    el.setAttribute('aria-label', `${choice.label} (recomendada)`);
  }
  el.append(choice.label);
  return el;
}

export function buildChoiceCard(doc: Document, card: ChoiceCard): HTMLElement {
  const list = element(doc, 'div', 'esp-options-list');
  for (const choice of card.choices) {
    const onPick = (): void => {
      list.querySelectorAll('button').forEach(spend);
      choice.pick();
    };
    list.append(choiceButton(doc, choice, onPick));
  }

  const root = element(doc, 'div', 'esp-options', card.question(doc));
  if (card.detail !== undefined) root.append(scrollablePre(doc, 'esp-options-detail', 'Diferencias', card.detail));
  root.append(list);
  if (card.hint !== undefined) root.append(element(doc, 'p', 'esp-placeholder', card.hint));
  return root;
}
