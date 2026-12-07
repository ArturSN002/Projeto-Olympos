/**
 * Hub Olympos — Padrão Universal de Tabelas & Ordenação (baseado em Servidores)
 * Garante que todas as tabelas utilizem `.table-wrapper.table-responsive > table.clean-table.table-responsive-cards`,
 * injeta `data-label` automático para cards mobile e habilita ordenação em colunas não-customizadas.
 */

import { yieldToMain } from './perfEngine';
import { anunciarLeitorTela } from './shortcuts';

const SKIP_SORT_COL_RE = /^(?:a[çc][õo]es|acesso|documento|detalhes)$/i;

function limparTextoCabecalho(th: HTMLElement): string {
  const clone = th.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.th-sort-indicator, .svg-icon-inline').forEach((n) => n.remove());
  return String(clone.textContent || th.textContent || '')
    .replace(/[▲▼↕⇅]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairValorOrdenavel(td: HTMLElement): { kind: 'num' | 'date' | 'str'; num: number; str: string } {
  const rawAttr = td.getAttribute('data-sort-value');
  const txt = String(rawAttr ?? td.textContent ?? '').replace(/\s+/g, ' ').trim();

  const mBrDate = txt.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (mBrDate) {
    const ts = Date.UTC(
      Number(mBrDate[3]),
      Number(mBrDate[2]) - 1,
      Number(mBrDate[1]),
      Number(mBrDate[4] || 0),
      Number(mBrDate[5] || 0)
    );
    return { kind: 'date', num: ts, str: txt };
  }

  const mIsoDate = txt.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mIsoDate) {
    const ts = Date.parse(txt);
    if (!Number.isNaN(ts)) {
      return { kind: 'date', num: ts, str: txt };
    }
  }

  const mNum = txt.replace(/\./g, '').replace(',', '.').match(/^-?\d+(?:\.\d+)?(?=\s*(?:%|h|ms|s|b|kb|mb)?$)/i);
  if (mNum) {
    const n = Number(mNum[0]);
    if (!Number.isNaN(n)) {
      return { kind: 'num', num: n, str: txt };
    }
  }

  return { kind: 'str', num: 0, str: txt };
}

export function compareSmartValues(aRaw: string, bRaw: string, dir: 'asc' | 'desc' = 'asc'): number {
  const factor = dir === 'desc' ? -1 : 1;
  const aTxt = String(aRaw || '').replace(/\s+/g, ' ').trim();
  const bTxt = String(bRaw || '').replace(/\s+/g, ' ').trim();
  if (!aTxt && !bTxt) return 0;
  if (!aTxt) return 1;
  if (!bTxt) return -1;
  return factor * aTxt.localeCompare(bTxt, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function getSectionRows(section: Element | null | undefined): HTMLTableRowElement[] {
  if (!section) return [];
  const sec = section as HTMLTableSectionElement;
  if (sec.rows && sec.rows.length > 0) return Array.from(sec.rows);
  return Array.from(section.querySelectorAll(':scope > tr'));
}

function getRowCells(row: HTMLTableRowElement | null | undefined): HTMLTableCellElement[] {
  if (!row) return [];
  if (row.cells && row.cells.length > 0) return Array.from(row.cells);
  return Array.from(row.querySelectorAll(':scope > td, :scope > th'));
}

export function enhanceTable(table: HTMLTableElement | null): void {
  if (!table || table.nodeName !== 'TABLE') return;

  if (table.classList.contains('table-clean')) {
    table.classList.remove('table-clean');
  }
  const parent = table.parentElement;
  table.classList.add('clean-table');
  table.classList.toggle('table-responsive-cards', !parent?.hasAttribute('data-table-scroll'));
  if (parent?.matches('.table-wrapper, .table-responsive, .pss-table-scroll')) {
    parent.classList.add('table-wrapper', 'table-responsive');
  }

  const tHeadEl = table.tHead || table.querySelector('thead');
  const headRow = getSectionRows(tHeadEl)[0] || null;
  if (!headRow) return;

  const thList = getRowCells(headRow);
  thList.forEach((th) => {
    const span = Number(th.getAttribute('colspan') || th.colSpan || 1);
    if (th.tagName === 'TH' && span === 1 && !th.getAttribute('scope')) {
      th.setAttribute('scope', 'col');
    }
  });
  const headers = thList.map(limparTextoCabecalho);

  const tbodies =
    table.tBodies && table.tBodies.length > 0
      ? Array.from(table.tBodies)
      : Array.from(table.querySelectorAll('tbody'));
  for (const tbody of tbodies) {
    const rows = getSectionRows(tbody);
    for (const row of rows) {
      const cells = getRowCells(row);
      if (cells.length === 1 && cells[0].hasAttribute('colspan')) continue;
      cells.forEach((td, idx) => {
        if (!td.getAttribute('data-label') && headers[idx]) {
          td.setAttribute('data-label', headers[idx]);
        }
      });
    }
  }

  if (table.getAttribute('data-custom-sort') === 'true' || table.dataset.tableStdSortBound === '1') {
    return;
  }
  table.dataset.tableStdSortBound = '1';

  thList.forEach((th, colIdx) => {
    const label = headers[colIdx] || '';
    const colSpanVal = Number(th.getAttribute('colspan') || th.colSpan || 1);
    if (!label || colSpanVal > 1 || SKIP_SORT_COL_RE.test(label) || th.querySelector('button, a, select, input')) {
      return;
    }

    th.classList.add('th-sortable');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table-sort-btn';
    button.append(...Array.from(th.childNodes));
    th.appendChild(button);

    if (!button.querySelector('.th-sort-indicator')) {
      const ind = document.createElement('span');
      ind.className = 'th-sort-indicator';
      ind.setAttribute('aria-hidden', 'true');
      ind.textContent = '↕';
      button.appendChild(ind);
    }

    const sortColumn = async () => {
      const tbody = (table.tBodies && table.tBodies[0]) || table.querySelector('tbody');
      if (!tbody) return;
      const rows = getSectionRows(tbody).filter((r) => {
        const c = getRowCells(r);
        return !(c.length === 1 && c[0].hasAttribute('colspan'));
      });
      if (rows.length <= 1) return;

      const nextDir: 'asc' | 'desc' = th.getAttribute('aria-sort') === 'ascending' ? 'desc' : 'asc';
      const factor = nextDir === 'asc' ? 1 : -1;

      thList.forEach((other) => {
        other.removeAttribute('aria-sort');
        const indEl = other.querySelector('.th-sort-indicator');
        if (indEl) indEl.textContent = '↕';
      });

      th.setAttribute('aria-sort', nextDir === 'asc' ? 'ascending' : 'descending');
      const activeInd = th.querySelector('.th-sort-indicator');
      if (activeInd) activeInd.textContent = nextDir === 'asc' ? '▲' : '▼';

      if (rows.length >= 150) {
        await yieldToMain();
      }

      rows.sort((ra, rb) => {
        const ca = getRowCells(ra)[colIdx] as HTMLElement | undefined;
        const cb = getRowCells(rb)[colIdx] as HTMLElement | undefined;
        if (!ca && !cb) return 0;
        if (!ca) return 1;
        if (!cb) return -1;
        const va = extrairValorOrdenavel(ca);
        const vb = extrairValorOrdenavel(cb);
        if (va.kind === vb.kind && (va.kind === 'num' || va.kind === 'date')) {
          return factor * (va.num - vb.num);
        }
        return factor * va.str.localeCompare(vb.str, 'pt-BR', { numeric: true, sensitivity: 'base' });
      });

      const frag = document.createDocumentFragment();
      rows.forEach((r) => frag.appendChild(r));
      tbody.appendChild(frag);
      anunciarLeitorTela(`Tabela ordenada por ${label} em ordem ${nextDir === 'asc' ? 'crescente' : 'decrescente'}.`);
    };

    button.addEventListener('click', () => {
      void sortColumn();
    });
  });
}

export function enhanceAll(root: ParentNode = document): void {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('table').forEach((tbl) => enhanceTable(tbl as HTMLTableElement));
}

let observerStarted = false;
let scheduledTimer: ReturnType<typeof setTimeout> | null = null;
const pendingTables = new Set<HTMLTableElement>();

function collectMutatedTables(node: Node): void {
  if (node.nodeType !== 1) return;
  const el = node as Element;
  if (el.nodeName === 'TABLE') {
    pendingTables.add(el as HTMLTableElement);
    return;
  }
  const closestTable = el.closest('table');
  if (closestTable) pendingTables.add(closestTable as HTMLTableElement);
  el.querySelectorAll('table').forEach((tbl) => pendingTables.add(tbl as HTMLTableElement));
}

export function initTableStandard(): void {
  if (typeof document === 'undefined') return;
  enhanceAll(document);

  if (observerStarted || typeof MutationObserver === 'undefined') return;
  observerStarted = true;
  const obs = new MutationObserver((records) => {
    for (const rec of records) {
      if (rec.target && rec.target.nodeType === 1) {
        const targetTable = (rec.target as Element).closest('table');
        if (targetTable) pendingTables.add(targetTable as HTMLTableElement);
      }
      rec.addedNodes.forEach((node) => collectMutatedTables(node));
    }
    if (pendingTables.size === 0) return;
    if (scheduledTimer) clearTimeout(scheduledTimer);
    scheduledTimer = setTimeout(() => {
      scheduledTimer = null;
      const snapshot = Array.from(pendingTables);
      pendingTables.clear();
      for (const tbl of snapshot) {
        if (tbl.isConnected) enhanceTable(tbl);
      }
    }, 80);
  });
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
  }
}

const tableStdApi = {
  enhanceTable,
  enhanceAll,
  initTableStandard,
  compareSmartValues
};

if (typeof window !== 'undefined') {
  (window as any).OlymposTableStandard = tableStdApi;
}

export default tableStdApi;
