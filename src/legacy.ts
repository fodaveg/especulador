/**
 * Lo que dejaron guardado las versiones con clave propia (hasta la 0.1.8): modelo, tope y gasto.
 * La clave del llavero no se toca: borrarla exigiría seguir pidiendo el permiso `secrets`.
 */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';

const OLD_SETTINGS = ['model', 'spendCapUsd', 'spendByDevice'];
const OLD_DEVICE_KEYS = ['device-id', 'spend'];

export async function forgetLegacyData({ storage }: HebraPluginApi): Promise<void> {
  for (const key of OLD_DEVICE_KEYS) storage.device.remove(key);
  const saved = await storage.settings.load<Record<string, unknown>>();
  if (!saved || !OLD_SETTINGS.some((key) => key in saved)) return;
  await storage.settings.save(Object.fromEntries(Object.entries(saved).filter(([key]) => !OLD_SETTINGS.includes(key))));
}
