/**
 * Hub Olympos V5.9 — Orquestrador Modular: Escolas, CEIs e Instituições de Ceará-Mirim
 */
import {
  escolasState,
  estaEmCearaMirim,
  garantirBancoInicial,
  normalizarCategoriaInstitucional,
  obterCorPorCategoria,
  obterCorPorRedeECategoria,
  obterEscolas,
  obterEscolasFiltradas,
  obterIconeEscola,
  obterIconePorCategoria,
  obterIconePorRedeECategoria,
  podeEditar,
  renderizarKpis,
  renderizarTabela,
  salvarEscolas,
  sanitizarRegistroEscola
} from './list';
import {
  centralizarEscola,
  copiarCoordenadas,
  inicializarMapa,
  invalidarTamanhoMapa,
  mapaPronto,
  recentralizarMapa,
  renderizarMarcadores
} from './map';
import {
  abrirModalCadastro,
  abrirModalEdicao,
  excluirEscola as excluirEscolaModal,
  exportarJson,
  fecharModal,
  importarJson as importarJsonModal,
  restaurarPadroes as restaurarPadroesModal,
  salvarEscolaSubmit,
  validarCoordenadasForm
} from './modal';

interface BoundElement extends HTMLElement {
  _bound?: boolean;
  _sortBound?: boolean;
}

let observerEscolas: MutationObserver | null = null;

function renderizarInterface(): void {
  renderizarKpis();
  renderizarMarcadores();
  renderizarTabela();
  const escolasAtual = obterEscolas();
  if (escolasAtual.length > 0) {
    void window.OlymposOfflineCache?.saveOfflineSnapshot('escolas', escolasAtual);
  }
}

function podeLerIndicadoresBi(): boolean {
  const rbac = (window as any).OlymposRbac;
  if (!rbac || typeof rbac.getContextoAtual !== 'function') return false;
  const ctx = rbac.getContextoAtual();
  if (!ctx || !ctx.autenticado || ctx.ativo === false) return false;
  return Boolean(ctx.isModerador || (typeof rbac.temPermissao === 'function' && rbac.temPermissao('relatorios.ver')));
}

function sincronizarCamadasBiEscolas(): void {
  const root = document.getElementById('escolasBiCamadasRoot');
  if (!root) return;
  if (!podeLerIndicadoresBi()) {
    root.classList.add('hidden');
    root.replaceChildren();
    return;
  }
  void import('./mapaCamadasPedagogicas').then((mod) => {
    void mod.montarCamadasPedagogicasEscolas();
  });
}

function atualizarPermissoesMapa(): void {
  const canEdit = podeEditar();
  ['btnNovaEscola', 'btnImportarEscolasJson', 'btnRestaurarEscolasPadrao', 'escolasCoordLiveDisplay'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('hidden', !canEdit);
    el.style.display = canEdit ? '' : 'none';
    el.setAttribute('aria-hidden', canEdit ? 'false' : 'true');
  });
  if (!canEdit) fecharModal();
  sincronizarCamadasBiEscolas();
  if (mapaPronto()) renderizarMarcadores();
  if (document.getElementById('tabelaEscolasBody')) renderizarTabela();
}

function sincronizarInicialComSupabase(): void {
  if (escolasState.supabaseInicialCarregado) return;
  if (!window.OlymposSupabase || typeof window.OlymposSupabase.carregarEscolas !== 'function') return;

  escolasState.supabaseInicialCarregado = true;
  try {
    const promessa = window.OlymposSupabase.carregarEscolas();
    if (promessa && typeof promessa.then === 'function') {
      promessa
        .then(async (listaRemota: any[]) => {
          if (Array.isArray(listaRemota) && listaRemota.length > 0) {
            const listaSanitizada = listaRemota.map(sanitizarRegistroEscola);
            salvarEscolas(listaSanitizada);
            void window.OlymposOfflineCache?.saveOfflineSnapshot('escolas', listaSanitizada);
            window.OlymposPwa?.updateOfflineBanner?.();
            renderizarInterface();
          } else if (obterEscolas().length === 0) {
            const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('escolas');
            if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
              salvarEscolas(snap.items.map(sanitizarRegistroEscola));
              renderizarInterface();
            }
            window.OlymposPwa?.updateOfflineBanner?.();
          }
        })
        .catch(async (err: unknown) => {
          console.warn('[EscolasView] Falha ao sincronizar catálogo inicial do Supabase:', err);
          if (obterEscolas().length === 0) {
            const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('escolas');
            if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
              salvarEscolas(snap.items.map(sanitizarRegistroEscola));
              renderizarInterface();
            }
          }
          window.OlymposPwa?.updateOfflineBanner?.();
        });
    }
  } catch (eSync) {
    console.warn('[EscolasView] Exceção ao disparar carga inicial do Supabase:', eSync);
  }
}

