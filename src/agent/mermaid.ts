/**
 * Mermaid en el plugin (ESP-6, ESP-10): validación real con el parser de `mermaid`
 * antes de insertar un bloque en la spec. Si el código no es válido, la tool no
 * inserta nada y devuelve el error para que el modelo lo corrija.
 *
 * El render del diagrama lo hace el CORE de Hebra en la nota (el editor), no el
 * plugin: por eso aquí solo queda la validación. El import de mermaid es PEREZOSO
 * (import dinámico): pesa ~7 MB y no debe cargarse al arrancar ni en los tests de
 * Node que no tocan diagramas.
 */

type Mermaid = typeof import('mermaid').default;

let mermaidPromise: Promise<Mermaid> | null = null;

async function ensureInitialized(): Promise<Mermaid> {
  mermaidPromise ??= (async () => {
    const mermaid = (await import('mermaid')).default;
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
    return mermaid;
  })();
  return mermaidPromise;
}

export type MermaidValidation = { ok: true } | { ok: false; error: string };

export async function validateMermaid(code: string): Promise<MermaidValidation> {
  const mermaid = await ensureInitialized();
  try {
    await mermaid.parse(code);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
