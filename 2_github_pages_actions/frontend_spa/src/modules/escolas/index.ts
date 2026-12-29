/**
 * Hub Olympos V5.9 — Orquestrador Modular: Escolas, CEIs e Instituições de Ceará-Mirim
 */
import { closeModal, openModal } from '../../core/modalManager';
import {
  consultarVitrineRedeEscolarPublica,
  formatarEtapaVitrine,
  formatarPoloProvisorioVitrine,
  montarHrefEmail,
  montarHrefTelefone,
  type VitrineEscolaPublica
} from '../f20Contratos';
import {
  definirEscolasPublicasVitrine,
  escapeHtml,
  escolasState,
  estaEmCearaMirim,
  garantirBancoInicial,
  isModoInternoEscolas,
  limparArmazenamentoInternoEscolas,
  limparEscolasPublicasVitrine,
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
import { renderLegendaSimbolosEscolasHtml } from './simbolosMapa';

interface BoundElement extends HTMLElement {
  _bound?: boolean;
  _sortBound?: boolean;
}

let observerEscolas: MutationObserver | null = null;
let cargaEscolasSeq = 0;
let cargaEscolasAbort: AbortController | null = null;
let retryVitrineTimer: number | null = null;
let vitrinePublicaPorInep = new Map<string, VitrineEscolaPublica>();
let authListenerBoundEscolas = false;

function pararRetryVitrine(): void {
  if (retryVitrineTimer !== null) {
    window.clearInterval(retryVitrineTimer);
    retryVitrineTimer = null;
  }
}

function setBannerVitrineEscolas(
  texto: string,
  tom: 'info' | 'ok' | 'warn' | 'error' = 'info',
  opcoes?: { alerta?: boolean; onRetry?: () => void; retryLabel?: string; retryDisabled?: boolean }
): void {
  const el = document.getElementById('escolasVitrineStatusBanner');
  if (!el) return;
  if (!texto) {
    el.className = 'f20-status-banner hidden';
    el.replaceChildren();
    el.setAttribute('role', 'status');
    return;
  }
  el.className = `f20-status-banner${tom !== 'info' ? ` is-${tom}` : ''}`;
  el.setAttribute('role', opcoes?.alerta ? 'alert' : 'status');
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = texto;
  el.appendChild(span);
  if (opcoes?.onRetry) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btnEscolasVitrineRetry';
    btn.className = 'btn btn-primary btn-sm';
    btn.textContent = opcoes.retryLabel || 'Tentar novamente';
    btn.disabled = Boolean(opcoes.retryDisabled);
    btn.addEventListener('click', opcoes.onRetry);
    el.appendChild(btn);
  }
}

function adaptEscolaVitrineParaCatalogo(v: VitrineEscolaPublica): Record<string, any> {
  const segs =
    Array.isArray(v.etapas_ofertadas) && v.etapas_ofertadas.length > 0
      ? v.etapas_ofertadas.map((et) => formatarEtapaVitrine(et))
      : [];
  return {
    id: `inep_${v.inep}`,
    inep: v.inep,
    nome: v.nome,
    categoria: v.categoria || '',
    rede: 'Municipal',
    zona: v.zona || 'Urbana',
    bairroDistrito: v.bairro_distrito || '',
    poloTerritorial: v.polo_territorial || '',
    endereco: v.endereco || '',
    lat: v.latitude,
    lng: v.longitude,
    segmentos: segs,
    turnos: v.turnos || [],
    etapasOfertadas: v.etapas_ofertadas || [],
    horarioAtendimentoSecretaria: v.horario_atendimento_secretaria || '',
    telefoneInstitucionalPublico: v.telefone_institucional_publico || '',
    emailInstitucionalPublico: v.email_institucional_publico || '',
    status: 'ATIVA',
    diretor: '',
    telefone: '',
  };
}

function renderizarInterface(): void {
  renderizarKpis();
  renderizarMarcadores();
  renderizarTabela();
  if (isModoInternoEscolas()) {
    const escolasAtual = obterEscolas();
    if (escolasAtual.length > 0) {
      void window.OlymposOfflineCache?.saveOfflineSnapshot('escolas', escolasAtual);
    }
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
    if (typeof root.replaceChildren === 'function') root.replaceChildren();
    else root.innerHTML = '';
    return;
  }
  void import('./mapaCamadasPedagogicas').then((mod) => {
    void mod.montarCamadasPedagogicasEscolas();
  });
}

