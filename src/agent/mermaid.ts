/**
 * Mermaid en el plugin (ESP-6): validación real con el parser de `mermaid` antes de
 * insertar un bloque en la spec, y render a SVG en el panel de lectura.
 *
 * - `validateMermaid` usa `mermaid.parse`: si el código no es válido, la tool no
 *   inserta nada y devuelve el error para que el modelo lo corrija.
 * - `renderMermaidBlocks` sustituye los bloques `.esp-mermaid` del panel por el SVG
 *   renderizado. El SVG se inserta con innerHTML porque es generado por Mermaid con
 *   `securityLevel: 'strict'` (sanitiza las etiquetas del diagrama); nunca se inserta
 *   HTML del usuario directamente.
 *
 * El import de mermaid es PEREZOSO (import dinámico dentro de ensureInitialized):
 * pesa ~7 MB y no debe cargarse al arrancar el plugin ni al importar los módulos
 * en los tests de Node que no tocan diagramas.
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

export async function renderMermaidBlocks(root: HTMLElement): Promise<void> {
  const blocks = root.querySelectorAll('.esp-mermaid');
  if (blocks.length === 0) return;
  const mermaid = await ensureInitialized();
  let index = 0;
  for (const el of Array.from(blocks)) {
    const code = el.textContent ?? '';
    try {
      const { svg } = await mermaid.render(`esp-mermaid-${index++}`, code);
      const div = el.ownerDocument.createElement('div');
      div.className = 'esp-mermaid-svg';
      div.innerHTML = svg;
      el.replaceWith(div);
    } catch (error) {
      el.classList.add('esp-mermaid-error');
      const note = el.ownerDocument.createElement('p');
      note.className = 'esp-placeholder';
      note.textContent = `Diagrama no válido: ${error instanceof Error ? error.message : String(error)}`;
      el.after(note);
    }
  }
}
