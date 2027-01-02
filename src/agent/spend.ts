/**
 * Lo gastado hoy en Mistral desde ESTE dispositivo: el tope es por dispositivo.
 *
 * - El total va en los ajustes, que Hebra relee en cada consulta: así dos ventanas suman en la
 *   misma cuenta. Como los ajustes viajan entre dispositivos, cada uno tiene su entrada.
 * - En `storage.device`, que no viaja, van el nombre del dispositivo y otra copia del total, por
 *   si los ajustes de otro dispositivo pisan los de aquí. Vale la más alta. Solo con ella no
 *   basta: cada ventana lee la copia de cuando arrancó, no lo que escribe la otra.
 */
import type { DailySpend, SpendStore } from '@fodaveg/soplo/core';
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import type { SettingsStore } from './settings';

const DEVICE_ID_KEY = 'device-id';
const OWN_COPY_KEY = 'spend';

type SpendByDevice = Readonly<Record<string, unknown>>;

export class DamagedSpendError extends Error {
  constructor() {
    super('El registro de lo gastado hoy está dañado y sin él no hay tope. Reinícialo en los ajustes de Especulador.');
    this.name = 'DamagedSpendError';
  }
}

const today = (): string => new Date().toISOString().slice(0, 10);

/** El registro leído, comprobado: uno que no se entiende no equivale a un día sin gasto. */
function checked(saved: unknown): DailySpend | null {
  if (saved === null || saved === undefined) return null;
  const { day, usd } = saved as Partial<DailySpend>;
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(String(day)) && typeof usd === 'number' && Number.isFinite(usd) && usd >= 0;
  if (!valid) throw new DamagedSpendError();
  return saved as DailySpend;
}

const spentOn = (day: string, spend: DailySpend | null): number => (spend?.day === day ? spend.usd : 0);

/** El nombre de este dispositivo en los ajustes; se inventa la primera vez. */
function deviceIdOf({ storage: { device } }: HebraPluginApi): string {
  const saved = device.get<string>(DEVICE_ID_KEY);
  if (saved) return saved;
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  const created = `${high.toString(36)}${low.toString(36)}`;
  device.set(DEVICE_ID_KEY, created);
  return created;
}

export class SpendLedger {
  readonly #deviceId: string;

  constructor(
    private readonly api: HebraPluginApi,
    private readonly settings: SettingsStore
  ) {
    // Al arrancar y no al primer gasto: la ventana que se abra después ya lo encuentra.
    this.#deviceId = deviceIdOf(api);
  }

  /** Lo gastado hoy, en USD. Lanza `DamagedSpendError` si no se puede saber. */
  async spentToday(): Promise<number> {
    return this.#spentOn(today(), (await this.settings.read()).spendByDevice);
  }

  /** Vuelve a contar desde cero en este dispositivo, también con el registro dañado. */
  reset(): Promise<void> {
    return this.#write(today(), () => 0);
  }

  /**
   * El almacén de UNA reserva. Soplo guarda totales y aquí se suma solo la diferencia: lo que
   * haya gastado otra ventana desde que se leyó no se pierde.
   */
  openStore(): SpendStore {
    let known: DailySpend | null = null;
    return {
      load: async () => {
        known = { day: today(), usd: await this.spentToday() };
        return known;
      },
      save: async ({ day, usd }) => {
        const added = usd - spentOn(day, known);
        await this.#write(day, (byDevice) => Math.max(0, this.#spentOn(day, byDevice) + added));
        known = { day, usd };
      }
    };
  }

  #spentOn(day: string, byDevice: SpendByDevice): number {
    const shared = checked(byDevice[this.#deviceId]);
    const own = checked(this.api.storage.device.get(OWN_COPY_KEY));
    return Math.max(spentOn(day, shared), spentOn(day, own));
  }

  #write(day: string, totalFrom: (byDevice: SpendByDevice) => number): Promise<void> {
    return this.settings.update(({ spendByDevice }) => {
      const spend = { day, usd: totalFrom(spendByDevice) };
      this.api.storage.device.set(OWN_COPY_KEY, spend);
      return { spendByDevice: { ...spendByDevice, [this.#deviceId]: spend } };
    });
  }
}
