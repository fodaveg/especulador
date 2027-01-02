/** Panel de Ajustes: la clave de Mistral, el modelo, el tope de gasto y lo gastado hoy. */
import type { HebraPluginApi } from 'hebra-plugin-api/v2';
import { spendMeter } from '../agent/motor';
import {
  clearApiKey,
  isSpendCap,
  keyHint,
  MODEL_CHOICES,
  readApiKey,
  saveApiKey,
  type SettingsStore
} from '../agent/settings';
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
      await store.update({ model: select.value });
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

function spendCapField(doc: Document, store: SettingsStore, report: Report): HTMLElement {
  const input = element(doc, 'input', 'esp-input');
  input.type = 'text';
  input.inputMode = 'decimal';
  const showState = async (): Promise<void> => {
    const settings = await store.read();
    input.value = String(settings.spendCapUsd).replace('.', ',');
    const spent = await spendMeter(settings, store).spentToday();
    row.hint.textContent = `Hoy llevas ${USD.format(spent)} USD. Al llegar al tope, el chat no envía nada más hasta mañana (hora UTC).`;
  };
  input.addEventListener('change', () =>
    reporting(report, async () => {
      const spendCapUsd = Number(input.value.trim().replace(',', '.'));
      if (!isSpendCap(spendCapUsd)) {
        await showState();
        return 'El tope tiene que ser un número mayor que cero. Se queda el que había.';
      }
      await store.update({ spendCapUsd });
      await showState();
      return 'Tope guardado. Vale desde el siguiente mensaje.';
    })
  );
  const row = field(doc, 'Tope de gasto por día (USD)', input);
  reporting(report, showState);
  return row.root;
}

export function buildSettingsPanel(doc: Document, api: HebraPluginApi, store: SettingsStore): HTMLElement {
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
    spendCapField(doc, store, report),
    status
  );
}
