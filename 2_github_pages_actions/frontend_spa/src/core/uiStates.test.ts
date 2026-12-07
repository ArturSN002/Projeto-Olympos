import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderTableEmptyState, renderTableSkeletonRows, setButtonBusy } from './uiStates';

describe('uiStates (Empty State, Skeleton Rows e Busy Button)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renderTableEmptyState renderiza estado vazio com ações clicáveis', () => {
    const table = document.createElement('table');
    const tbody = document.createElement('tbody');
    table.appendChild(tbody);
    document.body.appendChild(table);

    const onAction = vi.fn();
    const onSecondary = vi.fn();

    renderTableEmptyState(tbody, {
      colspan: 5,
      title: 'Nenhum registro localizado',
      description: 'Ajuste os filtros aplicados para visualizar os registros.',
      actionLabel: 'Limpar filtros',
      actionId: 'btnLimparTeste',
      onAction,
      secondaryActionLabel: 'Atualizar',
      secondaryActionId: 'btnAtualizarTeste',
      onSecondaryAction: onSecondary,
    });

    const td = tbody.querySelector('td');
    expect(td?.colSpan).toBe(5);
    expect(tbody.querySelector('.empty-state-title')?.textContent).toBe('Nenhum registro localizado');
    expect(tbody.querySelector('.empty-state-desc')?.textContent).toContain('Ajuste os filtros');

    document.getElementById('btnLimparTeste')?.click();
    document.getElementById('btnAtualizarTeste')?.click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it('renderTableSkeletonRows gera linhas placeholder com aria-hidden', () => {
    const table = document.createElement('table');
    const tbody = document.createElement('tbody');
    table.appendChild(tbody);

    renderTableSkeletonRows(tbody, 4, 3);
    const rows = tbody.querySelectorAll('tr');
    expect(rows.length).toBe(3);
    expect(rows[0].getAttribute('aria-hidden')).toBe('true');
    expect(rows[0].querySelectorAll('td .olympos-skeleton-line').length).toBe(4);
  });

  it('setButtonBusy alterna aria-busy, disabled, classe .is-busy e restaura rótulo original', () => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Salvar registro';

    setButtonBusy(btn, true, 'Salvando...');
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(btn.classList.contains('is-busy')).toBe(true);
    expect(btn.textContent).toBe('Salvando...');

    setButtonBusy(btn, false);
    expect(btn.disabled).toBe(false);
    expect(btn.hasAttribute('aria-busy')).toBe(false);
    expect(btn.classList.contains('is-busy')).toBe(false);
    expect(btn.textContent).toBe('Salvar registro');
  });
});