function observarVisibilidadePagina(): void {
  const pageEscolas = document.getElementById('page-escolas');
  if (!pageEscolas || observerEscolas) return;

  observerEscolas = new MutationObserver(() => {
    if (!pageEscolas.classList.contains('hidden')) {
      setTimeout(() => invalidarTamanhoMapa(), 120);
      sincronizarInicialComSupabase();
    }
  });
  observerEscolas.observe(pageEscolas, { attributes: true, attributeFilter: ['class', 'style'] });
}

function bindEvents(): void {
  const inBusca = document.getElementById('escolaBuscaInput') as (HTMLInputElement & BoundElement) | null;
  if (inBusca && !inBusca._bound) {
    inBusca._bound = true;
    inBusca.addEventListener('input', () => {
      escolasState.currentSearchTerm = inBusca.value;
      escolasState.paginaTabelaAtual = 1;
      renderizarInterface();
    });
  }

  const bindSelect = (ids: string[], handler: (v: string) => void) => {
    for (const id of ids) {
      const el = document.getElementById(id) as (HTMLSelectElement & BoundElement) | null;
      if (el) {
        if (!el._bound) {
          el._bound = true;
          el.addEventListener('change', () => {
            handler(el.value);
            escolasState.paginaTabelaAtual = 1;
            renderizarInterface();
          });
        }
        break;
      }
    }
  };

  bindSelect(['escolaFiltroCategoriaSelect', 'selectFiltroCategoriaEscolas'], (v) => { escolasState.activeCategoryFilter = v || 'todas'; });
  bindSelect(['escolaFiltroRedeSelect', 'selectFiltroRedeEscolas'], (v) => { escolasState.activeRedeFilter = v || 'todas'; });
  bindSelect(['escolaFiltroSegmentoSelect', 'selectFiltroSegmentoEscolas'], (v) => { limparSegmentosCombinados(); escolasState.activeSegmentFilter = v || 'todos'; });
  bindSelect(['escolaFiltroZonaSelect', 'selectFiltroZonaEscolas'], (v) => { escolasState.activeZonaFilter = v || 'todas'; });

  const mcbSeg = document.getElementById('escolaFiltroSegmentosUi5') as BoundElement | null;
  if (mcbSeg && !mcbSeg._bound) {
    mcbSeg._bound = true;
    mcbSeg.addEventListener('change', () => {
      const selected = Array.from(mcbSeg.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked'))
        .map((cb) => String(cb.value || '').trim())
        .filter(Boolean);
      escolasState.activeSegmentsMulti = selected;
      const labelEl = mcbSeg.querySelector<HTMLElement>('.ol-multiselect-label');
      if (labelEl) {
        labelEl.textContent = selected.length === 0
          ? 'Um ou mais segmentos'
          : selected.length === 1
            ? selected[0]
            : `${selected.length} segmentos selecionados`;
      }
      if (selected.length > 0) {
        const segSel = document.getElementById('escolaFiltroSegmentoSelect') as HTMLSelectElement | null;
        if (segSel) segSel.value = 'todos';
        escolasState.activeSegmentFilter = 'todos';
      }
      escolasState.paginaTabelaAtual = 1;
      renderizarInterface();
    });
  }

  const selSortEsc = document.getElementById('escolaSortSelect') as (HTMLSelectElement & BoundElement) | null;
  if (selSortEsc && !selSortEsc._bound) {
    selSortEsc._bound = true;
    selSortEsc.addEventListener('change', () => {
      escolasState.sortModeEscolas = selSortEsc.value || 'nome_asc';
      escolasState.paginaTabelaAtual = 1;
      renderizarTabela();
    });
  }

  const tblEsc = document.getElementById('tabelaEscolas') as BoundElement | null;
  if (tblEsc && !tblEsc._sortBound) {
    tblEsc._sortBound = true;
    tblEsc.querySelectorAll<HTMLElement>('th[data-escola-sort]').forEach((th) => {
      const toggleSort = () => {
        const col = th.getAttribute('data-escola-sort') || 'nome';
        escolasState.sortModeEscolas = escolasState.sortModeEscolas === `${col}_asc` ? `${col}_desc` : `${col}_asc`;
        if (selSortEsc && Array.from(selSortEsc.options).some((o) => o.value === escolasState.sortModeEscolas)) {
          selSortEsc.value = escolasState.sortModeEscolas;
        }
        escolasState.paginaTabelaAtual = 1;
        renderizarTabela();
      };
      th.addEventListener('click', toggleSort);
    });
  }

  const bindFilterPills = (attr: string, setter: (v: string) => void) => {
    document.querySelectorAll<BoundElement>(`[${attr}]`).forEach((btn) => {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', () => {
          document.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          setter(btn.getAttribute(attr) || '');
          escolasState.paginaTabelaAtual = 1;
          renderizarInterface();
        });
      }
    });
  };
  bindFilterPills('data-filtro-rede', (v) => { escolasState.activeRedeFilter = v || 'todas'; });
  bindFilterPills('data-filtro-segmento', (v) => { limparSegmentosCombinados(); escolasState.activeSegmentFilter = v || 'todos'; });
  bindFilterPills('data-filtro-categoria', (v) => { escolasState.activeCategoryFilter = v || 'todas'; });
  bindFilterPills('data-filtro-zona', (v) => { escolasState.activeZonaFilter = v || 'todas'; });

  const bindBtn = (ids: string[], fn: EventListener) => {
    for (const id of ids) {
      const el = document.getElementById(id) as BoundElement | null;
      if (el) {
        if (!el._bound) {
          el._bound = true;
          el.addEventListener('click', fn);
        }
        break;
      }
    }
  };
  bindBtn(['btnNovaEscola'], () => abrirModalCadastro());
  bindBtn(['btnRecentralizarMapaEscolas'], () => recentralizarMapa());
  bindBtn(['btnExportarEscolasJson'], () => exportarJson());
  bindBtn(['btnRestaurarEscolasPadrao'], () => { void restaurarPadroesModal(renderizarInterface); });
  bindBtn(['closeModalCadastroEscolaBtn', 'closeModalEscolaBtn'], () => fecharModal());
  bindBtn(['btnCancelarModalEscola'], () => fecharModal());

  const btnImportar = document.getElementById('btnImportarEscolasJson') as BoundElement | null;
  const inputArquivo = document.getElementById('escolasImportFileInput') as HTMLInputElement | null;
  if (btnImportar && inputArquivo && !btnImportar._bound) {
    btnImportar._bound = true;
    btnImportar.addEventListener('click', () => inputArquivo.click());
    inputArquivo.addEventListener('change', (e: Event) => {
      const target = e.target as HTMLInputElement;
      const file = target.files && target.files[0];
      if (file) {
        importarJsonModal(file, renderizarInterface);
        inputArquivo.value = '';
      }
    });
  }

  const form = (document.getElementById('formCadastroEscola') || document.getElementById('formEscola')) as (HTMLFormElement & BoundElement) | null;
  if (form && !form._bound) {
    form._bound = true;
    form.addEventListener('submit', (e) => salvarEscolaSubmit(e, renderizarInterface));
  }

  ['escolaLatitude', 'escolaLongitude'].forEach((id) => {
    const inp = document.getElementById(id) as BoundElement | null;
    if (inp && !inp._bound) {
      inp._bound = true;
      inp.addEventListener('input', validarCoordenadasForm);
    }
  });

  window.addEventListener('resize', () => invalidarTamanhoMapa());
  window.addEventListener('olympos:auth-changed', () => {
    sincronizarCamadasBiEscolas();
  });
}

