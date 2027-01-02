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
import { Conversation } from './conversation';
import { errorText } from './errors';
import { forgetLegacyData } from './legacy';
import { SpecDesk } from './spec-desk';
import { SpecsFolder } from './specs/folder';
import { createSpecSession } from './specs/session';
import { ChatView } from './ui/chat-view';
import { element, restoreListeners } from './ui/dom';
import { askSpecsFolder } from './ui/folder-dialog';
import { panelSize } from './ui/panel-size';
import { SpecToolbar } from './ui/spec-toolbar';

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
    onExport: () => exportSpec(api, desk),
    onRestart: () => conversation.restart()
  });
  const view = new ChatView(doc, (text) => void conversation.send(text), (url) => openLink(api, url));
  const conversation = new Conversation({
    api,
    desk,
    chat,
    screen: view,
    onBusyChange: (busy) => toolbar.setBusy(busy),
    onSpecCreated: () => withNotice(api, () => refresh().then(() => null))
  });
  conversation.greet();
  return { root: element(doc, 'div', 'esp-surface esp-root', toolbar.root, view.root), refresh, shown: () => view.fitInput() };
}

/** Hebra enseña la dirección y pide permiso antes de abrirla. */
function openLink(api: HebraPluginApi, url: string): void {
  withNotice(api, () => api.ui.openExternal(url).then(() => null));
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
  withNotice(api, () => forgetLegacyData(api).then(() => null));
  const folder = new SpecsFolder(api, (question) => askSpecsFolder(api, question));
  const desk = new SpecDesk(api, createSpecSession(), folder);
  const chat = new ChatSession((noteIds) => createMotor(api, noteIds));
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

  const { fit, height } = panelSize(screen);
  api.ui.registerView({
    id: 'especulador-chat',
    title: 'Especulador',
    icon: 'compass',
    placement: 'column',
    fit,
    mount(el) {
      panel ??= buildPanel(el.ownerDocument, api, desk, chat);
      const { root, shown } = panel;
      root.style.height = height;
      el.append(root);
      restoreListeners(root);
      el.ownerDocument.defaultView?.requestAnimationFrame(shown);

      const followOpenNote = (): void =>
        withNotice(api, async () => {
          const warning = await desk.followOpenNote();
          await refresh();
          return warning;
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
