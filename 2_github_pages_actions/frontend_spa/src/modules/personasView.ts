/**
 * Hub Olympos V5.9 — Página Modular 8: Ecossistema Olympos (26 Personas) & 22 Memórias Google Docs
 */
interface BoundElement extends HTMLElement {
  _bound?: boolean;
}

interface PersonaExtra {
  nome: string;
  camada: string;
  dominio: string;
  anfitriao: string;
  arquivoAnfitriao: string;
  idAnfitriao: string;
  urlAnfitriao: string;
  icone: string;
}

let memorias: Array<Record<string, any>> = [];
let personasExtras: PersonaExtra[] = [];
let isLoaded = false;
let activeCategoryFilter = 'TODAS';

const EXTRAS_DEFAULT: PersonaExtra[] = [
  {
    nome: 'Cadmo',
    camada: 'Camada 3B',
    dominio: 'Localizador Cadastral & O Papiro de Cadmo (16 Entes RN)',
    anfitriao: 'Hera',
    arquivoAnfitriao: '_memoria_hera.md',
    idAnfitriao: '1x3TO_H3TXbnjFqsTq3rEyOXL0cbeQmD5n_nu0GD44G4',
    urlAnfitriao: 'https://docs.google.com/document/d/1x3TO_H3TXbnjFqsTq3rEyOXL0cbeQmD5n_nu0GD44G4/edit',
    icone: 'cadmo'
  },
  {
    nome: 'Arquimedes',
    camada: 'Camada 4',
    dominio: 'Ciência de Dados Educacionais, Censo e Indicadores',
    anfitriao: 'Dédalo',
    arquivoAnfitriao: '_memoria_dedalo.md',
    idAnfitriao: '1odtXhXWeio4g7UY3Sis-sMGZoDLr1BwJwffJ2SNAGdg',
    urlAnfitriao: 'https://docs.google.com/document/d/1odtXhXWeio4g7UY3Sis-sMGZoDLr1BwJwffJ2SNAGdg/edit',
    icone: 'arquimedes'
  },
  {
    nome: 'Íris',
    camada: 'Camada 3B',
    dominio: 'Comunicação Ágil, Avisos Setoriais e Google Chat',
    anfitriao: 'Héstia',
    arquivoAnfitriao: '_memoria_hestia.md',
    idAnfitriao: '1gj0U051uTCjl3oh_X_kqnxtVQQHae0nvlFa62c2N91Q',
    urlAnfitriao: 'https://docs.google.com/document/d/1gj0U051uTCjl3oh_X_kqnxtVQQHae0nvlFa62c2N91Q/edit',
    icone: 'iris'
  },
  {
    nome: 'Sólon',
    camada: 'Camada 3B',
    dominio: 'Técnica Legislativa e Constitucionalidade Municipal',
    anfitriao: 'Têmis',
    arquivoAnfitriao: '_memoria_temis.md',
    idAnfitriao: '11Veph2HxedUA6O0NoMMzB87C1X1lGAexyt8pmZRdx2A',
    urlAnfitriao: 'https://docs.google.com/document/d/11Veph2HxedUA6O0NoMMzB87C1X1lGAexyt8pmZRdx2A/edit',
    icone: 'solon'
  }
];

function docsUrlFromId(id: unknown, fallbackUrl?: string): string {
  if (id && /^[a-zA-Z0-9_-]{20,}$/.test(String(id).trim())) {
    return `https://docs.google.com/document/d/${String(id).trim()}/edit`;
  }
  return fallbackUrl || '';
}

function atualizarStatusSincronizacao(texto: string, modo: string): void {
  const el = document.getElementById('memoriasSyncStatus');
  if (!el) return;
  el.textContent = texto;
  el.setAttribute('data-status', modo || 'local');
}

