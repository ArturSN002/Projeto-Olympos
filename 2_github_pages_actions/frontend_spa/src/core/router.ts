/**
 * Hub Olympos V6.4 — Roteador Modular SPA (Hash Routing)
 */
import { defineImmutableGlobal } from './consoleSecurity';
import { definirMenuMovel } from './navigationShell';
import { runViewTransition } from './viewTransition';
export const PUBLIC_PAGES = ['visao-geral', 'comunidade', 'diario-oficial', 'escolas', 'oraculo', 'configuracoes', 'verificar-ato'];

export interface PageMeta {
  eyebrow: string;
  title: string;
  subtitle: string;
  category: string;
}

export const PAGES: Record<string, PageMeta> = {
  'visao-geral': {
    eyebrow: 'PAINEL CENTRAL • SMEB CEARÁ-MIRIM',
    title: 'Inteligência documental e gestão pública.',
    subtitle:
      'Painel central da Secretaria Municipal de Educação Básica de Ceará-Mirim: numeração sequencial, atalhos setoriais e indicadores operacionais.',
    category: 'gabinete'
  },
  comunidade: {
    eyebrow: 'Transparência pública · SMEB Ceará-Mirim',
    title: 'Vitrine da rede escolar',
    subtitle: 'Consulte unidades homologadas, contatos institucionais, marcos de matrícula e cardápios vigentes.',
    category: 'comunicacao'
  },
  oficios: {
    eyebrow: 'Redação oficial · PR/2018',
    title: 'Ofícios institucionais',
    subtitle: 'Redija o ofício, confira a numeração do setor e emita o documento no Google Docs.',
    category: 'atos'
  },
  portarias: {
    eyebrow: 'Atos normativos · Pincel de Homero',
    title: 'Portarias',
    subtitle: 'Valide e emita portarias de licença, anulação e readaptação funcional.',
    category: 'atos'
  },
  licencas: {
    eyebrow: 'Gestão de pessoas · Portarias',
    title: 'Licenças e afastamentos',
    subtitle:
      'Registro direto na planilha oficial com cálculo automático de término para Licença-Prêmio e emissão no Google Docs.',
    category: 'atos'
  },
  certificados: {
    eyebrow: 'Formação continuada · Lira de Orfeu',
    title: 'Certificados e declarações',
    subtitle: 'Organize a lista de participantes, gere PDFs com código de verificação e envie por e-mail.',
    category: 'atos'
  },
  relatorios: {
    eyebrow: 'Prestação de contas · SMEB',
    title: 'Relatórios mensais',
    subtitle: 'Consulte a produção documental, os atendimentos e as publicações da competência selecionada.',
    category: 'atos'
  },
  'diario-oficial': {
    eyebrow: 'Publicações municipais · FEMURN',
    title: 'Diário Oficial FEMURN',
    subtitle: 'Consulte os atos de Ceará-Mirim, filtre por secretaria e abra a publicação original.',
    category: 'inteligencia'
  },
  'papiro-cadmo': {
    eyebrow: 'Mobilidade intermunicipal · Papiro de Cadmo',
    title: 'Permutas e cessões',
    subtitle: 'Consulte os termos de permuta, a rede parceira e a vigência de cada movimentação.',
    category: 'inteligencia'
  },
  servidores: {
    eyebrow: 'Quadro funcional · RN e municípios',
    title: 'Servidores públicos',
    subtitle: 'Consulte vínculos, lotações e jornadas. Abra o dossiê para conferir o histórico funcional.',
    category: 'gestao'
  },
  escolas: {
    eyebrow: 'Rede de ensino · Ceará-Mirim',
    title: 'Escolas',
    subtitle: 'Localize uma unidade no mapa ou consulte o catálogo por rede, segmento e localização.',
    category: 'gestao'
  },
  inventario: {
    eyebrow: 'Patrimônio e almoxarifado · Forja de Hefesto',
    title: 'Inventário patrimonial',
    subtitle: 'Consulte bens, acompanhe os níveis de estoque e confira as movimentações entre unidades.',
    category: 'gestao'
  },
  transporte: {
    eyebrow: 'Gestão interna · Painel administrativo da equipe SMEB',
    title: 'Transporte escolar e universitário',
    subtitle: 'Painel interno da equipe SMEB para semestres, rotas, veículos, paradas e auditoria. Para inscrição ou carteirinha, acesse o Portal do Estudante.',
    category: 'gestao'
  },
  calendario: {
    eyebrow: 'Agenda intersetorial · SMEB',
    title: 'Calendário escolar',
    subtitle: 'Consulte os dias letivos, as avaliações e os compromissos dos setores.',
    category: 'gestao'
  },
  personas: {
    eyebrow: 'Administração · Olympos',
    title: 'Personas e memórias',
    subtitle: 'Consulte os assistentes e as diretrizes operacionais da secretaria.',
    category: 'inteligencia'
  },
  busca: {
    eyebrow: 'Documentos · SMEB',
    title: 'Busca no acervo',
    subtitle: 'Pesquise documentos de 2025 e 2026 por nome, matrícula, número do ato ou assunto.',
    category: 'inteligencia'
  },
  oraculo: {
    eyebrow: 'Pesquisa institucional · SMEB',
    title: 'Oráculo semântico',
    subtitle: 'Faça uma pergunta e confira os trechos encontrados nos documentos disponíveis para o seu perfil.',
    category: 'inteligencia'
  },
  'processos-seletivos': {
    eyebrow: 'Processos seletivos simplificados · SMEB',
    title: 'Processos seletivos (PSS)',
    subtitle: 'Selecione o edital para consultar vagas, configurar etapas e acompanhar as convocações.',
    category: 'gestao'
  },
  chamados: {
    eyebrow: 'Central de atendimento · SMEB',
    title: 'Chamados e pendências',
    subtitle:
      'Acompanhe as solicitações por ordem de chegada, setor e prioridade.',
    category: 'atendimento'
  },
  auditoria: {
    eyebrow: 'Governança e proteção de dados · SMEB',
    title: 'Auditoria',
    subtitle: 'Consulte acessos, alterações de permissões e registros operacionais.',
    category: 'sistema'
  },
  kiosk: {
    eyebrow: 'Modo TV · SMEB',
    title: 'Painel do Gabinete',
    subtitle: 'Acompanhe prazos, publicações, eventos e indicadores do expediente.',
    category: 'gabinete'
  },
  mural: {
    eyebrow: 'Comunicação interna · SMEB',
    title: 'Mural institucional',
    subtitle: 'Confira os próximos eventos e acompanhe os comunicados dos setores.',
    category: 'comunicacao'
  },
  chat: {
    eyebrow: 'Comunicação interna · SMEB',
    title: 'Conversas',
    subtitle: 'Envie mensagens diretas ou converse com os grupos do seu setor.',
    category: 'comunicacao'
  },
  configuracoes: {
    eyebrow: 'Sistema · Olympos',
    title: 'Ajustes',
    subtitle: 'Confira a conexão, personalize a aparência e gerencie os recursos disponíveis para o seu perfil.',
    category: 'sistema'
  },
  'verificar-ato': {
    eyebrow: 'Consulta pública · SMEB Ceará-Mirim',
    title: 'Verificar autenticidade de ato',
    subtitle: 'Confira o registro oficial e a integridade do arquivo PDF localmente no seu dispositivo.',
    category: 'atos'
  }
};

