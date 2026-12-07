// ==============================================================================
// OlymposDraftGuard — Autosave em sessionStorage com limpeza no logout (Onda 16)
// ==============================================================================

const DRAFT_PREFIX = 'olympos_draft:';

export interface DraftFieldSpec {
  id: string;
  prop?: 'value' | 'checked';
}

export interface BindDraftOptions {
  key: string;
  fields: DraftFieldSpec[];
  bannerHostId?: string;
  label?: string;
  title?: string;
  route?: string;
}

export interface ActiveDraftSummary {
  key: string;
  title: string;
  route: string;
  updatedAt: number;
}

const DEFAULT_DRAFT_META: Record<string, { title: string; route: string }> = {
  oficio_novo: { title: 'Ofício em rascunho', route: 'oficios' },
  chamado_novo: { title: 'Pendência interna em rascunho', route: 'chamados' },
  mural_pub: { title: 'Publicação do mural em rascunho', route: 'mural' },
  licenca_nova: { title: 'Cadastro de licença em rascunho', route: 'portarias' },
  agenda_evento: { title: 'Evento da agenda em rascunho', route: 'calendario' },
  escola_cadastro: { title: 'Cadastro de escola em rascunho', route: 'escolas' },
  inventario_entrada: { title: 'Entrada de estoque em rascunho', route: 'inventario' },
};

function emitDraftsChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent('olympos:drafts-changed'));
  } catch {
    // ignore
  }
}

function safeStorageGet(k: string): string | null {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
}

function safeStorageSet(k: string, v: string): void {
  try {
    sessionStorage.setItem(k, v);
  } catch {
    // quota / sandbox fallback
  }
}

function safeStorageRemove(k: string): void {
  try {
    sessionStorage.removeItem(k);
  } catch {
    // ignore
  }
}

export function clearDraft(key: string): void {
  safeStorageRemove(`${DRAFT_PREFIX}${key}`);
  const banner = document.getElementById(`olymposDraftBanner_${key}`);
  if (banner) banner.classList.add('hidden');
  emitDraftsChanged();
}

export function clearAllDrafts(): void {
  try {
    const toDelete: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(DRAFT_PREFIX)) {
        toDelete.push(k);
      }
    }
    toDelete.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
  document.querySelectorAll('.olympos-draft-banner').forEach((el) => el.classList.add('hidden'));
  emitDraftsChanged();
}

export function listActiveDrafts(): ActiveDraftSummary[] {
  const result: ActiveDraftSummary[] = [];
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const storageKey = sessionStorage.key(i);
      if (!storageKey || !storageKey.startsWith(DRAFT_PREFIX)) continue;
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        updatedAt?: unknown;
        title?: unknown;
        route?: unknown;
        values?: Record<string, unknown>;
      };
      if (!parsed || typeof parsed !== 'object' || !parsed.values) continue;
      const key = storageKey.slice(DRAFT_PREFIX.length);
      const fallback = DEFAULT_DRAFT_META[key];
      const title =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim()
          : fallback?.title || key;
      const route =
        typeof parsed.route === 'string' && parsed.route.trim()
          ? parsed.route.trim()
          : fallback?.route || '';
      const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
      result.push({ key, title, route, updatedAt });
    }
  } catch {
    // ignore
  }
  result.sort((a, b) => b.updatedAt - a.updatedAt);
  return result;
}

function ensureDraftBanner(opts: BindDraftOptions, onDiscard: () => void): HTMLElement | null {
  const bannerId = `olymposDraftBanner_${opts.key}`;
  let banner = document.getElementById(bannerId);
  if (banner) return banner;

  const host = opts.bannerHostId ? document.getElementById(opts.bannerHostId) : null;
  if (!host) return null;

  banner = document.createElement('div');
  banner.id = bannerId;
  banner.className = 'olympos-draft-banner hidden';
  banner.setAttribute('role', 'status');

  const msg = document.createElement('span');
  msg.textContent = opts.label || 'Rascunho restaurado automaticamente nesta sessão.';

  const btnDiscard = document.createElement('button');
  btnDiscard.type = 'button';
  btnDiscard.className = 'btn btn-ghost btn-sm';
  btnDiscard.textContent = 'Descartar rascunho';
  btnDiscard.addEventListener('click', () => {
    onDiscard();
  });

  banner.appendChild(msg);
  banner.appendChild(btnDiscard);
  host.insertBefore(banner, host.firstChild);
  return banner;
}

