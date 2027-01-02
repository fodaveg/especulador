/**
 * Especulador, plugin de Hebra (API 2.x, marco aislado).
 *
 * El chat vive en la columna lateral y la spec es una nota normal, abierta en el editor: el
 * chat la escribe con `vault.write` y Hebra la repinta. Aquí solo se montan las piezas y se
 * registran en Hebra.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { ChatSession } from './agent/chat';
import { createMotor } from './agent/motor';
import { SettingsStore } from './agent/settings';
import { SpendLedger } from './agent/spend';
import { Conversation } from './conversation';
import { errorText } from './errors';
import { SpecDesk } from './spec-desk';
import { SpecsFolder } from './specs/folder';
import { createSpecSession } from './specs/session';
import { ChatView } from './ui/chat-view';
import { element } from './ui/dom';
import { askSpecsFolder } from './ui/folder-dialog';
import { buildSettingsPanel } from './ui/settings-panel';
import { SpecToolbar } from './ui/spec-toolbar';
import { apiVersionAtLeast } from './version';

const WELCOME =
  'Hola. Abre una spec en el editor (o crea una con +) y la entrevistamos aquí: la voy escribiendo en la nota mientras hablamos.';

/** Hace `task` y enseña en un aviso de Hebra lo que devuelve, o por qué ha fallado. */
function withNotice(api: HebraPluginApi, task: () => Promise<string | null>): void {
  void task()
    .catch((error: unknown) => errorText(error))
    .then((text) => {
      if (text !== null) api.ui.notice(`Especulador: ${text}`);
    });
}

interface Panel {
  readonly root: HTMLElement;
  refresh(): Promise<void>;
  /** El panel acaba de entrar en pantalla. */
  shown(): void;
}

function buildPanel(doc: Document, api: HebraPluginApi, desk: SpecDesk, chat: ChatSession): Panel {
  const refresh = async (): Promise<void> => toolbar.show(await desk.list(), desk.session.activeId);
  const toolbar = new SpecToolbar(doc, {
    onSelect: (specId) => desk.open(specId),
    onCreate: () => createSpec(api, desk, refresh),
    onExport: () => exportSpec(api, desk)
  });
  const view = new ChatView(doc, (text) => void conversation.send(text));
  const conversation = new Conversation({
    api,
    desk,
    chat,
    screen: view,
    onSpecCreated: () => withNotice(api, () => refresh().then(() => null))
  });
  view.say('assistant', WELCOME);
  return { root: element(doc, 'div', 'esp-surface esp-root', toolbar.root, view.root), refresh, shown: () => view.fitInput() };
}

function createSpec(api: HebraPluginApi, desk: SpecDesk, refresh: () => Promise<void>): void {
  withNotice(api, async () => {
    if (await desk.createBlank()) await refresh();
    return null;
  });
}

function exportSpec(api: HebraPluginApi, desk: SpecDesk): void {
  withNotice(api, async () => `exportado «${await desk.exportActive()}» en la carpeta de la spec`);
}

export async function activate(api: HebraPluginApi): Promise<void> {
  const settings = new SettingsStore(api);
  const ledger = new SpendLedger(api, settings);
  const folder = new SpecsFolder(api, (question) => askSpecsFolder(api, question));
  const desk = new SpecDesk(api, createSpecSession(), folder);
  const chat = new ChatSession(() => createMotor(api, settings, ledger));
  /** Uno para toda la sesión: esconder la columna no borra la conversación ni corta un turno. */
  let panel: Panel | null = null;
  const refresh = async (): Promise<void> => panel?.refresh();

  api.ui.registerCommand({
    id: 'especulador-nueva-spec',
    name: 'Especulador: nueva spec',
    run: () => createSpec(api, desk, refresh)
  });
  api.ui.registerCommand({
    id: 'especulador-exportar-spec',
    name: 'Especulador: exportar spec activa a Markdown',
    run: () => exportSpec(api, desk)
  });
  api.ui.settingsPanel((el) => void el.append(buildSettingsPanel(el.ownerDocument, api, settings, ledger)));

  // Desde la API 2.6 el marco puede ocupar todo el alto de la columna. En una Hebra anterior
  // ese campo se ignora y el panel cae a una altura fija (specs/05).
  const fill = apiVersionAtLeast(api.apiVersion, 2, 6);
  api.ui.registerView({
    id: 'especulador-chat',
    title: 'Especulador',
    icon: 'compass',
    placement: 'column',
    ...(fill ? { fit: 'fill' as const } : {}),
    mount(el) {
      panel ??= buildPanel(el.ownerDocument, api, desk, chat);
      const { root, shown } = panel;
      root.classList.toggle('esp-fill', fill);
      el.append(root);
      el.ownerDocument.defaultView?.requestAnimationFrame(shown);

      const followOpenNote = (): void =>
        withNotice(api, async () => {
          await desk.followOpenNote();
          await refresh();
          return null;
        });
      followOpenNote();
      const stopFollowing = api.workspace.onActiveNoteChange(followOpenNote);
      return () => {
        stopFollowing();
        root.remove();
      };
    },
    unmount() {}
  });
}
