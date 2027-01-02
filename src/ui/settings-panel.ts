/** Panel de Ajustes: la clave de Mistral, el modelo, el tope de gasto y lo gastado hoy. */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import {
  clearApiKey,
  isSpendCap,
  keyHint,
  MODEL_CHOICES,
  readApiKey,
  saveApiKey,
  type SettingsStore
} from '../agent/settings';
import { DamagedSpendError, type SpendLedger } from '../agent/spend';
import { errorText } from '../errors';
import { button, element } from './dom';

const USD = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

type Report = (text: string) => void;

let lastFieldId = 0;

/** Una fila: etiqueta, control (con lo que lleve al lado) y una línea de ayuda que se puede cambiar. */
function field(doc: Document, name: string, control: HTMLInputElement | HTMLSelectElement, ...extra: Node[]) {
  control.id = `esp-field-${++lastFieldId}`;
  const label = element(doc, 'label', 'esp-field-label', name);
  label.htmlFor = control.id;
  const hint = element(doc, 'p', 'esp-placeholder');
  hint.id = `${control.id}-hint`;
  control.setAttribute('aria-describedby', hint.id);
  const row = element(doc, 'div', 'esp-field-row', control, ...extra);
  return { root: element(doc, 'div', 'esp-field', label, row, hint), hint };
}

/** Hace `task` y enseña lo que devuelve, si devuelve algo; un fallo se dice en vez de perderse. */
function reporting(report: Report, task: () => Promise<string | void>): void {
  void task()
    .catch((error: unknown) => errorText(error))
    .then((text) => {
      if (text) report(text);
    });
}

function keyField(doc: Document, api: HebraPluginApi, report: Report): HTMLElement {
  const input = element(doc, 'input', 'esp-input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.placeholder = 'Pega aquí la clave';

  const showState = async (): Promise<void> => {
    const key = await readApiKey(api);
    row.hint.textContent = key
      ? `${keyHint(key)}. Está en el llavero de este dispositivo.`
      : 'Sin clave no se puede conversar. Se crea en console.mistral.ai y se guarda en el llavero.';
    remove.hidden = !key;
  };
  const save = button(doc, 'esp-button', () =>
    reporting(report, async () => {
      await saveApiKey(api, input.value);
      input.value = '';
      await showState();
      return 'Clave guardada. Ya puedes conversar.';
    }), 'Guardar');
  const remove = button(doc, 'esp-button', () =>
    reporting(report, async () => {
      await clearApiKey(api);
      await showState();
      return 'Clave quitada.';
    }), 'Quitar');
  const row = field(doc, 'Clave de Mistral', input, save, remove);
  reporting(report, showState);
  return row.root;
}

function modelField(doc: Document, store: SettingsStore, report: Report): HTMLElement {
  const select = element(doc, 'select', 'esp-select');
  for (const { id, label } of MODEL_CHOICES) {
    const option = element(doc, 'option', '', label);
    option.value = id;
    select.append(option);
  }
  select.addEventListener('change', () =>
    reporting(report, async () => {
      const model = select.value;
      await store.update(() => ({ model }));
      return 'Modelo guardado. Vale desde el siguiente mensaje.';
    })
  );
  const row = field(doc, 'Modelo', select);
  row.hint.textContent = 'Todos contestan desde los servidores europeos de Mistral.';
  reporting(report, async () => {
    select.value = (await store.read()).model;
  });
  return row.root;
}

/** Lo gastado hoy, en USD; `null` si el registro está dañado. */
async function readableSpend(ledger: SpendLedger): Promise<number | null> {
  try {
    return await ledger.spentToday();
  } catch (error) {
    if (error instanceof DamagedSpendError) return null;
    throw error;
  }
}

function spendCapField(doc: Document, store: SettingsStore, ledger: SpendLedger, report: Report): HTMLElement {
  const input = element(doc, 'input', 'esp-input');
  input.type = 'text';
  input.inputMode = 'decimal';
  const showState = async (): Promise<void> => {
    input.value = String((await store.read()).spendCapUsd).replace('.', ',');
    const spent = await readableSpend(ledger);
    reset.hidden = spent !== null;
    row.hint.textContent =
      spent === null
        ? 'El registro de lo gastado hoy está dañado. Reinícialo para seguir conversando.'
        : `Hoy llevas ${USD.format(spent)} USD en este dispositivo. El tope es por dispositivo: al llegar, el chat de aquí no envía nada más hasta mañana (hora UTC).`;
  };
  input.addEventListener('change', () =>
    reporting(report, async () => {
      const spendCapUsd = Number(input.value.trim().replace(',', '.'));
      if (!isSpendCap(spendCapUsd)) {
        await showState();
        return 'El tope tiene que ser un número mayor que cero. Se queda el que había.';
      }
      await store.update(() => ({ spendCapUsd }));
      await showState();
      return 'Tope guardado. Vale desde el siguiente mensaje.';
    })
  );
  const reset = button(doc, 'esp-button', () =>
    reporting(report, async () => {
      await ledger.reset();
      await showState();
      return 'Gasto de hoy reiniciado. Ya puedes conversar.';
    }), 'Reiniciar el gasto de hoy');
  reset.hidden = true;
  const row = field(doc, 'Tope de gasto por día (USD)', input, reset);
  reporting(report, showState);
  return row.root;
}

export function buildSettingsPanel(
  doc: Document,
  api: HebraPluginApi,
  store: SettingsStore,
  ledger: SpendLedger
): HTMLElement {
  const status = element(doc, 'p', 'esp-settings-status');
  status.setAttribute('role', 'status');
  const report: Report = (text) => {
    status.textContent = text;
  };
  return element(
    doc,
    'div',
    'esp-surface esp-settings',
    keyField(doc, api, report),
    modelField(doc, store, report),
    spendCapField(doc, store, ledger, report),
    status
  );
}
