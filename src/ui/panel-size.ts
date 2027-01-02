/** El alto del panel del chat, según dónde lo pone Hebra. */
import { apiVersionAtLeast } from '../version';

export interface PanelSize {
  readonly fit: 'auto' | 'fill';
  /** El `height` de la raíz del panel. */
  readonly height: string;
}

/** Por debajo de este lado corto, la pantalla es de un teléfono. */
const PHONE_MAX_SIDE = 600;
/** Deja sitio a la cabecera de la hoja, a las pestañas y a un poco de la nota. */
const PHONE_SCREEN_SHARE = 0.6;

/**
 * - En un teléfono el panel es una hoja que mide lo que su contenido: ahí `fill` no tiene alto que
 *   llenar y el chat se queda en una línea, así que el alto lo pone el plugin.
 * - En la columna, desde la API 2.6 el marco puede ocupar todo el alto. Una Hebra anterior no lo
 *   ofrece y el panel cae a una altura fija (specs/05).
 */
export function panelSize(apiVersion: string, { width, height }: Pick<Screen, 'width' | 'height'>): PanelSize {
  if (Math.min(width, height) < PHONE_MAX_SIDE) {
    return { fit: 'auto', height: `${Math.round(height * PHONE_SCREEN_SHARE)}px` };
  }
  return apiVersionAtLeast(apiVersion, 2, 6) ? { fit: 'fill', height: '100%' } : { fit: 'auto', height: '780px' };
}