let activePage = 'visao-geral';
let activeSubtab: string | null = null;
let suppressNextHashChange = false;
let navSequence = 0;
let hasCompletedInitialRoute = false;

const TRANSPORTE_VALID_TABS = new Set([
  'painel',
  'semestres',
  'rotas',
  'paradas',
  'auditoria',
  'mural',
  'templates',
  'lgpd',
]);
const PSS_VALID_TABS = new Set([
  'editais',
  'mapeamento',
  'triagem',
  'checkin',
  'notas',
  'segunda-fase',
  'recursos',
  'publicacoes',
]);
const CHAMADOS_VALID_VISOES = new Set(['tabela', 'kanban', 'setor', 'pdde']);
const CHAMADOS_ALLOWED_CONTEXT_PARAMS = ['inep', 'escola', 'protocolo'] as const;

function sanitizarQueryChamados(rawQuery: string): { visao: string | null; query: string } {
  const out = new URLSearchParams();
  let visao: string | null = null;
  if (rawQuery) {
    try {
      const inp = new URLSearchParams(rawQuery.replace(/^\?/, ''));
      const rawVisao = (inp.get('visao') || '').trim().toLowerCase();
      if (CHAMADOS_VALID_VISOES.has(rawVisao)) {
        visao = rawVisao;
        if (rawVisao !== 'tabela') out.set('visao', rawVisao);
      }
      for (const k of CHAMADOS_ALLOWED_CONTEXT_PARAMS) {
        const v = (inp.get(k) || '').trim();
        if (v) out.set(k, v);
      }
    } catch {
      // ignore invalid query
    }
  }
  const str = out.toString();
  return { visao, query: str ? '?' + str : '' };
}

