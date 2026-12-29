/**
 * Hub Olympos V5.9 — Página Modular 6: Diário Oficial FEMURN (Fogo de Prometheus — 2 Frentes)
 */
import '../styles/f14Integracao.css';
import { enhanceSearchableSelect, syncSearchableSelect } from '../core/searchableSelect';
import { sanitizeHref } from '../core/safeUrl';
import {
  type ActiveFilterChip,
  loadModuleFilters,
  renderActiveFilterChips,
  saveModuleFilters,
} from '../core/filterState';
import { renderTableEmptyState } from '../core/uiStates';

export interface PublicacaoUnificadaItem {
  id?: string;
  data: string;
  setor: string;
  categoria: string;
  escopoOrgao?: string;
  secretariaOrigem?: string;
  relevanciaSmeb?: boolean;
  resumoIa?: string;
  textoResumoOrigem?: string;
  prazosIa?: Array<Record<string, any> | string>;
  tagsIa?: string[];
  modeloIa?: string;
  titulo: string;
  codigo: string;
  servidores: string[];
  matriculas: string[];
  url: string;
  isDriveLink?: boolean;
  urlMateria?: string;
  origem?: string;
  planilhaNome?: string;
}

const pendenciasCriadasPorCodigo = new Map<string, string>();
let ultimosItensPaginados: PublicacaoUnificadaItem[] = [];
let ultimoCodigoFocado = '';
let deveRestaurarFocoAto = false;

function usuarioAutenticadoDiario(): boolean {
  const sess = window.OlymposApp?.getSession?.();
  return Boolean(sess && sess.perfil);
}

function usuarioPodeGerarPendenciaDiario(): boolean {
  if (!usuarioAutenticadoDiario()) return false;
  const rbac = window.OlymposRbac;
  if (!rbac || typeof rbac.can !== 'function') return true;
  return Boolean(rbac.can('chamados.criar') || rbac.can('diario_oficial.gerir'));
}

function garantirBotaoVoltarFiltros(): void {
  const summary = document.getElementById('prometheusFilterSummary');
  if (!summary || document.getElementById('diarioVoltarFiltrosBtn')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'diarioVoltarFiltrosBtn';
  btn.className = 'btn btn-ghost btn-sm diario-voltar-filtros-btn';
  btn.textContent = 'Voltar aos filtros';
  btn.addEventListener('click', () => {
    const search = document.getElementById('prometheusSearchInput');
    if (search) {
      search.scrollIntoView({ behavior: 'smooth', block: 'center' });
      search.focus();
    }
  });
  summary.appendChild(btn);
}

function restaurarFocoUltimoAto(): void {
  if (!deveRestaurarFocoAto || !ultimoCodigoFocado) return;
  deveRestaurarFocoAto = false;
  const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('#prometheusTableBody tr.diario-ato'));
  const targetRow = rows.find((tr) => tr.getAttribute('data-diario-codigo') === ultimoCodigoFocado);
  if (!targetRow) return;
  targetRow.scrollIntoView({ block: 'center', behavior: 'auto' });
  const focusable = targetRow.querySelector<HTMLElement>(
    '.diario-gerar-pendencia-btn, .diario-pendencia-chip, .diario-doc-actions a, summary'
  );
  focusable?.focus({ preventScroll: true });
}

interface BoundElement extends HTMLElement {
  _bound?: boolean;
}

let publicacoesUnificadas: PublicacaoUnificadaItem[] = [];
let isLoaded = false;
let paginaAtual = 1;
const ITENS_POR_PAGINA = 20;

const DIARIO_FILTER_STORAGE_KEY = 'olympos_diario_filters_v1';
let secretariaRestauradaPendente = '';

function restaurarFiltrosDiario(): void {
  try {
    const saved = loadModuleFilters('diario') || (() => {
      const raw = sessionStorage.getItem(DIARIO_FILTER_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, string>) : null;
    })();
    if (!saved) return;
    const setVal = (id: string, v: unknown) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (el && typeof v === 'string') el.value = v;
    };
    if (saved.period) setVal('prometheusPeriodFilter', saved.period);
    if (saved.sector) setVal('prometheusSectorFilter', saved.sector);
    if (saved.escopo) setVal('prometheusEscopoFilter', saved.escopo);
    if (saved.sort) setVal('prometheusSortFilter', saved.sort);
    if (typeof saved.search === 'string') setVal('prometheusSearchInput', saved.search);
    if (saved.secretaria && saved.secretaria !== 'TODAS') {
      secretariaRestauradaPendente = String(saved.secretaria);
    }
  } catch {
    // ignora sessionStorage indisponível
  }
}

function getVal(id: string, fallback: string): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  return el?.value || fallback;
}

