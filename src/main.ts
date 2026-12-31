/**
 * especulador — plugin de Hebra API 2.x (marco aislado).
 *
 * Superficie (ESP-10, rediseño tras QA real): el chat vive en la SIDEBAR DERECHA
 * (`placement: 'column'`, el patrón de jdex-manager) y la spec es una NOTA NORMAL
 * de Hebra abierta en el editor. El chat la actualiza con vault.write y Hebra la
 * repinta sola cuando el editor está ocioso (reloadIfIdle); si David la edita a
 * mano, el control de concurrencia avisa con diff y no pisa nada.
 *
 * - «Nueva spec» crea la nota en `especificaciones` y la ABRE en el editor.
 * - La spec activa sigue a la nota abierta en el editor cuando está en
 *   `especificaciones` (workspace.onActiveNoteChange); si abre otra cosa, se
 *   mantiene la última para no perder el hilo del chat.
 * - Al crear una spec desde el chat, también se abre en el editor.
 *
 * Notas 2.x: los nodos se crean con `el.ownerDocument` (§5.5.2); los SHA-256 de
 * `files` en hebra.json los recalcula `npm run package`; dependencias `file:` en
 * desarrollo (ver docs/RELEASE.md).
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { createMotor, type Motor } from './agent/motor';
import { ChatSession, readModelName } from './agent/chat';
import { parseOptionsOutput } from './agent/tools';
import {
  appendDecision,
  createSpecSession,
  createSpec,
  ensureSpecsFolder,
  readSpec,
  type SpecSession
} from './specs/store';
import { resolveActiveSpecId } from './specs/active';
import { exportToVaultFile } from './specs/export';
import { buildSpecToolbar, refreshSpecList, type SpecToolbarRefs } from './ui/spec-toolbar';
import { addMessage, addOptionsMessage, buildChatView, setStatus, type ChatViewRefs } from './ui/chat-view';
import { apiVersionAtLeast } from './version';

let motorPromise: Promise<Motor> | null = null;

export function ensureMotor(api: HebraPluginApi): Promise<Motor> {
  motorPromise ??= createMotor(api);
  return motorPromise;
}

interface PluginContext {
  readonly api: HebraPluginApi;
  readonly specs: SpecSession;
  chat: ChatSession | null;
  toolbar: SpecToolbarRefs | null;
  chatView: ChatViewRefs | null;
  specsFolderId: string | null;
}

async function ensureChat(ctx: PluginContext): Promise<ChatSession> {
  if (ctx.chat) return ctx.chat;
  const motor = await ensureMotor(ctx.api);
  ctx.chat = new ChatSession(ctx.api, ctx.specs, motor.model, await readModelName(ctx.api));
  return ctx.chat;
}

async function ensureFolderId(ctx: PluginContext): Promise<string> {
  ctx.specsFolderId ??= (await ensureSpecsFolder(ctx.api)).id;
  return ctx.specsFolderId;
}

async function refreshToolbar(ctx: PluginContext): Promise<void> {
  if (ctx.toolbar) await refreshSpecList(ctx.api, ctx.toolbar, ctx.specs);
}

/** La spec activa sigue a la nota abierta en el editor (si es de `especificaciones`). */
async function syncActiveNote(ctx: PluginContext): Promise<void> {
  const folderId = await ensureFolderId(ctx);
  const next = resolveActiveSpecId(ctx.api.workspace.activeNote(), folderId, ctx.specs.activeId);
  if (next !== ctx.specs.activeId) {
    ctx.specs.activeId = next;
    if (ctx.toolbar && next) ctx.toolbar.select.value = next;
  }
}

async function createAndOpenSpec(ctx: PluginContext, title: string): Promise<void> {
  const note = await createSpec(ctx.api, ctx.specs, title);
  ctx.api.workspace.openNote(note.id);
  await refreshToolbar(ctx);
}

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
    if (view) addMessage(view, 'tool-ok', `Exportado «${name}» (spec completa) en archivos de Hebra.`);
  } catch (error) {
    ctx.api.ui.notice(
      `Especulador: no se pudo exportar (${error instanceof Error ? error.message : String(error)})`
    );
  }
}

async function onOptionPicked(ctx: PluginContext, pregunta: string, texto: string): Promise<void> {
  const view = ctx.chatView;
  if (ctx.specs.activeId) {
    const result = await appendDecision(ctx.api, ctx.specs, ctx.specs.activeId, pregunta, texto);
    if (result.kind !== 'saved' && view) {
      addMessage(view, 'tool-warn', `No se pudo registrar la decisión en Decisiones (${result.kind}).`);
    }
  }
  await runTurn(ctx, texto, 'send');
}

