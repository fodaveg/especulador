/**
 * El plugin entero en marcha: `activate` de src/main.ts sobre el host falso oficial. Ese host no
 * tiene superficies, así que aquí se ponen las tres que usa el plugin, sobre happy-dom.
 */
import type { HebraPluginApi, PluginCommandDefinition, PluginModalOptions, PluginMountFn, PluginViewDefinition } from 'hebra-plugin-api/v2';
import { Window } from 'happy-dom';
import { activate } from '../src/main';

const MAX_TICKS = 5000;

/** Espera a que pase algo que ya está en marcha, sin reloj de por medio. */
export async function until(what: string, condition: () => boolean): Promise<void> {
  for (let tick = 0; tick < MAX_TICKS; tick++) {
    if (condition()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(`No ha pasado: ${what}`);
}

/** Una superficie del plugin, manejada como lo hace la persona: por lo que se lee en ella. */
export class Surface {
  constructor(readonly el: HTMLElement) {}

  get text(): string {
    return this.el.textContent ?? '';
  }

  buttons(label: string): HTMLButtonElement[] {
    return [...this.el.querySelectorAll('button')].filter(
      (button) => (button.textContent || button.getAttribute('aria-label')) === label
    );
  }

  click(label: string): void {
    const button = this.buttons(label).at(-1);
    if (!button) throw new Error(`No hay botón «${label}» en: ${this.text}`);
    if (button.disabled) throw new Error(`El botón «${label}» está apagado`);
    button.click();
  }

  fill(selector: string, value: string, event: 'input' | 'change' = 'input'): void {
    const control = this.el.querySelector<HTMLInputElement>(selector);
    if (!control) throw new Error(`No hay ${selector}`);
    control.value = value;
    const view = this.el.ownerDocument.defaultView as unknown as { Event: typeof Event };
    control.dispatchEvent(new view.Event(event, { bubbles: true }));
  }

  messages(kind: string): string[] {
    return [...this.el.querySelectorAll(`.esp-msg-${kind}`)].map((message) => message.textContent ?? '');
  }
}

/** Lo que se crea en `doc` recuerda sus eventos; lo devuelto los quita, como el navegador al destruir un documento. */
function trackListeners(doc: Document): (root: HTMLElement) => void {
  const added: [HTMLElement, string, EventListener][] = [];
  const createElement = doc.createElement.bind(doc);
  doc.createElement = ((tag: string) => {
    const el = createElement(tag);
    const addEventListener = el.addEventListener.bind(el);
    el.addEventListener = (type: string, listener: EventListener) => {
      added.push([el, type, listener]);
      addEventListener(type, listener);
    };
    return el;
  }) as Document['createElement'];
  return (root) => {
    for (const [el, type, listener] of added) {
      if (root.contains(el)) el.removeEventListener(type, listener);
    }
  };
}

/** La pantalla del ordenador. `screen` no existe en Node. */
Object.assign(globalThis, { screen: { width: 1440, height: 900 } });

export async function startPlugin(base: HebraPluginApi) {
  const window = new Window();
  const doc = window.document as unknown as Document;
  let view: PluginViewDefinition | undefined;
  let mountSettings: PluginMountFn | undefined;
  const dialogs: Surface[] = [];
  let settingsOpened = 0;

  const dropListeners = trackListeners(doc);
  const mountIn = (el: HTMLElement, mount: PluginMountFn): (() => void) => mount(el) ?? (() => {});
  const surface = (mount: PluginMountFn): Surface => {
    const el = doc.createElement('div');
    doc.body.append(el);
    mountIn(el, mount);
    return new Surface(el);
  };
  const unregister: (() => void)[] = [];
  const ui = {
    ...base.ui,
    registerCommand(definition: PluginCommandDefinition) {
      unregister.push(base.ui.registerCommand(definition));
    },
    registerView(definition: PluginViewDefinition) {
      view = definition;
      return () => {};
    },
    settingsPanel(mount: PluginMountFn) {
      mountSettings = mount;
      return () => {};
    },
    openSettings() {
      settingsOpened++;
    },
    openModal(mount: PluginMountFn, options?: PluginModalOptions) {
      dialogs.push(surface(mount));
      return { close: () => options?.onClosed?.() };
    }
  };
  await activate({ ...base, ui } as HebraPluginApi);
  if (!view || !mountSettings) throw new Error('El plugin no ha registrado sus superficies');

  const chat = new Surface(doc.body.appendChild(doc.createElement('div')));
  const mountChat = view.mount as PluginMountFn;
  let unmountChat = mountIn(chat.el, mountChat);
  const input = chat.el.querySelector<HTMLTextAreaElement>('form textarea')!;
  const idle = (): Promise<void> => until('el turno termina', () => !input.disabled);
  const openSettings = mountSettings;
  return {
    chat,
    dialogs,
    settingsOpened: () => settingsOpened,
    openSettings: () => surface(openSettings),
    idle,
    /** Cierra el panel y lo vuelve a abrir. Hebra destruye el marco antes de avisar al plugin. */
    reopenChat(): void {
      dropListeners(chat.el);
      unmountChat();
      unmountChat = mountIn(chat.el, mountChat);
    },
    /** Escribe y envía, sin esperar a la respuesta. */
    type(text: string): void {
      chat.fill('form textarea', text);
      chat.el.querySelector<HTMLButtonElement>('.esp-send')!.click();
    },
    async say(text: string): Promise<void> {
      this.type(text);
      await idle();
    },
    async press(label: string): Promise<void> {
      chat.click(label);
      await idle();
    },
    /** Como apagar el plugin o recargar Hebra: lo guardado se queda. */
    close(): Promise<void> {
      unregister.splice(0).forEach((undo) => undo());
      return window.happyDOM.close();
    }
  };
}