function salvarEAtualizarBotaoLimparFiltros(): void {
  const period = getVal('prometheusPeriodFilter', 'SEMANA');
  const sector = getVal('prometheusSectorFilter', 'TODOS');
  const escopo = getVal('prometheusEscopoFilter', 'SMEB');
  const secretaria = getVal('prometheusSecretariaFilter', 'TODAS');
  const sort = getVal('prometheusSortFilter', 'DATA_DESC');
  const search = getVal('prometheusSearchInput', '').trim();

  const hasCustom =
    period !== 'SEMANA' ||
    sector !== 'TODOS' ||
    escopo !== 'SMEB' ||
    secretaria !== 'TODAS' ||
    sort !== 'DATA_DESC' ||
    search.length > 0;

  const btnClear = document.getElementById('prometheusClearFiltersBtn');
  if (btnClear) btnClear.classList.toggle('hidden', !hasCustom);

  const activeSelectCount =
    (period !== 'SEMANA' ? 1 : 0) +
    (sector !== 'TODOS' ? 1 : 0) +
    (escopo !== 'SMEB' ? 1 : 0) +
    (secretaria !== 'TODAS' ? 1 : 0) +
    (sort !== 'DATA_DESC' ? 1 : 0);
  const btnToggleMob = document.getElementById('diarioToggleFiltrosMobileBtn');
  if (btnToggleMob) {
    btnToggleMob.textContent =
      activeSelectCount > 0 ? `Filtros avançados (${activeSelectCount})` : 'Filtros avançados';
  }

  const nextState: Record<string, string> = {};
  if (period !== 'SEMANA') nextState.period = period;
  if (sector !== 'TODOS') nextState.sector = sector;
  if (escopo !== 'SMEB') nextState.escopo = escopo;
  if (secretaria !== 'TODAS') nextState.secretaria = secretaria;
  if (sort !== 'DATA_DESC') nextState.sort = sort;
  if (search) nextState.search = search;
  saveModuleFilters('diario', nextState);

  const selectedLabel = (id: string, fallback: string) => {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    const opt = sel?.options?.[sel.selectedIndex];
    return (opt?.textContent || fallback).trim();
  };
  const chips: ActiveFilterChip[] = [];
  if (search) chips.push({ key: 'search', label: 'Busca', value: search });
  if (escopo !== 'SMEB') chips.push({ key: 'escopo', label: 'Escopo', value: selectedLabel('prometheusEscopoFilter', escopo) });
  if (secretaria !== 'TODAS') chips.push({ key: 'secretaria', label: 'Secretaria', value: secretaria });
  if (period !== 'SEMANA') chips.push({ key: 'period', label: 'Período', value: selectedLabel('prometheusPeriodFilter', period) });
  if (sector !== 'TODOS') chips.push({ key: 'sector', label: 'Setor', value: sector });
  if (sort !== 'DATA_DESC') chips.push({ key: 'sort', label: 'Ordem', value: selectedLabel('prometheusSortFilter', sort) });

  renderActiveFilterChips(
    document.getElementById('diarioActiveFilterChips'),
    chips,
    (key) => {
      const resetMap: Record<string, { id: string; value: string; tom?: boolean }> = {
        search: { id: 'prometheusSearchInput', value: '' },
        escopo: { id: 'prometheusEscopoFilter', value: 'SMEB' },
        secretaria: { id: 'prometheusSecretariaFilter', value: 'TODAS', tom: true },
        period: { id: 'prometheusPeriodFilter', value: 'SEMANA' },
        sector: { id: 'prometheusSectorFilter', value: 'TODOS' },
        sort: { id: 'prometheusSortFilter', value: 'DATA_DESC' },
      };
      const cfg = resetMap[key];
      if (!cfg) return;
      const targetEl = document.getElementById(cfg.id) as HTMLInputElement | HTMLSelectElement | null;
      if (targetEl) targetEl.value = cfg.value;
      if (cfg.tom) syncSearchableSelect(targetEl as HTMLSelectElement | null);
      if (key === 'secretaria') secretariaRestauradaPendente = '';
      paginaAtual = 1;
      salvarEAtualizarBotaoLimparFiltros();
      renderizarTabela();
    },
  );

  try {
    if (!hasCustom) {
      sessionStorage.removeItem(DIARIO_FILTER_STORAGE_KEY);
    }
  } catch {
    // ignora sessionStorage indisponível
  }
}

function init(): void {
  restaurarFiltrosDiario();
  bindEvents();
  salvarEAtualizarBotaoLimparFiltros();
  void enhanceSearchableSelect(
    document.getElementById('prometheusSecretariaFilter') as HTMLSelectElement | null,
    { placeholder: 'Filtrar secretaria...' },
  );
  if (!isLoaded) {
    carregarPainel();
  } else {
    renderizarTabela();
  }
}

function bindEvents(): void {
  const bind = (id: string, evt: string, fn: EventListener) => {
    const el = document.getElementById(id) as BoundElement | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener(evt, fn);
    }
  };

  const filtrarERenderizar = () => {
    paginaAtual = 1;
    salvarEAtualizarBotaoLimparFiltros();
    renderizarTabela();
  };

  bind('prometheusSyncBtn', 'click', sincronizarMemoriaManual);
  bind('prometheusChatSummaryBtn', 'click', dispararResumoChat);
  bind('prometheusTriggerActionBtn', 'click', () => {
    void dispararColetaGitHubActions();
  });
  bind('prometheusPeriodFilter', 'change', filtrarERenderizar);
  bind('prometheusSectorFilter', 'change', filtrarERenderizar);
  bind('prometheusEscopoFilter', 'change', filtrarERenderizar);
  bind('prometheusSecretariaFilter', 'change', filtrarERenderizar);
  bind('prometheusSortFilter', 'change', filtrarERenderizar);
  bind('prometheusSearchInput', 'input', filtrarERenderizar);
  bind('diarioToggleFiltrosMobileBtn', 'click', () => {
    const wrap = document.getElementById('diarioFiltrosAvancadosWrap');
    const btn = document.getElementById('diarioToggleFiltrosMobileBtn');
    if (!wrap || !btn) return;
    const isOpen = wrap.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });
  bind('prometheusClearFiltersBtn', 'click', () => {
    const setDef = (id: string, v: string) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = v;
    };
    setDef('prometheusPeriodFilter', 'SEMANA');
    setDef('prometheusSectorFilter', 'TODOS');
    setDef('prometheusEscopoFilter', 'SMEB');
    setDef('prometheusSecretariaFilter', 'TODAS');
    syncSearchableSelect(document.getElementById('prometheusSecretariaFilter') as HTMLSelectElement | null);
    setDef('prometheusSortFilter', 'DATA_DESC');
    setDef('prometheusSearchInput', '');
    secretariaRestauradaPendente = '';
    paginaAtual = 1;
    salvarEAtualizarBotaoLimparFiltros();
    renderizarTabela();
  });

  const ordenarPeloCabecalho = (primeiraOrdem: string, segundaOrdem: string) => {
    const sortSelect = document.getElementById('prometheusSortFilter') as HTMLSelectElement | null;
    if (!sortSelect) return;
    sortSelect.value = sortSelect.value === primeiraOrdem ? segundaOrdem : primeiraOrdem;
    filtrarERenderizar();
  };
  bind('btnDiarioOrdenarData', 'click', () => ordenarPeloCabecalho('DATA_DESC', 'DATA_ASC'));
  bind('btnDiarioOrdenarAto', 'click', () => ordenarPeloCabecalho('NOME_AZ', 'NOME_ZA'));

  bind('diarioSalvarBoletimEmailBtn', 'click', () => {
    const inEl = document.getElementById('diarioBoletimEmailInput') as HTMLInputElement | null;
    if (window.OlymposApp && typeof window.OlymposApp.salvarBoletimEmails === 'function') {
      window.OlymposApp.salvarBoletimEmails(inEl ? inEl.value : '');
    }
  });

  if (typeof window !== 'undefined' && !(window as unknown as { _boundDiarioAuthCleanup?: boolean })._boundDiarioAuthCleanup) {
    (window as unknown as { _boundDiarioAuthCleanup?: boolean })._boundDiarioAuthCleanup = true;
    window.addEventListener('olympos:auth-changed', () => {
      pendenciasCriadasPorCodigo.clear();
      ultimoCodigoFocado = '';
      deveRestaurarFocoAto = false;
      if (document.getElementById('prometheusTableBody')) {
        renderizarTabela();
      }
    });
  }
}

