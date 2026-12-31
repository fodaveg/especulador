/**
 * especulador — plugin de Hebra API 2.x (marco aislado).
 *
 * ESP-1: setup. ESP-3: motor Soplo. ESP-2: layout dos columnas. ESP-4 (este cambio):
 * chat funcional contra el motor + tools de edición de specs con control de
 * concurrencia, selector de spec activa y render mínimo de Markdown.
 *
 * Notas 2.x aplicadas:
 * - Las `sections` de `placement: 'main'` son FILAS de la columna central, no columnas:
 *   el layout de dos columnas se monta dentro de una única section con CSS propio.
 * - Los nodos se crean con `el.ownerDocument`, no con `document` global (§5.5.2).
 * - Los SHA-256 de `files` en hebra.json son placeholder: se recalculan al empaquetar (ESP-9).
 * - Dependencias por `file:` local en desarrollo (repos GitHub privados); ESP-9 las pasa a GitHub.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { createMotor, type Motor } from './agent/motor';
import { ChatSession, readModelName } from './agent/chat';
import { parseOptionsOutput } from './agent/tools';
import {
  appendDecision,
  createSpecSession,
  createSpec,
  readSpec,
  type SpecSession
} from './specs/store';
import { exportToVaultFile } from './specs/export';
import {
  buildSpecView,
  refreshSpecList,
  renderActiveSpec,
  type SpecViewRefs
} from './ui/spec-view';
import {
  addMessage,
  addOptionsMessage,
  buildChatView,
  setStatus,
  type ChatViewRefs
} from './ui/chat-view';

/** Ancho por debajo del cual el chat deja de ser columna y pasa a hoja (iPhone/iPad). */
const NARROW_QUERY = '(max-width: 54rem)';

// Caché del motor: evita recrear el modelo (y reiniciar el contador del tope) en cada uso.
let motorPromise: Promise<Motor> | null = null;

export function ensureMotor(api: HebraPluginApi): Promise<Motor> {
  motorPromise ??= createMotor(api);
  return motorPromise;
}

interface PluginContext {
  readonly api: HebraPluginApi;
  readonly specs: SpecSession;
  chat: ChatSession | null;
  specView: SpecViewRefs | null;
  chatView: ChatViewRefs | null;
}

async function ensureChat(ctx: PluginContext): Promise<ChatSession> {
  if (ctx.chat) return ctx.chat;
  const motor = await ensureMotor(ctx.api);
  ctx.chat = new ChatSession(ctx.api, ctx.specs, motor.model, await readModelName(ctx.api));
  return ctx.chat;
}

async function refreshSpec(ctx: PluginContext): Promise<void> {
  if (!ctx.specView) return;
  await refreshSpecList(ctx.api, ctx.specView, ctx.specs);
  await renderActiveSpec(ctx.api, ctx.specView, ctx.specs);
}

/** Exporta la spec activa completa a un .md en los archivos de Hebra (ESP-7). */
async function exportActiveSpec(ctx: PluginContext): Promise<void> {
  const view = ctx.chatView;
  if (!ctx.specs.activeId) {
    ctx.api.ui.notice('Especulador: no hay spec activa que exportar');
    return;
  }
  const read = await readSpec(ctx.api, ctx.specs, ctx.specs.activeId);
  if (read.kind !== 'ok') {
    ctx.api.ui.notice(`Especulador: no se puede leer la spec activa (${read.kind})`);
    return;
  }
  try {
    const name = await exportToVaultFile(ctx.api, read.note, 'completa');
    ctx.api.ui.notice(`Especulador: exportado «${name}» en archivos de Hebra`);
    if (view) addMessage(view, 'tool', `✓ Exportado «${name}» (spec completa) en archivos de Hebra.`);
  } catch (error) {
    ctx.api.ui.notice(
      `Especulador: no se pudo exportar (${error instanceof Error ? error.message : String(error)})`
    );
  }
}

/** Al pinchar una opción: registro determinista en Decisiones y retomo la entrevista. */
async function onOptionPicked(ctx: PluginContext, pregunta: string, texto: string): Promise<void> {
  const view = ctx.chatView;
  if (ctx.specs.activeId) {
    const result = await appendDecision(ctx.api, ctx.specs, ctx.specs.activeId, pregunta, texto);
    if (result.kind !== 'saved') {
      if (view) {
        addMessage(view, 'tool', `⚠ No se pudo registrar la decisión en Decisiones (${result.kind}).`);
      }
    } else if (ctx.specView) {
      await renderActiveSpec(ctx.api, ctx.specView, ctx.specs);
    }
  }
  await runTurn(ctx, texto, 'send');
}