function sanitizarSubtabTransporte(rawTab: string | null): string | null {
  const t = String(rawTab || '').trim().toLowerCase();
  return TRANSPORTE_VALID_TABS.has(t) ? t : null;
}

function sanitizarSubtabPss(rawTab: string | null): string | null {
  const t = String(rawTab || '').trim().toLowerCase();
  return PSS_VALID_TABS.has(t) ? t : null;
}

function resolverSubtabAutorizadaAtual(pageId: string, subtabPreferida?: string | null): string | null {
  let candidata: string | null = subtabPreferida !== undefined ? subtabPreferida : activeSubtab;
  if (!candidata) {
    const { route, query } = extrairRotaEQueryHash(window.location.hash);
    if (route === 'licencas' && pageId === 'portarias') {
      candidata = 'licencas';
    } else if (route === 'personas' && pageId === 'configuracoes') {
      candidata = 'personas';
    } else if (route === 'auditoria' && pageId === 'configuracoes') {
      candidata = 'auditoria';
    } else if (query) {
      try {
        candidata = new URLSearchParams(query.replace(/^\?/, '')).get('tab')?.trim() || null;
      } catch {
        candidata = null;
      }
    }
  }
  if (!candidata) {
    const tabBtn = document.querySelector<HTMLElement>(
      `#page-${pageId} [role="tab"][aria-selected="true"][data-subtab]`
    );
    candidata = tabBtn?.getAttribute('data-subtab')?.trim() || null;
  }
  if (!candidata) return null;

  const sessaoAtual =
    window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  const temSessao = Boolean(sessaoAtual && sessaoAtual.perfil);
  const podePagina = (p: string): boolean => {
    try {
      return typeof window.OlymposApp?.podeAcessarPagina === 'function'
        ? window.OlymposApp.podeAcessarPagina(p) === true
        : false;
    } catch {
      return false;
    }
  };

  if (pageId === 'portarias' && candidata === 'licencas') {
    return temSessao && podePagina('licencas') ? 'licencas' : null;
  }
  if (pageId === 'configuracoes' && (candidata === 'personas' || candidata === 'auditoria')) {
    return temSessao && podePagina(candidata) ? candidata : null;
  }
  if (pageId === 'configuracoes' && candidata === 'busca') {
    return temSessao && podePagina('busca') ? 'busca' : null;
  }
  return candidata;
}

