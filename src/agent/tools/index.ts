/** El catálogo cerrado de herramientas del chat (specs/07). */
import type { ConversationTool } from '@fodaveg/soplo/chat';
import { askWithOptions } from './ask-options';
import { exportSpec } from './export-spec';
import { readActiveSpec, readLinkedNote } from './read-tools';
import type { PersonEvent, SpecTool, Turn } from './tool';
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

/** Las herramientas atadas a un turno, como las pide Soplo; lo que va a la persona sale por `tell`. */
export function conversationTools(turn: Turn, tell: (event: PersonEvent) => void): ConversationTool[] {
  return SPEC_TOOLS.map(({ def, run }) => ({
    def,
    async run(input) {
      const { person, ...outcome } = await run(input, turn);
      if (person) tell(person);
      return outcome;
    }
  }));
}
