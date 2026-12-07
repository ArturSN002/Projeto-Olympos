/**
 * Hub Olympos V5.9 — Página Modular 6: Diário Oficial FEMURN (Fogo de Prometheus — 2 Frentes)
 */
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
  data: string;
  setor: string;
  categoria: string;
  escopoOrgao?: string;
  secretariaOrigem?: string;
  relevanciaSmeb?: boolean;
  resumoIa?: string;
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
    () => {
      document.getElementById('prometheusClearFiltersBtn')?.click();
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
}

function atualizarOpcoesSecretaria(): void {
  const sel = document.getElementById('prometheusSecretariaFilter') as HTMLSelectElement | null;
  if (!sel) return;
  const prev = secretariaRestauradaPendente || sel.value || 'TODAS';
  secretariaRestauradaPendente = '';
  const secs = new Set<string>();
  publicacoesUnificadas.forEach((p) => {
    const s = String(p.secretariaOrigem || '').trim();
    if (s) secs.add(s);
  });
  const sorted = Array.from(secs).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const esc =
    window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function'
      ? window.OlymposApp.escapeHtml
      : (v: unknown) => String(v == null ? '' : v);
  sel.innerHTML =
    `<option value="TODAS">Todas as Secretarias (${sorted.length})</option>` +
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
      data: String(item.data_publicacao || item.data || '--'),
      setor,
      categoria: cat,
      escopoOrgao,
      secretariaOrigem,
      relevanciaSmeb: Boolean(relevanciaSmeb),
      resumoIa: String(item.resumo_ia || ner.resumo_ia || ''),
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
  if (!dataAto) return true;

  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const timestampAto = dataAto.getTime();
  const msPorDia = 24 * 60 * 60 * 1000;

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
  const termFilter = ((document.getElementById('prometheusSearchInput') as HTMLInputElement | null)?.value || '').toLowerCase().trim();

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

    const matchSecOrig = secOrigFilter === 'TODAS' || (p.secretariaOrigem || p.setor) === secOrigFilter;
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
    ]
      .join(' ')
      .toLowerCase();
    const matchTerm = !termFilter || blob.includes(termFilter);
    return matchPeriod && matchSector && matchEscopo && matchSecOrig && matchTerm;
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
    if (sortFilter === 'DATA_DESC') {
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
  const countSummary = document.getElementById('prometheusCountSummary');
  const pagBar = document.getElementById('diarioPaginacaoBar');
  if (activeBadge && periodSelect) {
    const opt = periodSelect.options[periodSelect.selectedIndex];
    activeBadge.textContent = opt ? opt.text.replace(/^[^\wÀ-ÿ]+/g, '').trim() : 'Esta Semana';
  }

  tbody.replaceChildren();
  if (filtered.length === 0) {
    if (countSummary) {
      countSummary.textContent = `Exibindo 0 ato(s) • Total no acervo: ${publicacoesUnificadas.length} ato(s)`;
    }
    if (pagBar) pagBar.classList.add('hidden');

    const isPeriodoRestrito = periodFilter === 'SEMANA' || periodFilter === '15DIAS' || periodFilter === 'MES';
    const mensagemVazia =
      isPeriodoRestrito && !termFilter && sectorFilter === 'TODOS'
        ? `Nenhuma publicação localizada no período selecionado (${activeBadge ? activeBadge.textContent : 'Esta Semana'}). O acervo monitorado conta com ${publicacoesUnificadas.length} ato(s) de edições anteriores.`
        : 'Não foram encontrados atos oficiais ou arquivos para os filtros e termos selecionados. Tente ajustar os parâmetros de pesquisa ou ampliar o período.';

    renderTableEmptyState(tbody, {
      colspan: 4,
      icon: 'newspaper',
      title: 'Nenhuma publicação localizada no período',
      description: mensagemVazia,
      extraActions: [
        ...(isPeriodoRestrito
          ? [
              {
                label: `Ver Todo o Acervo (${publicacoesUnificadas.length})`,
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
          label: 'Limpar Filtros',
          id: 'diarioLimparFiltrosBtn',
          variant: 'secondary',
          onClick: () => {
            if (periodSelect) periodSelect.value = 'SEMANA';
            const sec = document.getElementById('prometheusSectorFilter') as HTMLSelectElement | null;
            const escSel = document.getElementById('prometheusEscopoFilter') as HTMLSelectElement | null;
            const secOrig = document.getElementById('prometheusSecretariaFilter') as HTMLSelectElement | null;
            const srch = document.getElementById('prometheusSearchInput') as HTMLInputElement | null;
            if (sec) sec.value = 'TODOS';
            if (escSel) escSel.value = 'TODOS';
            if (secOrig) {
              secOrig.value = 'TODAS';
              syncSearchableSelect(secOrig);
            }
            if (srch) srch.value = '';
            paginaAtual = 1;
            salvarEAtualizarBotaoLimparFiltros();
            renderizarTabela();
          },
        },
        {
          label: 'Atualizar Lista',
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
    countSummary.textContent = `Exibindo ${pag.inicio}–${pag.fim} de ${filtered.length} ato(s) • Total no acervo: ${publicacoesUnificadas.length} ato(s)`;
  }

  pag.items.forEach((item: PublicacaoUnificadaItem) => {
    const tr = document.createElement('tr');
    const escFn = window.OlymposApp.escapeHtml;
    const nerBadges: string[] = [];
    if (item.codigo) nerBadges.push(`Cód. ${escFn(item.codigo)}`);
    if (item.servidores && item.servidores.length) nerBadges.push(`Servidor(es): ${escFn(item.servidores.join(', '))}`);
    if (item.matriculas && item.matriculas.length) nerBadges.push(`Mat.: ${escFn(item.matriculas.join(', '))}`);
    if (item.planilhaNome) {
      const iconHtml = window.OlymposIcons
        ? typeof window.OlymposIcons.inline === 'function'
          ? window.OlymposIcons.inline('fileText', 12)
          : window.OlymposIcons.ui('fileText', 12)
        : '';
      nerBadges.push(`${iconHtml} ${escFn(item.planilhaNome)}`);
    }

    const secBadge = escFn(item.secretariaOrigem || item.setor || 'SMEB');
    const seloEscopo =
      item.relevanciaSmeb !== false
        ? '<span class="pill-badge pill-gold" style="font-size:10px; margin-left:4px;">SMEB</span>'
        : '<span class="pill-badge" style="font-size:10px; margin-left:4px;">Geral Municipal</span>';
    const modeloBadge = item.modeloIa
      ? `<span class="pill-badge pill-purple" style="font-size:10px; margin-left:4px;">${escFn(String(item.modeloIa).includes('flash') ? 'Flash Lite' : 'Gemma 4')}</span>`
      : '';
    const resumoHtml = item.resumoIa
      ? `<details class="diario-resumo-details"><summary>Ver Resumo Executivo (IA)</summary><p style="margin:4px 0 0;">${escFn(item.resumoIa)}</p></details>`
      : '';
    const tagsHtml =
      Array.isArray(item.tagsIa) && item.tagsIa.length > 0
        ? `<div class="diario-tags-row">${item.tagsIa.slice(0, 5).map((t) => `<span class="diario-tag-chip">#${escFn(t)}</span>`).join('')}</div>`
        : '';
    const safeDocUrl = sanitizeHref(item.url, '');
    const docBtnLabel =
      item.isDriveLink === false && item.urlMateria
        ? 'Ver Matéria ↗'
        : String(item.url || '').includes('diariomunicipal.com.br')
          ? 'Ver Matéria ↗'
          : 'Abrir PDF ↗';

    tr.innerHTML =
      `<td data-label="Data" style="font-family:var(--font-mono); font-size:12px;">${escFn(item.data)}</td>` +
      `<td data-label="Setor"><span class="pill-badge pill-blue">${secBadge}</span><div style="margin-top:4px;">${seloEscopo}${modeloBadge}</div></td>` +
      `<td data-label="Ato Oficial"><div style="font-weight:600; color:var(--text-main);">${escFn(item.titulo)}</div>${nerBadges.length ? `<div style="font-size:11.5px; color:var(--text-muted); margin-top:3px;">${nerBadges.join(' • ')}</div>` : ''}${resumoHtml}${tagsHtml}</td>` +
      `<td data-label="Documento" class="text-right">${safeDocUrl ? `<a href="${escFn(safeDocUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${docBtnLabel}</a>` : '<span class="text-muted">--</span>'}</td>`;

    tbody.appendChild(tr);
  });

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