function popularSelectAlertas(): void {
  const select = document.getElementById('quickAlertTargetSelect') as HTMLSelectElement | null;
  if (!select) return;

  const prevValue = select.value;
  const base: Array<Record<string, any>> =
    memorias && memorias.length
      ? memorias.slice()
      : window.OLYMPOS_MEMORIAS_CATALOGO
        ? window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas().slice()
        : [];
  if (!base.length) return;

  base.sort((a, b) => String(a.deus || a.nome || '').localeCompare(String(b.deus || b.nome || ''), 'pt-BR'));

  select.replaceChildren();
  base.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = String(m.arquivo || '');
    const nome = String(m.deus || m.nome || m.slug || m.arquivo || '');
    const domCurto = String(m.dominio || '').split(',')[0].split('&')[0].trim();
    opt.textContent = domCurto ? `${nome} (${domCurto})` : nome;
    select.appendChild(opt);
  });

  if (prevValue && Array.from(select.options).some((o) => o.value === prevValue)) {
    select.value = prevValue;
  } else if (Array.from(select.options).some((o) => o.value === '_memoria_helio.md')) {
    select.value = '_memoria_helio.md';
  }

  void import('../core/searchableSelect')
    .then((m) => m.enhanceSearchableSelect(select, { placeholder: 'Buscar persona destinatária...' }))
    .catch(() => {});
}

function init(): void {
  bindEvents();
  if (window.OLYMPOS_MEMORIAS_CATALOGO) {
    memorias = window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas();
    personasExtras = window.OLYMPOS_MEMORIAS_CATALOGO.listarExtras();
    isLoaded = true;
    popularSelectAlertas();
    atualizarStatusSincronizacao('22 Google Docs carregados do catálogo local • sincronizando...', 'local');
    filtrarMemorias();
  }
  carregarMemorias(true);
}

function bindEvents(): void {
  const bind = (id: string, evt: string, fn: EventListener) => {
    const el = document.getElementById(id) as BoundElement | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener(evt, fn);
    }
  };

  bind('memoriaSearchInput', 'input', filtrarMemorias);
  bind('quickAlertSendBtn', 'click', handleEnviarAlertaRapido);
  bind('copyGeminiContextBtn', 'click', copiarContextoCompletoGemini);
  bind('refreshMemoriasBtn', 'click', () => carregarMemorias(false));

  const filterBar = document.getElementById('memoriasFilterBar') as BoundElement | null;
  if (filterBar && !filterBar._bound) {
    filterBar._bound = true;
    filterBar.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target && typeof target.closest === 'function' ? target.closest('.memoria-filter-pill[data-filter]') : null;
      if (!btn) return;
      activeCategoryFilter = btn.getAttribute('data-filter') || 'TODAS';
      filterBar.querySelectorAll('.memoria-filter-pill').forEach((pill) => {
        pill.classList.toggle('active', pill === btn);
      });
      filtrarMemorias();
    });
  }

  bind('syncApoloBtn', 'click', async () => {
    const mensagem = 'Ler as pastas de 2026 para atualizar os contadores da memória de Apolo no Google Docs?';
    const confirmar = window.OlymposDialog?.confirmarAcao;
    if (!confirmar) {
      window.OlymposApp.showToast('Confirmação indisponível. Recarregue a página.', true);
      return;
    }
    if (!(await confirmar({ title: 'Atualizar memória de Apolo', message: mensagem, confirmLabel: 'Atualizar' }))) return;
    window.OlymposApp.showToast('Sincronizando pastas 2026 com a memória Google Docs de Apolo...');
    window.OlymposApi.chamar('olho_apolo_sync', {}, (res: any) => {
      if (res && res.ok) {
        window.OlymposApp.showToast('Contadores e memórias Google Docs reconciliados com sucesso!');
        carregarMemorias(false);
        window.OlymposViews?.visaoGeral?.recarregar?.();
      } else {
        window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao reconciliar contadores de Apolo.', true);
      }
    });
  });

  bind('snapshotDedaloBtn', 'click', () => {
    window.OlymposApp.showToast('Criando cópia das memórias no Drive…');
    window.OlymposApi.chamar('snapshot_dedalo', {}, (res: any) => {
      if (res && res.ok) {
        window.OlymposApp.showToast(`Cópia criada · ${res.arquivoSnapshot || 'Backup concluído'}`);
        if (res.url) window.open(res.url, '_blank', 'noopener,noreferrer');
      } else {
        window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao criar a cópia.', true);
      }
    });
  });

  bind('syncDocsToSupabaseBtn', 'click', async () => {
    const mensagem = 'Ler as memórias do Google Docs e gravar as alterações na base do Hub?';
    const confirmar = window.OlymposDialog?.confirmarAcao;
    if (!confirmar) {
      window.OlymposApp.showToast('Confirmação indisponível. Recarregue a página.', true);
      return;
    }
    if (!(await confirmar({ title: 'Importar memórias', message: mensagem, confirmLabel: 'Importar' }))) return;
    window.OlymposApp.showToast('Importando alterações dos documentos para o Hub…');
    window.OlymposApi.chamar('memorias_sync_from_docs', {}, (res: any) => {
      if (res && res.ok) {
        window.OlymposApp.showToast(res.mensagem || 'Docs sincronizados para o Supabase!');
        carregarMemorias(false);
      } else {
        window.OlymposApp.showToast((res && res.mensagem) || 'Falha na sincronização Docs → Supabase.', true);
      }
    });
  });
}

