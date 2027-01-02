/**
 * Tarjeta con botones para que decida la persona: una pregunta del chat, un conflicto con su
 * nota o la carpeta de las specs. Admite una sola respuesta.
 */
import { button, element, icon, spend } from './dom';

export interface Choice {
  readonly label: string;
  readonly recommended?: boolean;
  pick(): void;
}

export interface ChoiceCard {
  readonly text: string;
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

  const root = element(doc, 'div', 'esp-options', element(doc, 'p', 'esp-options-text', card.text));
  if (card.detail !== undefined) {
    const detail = element(doc, 'pre', 'esp-options-detail', card.detail);
    detail.tabIndex = 0;
    detail.setAttribute('aria-label', 'Diferencias');
    root.append(detail);
  }
  root.append(list);
  if (card.hint !== undefined) root.append(element(doc, 'p', 'esp-placeholder', card.hint));
  return root;
}
