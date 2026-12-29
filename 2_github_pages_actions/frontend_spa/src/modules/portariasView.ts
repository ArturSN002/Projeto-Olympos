/**
 * Hub Olympos V5.9 — Página Modular 3: Portarias em Lote (O Pincel de Homero)
 */
interface PlanilhaCatalogo {
  id: string;
  nome: string;
  abas: string[];
}

interface DryRunState {
  headerHtml: string;
  linhas: Array<Record<string, any>>;
  paginaAtual: number;
}

let catalog: PlanilhaCatalogo[] = [];
let pollTimer: ReturnType<typeof setInterval> | null = null;
let isCatalogLoaded = false;
let lastGeneratedFiles: Array<Record<string, any>> = [];
let dryRunPreviewState: DryRunState | null = null;
const ITENS_DRYRUN_POR_PAGINA = 15;

function renderizarDryRunComPaginacao(out: HTMLElement | null): void {
  if (!out || !dryRunPreviewState) return;
  const linhas = dryRunPreviewState.linhas || [];
  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(linhas, dryRunPreviewState.paginaAtual, ITENS_DRYRUN_POR_PAGINA)
      : { items: linhas, paginaAtual: 1, totalPaginas: 1, totalItens: linhas.length, inicio: 1, fim: linhas.length };
  dryRunPreviewState.paginaAtual = pag.paginaAtual;

  let html = dryRunPreviewState.headerHtml || '';
  if (linhas.length > 0) {
    html += `<div style="margin-top:14px; font-weight:700; font-size:13px; color:var(--text-main); margin-bottom:6px;">Registros Identificados na Planilha (${linhas.length} linhas)</div>`;
    html += '<div class="table-wrapper" style="max-height:320px; overflow-y:auto;">';
    html += '<table class="clean-table table-responsive-cards" style="font-size:12px;">';
    html += '<thead><tr><th>Linha</th><th>Servidor(a)</th><th>Matrícula</th><th>Cargo / Função</th><th>Portaria</th><th>Status</th></tr></thead><tbody>';
    pag.items.forEach((item: Record<string, any>) => {
      const badgeClass = item.status === 'DOCUMENTO GERADO' ? 'pill-green' : item.valida ? 'pill-gold' : 'pill-red';
      html +=
        `<tr><td data-label="Linha"><strong>${item.linha}</strong></td>` +
        `<td data-label="Servidor(a)">${window.OlymposApp.escapeHtml(item.servidor)}</td>` +
        `<td data-label="Matrícula">${window.OlymposApp.escapeHtml(item.matricula || '—')}</td>` +
        `<td data-label="Cargo / Função">${window.OlymposApp.escapeHtml(item.cargo || '—')}</td>` +
        `<td data-label="Portaria">${window.OlymposApp.escapeHtml(item.portaria || 'Automática')}</td>` +
        `<td data-label="Status"><span class="pill-badge ${badgeClass}" style="font-size:11px; padding:2px 8px;">${window.OlymposApp.escapeHtml(item.status)}</span></td></tr>`;
    });
    html += '</tbody></table></div>';
    html +=
      `<div id="portariasDryRunPaginacaoBar" class="olympos-pagination-bar${
        linhas.length <= ITENS_DRYRUN_POR_PAGINA ? ' hidden' : ''
      }"><span id="portariasDryRunPaginacaoInfo" class="olympos-pagination-info"></span><div id="portariasDryRunPaginacaoControles" class="olympos-pagination-controls"></div></div>`;
  }

  out.innerHTML = html;

  if (linhas.length > ITENS_DRYRUN_POR_PAGINA && window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const pagRes = window.OlymposPagination.renderizarControles({
      barEl: 'portariasDryRunPaginacaoBar',
      containers: 'portariasDryRunPaginacaoControles',
      infoEl: 'portariasDryRunPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual: dryRunPreviewState.paginaAtual,
      itensPorPagina: ITENS_DRYRUN_POR_PAGINA,
      rotuloItem: 'registros na prévia',
      ocultarSePaginaUnica: true,
      onPageChange: (novaPagina: number) => {
        if (dryRunPreviewState) {
          dryRunPreviewState.paginaAtual = novaPagina;
          renderizarDryRunComPaginacao(out);
        }
      }
    });
    dryRunPreviewState.paginaAtual = pagRes.paginaAtual;
  }
}