function extrairRotaEQueryHash(rawHash: string): { route: string; query: string } {
  const clean = String(rawHash || '').replace(/^#/, '').trim();
  const qIdx = clean.indexOf('?');
  if (qIdx >= 0) {
    return {
      route: clean.slice(0, qIdx).trim() || 'visao-geral',
      query: clean.slice(qIdx)
    };
  }
  return {
    route: clean || 'visao-geral',
    query: ''
  };
}

function dispararCarregamentoPagina(pageId: string): void {
  if (!window.OlymposViews) return;
  if (pageId === 'configuracoes') return;
  const map: Record<string, string> = {
    'visao-geral': 'visaoGeral',
    comunidade: 'comunidade',
    oficios: 'oficios',
    portarias: 'portarias',
    licencas: 'licencas',
    certificados: 'certificados',
    relatorios: 'relatorios',
    'diario-oficial': 'diarioOficial',
    'papiro-cadmo': 'papiroCadmo',
    servidores: 'servidores',
    escolas: 'escolas',
    transporte: 'transporte',
    calendario: 'calendario',
    personas: 'personas',
    busca: 'busca',
    oraculo: 'oraculo',
    chamados: 'chamados',
    mural: 'mural',
    chat: 'chat',
    auditoria: 'auditoria',
    configuracoes: 'configuracoes',
    'verificar-ato': 'verificarAto'
  };
  const key = map[pageId];
  if (key && window.OlymposViews[key] && typeof window.OlymposViews[key].init === 'function') {
    window.OlymposViews[key].init();
  }
  if (pageId === 'portarias' && window.OlymposViews.licencas && typeof window.OlymposViews.licencas.init === 'function') {
    window.OlymposViews.licencas.init();
  }
}

export function navegarPara(pageId: string, replaceState?: boolean, hashQueryOpt?: string): void {
  let targetSubtab: string | null = null;
  const parsedArg = extrairRotaEQueryHash(pageId);
  pageId = parsedArg.route;
  const preservedQuery = (hashQueryOpt !== undefined ? hashQueryOpt : parsedArg.query) || '';
  if (pageId === 'pendencias') pageId = 'chamados';
  if (pageId === 'permutas') pageId = 'papiro-cadmo';
  if (pageId === 'ajustes') pageId = 'configuracoes';
  if (pageId === 'personas') {
    pageId = 'configuracoes';
    targetSubtab = 'personas';
  }
  if (pageId === 'consulta-servidores') pageId = 'servidores';
  if (pageId === 'licencas') {
    pageId = 'portarias';
    targetSubtab = 'licencas';
  }
  if (pageId === 'pss') pageId = 'processos-seletivos';

  if (!PAGES[pageId]) {
    pageId = 'visao-geral';
  }

  const sessaoAtiva =
    window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;

  const podeAcessarAcervoFailClosed = (): boolean => {
    if (!sessaoAtiva) return false;
    const roleUpper = String(sessaoAtiva?.perfil?.id || sessaoAtiva?.profile?.role || '').toUpperCase();
    if (!roleUpper || roleUpper === 'VISITANTE') return false;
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
  };

  if (pageId === 'oraculo') {
    pageId = 'configuracoes';
    targetSubtab = 'oraculo';
  }
  if (pageId === 'busca') {
    pageId = 'configuracoes';
    targetSubtab = 'busca';
  }
  if (pageId === 'auditoria' && sessaoAtiva) {
    pageId = 'configuracoes';
    targetSubtab = 'auditoria';
  }
  if (
    (pageId === 'configuracoes' ||
      pageId === 'portarias' ||
      pageId === 'transporte' ||
      pageId === 'processos-seletivos') &&
    !targetSubtab &&
    preservedQuery
  ) {
    try {
      const tabQuery = new URLSearchParams(preservedQuery.replace(/^\?/, '')).get('tab');
      if (tabQuery) {
        if (pageId === 'transporte') targetSubtab = sanitizarSubtabTransporte(tabQuery);
        else if (pageId === 'processos-seletivos') targetSubtab = sanitizarSubtabPss(tabQuery);
        else targetSubtab = tabQuery.trim();
      }
    } catch {
      // ignore invalid query
    }
  }
  const chamadosQueryInfo = pageId === 'chamados' ? sanitizarQueryChamados(preservedQuery) : null;
  if (pageId === 'chamados' && chamadosQueryInfo?.visao) {
    targetSubtab = chamadosQueryInfo.visao;
  }
  if (pageId === 'configuracoes' && targetSubtab === 'busca' && !podeAcessarAcervoFailClosed()) {
    window.OlymposViews?.busca?.limparEstado?.(
      sessaoAtiva
        ? 'Não foi possível validar sua permissão para o Acervo.'
        : 'Faça login para consultar o Acervo interno.'
    );
    if (!sessaoAtiva) {
      if (
        window.OlymposAuthBootstrap &&
        typeof window.OlymposAuthBootstrap.isHydratingSession === 'function' &&
        window.OlymposAuthBootstrap.isHydratingSession()
      ) {
        return;
      }
      if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
        window.OlymposApp.showToast('Faça login para acessar o Acervo interno.', true);
      }
      if (window.OlymposApp && typeof window.OlymposApp.solicitarLogin === 'function') {
        window.OlymposApp.solicitarLogin();
      }
    } else if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Acesso ao Acervo indisponível para o seu perfil atual.', true);
    }
    targetSubtab = 'oraculo';
  }

  const isPublicQrLookup =
    (pageId === 'inventario' && /[?&](?:item|codigo|lote)=/i.test(preservedQuery)) ||
    (pageId === 'certificados' && /[?&](?:v|cert_token|token|cert|id)=/i.test(preservedQuery));

  if (!sessaoAtiva && !PUBLIC_PAGES.includes(pageId) && !isPublicQrLookup) {
    if (
      window.OlymposAuthBootstrap &&
      typeof window.OlymposAuthBootstrap.isHydratingSession === 'function' &&
      window.OlymposAuthBootstrap.isHydratingSession()
    ) {
      return;
    }
    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Faça login para acessar este módulo restrito.', true);
    }
    if (window.OlymposApp && typeof window.OlymposApp.solicitarLogin === 'function') {
      window.OlymposApp.solicitarLogin();
    }
    pageId = 'visao-geral';
    targetSubtab = null;
  } else if (
    sessaoAtiva &&
    !isPublicQrLookup &&
    window.OlymposApp &&
    typeof window.OlymposApp.podeAcessarPagina === 'function'
  ) {
    const checkPage = targetSubtab === 'licencas' ? 'licencas' : targetSubtab === 'auditoria' ? 'auditoria' : pageId;
    if (!window.OlymposApp.podeAcessarPagina(checkPage)) {
      if (typeof window.OlymposApp.showToast === 'function') {
        window.OlymposApp.showToast('Seu nível de acesso atual não possui permissão para este módulo.', true);
      }
      pageId = 'visao-geral';
      targetSubtab = null;
    }
  }

  const prevPage = activePage;
  activePage = pageId;
  activeSubtab = targetSubtab;
  if (document.body) {
    document.body.setAttribute('data-active-page', pageId);
    document.body.classList.toggle('hub-module', pageId !== 'visao-geral' && pageId !== 'kiosk');
  }
  let nextHash = '#' + pageId;
  if (pageId === 'certificados' || pageId === 'inventario' || pageId === 'verificar-ato') {
    nextHash += preservedQuery;
  } else if (pageId === 'chamados' && chamadosQueryInfo) {
    nextHash += chamadosQueryInfo.query;
  } else if (pageId === 'transporte' && targetSubtab && targetSubtab !== 'painel') {
    nextHash += '?tab=' + encodeURIComponent(targetSubtab);
  } else if (pageId === 'processos-seletivos' && targetSubtab && targetSubtab !== 'editais') {
    nextHash += '?tab=' + encodeURIComponent(targetSubtab);
  } else if (pageId === 'portarias' && targetSubtab && targetSubtab !== 'lote') {
    nextHash += '?tab=' + encodeURIComponent(targetSubtab);
  } else if (pageId === 'configuracoes' && targetSubtab && targetSubtab !== 'conexao') {
    nextHash += '?tab=' + encodeURIComponent(targetSubtab);
  }
  if (window.location.hash !== nextHash) {
    if (replaceState) {
      window.history.replaceState(null, '', nextHash);
    } else {
      suppressNextHashChange = true;
      window.location.hash = nextHash;
    }
  }

  document.querySelectorAll('.nav-link').forEach((link) => {
    const linkPage = link.getAttribute('data-page');
    if (linkPage) {
      link.classList.toggle('active', linkPage === pageId);
      if (linkPage === pageId) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  });

  document.querySelectorAll('.nav-dropdown').forEach((dd) => {
    const hasActiveChild = Array.from(dd.querySelectorAll('.dropdown-item[data-page]')).some(
      (item) => item.getAttribute('data-page') === pageId
    );
    dd.classList.toggle('active', hasActiveChild);
    const trigger = dd.querySelector('.nav-dropdown-trigger');
    if (trigger) trigger.classList.toggle('active', hasActiveChild);
  });

  if (window.OlymposApp && typeof window.OlymposApp.fecharDropdowns === 'function') {
    window.OlymposApp.fecharDropdowns();
  }

  definirMenuMovel(false);
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });

  document.getElementById('erroCarregamentoModulo')?.remove();
  const currentSeq = ++navSequence;
  atualizarCabecalho(pageId, targetSubtab);
  document.getElementById('view-root')?.setAttribute('aria-busy', 'true');

  function applyVisualSwap(): void {
    document.querySelectorAll('.page-view').forEach((view) => {
      if (pageId === 'configuracoes' && view.id !== 'page-configuracoes' && view.closest('#page-configuracoes')) {
        return;
      }
      const isTarget = view.id === 'page-' + pageId;
      view.classList.toggle('active', isTarget);
      view.classList.toggle('hidden', !isTarget);
    });

    const heroDualActions = (document.getElementById('heroDualActions') ||
      document.querySelector('.hero-dual-actions')) as HTMLElement | null;
    if (heroDualActions) {
      const showHeroActions = pageId === 'visao-geral';
      heroDualActions.classList.toggle('hidden', !showHeroActions);
      heroDualActions.style.display = showHeroActions ? '' : 'none';
      heroDualActions.setAttribute('aria-hidden', showHeroActions ? 'false' : 'true');
    }

    const telemetryStrip = (document.getElementById('heroTelemetryStrip') ||
      document.querySelector('.telemetry-strip')) as HTMLElement | null;
    if (telemetryStrip) {
      const showTelemetry = pageId === 'visao-geral' && Boolean(sessaoAtiva && sessaoAtiva.perfil);
      telemetryStrip.classList.toggle('hidden', !showTelemetry);
      telemetryStrip.style.display = showTelemetry ? '' : 'none';
    }

    atualizarCabecalho(pageId, targetSubtab);
  }

  function ativarPaginaMontada(): void {
    if (currentSeq !== navSequence) return;
    if (!document.getElementById('page-' + pageId)) {
      const main = document.getElementById('view-root');
      main?.removeAttribute('aria-busy');
      document.documentElement.classList.remove('preparando-sessao');
      const painel = document.createElement('div');
      painel.id = 'erroCarregamentoModulo';
      painel.setAttribute('role', 'alert');
      painel.className = 'surface-card';
      painel.innerHTML = '<p>Não foi possível abrir este módulo. Verifique a conexão e tente novamente.</p><button type="button" class="btn btn-primary">Recarregar a página</button>';
      painel.querySelector('button')?.addEventListener('click', () => location.reload());
      main?.append(painel);
      return;
    }
    const shouldSkipTransition = !hasCompletedInitialRoute || prevPage === pageId;
    hasCompletedInitialRoute = true;

    void runViewTransition(
      () => {
        if (currentSeq !== navSequence) return;
        document.getElementById('view-root')?.removeAttribute('aria-busy');
        document.documentElement.classList.remove('preparando-sessao');
        applyVisualSwap();

        if (pageId === 'portarias') {
          if (window.OlymposViews?.portarias && typeof window.OlymposViews.portarias.alternarSubtab === 'function') {
            window.OlymposViews.portarias.alternarSubtab(targetSubtab || 'lote');
          }
        }

        if (pageId === 'configuracoes') {
          if (window.OlymposViews?.configuracoes && typeof window.OlymposViews.configuracoes.init === 'function') {
            window.OlymposViews.configuracoes.init(targetSubtab || 'conexao');
          }
        }

        if (pageId === 'transporte') {
          window.OlymposViews?.transporte?.sincronizarAbaDaUrl?.(targetSubtab || null);
        }

        if (pageId === 'processos-seletivos') {
          window.OlymposPss?.setTab?.(targetSubtab || 'editais', 'none');
        }

        if (pageId === 'chamados') {
          window.OlymposChamados?.sincronizarVisaoDaUrl?.();
        }
      },
      {
        skip: shouldSkipTransition,
        focusTarget: document.getElementById('pageHeaderTitle'),
        focusOnlyIfLost: true,
      }
    );

    queueMicrotask(() => {
      if (currentSeq !== navSequence) return;
      if (window.OlymposApp && typeof window.OlymposApp.aplicarControleAcessoModularEDrive === 'function') {
        window.OlymposApp.aplicarControleAcessoModularEDrive();
      }
      if (window.OlymposRbac && typeof window.OlymposRbac.aplicarAtributosPermissaoDom === 'function') {
        window.OlymposRbac.aplicarAtributosPermissaoDom();
      }
      dispararCarregamentoPagina(pageId);
    });
  }

  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.loadRoute === 'function') {
    window.OlymposRouteLoader.loadRoute(pageId).then(ativarPaginaMontada);
  } else {
    ativarPaginaMontada();
  }
}

