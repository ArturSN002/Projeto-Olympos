/**
 * Hub Olympos V5.9 — Página Modular 9: Busca Global Recursiva Multi-Ano (2025–2026)
 */
interface BuscaItem {
  ano?: string;
  setor?: string;
  dataCriacao?: string;
  dataModificacao?: string;
  nome?: string;
  url?: string;
}

let resultadosCache: BuscaItem[] = [];
let sortModeBusca = 'data_desc';
let paginaAtual = 1;
const ITENS_POR_PAGINA = 15;
let buscaRequestSeq = 0;
let authCleanupBound = false;

function getCurrentSessionKey(): string {
  const sess = window.OlymposApp?.getSession?.();
  if (!sess) return '';
  const uid = String(sess.user?.id || sess.profile?.id || sess.id || sess.email || sess.usuario || '');
  const role = String(sess.perfil?.id || sess.profile?.role || '').toUpperCase();
  return uid || role ? `${uid}:${role}` : '';
}

function podeConsultarAcervoFailClosed(): boolean {
  const sess = window.OlymposApp?.getSession?.();
  const role = String(sess?.perfil?.id || sess?.profile?.role || '').toUpperCase();
  if (!sess || !(sess.perfil || sess.user || sess.token) || !role || role === 'VISITANTE') {
    return false;
  }
  try {
    const ctx = window.OlymposRbac?.getContextoAtual?.() as Record<string, any> | undefined;
    if (ctx && (ctx.erroPermissao || ctx.autenticado === false || ctx.ativo === false)) {
      return false;
    }
    if (typeof window.OlymposApp?.podeAcessarPagina !== 'function') return false;
    return window.OlymposApp.podeAcessarPagina('busca') === true;
  } catch {
    return false;
  }
}

export function limparEstado(motivoBloqueio?: string): void {
  buscaRequestSeq += 1;
  resultadosCache = [];
  paginaAtual = 1;
  sortModeBusca = 'data_desc';

  const inEl = document.getElementById('pageBuscaInput') as HTMLInputElement | null;
  if (inEl) inEl.value = '';
  const anoEl = document.getElementById('pageBuscaAnoSelect') as HTMLSelectElement | null;
  if (anoEl) anoEl.value = 'TODOS';
  const sortEl = document.getElementById('pageBuscaSortSelect') as HTMLSelectElement | null;
  if (sortEl) sortEl.value = 'data_desc';
  const btn = document.getElementById('pageBuscaExecBtn') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = false;
    btn.textContent = 'Pesquisar';
  }
  const statusMsg = document.getElementById('pageBuscaStatusMsg');
  if (statusMsg) {
    statusMsg.textContent =
      motivoBloqueio || 'Digite um termo ou selecione um filtro rápido para pesquisar nas pastas oficiais.';
  }
  const tbody = document.getElementById('pageBuscaTableBody');
  if (tbody) {
    const msg = motivoBloqueio
      ? window.OlymposApp.escapeHtml(motivoBloqueio)
      : 'Nenhuma pesquisa executada nesta sessão.';
    tbody.innerHTML = `<tr><td colspan="5" class="text-muted text-center ol-table-empty-cell">${msg}</td></tr>`;
  }
  ocultarPaginacao();

  try {
    const rawFilters = localStorage.getItem('olympos_filters_v1');
    if (rawFilters) {
      const parsed = JSON.parse(rawFilters);
      if (parsed && typeof parsed === 'object' && 'busca' in parsed) {
        delete parsed.busca;
        localStorage.setItem('olympos_filters_v1', JSON.stringify(parsed));
      }
    }
  } catch {
    // ignora erro de storage
  }
  try {
    const rawRecents = localStorage.getItem('olympos_cmdk_recent');
    if (rawRecents) {
      const parsed = JSON.parse(rawRecents);
      if (Array.isArray(parsed)) {
        localStorage.setItem(
          'olympos_cmdk_recent',
          JSON.stringify(parsed.filter((id) => id !== 'nav-busca'))
        );
      }
    }
  } catch {
    // ignora erro de storage
  }
}