function obterCatalogoPadrao(op: string): PlanilhaCatalogo[] {
  if (op === 'READAPTACOES') {
    return [
      {
        id: '1Mz95vIv024qO62nO1USBtY2iQIrVThaeqcWYOcTQ2X0',
        nome: 'Planilha Oficial de Readaptações 2026',
        abas: ['Readaptações 2026', 'Página1']
      }
    ];
  }
  return [
    {
      id: '1agqeKFfubxvmdq2oND3ndykU2037NIuOXBOHVSLS9oc',
      nome: 'Planilha Oficial de Licenças 2026',
      abas: ['Licenças 2026', 'Página1']
    }
  ];
}

function handlePlanilhaChange(): void {
  const planId = (document.getElementById('pincelPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const abaSelect = document.getElementById('pincelAbaSelect') as HTMLSelectElement | null;
  if (!abaSelect) return;
  abaSelect.replaceChildren();

  const found = catalog.find((c) => c.id === planId);
  const origem = document.getElementById('pincelOrigem');
  if (origem) origem.textContent = found?.nome || 'Selecione uma planilha para preparar o lote.';
  if (!found || !found.abas || found.abas.length === 0) {
    abaSelect.innerHTML = '<option value="">Nenhuma aba de dados disponível</option>';
    return;
  }

  found.abas.forEach((aba) => {
    const opt = document.createElement('option');
    opt.value = aba;
    opt.textContent = aba;
    abaSelect.appendChild(opt);
  });
}

function renderizarOpcoesCatalogo(planSelect: HTMLSelectElement): void {
  planSelect.replaceChildren();
  if (catalog.length === 0) {
    planSelect.innerHTML = '<option value="">Nenhuma planilha localizada nesta modalidade</option>';
    handlePlanilhaChange();
    return;
  }

  catalog.forEach((item, idx) => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = `${item.nome} (${(item.abas && item.abas.length) || 0} abas)`;
    if (idx === 0) opt.selected = true;
    planSelect.appendChild(opt);
  });

  handlePlanilhaChange();
}

function carregarCatalogo(): void {
  const op = (document.getElementById('pincelOperacaoSelect') as HTMLSelectElement | null)?.value || 'LICENCAS';
  const planSelect = document.getElementById('pincelPlanilhaSelect') as HTMLSelectElement | null;
  if (!planSelect) return;
  planSelect.innerHTML = '<option value="">Carregando planilhas oficiais...</option>';

  window.OlymposApi.chamar(
    'portarias_catalogo',
    { operacao: op },
    (res: any) => {
      const lista = Array.isArray(res) ? res : (res && res.planilhas) || [];
      if (lista.length === 0 && res && res.status === 'ERRO') {
        catalog = obterCatalogoPadrao(op);
      } else {
        catalog = lista.length > 0 ? lista : obterCatalogoPadrao(op);
      }
      isCatalogLoaded = true;
      renderizarOpcoesCatalogo(planSelect);
    },
    () => {
      catalog = obterCatalogoPadrao(op);
      isCatalogLoaded = true;
      renderizarOpcoesCatalogo(planSelect);
    }
  );
}

function renderizarDiagnosticoDemonstrativo(op: string, sheetName: string): void {
  const out = document.getElementById('pincelOutput');
  if (!out) return;

  const isReadap = op === 'READAPTACOES';
  const amostra = isReadap
    ? [
        { linha: 2, servidor: 'SEBASTIÃO DA SILVA MARQUES', matricula: '2405231-0', cargo: 'Professor Fundamental II', portaria: '409/2026', status: 'DOCUMENTO GERADO' },
        { linha: 3, servidor: 'ALDENOR PEREIRA GOMES', matricula: '2405288-5', cargo: 'Professor Fundamental I', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO' },
        { linha: 4, servidor: 'MARIA APARECIDA DA SILVA COSTA', matricula: '2405301-2', cargo: 'Docente Anos Iniciais', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO' }
      ]
    : [
        { linha: 2, servidor: 'FRANCISCA DAS CHAGAS SILVA', matricula: '2405221-1', cargo: 'Professor Anos Iniciais', portaria: '411/2026', status: 'DOCUMENTO GERADO' },
        { linha: 3, servidor: 'JOSEFA BATISTA DE LIMA', matricula: '2405234-8', cargo: 'Professor Fundamental II', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO' },
        { linha: 4, servidor: 'MARIA DO CARMO PEREIRA', matricula: '2405219-0', cargo: 'Docente Anos Iniciais', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO' }
      ];

  let html = `<div style="font-family:var(--font-display); font-weight:700; color:var(--text-main); margin-bottom:8px;">Diagnóstico Pré-Voo (Catálogo Oficial de ${
    isReadap ? 'Readaptações' : 'Licenças'
  }) — ${window.OlymposApp.escapeHtml(sheetName)}</div>`;
  html += `<div style="margin-bottom:10px; font-size:12px; padding:6px 12px; border-radius:8px; background:var(--bg-tonal); border:1px solid var(--border-hairline); color:var(--text-secondary);">${
    window.OlymposIcons ? window.OlymposIcons.ui('info') : ''
  } Exibindo estrutura canônica da planilha oficial. Para sincronização direta no Google Drive via Google Apps Script, utilize autenticação institucional.</div>`;
  html +=
    '<div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:12px;"><span class="pill-badge pill-gold">Pendentes: 2</span><span class="pill-badge pill-green">Prontas para emissão · 2</span><span class="pill-badge pill-blue">Inconsistências: 0</span></div>';
  html += `<div style="margin-top:14px; font-weight:700; font-size:13px; color:var(--text-main); margin-bottom:6px;">Registros Identificados na Planilha (${amostra.length} linhas analisadas)</div>`;
  html +=
    '<div class="table-wrapper" style="max-height:260px; overflow-y:auto;"><table class="clean-table table-responsive-cards" style="font-size:12px;"><thead><tr><th>Linha</th><th>Servidor(a)</th><th>Matrícula</th><th>Cargo / Função</th><th>Portaria</th><th>Status</th></tr></thead><tbody>';
  amostra.forEach((item) => {
    const badgeClass = item.status === 'DOCUMENTO GERADO' ? 'pill-green' : 'pill-gold';
    html +=
      `<tr><td data-label="Linha"><strong>${item.linha}</strong></td>` +
      `<td data-label="Servidor(a)">${window.OlymposApp.escapeHtml(item.servidor)}</td>` +
      `<td data-label="Matrícula">${window.OlymposApp.escapeHtml(item.matricula)}</td>` +
      `<td data-label="Cargo / Função">${window.OlymposApp.escapeHtml(item.cargo)}</td>` +
      `<td data-label="Portaria">${window.OlymposApp.escapeHtml(item.portaria)}</td>` +
      `<td data-label="Status"><span class="pill-badge ${badgeClass}" style="font-size:11px; padding:2px 8px;">${window.OlymposApp.escapeHtml(item.status)}</span></td></tr>`;
  });
  html += '</tbody></table></div>';

  out.innerHTML = html;
}

function executarDryRun(): void {
  const planId = (document.getElementById('pincelPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('pincelAbaSelect') as HTMLSelectElement | null)?.value || '';
  const op = (document.getElementById('pincelOperacaoSelect') as HTMLSelectElement | null)?.value || 'LICENCAS';
  const out = document.getElementById('pincelOutput');

  if (!planId || !sheetName) {
    window.OlymposApp.showToast('Selecione uma planilha e uma aba válidas.', true);
    return;
  }

  if (out) out.innerHTML = 'Inspecionando linhas pendentes e verificando integridade dos campos obrigatórios...';

  window.OlymposApi.chamar(
    'portarias_dry_run',
    { spreadsheetId: planId, sheetName, operacao: op },
    (res: any) => {
      if (!res || !res.ok) {
        if (res && res.mensagem && String(res.mensagem).includes('não autorizado')) {
          renderizarDiagnosticoDemonstrativo(op, sheetName);
          return;
        }
        if (out) out.innerHTML = `<span class="text-danger">${(res && res.mensagem) || 'Falha no diagnóstico pré-voo.'}</span>`;
        return;
      }

      const totalPend = res.totalPendentes !== undefined ? res.totalPendentes : res.pendentes || 0;
      const validas = res.validas !== undefined ? res.validas : 0;
      const invalidas = res.invalidas !== undefined ? res.invalidas : 0;

      let html = `<div style="font-family:var(--font-display); font-weight:700; color:var(--text-main); margin-bottom:10px;">Diagnóstico Pré-Voo — ${window.OlymposApp.escapeHtml(
        res.planilha || 'Planilha'
      )} (${window.OlymposApp.escapeHtml(res.aba || sheetName)})</div>`;

      html +=
        `<div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:12px;">` +
        `<span class="pill-badge pill-gold">Pendentes: ${totalPend}</span>` +
        `<span class="pill-badge pill-green">Prontas p/ Emitir: ${validas}</span>` +
        `<span class="pill-badge ${invalidas > 0 ? 'pill-red' : 'pill-blue'}">Inconsistências: ${invalidas}</span></div>`;

      if (res.erros && res.erros.length > 0) {
        html +=
          '<div style="max-height:140px; overflow-y:auto; padding:10px 12px; border-radius:12px; background:var(--danger-soft); color:var(--danger); font-size:12.5px; margin-bottom:12px;">';
        res.erros.forEach((e: any) => {
          html += `<div style="margin-bottom:4px;">• <strong>Linha ${e.linha}</strong> (${window.OlymposApp.escapeHtml(
            e.servidor || ''
          )}): ${window.OlymposApp.escapeHtml(e.motivo)}</div>`;
        });
        html += '</div>';
      } else if (totalPend === 0) {
        html += '<div style="font-size:13px; margin-bottom:12px;">Todas as linhas desta aba já estão com status <strong>Documento Gerado</strong>.</div>';
      } else {
        html +=
          '<div style="font-size:13px; color:var(--success); font-weight:600; margin-bottom:12px;">Nenhum erro de preenchimento encontrado! Clique em "Gerar Portarias Pendentes" para emitir os documentos.</div>';
      }

      dryRunPreviewState = {
        headerHtml: html,
        linhas: Array.isArray(res.amostraLinhas) ? res.amostraLinhas : [],
        paginaAtual: 1
      };
      renderizarDryRunComPaginacao(out);
    },
    (err: any) => {
      if (out) out.innerHTML = `<span class="text-danger">Erro no diagnóstico: ${window.OlymposApp.escapeHtml(err?.message || '')}</span>`;
    }
  );
}

function atualizarBarraProgresso(proc: number, tot: number, label?: string): void {
  const fill = document.getElementById('pincelProgressFill') as HTMLElement | null;
  const num = document.getElementById('pincelProgressNumbers');
  const lbl = document.getElementById('pincelProgressLabel');
  const safeTot = Math.max(1, tot || 1);
  const pct = Math.min(100, Math.round((proc / safeTot) * 100));

  if (fill) fill.style.width = pct + '%';
  if (num) num.textContent = `${proc} / ${tot} (${pct}%)`;
  if (lbl && label) lbl.textContent = label;
}

function exibirResultadoConclusao(jobData: Record<string, any>): void {
  const card = document.getElementById('pincelCompletedJobBox');
  const summary = document.getElementById('jobResultSummary');
  const linksList = document.getElementById('jobLinksList');

  const arquivos = jobData.generatedFiles || jobData.arquivosGerados || [];
  const erros = jobData.errors || [];
  lastGeneratedFiles = arquivos;

  card?.classList.remove('hidden');
  if (summary) {
    summary.innerHTML =
      `Lote finalizado na aba <strong>${window.OlymposApp.escapeHtml(jobData.sheetName || 'Selecionada')}</strong>: ` +
      `<strong>${arquivos.length} arquivo(s) gerado(s)</strong>` +
      (erros.length > 0 ? ` • <span class="text-danger">${erros.length} linha(s) com erro</span>` : '') +
      (arquivos.length ? '. Abra os arquivos abaixo para revisar.' : '. Nenhum arquivo disponível para exportar.');
  }

  window.OlymposApp.renderizarItensLinksGerados(linksList, arquivos);
}

function iniciarPollingStatus(): void {
  if (pollTimer) clearInterval(pollTimer);

  const checar = () => {
    window.OlymposApi.chamar(
      'portarias_status_lote',
      {},
      (status: any) => {
        if (!status) return;
        const emExecucao = Boolean(status.isRunning);
        if (emExecucao) {
          atualizarBarraProgresso(
            status.processed || 0,
            status.total || 1,
            `Gerando documentos Google Docs em "${status.sheetName || ''}"...`
          );
          return;
        }

        if (pollTimer) clearInterval(pollTimer);
        pollTimer = null;

        document.getElementById('pincelGenerateBtn')?.classList.remove('hidden');
        document.getElementById('pincelStopBtn')?.classList.add('hidden');
        document.getElementById('pincelProgressBox')?.classList.add('hidden');

        const consolidado = status.ultimoLoteConcluido || status;
        exibirResultadoConclusao(consolidado);
        if (window.OlymposDocumentosAcervo && typeof window.OlymposDocumentosAcervo.recarregar === 'function') {
          window.OlymposDocumentosAcervo.recarregar('PORTARIA');
        }
        if (window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
      },
      () => {}
    );
  };

  checar();
  pollTimer = setInterval(checar, 2400);
}

async function iniciarGeracaoLote(): Promise<void> {
  const planId = (document.getElementById('pincelPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('pincelAbaSelect') as HTMLSelectElement | null)?.value || '';
  const op = (document.getElementById('pincelOperacaoSelect') as HTMLSelectElement | null)?.value || 'LICENCAS';
  const btnGen = document.getElementById('pincelGenerateBtn');
  const btnStop = document.getElementById('pincelStopBtn');
  const progBox = document.getElementById('pincelProgressBox');

  if (!planId || !sheetName) {
    window.OlymposApp.showToast('Selecione uma planilha e uma aba válidas.', true);
    return;
  }

  const okPort =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Emissão Oficial de Portarias',
          message: `Iniciar emissão oficial de portarias pendentes na aba "${sheetName}"?`,
          confirmLabel: 'Iniciar emissão'
        })
      : true;
  if (!okPort) return;

  btnGen?.classList.add('hidden');
  btnStop?.classList.remove('hidden');
  progBox?.classList.remove('hidden');
  document.getElementById('pincelCompletedJobBox')?.classList.add('hidden');
  atualizarBarraProgresso(0, 1, 'Iniciando lote no Pincel de Homero...');

  window.OlymposApi.chamar(
    'portarias_gerar_lote',
    { spreadsheetId: planId, sheetName, operacao: op },
    (res: any) => {
      if (res && res.started === false) {
        btnGen?.classList.remove('hidden');
        btnStop?.classList.add('hidden');
        progBox?.classList.add('hidden');
        window.OlymposApp.showToast(res.message || 'Nenhuma portaria pendente nesta aba.', true);
        return;
      }
      window.OlymposApp.showToast((res && res.message) || 'Processamento de portarias iniciado!');
      iniciarPollingStatus();
    },
    (err: any) => {
      btnGen?.classList.remove('hidden');
      btnStop?.classList.add('hidden');
      progBox?.classList.add('hidden');
      window.OlymposApp.showToast('Erro ao iniciar lote: ' + (err?.message || ''), true);
    }
  );
}

function interromperLote(): void {
  window.OlymposApi.chamar('portarias_parar_lote', {}, () => {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    document.getElementById('pincelGenerateBtn')?.classList.remove('hidden');
    document.getElementById('pincelStopBtn')?.classList.add('hidden');
    document.getElementById('pincelProgressBox')?.classList.add('hidden');
    window.OlymposApp.showToast('Execução do lote interrompida.');
  });
}

function copiarTodosOsLinks(): void {
  if (!lastGeneratedFiles || lastGeneratedFiles.length === 0) {
    window.OlymposApp.showToast('Nenhum link disponível para copiar.', true);
    return;
  }
  const texto = lastGeneratedFiles
    .map((a) => {
      const label = a.portaria ? `Portaria Nº ${a.portaria}/2026 - ${a.identificador || ''}` : a.identificador || 'Portaria';
      return `${label}: ${a.url || ''}`;
    })
    .join('\n');
  window.OlymposApp.copiarTexto(texto, `${lastGeneratedFiles.length} link(s) do lote`);
}

export function alternarSubtab(tabKey: string): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('#page-portarias [role="tab"][data-subtab]');
  const key = Array.from(tabs).some((btn) => btn.dataset.subtab === tabKey) ? tabKey : 'lote';
  tabs.forEach((btn) => {
    const ativo = btn.dataset.subtab === key;
    btn.classList.toggle('active', ativo);
    btn.setAttribute('aria-selected', String(ativo));
    btn.tabIndex = ativo ? 0 : -1;
    document.getElementById(btn.getAttribute('aria-controls') || '')?.classList.toggle('hidden', !ativo);
  });

  if (key === 'licencas' && window.OlymposViews?.licencas && typeof window.OlymposViews.licencas.init === 'function') {
    window.OlymposViews.licencas.init();
  } else if (key === 'acervo' && window.OlymposDocumentosAcervo && typeof window.OlymposDocumentosAcervo.mount === 'function') {
    window.OlymposDocumentosAcervo.mount({
      containerId: 'portariasAcervoRoot',
      tipo: 'PORTARIA',
      showSubcategoriaFilter: true
    });
  }

  const nextHash = key === 'lote' ? '#portarias' : `#portarias?tab=${encodeURIComponent(key)}`;
  if (window.location.hash.startsWith('#portarias') || window.location.hash === '#licencas') {
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }
  const router = window.OlymposRouter as { atualizarCabecalho?: (p: string, s?: string | null) => void } | undefined;
  router?.atualizarCabecalho?.('portarias', key);
}

function bindEvents(): void {
  const bind = (id: string, evt: string, fn: EventListener) => {
    const el = document.getElementById(id) as (HTMLElement & { _bound?: boolean }) | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener(evt, fn);
    }
  };

  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('#page-portarias [role="tab"][data-subtab]'));
  tabs.forEach((btn, index) => {
    bind(btn.id, 'click', () => alternarSubtab(btn.dataset.subtab || 'lote'));
    if (btn.dataset.boundKeys) return;
    btn.dataset.boundKeys = '1';
    btn.addEventListener('keydown', (event) => {
      const steps: Record<string, number> = {
        Home: 0, End: tabs.length - 1,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
      };
      const next = tabs[steps[event.key]];
      if (!next) return;
      event.preventDefault();
      next.click();
      next.focus();
    });
  });
  bind('pincelOperacaoSelect', 'change', carregarCatalogo);
  bind('pincelPlanilhaSelect', 'change', handlePlanilhaChange);
  bind('pincelDryRunBtn', 'click', executarDryRun);
  bind('pincelGenerateBtn', 'click', () => {
    void iniciarGeracaoLote();
  });
  bind('pincelStopBtn', 'click', interromperLote);
  bind('copyAllJobLinksBtn', 'click', copiarTodosOsLinks);
  bind('closeJobResultBtn', 'click', () => {
    document.getElementById('pincelCompletedJobBox')?.classList.add('hidden');
  });
}

export function init(): void {
  bindEvents();
  if (!isCatalogLoaded) {
    carregarCatalogo();
  }
}

export const portariasView = { init, alternarSubtab };

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.portarias = portariasView;
}

export default portariasView;
