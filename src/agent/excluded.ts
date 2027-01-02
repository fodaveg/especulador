/** Qué notas son las que Hebra ya no deja salir: el error no lo dice, así que se miran. */
import { isPluginAiError, type HebraPluginApi } from 'hebra-plugin-api/v2';
import { ExcludedNotesError } from '../errors';
import { readNote, titleOrUntitled } from '../specs/store';

/** `error`; si es una nota excluida y se sabe cuál, uno que la nombra. */
export async function namingExcluded(error: unknown, api: HebraPluginApi, noteIds: readonly string[]): Promise<unknown> {
  if (!isPluginAiError(error, 'note_excluded')) return error;
  const reads = await Promise.all(noteIds.map((id) => readNote(api, id)));
  const titles = reads.flatMap((read) => (read.kind === 'locked' ? [titleOrUntitled(read.title)] : []));
  return titles.length > 0 ? new ExcludedNotesError(titles) : error;
}