function nomeOrgao(nome?: string): string {
  const siglas = new Set(['SMEB', 'SME', 'RN', 'CME', 'IPRECON', 'SMAS', 'SEMED', 'CM']);
  return String(nome || '').trim().replace(/\s+/g, ' ').split(' ').map((parte, i) => {
    if (siglas.has(parte.toUpperCase())) return parte.toUpperCase();
    const palavra = parte.toLocaleLowerCase('pt-BR');
    return i && /^(do|da|de|dos|das|e)$/.test(palavra) ? palavra : palavra.replace(/^./, v => v.toLocaleUpperCase('pt-BR'));
  }).join(' ');
}

function atualizarOpcoesSecretaria(): void {
  const sel = document.getElementById('prometheusSecretariaFilter') as HTMLSelectElement | null;
  if (!sel) return;
  const anterior = secretariaRestauradaPendente || sel.value || 'TODAS';
  const prev = anterior === 'TODAS' ? anterior : nomeOrgao(anterior);
  secretariaRestauradaPendente = '';
  const secs = new Set<string>();
  publicacoesUnificadas.forEach((p) => {
    const s = nomeOrgao(p.secretariaOrigem || p.setor);
    if (s) secs.add(s);
  });
  const sorted = Array.from(secs).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const esc =
    window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function'
      ? window.OlymposApp.escapeHtml
      : (v: unknown) => String(v == null ? '' : v);
  sel.innerHTML =
    `<option value="TODAS">Todas (${sorted.length})</option>` +
    sorted.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  if (prev !== 'TODAS' && secs.has(prev)) {
    sel.value = prev;
  } else {
    sel.value = 'TODAS';
  }
  void enhanceSearchableSelect(sel, { placeholder: 'Filtrar secretaria...' });
}

