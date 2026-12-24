/**
 * Hub Olympos — Módulo de Visualização: Calendário Escolar & Agenda Intersetorial (Orchestrator)
 * Secretaria Municipal de Educação Básica (SMEB de Ceará-Mirim/RN)
 */
import { CalendarioEvento, exportarCalendarioIcal, ehCategoriaAgendaCustom } from './icsExport';
import type { VanillaCalendarViewMode } from './vanillaCalendarAdapter';
import {
  CalendarioState,
  DADOS_2026,
  DADOS_2027,
  getDadosAtivos,
  obterEventosAgendaCustom,
  obterTodosEventos,
  renderizarBimestresView,
  renderizarContadoresFiltros,
  renderizarKpis,
  renderizarMesView,
  salvarListaAgendaCustom,
} from './grid';
import {
  AgendaFormInput,
  abrirModalDetalhesDia as abrirModalDiaImpl,
  abrirModalFormAgenda as abrirModalFormImpl,
  concluirEventoAgenda as concluirEventoImpl,
  excluirEventoAgenda as excluirEventoImpl,
  fecharModalDetalhesDia as fecharModalDiaImpl,
  fecharModalFormAgenda as fecharModalFormImpl,
  reabrirEventoAgenda as reabrirEventoImpl,
  salvarEventoAgenda as salvarEventoImpl,
  sincronizarCamposImpactoForm,
  sincronizarUiAgendaGlobal as sincronizarUiImpl,
} from './eventModal';

const _hojeData = new Date();
const state: CalendarioState = {
  selectedYear: _hojeData.getFullYear() === 2027 ? 2027 : 2026,
  selectedMonth: (function () {
    const m = _hojeData.getMonth();
    return m >= 0 && m <= 11 ? m : 1;
  })(),
  activeTab: 'mes',
  activeCategory: 'todos',
  activeSector: 'todos',
  selectedDate: null,
  eventsBound: false,
  agendaCloudLoaded: false,
  agendaCloudLoading: false,
};

let activeVanillaCalendarView: VanillaCalendarViewMode = 'default';

function filtrarEventosCalendario(): CalendarioEvento[] {
  const dados = getDadosAtivos(state.selectedYear);
  const todos = obterTodosEventos(dados, state.selectedYear);
  return todos.filter((ev) => {
    if (state.activeSector !== 'todos') {
      const okSetor = Boolean(ev.setor && (ev.setor === state.activeSector || ev.setor.includes(state.activeSector)));
      if (!okSetor) return false;
    }
    if (state.activeCategory !== 'todos') {
      if (state.activeCategory === 'agenda_intersetorial') {
        return Boolean(ev.custom || ehCategoriaAgendaCustom(ev.categoria));
      }
      if (state.activeCategory === 'pendentes') {
        return (ev.status || 'PENDENTE').toUpperCase() !== 'CONCLUIDO';
      }
      if (state.activeCategory === 'concluidos') {
        return (ev.status || '').toUpperCase() === 'CONCLUIDO';
      }
      return ev.categoria === state.activeCategory;
    }
    return true;
  });
}

