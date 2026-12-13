import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandItem,
  closeCommandPalette,
  filterCommandItems,
  normalizeSearchText,
  openCommandPalette,
} from './commandPalette';
import { getActiveModal } from './modalManager';
import { openHelpModal } from './shortcuts';

describe('commandPalette & shortcuts (<dialog> nativo)', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    const modalRoot = document.createElement('div');
    modalRoot.id = 'modal-root';
    document.body.appendChild(modalRoot);
  });

  afterEach(() => {
    closeCommandPalette();
    const helpDialog = document.getElementById('modalAtalhosTeclado') as HTMLDialogElement | null;
    if (helpDialog?.open) {
      helpDialog.close();
    }
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('filterCommandItems normaliza acentos e encontra por título, subtítulo e keywords', () => {
    expect(normalizeSearchText('Diário Oficial SMEB')).toBe('diario oficial smeb');

    const items: CommandItem[] = [
      { id: '1', title: 'Emitir Novo Ofício', subtitle: 'Documentos', keywords: 'oficio redigir', run: vi.fn() },
      { id: '2', title: 'Consultar Diário Oficial', subtitle: 'FEMURN', keywords: 'jornal publicacao', run: vi.fn() },
    ];

    expect(filterCommandItems(items, 'diario').map((i) => i.id)).toEqual(['2']);
    expect(filterCommandItems(items, 'documentos').map((i) => i.id)).toEqual(['1']);
    expect(filterCommandItems(items, '').length).toBe(2);
  });

  it('openCommandPalette cria <dialog closedby="any">, registra em getActiveModal e aplica guarda IME no Enter', () => {
    const navMock = vi.fn();
    window.OlymposRouter = { navegarPara: navMock };

    openCommandPalette();

    const modal = document.getElementById('olymposCommandPaletteModal') as HTMLDialogElement | null;
    expect(modal).not.toBeNull();
    expect(modal?.tagName).toBe('DIALOG');
    expect(modal?.getAttribute('closedby')).toBe('any');
    expect(modal?.open || modal?.hasAttribute('open')).toBe(true);
    expect(getActiveModal()).toBe(modal);

    const input = document.getElementById('olymposCmdkInput') as HTMLInputElement;
    input.value = 'diario oficial';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    // Guarda IME: Enter durante composição não fecha nem executa o comando
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    expect(modal?.open || modal?.hasAttribute('open')).toBe(true);
    expect(navMock).not.toHaveBeenCalled();

    // Enter normal executa o comando ativo e fecha o diálogo
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false, bubbles: true }));
    expect(navMock).toHaveBeenCalledWith('diario-oficial');
    expect(modal?.open || modal?.hasAttribute('open')).toBe(false);
    expect(getActiveModal()).toBeNull();
  });

  it('expõe resultados e estado vazio sem executar comandos pelo botão de fechar', () => {
    openCommandPalette();
    const input = document.querySelector<HTMLInputElement>('#olymposCmdkInput')!;
    const close = document.querySelector<HTMLButtonElement>('.olympos-cmdk-close')!;
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-controls')).toBe('olymposCmdkList');
    input.value = 'termo-inexistente-000';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
    expect(document.querySelector('.olympos-cmdk-empty')?.classList.contains('hidden')).toBe(false);
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.getAttribute('aria-activedescendant')).toBe('olymposCmdkOpt_0');
    expect(document.querySelector('.olympos-cmdk-empty')?.classList.contains('hidden')).toBe(true);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    close.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    close.click();
    expect(getActiveModal()).toBeNull();
  });

  it('abre a lista de atalhos a partir da busca por comandos', () => {
    openCommandPalette();
    const input = document.querySelector<HTMLInputElement>('#olymposCmdkInput')!;
    input.value = 'atalhos de teclado';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(getActiveModal()?.id).toBe('modalAtalhosTeclado');
  });

  it('openHelpModal cria <dialog id="modalAtalhosTeclado" closedby="any"> e fecha pelo botão', () => {
    openHelpModal();

    const modal = document.getElementById('modalAtalhosTeclado') as HTMLDialogElement | null;
    expect(modal).not.toBeNull();
    expect(modal?.tagName).toBe('DIALOG');
    expect(modal?.getAttribute('closedby')).toBe('any');
    expect(modal?.getAttribute('aria-labelledby')).toBe('modalAtalhosTitulo');
    expect(modal?.open || modal?.hasAttribute('open')).toBe(true);
    expect(getActiveModal()).toBe(modal);

    const closeBtn = document.getElementById('btnFecharModalAtalhos') as HTMLButtonElement | null;
    expect(closeBtn).not.toBeNull();
    closeBtn?.click();

    expect(modal?.open || modal?.hasAttribute('open')).toBe(false);
    expect(getActiveModal()).toBeNull();
  });

  it('agrupa comandos por categoria, persiste recentes sem PII e atualiza aria-activedescendant', () => {
    const navMock = vi.fn();
    window.OlymposRouter = { navegarPara: navMock };
    localStorage.removeItem('olympos_cmdk_recent');

    openCommandPalette();

    const groupsBefore = Array.from(document.querySelectorAll('.olympos-cmdk-group')).map((el) =>
      el.textContent?.trim(),
    );
    expect(groupsBefore).toContain('Módulos');
    expect(groupsBefore).toContain('Preferências');
    expect(groupsBefore).not.toContain('Recentes');

    const input = document.getElementById('olymposCmdkInput') as HTMLInputElement;
    expect(input.getAttribute('aria-activedescendant')).toBe('olymposCmdkOpt_0');

    // Navega para o próximo item e executa
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(input.getAttribute('aria-activedescendant')).toBe('olymposCmdkOpt_1');

    // Busca específica para executar Diário Oficial e gravar no histórico recente
    input.value = 'diario oficial';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false, bubbles: true }));

    const stored = JSON.parse(localStorage.getItem('olympos_cmdk_recent') || '[]') as string[];
    expect(stored[0]).toBe('nav-diario');
    expect(stored.every((id) => typeof id === 'string')).toBe(true);

    // Reabre Command Palette e confirma grupo Recentes no topo
    openCommandPalette();
    const groupsAfter = Array.from(document.querySelectorAll('.olympos-cmdk-group')).map((el) =>
      el.textContent?.trim(),
    );
    expect(groupsAfter[0]).toBe('Recentes');
    localStorage.removeItem('olympos_cmdk_recent');
  });

  it('filterCommandItems prioriza correspondência no título antes de subtítulo e keywords', () => {
    const items: CommandItem[] = [
      { id: 'kw', title: 'Exportar Relatório', subtitle: 'Planilhas', keywords: 'oficio anexo', run: vi.fn() },
      { id: 'title', title: 'Novo Ofício', subtitle: 'Expediente', keywords: 'documento', run: vi.fn() },
    ];
    expect(filterCommandItems(items, 'oficio').map((i) => i.id)).toEqual(['title', 'kw']);
  });
});