export function atualizarCabecalho(pageId: string, subtab?: string | null): void {
  if (subtab !== undefined && pageId === activePage) {
    activeSubtab = subtab;
  }
  const effectiveSubtab = resolverSubtabAutorizadaAtual(pageId, subtab);
  const effectiveKey =
    pageId === 'portarias' && effectiveSubtab === 'licencas'
      ? 'licencas'
      : pageId === 'configuracoes' && effectiveSubtab === 'personas'
        ? 'personas'
        : pageId === 'configuracoes' && effectiveSubtab === 'auditoria'
          ? 'auditoria'
          : pageId;
  const meta = PAGES[effectiveKey] || PAGES[pageId];
  const eyebrowElem = document.getElementById('pageHeaderEyebrow');
  const titleElem = document.getElementById('pageHeaderTitle');
  const subtitleElem = document.getElementById('pageHeaderSubtitle');

  const sessaoAtual =
    window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  const isAuth = Boolean(sessaoAtual && sessaoAtual.perfil);

  if (pageId === 'visao-geral' && !isAuth) {
    if (eyebrowElem) eyebrowElem.textContent = 'SMEB · Ceará-Mirim';
    if (titleElem) titleElem.textContent = 'Portal da Educação de Ceará-Mirim';
    if (subtitleElem)
      subtitleElem.textContent =
        'Encontre escolas, serviços ao estudante, atos oficiais e datas do calendário escolar.';
  } else if (pageId === 'visao-geral' && isAuth) {
    const appMod = window.OlymposApp;
    const roleId = appMod && typeof appMod.obterRoleIdSessao === 'function' ? appMod.obterRoleIdSessao(sessaoAtual) : '';
    const setorCod = (sessaoAtual?.profile && sessaoAtual.profile.setor_codigo) || '';
    const roleLabel =
      appMod && typeof appMod.obterLabelPerfilOrganico === 'function'
        ? appMod.obterLabelPerfilOrganico(roleId, sessaoAtual?.profile)
        : (sessaoAtual?.perfil && sessaoAtual.perfil.nome) || 'Operador Setorial';
    if (roleId === 'MODERADOR') {
      if (eyebrowElem) eyebrowElem.textContent = 'Moderação · SMEB';
      if (titleElem) titleElem.textContent = 'Painel de trabalho';
      if (subtitleElem)
        subtitleElem.textContent =
          'Acompanhe as demandas, os documentos e a agenda da secretaria.';
    } else if (setorCod === 'GABINETE' || roleId === 'ADMIN_GABINETE') {
      if (eyebrowElem) eyebrowElem.textContent = 'Gabinete · SMEB Ceará-Mirim';
      if (titleElem) titleElem.textContent = 'Painel do Gabinete';
      if (subtitleElem)
        subtitleElem.textContent =
          'Acompanhe documentos oficiais, pendências e indicadores da rede municipal.';
    } else {
      if (eyebrowElem) eyebrowElem.textContent = 'SMEB · ' + String(roleLabel);
      if (titleElem) titleElem.textContent = 'Área de trabalho do setor';
      if (subtitleElem)
        subtitleElem.textContent =
          'Acesse a agenda, os documentos e as demandas do seu setor.';
    }
  } else {
    if (eyebrowElem) eyebrowElem.textContent = meta.eyebrow;
    if (titleElem) titleElem.textContent = meta.title;
    if (subtitleElem) subtitleElem.textContent = meta.subtitle;
  }
}

