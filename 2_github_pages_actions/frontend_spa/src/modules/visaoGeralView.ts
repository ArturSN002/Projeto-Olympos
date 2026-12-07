/**
 * Hub Olympos V5.9 — Página Modular 1: Visão Geral do Gabinete + Constelação das 17 Personas
 */
interface BoundElement extends HTMLElement {
  _bound?: boolean;
  _boundSpotlight?: boolean;
}

let isLoaded = false;
let isLoadingOverview = false;
let lastOverviewData: Record<string, any> | null = null;
let newsLoaded = false;
let newsLoading = false;
let municipalNewsCache: Array<Record<string, any>> = [];
let activeNewsSource = 'todas';

const APOLO_MEMORIA_URL = 'https://docs.google.com/document/d/1ZXTlg2Wk5IKZ2Sg84HOnlePCOihccPFcYTd67wHUgkM/edit';
const PREFEITURA_SITE_URL = 'https://cearamirim.rn.gov.br/';
const CAMARA_SITE_URL = 'https://www.cearamirim.rn.leg.br/';

function atualizarSaudacaoVisitante(): void {
  const sessao = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  const isAuth = Boolean(sessao && sessao.perfil);

  const agendaDescEl = document.getElementById('widgetAgendaDesc');
  if (agendaDescEl) {
    agendaDescEl.textContent = isAuth
      ? 'Monitore e conclua compromissos da agenda intersetorial diretamente pela Visão Geral.'
      : 'Acompanhe os próximos eventos, audiências e datas públicas da rede municipal de ensino.';
  }

  const modTitleEl = document.getElementById('operacoesModularesTitle');
  const modDescEl = document.getElementById('operacoesModularesDesc');
  if (modTitleEl) {
    modTitleEl.textContent = isAuth
      ? 'Frentes de Automação Documental e Inteligência'
      : 'Serviços Públicos e Consultas Abertas ao Cidadão';
  }
  if (modDescEl) {
    modDescEl.textContent = isAuth
      ? 'Cada módulo opera em página dedicada para redação oficial, gestão funcional e acompanhamento documental da SMEB.'
      : 'Explore o Diário Oficial e o Mapa de Escolas da rede municipal com acesso direto e transparente.';
  }
}

function init(): void {
  bindEvents();
  bindSpotlightInteractions();
  atualizarSaudacaoVisitante();
  renderizarConstelacao17Personas(lastOverviewData ? lastOverviewData.memorias : null);
  atualizarTelemetriaCientifica();
  renderizarWidgetEventosAgenda();
  renderizarStripRascunhosAtivos();
  window.OlymposIcons?.hydrateAll?.();

  if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function' && window.OlymposIcons?.get) {
    document.querySelectorAll<HTMLElement>('.visitante-qc-icon[data-persona-icon]').forEach((badge) => {
      if (!badge.innerHTML) {
        badge.innerHTML = window.OlymposIcons.get(badge.getAttribute('data-persona-icon')) || '';
      }
    });
  }
  if (!newsLoaded && !newsLoading) {
    carregarNoticiasMunicipais(false);
  } else {
    renderizarNoticiasMunicipais();
  }
  if (!isLoaded) {
    definirEstadoInicialNumeracao();
    carregarDados();
  }
}

function bindSpotlightInteractions(): void {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  document.querySelectorAll<BoundElement>('.spotlight-card').forEach((card) => {
    if (card._boundSpotlight) return;
    card._boundSpotlight = true;
    card.addEventListener('mousemove', (e: MouseEvent) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
      card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
    });
  });
}

function atualizarTelemetriaCientifica(): void {
  const sessao = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;

  const elChamados = document.getElementById('heroTelemetryChamados');
  if (elChamados) {
    if (!sessao || !sessao.perfil) {
      elChamados.textContent = '--';
    } else if (window.OlymposSignals && typeof window.OlymposSignals.getActiveQueue === 'function') {
      const fila = window.OlymposSignals.getActiveQueue();
      elChamados.textContent = `${fila.length} demandas`;
    } else {
      elChamados.textContent = 'Fila Ativa';
    }
  }

  const elAgenda = document.getElementById('heroTelemetryAgenda');
  if (elAgenda) {
    let pendentesCount = 0;
    if (window.OlymposViews?.calendario && typeof window.OlymposViews.calendario.obterEventosAgendaCustom === 'function') {
      const evts = window.OlymposViews.calendario.obterEventosAgendaCustom();
      pendentesCount = evts.filter((e: any) => String(e.status || 'PENDENTE').toUpperCase() !== 'CONCLUIDO').length;
    }
    elAgenda.textContent = `${pendentesCount} pendente(s)`;
  }
}