function mergeComCatalogo(remotas: Array<Record<string, any>>): Array<Record<string, any>> {
  const baseCatalogo: Array<Record<string, any>> = window.OLYMPOS_MEMORIAS_CATALOGO
    ? window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas()
    : memorias || [];
  const mapaRemotoPorId: Record<string, Record<string, any>> = {};
  const mapaRemotoPorArq: Record<string, Record<string, any>> = {};
  const mapaRemotoPorSlug: Record<string, Record<string, any>> = {};

  (remotas || []).forEach((r) => {
    if (r.id) mapaRemotoPorId[r.id] = r;
    if (r.arquivo) mapaRemotoPorArq[r.arquivo] = r;
    if (r.slug) mapaRemotoPorSlug[String(r.slug).toLowerCase()] = r;
  });

  const usadas = new Set<Record<string, any>>();
  const mescladas: Record<string, any>[] = baseCatalogo.map((catItem) => {
    const remota =
      mapaRemotoPorId[catItem.id] ||
      mapaRemotoPorArq[catItem.arquivo] ||
      mapaRemotoPorSlug[String(catItem.slug || '').toLowerCase()] ||
      null;
    if (remota) usadas.add(remota);

    const temPendente = window.OLYMPOS_MEMORIAS_CATALOGO
      ? window.OLYMPOS_MEMORIAS_CATALOGO.temEdicaoLocalPendente(catItem.arquivo)
      : false;
    const localConteudo =
      temPendente && window.OLYMPOS_MEMORIAS_CATALOGO
        ? window.OLYMPOS_MEMORIAS_CATALOGO.obterConteudoLocal(catItem.arquivo)
        : null;

    let conteudo = String(catItem.conteudoCompleto || '');
    if (temPendente && localConteudo !== null && localConteudo !== undefined) {
      conteudo = String(localConteudo);
    } else if (remota && remota.conteudoCompleto) {
      conteudo = String(remota.conteudoCompleto);
    }

    const idDoc = String(catItem.id || (remota && (remota.id || remota.driveId)) || '');
    const urlDoc = docsUrlFromId(idDoc, (remota && remota.url) || catItem.url);

    return Object.assign({}, catItem, remota || {}, {
      id: idDoc,
      driveId: idDoc,
      formato: 'GOOGLE_DOCS',
      mimeType: 'application/vnd.google-apps.document',
      url: urlDoc,
      perfilRbac: catItem.perfilRbac || (remota && remota.perfilRbac) || 'ADMIN_GABINETE',
      camada: catItem.camada || (remota && remota.camada) || '',
      deus: (remota && remota.deus) || catItem.nome || catItem.deus,
      nome: (remota && remota.nome) || catItem.nome || (remota && remota.deus),
      conteudoCompleto: conteudo,
      totalLinhas: conteudo ? conteudo.split('\n').length : (remota && remota.totalLinhas) || catItem.totalLinhas || 0,
      edicaoPendente: temPendente
    });
  });

  (remotas || []).forEach((r) => {
    if (!usadas.has(r)) {
      const idDoc = String(r.id || r.driveId || '');
      mescladas.push(
        Object.assign({}, r, {
          id: idDoc,
          driveId: idDoc,
          formato: r.formato || 'GOOGLE_DOCS',
          url: docsUrlFromId(idDoc, r.url)
        })
      );
    }
  });

  return mescladas;
}