function atualizarPermissoesMapa(): void {
  const canEdit = podeEditar();
  const modoInterno = isModoInternoEscolas();
  ['btnNovaEscola', 'btnImportarEscolasJson', 'btnRestaurarEscolasPadrao', 'escolasCoordLiveDisplay'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('hidden', !canEdit);
    el.style.display = canEdit ? '' : 'none';
    el.setAttribute('aria-hidden', canEdit ? 'false' : 'true');
  });
  const maisAcoes = document.getElementById('escolasMaisAcoesMenu');
  if (maisAcoes) maisAcoes.classList.toggle('hidden', !modoInterno);

  const legendaEl = document.getElementById('escolasMapaLegenda');
  if (legendaEl) {
    legendaEl.innerHTML = renderLegendaSimbolosEscolasHtml({ incluirRedes: modoInterno });
  }

  // Rede permanece restrita à gestão interna enquanto VitrineEscolaPublica não inclui `rede`
  const redeField = document.getElementById('escolaFiltroRedeSelect')?.closest('.filter-select-field') as HTMLElement | null;
  if (redeField) redeField.classList.toggle('hidden', !modoInterno);
  ['kpiEscolasEstaduais', 'kpiEscolasFederais', 'kpiEscolasPrivadas'].forEach((id) => {
    const card = document.getElementById(id)?.closest('.stat-card') as HTMLElement | null;
    if (card) card.classList.toggle('hidden', !modoInterno);
  });

  if (!canEdit) fecharModal();
  sincronizarCamadasBiEscolas();
  if (mapaPronto()) renderizarMarcadores();
  if (document.getElementById('tabelaEscolasBody')) renderizarTabela();
}

function cancelarCargaEscolas(): void {
  cargaEscolasSeq++;
  pararRetryVitrine();
  if (cargaEscolasAbort) {
    cargaEscolasAbort.abort();
    cargaEscolasAbort = null;
  }
}

function iniciarContagemRetryVitrine(segundos: number, msgBase: string): void {
  pararRetryVitrine();
  let restante = Math.max(1, segundos);
  const atualizar = () => {
    if (restante <= 0) {
      pararRetryVitrine();
      setBannerVitrineEscolas('Limite temporário encerrado. Você já pode tentar novamente.', 'warn', {
        alerta: false,
        retryLabel: 'Tentar novamente',
        onRetry: () => void carregarCatalogoEscolas(true),
      });
      return;
    }
    setBannerVitrineEscolas(`${msgBase} (${restante}s restantes)`, 'warn', {
      alerta: true,
      retryDisabled: true,
      retryLabel: `Aguardar (${restante}s)`,
      onRetry: () => void carregarCatalogoEscolas(true),
    });
    restante--;
  };
  atualizar();
  retryVitrineTimer = window.setInterval(atualizar, 1000);
}

async function carregarVitrinePublicaEscolas(): Promise<void> {
  cancelarCargaEscolas();
  const seq = cargaEscolasSeq;
  const ctrl = new AbortController();
  cargaEscolasAbort = ctrl;

  vitrinePublicaPorInep = new Map();
  limparEscolasPublicasVitrine();
  renderizarInterface();
  setBannerVitrineEscolas('Consultando vitrine pública da rede escolar...', 'info');

  const res = await consultarVitrineRedeEscolarPublica({ signal: ctrl.signal });
  if (seq !== cargaEscolasSeq || isModoInternoEscolas()) return;
  cargaEscolasAbort = null;

  if (!res.ok) {
    if (res.abortado) return;
    vitrinePublicaPorInep = new Map();
    limparEscolasPublicasVitrine();
    renderizarInterface();
    if (res.status === 429) {
      iniciarContagemRetryVitrine(
        res.retryAfterSeconds || 60,
        'Limite de consultas da vitrine pública atingido. Aguarde para tentar novamente.',
      );
      return;
    }
    setBannerVitrineEscolas(res.mensagem, 'error', {
      alerta: true,
      onRetry: () => void carregarCatalogoEscolas(true),
    });
    return;
  }

  const mapa = new Map<string, VitrineEscolaPublica>();
  for (const esc of res.dados.escolas) mapa.set(esc.inep, esc);
  vitrinePublicaPorInep = mapa;
  definirEscolasPublicasVitrine(res.dados.escolas.map(adaptEscolaVitrineParaCatalogo));
  renderizarInterface();

  if (res.dados.escolas.length === 0) {
    setBannerVitrineEscolas(
      'Nenhuma unidade escolar homologada publicada na vitrine pública neste momento.',
      'warn',
    );
  } else {
    setBannerVitrineEscolas('', 'info');
  }
}