function renderizarWidgetEventosAgenda(): void {
  const container = document.getElementById('listaEventosExternosVisaoGeral');
  const kpiPendentes = document.getElementById('kpiAgendaPendentes');
  if (!container) return;

  const sessao = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  const isAuth = Boolean(sessao && sessao.perfil);

  let eventos: any[] = [];
  if (window.OlymposViews?.calendario && typeof window.OlymposViews.calendario.obterEventosAgendaCustom === 'function') {
    eventos = window.OlymposViews.calendario.obterEventosAgendaCustom();
  }

  const pendentes = eventos.filter((ev) => String(ev.status || 'PENDENTE').toUpperCase() !== 'CONCLUIDO');
  if (kpiPendentes) kpiPendentes.textContent = `${pendentes.length} pendência(s)`;

  if (pendentes.length === 0) {
    container.innerHTML = `
        <div class="empty-state-card" style="padding: 24px; text-align: center; background: var(--bg-surface); border-radius: var(--radius-md); border: 1px solid var(--border-hairline);">
          <span class="svg-icon-inline" style="width: 2rem; height: 2rem; margin-bottom: 6px;">${window.OlymposIcons ? window.OlymposIcons.ui('party') : ''}</span>
          <p style="margin: 0; color: var(--text-muted); font-size: 0.88rem;">Nenhum evento externo pendente no momento. Confira o calendário letivo completo para datas da rede.</p>
        </div>
      `;
    return;
  }

  pendentes.sort((a, b) => String(a.dataInicio || '').localeCompare(String(b.dataInicio || '')));

  container.innerHTML = pendentes
    .map((ev) => {
      const dataFmt = ev.dataInicio ? String(ev.dataInicio).split('-').reverse().join('/') : '--';
      const esc = (v: unknown) => (window.OlymposApp ? window.OlymposApp.escapeHtml(v) : String(v || ''));
      const acaoEl = isAuth
        ? `<button type="button" class="btn btn-primary btn-sm" style="font-size: 0.78rem; padding: 6px 12px; white-space: nowrap;" data-action="concluirEventoAgenda" data-id="${esc(ev.id)}">
            ${window.OlymposIcons ? window.OlymposIcons.ui('check') : ''} Concluir
          </button>`
        : `<span class="pill-badge pill-blue" style="font-size: 0.72rem; white-space: nowrap;">Evento Público</span>`;
      return `
        <div class="evento-agenda-card" style="display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); gap: 12px; margin-bottom: 8px; flex-wrap: wrap;">
          <div style="flex: 1 1 240px; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px; flex-wrap: wrap;">
              <span class="pill-badge pill-amber" style="font-size: 0.68rem;">${window.OlymposIcons ? window.OlymposIcons.ui('hourglass') : ''} Pendente</span>
              <span style="font-size: 0.75rem; color: var(--text-muted); font-family: var(--font-mono);">${dataFmt}${ev.horario ? ` • ${ev.horario}` : ''}</span>
              ${ev.setor ? `<span style="font-size: 0.72rem; color: var(--text-secondary); background: var(--bg-tonal); padding: 1px 6px; border-radius: 4px;">${esc(ev.setor)}</span>` : ''}
            </div>
            <h5 style="margin: 0 0 2px 0; font-size: 0.94rem; font-weight: 600; color: var(--text-primary); text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${esc(ev.titulo)}</h5>
            ${ev.local ? `<p style="margin: 0; font-size: 0.8rem; color: var(--text-secondary); text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${window.OlymposIcons ? window.OlymposIcons.ui('mapPin') : ''} ${esc(ev.local)}</p>` : ''}
          </div>
          ${acaoEl}
        </div>
      `;
    })
    .join('');
  const agendaContainer = container as BoundElement;
  if (!agendaContainer._bound) {
    agendaContainer._bound = true;
    agendaContainer.addEventListener('click', (e: Event) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-action="concluirEventoAgenda"]');
      const evId = btn?.dataset?.id;
      if (evId && typeof (window as any).concluirEventoAgenda === 'function') {
        (window as any).concluirEventoAgenda(evId);
      }
    });
  }
}

function renderizarStripRascunhosAtivos(): void {
  const strip = document.getElementById('visaoGeralDraftsStrip') as BoundElement | null;
  if (!strip) return;

  const sessao =
    window.OlymposApp && typeof window.OlymposApp.getSession === 'function'
      ? window.OlymposApp.getSession()
      : null;
  const isAuth = Boolean(sessao && sessao.perfil);
  const drafts =
    typeof window.OlymposDraftGuard?.listActiveDrafts === 'function'
      ? window.OlymposDraftGuard.listActiveDrafts()
      : [];

  if (!isAuth || !drafts.length) {
    strip.replaceChildren();
    strip.style.display = 'none';
    strip.classList.add('hidden');
    return;
  }

  const esc = (v: unknown) =>
    window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function'
      ? window.OlymposApp.escapeHtml(v)
      : String(v ?? '');

  const chipsHtml = drafts
    .slice(0, 5)
    .map(
      (draft: { key: string; title: string; route: string }) =>
        `<button type="button" class="olympos-drafts-chip" data-draft-key="${esc(draft.key)}" data-draft-route="${esc(draft.route)}"><span>${esc(draft.title)}</span><span aria-hidden="true">&rarr;</span></button>`,
    )
    .join('');

  strip.innerHTML = `<span class="olympos-drafts-label">Retomar rascunhos:</span>${chipsHtml}`;
  strip.style.display = '';
  strip.classList.remove('hidden');

  if (!strip._bound) {
    strip._bound = true;
    strip.addEventListener('click', (e: Event) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-draft-key]');
      if (!btn) return;
      const key = btn.dataset.draftKey || '';
      const route = btn.dataset.draftRoute || '';
      if (!route || typeof window.OlymposRouter?.navegarPara !== 'function') return;
      void Promise.resolve(window.OlymposRouter.navegarPara(route)).then(() => {
        if (key === 'licenca_nova') {
          window.setTimeout(() => {
            const subtabBtn = document.getElementById('subtabBtnPortariasLicencas') as HTMLButtonElement | null;
            subtabBtn?.click?.();
          }, 60);
        }
      });
    });
  }
}

function definirEstadoInicialNumeracao(): void {
  const elOf = document.getElementById('kpiProximoOficio');
  const elUltOf = document.getElementById('kpiUltimoOficio');
  const elPt = document.getElementById('kpiProximaPortaria');
  const elUltPt = document.getElementById('kpiUltimaPortaria');

  if (elOf) elOf.textContent = '--';
  if (elUltOf) {
    elUltOf.innerHTML =
      '<span>Último emitido: --</span>' +
      `<a href="${APOLO_MEMORIA_URL}" target="_blank" rel="noopener noreferrer" class="folder-chip" data-requires-auth="true" data-access-roles="MODERADOR,ADMIN_GABINETE,RH_COMISSAO,PEDAGOGICO_EVENTOS,JURIDICO">Memória de Apolo ↗</a>`;
  }
  if (elPt) elPt.textContent = '--';
  if (elUltPt) {
    elUltPt.innerHTML =
      '<span>Última emitida: --</span>' +
      `<a href="${APOLO_MEMORIA_URL}" target="_blank" rel="noopener noreferrer" class="folder-chip" data-requires-auth="true" data-access-roles="MODERADOR,ADMIN_GABINETE,RH_COMISSAO,PEDAGOGICO_EVENTOS,JURIDICO">Memória de Apolo ↗</a>`;
  }
  window.OlymposApp?.aplicarControleAcessoModularEDrive?.();

  const inOf = document.getElementById('inputProximoOficioMd') as HTMLInputElement | null;
  const inPt = document.getElementById('inputProximaPortariaMd') as HTMLInputElement | null;
  if (inOf) {
    inOf.value = '';
    inOf.placeholder = '--';
  }
  if (inPt) {
    inPt.value = '';
    inPt.placeholder = '--';
  }

  const inputOficioForm = document.getElementById('oficioNumeroInput') as HTMLInputElement | null;
  if (inputOficioForm) {
    inputOficioForm.value = '';
    inputOficioForm.placeholder = '--';
  }
}

function bindEvents(): void {
  const bindClick = (id: string, fn: EventListener) => {
    const el = document.getElementById(id) as BoundElement | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener('click', fn);
    }
  };

  bindClick('copyOficioBtn', () => window.OlymposApp.copiarKpi('kpiProximoOficio', 'Próximo Ofício 2026'));
  bindClick('copyPortariaBtn', () => window.OlymposApp.copiarKpi('kpiProximaPortaria', 'Próxima Portaria 2026'));
  bindClick('reserveOficioBtn', () => {
    void reservarNumero('OFICIO');
  });
  bindClick('reservePortariaBtn', () => {
    void reservarNumero('PORTARIA');
  });
  bindClick('editOficioBtn', () => window.OlymposApp.abrirModalContadores());
  bindClick('editPortariaBtn', () => window.OlymposApp.abrirModalContadores());
  bindClick('btnRefreshMunicipalNews', () => carregarNoticiasMunicipais(true));
  bindClick('homeOpenAllMemoriasBtn', () => {
    const target = document.getElementById('subpaneAjustesPersonas') || document.getElementById('memoriasGrid');
    if (target) {
      target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    } else {
      window.OlymposRouter?.navegarPara('personas');
    }
  });
  bindClick('btnVisitanteEntrarConta', () => {
    if (window.OlymposApp && typeof window.OlymposApp.solicitarLogin === 'function') {
      window.OlymposApp.solicitarLogin();
    } else {
      const userBtn = document.getElementById('userSessionBtn');
      if (userBtn && typeof (userBtn as HTMLButtonElement).click === 'function') (userBtn as HTMLButtonElement).click();
    }
  });
  bindClick('btnVisitanteIrNoticias', (e: Event) => {
    e.preventDefault?.();
    document.getElementById('municipalNewsSection')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !window._olymposVisaoAuthBound) {
    window._olymposVisaoAuthBound = true;
    window.addEventListener('olympos:auth-changed', () => {
      atualizarSaudacaoVisitante();
      renderizarWidgetEventosAgenda();
      renderizarStripRascunhosAtivos();
    });
    window.addEventListener('olympos:drafts-changed', () => {
      renderizarStripRascunhosAtivos();
    });
  }

  const newsFiltersEl = document.getElementById('municipalNewsFilters') as BoundElement | null;
  if (newsFiltersEl && !newsFiltersEl._bound) {
    newsFiltersEl._bound = true;
    newsFiltersEl.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target && target.closest ? target.closest('[data-news-source]') : null;
      if (!btn) return;
      activeNewsSource = btn.getAttribute('data-news-source') || 'todas';
      newsFiltersEl.querySelectorAll('[data-news-source]').forEach((pill) => {
        pill.classList.toggle('active', pill === btn);
      });
      renderizarNoticiasMunicipais();
    });
  }
}

function sanitizarUrlHttp(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^https?:\/\/\S+/i.test(trimmed) ? trimmed : '';
}

function formatarDataNoticia(iso: unknown): string {
  if (!iso) return 'Recente';
  const d = new Date(iso as string | number);
  if (isNaN(d.getTime())) return 'Recente';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function obterEndpointNoticiasMunicipais(): string {
  const baseUrl =
    (window.OLYMPOS_CONFIG && window.OLYMPOS_CONFIG.SUPABASE_URL) ||
    (window.OlymposSupabase && window.OlymposSupabase.SUPABASE_URL) ||
    'https://rbwizevjvbvjwtbwwyif.supabase.co';
  return `${String(baseUrl).replace(/\/+$/, '')}/functions/v1/municipal-news`;
}

function renderizarNoticiasFallback(statusMsg?: string): void {
  const statusEl = document.getElementById('municipalNewsStatus');
  const gridEl = document.getElementById('municipalNewsGrid');
  if (statusEl) {
    statusEl.textContent = statusMsg || 'Acesse diretamente os portais oficiais de Ceará-Mirim.';
  }
  if (!gridEl) return;
  gridEl.setAttribute('data-item-count', '2');
  gridEl.innerHTML =
    '<article class="municipal-news-card"><div class="municipal-news-body">' +
      '<div class="municipal-news-meta"><span class="municipal-news-badge is-prefeitura">Prefeitura</span><span class="municipal-news-date">Portal Oficial</span></div>' +
      '<h3 class="municipal-news-title">Prefeitura Municipal de Ceará-Mirim</h3>' +
      '<p class="municipal-news-summary">Acompanhe decretos, editais da SMEB e notícias oficiais do Poder Executivo Municipal.</p>' +
      `<a href="${PREFEITURA_SITE_URL}" target="_blank" rel="noopener noreferrer" class="municipal-news-link">Acessar site da Prefeitura ↗</a>` +
    '</div></article>' +
    '<article class="municipal-news-card"><div class="municipal-news-body">' +
      '<div class="municipal-news-meta"><span class="municipal-news-badge is-camara">Câmara Municipal</span><span class="municipal-news-date">Poder Legislativo</span></div>' +
      '<h3 class="municipal-news-title">Câmara Municipal de Ceará-Mirim</h3>' +
      '<p class="municipal-news-summary">Consulte pautas das sessões, proposições legislativas e informativos oficiais do Legislativo.</p>' +
      `<a href="${CAMARA_SITE_URL}" target="_blank" rel="noopener noreferrer" class="municipal-news-link">Acessar site da Câmara Municipal ↗</a>` +
    '</div></article>';
}

function renderizarNoticiasMunicipais(): void {
  const gridEl = document.getElementById('municipalNewsGrid');
  if (!gridEl) return;

  document.querySelectorAll('#municipalNewsSection [data-news-footer-source]').forEach((link) => {
    const linkSource = String(link.getAttribute('data-news-footer-source') || '').toLowerCase();
    link.classList.toggle('hidden', activeNewsSource !== 'todas' && linkSource !== activeNewsSource);
  });

  const esc =
    window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function'
      ? window.OlymposApp.escapeHtml
      : (v: unknown) => String(v == null ? '' : v);

  const filtradas = municipalNewsCache.filter((item) => {
    if (activeNewsSource === 'todas') return true;
    return String(item.source || '').toLowerCase() === activeNewsSource;
  });

  if (filtradas.length === 0) {
    gridEl.setAttribute('data-item-count', '0');
    if (municipalNewsCache.length === 0) {
      renderizarNoticiasFallback('Não há matérias disponíveis no momento. Utilize os links diretos abaixo.');
    } else {
      gridEl.innerHTML =
        '<div class="empty-state-card" style="padding: 24px; text-align: center; grid-column: 1 / -1;"><p style="margin: 0; color: var(--text-muted); font-size: 0.88rem;">Nenhuma matéria encontrada para o filtro selecionado.</p></div>';
    }
    return;
  }

  let exibidas = filtradas;
  if (filtradas.length > 6 && filtradas.length !== 8 && filtradas.length % 3 !== 0) {
    exibidas = filtradas.slice(0, Math.floor(filtradas.length / 3) * 3);
  }
  gridEl.setAttribute('data-item-count', String(exibidas.length));

  gridEl.innerHTML = exibidas
    .map((item) => {
      const safeUrl = sanitizarUrlHttp(item.url || '');
      const safeImg = sanitizarUrlHttp(item.imageUrl || '');
      const isCamara = String(item.source || '').toLowerCase() === 'camara';
      const badgeClass = isCamara ? 'is-camara' : 'is-prefeitura';
      const sourceLabel = item.sourceLabel || (isCamara ? 'Câmara Municipal' : 'Prefeitura');
      const dateStr = formatarDataNoticia(item.publishedAt);
      const titleSafe = esc(item.title || 'Matéria oficial');
      const summarySafe = esc(item.summary || '');
      const linkHtml = safeUrl
        ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer" class="municipal-news-link">Ler matéria completa ↗</a>`
        : '';
      const imgHtml = safeImg
        ? `<img src="${esc(safeImg)}" alt="${titleSafe}" class="municipal-news-thumb" loading="lazy" />`
        : '';

      return (
        `<article class="municipal-news-card" data-source="${esc(item.source || 'prefeitura')}">` +
          imgHtml +
          '<div class="municipal-news-body">' +
            `<div class="municipal-news-meta"><span class="municipal-news-badge ${badgeClass}">${esc(sourceLabel)}</span><span class="municipal-news-date">${esc(dateStr)}</span></div>` +
            `<h3 class="municipal-news-title">${titleSafe}</h3>` +
            (summarySafe ? `<p class="municipal-news-summary">${summarySafe}</p>` : '') +
            linkHtml +
          '</div>' +
        '</article>'
      );
    })
    .join('');

  gridEl.querySelectorAll<HTMLImageElement>('img.municipal-news-thumb').forEach((img) => {
    img.addEventListener('error', () => {
      img.style.display = 'none';
    });
  });
}