function atualizarToolbarVanillaCalendar(viewName: VanillaCalendarViewMode): void {
  activeVanillaCalendarView = viewName;
  document.querySelectorAll('#calVcViewToolbar [data-vc-view]').forEach((btn) => {
    const active = btn.getAttribute('data-vc-view') === viewName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function sincronizarVanillaCalendar(): void {
  const mountEl = document.getElementById('vanillaCalendarMount');
  if (!mountEl || state.activeTab !== 'mes') return;
  const eventosFiltrados = filtrarEventosCalendario();

  void import('./vanillaCalendarAdapter')
    .then((mod) =>
      mod.mountOrUpdateVanillaCalendar({
        containerEl: mountEl,
        year: state.selectedYear,
        month: state.selectedMonth,
        events: eventosFiltrados,
        viewMode: activeVanillaCalendarView,
        onSelectDay: abrirModalDetalhesDia,
        onNavigate: (y, m, vt) => {
          atualizarToolbarVanillaCalendar(vt);
          const mudouAno = y !== state.selectedYear && (y === 2026 || y === 2027);
          if (mudouAno || m !== state.selectedMonth) {
            if (mudouAno) state.selectedYear = y;
            state.selectedMonth = m;
            const selMes = document.getElementById('selectMesCalendario') as HTMLSelectElement | null;
            if (selMes) selMes.value = String(m);
            if (mudouAno) renderizar();
            else renderizarMesView(state, abrirModalDetalhesDia);
          }
        },
      }),
    )
    .then((ok) => {
      if (ok) {
        const legacyWrapper = document.querySelector('#calendarioViewMes .cal-grid-wrapper');
        if (legacyWrapper) legacyWrapper.classList.add('vc-enhanced-hidden');
      }
    })
    .catch(() => {
      const legacyWrapper = document.querySelector('#calendarioViewMes .cal-grid-wrapper');
      if (legacyWrapper) legacyWrapper.classList.remove('vc-enhanced-hidden');
    });
}

function renderizar(): void {
  const dados = getDadosAtivos(state.selectedYear);

  document.querySelectorAll<HTMLElement>('.btn-cal-year').forEach((btn) => {
    const active = Number(btn.dataset.year) === state.selectedYear;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  const hoje = document.getElementById('btnMesHoje');
  if (hoje) {
    const atual = new Date().getFullYear() === state.selectedYear;
    hoje.textContent = atual ? 'Hoje' : 'Início';
    hoje.title = atual ? 'Ir para o mês atual' : 'Ir para o início do ano letivo';
  }
  atualizarToolbarVanillaCalendar(activeVanillaCalendarView);
  atualizarCategorias();
  renderizarKpis(dados, state.selectedYear);
  renderizarContadoresFiltros(dados, state.selectedYear);
  renderizarTabs();
}

function sincronizarUi(): void {
  sincronizarUiImpl(state, renderizar);
}

function abrirModalDetalhesDia(dataStr: string): void {
  abrirModalDiaImpl(state, dataStr);
}

function fecharModalDetalhesDia(): void {
  fecharModalDiaImpl(state);
}

function abrirModalFormAgenda(evOuData?: string | CalendarioEvento): void {
  abrirModalFormImpl(state, evOuData);
}

function fecharModalFormAgenda(): void {
  fecharModalFormImpl();
}

function salvarEventoAgenda(evento: AgendaFormInput): boolean {
  return salvarEventoImpl(state, evento, sincronizarUi);
}

function excluirEventoAgenda(id: string): void {
  excluirEventoImpl(state, id, sincronizarUi);
}

function concluirEventoAgenda(id: string): void {
  concluirEventoImpl(id, sincronizarUi);
}

function reabrirEventoAgenda(id: string): void {
  reabrirEventoImpl(id, sincronizarUi);
}

function renderizarTabs(): void {
  const viewMes = document.getElementById('calendarioViewMes');
  const viewBimestre = document.getElementById('calendarioViewBimestre');
  const btnTabMes = document.getElementById('btnCalTabMes');
  const btnTabBimestre = document.getElementById('btnCalTabBimestre');

  const filters = document.querySelector<HTMLElement>('#page-calendario .agenda-filters');
  if (filters) filters.hidden = state.activeTab !== 'mes';
  if (btnTabMes) btnTabMes.tabIndex = state.activeTab === 'mes' ? 0 : -1;
  if (btnTabBimestre) btnTabBimestre.tabIndex = state.activeTab === 'mes' ? -1 : 0;
  if (state.activeTab === 'mes') {
    if (viewMes) {
      viewMes.classList.remove('hidden');
      viewMes.style.display = 'block';
    }
    if (viewBimestre) {
      viewBimestre.classList.add('hidden');
      viewBimestre.style.display = 'none';
    }
    if (btnTabMes) {
      btnTabMes.classList.add('active');
      btnTabMes.setAttribute('aria-selected', 'true');
    }
    if (btnTabBimestre) {
      btnTabBimestre.classList.remove('active');
      btnTabBimestre.setAttribute('aria-selected', 'false');
    }
    renderizarMesView(state, abrirModalDetalhesDia);
    sincronizarVanillaCalendar();
  } else {
    if (viewMes) {
      viewMes.classList.add('hidden');
      viewMes.style.display = 'none';
    }
    if (viewBimestre) {
      viewBimestre.classList.remove('hidden');
      viewBimestre.style.display = 'block';
    }
    if (btnTabMes) {
      btnTabMes.classList.remove('active');
      btnTabMes.setAttribute('aria-selected', 'false');
    }
    if (btnTabBimestre) {
      btnTabBimestre.classList.add('active');
      btnTabBimestre.setAttribute('aria-selected', 'true');
    }
    renderizarBimestresView(state.selectedYear, (mesIdx: number) => {
      setTab('mes');
      setMes(mesIdx);
    });
  }
}

function setAno(ano: number | string): void {
  state.selectedYear = parseInt(String(ano), 10) || 2026;
  renderizar();
  if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
    window.OlymposApp.showToast('Exibindo ' + (state.selectedYear === 2026 ? '2026 Oficial' : '2027 Planejamento'));
  }
}

function setTab(tab: string): void {
  state.activeTab = tab === 'bimestre' ? 'bimestre' : 'mes';
  renderizarTabs();
}

function setMes(mesIndex: number): void {
  state.selectedMonth = Math.max(0, Math.min(11, mesIndex));
  const sel = document.getElementById('selectMesCalendario') as HTMLSelectElement | null;
  if (sel) sel.value = String(state.selectedMonth);
  renderizarMesView(state, abrirModalDetalhesDia);
  sincronizarVanillaCalendar();
}

function atualizarCategorias(): void {
  const label = document.getElementById('agendaCategoriaAtiva');
  document.querySelectorAll<HTMLElement>('#calFilterPillsContainer .cal-pill').forEach((pill) => {
    const active = pill.dataset.category === state.activeCategory;
    pill.classList.toggle('active', active);
    pill.setAttribute('aria-pressed', String(active));
    if (active && label) label.textContent = pill.textContent?.split('(')[0].trim() || 'Todos';
  });
}

function setFiltro(cat?: string): void {
  state.activeCategory = cat || 'todos';
  atualizarCategorias();
  renderizarMesView(state, abrirModalDetalhesDia);
  sincronizarVanillaCalendar();
}

function setSetor(setor?: string): void {
  state.activeSector = setor || 'todos';
  const sel = document.getElementById('selectFiltroSetorCalendario') as HTMLSelectElement | null;
  if (sel && sel.value !== state.activeSector) sel.value = state.activeSector;
  renderizarMesView(state, abrirModalDetalhesDia);
  sincronizarVanillaCalendar();
}

function exportarIcal(): void {
  const dados = getDadosAtivos(state.selectedYear);
  const todos = obterTodosEventos(dados, state.selectedYear);
  exportarCalendarioIcal(state.selectedYear, dados, todos);
}

function bindEvents(): void {
  if (state.eventsBound) return;
  state.eventsBound = true;

  const expandir = document.getElementById('agendaExpandirAno');
  expandir?.addEventListener('click', () => {
    const expanded = expandir.getAttribute('aria-expanded') !== 'true';
    expandir.setAttribute('aria-expanded', String(expanded));
    expandir.textContent = expanded ? 'Recolher resumo anual' : 'Ver resumo anual';
  });

  const btn2026 = document.getElementById('btnAno2026');
  const btn2027 = document.getElementById('btnAno2027');
  if (btn2026) btn2026.addEventListener('click', () => setAno(2026));
  if (btn2027) btn2027.addEventListener('click', () => setAno(2027));

  const btnTabMes = document.getElementById('btnCalTabMes');
  const btnTabBimestre = document.getElementById('btnCalTabBimestre');
  document.querySelector('.cal-view-tabs-group')?.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const mes = key === 'Home' || (key !== 'End' && state.activeTab !== 'mes');
    setTab(mes ? 'mes' : 'bimestre');
    (mes ? btnTabMes : btnTabBimestre)?.focus();
  });
  if (btnTabMes) btnTabMes.addEventListener('click', () => setTab('mes'));
  if (btnTabBimestre) btnTabBimestre.addEventListener('click', () => setTab('bimestre'));

  const btnMesAnt = document.getElementById('btnMesAnterior');
  const btnMesProx = document.getElementById('btnMesProximo');
  const btnMesHoje = document.getElementById('btnMesHoje');
  const selMes = document.getElementById('selectMesCalendario') as HTMLSelectElement | null;

  if (btnMesAnt) {
    btnMesAnt.addEventListener('click', () => {
      setMes(state.selectedMonth > 0 ? state.selectedMonth - 1 : 11);
    });
  }
  if (btnMesProx) {
    btnMesProx.addEventListener('click', () => {
      setMes(state.selectedMonth < 11 ? state.selectedMonth + 1 : 0);
    });
  }
  if (btnMesHoje) {
    btnMesHoje.addEventListener('click', () => {
      const hoje = new Date();
      if (hoje.getFullYear() === state.selectedYear) {
        setMes(hoje.getMonth());
      } else {
        setMes(1);
      }
    });
  }
  if (selMes) {
    selMes.addEventListener('change', (e: Event) => {
      const val = parseInt((e.target as HTMLSelectElement).value, 10);
      if (!isNaN(val)) setMes(val);
    });
  }

  const filterContainer = document.getElementById('calFilterPillsContainer');
  if (filterContainer) {
    filterContainer.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      const pill = target && typeof target.closest === 'function' ? target.closest('.cal-pill') : null;
      if (!pill) return;
      const cat = pill.getAttribute('data-category');
      if (cat) {
        setFiltro(cat);
        const details = pill.closest('details');
        if (details) {
          details.open = false;
          details.querySelector('summary')?.focus({ preventScroll: true });
        }
      }
    });
  }

  const btnExport = document.getElementById('btnExportarIcal');
  if (btnExport) btnExport.addEventListener('click', () => exportarIcal());

  const btnNovoEvt = document.getElementById('btnNovoEventoAgenda');
  if (btnNovoEvt) btnNovoEvt.addEventListener('click', () => abrirModalFormAgenda());

  const selSetor = document.getElementById('selectFiltroSetorCalendario') as HTMLSelectElement | null;
  if (selSetor) {
    selSetor.addEventListener('change', (e: Event) => {
      setSetor((e.target as HTMLSelectElement).value);
    });
    void import('../../core/searchableSelect')
      .then((m) =>
        m.enhanceSearchableSelect(selSetor, {
          placeholder: 'Filtrar por setor...',
          onChange: (val) => setSetor(val || 'todos'),
        }),
      )
      .catch(() => {});
  }

  const vcToolbar = document.getElementById('calVcViewToolbar');
  if (vcToolbar) {
    vcToolbar.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target && typeof target.closest === 'function' ? target.closest('[data-vc-view]') : null;
      if (!btn) return;
      const vt = btn.getAttribute('data-vc-view') as VanillaCalendarViewMode | null;
      if (!vt) return;
      atualizarToolbarVanillaCalendar(vt);
      void import('./vanillaCalendarAdapter')
        .then((m) => m.setVanillaCalendarViewMode(vt))
        .catch(() => {});
    });
  }

  const impactSel = document.getElementById('agendaTipoImpacto') as HTMLSelectElement | null;
  if (impactSel) {
    impactSel.addEventListener('change', sincronizarCamposImpactoForm);
  }

  const formAgenda = document.getElementById('formAgendaEventoCalendario');
  if (formAgenda) {
    formAgenda.addEventListener('submit', (e: Event) => {
      e.preventDefault();
      const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | null)?.value || '');
      salvarEventoAgenda({
        id: val('agendaEventoId'),
        titulo: val('agendaTitulo'),
        dataInicio: val('agendaDataInicio'),
        dataFim: val('agendaDataFim'),
        horario: val('agendaHorario'),
        setor: val('agendaSetor'),
        categoria: val('agendaCategoria'),
        local: val('agendaLocal'),
        descricao: val('agendaDescricao'),
        tipoImpactoOperacional: val('agendaTipoImpacto'),
        dataRetornoNormal: val('agendaDataRetornoNormal'),
        cargaHorariaHoras: val('agendaCargaHoraria'),
        codigosInepAfetados: val('agendaCodigosInep'),
      });
    });
  }

  const btnExcluirAgenda = document.getElementById('btnExcluirEventoAgenda');
  if (btnExcluirAgenda) {
    btnExcluirAgenda.addEventListener('click', async () => {
      const idIn = document.getElementById('agendaEventoId') as HTMLInputElement | null;
      if (!idIn || !idIn.value) return;
      const ok =
        window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
          ? await window.OlymposDialog.confirmarAcao({
              title: 'Excluir Evento da Agenda',
              message: 'Deseja realmente excluir este evento da agenda intersetorial?',
              confirmLabel: 'Excluir evento',
              danger: true,
            })
          : true;
      if (ok) excluirEventoAgenda(idIn.value);
    });
  }

  const btnCancelarAgenda = document.getElementById('btnCancelarFormAgenda');
  const btnCloseAgendaX = document.getElementById('closeModalFormAgendaBtn');
  const modalAgendaBackdrop = document.getElementById('modalFormAgendaEvento');
  if (btnCancelarAgenda) btnCancelarAgenda.addEventListener('click', fecharModalFormAgenda);
  if (btnCloseAgendaX) btnCloseAgendaX.addEventListener('click', fecharModalFormAgenda);
  if (modalAgendaBackdrop) {
    modalAgendaBackdrop.addEventListener('click', (e: Event) => {
      if (e.target === modalAgendaBackdrop) fecharModalFormAgenda();
    });
  }

  const btnFecharModal = document.getElementById('btnFecharModalDetalhesDia');
  const btnCloseModalX = document.getElementById('closeModalDetalhesDiaBtn');
  const modalBackdrop = document.getElementById('modalDetalhesDiaCalendario');
  if (btnFecharModal) btnFecharModal.addEventListener('click', fecharModalDetalhesDia);
  if (btnCloseModalX) btnCloseModalX.addEventListener('click', fecharModalDetalhesDia);
  if (modalBackdrop) {
    modalBackdrop.addEventListener('click', (e: Event) => {
      if (e.target === modalBackdrop) fecharModalDetalhesDia();
    });
  }

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      fecharModalDetalhesDia();
      fecharModalFormAgenda();
    }
  });
}

