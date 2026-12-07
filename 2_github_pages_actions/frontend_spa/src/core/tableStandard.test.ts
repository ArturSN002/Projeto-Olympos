import { afterEach, describe, expect, it, vi } from 'vitest';
import { compareSmartValues, enhanceTable, initTableStandard } from './tableStandard';

describe('Onda F8 — tableStandard incremental + ordenação acessível', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('injeta scope=col, data-label em células e ignora coluna Ações para ordenação', () => {
    document.body.innerHTML = `
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Pontuação</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Carlos</td>
              <td>8</td>
              <td><button type="button">Editar</button></td>
            </tr>
            <tr>
              <td>Ana</td>
              <td>10</td>
              <td><button type="button">Editar</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    const table = document.querySelector('table') as HTMLTableElement;
    enhanceTable(table);

    const ths = Array.from(table.querySelectorAll('thead th'));
    expect(ths[0].getAttribute('scope')).toBe('col');
    expect(ths[0].querySelector('button.table-sort-btn')).not.toBeNull();
    expect(ths[1].querySelector('button.table-sort-btn')).not.toBeNull();
    expect(ths[2].querySelector('button.table-sort-btn')).toBeNull();

    const firstRowCells = Array.from(table.querySelectorAll('tbody tr:first-child td'));
    expect(firstRowCells[0].getAttribute('data-label')).toBe('Nome');
    expect(firstRowCells[1].getAttribute('data-label')).toBe('Pontuação');
  });

  it('ordena valores numéricos e datas BR, alterna aria-sort e anuncia em #srLivePolite', async () => {
    const live = document.createElement('div');
    live.id = 'srLivePolite';
    document.body.appendChild(live);

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Prazo</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>Bruna</td><td>15/08/2026</td><td>20</td></tr>
          <tr><td>Alberto</td><td>02/03/2026</td><td>5</td></tr>
          <tr><td>Carla</td><td>10/05/2026</td><td>100</td></tr>
        </tbody>
      </table>
    `;
    document.body.appendChild(wrap);

    const table = wrap.querySelector('table') as HTMLTableElement;
    enhanceTable(table);

    const sortBtns = Array.from(table.querySelectorAll<HTMLButtonElement>('button.table-sort-btn'));

    // Ordenação numérica crescente e decrescente
    sortBtns[2].click();
    await new Promise((resolve) => setTimeout(resolve, 35));
    expect(sortBtns[2].closest('th')?.getAttribute('aria-sort')).toBe('ascending');
    expect(Array.from(table.querySelectorAll('tbody tr td:nth-child(3)')).map((c) => c.textContent)).toEqual([
      '5',
      '20',
      '100'
    ]);
    expect(live.textContent).toContain('Total');
    expect(live.textContent).toContain('crescente');

    sortBtns[2].click();
    await new Promise((resolve) => setTimeout(resolve, 35));
    expect(sortBtns[2].closest('th')?.getAttribute('aria-sort')).toBe('descending');
    expect(Array.from(table.querySelectorAll('tbody tr td:nth-child(3)')).map((c) => c.textContent)).toEqual([
      '100',
      '20',
      '5'
    ]);
    expect(live.textContent).toContain('decrescente');

    // Ordenação por data BR dd/mm/aaaa
    sortBtns[1].click();
    await Promise.resolve();
    expect(Array.from(table.querySelectorAll('tbody tr td:nth-child(2)')).map((c) => c.textContent)).toEqual([
      '02/03/2026',
      '10/05/2026',
      '15/08/2026'
    ]);

    expect(compareSmartValues('Item 2', 'Item 10', 'asc')).toBeLessThan(0);
  });

  it('aplica enhancement incrementalmente quando novas linhas ou tabelas entram no DOM via MutationObserver', async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    host.innerHTML = `
      <table>
        <thead><tr><th>Setor</th></tr></thead>
        <tbody></tbody>
      </table>
    `;
    document.body.appendChild(host);
    initTableStandard();

    const tbody = host.querySelector('tbody') as HTMLTableSectionElement;
    const tr = document.createElement('tr');
    tr.innerHTML = '<td>Gabinete SMEB</td>';
    tbody.appendChild(tr);

    await vi.advanceTimersByTimeAsync(100);
    expect(tr.querySelector('td')?.getAttribute('data-label')).toBe('Setor');
  });
});