function ocultarPaginacao(): void {
  const bar = document.getElementById('buscaPaginacaoBar');
  if (bar) bar.classList.add('hidden');
}

function parseDataBuscaTs(item: BuscaItem): number {
  const raw = String((item && (item.dataCriacao || item.dataModificacao)) || '').trim();
  const mBr = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (mBr) return Date.UTC(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
  const ts = Date.parse(raw);
  return isNaN(ts) ? 0 : ts;
}

function ordenarResultadosBusca(lista: BuscaItem[]): BuscaItem[] {
  const modo = String(sortModeBusca || 'data_desc');
  const cmp = (a: unknown, b: unknown) =>
    String(a || '').localeCompare(String(b || ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
  const copia = (lista || []).slice();
  copia.sort((a, b) => {
    if (modo === 'data_asc') return parseDataBuscaTs(a) - parseDataBuscaTs(b) || cmp(a.nome, b.nome);
    if (modo === 'nome_asc') return cmp(a.nome, b.nome);
    if (modo === 'nome_desc') return cmp(b.nome, a.nome);
    if (modo === 'setor_asc') return cmp(a.setor, b.setor) || cmp(a.nome, b.nome);
    if (modo === 'setor_desc') return cmp(b.setor, a.setor) || cmp(a.nome, b.nome);
    if (modo === 'ano_asc') return Number(a.ano || 0) - Number(b.ano || 0) || cmp(a.nome, b.nome);
    if (modo === 'ano_desc') return Number(b.ano || 0) - Number(a.ano || 0) || parseDataBuscaTs(b) - parseDataBuscaTs(a);
    return parseDataBuscaTs(b) - parseDataBuscaTs(a) || cmp(a.nome, b.nome);
  });
  return copia;
}

function atualizarIndicadoresSortBusca(): void {
  const tbl = document.getElementById('pageBuscaTable');
  if (!tbl) return;
  const parts = String(sortModeBusca || 'data_desc').split('_');
  const colAtiva = parts[0];
  const dirAtiva = parts[1] === 'desc' ? 'descending' : 'ascending';
  tbl.querySelectorAll('th[data-busca-sort]').forEach((th) => {
    const c = th.getAttribute('data-busca-sort');
    const ind = th.querySelector('.th-sort-indicator');
    if (c === colAtiva) {
      th.setAttribute('aria-sort', dirAtiva);
      if (ind) ind.textContent = dirAtiva === 'ascending' ? '▲' : '▼';
    } else {
      th.setAttribute('aria-sort', 'none');
      if (ind) ind.textContent = '↕';
    }
  });
}

function renderizarResultados(): void {
  const tbody = document.getElementById('pageBuscaTableBody');
  if (!tbody) return;

  const ordenada = ordenarResultadosBusca(resultadosCache);
  atualizarIndicadoresSortBusca();

  if (!Array.isArray(ordenada) || ordenada.length === 0) {
    ocultarPaginacao();
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-muted text-center ol-table-empty-cell">' +
        '<div id="buscaUi5EmptyState" class="ol-empty-card" role="status">' +
          '<span class="ol-empty-card-icon svg-icon-inline" data-icon="search" aria-hidden="true"></span>' +
          '<h3 class="ol-empty-card-title">Nenhum documento encontrado</h3>' +
          '<p class="ol-empty-card-desc">Nenhum documento encontrado para os termos informados.</p>' +
        '</div>' +
      '</td></tr>';
    window.OlymposApp?.hydrateVectorIcons?.(tbody);
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(ordenada, paginaAtual, ITENS_POR_PAGINA)
      : { items: ordenada, paginaAtual: 1, totalPaginas: 1, totalItens: ordenada.length, inicio: 1, fim: ordenada.length };
  paginaAtual = pag.paginaAtual;

  tbody.replaceChildren();
  pag.items.forEach((item: BuscaItem) => {
    const tr = document.createElement('tr');
    const dt = item.dataCriacao || item.dataModificacao || '--';
    const url = item.url || '';

    tr.innerHTML =
      `<td data-label="Ano"><span class="pill-badge ${item.ano === '2026' ? 'pill-green' : 'pill-blue'}">${window.OlymposApp.escapeHtml(item.ano || '2026')}</span></td>` +
      `<td data-label="Setor" style="font-size:12.5px; font-weight:600; color:var(--text-secondary);">${window.OlymposApp.escapeHtml(item.setor || '')}</td>` +
      `<td data-label="Criação" style="font-family:var(--font-mono); font-size:12px; color:var(--text-muted);">${window.OlymposApp.escapeHtml(dt)}</td>` +
      `<td data-label="Título do Arquivo" style="font-weight:600; color:var(--text-main);">${window.OlymposApp.escapeHtml(item.nome || '')}</td>` +
      '<td data-label="Acesso" class="text-right"><div class="button-group" style="justify-content:flex-end;">' +
      (url ? '<button type="button" class="btn btn-ghost btn-sm btn-copy-search-url">Copiar</button>' : '') +
      (url ? `<a href="${window.OlymposApp.escapeHtml(url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Abrir ↗</a>` : '') +
      '</div></td>';

    const copyBtn = tr.querySelector('.btn-copy-search-url');
    if (copyBtn && url) {
      copyBtn.addEventListener('click', () => {
        window.OlymposApp.copiarTexto(url, 'Link de ' + (item.nome || 'documento'));
      });
    }

    tbody.appendChild(tr);
  });

  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const pagRes = window.OlymposPagination.renderizarControles({
      barEl: 'buscaPaginacaoBar',
      containers: 'buscaPaginacaoControles',
      infoEl: 'buscaPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual,
      itensPorPagina: ITENS_POR_PAGINA,
      rotuloItem: 'documentos',
      onPageChange: (novaPagina: number) => {
        paginaAtual = novaPagina;
        renderizarResultados();
      }
    });
    paginaAtual = pagRes.paginaAtual;
  }
}

export function executarBusca(): void {
  if (!podeConsultarAcervoFailClosed()) {
    limparEstado('Acesso ao Acervo indisponível para esta sessão.');
    window.OlymposApp?.showToast?.('Acesso ao Acervo indisponível para o seu perfil atual.', true);
    return;
  }

  const inEl = document.getElementById('pageBuscaInput') as HTMLInputElement | null;
  const anoEl = document.getElementById('pageBuscaAnoSelect') as HTMLSelectElement | null;
  const btn = document.getElementById('pageBuscaExecBtn') as HTMLButtonElement | null;
  const tbody = document.getElementById('pageBuscaTableBody');
  const statusMsg = document.getElementById('pageBuscaStatusMsg');

  const termo = inEl ? inEl.value.trim() : '';
  const ano = anoEl ? anoEl.value : 'TODOS';

  if (!termo || (termo !== '*' && termo.length < 2)) {
    window.OlymposApp.showToast('Informe ao menos 2 caracteres (ou * para listar recentes).', true);
    return;
  }

  const reqSeq = ++buscaRequestSeq;
  const sessionKey = getCurrentSessionKey();
  paginaAtual = 1;
  resultadosCache = [];
  ocultarPaginacao();

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Varrendo Drive...';
  }
  if (tbody) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-muted text-center" style="padding: 28px;">Inspecionando pastas setoriais e subpastas recursivamente...</td></tr>';
  }
  if (statusMsg) statusMsg.textContent = `Consultando acervos oficiais (${ano})...`;

  const t0 = performance.now();
  window.OlymposApi.chamar(
    'pesquisarAcervoGlobalMultiAno',
    { termo, filtroAno: ano },
    (res: any) => {
      if (
        reqSeq !== buscaRequestSeq ||
        !podeConsultarAcervoFailClosed() ||
        getCurrentSessionKey() !== sessionKey
      ) {
        return;
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Pesquisar';
      }
      const elapsed = Math.round(performance.now() - t0);

      if (!res || !res.ok) {
        ocultarPaginacao();
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="5" class="text-danger text-center" style="padding: 24px;">${window.OlymposApp.escapeHtml((res && res.mensagem) || 'Falha na pesquisa.')}</td></tr>`;
        }
        if (statusMsg) statusMsg.textContent = 'Não foi possível concluir a busca.';
        return;
      }

      resultadosCache = res.resultados || [];
      if (statusMsg) {
        statusMsg.textContent = `${resultadosCache.length} arquivo(s) localizado(s) para "${termo}" em ${elapsed} ms.`;
      }
      renderizarResultados();
    },
    (err: any) => {
      if (
        reqSeq !== buscaRequestSeq ||
        !podeConsultarAcervoFailClosed() ||
        getCurrentSessionKey() !== sessionKey
      ) {
        return;
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Pesquisar';
      }
      ocultarPaginacao();
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-danger text-center" style="padding: 24px;">Erro: ${window.OlymposApp.escapeHtml(err?.message || '')}</td></tr>`;
      }
      if (statusMsg) statusMsg.textContent = 'Falha na comunicação com o motor de busca.';
    }
  );
}

export function dispararComTermo(termo: string): void {
  const inSearch = document.getElementById('pageBuscaInput') as HTMLInputElement | null;
  if (inSearch) inSearch.value = termo;
  executarBusca();
}

function bindEvents(): void {
  const btnBuscar = document.getElementById('pageBuscaExecBtn') as (HTMLElement & { _bound?: boolean }) | null;
  if (btnBuscar && !btnBuscar._bound) {
    btnBuscar._bound = true;
    btnBuscar.addEventListener('click', executarBusca);
  }

  const inSearch = document.getElementById('pageBuscaInput') as (HTMLInputElement & { _bound?: boolean }) | null;
  if (inSearch && !inSearch._bound) {
    inSearch._bound = true;
    inSearch.addEventListener('keypress', (e: KeyboardEvent) => {
      if (e.key === 'Enter') executarBusca();
    });
  }

  document.querySelectorAll('[data-quick-query]').forEach((el) => {
    const chip = el as HTMLElement & { _bound?: boolean };
    if (!chip._bound) {
      chip._bound = true;
      chip.addEventListener('click', () => {
        const q = chip.getAttribute('data-quick-query') || '';
        dispararComTermo(q);
      });
    }
  });

  const selSortBusca = document.getElementById('pageBuscaSortSelect') as (HTMLSelectElement & { _bound?: boolean }) | null;
  if (selSortBusca && !selSortBusca._bound) {
    selSortBusca._bound = true;
    selSortBusca.addEventListener('change', () => {
      sortModeBusca = selSortBusca.value || 'data_desc';
      paginaAtual = 1;
      renderizarResultados();
    });
  }

  const tblBusca = document.getElementById('pageBuscaTable') as (HTMLElement & { _sortBound?: boolean }) | null;
  if (tblBusca && !tblBusca._sortBound) {
    tblBusca._sortBound = true;
    tblBusca.querySelectorAll('th[data-busca-sort]').forEach((th) => {
      const toggleBusca = () => {
        const col = th.getAttribute('data-busca-sort') || 'data';
        const defDir = col === 'data' || col === 'ano' ? 'desc' : 'asc';
        if (sortModeBusca === col + '_asc') sortModeBusca = col + '_desc';
        else if (sortModeBusca === col + '_desc') sortModeBusca = col + '_asc';
        else sortModeBusca = col + '_' + defDir;
        if (selSortBusca && Array.from(selSortBusca.options).some((o) => o.value === sortModeBusca)) {
          selSortBusca.value = sortModeBusca;
        }
        paginaAtual = 1;
        renderizarResultados();
      };
      th.addEventListener('click', toggleBusca);
    });
  }
}

export function init(): void {
  if (!authCleanupBound && typeof window !== 'undefined') {
    authCleanupBound = true;
    window.addEventListener('olympos:auth-changed', () => {
      limparEstado();
    });
  }
  bindEvents();
}

export const buscaView = {
  init,
  dispararComTermo,
  limparEstado
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.busca = buscaView;
}

export default buscaView;