function carregarNoticiasMunicipais(forcar?: boolean): void {
  if (newsLoading) return;
  if (newsLoaded && !forcar) {
    renderizarNoticiasMunicipais();
    return;
  }

  const statusEl = document.getElementById('municipalNewsStatus');
  const gridEl = document.getElementById('municipalNewsGrid');
  if (!gridEl) return;

  newsLoading = true;
  if (statusEl) {
    statusEl.textContent = 'Consultando portais oficiais da Prefeitura e da Câmara Municipal...';
  }

  fetch(obterEndpointNoticiasMunicipais(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  })
    .then((resp) => {
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return resp.json();
    })
    .then((data) => {
      const items = data && Array.isArray(data.items) ? data.items : [];
      const errors = data && Array.isArray(data.errors) ? data.errors : [];
      municipalNewsCache = items;
      newsLoaded = items.length > 0;

      if (statusEl) {
        if (items.length > 0 && errors.length === 0) {
          statusEl.textContent = `${items.length} matérias oficiais carregadas dos portais do município.`;
        } else if (items.length > 0) {
          statusEl.textContent = `${items.length} matérias carregadas (aviso em uma fonte: ${errors[0]}).`;
        } else {
          statusEl.textContent = 'Não foi possível obter matérias recentes agora. Utilize os portais abaixo.';
        }
      }

      renderizarNoticiasMunicipais();
    })
    .catch((err) => {
      console.warn('[VisaoGeral] Erro ao carregar notícias municipais:', err);
      municipalNewsCache = [];
      newsLoaded = false;
      renderizarNoticiasFallback('Feed temporariamente indisponível. Acesse os portais oficiais pelos links diretos abaixo.');
    })
    .finally(() => {
      newsLoading = false;
    });
}

