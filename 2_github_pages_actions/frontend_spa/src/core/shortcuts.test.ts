import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  initShortcuts,
  isCompactDensityEnabled,
  setCompactDensity,
  toggleCompactDensity,
} from './shortcuts';

describe('shortcuts (Densidade Compacta e Ctrl+Enter)', () => {
  beforeEach(() => {
    localStorage.removeItem('olympos_density');
    document.documentElement.removeAttribute('data-density');
    document.body.innerHTML = '';
    initShortcuts();
  });

  afterEach(() => {
    localStorage.removeItem('olympos_density');
    document.documentElement.removeAttribute('data-density');
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('alterna e persiste densidade compacta e sincroniza o switch em Configurações', () => {
    document.body.innerHTML = `
      <input type="checkbox" id="configDensidadeCompactaToggle" aria-checked="false" />
    `;

    expect(isCompactDensityEnabled()).toBe(false);

    setCompactDensity(true, false);
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    expect(localStorage.getItem('olympos_density')).toBe('compact');
    expect(isCompactDensityEnabled()).toBe(true);

    const toggle = document.getElementById('configDensidadeCompactaToggle') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    const next = toggleCompactDensity();
    expect(next).toBe(false);
    expect(document.documentElement.getAttribute('data-density')).toBeNull();
    expect(localStorage.getItem('olympos_density')).toBe('comfortable');
    expect(toggle.checked).toBe(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('envia formulário padrão e alvo data-ctrl-enter-target via Ctrl+Enter', () => {
    const submitted = vi.fn((e: Event) => e.preventDefault());
    const quickClicked = vi.fn();

    document.body.innerHTML = `
      <form id="formPadrao">
        <input id="campoPadrao" type="text" />
        <button type="submit" class="btn btn-primary">Salvar</button>
      </form>
      <div class="surface-card" data-ctrl-enter-target="btnAcaoRapida">
        <textarea id="campoCard"></textarea>
        <button type="button" id="btnAcaoRapida" class="btn btn-primary">Gerar</button>
      </div>
    `;

    const form = document.getElementById('formPadrao') as HTMLFormElement;
    form.addEventListener('submit', submitted);
    const input = document.getElementById('campoPadrao') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(submitted).toHaveBeenCalledTimes(1);

    const btn = document.getElementById('btnAcaoRapida') as HTMLButtonElement;
    btn.addEventListener('click', quickClicked);
    const area = document.getElementById('campoCard') as HTMLTextAreaElement;
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(quickClicked).toHaveBeenCalledTimes(1);
  });

  it('bloqueia Ctrl+Enter durante IME e em ações destrutivas (.btn-danger / data-no-ctrl-enter)', () => {
    const blockedDangerSubmit = vi.fn((e: Event) => e.preventDefault());
    const blockedAttrSubmit = vi.fn((e: Event) => e.preventDefault());

    document.body.innerHTML = `
      <form id="formPerigoso">
        <input id="campoPerigoso" type="text" />
        <button type="submit" class="btn btn-danger">Excluir</button>
      </form>
      <form id="formBloqueado" data-no-ctrl-enter="true">
        <input id="campoBloqueado" type="text" />
        <button type="submit" class="btn btn-primary">Confirmar</button>
      </form>
    `;

    const f1 = document.getElementById('formPerigoso') as HTMLFormElement;
    const f2 = document.getElementById('formBloqueado') as HTMLFormElement;
    f1.addEventListener('submit', blockedDangerSubmit);
    f2.addEventListener('submit', blockedAttrSubmit);

    const i1 = document.getElementById('campoPerigoso') as HTMLInputElement;
    i1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(blockedDangerSubmit).not.toHaveBeenCalled();

    const i2 = document.getElementById('campoBloqueado') as HTMLInputElement;
    i2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(blockedAttrSubmit).not.toHaveBeenCalled();

    // Guarda IME em formulário comum também deve ser respeitada
    document.body.innerHTML = `
      <form id="formIme">
        <input id="campoIme" type="text" />
        <button type="submit" class="btn btn-primary">Enviar</button>
      </form>
    `;
    const imeSubmit = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('formIme')?.addEventListener('submit', imeSubmit);
    document
      .getElementById('campoIme')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, bubbles: true }));
    expect(imeSubmit).not.toHaveBeenCalled();
  });
});