async function carregarCatalogoEscolas(forcar = false): Promise<void> {
  if (!isModoInternoEscolas()) {
    if (!forcar && escolasState.supabaseInicialCarregado) return;
    escolasState.supabaseInicialCarregado = true;
    await carregarVitrinePublicaEscolas();
    return;
  }

  if (!forcar && escolasState.supabaseInicialCarregado) return;
  escolasState.supabaseInicialCarregado = true;
  cancelarCargaEscolas();
  setBannerVitrineEscolas('', 'info');
  garantirBancoInicial();

  if (!window.OlymposSupabase || typeof window.OlymposSupabase.carregarEscolas !== 'function') return;

  const seq = cargaEscolasSeq;
  try {
    const listaRemota = await window.OlymposSupabase.carregarEscolas();
    if (seq !== cargaEscolasSeq || !isModoInternoEscolas()) return;

    if (Array.isArray(listaRemota) && listaRemota.length > 0) {
      const listaSanitizada = listaRemota.map(sanitizarRegistroEscola);
      salvarEscolas(listaSanitizada);
      void window.OlymposOfflineCache?.saveOfflineSnapshot('escolas', listaSanitizada);
      window.OlymposPwa?.updateOfflineBanner?.();
      renderizarInterface();
    } else if (obterEscolas().length === 0) {
      const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('escolas');
      if (seq !== cargaEscolasSeq || !isModoInternoEscolas()) return;
      if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
        salvarEscolas(snap.items.map(sanitizarRegistroEscola));
        renderizarInterface();
      }
      window.OlymposPwa?.updateOfflineBanner?.();
    }
  } catch (err) {
    if (seq !== cargaEscolasSeq || !isModoInternoEscolas()) return;
    console.warn('[EscolasView] Falha ao sincronizar catálogo inicial do Supabase:', err);
    if (obterEscolas().length === 0) {
      const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('escolas');
      if (seq !== cargaEscolasSeq || !isModoInternoEscolas()) return;
      if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
        salvarEscolas(snap.items.map(sanitizarRegistroEscola));
        renderizarInterface();
      }
    }
    window.OlymposPwa?.updateOfflineBanner?.();
  }
}

function observarVisibilidadePagina(): void {
  const pageEscolas = document.getElementById('page-escolas');
  if (!pageEscolas || observerEscolas) return;

  observerEscolas = new MutationObserver(() => {
    if (!pageEscolas.classList.contains('hidden')) {
      setTimeout(() => invalidarTamanhoMapa(), 120);
      void carregarCatalogoEscolas(false);
    }
  });
  observerEscolas.observe(pageEscolas, { attributes: true, attributeFilter: ['class', 'style'] });
}

function fecharFichaPublicaDialog(): void {
  const dlg = document.getElementById('escolasFichaPublicaDialog') as HTMLDialogElement | null;
  if (dlg) closeModal(dlg);
}

