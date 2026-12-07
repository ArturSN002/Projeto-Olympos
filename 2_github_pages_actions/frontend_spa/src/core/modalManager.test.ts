import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeModal, getActiveModal, openModal } from './modalManager';

function ensureDialogPolyfill(dialog: HTMLDialogElement): void {
  if (typeof dialog.showModal !== 'function') {
    Object.defineProperty(dialog, 'showModal', {
      configurable: true,
      value: () => {
        dialog.setAttribute('open', '');
      },
    });
  }
  if (typeof dialog.close !== 'function') {
    Object.defineProperty(dialog, 'close', {
      configurable: true,
      value: () => {
        dialog.removeAttribute('open');
      },
    });
  }
}

describe('modalManager (interoperabilidade Top Layer <dialog>)', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    const modalRoot = document.createElement('div');
    modalRoot.id = 'modal-root';
    document.body.appendChild(modalRoot);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('openModal e closeModal abrem/fecham <dialog> nativo e getActiveModal detecta Top Layer', () => {
    const dialog = document.createElement('dialog') as HTMLDialogElement;
    dialog.id = 'testeDialogNativo';
    ensureDialogPolyfill(dialog);
    document.getElementById('modal-root')?.appendChild(dialog);

    expect(getActiveModal()).toBeNull();

    openModal(dialog);
    expect(dialog.open || dialog.hasAttribute('open')).toBe(true);
    expect(getActiveModal()).toBe(dialog);

    closeModal(dialog);
    expect(dialog.open || dialog.hasAttribute('open')).toBe(false);
    expect(getActiveModal()).toBeNull();
  });

  it('prioriza <dialog open> no Top Layer acima de .modal-backdrop legado e respeita data-non-dismissible', () => {
    const legacy = document.createElement('div');
    legacy.id = 'legacyBackdrop';
    legacy.className = 'modal-backdrop';
    legacy.innerHTML = '<div class="modal-card"><button type="button">OK</button></div>';
    document.getElementById('modal-root')?.appendChild(legacy);

    openModal(legacy);
    expect(getActiveModal()).toBe(legacy);

    const dialog = document.createElement('dialog') as HTMLDialogElement;
    dialog.id = 'dialogTopLayer';
    dialog.setAttribute('data-non-dismissible', 'true');
    dialog.setAttribute('closedby', 'none');
    ensureDialogPolyfill(dialog);
    document.getElementById('modal-root')?.appendChild(dialog);

    openModal(dialog);
    expect(getActiveModal()).toBe(dialog);

    // Cancel (Esc) deve ser bloqueado quando data-non-dismissible="true"
    const cancelEv = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancelEv);
    expect(cancelEv.defaultPrevented).toBe(true);

    closeModal(dialog);
    expect(dialog.open || dialog.hasAttribute('open')).toBe(true);
    expect(getActiveModal()).toBe(dialog);

    // Fechamento programático autorizado com { force: true }
    closeModal(dialog, { force: true });
    expect(getActiveModal()).toBe(legacy);

    closeModal(legacy);
    expect(getActiveModal()).toBeNull();
  });
});