function consultarFallbackSupabase(): void {
  console.info('[VisaoGeral] Gateway GAS indisponível ou sem resposta válida. Consultando espelho dinâmico no Supabase...');
  if (window.OlymposSupabase && typeof window.OlymposSupabase.carregarNumeracaoGabinete === 'function') {
    window.OlymposSupabase
      .carregarNumeracaoGabinete()
      .then((numData: any) => {
        if (numData) {
          atualizarKpis({ numeracao: numData });
          isLoaded = true;
        }
      })
      .catch((eNum: unknown) => {
        console.warn('[VisaoGeral] Falha na consulta de contingência via Supabase:', eNum);
      });
  }
}

function carregarDados(): void {
  const sessao = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  renderizarConstelacao17Personas(lastOverviewData ? lastOverviewData.memorias : null);

  if (!sessao || !sessao.perfil) {
    lastOverviewData = null;
    isLoaded = false;
    isLoadingOverview = false;
    definirEstadoInicialNumeracao();
    return;
  }

  if (isLoadingOverview) return;
  isLoadingOverview = true;

  if (!lastOverviewData) {
    definirEstadoInicialNumeracao();
    consultarFallbackSupabase();
  }
  void carregarNumeracaoSetorVisaoGeral();

  window.OlymposApi.chamar(
    'overview_get',
    {},
    (res: any) => {
      isLoadingOverview = false;
      const data = res && res.data ? res.data : res;
      if (data && (data.numeracao || data.memorias)) {
        lastOverviewData = data;
        atualizarKpis(data);
        if (data.memorias) renderizarConstelacao17Personas(data.memorias || []);
        isLoaded = true;
        if (data.numeracao && window.OlymposSupabase?.sincronizarNumeracaoGabinete) {
          window.OlymposSupabase.sincronizarNumeracaoGabinete(data.numeracao);
        }
      } else {
        consultarFallbackSupabase();
      }
    },
    () => {
      isLoadingOverview = false;
      consultarFallbackSupabase();
    }
  );
}

