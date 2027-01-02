/** Qué se dice al modelo y a la persona según cómo haya acabado una escritura. */
import { conflictCopyText, type SaveResult } from '../../specs/store';
import { saved, unreadable, unresolved, type SpecToolOutcome } from './tool';

type Saved = Extract<SaveResult, { kind: 'saved' }>;
type Outcomes = { [Kind in SaveResult['kind']]: (result: Extract<SaveResult, { kind: Kind }>) => SpecToolOutcome };

const withoutPerson = ({ person, ...outcome }: SpecToolOutcome): SpecToolOutcome => outcome;

export function saveOutcome(
  result: SaveResult,
  noteId: string,
  savedText: (saved: Saved) => string
): SpecToolOutcome {
  const outcomes: Outcomes = {
    // Lo repetido ya se le contó a la persona: solo contesta al modelo.
    saved: (result) => {
      const outcome = saved(noteId, savedText(result));
      return result.repeated ? withoutPerson(outcome) : outcome;
    },
    unseen: () =>
      unresolved('NO se ha escrito nada: todavía no has leído esta spec. Usa leer_spec_activa y vuelve a intentarlo.'),
    // `prepared` cierra el turno: la palabra es de la persona.
    conflict: ({ conflict }) => ({
      status: 'prepared',
      output:
        'NO se ha escrito nada: la persona cambió la nota después de tu última lectura. Ya está viendo el diff y elegirá qué texto se queda.',
      person: { type: 'conflict', conflict }
    }),
    pending: () =>
      unresolved('NO se ha escrito nada: la persona todavía tiene que decidir sobre tu cambio anterior en esta spec.'),
    decisions: ({ copyOf }) => ({
      ...unresolved(
        'NO se ha escrito nada: ese cambio tocaba la sección Decisiones, que solo cambia con registrar_decision. Vuelve a leer la spec con leer_spec_activa antes de escribir en ella.'
      ),
      ...(copyOf !== undefined && { person: { type: 'problem', text: conflictCopyText(copyOf) } })
    }),
    locked: unreadable,
    missing: unreadable
  };
  return (outcomes[result.kind] as (result: SaveResult) => SpecToolOutcome)(result);
}
