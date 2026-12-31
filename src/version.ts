/**
 * ¿La versión de API que implementa el anfitrión es al menos `major.minor`?
 * Para campos opt-in de la API (p. ej. `fit: 'fill'` desde la 2.6.0): si el
 * anfitrión no los implementa, el plugin no los pide y degrada con gracia en
 * vez de exigir una versión mínima en el manifiesto.
 */
export function apiVersionAtLeast(version: string, major: number, minor: number): boolean {
  const match = /^(\d+)\.(\d+)/.exec(version);
  if (!match) return false;
  const vMajor = Number(match[1]);
  const vMinor = Number(match[2]);
  return vMajor > major || (vMajor === major && vMinor >= minor);
}
