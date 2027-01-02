const MAX_LINES = 60;

/** Diff mínimo por líneas: recorta el principio y el final comunes y marca el medio con -/+. */
export function diffText(oldBody: string, newBody: string): string {
  const before = oldBody.split('\n');
  const after = newBody.split('\n');
  const shortest = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < shortest && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < shortest - prefix && before.at(-1 - suffix) === after.at(-1 - suffix)) suffix++;

  const lines = [
    ...before.slice(prefix, before.length - suffix).map((line) => `- ${line}`),
    ...after.slice(prefix, after.length - suffix).map((line) => `+ ${line}`)
  ];
  if (lines.length === 0) return '(sin cambios de texto)';
  if (lines.length <= MAX_LINES) return lines.join('\n');
  return [...lines.slice(0, MAX_LINES), `… y ${lines.length - MAX_LINES} líneas más`].join('\n');
}