function init(): void {
  const filtros = document.querySelector<HTMLDetailsElement>('#page-escolas .hub-school-filters');
  if (filtros && !filtros.dataset.inicializado) {
    filtros.open = !window.matchMedia('(max-width: 760px)').matches;
    filtros.dataset.inicializado = 'true';
  }
  garantirBancoInicial();
  bindEvents();
  inicializarMapa(validarCoordenadasForm);
  atualizarPermissoesMapa();
  renderizarInterface();
  observarVisibilidadePagina();
  sincronizarInicialComSupabase();
}

function setFiltroRede(rede: string): void {
  escolasState.activeRedeFilter = rede || 'todas';
  const sel = (document.getElementById('escolaFiltroRedeSelect') || document.getElementById('selectFiltroRedeEscolas')) as HTMLSelectElement | null;
  if (sel) sel.value = escolasState.activeRedeFilter;
  renderizarInterface();
}

function limparSegmentosCombinados(): void {
  if (!escolasState.activeSegmentsMulti?.length) return;
  escolasState.activeSegmentsMulti = [];
  const mcbSeg = document.getElementById('escolaFiltroSegmentosUi5');
  if (mcbSeg) {
    mcbSeg.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((cb) => {
      cb.checked = false;
    });
    const labelEl = mcbSeg.querySelector<HTMLElement>('.ol-multiselect-label');
    if (labelEl) labelEl.textContent = 'Um ou mais segmentos';
  }
}