function abrirFichaPublica(inepRaw: string): void {
  const inep = String(inepRaw || '').trim();
  const esc = vitrinePublicaPorInep.get(inep);
  if (!esc) {
    window.OlymposApp?.showToast?.('Ficha pública indisponível para esta unidade.', true);
    return;
  }

  let dlg = document.getElementById('escolasFichaPublicaDialog') as HTMLDialogElement | null;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'escolasFichaPublicaDialog';
    dlg.className = 'olympos-native-dialog';
    dlg.setAttribute('closedby', 'any');
    dlg.setAttribute('aria-labelledby', 'escolasFichaPublicaTitulo');
    dlg.innerHTML =
      '<div class="modal-card f20-shell" style="max-width:620px;width:100%;">' +
        '<div class="f20-context-bar">' +
          '<div>' +
            '<span class="modal-context">Ficha pública · Vitrine SMEB</span>' +
            '<h3 id="escolasFichaPublicaTitulo" style="margin:0.2rem 0 0;"></h3>' +
          '</div>' +
          '<button type="button" id="btnFecharEscolasFichaPublica" class="icon-capsule-btn" aria-label="Fechar ficha pública">×</button>' +
        '</div>' +
        '<div id="escolasFichaPublicaBody" style="display:grid;gap:0.75rem;"></div>' +
      '</div>';
    (document.getElementById('modal-root') || document.body).appendChild(dlg);
    dlg.querySelector('#btnFecharEscolasFichaPublica')?.addEventListener('click', fecharFichaPublicaDialog);
  }

  const titulo = dlg.querySelector('#escolasFichaPublicaTitulo');
  const body = dlg.querySelector('#escolasFichaPublicaBody');
  if (titulo) titulo.textContent = esc.nome;
  if (body) {
    const hrefTel = montarHrefTelefone(esc.telefone_institucional_publico);
    const hrefEmail = montarHrefEmail(esc.email_institucional_publico);
    const contatosHtml =
      hrefTel || hrefEmail
        ? '<div class="f20-contact-list">' +
            (hrefTel ? `<a href="${escapeHtml(hrefTel)}" class="f20-contact-link">Ligar: ${escapeHtml(esc.telefone_institucional_publico)}</a>` : '') +
            (hrefEmail ? `<a href="${escapeHtml(hrefEmail)}" class="f20-contact-link">E-mail: ${escapeHtml(esc.email_institucional_publico)}</a>` : '') +
          '</div>'
        : '';
    const etapasTxt = esc.etapas_ofertadas.length > 0 ? esc.etapas_ofertadas.map(formatarEtapaVitrine).join(', ') : 'Não informado';
    const turnosTxt = esc.turnos.length > 0 ? esc.turnos.join(', ') : 'Não informado';

    body.innerHTML =
      `<div class="f20-card-meta">` +
        `<span class="f20-badge f20-badge--info f20-mono">INEP ${escapeHtml(esc.inep)}</span>` +
        `<span class="f20-badge f20-badge--neutral">${escapeHtml(esc.categoria || 'Escola')}</span>` +
        `<span class="f20-badge f20-badge--neutral">${escapeHtml(esc.zona || 'Urbana')}</span>` +
        `<span class="f20-badge f20-badge--warn">${escapeHtml(formatarPoloProvisorioVitrine(esc.polo_territorial))}</span>` +
      `</div>` +
      `<dl class="f20-detail-dl">` +
        `<div><dt>Bairro / Distrito</dt><dd>${escapeHtml(esc.bairro_distrito || 'Não informado')}</dd></div>` +
        `<div><dt>Endereço</dt><dd>${escapeHtml(esc.endereco || 'Não informado')}</dd></div>` +
        `<div><dt>Etapas ofertadas</dt><dd>${escapeHtml(etapasTxt)}</dd></div>` +
        `<div><dt>Turnos</dt><dd>${escapeHtml(turnosTxt)}</dd></div>` +
        (esc.horario_atendimento_secretaria
          ? `<div><dt>Atendimento da secretaria</dt><dd>${escapeHtml(esc.horario_atendimento_secretaria)}</dd></div>`
          : '') +
      `</dl>` +
      contatosHtml;
  }

  openModal(dlg);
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
  if (!authListenerBoundEscolas) {
    authListenerBoundEscolas = true;
    window.addEventListener('olympos:auth-changed', () => {
      cancelarCargaEscolas();
      fecharFichaPublicaDialog();
      const drawer360 = document.getElementById('fichaEscola360Drawer') as HTMLDialogElement | null;
      if (drawer360) closeModal(drawer360);
      vitrinePublicaPorInep = new Map();
      limparEscolasPublicasVitrine();
      if (!isModoInternoEscolas()) {
        limparArmazenamentoInternoEscolas();
        void window.OlymposOfflineCache?.clearOfflineSnapshot?.('escolas');
      }
      escolasState.supabaseInicialCarregado = false;
      escolasState.selectedEscolaId = null;
      escolasState.paginaTabelaAtual = 1;
      atualizarPermissoesMapa();
      renderizarInterface();
      const pageEscolas = document.getElementById('page-escolas');
      if (pageEscolas && !pageEscolas.classList.contains('hidden')) {
        void carregarCatalogoEscolas(true);
      }
    });
  }
}

function init(): void {
  const filtros = document.querySelector<HTMLDetailsElement>('#page-escolas .hub-school-filters');
  if (filtros && !filtros.dataset.inicializado) {
    filtros.open = !window.matchMedia('(max-width: 760px)').matches;
    filtros.dataset.inicializado = 'true';
  }
  if (isModoInternoEscolas()) {
    garantirBancoInicial();
  }
  bindEvents();
  inicializarMapa(validarCoordenadasForm);
  atualizarPermissoesMapa();
  renderizarInterface();
  observarVisibilidadePagina();
  void carregarCatalogoEscolas(false);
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
  abrirFichaPublica,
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
