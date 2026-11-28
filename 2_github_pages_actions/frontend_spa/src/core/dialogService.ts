// ==============================================================================
// OlymposDialog — Diálogos acessíveis não-bloqueantes (Onda 16 — V5.6)
// Substitui window.alert / window.confirm / window.prompt com WCAG 2.2 AA
// ==============================================================================

export interface DialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  defaultValue?: string;
  placeholder?: string;
}

type DialogMode = 'confirm' | 'prompt' | 'alert';

let dialogCounter = 0;

function ensureHost(): HTMLElement {
  return document.getElementById('modal-root') || document.body;
}

function showDialogInternal<T>(
  mode: DialogMode,
  opts: DialogOptions,
  resolveVal: (confirmed: boolean, inputValue: string) => T
): Promise<T> {
  return new Promise<T>((resolve) => {
    const idSuffix = ++dialogCounter;
    const titleId = `olymposDialogTitle_${idSuffix}`;
    const msgId = `olymposDialogMsg_${idSuffix}`;

    const overlay = document.createElement('div');
    overlay.id = `olymposDialogModal_${idSuffix}`;
    overlay.className = 'modal-backdrop olympos-dialog-backdrop';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', titleId);
    overlay.setAttribute('aria-describedby', msgId);

    const card = document.createElement('div');
    card.className = 'olympos-dialog-card';

    const titleEl = document.createElement('h3');
    titleEl.id = titleId;
    titleEl.className = 'olympos-dialog-title';
    titleEl.textContent = opts.title || 'Confirmação';

    const msgEl = document.createElement('p');
    msgEl.id = msgId;
    msgEl.className = 'olympos-dialog-msg';
    msgEl.textContent = opts.message || '';

    card.appendChild(titleEl);
    card.appendChild(msgEl);

    let inputEl: HTMLInputElement | null = null;
    if (mode === 'prompt') {
      inputEl = document.createElement('input');
      inputEl.type = 'text';
      inputEl.className = 'olympos-dialog-input';
      inputEl.value = opts.defaultValue || '';
      inputEl.placeholder = opts.placeholder || '';
      inputEl.setAttribute('aria-label', opts.title || 'Entrada de texto');
      card.appendChild(inputEl);
    }

    const actions = document.createElement('div');
    actions.className = 'olympos-dialog-actions';

    let btnCancel: HTMLButtonElement | null = null;
    if (mode !== 'alert') {
      btnCancel = document.createElement('button');
      btnCancel.type = 'button';
      btnCancel.className = 'btn btn-ghost btn-sm modal-close-btn';
      btnCancel.textContent = opts.cancelLabel || 'Cancelar';
      actions.appendChild(btnCancel);
    }

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className = (opts.danger ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm') + (mode === 'alert' ? ' modal-close-btn' : '');
    btnConfirm.textContent = opts.confirmLabel || (mode === 'alert' ? 'Entendi' : 'Confirmar');
    actions.appendChild(btnConfirm);

    card.appendChild(actions);
    overlay.appendChild(card);
    ensureHost().appendChild(overlay);

    let settled = false;
    const cleanup = (confirmed: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown, true);
      if (window.OlymposModalManager && typeof window.OlymposModalManager.closeModal === 'function') {
        window.OlymposModalManager.closeModal(overlay);
      }
      overlay.remove();
      resolve(resolveVal(confirmed, inputEl ? inputEl.value : ''));
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup(false);
      } else if (ev.key === 'Enter' && mode === 'prompt' && document.activeElement === inputEl) {
        ev.preventDefault();
        cleanup(true);
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    if (btnCancel) {
      btnCancel.addEventListener('click', () => cleanup(false));
    }
    btnConfirm.addEventListener('click', () => cleanup(true));
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay && mode !== 'alert') {
        cleanup(false);
      }
    });

    if (window.OlymposModalManager && typeof window.OlymposModalManager.openModal === 'function') {
      window.OlymposModalManager.openModal(overlay);
    }

    window.setTimeout(() => {
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      } else {
        btnConfirm.focus();
      }
    }, 0);
  });
}

export function confirmarAcao(opts: DialogOptions): Promise<boolean> {
  return showDialogInternal('confirm', opts, (ok) => Boolean(ok));
}

export function solicitarTexto(opts: DialogOptions): Promise<string | null> {
  return showDialogInternal('prompt', opts, (ok, val) => (ok ? val : null));
}

export function notificarAviso(title: string, message: string): Promise<void> {
  return showDialogInternal('alert', { title, message, confirmLabel: 'Entendi' }, () => undefined);
}

const dialogApi = {
  confirmarAcao,
  solicitarTexto,
  notificarAviso,
};

if (typeof window !== 'undefined') {
  window.OlymposDialog = dialogApi;
}

export default dialogApi;