function aplicarRespostaRemota(data: any, silencioso?: boolean): boolean {
  if (!data || !data.memorias || !data.memorias.length) {
    return false;
  }

  memorias = mergeComCatalogo(data.memorias);
  if (data.personasExtras && data.personasExtras.length) {
    personasExtras = data.personasExtras.map((ex: any) => {
      const hostMeta = window.OLYMPOS_MEMORIAS_CATALOGO
        ? window.OLYMPOS_MEMORIAS_CATALOGO.obterPorArquivo(ex.arquivoAnfitriao || ex.anfitriao)
        : null;
      const idHost = ex.idAnfitriao || (hostMeta && hostMeta.id) || '';
      return Object.assign({}, ex, {
        idAnfitriao: idHost,
        urlAnfitriao: ex.urlAnfitriao || docsUrlFromId(idHost)
      });
    });
  }

  isLoaded = true;
  popularSelectAlertas();
  atualizarStatusSincronizacao(`Sincronizado via Google Docs (${memorias.length} documentos ativos)`, 'online');
  filtrarMemorias();

  if (!silencioso && window.OlymposApp) {
    window.OlymposApp.showToast(`${memorias.length} memórias Google Docs sincronizadas!`);
  }
  return true;
}

function aplicarFallbackOffline(silencioso?: boolean): void {
  if (window.OLYMPOS_MEMORIAS_CATALOGO) {
    memorias = window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas();
    personasExtras = window.OLYMPOS_MEMORIAS_CATALOGO.listarExtras();
  } else {
    const cat: any[] = window.OlymposIcons ? window.OlymposIcons.getCatalogo17Personas() : [];
    memorias = cat
      .filter((p) => p.tipo === 'memoria')
      .map((p) => ({
        deus: p.nome,
        nome: p.nome,
        arquivo: p.arquivo,
        dominio: p.dominio,
        icone: p.id,
        id: p.idDoc || '',
        formato: 'GOOGLE_DOCS',
        url: docsUrlFromId(p.idDoc),
        totalLinhas: 24,
        alertasRecentes: []
      }));
    personasExtras = EXTRAS_DEFAULT;
  }
  isLoaded = true;
  popularSelectAlertas();
  atualizarStatusSincronizacao(`Catálogo local ativo (${memorias.length} Google Docs) — Gateway offline`, 'local');
  filtrarMemorias();
  if (!silencioso && window.OlymposApp) {
    window.OlymposApp.showToast('Visualização baseada no catálogo local das memórias Google Docs.');
  }
}