function integrarPublicacoesSupabase(lista: Array<Record<string, any>>): void {
  if (!Array.isArray(lista) || lista.length === 0) return;
  for (let i = publicacoesUnificadas.length - 1; i >= 0; i--) {
    if (publicacoesUnificadas[i].origem === 'Cache Offline') {
      publicacoesUnificadas.splice(i, 1);
    }
  }
  const urlsVistas = new Set(publicacoesUnificadas.map((x) => x.url));
  const codigosVistos = new Set(publicacoesUnificadas.map((x) => x.codigo).filter(Boolean));

  lista.forEach((item) => {
    const ner = (item.conteudo_ner || {}) as Record<string, any>;
    const cat = String(item.ato_tipo || 'PORTARIA').toUpperCase();
    let setor = String(item.orgao || 'Gabinete 2026');
    if (cat.includes('PORTARIA')) setor = 'Portarias 2026';
    else if (cat.includes('EDITAL') || cat.includes('PSS') || cat.includes('JURIDICO')) {
      setor = 'Assessoria Jurídica 2026';
    }

    const secretariaOrigem = String(item.secretaria_origem || ner.secretaria_origem || item.orgao || 'SMEB').trim();
    const entidadeStr = String(ner.entidade || '').toLowerCase();
    let escopoOrgao = String(item.escopo_orgao || '');
    if (!escopoOrgao) {
      const secLow = secretariaOrigem.toLowerCase();
      if (
        entidadeStr.indexOf('câmara') !== -1 ||
        entidadeStr.indexOf('camara') !== -1 ||
        secLow.indexOf('câmara') !== -1 ||
        secLow.indexOf('camara') !== -1
      ) {
        escopoOrgao = 'CAMARA_MUNICIPAL';
      } else if (secLow.indexOf('educa') !== -1 || secLow.indexOf('smeb') !== -1) {
        escopoOrgao = 'SMEB';
      } else if (secLow.indexOf('gabinete') !== -1) {
        escopoOrgao = 'GABINETE_PREFEITO';
      } else {
        escopoOrgao = 'OUTRAS_SECRETARIAS';
      }
    }
    const relevanciaSmeb =
      typeof item.relevancia_smeb === 'boolean'
        ? item.relevancia_smeb
        : escopoOrgao === 'SMEB' ||
          escopoOrgao === 'GABINETE_PREFEITO' ||
          /educa|smeb|escola|creche|cmei|fundeb|magist|professor/i.test(`${item.titulo || ''} ${secretariaOrigem}`);

    const codigo = String(
      item.codigo_femurn ||
        item.edicao ||
        (item.numero_ato ? `Ato ${item.numero_ato}` : ner.numero_ato ? `Ato ${ner.numero_ato}` : '')
    );
    const urlMateria = String(ner.url_materia || ner.link_pdf || '');
    const urlDrive = String(item.url_drive || item.url_arquivo || item.urlDrive || '');
    const url = urlDrive || urlMateria || 'https://drive.google.com/drive/folders/17h2eWxeZqXReWO397KeEd8UlZ2VOqVol';
    if (codigo && codigosVistos.has(codigo)) return;
    if (url && urlsVistas.has(url) && !codigo) return;
    if (url) urlsVistas.add(url);
    if (codigo) codigosVistos.add(codigo);

    publicacoesUnificadas.push({
      id: item.id ? String(item.id) : undefined,
      data: String(item.data_publicacao || item.data || '--'),
      setor,
      categoria: cat,
      escopoOrgao,
      secretariaOrigem,
      relevanciaSmeb: Boolean(relevanciaSmeb),
      resumoIa: String(item.resumo_ia || ner.resumo_ia || ''),
      textoResumoOrigem: String(item.resumo || item.resumo_ia || ner.resumo_ia || ''),
      prazosIa: Array.isArray(item.prazos_ia)
        ? item.prazos_ia
        : Array.isArray(ner.prazos_detectados)
          ? ner.prazos_detectados
          : [],
      tagsIa: Array.isArray(item.tags_ia) ? item.tags_ia : [],
      modeloIa: String(item.modelo_ia || ''),
      titulo: String(item.titulo || 'Publicação FEMURN'),
      codigo,
      servidores:
        Array.isArray(item.servidores_envolvidos) && item.servidores_envolvidos.length > 0
          ? item.servidores_envolvidos
          : ner.servidores || [],
      matriculas:
        Array.isArray(item.matriculas) && item.matriculas.length > 0 ? item.matriculas : ner.matriculas || [],
      url,
      isDriveLink: Boolean(urlDrive),
      urlMateria
    });
  });

  void window.OlymposOfflineCache?.saveOfflineSnapshot('diario', publicacoesUnificadas);
  window.OlymposPwa?.updateOfflineBanner?.();
  atualizarOpcoesSecretaria();
  renderizarTabela();
}

function integrarLinhasPlanilhas(linhas: Array<Record<string, any>>): void {
  if (!Array.isArray(linhas) || linhas.length === 0) return;
  const chavesVistas = new Set(
    publicacoesUnificadas.map((x) => `${x.url || ''}|${x.codigo || ''}|${x.titulo || ''}`)
  );

  linhas.forEach((item) => {
    const chave = `${item.url || ''}|${item.codigo || ''}|${item.titulo || ''}`;
    if (chavesVistas.has(chave)) return;
    chavesVistas.add(chave);

    const cat = String(item.categoria || 'ATO_OFICIAL').toUpperCase();
    let setor = String(item.setor || 'Gabinete 2026');
    if (cat.includes('PORTARIA')) setor = 'Portarias 2026';
    else if (cat.includes('EDITAL') || cat.includes('PSS') || cat.includes('JURIDICO')) {
      setor = 'Assessoria Jurídica 2026';
    }

    publicacoesUnificadas.push({
      data: String(item.data || '--'),
      setor,
      categoria: cat,
      titulo: String(item.titulo || 'Publicação Oficial'),
      codigo: String(item.codigo || (item.numeroAto ? `Ato ${item.numeroAto}` : '')),
      servidores: item.servidores || [],
      matriculas: item.matriculas || [],
      url: String(item.url || ''),
      planilhaNome: item.planilhaNome ? String(item.planilhaNome) : undefined,
      origem: item.planilhaNome ? `Planilha: ${item.planilhaNome}` : 'Planilha Diária'
    });
  });

  renderizarTabela();
}

