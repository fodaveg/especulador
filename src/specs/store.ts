/**
 * Acceso a las specs en el vault de Hebra (ESP-4).
 *
 * Reglas de la spec 02 aplicadas:
 * - Escrituras con `expected` (revisión leída): si la nota cambió fuera del chat desde
 *   la última lectura del agente, NO se escribe: se devuelve el diff para avisar.
 * - `noteSave` con revisión vieja devuelve `redirected`: Hebra guardó una COPIA de
 *   conflicto; se informa y no se reintenta a ciegas.
 * - Notas protegidas (`locked`): no se tocan.
 * - Desviación documentada: la API 2.x no expone creación de versiones de Hebra
 *   ("lo irreversible… versiones no está" en PluginVault); la red de seguridad es el
 *   control de concurrencia + la copia de conflicto automática del host.
 */
import type {
  HebraPluginApi,
  PluginFolder,
  PluginNote,
  PluginNoteListItem,
  PluginNoteRevision
} from 'hebra-plugin-api/v2';

export const SPECS_FOLDER_NAME = 'especificaciones';

/** Lo que el agente ha leído de cada nota: base del control de concurrencia. */
export interface SpecSession {
  activeId: string | null;
  readonly revisions: Map<string, PluginNoteRevision>;
  readonly bodies: Map<string, string>;
}

export function createSpecSession(): SpecSession {
  return { activeId: null, revisions: new Map(), bodies: new Map() };
}

export function rememberRead(session: SpecSession, note: PluginNote): void {
  if (note.body == null) return;
  session.revisions.set(note.id, note.revision);
  session.bodies.set(note.id, note.body);
}

export async function ensureSpecsFolder(api: HebraPluginApi): Promise<PluginFolder> {
  const folders = await api.vault.foldersList();
  const found = folders.find((f) => f.name.toLowerCase() === SPECS_FOLDER_NAME);
  if (found) return found;
  return api.vault.folderCreate(api.vault.rootFolderId(), SPECS_FOLDER_NAME);
}

export async function listSpecs(api: HebraPluginApi): Promise<PluginNoteListItem[]> {
  const folder = await ensureSpecsFolder(api);
  const page = await api.vault.notesPage(null, 50, { kind: 'folder', folderId: folder.id });
  return page.items;
}

export type ReadResult =
  | { kind: 'ok'; note: PluginNote }
  | { kind: 'locked' }
  | { kind: 'missing' };

export async function readSpec(
  api: HebraPluginApi,
  session: SpecSession,
  id: string
): Promise<ReadResult> {
  const note = await api.vault.noteRead(id);
  if (!note) return { kind: 'missing' };
  if (note.locked || note.body == null) return { kind: 'locked' };
  rememberRead(session, note);
  return { kind: 'ok', note };
}

export function specTemplate(title: string, summary = ''): string {
  return [
    '---',
    `title: ${title}`,
    'type: spec',
    '---',
    '',
    `# ${title}`,
    '',
    summary,
    '',
    '## Producto',
    '',
    '## Técnico',
    '',
    '## Decisiones',
    ''
  ].join('\n');
}

export async function createSpec(
  api: HebraPluginApi,
  session: SpecSession,
  title: string,
  summary = ''
): Promise<PluginNote> {
  const folder = await ensureSpecsFolder(api);
  const note = await api.vault.noteCreate({ folderId: folder.id, body: specTemplate(title, summary) });
  session.activeId = note.id;
  rememberRead(session, note);
  return note;
}

