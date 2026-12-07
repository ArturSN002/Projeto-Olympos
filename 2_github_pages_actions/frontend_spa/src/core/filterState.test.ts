import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllModuleFilters,
  clearModuleFilters,
  loadModuleFilters,
  renderActiveFilterChips,
  saveModuleFilters,
} from './filterState';

describe('filterState (Persistência Zero-PII & Chips Ativos)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  it('salva, carrega e limpa filtros por módulo e em lote no logout', () => {
    saveModuleFilters('servidores', { ente: 'NATAL', busca: 'professor', vazio: '' });
    expect(loadModuleFilters('servidores')).toEqual({ ente: 'NATAL', busca: 'professor' });

    saveModuleFilters('diario', { escopo: 'TODOS' });
    sessionStorage.setItem('olympos_diario_filters_v1', '{"escopo":"TODOS"}');
    sessionStorage.setItem('olympos_acervo_filters_OFICIO', '{"sortBy":"nome_asc"}');
    sessionStorage.setItem('manter_outra', '1');

    clearModuleFilters('servidores');
    expect(loadModuleFilters('servidores')).toBeNull();
    expect(loadModuleFilters('diario')).toEqual({ escopo: 'TODOS' });

    saveModuleFilters('vazio', { a: '   ' });
    expect(loadModuleFilters('vazio')).toBeNull();

    clearAllModuleFilters();
    expect(loadModuleFilters('diario')).toBeNull();
    expect(sessionStorage.getItem('olympos_diario_filters_v1')).toBeNull();
    expect(sessionStorage.getItem('olympos_acervo_filters_OFICIO')).toBeNull();
    expect(sessionStorage.getItem('manter_outra')).toBe('1');
  });

  it('renderActiveFilterChips oculta container vazio, renderiza com role=region, remove chip e escapa texto', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onRemove = vi.fn();
    const onClearAll = vi.fn();

    renderActiveFilterChips(container, [], onRemove, onClearAll);
    expect(container.classList.contains('hidden')).toBe(true);
    expect(container.style.display).toBe('none');

    renderActiveFilterChips(
      container,
      [
        { key: 'escopo', label: 'Escopo', value: '<img src=x data-xss="1">' },
        { key: 'busca', label: 'Busca', value: 'portaria' },
      ],
      onRemove,
      onClearAll,
      '3 resultado(s)',
    );

    expect(container.classList.contains('hidden')).toBe(false);
    expect(container.getAttribute('role')).toBe('region');
    expect(container.querySelectorAll('img').length).toBe(0);

    const chips = container.querySelectorAll('.olympos-filter-chip');
    expect(chips.length).toBe(2);
    expect(container.querySelector('.olympos-filter-chips-count')?.textContent).toBe('3 resultado(s)');

    const removeBtn = chips[0].querySelector<HTMLButtonElement>('.olympos-filter-chip-remove');
    expect(removeBtn?.getAttribute('aria-label')).toContain('Remover filtro Escopo');
    removeBtn?.click();
    expect(onRemove).toHaveBeenCalledWith('escopo');

    container.querySelector<HTMLButtonElement>('.olympos-filter-chips-clear')?.click();
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });
});
