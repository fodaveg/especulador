/** Qué se dice al modelo y a la persona según cómo haya acabado una escritura. */
import type { SaveResult, UnreadableKind } from '../../specs/store';
import { done, problem, unresolved, type SpecToolOutcome } from './tool';

export const UNREADABLE: Readonly<Record<UnreadableKind, string>> = {
  locked: 'La spec está protegida en Hebra: no se puede leer ni modificar.',
  missing: 'La spec ya no existe.'
};

type Saved = Extract<SaveResult, { kind: 'saved' }>;
type Outcomes = { [Kind in SaveResult['kind']]: (result: Extract<SaveResult, { kind: Kind }>) => SpecToolOutcome };

export function saveOutcome(result: SaveResult, savedText: (saved: Saved) => string): SpecToolOutcome {
  const outcomes: Outcomes = {
    saved: (saved) => done(savedText(saved)),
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
    locked: () => problem(UNREADABLE.locked),
    missing: () => problem(UNREADABLE.missing)
  };
  return (outcomes[result.kind] as (result: SaveResult) => SpecToolOutcome)(result);
}
