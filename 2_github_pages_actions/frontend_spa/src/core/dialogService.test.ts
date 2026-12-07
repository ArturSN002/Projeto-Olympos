import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmarAcao, notificarAviso, solicitarTexto } from './dialogService';

describe('dialogService (<dialog> nativo)', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    const modalRoot = document.createElement('div');
    modalRoot.id = 'modal-root';
    document.body.appendChild(modalRoot);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('confirmarAcao cria <dialog role="alertdialog" closedby="any">, resolve true ao confirmar e remove do DOM', async () => {
    const promise = confirmarAcao({
      title: 'Excluir registro',
      message: 'Deseja continuar?',
      confirmLabel: 'Excluir',
      cancelLabel: 'Manter',
      danger: true,
    });

    const dialog = document.querySelector('dialog[role="alertdialog"]') as HTMLDialogElement | null;
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('closedby')).toBe('any');

    const cancelBtn = dialog?.querySelector('.modal-close-btn') as HTMLButtonElement | null;
    const confirmBtn = dialog?.querySelector('.btn-danger') as HTMLButtonElement | null;
    expect(cancelBtn?.hasAttribute('autofocus')).toBe(true);
    expect(confirmBtn).not.toBeNull();

    confirmBtn?.click();
    await expect(promise).resolves.toBe(true);
    expect(document.querySelector('dialog[role="alertdialog"]')).toBeNull();
  });

  it('confirmarAcao resolve false ao receber evento cancel (Escape)', async () => {
    const promise = confirmarAcao({
      title: 'Confirmar ação',
      message: 'Pressione Esc para cancelar',
    });

    const dialog = document.querySelector('dialog[role="alertdialog"]') as HTMLDialogElement;
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));

    await expect(promise).resolves.toBe(false);
    expect(document.querySelector('dialog[role="alertdialog"]')).toBeNull();
  });

  it('solicitarTexto bloqueia Enter durante composição IME e confirma quando finalizado', async () => {
    const promise = solicitarTexto({
      title: 'Justificativa',
      message: 'Informe o motivo',
      defaultValue: 'Ajuste cadastral',
    });

    const dialog = document.querySelector('dialog[role="alertdialog"]') as HTMLDialogElement;
    const input = dialog.querySelector('input.olympos-dialog-input') as HTMLInputElement;
    expect(input.hasAttribute('autofocus')).toBe(true);

    input.value = 'Texto em composição';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    expect(document.querySelector('dialog[role="alertdialog"]')).not.toBeNull();

    const ime229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    Object.defineProperty(ime229, 'keyCode', { value: 229 });
    input.dispatchEvent(ime229);
    expect(document.querySelector('dialog[role="alertdialog"]')).not.toBeNull();

    input.value = 'Motivo oficial confirmado';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false, bubbles: true }));

    await expect(promise).resolves.toBe('Motivo oficial confirmado');
  });

  it('solicitarTexto retorna null ao cancelar e notificarAviso usa closedby="closerequest"', async () => {
    const promptPromise = solicitarTexto({
      title: 'Entrada opcional',
      message: 'Digite algo',
    });
    const promptDialog = document.querySelector('dialog[role="alertdialog"]') as HTMLDialogElement;
    (promptDialog.querySelector('.modal-close-btn') as HTMLButtonElement).click();
    await expect(promptPromise).resolves.toBeNull();

    const alertPromise = notificarAviso('Aviso institucional', 'Operação concluída.');
    const alertDialog = document.querySelector('dialog[role="alertdialog"]') as HTMLDialogElement;
    expect(alertDialog.getAttribute('closedby')).toBe('closerequest');
    (alertDialog.querySelector('.btn-primary') as HTMLButtonElement).click();
    await expect(alertPromise).resolves.toBeUndefined();
  });
});
