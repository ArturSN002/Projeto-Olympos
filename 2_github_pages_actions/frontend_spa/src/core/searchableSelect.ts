/**
 * Hub Olympos V6.3 — Adaptador Lazy Tom Select
 * Mantém <select> nativo sincronizado para acessibilidade e compatibilidade RBAC/E2E.
 */
import type TomSelect from 'tom-select';

export interface SearchableSelectOptions {
  placeholder?: string;
  allowEmptyOption?: boolean;
  onChange?: (value: string) => void;
}

const instanceMap = new WeakMap<HTMLSelectElement, TomSelect>();
const activeInstances = new Set<TomSelect>();

export function closeAllSearchableSelects(except?: TomSelect): void {
  activeInstances.forEach((inst) => {
    if (inst === except) return;
    try {
      inst.close();
    } catch {
      // ignora instância removida do DOM
    }
  });
}

export async function enhanceSearchableSelect(
  selectEl: HTMLSelectElement | null,
  opts: SearchableSelectOptions = {},
): Promise<boolean> {
  if (
    !selectEl ||
    typeof document === 'undefined' ||
    !selectEl.dataset ||
    !document.body ||
    typeof document.body.contains !== 'function'
  ) {
    return false;
  }
  if (instanceMap.has(selectEl)) {
    syncSearchableSelect(selectEl);
    return true;
  }
  if (selectEl.dataset.tomSelectPending === '1') return false;
  selectEl.dataset.tomSelectPending = '1';

  try {
    const [{ default: TomSelectCtor }] = await Promise.all([
      import('tom-select'),
      import('tom-select/dist/css/tom-select.default.css'),
    ]);

    if (!document.body.contains(selectEl)) return false;

    if (selectEl.parentElement) {
      selectEl.parentElement.classList.add('olympos-ts-host');
    }

    const labelText = selectEl.getAttribute('aria-label')
      || selectEl.labels?.[0]?.textContent?.trim()
      || opts.placeholder
      || 'Filtrar opção...';

    const ts = new TomSelectCtor(selectEl, {
      create: false,
      maxOptions: 200,
      allowEmptyOption: opts.allowEmptyOption ?? true,
      placeholder: opts.placeholder || 'Buscar...',
      dropdownParent: 'body',
      wrapperClass: 'ts-wrapper olympos-ts-wrapper',
      dropdownClass: 'ts-dropdown olympos-ts-dropdown',
      controlInput: `<input aria-label="${labelText.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" />`,
      onDropdownOpen: () => {
        closeAllSearchableSelects(ts);
      },
      onChange: (val: string | string[]) => {
        const strVal = Array.isArray(val) ? String(val[0] || '') : String(val || '');
        if (opts.onChange) {
          opts.onChange(strVal);
        }
      },
    });

    // Tom Select redireciona o <label> para o controle pesquisável.
    selectEl.setAttribute('aria-label', labelText);
    selectEl.setAttribute('aria-hidden', 'true');
    instanceMap.set(selectEl, ts);
    activeInstances.add(ts);
    return true;
  } catch {
    return false;
  } finally {
    if (selectEl.dataset) {
      delete selectEl.dataset.tomSelectPending;
    }
  }
}

export function syncSearchableSelect(selectEl: HTMLSelectElement | null): void {
  if (!selectEl) return;
  const ts = instanceMap.get(selectEl);
  if (!ts) return;
  try {
    const currentValue = selectEl.value;
    ts.clearOptions();
    Array.from(selectEl.options).forEach((opt) => {
      ts.addOption({
        value: opt.value,
        text: opt.textContent || opt.value,
      });
    });
    ts.refreshOptions(false);
    if (currentValue) {
      ts.setValue(currentValue, true);
    }
  } catch {
    // ignora se instância já foi destruída
  }
}
