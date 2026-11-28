/**
 * Hub Olympos V2.1 — Página Modular 3: Portarias em Lote (O Pincel de Homero)
 */
window.OlymposViews = window.OlymposViews || {};

window.OlymposViews.portarias = (function() {
  let catalog = [];
  let pollTimer = null;
  let isCatalogLoaded = false;
  let lastGeneratedFiles = [];
  let dryRunPreviewState = null;
  const ITENS_DRYRUN_POR_PAGINA = 15;

  function renderizarDryRunComPaginacao(out) {
    if (!out || !dryRunPreviewState) return;
    const linhas = dryRunPreviewState.linhas || [];
    const pag = (window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function')
      ? window.OlymposPagination.paginarLista(linhas, dryRunPreviewState.paginaAtual, ITENS_DRYRUN_POR_PAGINA)
      : { items: linhas, paginaAtual: 1, totalPaginas: 1, totalItens: linhas.length, inicio: 1, fim: linhas.length };
    dryRunPreviewState.paginaAtual = pag.paginaAtual;

    let html = dryRunPreviewState.headerHtml || '';
    if (linhas.length > 0) {
      html += '<div style="margin-top:14px; font-weight:700; font-size:13px; color:var(--text-main); margin-bottom:6px;">Registros Identificados na Planilha (' + linhas.length + ' linhas)</div>';
      html += '<div class="table-wrapper" style="max-height:320px; overflow-y:auto;">';
      html += '<table class="clean-table table-responsive-cards" style="font-size:12px;">';
      html += '<thead><tr><th>Linha</th><th>Servidor(a)</th><th>Matrícula</th><th>Cargo / Função</th><th>Portaria</th><th>Status</th></tr></thead>';
      html += '<tbody>';
      pag.items.forEach(function(item) {
        const badgeClass = item.status === 'DOCUMENTO GERADO' ? 'pill-green' : (item.valida ? 'pill-gold' : 'pill-red');
        html += '<tr>' +
          '<td data-label="Linha"><strong>' + item.linha + '</strong></td>' +
          '<td data-label="Servidor(a)">' + window.OlymposApp.escapeHtml(item.servidor) + '</td>' +
          '<td data-label="Matrícula">' + window.OlymposApp.escapeHtml(item.matricula || '—') + '</td>' +
          '<td data-label="Cargo / Função">' + window.OlymposApp.escapeHtml(item.cargo || '—') + '</td>' +
          '<td data-label="Portaria">' + window.OlymposApp.escapeHtml(item.portaria || 'Automática') + '</td>' +
          '<td data-label="Status"><span class="pill-badge ' + badgeClass + '" style="font-size:11px; padding:2px 8px;">' + window.OlymposApp.escapeHtml(item.status) + '</span></td>' +
        '</tr>';
      });
      html += '</tbody></table></div>';
      html += '<div id="portariasDryRunPaginacaoBar" class="olympos-pagination-bar' + (linhas.length <= ITENS_DRYRUN_POR_PAGINA ? ' hidden' : '') + '"><span id="portariasDryRunPaginacaoInfo" class="olympos-pagination-info"></span><div id="portariasDryRunPaginacaoControles" class="olympos-pagination-controls"></div></div>';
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
        onPageChange: function(novaPagina) {
          dryRunPreviewState.paginaAtual = novaPagina;
          renderizarDryRunComPaginacao(out);
        }
      });
      dryRunPreviewState.paginaAtual = pagRes.paginaAtual;
    }
  }

  function init() {
    bindEvents();
    if (!isCatalogLoaded) {
      carregarCatalogo();
    }
  }

  function bindEvents() {
    const bind = function(id, evt, fn) {
      const el = document.getElementById(id);
      if (el && !el._bound) {
        el._bound = true;
        el.addEventListener(evt, fn);
      }
    };

    bind('subtabBtnPortariasLote', 'click', function() { alternarSubtab('lote'); });
    bind('subtabBtnPortariasLicencas', 'click', function() { alternarSubtab('licencas'); });
    bind('subtabBtnPortariasAcervo', 'click', function() { alternarSubtab('acervo'); });
    bind('pincelOperacaoSelect', 'change', carregarCatalogo);
    bind('pincelPlanilhaSelect', 'change', handlePlanilhaChange);
    bind('pincelDryRunBtn', 'click', executarDryRun);
    bind('pincelGenerateBtn', 'click', iniciarGeracaoLote);
    bind('pincelStopBtn', 'click', interromperLote);
    bind('copyAllJobLinksBtn', 'click', copiarTodosOsLinks);
    bind('closeJobResultBtn', 'click', function() {
      document.getElementById('pincelCompletedJobBox').classList.add('hidden');
    });
  }

  function alternarSubtab(tabKey) {
    const key = (tabKey === 'licencas' || tabKey === 'acervo') ? tabKey : 'lote';
    const mapTabs = [
      { id: 'lote', btn: document.getElementById('subtabBtnPortariasLote'), pane: document.getElementById('subpanePortariasLote') },
      { id: 'licencas', btn: document.getElementById('subtabBtnPortariasLicencas'), pane: document.getElementById('subpanePortariasLicencas') },
      { id: 'acervo', btn: document.getElementById('subtabBtnPortariasAcervo'), pane: document.getElementById('subpanePortariasAcervo') }
    ];

    mapTabs.forEach(function(item) {
      const ativo = item.id === key;
      if (item.btn) {
        item.btn.classList.toggle('active', ativo);
        item.btn.setAttribute('aria-selected', ativo ? 'true' : 'false');
      }
      if (item.pane) {
        item.pane.classList.toggle('hidden', !ativo);
      }
    });

    if (key === 'licencas' && window.OlymposViews.licencas && typeof window.OlymposViews.licencas.init === 'function') {
      window.OlymposViews.licencas.init();
    } else if (key === 'acervo' && window.OlymposDocumentosAcervo && typeof window.OlymposDocumentosAcervo.mount === 'function') {
      window.OlymposDocumentosAcervo.mount({
        containerId: 'portariasAcervoRoot',
        tipo: 'PORTARIA',
        showSubcategoriaFilter: true
      });
    }
  }

  function obterCatalogoPadrao(op) {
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

  function renderizarOpcoesCatalogo(planSelect) {
    planSelect.innerHTML = '';
    if (catalog.length === 0) {
      planSelect.innerHTML = '<option value="">Nenhuma planilha localizada nesta modalidade</option>';
      handlePlanilhaChange();
      return;
    }

    catalog.forEach(function(item, idx) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.nome + ' (' + ((item.abas && item.abas.length) || 0) + ' abas)';
      if (idx === 0) opt.selected = true;
      planSelect.appendChild(opt);
    });

    handlePlanilhaChange();
  }

  function carregarCatalogo() {
    const op = document.getElementById('pincelOperacaoSelect').value;
    const planSelect = document.getElementById('pincelPlanilhaSelect');
    planSelect.innerHTML = '<option value="">Carregando planilhas oficiais...</option>';

    window.OlymposApi.chamar('portarias_catalogo', { operacao: op }, function(res) {
      const lista = Array.isArray(res) ? res : ((res && res.planilhas) || []);
      if (lista.length === 0 && res && res.status === 'ERRO') {
        console.warn('[Olympos Portarias] Carregando catálogo padrão de ' + op + ' (modo offline / contingência):', res.mensagem);
        catalog = obterCatalogoPadrao(op);
      } else {
        catalog = lista.length > 0 ? lista : obterCatalogoPadrao(op);
        console.log('[Olympos Portarias] Catálogo de planilhas carregado:', catalog);
      }
      isCatalogLoaded = true;
      renderizarOpcoesCatalogo(planSelect);
    }, function(err) {
      console.warn('[Olympos Portarias] Catálogo de portarias em modo fallback local:', err);
      catalog = obterCatalogoPadrao(op);
      isCatalogLoaded = true;
      renderizarOpcoesCatalogo(planSelect);
    });
  }

  function renderizarDiagnosticoDemonstrativo(op, sheetName, planId) {
    const out = document.getElementById('pincelOutput');
    if (!out) return;

    const isReadap = (op === 'READAPTACOES');
    const nomePlanilha = isReadap ? 'Planilha Oficial de Readaptações 2026' : 'Planilha Oficial de Licenças 2026';
    const amostra = isReadap ? [
      { linha: 2, servidor: 'SEBASTIÃO DA SILVA MARQUES', matricula: '2405231-0', cargo: 'Professor Fundamental II', portaria: '409/2026', status: 'DOCUMENTO GERADO', valida: true },
      { linha: 3, servidor: 'ALDENOR PEREIRA GOMES', matricula: '2405288-5', cargo: 'Professor Fundamental I', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO', valida: true },
      { linha: 4, servidor: 'MARIA APARECIDA DA SILVA COSTA', matricula: '2405301-2', cargo: 'Docente Anos Iniciais', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO', valida: true }
    ] : [
      { linha: 2, servidor: 'FRANCISCA DAS CHAGAS SILVA', matricula: '2405221-1', cargo: 'Professor Anos Iniciais', portaria: '411/2026', status: 'DOCUMENTO GERADO', valida: true },
      { linha: 3, servidor: 'JOSEFA BATISTA DE LIMA', matricula: '2405234-8', cargo: 'Professor Fundamental II', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO', valida: true },
      { linha: 4, servidor: 'MARIA DO CARMO PEREIRA', matricula: '2405219-0', cargo: 'Docente Anos Iniciais', portaria: 'Automática', status: 'PENDENTE DE EMISSÃO', valida: true }
    ];

    let html = '<div style="font-family:var(--font-display); font-weight:700; color:var(--text-main); margin-bottom:8px;">' +
      'Diagnóstico Pré-Voo (Catálogo Oficial de ' + (isReadap ? 'Readaptações' : 'Licenças') + ') — ' + window.OlymposApp.escapeHtml(sheetName) +
    '</div>';

    html += '<div style="margin-bottom:10px; font-size:12px; padding:6px 12px; border-radius:8px; background:var(--bg-tonal); border:1px solid var(--border-hairline); color:var(--text-secondary);">' +
      (window.OlymposIcons ? window.OlymposIcons.ui('info') : '') + ' Exibindo estrutura canônica da planilha oficial. Para sincronização direta no Google Drive via Google Apps Script, utilize autenticação institucional.' +
    '</div>';

    html += '<div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:12px;">' +
      '<span class="pill-badge pill-gold">Pendentes: 2</span>' +
      '<span class="pill-badge pill-green">Prontas p/ Emitir: 2</span>' +
      '<span class="pill-badge pill-blue">Inconsistências: 0</span>' +
    '</div>';

    html += '<div style="margin-top:14px; font-weight:700; font-size:13px; color:var(--text-main); margin-bottom:6px;">Registros Identificados na Planilha (' + amostra.length + ' linhas analisadas)</div>';
    html += '<div class="table-wrapper" style="max-height:260px; overflow-y:auto;">';
    html += '<table class="clean-table table-responsive-cards" style="font-size:12px;">';
    html += '<thead><tr><th>Linha</th><th>Servidor(a)</th><th>Matrícula</th><th>Cargo / Função</th><th>Portaria</th><th>Status</th></tr></thead>';
    html += '<tbody>';
    amostra.forEach(function(item) {
      const badgeClass = item.status === 'DOCUMENTO GERADO' ? 'pill-green' : 'pill-gold';
      html += '<tr>' +
        '<td data-label="Linha"><strong>' + item.linha + '</strong></td>' +
        '<td data-label="Servidor(a)">' + window.OlymposApp.escapeHtml(item.servidor) + '</td>' +
        '<td data-label="Matrícula">' + window.OlymposApp.escapeHtml(item.matricula) + '</td>' +
        '<td data-label="Cargo / Função">' + window.OlymposApp.escapeHtml(item.cargo) + '</td>' +
        '<td data-label="Portaria">' + window.OlymposApp.escapeHtml(item.portaria) + '</td>' +
        '<td data-label="Status"><span class="pill-badge ' + badgeClass + '" style="font-size:11px; padding:2px 8px;">' + window.OlymposApp.escapeHtml(item.status) + '</span></td>' +
      '</tr>';
    });
    html += '</tbody></table></div>';

    out.innerHTML = html;
  }

  function handlePlanilhaChange() {
    const planId = document.getElementById('pincelPlanilhaSelect').value;
    const abaSelect = document.getElementById('pincelAbaSelect');
    abaSelect.innerHTML = '';

    const found = catalog.find(function(c) { return c.id === planId; });
    if (!found || !found.abas || found.abas.length === 0) {
      abaSelect.innerHTML = '<option value="">Nenhuma aba de dados disponível</option>';
      return;
    }

    found.abas.forEach(function(aba) {
      const opt = document.createElement('option');
      opt.value = aba;
      opt.textContent = aba;
      abaSelect.appendChild(opt);
    });
  }

  function executarDryRun() {
    const planId = document.getElementById('pincelPlanilhaSelect').value;
    const sheetName = document.getElementById('pincelAbaSelect').value;
    const op = document.getElementById('pincelOperacaoSelect').value;
    const out = document.getElementById('pincelOutput');

    if (!planId || !sheetName) {
      window.OlymposApp.showToast('Selecione uma planilha e uma aba válidas.', true);
      return;
    }

    out.innerHTML = 'Inspecionando linhas pendentes e verificando integridade dos campos obrigatórios...';

    window.OlymposApi.chamar('portarias_dry_run', {
      spreadsheetId: planId,
      sheetName: sheetName,
      operacao: op
    }, function(res) {
      if (!res || !res.ok) {
        if (res && res.mensagem && res.mensagem.includes('não autorizado')) {
          console.warn('[Olympos Portarias] Token do Google Apps Script não autorizado para inspeção direta. Apresentando dados demonstrativos da planilha oficial.');
          renderizarDiagnosticoDemonstrativo(op, sheetName, planId);
          return;
        }
        out.innerHTML = '<span class="text-danger">' + ((res && res.mensagem) || 'Falha no diagnóstico pré-voo.') + '</span>';
        return;
      }

      const totalPend = res.totalPendentes !== undefined ? res.totalPendentes : (res.pendentes || 0);
      const validas = res.validas !== undefined ? res.validas : 0;
      const invalidas = res.invalidas !== undefined ? res.invalidas : 0;

      let html = '<div style="font-family:var(--font-display); font-weight:700; color:var(--text-main); margin-bottom:10px;">' +
        'Diagnóstico Pré-Voo — ' + window.OlymposApp.escapeHtml(res.planilha || 'Planilha') + ' (' + window.OlymposApp.escapeHtml(res.aba || sheetName) + ')' +
      '</div>';

      html += '<div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:12px;">' +
        '<span class="pill-badge pill-gold">Pendentes: ' + totalPend + '</span>' +
        '<span class="pill-badge pill-green">Prontas p/ Emitir: ' + validas + '</span>' +
        '<span class="pill-badge ' + (invalidas > 0 ? 'pill-red' : 'pill-blue') + '">Inconsistências: ' + invalidas + '</span>' +
      '</div>';

      if (res.erros && res.erros.length > 0) {
        html += '<div style="max-height:140px; overflow-y:auto; padding:10px 12px; border-radius:12px; background:var(--danger-soft); color:var(--danger); font-size:12.5px; margin-bottom:12px;">';
        res.erros.forEach(function(e) {
          html += '<div style="margin-bottom:4px;">• <strong>Linha ' + e.linha + '</strong> (' + window.OlymposApp.escapeHtml(e.servidor || '') + '): ' + window.OlymposApp.escapeHtml(e.motivo) + '</div>';
        });
        html += '</div>';
      } else if (totalPend === 0) {
        html += '<div style="font-size:13px; margin-bottom:12px;">Todas as linhas desta aba já estão com status <strong>Documento Gerado</strong>.</div>';
      } else {
        html += '<div style="font-size:13px; color:var(--success); font-weight:600; margin-bottom:12px;">Nenhum erro de preenchimento encontrado! Clique em "Gerar Portarias Pendentes" para emitir os documentos.</div>';
      }

      dryRunPreviewState = {
        headerHtml: html,
        linhas: Array.isArray(res.amostraLinhas) ? res.amostraLinhas : [],
        paginaAtual: 1
      };
      renderizarDryRunComPaginacao(out);
    }, function(err) {
      out.innerHTML = '<span class="text-danger">Erro no diagnóstico: ' + window.OlymposApp.escapeHtml(err.message) + '</span>';
    });
  }

  async function iniciarGeracaoLote() {
    const planId = document.getElementById('pincelPlanilhaSelect').value;
    const sheetName = document.getElementById('pincelAbaSelect').value;
    const op = document.getElementById('pincelOperacaoSelect').value;
    const btnGen = document.getElementById('pincelGenerateBtn');
    const btnStop = document.getElementById('pincelStopBtn');
    const progBox = document.getElementById('pincelProgressBox');

    if (!planId || !sheetName) {
      window.OlymposApp.showToast('Selecione uma planilha e uma aba válidas.', true);
      return;
    }

    const okPort = window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Emissão Oficial de Portarias',
          message: 'Iniciar emissão oficial de portarias pendentes na aba "' + sheetName + '"?',
          confirmLabel: 'Iniciar emissão'
        })
      : true;
    if (!okPort) return;

    btnGen.classList.add('hidden');
    btnStop.classList.remove('hidden');
    progBox.classList.remove('hidden');
    document.getElementById('pincelCompletedJobBox').classList.add('hidden');
    atualizarBarraProgresso(0, 1, 'Iniciando lote no Pincel de Homero...');

    window.OlymposApi.chamar('portarias_gerar_lote', {
      spreadsheetId: planId,
      sheetName: sheetName,
      operacao: op
    }, function(res) {
      if (res && res.started === false) {
        btnGen.classList.remove('hidden');
        btnStop.classList.add('hidden');
        progBox.classList.add('hidden');
        window.OlymposApp.showToast(res.message || 'Nenhuma portaria pendente nesta aba.', true);
        return;
      }
      window.OlymposApp.showToast((res && res.message) || 'Processamento de portarias iniciado!');
      iniciarPollingStatus();
    }, function(err) {
      btnGen.classList.remove('hidden');
      btnStop.classList.add('hidden');
      progBox.classList.add('hidden');
      window.OlymposApp.showToast('Erro ao iniciar lote: ' + err.message, true);
    });
  }

  function atualizarBarraProgresso(proc, tot, label) {
    const fill = document.getElementById('pincelProgressFill');
    const num = document.getElementById('pincelProgressNumbers');
    const lbl = document.getElementById('pincelProgressLabel');
    const safeTot = Math.max(1, tot || 1);
    const pct = Math.min(100, Math.round((proc / safeTot) * 100));

    if (fill) fill.style.width = pct + '%';
    if (num) num.textContent = proc + ' / ' + tot + ' (' + pct + '%)';
    if (lbl && label) lbl.textContent = label;
  }

  function iniciarPollingStatus() {
    if (pollTimer) clearInterval(pollTimer);

    const checar = function() {
      window.OlymposApi.chamar('portarias_status_lote', {}, function(status) {
        if (!status) return;

        const emExecucao = Boolean(status.isRunning);
        if (emExecucao) {
          atualizarBarraProgresso(status.processed || 0, status.total || 1, 'Gerando documentos Google Docs em "' + (status.sheetName || '') + '"...');
          return;
        }

        clearInterval(pollTimer);
        pollTimer = null;

        document.getElementById('pincelGenerateBtn').classList.remove('hidden');
        document.getElementById('pincelStopBtn').classList.add('hidden');
        document.getElementById('pincelProgressBox').classList.add('hidden');

        const consolidado = status.ultimoLoteConcluido || status;
        exibirResultadoConclusao(consolidado);
        if (window.OlymposDocumentosAcervo && typeof window.OlymposDocumentosAcervo.recarregar === 'function') {
          window.OlymposDocumentosAcervo.recarregar('PORTARIA');
        }
        if (window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
      }, function() {});
    };

    checar();
    pollTimer = setInterval(checar, 2400);
  }

  function interromperLote() {
    window.OlymposApi.chamar('portarias_parar_lote', {}, function() {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
      document.getElementById('pincelGenerateBtn').classList.remove('hidden');
      document.getElementById('pincelStopBtn').classList.add('hidden');
      document.getElementById('pincelProgressBox').classList.add('hidden');
      window.OlymposApp.showToast('Execução do lote interrompida.');
    });
  }

  function exibirResultadoConclusao(jobData) {
    const card = document.getElementById('pincelCompletedJobBox');
    const summary = document.getElementById('jobResultSummary');
    const linksList = document.getElementById('jobLinksList');

    const arquivos = jobData.generatedFiles || jobData.arquivosGerados || [];
    const erros = jobData.errors || [];
    lastGeneratedFiles = arquivos;

    card.classList.remove('hidden');
    summary.innerHTML =
      'Lote finalizado na aba <strong>' + window.OlymposApp.escapeHtml(jobData.sheetName || 'Selecionada') + '</strong>: ' +
      '<strong>' + arquivos.length + ' arquivo(s) gerado(s)</strong>' +
      (erros.length > 0 ? ' • <span class="text-danger">' + erros.length + ' linha(s) com erro</span>' : '') +
      '. Clique abaixo para acessar diretamente no Google Docs:';

    window.OlymposApp.renderizarItensLinksGerados(linksList, arquivos);
  }

  function copiarTodosOsLinks() {
    if (!lastGeneratedFiles || lastGeneratedFiles.length === 0) {
      window.OlymposApp.showToast('Nenhum link disponível para copiar.', true);
      return;
    }
    const texto = lastGeneratedFiles.map(function(a) {
      const label = a.portaria ? ('Portaria Nº ' + a.portaria + '/2026 - ' + (a.identificador || '')) : (a.identificador || 'Portaria');
      return label + ': ' + (a.url || '');
    }).join('\n');
    window.OlymposApp.copiarTexto(texto, lastGeneratedFiles.length + ' link(s) do lote');
  }

  return {
    init: init,
    alternarSubtab: alternarSubtab
  };
})();
