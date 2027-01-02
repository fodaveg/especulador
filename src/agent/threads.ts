/**
 * Una conversación por spec: a un turno solo le llega lo hablado sobre la suya, para que lo dicho
 * de una no acabe escrito en otra. Lo hablado sin spec va aparte.
 */
import { ChatHistory } from './history';

/** Lo que el modelo sabe de una spec, o lo hablado sin ninguna. */
export interface SpecThread {
  readonly history: ChatHistory;
  /**
   * Las notas cuyo contenido ha entrado en la conversación. Solo crece: un turno que se sigue
   * enviando puede resumir lo leído en otro que ya se ha recortado.
   */
  readonly declared: Set<string>;
  /** Lo que el modelo tiene que saber en el próximo turno y no está en el historial. */
  news: string[];
}

const emptyThread = (): SpecThread => ({ history: new ChatHistory(), declared: new Set(), news: [] });

export class SpecThreads {
  #threads = new Map<string | null, SpecThread>();
  /** La spec de la que se habla; `undefined` hasta el primer turno. */
  #current: string | null | undefined;

  of(specId: string | null): SpecThread {
    const thread = this.#threads.get(specId) ?? emptyThread();
    this.#threads.set(specId, thread);
    return thread;
  }

  /** Empieza un turno sobre `specId`. `true` si el anterior hablaba de otra. */
  enter(specId: string | null): boolean {
    const changed = this.#current !== undefined && this.#current !== specId;
    this.#current = specId;
    return changed;
  }

  /**
   * El chat ha creado `specId` en un turno que empezó en `origin`. Lo hablado sin spec era sobre la
   * que acaba de nacer y se va con ella; lo hablado de otra spec se queda donde estaba.
   */
  created(specId: string, origin: string | null): void {
    const orphan = this.#threads.get(null);
    if (origin === null && orphan) {
      this.#threads.set(specId, orphan);
      this.#threads.delete(null);
    }
    this.#current = specId;
  }

  clear(): void {
    this.#threads.clear();
    this.#current = undefined;
  }
}
