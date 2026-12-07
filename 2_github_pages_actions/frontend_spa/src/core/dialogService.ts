// ==============================================================================
// OlymposDialog — Diálogos nativos <dialog> acessíveis no Top Layer (Onda F2)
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

/**
 * Fallback progressivo de light dismiss para navegadores sem suporte a `<dialog closedby>` (ex.: Safari/WebKit).
 * Testa posição do ponteiro em pointerdown + pointerup para evitar fechamento acidental ao arrastar seleção.
 */
export function attachDialogLightDismissFallback(
  dialog: HTMLDialogElement,
  onDismiss: () => void,
): () => void {
  if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (ev: PointerEvent): boolean => {
    const rect = dialog.getBoundingClientRect();
    return (
      ev.clientX < rect.left ||
      ev.clientX > rect.right ||
      ev.clientY < rect.top ||
      ev.clientY > rect.bottom
    );
  };

  let pressedOutside = false;
  const onPointerDown = (ev: PointerEvent): void => {
    pressedOutside = isOutside(ev);
  };
  const onPointerUp = (ev: PointerEvent): void => {
    const wasOutside = pressedOutside;
    pressedOutside = false;
    if (wasOutside && isOutside(ev)) {
      onDismiss();
    }
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
  };
}

function showDialogInternal<T>(
  mode: DialogMode,
  opts: DialogOptions,
  resolveVal: (confirmed: boolean, inputValue: string) => T,
): Promise<T> {
  return new Promise<T>((resolve) => {
    const idSuffix = ++dialogCounter;
    const titleId = `olymposDialogTitle_${idSuffix}`;
    const msgId = `olymposDialogMsg_${idSuffix}`;

    const dialog = document.createElement('dialog') as HTMLDialogElement;
    dialog.id = `olymposDialogModal_${idSuffix}`;
    dialog.className = 'olympos-native-dialog olympos-dialog-native';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', titleId);
    dialog.setAttribute('aria-describedby', msgId);
    dialog.setAttribute('closedby', mode === 'alert' ? 'closerequest' : 'any');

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
      inputEl.autofocus = true;
      inputEl.setAttribute('autofocus', '');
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
      if (mode === 'confirm' && opts.danger) {
        btnCancel.autofocus = true;
        btnCancel.setAttribute('autofocus', '');
      }
      actions.appendChild(btnCancel);
    }

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className =
      (opts.danger ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm') +
      (mode === 'alert' ? ' modal-close-btn' : '');
    btnConfirm.textContent = opts.confirmLabel || (mode === 'alert' ? 'Entendi' : 'Confirmar');
    if (mode === 'alert' || (mode === 'confirm' && !opts.danger)) {
      btnConfirm.autofocus = true;
      btnConfirm.setAttribute('autofocus', '');
    }
    actions.appendChild(btnConfirm);

    card.appendChild(actions);
    dialog.appendChild(card);
    ensureHost().appendChild(dialog);

    let settled = false;
    let detachFallback = () => {};

    const finish = (confirmed: boolean) => {
      if (settled) return;
      settled = true;
      detachFallback();
      dialog.returnValue = '';
      if (dialog.open && typeof dialog.close === 'function') {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute('open');
        }
      } else {
        dialog.removeAttribute('open');
      }
      dialog.remove();
      resolve(resolveVal(confirmed, inputEl ? inputEl.value : ''));
    };

    const closeWith = (confirmed: boolean) => {
      if (settled) return;
      dialog.returnValue = confirmed ? 'confirm' : 'cancel';
      if (dialog.open && typeof dialog.close === 'function') {
        try {
          dialog.close(dialog.returnValue);
          return;
        } catch {
          // fallback abaixo
        }
      }
      finish(confirmed);
    };

    dialog.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      finish(false);
    });

    dialog.addEventListener('close', () => {
      const ok = dialog.returnValue === 'confirm';
      dialog.returnValue = '';
      finish(ok);
    });

    if (mode !== 'alert') {
      detachFallback = attachDialogLightDismissFallback(dialog, () => closeWith(false));
    }

    if (inputEl) {
      inputEl.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (ev.isComposing || ev.keyCode === 229) {
            return;
          }
          closeWith(true);
        }
      });
    }

    if (btnCancel) {
      btnCancel.addEventListener('click', () => closeWith(false));
    }
    btnConfirm.addEventListener('click', () => closeWith(true));

    if (typeof dialog.showModal === 'function') {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute('open', '');
      }
    } else {
      dialog.setAttribute('open', '');
    }

    window.setTimeout(() => {
      if (settled) return;
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      } else if (mode === 'confirm' && opts.danger && btnCancel) {
        btnCancel.focus();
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
