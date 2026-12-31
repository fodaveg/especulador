/**
 * especulador — plugin de Hebra API 2.x (marco aislado).
 * T1 (ESP-1): setup. La vista definitiva de dos columnas es ESP-2; aquí se registra la
 * vista principal con sus dos secciones (spec y chat) y el comando «nueva spec».
 *
 * Notas 2.x aplicadas:
 * - Sin CodeMirror prestado: `shared` está ausente en hebra.json (§6.1).
 * - `placement: 'main'` exige PluginMainViewDefinition: secciones + mountSection(el, id).
 * - Los nodos se crean con `el.ownerDocument`, no con `document` global (§5.5.2).
 * - Los SHA-256 de `files` en hebra.json son placeholder: se recalculan al empaquetar (ESP-9).
 * - Dependencias por `file:` local en desarrollo (repos GitHub privados); ESP-9 las pasa a GitHub.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { createMotor, MissingApiKeyError, type Motor } from './agent/motor';

// ESP-3: motor cableado ya aunque la UI de conversación llega en ESP-2/ESP-4.
// La caché evita crear un modelo (y reiniciar el contador del tope) en cada comando.
let motorPromise: Promise<Motor> | null = null;

export function ensureMotor(api: HebraPluginApi): Promise<Motor> {
  motorPromise ??= createMotor(api);
  return motorPromise;
}

export async function activate(api: HebraPluginApi): Promise<void> {
  api.ui.registerCommand({
    id: 'especulador-nueva-spec',
    name: 'Especulador: nueva spec',
    run: async () => {
      try {
        await ensureMotor(api);
        api.ui.notice('Especulador: motor listo (MVP en construcción)');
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
    sections: [
      { id: 'spec', title: 'Spec', icon: 'file-text', subtitle: 'Documento de la spec' },
      { id: 'chat', title: 'Chat', icon: 'message-square', subtitle: 'Entrevista y edición' }
    ],
    mountSection(el, sectionId) {
      const doc = el.ownerDocument;
      const root = doc.createElement('div');
      root.className = sectionId === 'chat' ? 'esp-chat' : 'esp-spec';
      root.textContent =
        sectionId === 'chat'
          ? 'Chat — panel derecho plegable (ESP-2 desarrolla la vista)'
          : 'Spec — documento principal (ESP-2 desarrolla la vista)';
      el.append(root);
      return () => root.remove();
    }
  });
}