async function runTurn(ctx: PluginContext, text: string, kind: 'send' | 'retry'): Promise<void> {
  const view = ctx.chatView;
  if (!view) return;
  const previousSpecId = ctx.specs.activeId;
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
        const kind = report.status === 'unresolved' ? 'tool-warn' : 'tool-ok';
        addMessage(view, kind, `${report.invocation.name}: ${report.output}`);
      } else {
        addMessage(view, 'tool-warn', `${report.invocation.name}: error (${report.code})`);
      }
    }
    // Si el chat creó una spec, la abrimos en el editor para verla escribirse en vivo.
    if (turn.specTouched && ctx.specs.activeId && ctx.specs.activeId !== previousSpecId) {
      ctx.api.workspace.openNote(ctx.specs.activeId);
      await refreshToolbar(ctx);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    addMessage(view, 'error', `No se pudo completar el turno: ${message}`);
    if (kind === 'send') setStatus(view, '');
  }
}

export async function activate(api: HebraPluginApi): Promise<void> {
  const ctx: PluginContext = {
    api,
    specs: createSpecSession(),
    chat: null,
    toolbar: null,
    chatView: null,
    specsFolderId: null
  };

  api.ui.registerCommand({
    id: 'especulador-nueva-spec',
    name: 'Especulador: nueva spec',
    run: async () => {
      try {
        await createAndOpenSpec(ctx, `Nueva spec ${new Date().toLocaleDateString('es-ES')}`);
      } catch (error) {
        api.ui.notice(
          `Especulador: no se pudo crear la spec (${error instanceof Error ? error.message : String(error)})`
        );
      }
    }
  });

  api.ui.registerCommand({
    id: 'especulador-exportar-spec',
    name: 'Especulador: exportar spec activa a Markdown',
    run: () => exportActiveSpec(ctx)
  });

  // API 2.6.0 (ESP-14): con un anfitrión que implementa fit 'fill', el marco ocupa
  // todo el alto del hueco del inspector y el root va con height:100%. Con uno
  // anterior el campo se ignoraría y height:100% no resolvería (fit auto mide el
  // contenido), así que entonces no se pide fill y el root cae a la altura de
  // trabajo de ESP-13. La 0.1.5 funciona en ambas.
  const fill = apiVersionAtLeast(api.apiVersion, 2, 6);
  api.ui.registerView({
    id: 'especulador-chat',
    title: 'Especulador',
    icon: 'sparkles',
    placement: 'column',
    ...(fill ? { fit: 'fill' as const } : {}),
    mount(el) {
      const doc = el.ownerDocument;
      const root = doc.createElement('div');
      root.className = fill ? 'esp-root esp-fill' : 'esp-root';

      const toolbar = buildSpecToolbar(doc);
      ctx.toolbar = toolbar;
      toolbar.select.addEventListener('change', () => {
        ctx.specs.activeId = toolbar.select.value || null;
        if (ctx.specs.activeId) api.workspace.openNote(ctx.specs.activeId);
      });
      toolbar.newButton.addEventListener('click', () =>
        void createAndOpenSpec(ctx, `Nueva spec ${new Date().toLocaleDateString('es-ES')}`)
      );
      toolbar.exportButton.addEventListener('click', () => void exportActiveSpec(ctx));

      const chatView = buildChatView(doc, {
        onSend: (text) => runTurn(ctx, text, 'send'),
        onRetry: (text) => runTurn(ctx, text, 'retry'),
        busyLabel: () => {
          const title = ctx.toolbar?.select.selectedOptions[0]?.textContent;
          return ctx.specs.activeId && title ? `Escribiendo en «${title}»…` : 'Pensando…';
        }
      });
      ctx.chatView = chatView;

      root.append(toolbar.root, chatView.root);
      el.append(root);

      addMessage(
        chatView,
        'assistant',
        'Hola. Abre una spec en el editor (o crea una con +) y la entrevistamos aquí: la voy escribiendo en la nota mientras hablamos.'
      );

      void refreshToolbar(ctx).then(() => syncActiveNote(ctx));
      const unregisterNote = api.workspace.onActiveNoteChange(() => void syncActiveNote(ctx));

      return () => {
        unregisterNote();
        ctx.toolbar = null;
        ctx.chatView = null;
        root.remove();
      };
    },
    unmount() {}
  });
}
