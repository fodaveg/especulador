/** Las dos formas en que Hebra enlaza una nota: la interna y la que copia para compartir. */
const NOTE_LINK = /(?:hebra:\/\/note\/|https:\/\/app\.hebra\.pro\/note\/)([0-9a-f-]{36})/gi;

/** Ids de las notas que enlaza `body`, sin repetir. */
export function linkedNoteIds(body: string): string[] {
  return [...new Set([...body.matchAll(NOTE_LINK)].map(([, id]) => id.toLowerCase()))];
}