function parseDataPublicacao(dataStr: unknown): Date | null {
  if (!dataStr) return null;
  if (dataStr instanceof Date) return isNaN(dataStr.getTime()) ? null : dataStr;
  const s = String(dataStr).trim();
  const mIso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (mIso) {
    return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
  }
  const mPt = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (mPt) {
    return new Date(parseInt(mPt[3], 10), parseInt(mPt[2], 10) - 1, parseInt(mPt[1], 10));
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function verificarFiltroPeriodo(dataStr: string, filtroPeriodo: string): boolean {
  if (!filtroPeriodo || filtroPeriodo === 'TODOS') return true;
  const dataAto = parseDataPublicacao(dataStr);
  if (!dataAto) return filtroPeriodo !== 'HOJE' && filtroPeriodo !== 'ANO';

  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const timestampAto = dataAto.getTime();
  const msPorDia = 24 * 60 * 60 * 1000;

  if (filtroPeriodo === 'HOJE') return dataAto.toDateString() === hoje.toDateString();
  if (filtroPeriodo === 'ANO') return dataAto.getFullYear() === hoje.getFullYear();

  if (filtroPeriodo === 'SEMANA') {
    const diaSemana = hoje.getDay();
    const diffSegunda = (diaSemana === 0 ? -6 : 1) - diaSemana;
    const inicioSemana = new Date(hoje);
    inicioSemana.setDate(hoje.getDate() + diffSegunda);
    inicioSemana.setHours(0, 0, 0, 0);

    const fimSemana = new Date(inicioSemana);
    fimSemana.setDate(inicioSemana.getDate() + 6);
    fimSemana.setHours(23, 59, 59, 999);

    const limiteSeteDias = new Date(hoje.getTime() - 7 * msPorDia);

    return (
      (timestampAto >= inicioSemana.getTime() && timestampAto <= fimSemana.getTime()) ||
      (timestampAto >= limiteSeteDias.getTime() && timestampAto <= fimSemana.getTime())
    );
  }

  if (filtroPeriodo === '15DIAS') {
    return timestampAto >= hoje.getTime() - 15 * msPorDia;
  }

  if (filtroPeriodo === 'MES') {
    return dataAto.getFullYear() === hoje.getFullYear() && dataAto.getMonth() === hoje.getMonth();
  }

  if (filtroPeriodo === '30DIAS') {
    return timestampAto >= hoje.getTime() - 30 * msPorDia;
  }

  return true;
}

function carregarPainel(): void {
  const inDiario = document.getElementById('diarioBoletimEmailInput') as HTMLInputElement | null;
  if (inDiario && !inDiario.value) {
    inDiario.value = localStorage.getItem('olympos_boletim_emails') || '';
  }

  const tbody = document.getElementById('prometheusTableBody');
  if (tbody && window.OlymposApp && typeof window.OlymposApp.renderSkeletonTable === 'function') {
    window.OlymposApp.renderSkeletonTable(tbody, 5, 4, ['15%', '20%', '50%', '15%']);
  }

  const restaurarSnapshotOfflineDiario = async () => {
    if (publicacoesUnificadas.length > 0) return;
    const snap = await window.OlymposOfflineCache?.loadOfflineSnapshot('diario');
    // A consulta online ou outra leitura do cache pode ter terminado durante o await.
    if (publicacoesUnificadas.length > 0) return;
    if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
      isLoaded = true;
      snap.items.forEach((cached: Record<string, any>) => {
        publicacoesUnificadas.push({
          data: String(cached.data || '--'),
          setor: String(cached.setor || 'SMEB'),
          categoria: String(cached.categoria || 'ATO_OFICIAL'),
          escopoOrgao: String(cached.escopoOrgao || 'SMEB'),
          secretariaOrigem: String(cached.secretariaOrigem || 'SMEB'),
          relevanciaSmeb: Boolean(cached.relevanciaSmeb ?? true),
          resumoIa: String(cached.resumoIa || ''),
          tagsIa: Array.isArray(cached.tagsIa) ? cached.tagsIa : [],
          modeloIa: String(cached.modeloIa || ''),
          titulo: String(cached.titulo || 'Publicação Oficial FEMURN'),
          codigo: String(cached.codigo || ''),
          servidores: [],
          matriculas: [],
          url: String(cached.url || ''),
          isDriveLink: Boolean(cached.isDriveLink),
          urlMateria: String(cached.urlMateria || ''),
          origem: 'Cache Offline',
        });
      });
      atualizarOpcoesSecretaria();
      renderizarTabela();
    }
    window.OlymposPwa?.updateOfflineBanner?.();
  };

  if (window.OlymposSupabase && typeof window.OlymposSupabase.carregarPublicacoesDiario === 'function') {
    void restaurarSnapshotOfflineDiario();
    window.OlymposSupabase
      .carregarPublicacoesDiario()
      .then(async (listaSupabase: Array<Record<string, any>>) => {
        if (Array.isArray(listaSupabase) && listaSupabase.length > 0) {
          isLoaded = true;
          integrarPublicacoesSupabase(listaSupabase);
          const stElem = document.getElementById('promWebhookStatus');
          const lrElem = document.getElementById('promLastRun');
          if (stElem) stElem.textContent = 'Acervo do Diário Oficial Conectado • Base Atualizada';
          if (lrElem) lrElem.textContent = 'Última sincronização: Base Atualizada';
        } else {
          await restaurarSnapshotOfflineDiario();
        }
      })
      .catch(async (eSup: unknown) => {
        console.warn('[DiarioOficial] Consulta Supabase em fallback:', eSup);
        await restaurarSnapshotOfflineDiario();
      });
  }

  window.OlymposApi.chamar(
    'prometheus_status',
    {},
    (res: any) => {
      const data = res && res.data ? res.data : res;
      const stElem = document.getElementById('promWebhookStatus');
      const lrElem = document.getElementById('promLastRun');
      const sheetBtn = document.getElementById('promSheetLinkBtn') as HTMLAnchorElement | null;

      if (!data || data.status === 'ERRO' || !data.statusWebhook) {
        isLoaded = true;
        if (stElem && publicacoesUnificadas.length === 0) {
          stElem.textContent = 'Integração Pronta • Base de atos oficiais disponível para consulta';
        }
        if (lrElem && publicacoesUnificadas.length === 0) {
          lrElem.textContent = 'Última sincronização: Acervo oficial 2026 atualizado';
        }
        renderizarTabela();
        return;
      }
      isLoaded = true;

      const sw = typeof data.statusWebhook === 'object' && data.statusWebhook ? data.statusWebhook : {};

      if (stElem) {
        stElem.textContent = sw.webhookAtivo
          ? 'Atualizações Diárias Ativas (23:00 BRT)'
          : 'Acervo do Diário Oficial Conectado • Base Atualizada';
      }
      if (lrElem) {
        lrElem.textContent =
          `Última sincronização: ${sw.ultimaExecucao || 'Base Atualizada'}` +
          (sw.totalSalvos !== undefined ? ` • ${sw.totalSalvos} ato(s) na última edição` : '');
      }
      if (sheetBtn) {
        sheetBtn.href = data.planilhaOficialUrl || 'https://docs.google.com/spreadsheets/d/1tU6rvgB2jNGaGqHK1oecNMQX7-5QcB8Q-1fNgzWcZqs/edit';
      }

      if (Array.isArray(data.linhasPlanilhas) && data.linhasPlanilhas.length > 0) {
        integrarLinhasPlanilhas(data.linhasPlanilhas);
      }

      const urlsVistas = new Set(publicacoesUnificadas.map((x) => x.url));

      (sw.publicacoes || []).forEach((p: Record<string, any>) => {
        const url = String(p.urlDrive || p.url || '');
        if (url && urlsVistas.has(url)) return;
        if (url) urlsVistas.add(url);
        let setor = 'Gabinete 2026';
        if (p.categoria === 'PORTARIA') setor = 'Portarias 2026';
        else if (String(p.entidade || '').includes('Câmara')) setor = 'Assessoria Jurídica 2026';

        publicacoesUnificadas.push({
          data: String(p.data || sw.dataReferencia || '--'),
          setor,
          categoria: String(p.categoria || 'ATO_OFICIAL'),
          titulo: String(p.titulo || 'Publicação FEMURN'),
          codigo: String(p.codigo || ''),
          servidores: p.servidores || [],
          matriculas: p.matriculas || [],
          url
        });
      });

      renderizarTabela();
    },
    () => {
      console.info('[DiarioOficial] Painel GAS offline ou não autenticado. Mantendo dados Supabase.');
      isLoaded = true;
      renderizarTabela();
    }
  );
}

function normalizarBuscaDiario(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}

function renderizarTabela(): void {
  const tbody = document.getElementById('prometheusTableBody');
  if (!tbody) return;

  const periodSelect = document.getElementById('prometheusPeriodFilter') as HTMLSelectElement | null;
  const periodFilter = periodSelect ? periodSelect.value : 'SEMANA';
  const sectorFilterEl = document.getElementById('prometheusSectorFilter') as HTMLSelectElement | null;
  const sectorFilter = sectorFilterEl ? sectorFilterEl.value : 'TODOS';
  const escopoEl = document.getElementById('prometheusEscopoFilter') as HTMLSelectElement | null;
  const escopoFilter = escopoEl ? escopoEl.value : 'SMEB';
  const secOrigEl = document.getElementById('prometheusSecretariaFilter') as HTMLSelectElement | null;
  const secOrigFilter = secOrigEl ? secOrigEl.value : 'TODAS';
  const termFilter = normalizarBuscaDiario(getVal('prometheusSearchInput', ''));

  const filtered = publicacoesUnificadas.filter((p) => {
    const matchPeriod = verificarFiltroPeriodo(p.data, periodFilter);
    const matchSector = sectorFilter === 'TODOS' || p.setor === sectorFilter;

    let matchEscopo = true;
    if (escopoFilter === 'SMEB') {
      matchEscopo = p.relevanciaSmeb !== false;
    } else if (escopoFilter === 'OUTRAS_SECRETARIAS') {
      matchEscopo =
        p.escopoOrgao === 'OUTRAS_SECRETARIAS' ||
        p.escopoOrgao === 'PREFEITURA_GERAL' ||
        (p.escopoOrgao === 'GABINETE_PREFEITO' && !p.relevanciaSmeb);
    } else if (escopoFilter === 'CAMARA_MUNICIPAL') {
      matchEscopo = p.escopoOrgao === 'CAMARA_MUNICIPAL';
    }

    const matchSecOrig = secOrigFilter === 'TODAS' || nomeOrgao(p.secretariaOrigem || p.setor) === nomeOrgao(secOrigFilter);
    if (!matchPeriod || !matchSector || !matchEscopo || !matchSecOrig) return false;
    if (!termFilter) return true;
    const blob = [
      p.titulo,
      p.codigo,
      p.categoria,
      p.secretariaOrigem || '',
      p.resumoIa || '',
      (p.tagsIa || []).join(' '),
      (p.servidores || []).join(' '),
      (p.matriculas || []).join(' '),
      p.origem || ''
    ].join(' ');
    return normalizarBuscaDiario(blob).includes(termFilter);
  });

  const sortSelect = document.getElementById('prometheusSortFilter') as HTMLSelectElement | null;
  const sortFilter = sortSelect ? sortSelect.value : 'DATA_DESC';

  const indData = document.getElementById('sortIndicatorData');
  const indNome = document.getElementById('sortIndicatorNome');
  const atualizarOrdemCabecalho = (indicador: HTMLElement | null, ordem: string | null) => {
    const cabecalho = indicador?.closest('th');
    if (ordem) cabecalho?.setAttribute('aria-sort', ordem);
    else cabecalho?.removeAttribute('aria-sort');
  };
  atualizarOrdemCabecalho(indData, sortFilter === 'DATA_DESC' ? 'descending' : sortFilter === 'DATA_ASC' ? 'ascending' : null);
  atualizarOrdemCabecalho(indNome, sortFilter === 'NOME_AZ' ? 'ascending' : sortFilter === 'NOME_ZA' ? 'descending' : null);
  if (indData) {
    indData.innerHTML = window.OlymposIcons
      ? window.OlymposIcons.ui(sortFilter === 'DATA_DESC' ? 'chevronDown' : sortFilter === 'DATA_ASC' ? 'chevronUp' : 'arrowUpDown')
      : '';
  }
  if (indNome) {
    indNome.innerHTML = window.OlymposIcons
      ? window.OlymposIcons.ui(sortFilter === 'NOME_AZ' ? 'chevronDown' : sortFilter === 'NOME_ZA' ? 'chevronUp' : 'arrowUpDown')
      : '';
  }

  filtered.sort((a, b) => {
    if (sortFilter === 'SMEB_DESC') {
      const relevancia = Number(b.relevanciaSmeb !== false) - Number(a.relevanciaSmeb !== false);
      if (relevancia) return relevancia;
    }
    if (sortFilter === 'DATA_DESC' || sortFilter === 'SMEB_DESC') {
      const da = parseDataPublicacao(a.data);
      const db = parseDataPublicacao(b.data);
      return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
    }
    if (sortFilter === 'DATA_ASC') {
      const da = parseDataPublicacao(a.data);
      const db = parseDataPublicacao(b.data);
      return (da ? da.getTime() : 0) - (db ? db.getTime() : 0);
    }
    if (sortFilter === 'NOME_AZ') {
      return (a.titulo || '').localeCompare(b.titulo || '', 'pt-BR');
    }
    if (sortFilter === 'NOME_ZA') {
      return (b.titulo || '').localeCompare(a.titulo || '', 'pt-BR');
    }
    return 0;
  });

  const activeBadge = document.getElementById('prometheusActivePeriodBadge');
  const scopeSummary = document.getElementById('diarioEscopoResumo');
  if (scopeSummary) scopeSummary.textContent = escopoEl?.selectedOptions[0]?.textContent || '';
  const countSummary = document.getElementById('prometheusCountSummary');
  const pagBar = document.getElementById('diarioPaginacaoBar');
  if (activeBadge && periodSelect) {
    const opt = periodSelect.options[periodSelect.selectedIndex];
    activeBadge.textContent = opt?.text || 'Última semana';
  }

  tbody.replaceChildren();
  if (filtered.length === 0) {
    if (countSummary) {
      countSummary.textContent = 'Nenhum resultado';
    }
    if (pagBar) pagBar.classList.add('hidden');

    const isPeriodoRestrito = periodFilter !== 'TODOS';
    const mensagemVazia = isPeriodoRestrito
      ? 'Amplie o período para consultar outras edições ou limpe os filtros.'
      : 'Tente outro termo, escopo ou secretaria.';
    renderTableEmptyState(tbody, {
      colspan: 4,
      icon: 'newspaper',
      title: 'Nenhuma publicação encontrada',
      description: mensagemVazia,
      extraActions: [
        ...(isPeriodoRestrito
          ? [
              {
                label: 'Ampliar período',
                id: 'diarioVerTodoAcervoBtn',
                variant: 'accent' as const,
                onClick: () => {
                  if (periodSelect) periodSelect.value = 'TODOS';
                  paginaAtual = 1;
                  salvarEAtualizarBotaoLimparFiltros();
                  renderizarTabela();
                },
              },
            ]
          : []),
        {
          label: 'Limpar filtros',
          id: 'diarioLimparFiltrosBtn',
          variant: 'secondary',
          onClick: () => {
            document.getElementById('prometheusClearFiltersBtn')?.click();
            document.getElementById('prometheusSearchInput')?.focus();
          },
        },
        {
          label: 'Atualizar lista',
          id: 'diarioAtualizarListaBtn',
          variant: 'primary',
          onClick: () => {
            carregarPainel();
          },
        },
      ],
    });
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(filtered, paginaAtual, ITENS_POR_PAGINA)
      : { items: filtered, paginaAtual: 1, totalPaginas: 1, totalItens: filtered.length, inicio: 1, fim: filtered.length };
  paginaAtual = pag.paginaAtual;

  if (countSummary) {
    countSummary.textContent = filtered.length === 1
      ? '1 publicação'
      : `${pag.inicio}–${pag.fim} de ${filtered.length} publicações`;
  }

  ultimosItensPaginados = pag.items;
  const isAutenticado = usuarioAutenticadoDiario();
  const podeGerarPendencia = usuarioPodeGerarPendenciaDiario();
  garantirBotaoVoltarFiltros();

  pag.items.forEach((item: PublicacaoUnificadaItem, idx: number) => {
    const tr = document.createElement('tr');
    const escFn = window.OlymposApp.escapeHtml;
    const origem = nomeOrgao(item.secretariaOrigem || item.setor);
    const categoria = (item.categoria || 'Ato oficial').replace(/_/g, ' ');
    const detalhes = [
      item.servidores?.length ? `Servidores: ${item.servidores.join(', ')}` : '',
      item.matriculas?.length ? `Matrículas: ${item.matriculas.join(', ')}` : '',
      isAutenticado && item.planilhaNome ? item.planilhaNome : '',
    ].filter(Boolean);
    const tags = (item.tagsIa || []).filter((tag) =>
      String(tag).toUpperCase() !== categoria && String(tag).toUpperCase() !== 'SMEB'
    ).slice(0, 5);
    const data = parseDataPublicacao(item.data)?.toLocaleDateString('pt-BR') || item.data;
    const href = sanitizeHref(item.url, '');
    const pasta = href.includes('drive.google.com/drive/folders/');
    const pdf = /\.pdf(?:$|[?#])/i.test(href) || href.includes('drive.google.com/file/');
    const acao = pasta ? 'Abrir pasta' : pdf ? 'Abrir PDF' : 'Ver matéria';
    const resumo = item.resumoIa
      ? `<div class="diario-resumo-details"><strong>Resumo</strong><p>${escFn(item.resumoIa)}</p>${isAutenticado && item.modeloIa ? `<small>Modelo · ${escFn(item.modeloIa)}</small>` : ''}</div>`
      : '';
    const chaveAto = item.codigo || item.id || `${item.data}-${idx}`;
    const protocoloVinculado = isAutenticado && chaveAto ? pendenciasCriadasPorCodigo.get(chaveAto) : undefined;
    const pendenciaActionHtml = protocoloVinculado
      ? `<a href="#chamados?visao=setor" class="diario-pendencia-chip" title="Acompanhada na Central de Pendências">Acompanhado (${escFn(protocoloVinculado)})</a>`
      : podeGerarPendencia
        ? `<button type="button" class="btn btn-ghost btn-sm diario-gerar-pendencia-btn" data-diario-idx="${idx}" aria-label="Gerar pendência — ${escFn(item.titulo)}">Gerar pendência</button>`
        : '';

    tr.className = 'diario-ato';
    tr.setAttribute('data-diario-codigo', chaveAto);
    tr.innerHTML = `
      <td data-label="Data">
        <span class="diario-data">${escFn(data)}</span>
        ${item.codigo ? `<small>${escFn(item.codigo)}</small>` : ''}
      </td>
      <td data-label="Setor">
        <span class="diario-tipo">${escFn(categoria)}</span>
        ${origem ? `<small>${escFn(origem)}</small>` : ''}
      </td>
      <td data-label="Ato Oficial">
        <div class="diario-card-title">${escFn(item.titulo)}</div>
      ${detalhes.length || resumo || tags.length ? '<details><summary>Detalhes do ato</summary>' : ''}
      ${detalhes.length ? `<small>${escFn(detalhes.join(' · '))}</small>` : ''}
        ${resumo}
      ${tags.length ? `<div class="diario-tags-row">${tags.map(tag => `<span>#${escFn(tag)}</span>`).join('')}</div>` : ''}
      ${detalhes.length || resumo || tags.length ? '</details>' : ''}
      </td>
      <td data-label="Documento" class="text-right">
        <div class="diario-doc-actions">
          ${href ? `<a href="${escFn(href)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary" aria-label="${acao} — ${escFn(item.titulo)}">${acao} ↗</a>` : '<span class="text-muted">Sem link</span>'}
          ${pendenciaActionHtml}
        </div>
      </td>`;
    tbody.appendChild(tr);
  });

  if (!(tbody as BoundElement & { _boundF14Diario?: boolean })._boundF14Diario) {
    (tbody as BoundElement & { _boundF14Diario?: boolean })._boundF14Diario = true;
    tbody.addEventListener('click', (ev: Event) => {
      const targetEl = ev.target as HTMLElement | null;
      const row = targetEl?.closest<HTMLTableRowElement>('tr.diario-ato');
      if (row) {
        const cod = row.getAttribute('data-diario-codigo') || '';
        if (cod) ultimoCodigoFocado = cod;
      }
      const btn = targetEl?.closest<HTMLButtonElement>('[data-diario-idx]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-diario-idx'));
      const item = Number.isInteger(idx) ? ultimosItensPaginados[idx] : undefined;
      if (!item) return;
      const chaveAtiva = row?.getAttribute('data-diario-codigo') || item.codigo || item.id || '';
      ultimoCodigoFocado = chaveAtiva;
      void import('./diarioPrazoBridge').then((m) => {
        m.abrirModalPendenciaDoDiario(item, (res) => {
          const chave = item.codigo || item.id || '';
          if (chave) {
            pendenciasCriadasPorCodigo.set(chave, res.numero_protocolo || String(res.pendencia_id || 'OK'));
          }
          deveRestaurarFocoAto = true;
          renderizarTabela();
        });
      });
    });
  }

  restaurarFocoUltimoAto();

  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const pagRes = window.OlymposPagination.renderizarControles({
      barEl: 'diarioPaginacaoBar',
      containers: 'diarioPaginacaoControles',
      infoEl: 'diarioPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual,
      itensPorPagina: ITENS_POR_PAGINA,
      rotuloItem: 'atos oficiais',
      onPageChange: (novaPagina: number) => {
        paginaAtual = novaPagina;
        renderizarTabela();
      }
    });
    paginaAtual = pagRes.paginaAtual;
  }
}

function sincronizarMemoriaManual(): void {
  window.OlymposApp.showToast('Sincronizando documentos 2026 com _memoria_helio.md...');
  window.OlymposApi.chamar('prometheus_sync_manual', {}, (res: any) => {
    if (res && res.ok) {
      window.OlymposApp.showToast(res.mensagem || 'Memória de Hélio sincronizada!');
      carregarPainel();
    } else {
      window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao sincronizar.', true);
    }
  });
}

function dispararResumoChat(): void {
  window.OlymposApp.showToast('Enviando resumo executivo ao Google Chat / E-mail...');
  window.OlymposApi.chamar('prometheus_resumo_chat', {}, (res: any) => {
    if (res && res.ok) {
      window.OlymposApp.showToast(res.mensagem || 'Resumo processado com sucesso!');
    } else {
      window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao enviar resumo.', true);
    }
  });
}

async function dispararColetaGitHubActions(): Promise<void> {
  const dt =
    window.OlymposDialog && typeof window.OlymposDialog.solicitarTexto === 'function'
      ? await window.OlymposDialog.solicitarTexto({
          title: 'Atualizar Publicações do Diário Oficial',
          message: 'Informe uma data opcional (DD/MM/AAAA) para varredura ou deixe em branco para a edição de hoje:',
          defaultValue: '',
          placeholder: 'DD/MM/AAAA (opcional)',
          confirmLabel: 'Iniciar coleta'
        })
      : null;
  if (dt === null) return;

  window.OlymposApp.showToast('Solicitando atualização diária das publicações...');
  window.OlymposApi.chamar(
    'prometheus_disparar_coleta',
    { dataInicio: dt.trim(), dataFim: dt.trim() },
    (res: any) => {
      if (res && res.ok) {
        window.OlymposApp.showToast(res.mensagem || 'Solicitação enviada com sucesso!');
      } else {
        window.OlymposApp.showToast((res && res.mensagem) || 'Não foi possível disparar remotamente.', true);
      }
    },
    (err: any) => {
      window.OlymposApp.showToast(`Erro: ${err?.message || 'falha'}`, true);
    }
  );
}

export const diarioOficialView = { init };

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.diarioOficial = diarioOficialView;
}

export default diarioOficialView;