function carregarMemorias(silencioso?: boolean): void {
  if (!isLoaded && window.OLYMPOS_MEMORIAS_CATALOGO) {
    memorias = window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas();
    personasExtras = window.OLYMPOS_MEMORIAS_CATALOGO.listarExtras();
    isLoaded = true;
    popularSelectAlertas();
    filtrarMemorias();
  }

  atualizarStatusSincronizacao('Carregando memórias (SSOT Supabase)...', 'syncing');

  const tentarOverviewFallback = () => {
    window.OlymposApi.chamar(
      'overview_get',
      {},
      (res: any) => {
        const data = res && res.data ? res.data : res;
        if (!aplicarRespostaRemota(data, silencioso)) aplicarFallbackOffline(silencioso);
      },
      () => aplicarFallbackOffline(silencioso)
    );
  };

  const tentarGasMemoriasFallback = () => {
    if (window.OlymposApi && typeof window.OlymposApi.listarMemorias === 'function') {
      window.OlymposApi.listarMemorias(
        (res: any) => {
          const data = res && res.data ? res.data : res;
          if (!aplicarRespostaRemota(data, silencioso)) tentarOverviewFallback();
        },
        () => tentarOverviewFallback()
      );
    } else {
      tentarOverviewFallback();
    }
  };

  const supa = window.OlymposSupabase;
  if (supa && typeof supa.isConfigured === 'function' && supa.isConfigured() && typeof supa.listarMemoriasSupabase === 'function') {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    supa
      .listarMemoriasSupabase()
      .then((rows: Array<Record<string, any>>) => {
        if (Array.isArray(rows) && rows.length > 0 && rows.some((r) => String(r.conteudo_md || r.conteudoCompleto || '').trim().length > 0)) {
          const mapped = rows.map((r) => ({
            slug: r.slug,
            deus: r.nome || r.slug,
            nome: r.nome || r.slug,
            arquivo: r.arquivo,
            camada: r.camada || '',
            dominio: r.dominio || '',
            perfilRbac: r.perfil_rbac || 'ADMIN_GABINETE',
            id: r.google_doc_id || '',
            driveId: r.google_doc_id || '',
            url: r.google_doc_url || '',
            conteudoCompleto: r.conteudo_md || '',
            totalLinhas: Number(r.total_linhas || 0),
            versao: Number(r.versao || 1),
            statusSync: r.status_sync || 'SINCRONIZADO',
            ultimaOrigem: r.ultima_origem || 'supabase',
            atualizadoEm: r.atualizado_em || '',
            formato: 'GOOGLE_DOCS'
          }));
          if (aplicarRespostaRemota({ memorias: mapped }, true)) {
            const elapsed = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
            atualizarStatusSincronizacao(`SSOT Supabase ativo (${memorias.length} memórias · ${elapsed}ms) + Mirror Google Docs`, 'online');
            if (!silencioso && window.OlymposApp) {
              window.OlymposApp.showToast(`${memorias.length} memórias sincronizadas do Supabase (${elapsed}ms)!`);
            }
            return;
          }
        }
        tentarGasMemoriasFallback();
      })
      .catch(() => tentarGasMemoriasFallback());
    return;
  }

  tentarGasMemoriasFallback();
}

function montarListaCompleta(): Array<Record<string, any>> {
  const lista: Array<Record<string, any>> = [];

  memorias.forEach((m) => {
    const idDoc = String(m.id || m.driveId || '');
    lista.push({
      isHostRouted: false,
      slug: m.slug || '',
      nome: m.deus || m.nome,
      arquivo: m.arquivo,
      id: idDoc,
      driveId: idDoc,
      formato: m.formato || 'GOOGLE_DOCS',
      camada: m.camada || '',
      perfilRbac: m.perfilRbac || 'ADMIN_GABINETE',
      dominio: m.dominio || '',
      icone: m.icone || m.slug || m.deus,
      linhas: m.totalLinhas !== undefined ? m.totalLinhas : m.linhas || 0,
      atualizadoEm: m.atualizadoEm || '',
      alertas: m.alertasRecentes || [],
      url: docsUrlFromId(idDoc, m.url),
      statusSync: m.statusSync || '',
      edicaoPendente: Boolean(m.edicaoPendente),
      rawMemoria: m
    });
  });

  const listaExtras = personasExtras && personasExtras.length ? personasExtras : EXTRAS_DEFAULT;
  listaExtras.forEach((ex) => {
    const arqHost =
      ex.arquivoAnfitriao ||
      `_memoria_${String(ex.anfitriao || 'hestia').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()}.md`;
    const hostMem = memorias.find((m) => m.arquivo === arqHost);
    const idHost = ex.idAnfitriao || (hostMem && hostMem.id) || '';
    lista.push({
      isHostRouted: true,
      nome: ex.nome,
      anfitriao: ex.anfitriao,
      arquivo: arqHost,
      idAnfitriao: idHost,
      urlAnfitriao: ex.urlAnfitriao || docsUrlFromId(idHost),
      camada: ex.camada || '',
      perfilRbac: 'ANFITRIAS',
      dominio: ex.dominio || '',
      icone: ex.icone || ex.nome
    });
  });

  return lista;
}