function init(): void {
  const selMes = document.getElementById('selectMesCalendario') as HTMLSelectElement | null;
  if (selMes) selMes.value = String(state.selectedMonth);
  bindEvents();
  renderizar();

  if (
    !state.agendaCloudLoaded &&
    !state.agendaCloudLoading &&
    window.OlymposSupabase &&
    typeof window.OlymposSupabase.carregarAgendaEventos === 'function'
  ) {
    state.agendaCloudLoading = true;
    window.OlymposSupabase
      .carregarAgendaEventos(state.selectedYear)
      .then(async (eventosSup: unknown[]) => {
        state.agendaCloudLoading = false;
        state.agendaCloudLoaded = true;
        if (Array.isArray(eventosSup) && eventosSup.length > 0) {
          const locais = obterEventosAgendaCustom();
          const mapLocais: Record<string, CalendarioEvento> = {};
          locais.forEach((l) => {
            mapLocais[l.id] = l;
          });
          (eventosSup as CalendarioEvento[]).forEach((s) => {
            mapLocais[s.id] = Object.assign({}, mapLocais[s.id] || {}, s);
          });
          const listaUnificada = Object.keys(mapLocais).map((k) => mapLocais[k]);
          salvarListaAgendaCustom(listaUnificada);
          void window.OlymposOfflineCache?.saveOfflineSnapshot('calendario', listaUnificada);
        } else {
          const locaisExistentes = obterEventosAgendaCustom();
          if (locaisExistentes.length > 0) {
            void window.OlymposOfflineCache?.saveOfflineSnapshot('calendario', locaisExistentes);
          } else {
            const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('calendario');
            if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
              salvarListaAgendaCustom(snap.items as CalendarioEvento[]);
            }
          }
        }
        window.OlymposPwa?.updateOfflineBanner?.();
        sincronizarUi();
      })
      .catch(async (err: unknown) => {
        state.agendaCloudLoading = false;
        console.warn('[Calendario] Carregamento inicial do Supabase em background:', err);
        if (obterEventosAgendaCustom().length === 0) {
          const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('calendario');
          if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
            salvarListaAgendaCustom(snap.items as CalendarioEvento[]);
            sincronizarUi();
          }
        }
        window.OlymposPwa?.updateOfflineBanner?.();
      });
  }
}

export const calendarioController = {
  init,
  setAno,
  setTab,
  setFiltro,
  setMes,
  setSetor,
  exportarIcal,
  abrirModalDetalhesDia,
  fecharModalDetalhesDia,
  abrirModalFormAgenda,
  fecharModalFormAgenda,
  salvarEventoAgenda,
  excluirEventoAgenda,
  concluirEventoAgenda,
  reabrirEventoAgenda,
  obterEventosAgendaCustom,
  getDadosAno: (ano: number) => (ano === 2027 ? DADOS_2027 : DADOS_2026),
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.calendario = calendarioController;
  window.concluirEventoAgenda = (id: string) => {
    window.OlymposViews?.calendario?.concluirEventoAgenda?.(id);
  };
  window.reabrirEventoAgenda = (id: string) => {
    window.OlymposViews?.calendario?.reabrirEventoAgenda?.(id);
  };
}