/** Sustituye el contenido de una sección (por encabezado) o la añade al final. */
export function replaceSection(
  body: string,
  section: string,
  content: string
): { body: string; found: boolean } {
  const lines = body.split('\n');
  const heading = /^(#{1,6})\s+(.*)$/;
  const target = section.trim().toLowerCase();
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = heading.exec(lines[i]);
    if (m && m[2].trim().toLowerCase() === target) {
      start = i;
      level = m[1].length;
      break;
    }
  }
  if (start === -1) {
    const trimmed = body.replace(/\s+$/, '');
    return { body: `${trimmed}\n\n## ${section}\n\n${content.trim()}\n`, found: false };
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = heading.exec(lines[i]);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  const next = [...lines.slice(0, start + 1), '', content.trim(), '', ...lines.slice(end)];
  return { body: next.join('\n').replace(/\n{3,}/g, '\n\n'), found: true };
}

/** Extrae el texto de una sección (sin su encabezado); null si no existe. */
export function extractSection(body: string, section: string): string | null {
  const lines = body.split('\n');
  const heading = /^(#{1,6})\s+(.*)$/;
  const target = section.trim().toLowerCase();
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = heading.exec(lines[i]);
    if (m && m[2].trim().toLowerCase() === target) {
      start = i;
      level = m[1].length;
      break;
    }
  }
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = heading.exec(lines[i]);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join('\n').trim();
}

/** Ids de notas enlazadas desde el cuerpo (solo `hebra://note/<uuid>` en el MVP). */
export function extractLinkedNoteIds(body: string): string[] {
  const ids = new Set<string>();
  for (const m of body.matchAll(/hebra:\/\/note\/([0-9a-f-]{36})/g)) ids.add(m[1]);
  return [...ids];
}

/** Diff mínimo por líneas: prefijo y sufijo comunes se recortan; el medio va con -/+. */
export function diffText(oldBody: string, newBody: string): string {
  const a = oldBody.split('\n');
  const b = newBody.split('\n');
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let post = 0;
  while (post < a.length - pre && post < b.length - pre && a[a.length - 1 - post] === b[b.length - 1 - post]) {
    post++;
  }
  const out: string[] = [];
  for (const line of a.slice(pre, a.length - post)) out.push(`- ${line}`);
  for (const line of b.slice(pre, b.length - post)) out.push(`+ ${line}`);
  return out.length === 0 ? '(sin cambios de texto)' : out.slice(0, 60).join('\n');
}

export type SaveResult =
  | { kind: 'saved'; note: PluginNote; found: boolean }
  | { kind: 'stale'; diff: string }
  | { kind: 'conflict'; diff: string }
  | { kind: 'locked' }
  | { kind: 'missing' };

/**
 * Escribe el cuerpo de una nota aplicando `transform` sobre el contenido actual,
 * con control de concurrencia: si la nota cambió fuera desde la última lectura del
 * agente (`stale`) o el guardado chocó (`conflict`), no se escribe nada y se
 * devuelve el diff para que el chat avise antes de sobrescribir.
 */
export async function saveBody(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  transform: (currentBody: string) => { body: string; found: boolean }
): Promise<SaveResult> {
  const note = await api.vault.noteRead(id);
  if (!note) return { kind: 'missing' };
  if (note.locked || note.body == null) return { kind: 'locked' };

  const lastRevision = session.revisions.get(id);
  const lastBody = session.bodies.get(id);
  if (
    lastRevision &&
    lastBody != null &&
    (lastRevision.localSeq !== note.revision.localSeq ||
      lastRevision.bodySha256 !== note.revision.bodySha256)
  ) {
    return { kind: 'stale', diff: diffText(lastBody, note.body) };
  }

  const transformed = transform(note.body);
  const result = await api.vault.noteSave({ id, body: transformed.body, expected: note.revision });
  if (result.outcome === 'redirected') {
    return { kind: 'conflict', diff: diffText(note.body, transformed.body) };
  }
  // El host puede guardar un cuerpo ligeramente distinto (p. ej. tareas reordenadas):
  // re-leemos para que la sesión quede con lo efectivo.
  const effective = await api.vault.noteRead(id);
  if (effective && !effective.locked && effective.body != null) {
    rememberRead(session, effective);
    return { kind: 'saved', note: effective, found: transformed.found };
  }
  rememberRead(session, { ...note, body: transformed.body, revision: result.revision });
  return { kind: 'saved', note, found: transformed.found };
}

export async function saveSection(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  section: string,
  content: string
): Promise<SaveResult> {
  return saveBody(api, session, id, (body) => replaceSection(body, section, content));
}

/** Inserta un bloque ```mermaid en una sección; con `replace`, sustituye el primero existente. */
export function upsertMermaidBlock(
  body: string,
  section: string,
  code: string,
  replace: boolean
): { body: string; found: boolean } {
  const block = `\`\`\`mermaid\n${code.trim()}\n\`\`\``;
  const current = extractSection(body, section);
  if (current == null) {
    return replaceSection(body, section, block);
  }
  const fence = /```mermaid\n[\s\S]*?```/;
  const next =
    replace && fence.test(current)
      ? current.replace(fence, block)
      : current.trim() === ''
        ? block
        : `${current.trimEnd()}\n\n${block}`;
  return replaceSection(body, section, next);
}

/**
 * Añade una decisión a la sección `Decisiones` (ESP-5): fecha, pregunta y respuesta.
 * Reutiliza el control de concurrencia de saveSection.
 */
export async function appendDecision(
  api: HebraPluginApi,
  session: SpecSession,
  id: string,
  pregunta: string,
  respuesta: string
): Promise<SaveResult> {
  const read = await readSpec(api, session, id);
  if (read.kind === 'locked') return { kind: 'locked' };
  if (read.kind === 'missing') return { kind: 'missing' };
  const current = extractSection(read.note.body ?? '', 'Decisiones') ?? '';
  const fecha = new Date().toISOString().slice(0, 10);
  const line = `- ${fecha} — **${pregunta}**: ${respuesta}`;
  const content = current === '' ? line : `${current}\n${line}`;
  return saveSection(api, session, id, 'Decisiones', content);
}
