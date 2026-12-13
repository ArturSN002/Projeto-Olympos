import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pushToast, registerOlymposToastStack } from './olymposToastStack';
import { registerOlymposCopyChip } from './olymposCopyChip';
import { registerOlymposDropzone } from './olymposDropzone';

describe('Onda 23.5 — Web Components Nativos (<olympos-*>)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    registerOlymposToastStack();
    registerOlymposCopyChip();
    registerOlymposDropzone();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('<olympos-toast-stack> empilha até 4 notificações, expõe aria-live="polite" e fecha item ao clicar', () => {
    const stack = document.createElement('olympos-toast-stack');
    document.body.appendChild(stack);

    expect(stack.getAttribute('role')).toBe('region');
    expect(stack.getAttribute('aria-label')).toBe('Notificações do sistema');
    expect(stack.getAttribute('aria-live')).toBe('polite');
    if (Object.hasOwn(HTMLElement.prototype, 'popover')) {
      expect(stack.getAttribute('popover')).toBe('manual');
    }
    for (let i = 1; i <= 6; i += 1) {
      pushToast(`Aviso ${i}`, i % 2 === 0);
    }

    const items = stack.querySelectorAll('.olympos-toast-item');
    expect(items.length).toBe(4);
    expect(items[0].textContent).toContain('Aviso 3');
    expect(items[3].textContent).toContain('Aviso 6');

    const closeBtn = items[0].querySelector('.olympos-toast-close') as HTMLButtonElement | null;
    expect(closeBtn).not.toBeNull();
    closeBtn?.click();
    expect(items[0].classList.contains('is-leaving')).toBe(true);
  });

  it('<olympos-toast-stack> pausa auto-dismiss ao receber foco e retoma em focusout', async () => {
    vi.useFakeTimers();
    const item = pushToast('Toast com foco', false, 'info') as HTMLElement;
    const progress = item.querySelector('.olympos-toast-progress') as HTMLElement;

    item.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(progress.style.animationPlayState).toBe('paused');

    await vi.advanceTimersByTimeAsync(5_000);
    expect(item.classList.contains('is-leaving')).toBe(false);

    item.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(progress.style.animationPlayState).toBe('running');

    await vi.advanceTimersByTimeAsync(4_300);
    expect(item.classList.contains('is-leaving')).toBe(true);
    vi.useRealTimers();
  });

  it('<olympos-copy-chip> copia valor e exibe feedback "Copiado ✓"', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    document.body.innerHTML = `<olympos-copy-chip value="SMEB-PAT-2026-0001" label="SMEB-PAT-2026-0001"></olympos-copy-chip>`;
    const chip = document.querySelector('olympos-copy-chip');
    const btn = chip?.querySelector('button.olympos-copy-chip-btn') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toContain('SMEB-PAT-2026-0001');

    btn?.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(writeTextMock).toHaveBeenCalledWith('SMEB-PAT-2026-0001');
    expect(btn?.textContent).toBe('Copiado ✓');
    expect(btn?.classList.contains('is-copied')).toBe(true);
  });

  it('<olympos-dropzone> aprimora input[type="file"], mostra preview/nome e valida max-mb', async () => {
    const toastSpy = vi.fn();
    (window as any).OlymposApp = { showToast: toastSpy };

    document.body.innerHTML = `
      <olympos-dropzone max-mb="1" hint="Solte o arquivo">
        <input type="file" id="dzFileTest" accept=".pdf,.png" />
      </olympos-dropzone>
    `;
    await Promise.resolve();

    const input = document.getElementById('dzFileTest') as HTMLInputElement;
    const zone = document.querySelector('.olympos-dropzone-box');
    const status = document.querySelector('.olympos-dropzone-status');
    expect(zone).not.toBeNull();
    expect(input.classList.contains('olympos-dropzone-native-input')).toBe(true);

    const smallFile = new File(['conteudo'], 'comprovante.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: { 0: smallFile, length: 1, item: (i: number) => (i === 0 ? smallFile : null) },
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(status?.classList.contains('hidden')).toBe(false);
    expect(status?.textContent).toContain('comprovante.pdf');
    const remove = status?.querySelector<HTMLButtonElement>('.olympos-dropzone-clear');
    expect(remove).toBeTruthy();
    expect(zone?.contains(remove!)).toBe(false);
    remove?.click();
    expect(document.activeElement).toBe(zone);
    expect(status?.classList.contains('hidden')).toBe(true);

    const bigFile = new File([new Uint8Array(2 * 1024 * 1024)], 'grande.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: { 0: bigFile, length: 1, item: (i: number) => (i === 0 ? bigFile : null) },
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(toastSpy).toHaveBeenCalled();
    expect(status?.classList.contains('hidden')).toBe(true);
  });
});