export function init(): void {
  window.addEventListener('olympos:auth-changed', () => {
    const sessao =
      window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
    if (!sessao && !PUBLIC_PAGES.includes(activePage)) {
      const hidratando =
        window.OlymposAuthBootstrap &&
        typeof window.OlymposAuthBootstrap.isHydratingSession === 'function' &&
        window.OlymposAuthBootstrap.isHydratingSession();
      if (!hidratando) {
        activeSubtab = null;
        navegarPara('visao-geral', true);
        return;
      }
      atualizarCabecalho(activePage, null);
      return;
    }
    atualizarCabecalho(activePage, resolverSubtabAutorizadaAtual(activePage));
  });
  const sincronizarApenasSubtab = (route: string, query: string): boolean => {
    const params = new URLSearchParams(query.replace(/^\?/, ''));
    if (route === 'transporte') {
      const tab = sanitizarSubtabTransporte(params.get('tab'));
      window.OlymposViews?.transporte?.sincronizarAbaDaUrl?.(tab);
      return true;
    }
    if (route === 'processos-seletivos') {
      const tab = sanitizarSubtabPss(params.get('tab')) || 'editais';
      window.OlymposPss?.setTab?.(tab, 'none');
      return true;
    }
    if (route === 'chamados') {
      window.OlymposChamados?.sincronizarVisaoDaUrl?.();
      return true;
    }
    if (route === 'configuracoes') {
      const tab = (params.get('tab') || '').trim() || 'conexao';
      window.OlymposViews?.configuracoes?.alternarSubtab?.(tab, 'none');
      atualizarCabecalho('configuracoes', tab);
      return true;
    }
    if (route === 'portarias') {
      const tab = (params.get('tab') || '').trim() || 'lote';
      window.OlymposViews?.portarias?.alternarSubtab?.(tab);
      atualizarCabecalho('portarias', tab);
      return true;
    }
    return false;
  };

  window.addEventListener('popstate', () => {
    const parsed = extrairRotaEQueryHash(window.location.hash);
    const normalizedRoute =
      parsed.route === 'pendencias'
        ? 'chamados'
        : parsed.route === 'ajustes'
          ? 'configuracoes'
          : parsed.route === 'pss'
            ? 'processos-seletivos'
            : parsed.route;
    if (normalizedRoute === activePage && sincronizarApenasSubtab(normalizedRoute, parsed.query)) {
      return;
    }
    navegarPara(parsed.route, true, parsed.query);
  });

  window.addEventListener('hashchange', () => {
    if (suppressNextHashChange) {
      suppressNextHashChange = false;
      return;
    }
    const parsed = extrairRotaEQueryHash(window.location.hash);
    navegarPara(parsed.route, true, parsed.query);
  });

  document.querySelector('.skip-to-content')?.addEventListener('click', event => {
    event.preventDefault();
    document.getElementById('view-root')?.focus();
  });
  const parsedInit = extrairRotaEQueryHash(window.location.hash);
  navegarPara(parsedInit.route, true, parsedInit.query);
}

export function getPaginaAtual(): string {
  return activePage;
}

export const OlymposRouter = {
  init,
  navegarPara,
  getPaginaAtual,
  atualizarCabecalho,
  PAGES,
  PUBLIC_PAGES
};

if (typeof window !== 'undefined') {
  defineImmutableGlobal('OlymposRouter', OlymposRouter);
}

export default OlymposRouter;