function montarListaCompleta17(): Array<Record<string, any>> {
  return montarListaCompleta();
}

function renderizarGrade(lista: Array<Record<string, any>>): void {
  const grid = document.getElementById('memoriasGrid');
  if (!grid) return;

  grid.replaceChildren();
  if (lista.length === 0) {
    grid.innerHTML = '<div class="output-panel">Nenhuma persona ou memória encontrada para o filtro informado.</div>';
    return;
  }

  const session = window.OlymposApp.getSession();
  const podeEditar =
    typeof window.OlymposApp.podeEditarMemorias === 'function'
      ? window.OlymposApp.podeEditarMemorias(session)
      : !session || !session.perfil
        ? false
        : session.perfil.podeEditarMemorias !== false;

  lista.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'memoria-card';
    const iconSvg = window.OlymposIcons ? window.OlymposIcons.get(item.icone) : '';

    if (!item.isHostRouted) {
      const pct = Math.min(100, Math.round((Number(item.linhas || 0) / 60) * 100));
      const alertaPreview =
        item.alertas && item.alertas.length > 0
          ? item.alertas.slice(0, 2).map((a: unknown) => window.OlymposApp.escapeHtml(String(a).replace(/^-\s*/, ''))).join('<br />')
          : 'Sem alertas pendentes na seção 2 deste documento.';

      card.innerHTML =
        '<div>' +
          '<div class="memoria-header">' +
            `<div class="persona-emblem" aria-hidden="true">${iconSvg}</div>` +
            '<div class="memoria-title-wrap">' +
              `<div class="memoria-name">${window.OlymposApp.escapeHtml(item.nome)}</div>` +
              `<div class="memoria-domain">${window.OlymposApp.escapeHtml(item.dominio)}</div>` +
            '</div>' +
            '<div class="memoria-badges-col">' +
              '<span class="pill-badge pill-docs">Google Docs</span>' +
              `<span class="pill-badge pill-gold">${window.OlymposApp.escapeHtml(String(item.arquivo || '').replace(/^_memoria_/i, 'Memória de ').replace(/\.md$/i, '').replace(/_/g, ' '))}</span>` +
              (item.statusSync === 'PENDENTE_DOC'
                ? '<span class="pill-badge pill-gray">Sync pendente</span>'
                : item.statusSync === 'ERRO_SYNC'
                  ? '<span class="pill-badge pill-red">Erro Sync</span>'
                  : item.statusSync === 'SINCRONIZADO'
                    ? '<span class="pill-badge pill-green">SSOT OK</span>'
                    : '') +
              (item.edicaoPendente ? '<span class="pill-badge pill-red">Local pendente</span>' : '') +
            '</div>' +
          '</div>' +
          `<div class="memoria-alerts-preview" style="margin-top:12px;">${alertaPreview}</div>` +
        '</div>' +
        '<div>' +
          '<div class="memoria-meter-info">' +
            '<span>Ocupação Canônica (Doc)</span>' +
            `<span class="${item.linhas > 52 ? 'meter-warning' : ''}">${item.linhas} / 60 linhas</span>` +
          '</div>' +
          '<div class="meter-track" style="margin-bottom:14px;">' +
            `<div class="meter-bar ${item.linhas > 52 ? 'meter-danger' : ''}" style="width:${pct}%;"></div>` +
          '</div>' +
          '<div class="memoria-actions">' +
            `<button type="button" class="btn btn-secondary btn-sm btn-edit-md">${podeEditar ? 'Editar Doc' : 'Visualizar Doc'}</button>` +
            '<button type="button" class="btn btn-ghost btn-sm btn-copy-md">Copiar Contexto</button>' +
            (item.url
              ? `<a href="${window.OlymposApp.escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="folder-chip" style="margin-left:auto;">Google Docs ↗</a>`
              : '') +
          '</div>' +
        '</div>';

      card.querySelector('.btn-edit-md')?.addEventListener('click', () => abrirEditor(String(item.id || item.arquivo)));
      card.querySelector('.btn-copy-md')?.addEventListener('click', () => copiarPersona(String(item.nome)));
    } else {
      card.innerHTML =
        '<div>' +
          '<div class="memoria-header">' +
            `<div class="persona-emblem is-host-routed" aria-hidden="true">${iconSvg}</div>` +
            '<div class="memoria-title-wrap">' +
              `<div class="memoria-name">${window.OlymposApp.escapeHtml(item.nome)}</div>` +
              `<div class="memoria-domain">${window.OlymposApp.escapeHtml(item.dominio)}</div>` +
            '</div>' +
            `<span class="pill-badge pill-blue">Via ${window.OlymposApp.escapeHtml(item.anfitriao)}</span>` +
          '</div>' +
          '<div class="memoria-alerts-preview" style="margin-top:12px;">' +
            `Persona auxiliar roteada (prevenção de fragmentação): registra despachos no Google Docs de <strong>${window.OlymposApp.escapeHtml(item.anfitriao)}</strong> (<code>${window.OlymposApp.escapeHtml(item.arquivo)}</code>).` +
          '</div>' +
        '</div>' +
        '<div class="memoria-actions">' +
          `<button type="button" class="btn btn-secondary btn-sm btn-open-host">Inspecionar Memória de ${window.OlymposApp.escapeHtml(item.anfitriao)}</button>` +
          (item.urlAnfitriao
            ? `<a href="${window.OlymposApp.escapeHtml(item.urlAnfitriao)}" target="_blank" rel="noopener noreferrer" class="folder-chip" style="margin-left:auto;">Doc Anfitrião ↗</a>`
            : '') +
        '</div>';

      card.querySelector('.btn-open-host')?.addEventListener('click', () => abrirEditor(String(item.idAnfitriao || item.arquivo)));
    }

    grid.appendChild(card);
  });
}

