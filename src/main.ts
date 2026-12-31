/**
 * especulador — plugin de Hebra API 2.x (marco aislado).
 *
 * ESP-1: setup. ESP-3: motor Soplo. ESP-2 (este cambio): vista principal con la spec a la
 * izquierda y el chat a la derecha en panel plegable; en pantallas estrechas (iPhone/iPad)
 * el chat se abre como hoja sobre el documento.
 *
 * Notas 2.x aplicadas:
 * - Las `sections` de `placement: 'main'` son FILAS de la columna central, no columnas:
 *   el layout de dos columnas se monta dentro de una única section con CSS propio.
 * - Los nodos se crean con `el.ownerDocument`, no con `document` global (§5.5.2).
 * - Los SHA-256 de `files` en hebra.json son placeholder: se recalculan al empaquetar (ESP-9).
 * - Dependencias por `file:` local en desarrollo (repos GitHub privados); ESP-9 las pasa a GitHub.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { createMotor, MissingApiKeyError, type Motor } from './agent/motor';

// Caché del motor: evita recrear el modelo (y reiniciar el contador del tope) en cada uso.
let motorPromise: Promise<Motor> | null = null;

export function ensureMotor(api: HebraPluginApi): Promise<Motor> {
  motorPromise ??= createMotor(api);
  return motorPromise;
}

/** Ancho por debajo del cual el chat deja de ser columna y pasa a hoja (iPhone/iPad). */
const NARROW_QUERY = '(max-width: 54rem)';

interface LayoutRefs {
  root: HTMLElement;
  aside: HTMLElement;
  openButton: HTMLButtonElement;
  closeButton: HTMLButtonElement;
}

function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/**
 * Construye el layout de dos columnas. El chat funcional (mensajes, input, tools de
 * edición) llega en ESP-4/ESP-5; aquí quedan los contenedores y el plegado.
 */
function buildLayout(doc: Document): LayoutRefs {
  const root = element(doc, 'div', 'esp-root');

  const spec = element(doc, 'section', 'esp-spec');
  spec.setAttribute('aria-label', 'Spec');
  const specHeader = element(doc, 'header', 'esp-panel-header');
  specHeader.append(element(doc, 'h2', 'esp-panel-title', 'Spec'));
  const specBody = element(doc, 'div', 'esp-spec-body');
  specBody.append(
    element(
      doc,
      'p',
      'esp-placeholder',
      'Aquí se mostrará la spec activa. La lectura y edición del documento llegan en ESP-4.'
    )
  );
  spec.append(specHeader, specBody);

  const aside = element(doc, 'aside', 'esp-chat');
  aside.setAttribute('aria-label', 'Chat');
  const chatHeader = element(doc, 'header', 'esp-panel-header');
  chatHeader.append(element(doc, 'h2', 'esp-panel-title', 'Chat'));
  const closeButton = element(doc, 'button', 'esp-icon-button esp-chat-close', '⟩');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Plegar el chat');
  chatHeader.append(closeButton);
  const chatBody = element(doc, 'div', 'esp-chat-body');
  chatBody.append(
    element(
      doc,
      'p',
      'esp-placeholder',
      'Aquí irá la conversación con la IA. El motor ya está listo (ESP-3); los mensajes y las tools de edición llegan en ESP-4 y ESP-5.'
    )
  );
  aside.append(chatHeader, chatBody);

  const openButton = element(doc, 'button', 'esp-chat-open', 'Chat');
  openButton.type = 'button';
  openButton.setAttribute('aria-label', 'Abrir el chat');
  openButton.setAttribute('aria-expanded', 'false');

  root.append(spec, aside, openButton);
  return { root, aside, openButton, closeButton };
}

export async function activate(api: HebraPluginApi): Promise<void> {
  api.ui.registerCommand({
    id: 'especulador-nueva-spec',
    name: 'Especulador: nueva spec',
    run: async () => {
      try {
        await ensureMotor(api);
        api.ui.notice('Especulador: la creación de specs llega con las tools de edición (ESP-4)');
      } catch (error) {
        if (error instanceof MissingApiKeyError) {
          api.ui.notice('Especulador: falta la clave de Mistral (secret "mistral-api-key")');
        } else {
          throw error;
        }
      }
    }
  });

  api.ui.registerView({
    id: 'especulador-main',
    title: 'Especulador',
    icon: 'sparkles',
    placement: 'main',
    retainSections: true,
    sections: [{ id: 'workspace', title: 'Especulador', icon: 'sparkles' }],
    mountSection(el) {
      const doc = el.ownerDocument;
      const { root, aside, openButton, closeButton } = buildLayout(doc);

      const narrow = doc.defaultView?.matchMedia(NARROW_QUERY);
      let collapsed = narrow?.matches ?? false;

      const applyCollapsed = (focusTarget: 'open' | 'close' | null): void => {
        root.classList.toggle('esp-chat-collapsed', collapsed);
        aside.setAttribute('aria-hidden', String(collapsed));
        openButton.setAttribute('aria-expanded', String(!collapsed));
        if (focusTarget === 'open') openButton.focus();
        if (focusTarget === 'close') closeButton.focus();
      };

      const onOpen = (): void => {
        collapsed = false;
        applyCollapsed('close');
      };
      const onClose = (): void => {
        collapsed = true;
        applyCollapsed('open');
      };
      openButton.addEventListener('click', onOpen);
      closeButton.addEventListener('click', onClose);

      applyCollapsed(null);
      el.append(root);

      return () => {
        openButton.removeEventListener('click', onOpen);
        closeButton.removeEventListener('click', onClose);
        root.remove();
      };
    }
  });
}