async function carregarNumeracaoSetorVisaoGeral(): Promise<void> {
  const rbac = window.OlymposRbac;
  const setorAtual = (rbac && typeof rbac.getSetorAtual === 'function' && rbac.getSetorAtual()) || 'GABINETE';
  const isModOuGab = setorAtual === 'MODERADOR' || setorAtual === 'GABINETE';

  const labelOf = document.getElementById('statLabelProximoOficio');
  if (labelOf) {
    const info = rbac && rbac.SETORES_MAP ? rbac.SETORES_MAP[setorAtual] : null;
    labelOf.textContent = isModOuGab
      ? 'Olho de Apolo • Próximo Ofício (GS)'
      : `Série Setorial • Próximo Ofício (${info ? info.siglaOficio : setorAtual})`;
  }

  if (isModOuGab) return;

  if (window.OlymposSupabase && typeof window.OlymposSupabase.listarNumeracaoVisivel === 'function') {
    try {
      const resNum = await window.OlymposSupabase.listarNumeracaoVisivel(2026);
      if (resNum && resNum.ok && Array.isArray(resNum.oficios)) {
        const item = resNum.oficios.find((n: any) => n.setor_codigo === setorAtual);
        if (item) {
          const elOf = document.getElementById('kpiProximoOficio');
          const elUltOf = document.getElementById('kpiUltimoOficio');
          const sigla = item.sigla_documento || setorAtual;
          if (elOf) elOf.textContent = `Nº ${item.proximo_numero} (${sigla})`;
          if (elUltOf) {
            elUltOf.innerHTML = `<span>Último emitido: Nº ${item.ultimo_numero || 0} • Série ${sigla}</span>`;
          }
        }
      }
    } catch {
      // ignora erro Supabase
    }
  }
}

