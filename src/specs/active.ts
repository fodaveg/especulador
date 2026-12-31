/**
 * Cuál es la spec activa según la nota que tiene abierta el editor (ESP-10).
 *
 * La spec viva es la nota que David tiene abierta en el editor, cuando esa nota
 * está en la carpeta `especificaciones`. Si abre otra cosa (o nada), se mantiene
 * la última spec activa para no perder el contexto del chat a mitad de frase.
 */
export interface ActiveNoteLike {
  readonly id: string;
  readonly folderId: string;
}

export function resolveActiveSpecId(
  activeNote: ActiveNoteLike | null,
  specsFolderId: string,
  currentId: string | null
): string | null {
  if (activeNote && activeNote.folderId === specsFolderId) return activeNote.id;
  return currentId;
}