export function bindFormDraft(opts: BindDraftOptions): { clear: () => void } {
  const storageKey = `${DRAFT_PREFIX}${opts.key}`;

  const resetFieldsAndDraft = () => {
    clearDraft(opts.key);
    opts.fields.forEach((f) => {
      const el = document.getElementById(f.id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (!el) return;
      if (f.prop === 'checked' && 'checked' in el) {
        (el as HTMLInputElement).checked = false;
      } else {
        el.value = '';
      }
    });
  };

  // 1. Tenta restaurar rascunho existente sem sobrescrever preenchimentos manuais já presentes
  const rawSaved = safeStorageGet(storageKey);
  if (rawSaved) {
    try {
      const parsed = JSON.parse(rawSaved) as { values?: Record<string, string | boolean> };
      const values = parsed?.values || {};
      let restoredAny = false;
      opts.fields.forEach((f) => {
        const savedVal = values[f.id];
        if (savedVal === undefined || savedVal === '' || savedVal === false) return;
        const el = document.getElementById(f.id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
        if (!el) return;
        if (f.prop === 'checked' && 'checked' in el) {
          if (!(el as HTMLInputElement).checked && typeof savedVal === 'boolean') {
            (el as HTMLInputElement).checked = savedVal;
            restoredAny = true;
          }
        } else if (!el.value && typeof savedVal === 'string') {
          el.value = savedVal;
          restoredAny = true;
        }
      });

      if (restoredAny) {
        const banner = ensureDraftBanner(opts, resetFieldsAndDraft);
        if (banner) banner.classList.remove('hidden');
      }
    } catch {
      safeStorageRemove(storageKey);
    }
  }

  // 2. Vincula salvamento leve no input/change
  let timerId: number | null = null;
  const saveNow = () => {
    const values: Record<string, string | boolean> = {};
    let hasContent = false;
    opts.fields.forEach((f) => {
      const el = document.getElementById(f.id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (!el) return;
      if (f.prop === 'checked' && 'checked' in el) {
        const c = Boolean((el as HTMLInputElement).checked);
        values[f.id] = c;
        if (c) hasContent = true;
      } else {
        const v = String(el.value || '');
        values[f.id] = v;
        if (v.trim().length > 0) hasContent = true;
      }
    });

    if (!hasContent) {
      safeStorageRemove(storageKey);
      emitDraftsChanged();
      return;
    }
    safeStorageSet(
      storageKey,
      JSON.stringify({
        updatedAt: Date.now(),
        title: opts.title || opts.label || opts.key,
        route: opts.route || '',
        values,
      }),
    );
    emitDraftsChanged();
  };

  const scheduleSave = () => {
    if (timerId !== null) window.clearTimeout(timerId);
    timerId = window.setTimeout(saveNow, 250);
  };

  opts.fields.forEach((f) => {
    const el = document.getElementById(f.id);
    if (!el || (el as any).dataset?.draftBound === opts.key) return;
    (el as any).dataset.draftBound = opts.key;
    el.addEventListener('input', scheduleSave);
    el.addEventListener('change', scheduleSave);
  });

  return {
    clear: () => clearDraft(opts.key),
  };
}

const draftGuardApi = {
  bindFormDraft,
  clearDraft,
  clearAllDrafts,
  listActiveDrafts,
};

if (typeof window !== 'undefined') {
  window.OlymposDraftGuard = draftGuardApi;
}

export default draftGuardApi;