function atualizarKpis(data: Record<string, any>): void {
  if (!data) return;

  const rbac = window.OlymposRbac;
  const setorAtual = (rbac && typeof rbac.getSetorAtual === 'function' && rbac.getSetorAtual()) || 'GABINETE';
  const isModOuGab = setorAtual === 'MODERADOR' || setorAtual === 'GABINETE';

  if (data.numeracao) {
    const n = data.numeracao;
    const apoloIndisponivel = n.fonteApoloDisponivel === false || n.origem === 'INDISPONIVEL';
    const rawOf = n.proximoOficio2026 !== undefined && n.proximoOficio2026 !== null ? n.proximoOficio2026 : n.proximoOficio ?? null;
    const rawPt = n.proximaPortaria2026 !== undefined && n.proximaPortaria2026 !== null ? n.proximaPortaria2026 : n.proximaPortaria ?? null;
    const ofVal = !apoloIndisponivel && rawOf !== null && !isNaN(Number(rawOf)) ? Number(rawOf) : null;
    const ptVal = !apoloIndisponivel && rawPt !== null && !isNaN(Number(rawPt)) ? Number(rawPt) : null;
    const ultOf = ofVal !== null ? (n.ultimoOficio2026 !== undefined && n.ultimoOficio2026 !== null ? Number(n.ultimoOficio2026) : Math.max(0, ofVal - 1)) : null;
    const ultPt = ptVal !== null ? (n.ultimaPortaria2026 !== undefined && n.ultimaPortaria2026 !== null ? Number(n.ultimaPortaria2026) : Math.max(0, ptVal - 1)) : null;
    const rawMemUrl = n.arquivoUrl && String(n.arquivoUrl).includes('docs.google.com/document/d/') ? n.arquivoUrl : '';
    const memUrl = rawMemUrl || APOLO_MEMORIA_URL;

    if (!apoloIndisponivel && (ofVal !== null || ptVal !== null)) {
      window.OlymposApoloCache = Object.assign({}, n, {
        origem: 'MEMORIA_APOLO',
        fonteApoloDisponivel: true,
        proximoOficio2026: ofVal,
        ultimoOficio2026: ultOf,
        proximaPortaria2026: ptVal,
        ultimaPortaria2026: ultPt,
        arquivoUrl: memUrl
      });
      if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('olympos:apolo-numeracao-atualizada', { detail: window.OlymposApoloCache }));
      }
    }

    const elOf = document.getElementById('kpiProximoOficio');
    const elUltOf = document.getElementById('kpiUltimoOficio');
    const elPt = document.getElementById('kpiProximaPortaria');
    const elUltPt = document.getElementById('kpiUltimaPortaria');

    if (isModOuGab) {
      if (elOf) elOf.textContent = ofVal !== null ? `Nº ${ofVal}` : '--';
      if (elUltOf) {
        elUltOf.innerHTML =
          `<span>${ultOf !== null ? `Último emitido: Nº ${ultOf}` : 'Aguardando Memória de Apolo'}</span>` +
          `<a href="${window.OlymposApp.escapeHtml(memUrl)}" target="_blank" rel="noopener" class="folder-chip" data-requires-auth="true" data-access-roles="MODERADOR,ADMIN_GABINETE,RH_COMISSAO,PEDAGOGICO_EVENTOS,JURIDICO">Memória de Apolo ↗</a>`;
      }
    }

    if (elPt) elPt.textContent = isModOuGab && ptVal !== null ? `Nº ${ptVal}` : '--';
    if (elUltPt) {
      elUltPt.innerHTML =
        `<span>${isModOuGab && ultPt !== null ? `Última emitida: Nº ${ultPt}` : isModOuGab ? 'Aguardando Memória de Apolo' : 'Exclusivo do Gabinete'}</span>` +
        `<a href="${window.OlymposApp.escapeHtml(memUrl)}" target="_blank" rel="noopener" class="folder-chip" data-requires-auth="true" data-access-roles="MODERADOR,ADMIN_GABINETE">Memória de Apolo ↗</a>`;
    }

    window.OlymposApp?.aplicarControleAcessoModularEDrive?.();

    const inOf = document.getElementById('inputProximoOficioMd') as HTMLInputElement | null;
    const inPt = document.getElementById('inputProximaPortariaMd') as HTMLInputElement | null;
    const inSig = document.getElementById('inputSignatarioMd') as HTMLInputElement | null;
    if (inOf && isModOuGab) {
      inOf.value = ofVal !== null ? String(ofVal) : '';
      inOf.placeholder = '--';
    }
    if (inPt && isModOuGab) {
      inPt.value = ptVal !== null ? String(ptVal) : '';
      inPt.placeholder = '--';
    }
    if (inSig && (n.signatarioTitular || n.signatario)) {
      inSig.value = n.signatarioTitular || n.signatario;
    }

    const inputOficioForm = document.getElementById('oficioNumeroInput') as HTMLInputElement | null;
    if (inputOficioForm && !inputOficioForm.dataset?.userEdited && isModOuGab) {
      inputOficioForm.value = ofVal !== null ? String(ofVal) : '';
      inputOficioForm.placeholder = '--';
    }
  }

  const cota = data.cotaEmailRestante !== undefined ? data.cotaEmailRestante : data.cotaEmail;
  if (cota !== undefined) {
    const elCota = document.getElementById('kpiCotaEmail');
    if (elCota) elCota.textContent = `${cota} envios`;
  }

  if (data.statusPrometheus) {
    const meta = document.getElementById('kpiPrometheusMeta');
    if (meta && data.statusPrometheus.ultimaExecucao) {
      meta.textContent = `Fogo de Prometheus: ${data.statusPrometheus.ultimaExecucao}`;
    }
  }

  atualizarTelemetriaCientifica();
}