function filtrarMemorias(): void {
  const input = document.getElementById('memoriaSearchInput') as HTMLInputElement | null;
  const termo = input ? input.value.toLowerCase().trim() : '';
  const todas = montarListaCompleta();

  const filtradasPorCategoria = todas.filter((item) => {
    if (!activeCategoryFilter || activeCategoryFilter === 'TODAS') return true;
    if (activeCategoryFilter === 'GOOGLE_DOCS') return !item.isHostRouted;
    if (activeCategoryFilter === 'ANFITRIAS') return Boolean(item.isHostRouted);
    return !item.isHostRouted && String(item.perfilRbac || '').toUpperCase() === activeCategoryFilter;
  });

  if (!termo) {
    renderizarGrade(filtradasPorCategoria);
    return;
  }

  renderizarGrade(
    filtradasPorCategoria.filter(
      (item) =>
        String(item.nome || '').toLowerCase().includes(termo) ||
        String(item.dominio || '').toLowerCase().includes(termo) ||
        Boolean(item.arquivo && String(item.arquivo).toLowerCase().includes(termo)) ||
        Boolean(item.id && String(item.id).toLowerCase().includes(termo)) ||
        Boolean(item.anfitriao && String(item.anfitriao).toLowerCase().includes(termo))
    )
  );
}

function handleEnviarAlertaRapido(): void {
  const arq = (document.getElementById('quickAlertTargetSelect') as HTMLSelectElement | null)?.value || '';
  const msgEl = document.getElementById('quickAlertMessageInput') as HTMLInputElement | HTMLTextAreaElement | null;
  const msg = msgEl ? msgEl.value.trim() : '';

  if (!msg) {
    window.OlymposApp.showToast('Digite o recado para o Correio do Olimpo.', true);
    return;
  }

  const onSuccess = (res: any) => {
    if (res && res.ok !== false && res.status !== 'ERRO_NAO_ENCONTRADO') {
      window.OlymposApp.showToast(`Recado gravado no documento Google Docs (${arq})!`);
      if (msgEl) msgEl.value = '';
      carregarMemorias(true);
    } else {
      window.OlymposApp.showToast((res && res.mensagem) || 'Falha ao gravar recado.', true);
    }
  };
  const onError = (err: any) => {
    window.OlymposApp.showToast(`Erro ao gravar recado: ${(err && err.message) || 'falha de rede'}`, true);
  };

  if (window.OlymposApi && typeof window.OlymposApi.registrarRecadoMemoria === 'function') {
    window.OlymposApi.registrarRecadoMemoria(arq, msg, onSuccess, onError);
  } else {
    window.OlymposApi.chamar('registrar_recado_md', { arquivo_md: arq, linha: msg }, onSuccess, onError);
  }
}

