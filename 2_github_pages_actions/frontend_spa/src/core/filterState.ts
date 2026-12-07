/**
 * Hub Olympos — Onda F11: Persistência Zero-PII de filtros por módulo e chips ativos removíveis.
 */

export interface ActiveFilterChip {
  key: string;
  label: string;
  value: string;
}

const FILTER_PREFIX = 'olympos_filters:';
const LEGACY_DIARIO_KEY = 'olympos_diario_filters_v1';
const LEGACY_ACERVO_PREFIX = 'olympos_acervo_filters_';

export function saveModuleFilters(moduleKey: string, state: Record<string, string>): void {
  if (!moduleKey) return;
  const cleaned: Record<string, string> = {};
  Object.entries(state || {}).forEach(([k, v]) => {
    const val = typeof v === 'string' ? v.trim() : '';
    if (val) cleaned[k] = val;
  });
  const storageKey = `${FILTER_PREFIX}${moduleKey}`;
  try {
    if (Object.keys(cleaned).length === 0) {
      sessionStorage.removeItem(storageKey);
    } else {
      sessionStorage.setItem(storageKey, JSON.stringify(cleaned));
    }
  } catch {
    // ignore storage failures
  }
}

export function loadModuleFilters(moduleKey: string): Record<string, string> | null {
  if (!moduleKey) return null;
  try {
    const raw = sessionStorage.getItem(`${FILTER_PREFIX}${moduleKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const out: Record<string, string> = {};
    Object.entries(parsed as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'string') out[k] = v;
    });
    return out;
  } catch {
    return null;
  }
}

export function clearModuleFilters(moduleKey: string): void {
  if (!moduleKey) return;
  try {
    sessionStorage.removeItem(`${FILTER_PREFIX}${moduleKey}`);
  } catch {
    // ignore
  }
}

export function clearAllModuleFilters(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (
        k &&
        (k.startsWith(FILTER_PREFIX) || k === LEGACY_DIARIO_KEY || k.startsWith(LEGACY_ACERVO_PREFIX))
      ) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function renderActiveFilterChips(
  container: HTMLElement | null,
  chips: ActiveFilterChip[],
  onRemove: (key: string) => void,
  onClearAll?: () => void,
  resultSummary?: string,
): void {
  if (!container) return;
  container.replaceChildren();

  if (!Array.isArray(chips) || chips.length === 0) {
    container.classList.add('hidden');
    container.style.display = 'none';
    return;
  }

  if (!container.getAttribute('role')) {
    container.setAttribute('role', 'region');
  }
  if (!container.getAttribute('aria-label')) {
    container.setAttribute('aria-label', 'Filtros ativos');
  }
  container.classList.remove('hidden');
  container.style.display = '';

  const listWrap = document.createElement('div');
  listWrap.className = 'olympos-filter-chips-list';

  chips.forEach((chip) => {
    const pill = document.createElement('span');
    pill.className = 'olympos-filter-chip';
    pill.dataset.filterKey = chip.key;

    const lbl = document.createElement('span');
    lbl.className = 'olympos-filter-chip-label';
    lbl.textContent = `${chip.label}: ${chip.value}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'olympos-filter-chip-remove';
    btn.setAttribute('aria-label', `Remover filtro ${chip.label}: ${chip.value}`);
    btn.textContent = '×';
    btn.addEventListener('click', () => onRemove(chip.key));

    pill.appendChild(lbl);
    pill.appendChild(btn);
    listWrap.appendChild(pill);
  });

  container.appendChild(listWrap);

  const metaWrap = document.createElement('div');
  metaWrap.className = 'olympos-filter-chips-meta';

  if (resultSummary && resultSummary.trim()) {
    const countEl = document.createElement('span');
    countEl.className = 'olympos-filter-chips-count';
    countEl.textContent = resultSummary.trim();
    metaWrap.appendChild(countEl);
  }

  if (typeof onClearAll === 'function') {
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'olympos-filter-chips-clear';
    clearBtn.textContent = 'Limpar filtros';
    clearBtn.addEventListener('click', () => onClearAll());
    metaWrap.appendChild(clearBtn);
  }

  if (metaWrap.childNodes.length > 0) {
    container.appendChild(metaWrap);
  }
}

const filterStateApi = {
  saveModuleFilters,
  loadModuleFilters,
  clearModuleFilters,
  clearAllModuleFilters,
  renderActiveFilterChips,
};

if (typeof window !== 'undefined') {
  window.OlymposFilterState = filterStateApi;
}