function renderizarConstelacao17Personas(memoriasLive?: Array<Record<string, any>> | null): void {
  const container = document.getElementById('homePersonasConstellation');
  if (!container) return;

  const catalogoDocs: any[] =
    window.OLYMPOS_MEMORIAS_CATALOGO && typeof window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas === 'function'
      ? window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas()
      : window.OlymposIcons
        ? window.OlymposIcons.getCatalogo17Personas()
        : [];

  const mapaLivePorArq: Record<string, any> = {};
  const mapaLivePorId: Record<string, any> = {};
  (memoriasLive || []).forEach((m) => {
    if (m.arquivo) mapaLivePorArq[m.arquivo] = m;
    if (m.id) mapaLivePorId[m.id] = m;
  });

  container.replaceChildren();
  catalogoDocs.forEach((p) => {
    const live = (p.id && mapaLivePorId[p.id]) || (p.arquivo && mapaLivePorArq[p.arquivo]) || null;
    const merged = live ? Object.assign({}, p, live, { id: p.id || live.id, url: p.url || live.url }) : p;
    const docId = merged.id || merged.driveId || '';
    const docUrl = docId ? `https://docs.google.com/document/d/${docId}/edit` : merged.url || '';
    const iconKey = merged.icone || merged.slug || merged.id || 'olymposLogo';
    const svg = window.OlymposIcons ? window.OlymposIcons.get(iconKey) : '';
    const totalLinhas =
      live && live.totalLinhas !== undefined
        ? live.totalLinhas
        : merged.totalLinhas !== undefined
          ? merged.totalLinhas
          : 0;
    const nome = merged.nome || merged.deus || merged.arquivo;
    const linhasInfo = totalLinhas ? `${totalLinhas} / 60 linhas` : merged.arquivo || 'Google Docs';
    const domCurto = String(merged.dominio || '').split(',')[0].trim();

    const tile = document.createElement('div');
    tile.className = 'home-persona-tile';
    tile.title = `Clique para abrir a memória Google Docs de ${nome}`;
    tile.innerHTML =
      `<div class="persona-emblem" aria-hidden="true">${svg}</div>` +
      '<div class="home-persona-info">' +
        '<div class="home-persona-top">' +
          `<span class="home-persona-name">${window.OlymposApp.escapeHtml(nome)}</span>` +
          '<span class="home-persona-layer">Google Docs</span>' +
        '</div>' +
        `<div class="home-persona-domain">${window.OlymposApp.escapeHtml(domCurto || merged.dominio || '')}</div>` +
        '<div class="home-persona-footer">' +
          `<span class="home-persona-meta">${window.OlymposApp.escapeHtml(linhasInfo)}</span>` +
          (docUrl
            ? `<a href="${window.OlymposApp.escapeHtml(docUrl)}" target="_blank" rel="noopener noreferrer" class="home-persona-doc-link" onclick="event.stopPropagation()">Docs ↗</a>`
            : '') +
        '</div>' +
      '</div>';

    tile.addEventListener('click', () => {
      if (window.OlymposApp && typeof window.OlymposApp.abrirModalMemoria === 'function') {
        window.OlymposApp.abrirModalMemoria(merged);
      } else if (window.OlymposRouter) {
        window.OlymposRouter.navegarPara('personas');
      }
    });

    container.appendChild(tile);
  });
}