function setFiltroSegmento(seg: string): void {
  limparSegmentosCombinados();
  escolasState.activeSegmentFilter = seg || 'todos';
  const sel = (document.getElementById('escolaFiltroSegmentoSelect') || document.getElementById('selectFiltroSegmentoEscolas')) as HTMLSelectElement | null;
  if (sel) sel.value = escolasState.activeSegmentFilter;
  renderizarInterface();
}

function setFiltroCategoria(cat: string): void {
  escolasState.activeCategoryFilter = cat || 'todas';
  const sel = (document.getElementById('escolaFiltroCategoriaSelect') || document.getElementById('selectFiltroCategoriaEscolas')) as HTMLSelectElement | null;
  if (sel) sel.value = escolasState.activeCategoryFilter;
  renderizarInterface();
}

function setFiltroZona(zona: string): void {
  escolasState.activeZonaFilter = zona || 'todas';
  const sel = (document.getElementById('escolaFiltroZonaSelect') || document.getElementById('selectFiltroZonaEscolas')) as HTMLSelectElement | null;
  if (sel) sel.value = escolasState.activeZonaFilter;
  renderizarInterface();
}

async function abrirFicha360(
  escolaOrId: string | { id?: string | null; inep?: string | null; nome?: string | null }
): Promise<void> {
  const todas = obterEscolas();
  const alvo =
    typeof escolaOrId === 'string'
      ? todas.find((e) => String(e.id) === escolaOrId || String(e.inep || '') === escolaOrId) || { id: escolaOrId }
      : escolaOrId;
  const { openFichaEscola360Drawer } = await import('./fichaEscola360Drawer');
  await openFichaEscola360Drawer(alvo);
}

export const escolasView = {
  init,
  abrirFicha360,
  abrirModalCadastro,
  abrirModalEdicao,
  fecharModal,
  salvarEscolaSubmit: (e?: Event) => salvarEscolaSubmit(e, renderizarInterface),
  excluirEscola: (id: string) => excluirEscolaModal(id, renderizarInterface),
  centralizarEscola,
  recentralizarMapa,
  copiarCoordenadas,
  exportarJson,
  importarJson: (file: File) => importarJsonModal(file, renderizarInterface),
  restaurarPadroes: () => restaurarPadroesModal(renderizarInterface),
  renderizarKpis,
  obterEscolas,
  obterEscolasFiltradas,
  estaEmCearaMirim,
  normalizarCategoriaInstitucional,
  obterCorPorCategoria,
  obterIconePorCategoria,
  obterCorPorRedeECategoria,
  obterIconePorRedeECategoria,
  obterIconeEscola,
  atualizarPermissoesMapa,
  setFiltroRede,
  setFiltroSegmento,
  setFiltroCategoria,
  setFiltroZona
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.escolas = escolasView;
}

export default escolasView;
