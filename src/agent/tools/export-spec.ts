/** Exportación a Markdown desde el chat (specs/06). */
import { EXPORT_SCOPES, exportToVaultFile, isExportScope } from '../../specs/export';
import { readNote } from '../../specs/store';
import { errorText } from '../../errors';
import { UNREADABLE } from './save-outcome';
import { done, NO_ACTIVE_SPEC, problem, unresolved, type SpecTool } from './tool';

export const exportSpec: SpecTool = {
  def: {
    name: 'exportar_spec',
    description:
      'Exporta la spec activa a un fichero Markdown con frontmatter en los archivos de Hebra. Es manual: no hay sincronización. Úsala cuando la persona pida sacar la spec o una sección para llevarla al repo.',
    parameters: {
      type: 'object',
      properties: {
        alcance: { type: 'string', enum: EXPORT_SCOPES, description: 'Qué se exporta' }
      },
      required: ['alcance']
    }
  },
  async run({ alcance }, { api, specId }) {
    if (!isExportScope(alcance)) return unresolved(`Alcance no válido. Vale: ${EXPORT_SCOPES.join(', ')}.`);
    if (!specId) return NO_ACTIVE_SPEC;
    const read = await readNote(api, specId);
    if (read.kind !== 'ok') return problem(UNREADABLE[read.kind]);
    try {
      const name = await exportToVaultFile(api, read.note, alcance);
      return done(`Exportado «${name}» en la carpeta de la spec.`);
    } catch (error) {
      return problem(`No se ha podido exportar: ${errorText(error)}`);
    }
  }
};