async function reservarNumero(tipo: 'OFICIO' | 'PORTARIA'): Promise<void> {
  const desc =
    window.OlymposDialog && typeof window.OlymposDialog.solicitarTexto === 'function'
      ? await window.OlymposDialog.solicitarTexto({
          title: `Reservar Próximo Nº — ${tipo}`,
          message: 'Informe a finalidade ou o destinatário para reservar o próximo número:',
          defaultValue: 'Emissão pelo Setor SMEB',
          placeholder: 'Ex.: Ofício para Secretaria Municipal de Infraestrutura',
          confirmLabel: 'Reservar número'
        })
      : null;
  if (!desc) return;

  const rbac = window.OlymposRbac;
  const setorAtual = (rbac && typeof rbac.getSetorAtual === 'function' && rbac.getSetorAtual()) || 'GABINETE';
  const isModOuGab = setorAtual === 'MODERADOR' || setorAtual === 'GABINETE';
  const alvoSetor = setorAtual === 'MODERADOR' ? 'GABINETE' : setorAtual;

  if (!isModOuGab && window.OlymposSupabase && typeof window.OlymposSupabase.reservarNumeroDocumento === 'function') {
    try {
      const resRpc = await window.OlymposSupabase.reservarNumeroDocumento(tipo, alvoSetor, 2026, desc);
      if (resRpc && resRpc.ok) {
        window.OlymposApp.showToast(
          `${tipo} reservado (${resRpc.sigla_documento || alvoSetor}): Nº ${resRpc.numero_formatado} (Próximo: ${resRpc.proximo_numero})`
        );
        void carregarNumeracaoSetorVisaoGeral();
        return;
      }
    } catch {
      // segue para fallback GAS
    }
  }

  window.OlymposApi.chamar(
    'reservar_numero_md',
    { tipo, detalhe: desc },
    (res: any) => {
      if (res && res.ok) {
        const codigo = res.numeroFormatado || res.codigoOficial || `${res.numeroReservado}/2026`;
        window.OlymposApp.showToast(`${tipo} reservado na Memória de Apolo: Nº ${codigo} (Próximo: ${res.proximoDisponivel})`);
        if (res.numeracaoAtualizada) {
          atualizarKpis({ numeracao: Object.assign({ origem: 'MEMORIA_APOLO', fonteApoloDisponivel: true }, res.numeracaoAtualizada) });
          window.OlymposSupabase?.sincronizarNumeracaoGabinete?.(res.numeracaoAtualizada);
        }
        isLoaded = false;
        carregarDados();
      } else {
        window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao reservar número na Memória de Apolo.', true);
      }
    },
    (err: any) => {
      window.OlymposApp.showToast(`Erro ao reservar número: ${err?.message || 'falha'}`, true);
    }
  );
}

function resetarEstadoLogout(): void {
  isLoaded = false;
  isLoadingOverview = false;
  lastOverviewData = null;
  if (typeof window !== 'undefined') {
    delete window.OlymposApoloCache;
  }
  definirEstadoInicialNumeracao();
  atualizarTelemetriaCientifica();
  const elChamados = document.getElementById('heroTelemetryChamados');
  if (elChamados) elChamados.textContent = '--';
  renderizarStripRascunhosAtivos();
}

export const visaoGeralView = {
  init,
  recarregar: carregarDados,
  resetarEstadoLogout,
  atualizarSaudacaoVisitante,
  carregarNoticiasMunicipais,
  renderizarWidgetEventosAgenda,
  atualizarTelemetriaCientifica,
  renderizarConstelacaoMemorias: () => renderizarConstelacao17Personas(lastOverviewData ? lastOverviewData.memorias : null),
  getLastOverviewData: () => lastOverviewData
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.visaoGeral = visaoGeralView;
}

export default visaoGeralView;