function abrirEditor(identificador: string): void {
  let found = memorias.find((m) => m.id === identificador || m.arquivo === identificador || m.slug === identificador);
  if (!found && window.OLYMPOS_MEMORIAS_CATALOGO) {
    found = window.OLYMPOS_MEMORIAS_CATALOGO.obterPorId(identificador) || window.OLYMPOS_MEMORIAS_CATALOGO.obterPorArquivo(identificador);
  }
  if (!found) {
    found = {
      deus: identificador,
      nome: identificador,
      arquivo: identificador,
      formato: 'GOOGLE_DOCS',
      conteudoCompleto: `# ${identificador}\n`
    };
  }
  if (!found.conteudoCompleto && window.OLYMPOS_MEMORIAS_CATALOGO) {
    const cat = window.OLYMPOS_MEMORIAS_CATALOGO.obterPorArquivo(found.arquivo || identificador);
    if (cat && cat.conteudoCompleto) {
      found = Object.assign({}, cat, found, { conteudoCompleto: cat.conteudoCompleto });
    }
  }
  window.OlymposApp.abrirModalMemoria(found);
}

function copiarPersona(nomeDeus: string): void {
  let found = memorias.find((m) => m.deus === nomeDeus || m.nome === nomeDeus);
  if (!found && window.OLYMPOS_MEMORIAS_CATALOGO) {
    found = window.OLYMPOS_MEMORIAS_CATALOGO.obterPorNome(nomeDeus);
  }
  if (!found) return;
  const nome = found.deus || found.nome;
  const docUrl = docsUrlFromId(found.id || found.driveId, found.url);
  const ctx =
    `### Persona: ${nome} (${found.arquivo})\n` +
    (found.id ? `Google Docs ID: ${found.id}\nLink Oficial: ${docUrl}\n` : '') +
    `Domínio: ${found.dominio || ''}\n` +
    `Conteúdo Operacional:\n${found.conteudoCompleto || ''}\n`;
  window.OlymposApp.copiarTexto(ctx, `Contexto de ${nome}`);
}

function copiarContextoCompletoGemini(): void {
  let ctx = '# Contexto Consolidado das 22 Memórias Google Docs (Hub Olympos SMEB 2026)\n\n';
  const lista: Array<Record<string, any>> =
    memorias && memorias.length
      ? memorias
      : window.OLYMPOS_MEMORIAS_CATALOGO
        ? window.OLYMPOS_MEMORIAS_CATALOGO.listarTodas()
        : [];
  lista.forEach((m) => {
    const docUrl = docsUrlFromId(m.id || m.driveId, m.url);
    ctx += `## ${m.deus || m.nome} (${m.arquivo})\n`;
    ctx += `Domínio: ${m.dominio || ''} | Formato: Google Docs | Linhas: ${m.totalLinhas || (m.conteudoCompleto ? String(m.conteudoCompleto).split('\n').length : 0)}/60\n`;
    if (docUrl) ctx += `Google Docs: ${docUrl}\n`;
    if (m.conteudoCompleto) ctx += `${m.conteudoCompleto}\n\n`;
  });
  window.OlymposApp.copiarTexto(ctx, 'Contexto consolidado das 22 memórias Google Docs');
}

export const personasView = {
  init,
  abrirEditor,
  copiarPersona,
  recarregar: carregarMemorias,
  montarListaCompleta,
  montarListaCompleta17
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.personas = personasView;
}

export default personasView;
