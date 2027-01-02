/** Diálogo para elegir la carpeta de las specs cuando no se sabe de qué proyecto son. */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { SPECS_FOLDER_NAME, type FolderChoice, type FolderQuestion } from '../specs/folder';
import { buildChoiceCard, plainQuestion, type Choice } from './choice-card';
import { element } from './dom';

export function askSpecsFolder(api: HebraPluginApi, question: FolderQuestion): Promise<FolderChoice> {
  return new Promise((resolve) => {
    const choose = (label: string, choice: FolderChoice): Choice => ({
      label,
      pick() {
        resolve(choice);
        dialog.close();
      }
    });
    const card = {
      question: plainQuestion('La nota abierta no es de un proyecto con carpeta de especificaciones.'),
      choices: [
        ...question.candidates.map(({ id, path }) => choose(path, { kind: 'use', folderId: id })),
        choose(`Crear «${SPECS_FOLDER_NAME}» en ${question.parent.path}`, { kind: 'create' }),
        choose('Cancelar', { kind: 'cancel' })
      ]
    };
    const dialog = api.ui.openModal(
      (el) => void el.append(element(el.ownerDocument, 'div', 'esp-surface esp-dialog', buildChoiceCard(el.ownerDocument, card))),
      { title: '¿Dónde guardo la spec?', onClosed: () => resolve({ kind: 'cancel' }) }
    );
  });
}
