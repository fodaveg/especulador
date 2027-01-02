/** El catálogo cerrado de herramientas del chat (specs/07). */
import type { ConversationTool } from '@fodaveg/soplo/chat';
import { askWithOptions } from './ask-options';
import { exportSpec } from './export-spec';
import { readActiveSpec, readLinkedNote } from './read-tools';
import type { PersonEvent, SpecTool, Turn, Write } from './tool';
import { createSpecTool, insertMermaid, recordDecision, rewriteSection } from './write-tools';

export const SPEC_TOOLS: readonly SpecTool[] = [
  readActiveSpec,
  readLinkedNote,
  createSpecTool,
  rewriteSection,
  askWithOptions,
  recordDecision,
  insertMermaid,
  exportSpec
];

export interface ToolListeners {
  /** Lo que hay que contar a la persona. */
  tell(event: PersonEvent): void;
  /** Una nota cuyo contenido pasa a ir en la conversación. */
  include(noteId: string): void;
  /** Algo que ha quedado guardado, aunque el turno falle después. */
  wrote(write: Write): void;
}

/** Las herramientas atadas a un turno, como las pide Soplo. */
export function conversationTools(turn: Turn, { tell, include, wrote }: ToolListeners): ConversationTool[] {
  return SPEC_TOOLS.map(({ def, run }) => ({
    def,
    async run(input) {
      const { person, noteId, written, ...outcome } = await run(input, turn);
      if (written) wrote(written);
      if (noteId) include(noteId);
      if (person) tell(person);
      return outcome;
    }
  }));
}