/** Turno de chat completo: respuesta, avisos de tools y refresco de la spec si escribió. */
async function runTurn(ctx: PluginContext, text: string, kind: 'send' | 'retry'): Promise<void> {
  const view = ctx.chatView;
  if (!view) return;
  try {
    const chat = await ensureChat(ctx);
    const turn = await chat.send(text);
    if (turn.text) addMessage(view, 'assistant', turn.text);
    for (const report of turn.reports) {
      if (report.type === 'tool_result' && report.invocation.name === 'preguntar_con_opciones') {
        const payload = parseOptionsOutput(report.output);
        if (payload) {
          addOptionsMessage(view, payload.pregunta, payload.opciones, (opcion) =>
            void onOptionPicked(ctx, payload.pregunta, opcion)
          );
          continue;
        }
      }
      if (report.type === 'tool_result') {
        const mark = report.status === 'unresolved' ? '⚠' : '✓';
        addMessage(view, 'tool', `${mark} ${report.invocation.name}: ${report.output}`);
      } else {
        addMessage(view, 'tool', `⚠ ${report.invocation.name}: error (${report.code})`);
      }
    }
    if (turn.specTouched) await refreshSpec(ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    addMessage(view, 'error', `No se pudo completar el turno: ${message}`);
    if (kind === 'send') setStatus(view, '');
  }
}

function buildLayout(doc: Document): { root: HTMLElement; specHost: HTMLElement; chatHost: HTMLElement; openButton: HTMLButtonElement; closeButton: HTMLButtonElement } {
  const root = doc.createElement('div');
  root.className = 'esp-root';

  const specHost = doc.createElement('section');
  specHost.className = 'esp-spec';
  specHost.setAttribute('aria-label', 'Spec');

  const chatHost = doc.createElement('aside');
  chatHost.className = 'esp-chat';
  chatHost.setAttribute('aria-label', 'Chat');
  const chatHeader = doc.createElement('header');
  chatHeader.className = 'esp-panel-header';
  const chatTitle = doc.createElement('h2');
  chatTitle.className = 'esp-panel-title';
  chatTitle.textContent = 'Chat';
  const closeButton = doc.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'esp-icon-button esp-chat-close';
  closeButton.textContent = '⟩';
  closeButton.setAttribute('aria-label', 'Plegar el chat');
  chatHeader.append(chatTitle, closeButton);
  chatHost.append(chatHeader);

  const openButton = doc.createElement('button');
  openButton.type = 'button';
  openButton.className = 'esp-chat-open';
  openButton.textContent = 'Chat';
  openButton.setAttribute('aria-label', 'Abrir el chat');
  openButton.setAttribute('aria-expanded', 'false');

  root.append(specHost, chatHost, openButton);
  return { root, specHost, chatHost, openButton, closeButton };
}

export async function activate(api: HebraPluginApi): Promise<void> {
  const ctx: PluginContext = {
    api,
    specs: createSpecSession(),
    chat: null,
    specView: null,
    chatView: null
  };

  const createAndSelectSpec = async (): Promise<void> => {
    const title = `Nueva spec ${new Date().toLocaleDateString('es-ES')}`;
    try {
      await createSpec(api, ctx.specs, title);
      await refreshSpec(ctx);
      api.ui.notice(`Especulador: «${title}» creada en especificaciones`);
    } catch (error) {
      api.ui.notice(`Especulador: no se pudo crear la spec (${error instanceof Error ? error.message : String(error)})`);
    }
  };

  api.ui.registerCommand({
    id: 'especulador-nueva-spec',
    name: 'Especulador: nueva spec',
    run: () => createAndSelectSpec()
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
      const { root, specHost, chatHost, openButton, closeButton } = buildLayout(doc);

      // Vista de la spec (selector + render) en el panel izquierdo.
      const specView = buildSpecView(doc);
      ctx.specView = specView;
      specHost.append(specView.root);
      specView.select.addEventListener('change', () => {
        ctx.specs.activeId = specView.select.value || null;
        void renderActiveSpec(api, specView, ctx.specs);
      });
      specView.newButton.addEventListener('click', () => void createAndSelectSpec());
      specView.exportButton.addEventListener('click', () => void exportActiveSpec(ctx));
      void refreshSpec(ctx);

      // Vista del chat en el panel derecho.
      const chatView = buildChatView(doc, {
        onSend: (text) => runTurn(ctx, text, 'send'),
        onRetry: (text) => runTurn(ctx, text, 'retry')
      });
      ctx.chatView = chatView;
      chatHost.append(chatView.root);
      addMessage(
        chatView,
        'assistant',
        'Hola. Puedo entrevistarte para construir una spec de producto y técnica e ir escribiéndola aquí al lado. ¿Qué quieres especificar?'
      );

      // Plegado del chat (ESP-2).
      const narrow = doc.defaultView?.matchMedia(NARROW_QUERY);
      let collapsed = narrow?.matches ?? false;
      const applyCollapsed = (focusTarget: 'open' | 'close' | null): void => {
        root.classList.toggle('esp-chat-collapsed', collapsed);
        chatHost.setAttribute('aria-hidden', String(collapsed));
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
        ctx.specView = null;
        ctx.chatView = null;
        root.remove();
      };
    }
  });
}
