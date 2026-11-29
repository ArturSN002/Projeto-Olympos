/**
 * Hub Olympos V2.3 — Módulo de Visualização: Consulta Integrada de Servidores Públicos
 * Rota Dedicada: #servidores (Alias: #consulta-servidores)
 * Abrange Ceará-Mirim, Natal, Parnamirim, São Gonçalo do Amarante e Governo do RN (SEEC)
 * Suporte a todos os 5 quadros: Docente, Administrativo, Apoio, Técnico e Operacional
 * Dossiê Funcional, Auditoria CF/88 Art. 37, XVI, Paginação em Tabela e Exportação
 */
window.OlymposViews = window.OlymposViews || {};

window.OlymposViews.servidores = (function() {
  'use strict';

  var termoBusca = '';
  var filtroEnte = 'todos';
  var filtroCargo = 'todos';
  var filtroRegime = 'todos';
  var filtroVinculos = 'todos';
  var ordenacaoAtiva = 'nome_asc';
  var paginaAtual = 1;
  var itensPorPagina = 20;
  var debounceTimer = null;
  var listaFiltradaCache = [];
  var servidorModalAtivo = null;
  var dossiesAgrupadosCache = null;
  var dossiesRawCountCache = -1;
  var piiRevealTimeoutId = null;
  var piiRevealIntervalId = null;

  function obterRoleUsuarioAtual() {
    if (window.OlymposApp && typeof window.OlymposApp.obterRoleIdSessao === 'function') {
      return window.OlymposApp.obterRoleIdSessao();
    }
    return 'VISITANTE';
  }

  function limparTimerRevelacaoPii() {
    if (piiRevealTimeoutId) {
      clearTimeout(piiRevealTimeoutId);
      piiRevealTimeoutId = null;
    }
    if (piiRevealIntervalId) {
      clearInterval(piiRevealIntervalId);
      piiRevealIntervalId = null;
    }
    var box = document.getElementById('piiRevealedResultDossie');
    if (box) {
      box.innerHTML = '';
      box.classList.add('hidden');
    }
  }

  function escapeHtml(str) {
    if (window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function') {
      return window.OlymposApp.escapeHtml(str);
    }
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizarTexto(txt) {
    return String(txt || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function normalizarChavePessoa(nome) {
    return normalizarTexto(nome)
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizarMatricula(mat) {
    return String(mat || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase().replace(/^0+/, '');
  }

  function parseCargaHoraria(ch) {
    if (typeof ch === 'number') return ch;
    var m = String(ch || '').match(/\d+/);
    return m ? parseInt(m[0], 10) : 30;
  }

  /**
   * Obtém os servidores consolidados a partir da API OlymposServidores ou fallbacks
   */
  function carregarTodosDossies() {
    var rawServidores = [];
    if (window.OlymposServidores && typeof window.OlymposServidores.obterTodos === 'function') {
      rawServidores = window.OlymposServidores.obterTodos();
    } else if (window.OLYMPOS_SERVIDORES_UNIFICADOS && Array.isArray(window.OLYMPOS_SERVIDORES_UNIFICADOS)) {
      rawServidores = window.OLYMPOS_SERVIDORES_UNIFICADOS;
    } else {
      // Fallback para bases legadas se carregadas
      if (window.SERVIDORES_CEARA_MIRIM) rawServidores = rawServidores.concat(window.SERVIDORES_CEARA_MIRIM);
      if (window.SERVIDORES_ESTADO_RN) rawServidores = rawServidores.concat(window.SERVIDORES_ESTADO_RN);
    }

    if (dossiesAgrupadosCache && dossiesRawCountCache === rawServidores.length && rawServidores.length > 0) {
      return dossiesAgrupadosCache;
    }

    // Agrupa servidores por nome canônico para formar dossiês consolidados
    var mapaDossies = {};
    var ordemNomes = [];

    rawServidores.forEach(function(s) {
      var nomeNorm = normalizarChavePessoa(s.nome || s.n);
      if (!nomeNorm) return;

      var mesRefItem = String(s.mesReferencia || s.r || 'N/I').trim();

      if (!mapaDossies[nomeNorm]) {
        mapaDossies[nomeNorm] = {
          id: s.id || ('serv_' + Math.random().toString(36).substr(2, 9)),
          supabaseId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s.id || '')) ? String(s.id) : null,
          nome: s.nome || s.n,
          cpfMascarado: '*** (Protegido pela LGPD)',
          mesReferencia: mesRefItem,
          matriculas: [],
          entes: [],
          cargos: [],
          quadros: [],
          lotacoes: [],
          vinculos: [],
          cargaHorariaTotal: 0
        };
        ordemNomes.push(nomeNorm);
      }

      var dossie = mapaDossies[nomeNorm];
      if (!dossie.mesReferencia || dossie.mesReferencia === 'N/I') {
        dossie.mesReferencia = mesRefItem;
      }
      var mat = String(s.matricula || s.m || '').trim();
      if (mat && dossie.matriculas.indexOf(mat) === -1) {
        dossie.matriculas.push(mat);
      }

      var enteNome = s.ente || s.orgao || 'Ente Federativo';
      if (enteNome && dossie.entes.indexOf(enteNome) === -1) {
        dossie.entes.push(enteNome);
      }

      var cargoNome = s.cargo || s.g || 'Cargo não informado';
      if (cargoNome && dossie.cargos.indexOf(cargoNome) === -1) {
        dossie.cargos.push(cargoNome);
      }

      var quadroNome = s.quadro || 'Docente';
      if (quadroNome && dossie.quadros.indexOf(quadroNome) === -1) {
        dossie.quadros.push(quadroNome);
      }

      var lotacaoNome = s.lotacao || s.l || 'Lotação não informada';
      if (lotacaoNome && dossie.lotacoes.indexOf(lotacaoNome) === -1) {
        dossie.lotacoes.push(lotacaoNome);
      }

      var ch = parseCargaHoraria(s.cargaHoraria || 30);

      // Evita duplicatas idênticas de vínculo
      var vId = (s.enteId || enteNome) + '|' + mat + '|' + cargoNome;
      var jaExiste = dossie.vinculos.some(function(v) {
        return ((v.enteId || v.ente) + '|' + v.matricula + '|' + v.cargo) === vId;
      });

      if (!jaExiste) {
        dossie.vinculos.push({
          id: s.id,
          matricula: mat,
          ente: enteNome,
          enteId: s.enteId || '',
          orgao: s.orgao || enteNome,
          quadro: quadroNome,
          cargo: cargoNome,
          funcao: s.funcao || '',
          cargaHoraria: ch,
          cargaHorariaTexto: s.cargaHorariaTexto || (ch + 'h'),
          lotacao: lotacaoNome,
          mesReferencia: mesRefItem,
          turno: s.turno || 'Não informado',
          regime: s.regime || 'Efetivo / Estatutário',
          situacao: s.situacao || s.status || 'Ativo',
          dataAdmissao: s.dataAdmissao || ''
        });
        dossie.cargaHorariaTotal += ch;
      }
    });

    // Calcula auditoria CF/88 Art. 37, XVI e índice de busca pré-normalizado para cada dossiê
    var listaDossies = ordemNomes.map(function(k) {
      var d = mapaDossies[k];
      d.auditoria = calcularAuditoriaCf88(d.vinculos, d.cargaHorariaTotal);
      d._searchBlob = normalizarTexto(
        d.nome + ' ' +
        d.cargos.join(' ') + ' ' +
        d.lotacoes.join(' ') + ' ' +
        d.entes.join(' ')
      );
      d._normMats = d.matriculas.map(normalizarMatricula);
      return d;
    });

    dossiesAgrupadosCache = listaDossies;
    dossiesRawCountCache = rawServidores.length;

    return listaDossies;
  }

  function calcularAuditoriaCf88(vinculos, cargaTotal) {
    var count = vinculos.length;
    var ch = cargaTotal;

    if (count <= 1) {
      return {
        tipo: 'unico',
        badgeClass: 'pill-green',
        badgeTexto: 'Vínculo Único',
        licito: true,
        parecer: 'Vínculo funcional único (' + ch + 'h semanais). Situação plenamente regular perante a CF/88.'
      };
    }

    if (count === 2) {
      var v1 = vinculos[0];
      var v2 = vinculos[1];
      var isV1Doc = normalizarTexto(v1.quadro) === 'docente' || normalizarTexto(v1.cargo).indexOf('professor') !== -1;
      var isV2Doc = normalizarTexto(v2.quadro) === 'docente' || normalizarTexto(v2.cargo).indexOf('professor') !== -1;
      var isV1Tec = normalizarTexto(v1.quadro) === 'tecnico' || normalizarTexto(v1.cargo).indexOf('psicologo') !== -1 || normalizarTexto(v1.cargo).indexOf('assistente social') !== -1 || normalizarTexto(v1.cargo).indexOf('especialista') !== -1 || normalizarTexto(v1.cargo).indexOf('nutricionista') !== -1;
      var isV2Tec = normalizarTexto(v2.quadro) === 'tecnico' || normalizarTexto(v2.cargo).indexOf('psicologo') !== -1 || normalizarTexto(v2.cargo).indexOf('assistente social') !== -1 || normalizarTexto(v2.cargo).indexOf('especialista') !== -1 || normalizarTexto(v2.cargo).indexOf('nutricionista') !== -1;

      var enquadrado = false;
      var regra = '';
      if (isV1Doc && isV2Doc) {
        enquadrado = true;
        regra = 'Dois cargos de professor (CF/88 Art. 37, XVI, a)';
      } else if ((isV1Doc && isV2Tec) || (isV2Doc && isV1Tec)) {
        enquadrado = true;
        regra = 'Um cargo docente com um técnico/científico (CF/88 Art. 37, XVI, b)';
      }

      if (enquadrado) {
        if (ch <= 60) {
          return {
            tipo: 'duplo',
            badgeClass: 'pill-gold',
            badgeTexto: 'Acúmulo Lícito (≤ 60h)',
            licito: true,
            parecer: 'Acúmulo lícito constitucional (' + regra + '). Carga horária semanal acumulada: ' + ch + 'h (teto jurisprudencial de 60h respeitado).'
          };
        } else {
          return {
            tipo: 'alerta',
            badgeClass: 'pill-amber',
            badgeTexto: 'Alerta CF/88 (> 60h)',
            licito: false,
            parecer: 'Cargos compatíveis (' + regra + '), porém a jornada semanal consolidada (' + ch + 'h) ultrapassa o limite prudencial de 60h do TCU/TCE-RN.'
          };
        }
      } else {
        return {
          tipo: 'alerta',
          badgeClass: 'pill-red',
          badgeTexto: 'Inacumulável CF/88',
          licito: false,
          parecer: 'Acúmulo vedação expressa: Cargos não contemplados nas hipóteses taxativas do Art. 37, XVI da CF/88.'
        };
      }
    }

    return {
      tipo: 'alerta',
      badgeClass: 'pill-red',
      badgeTexto: 'Tríplice Acúmulo (' + count + ' vínculos)',
      licito: false,
      parecer: 'Identificados ' + count + ' vínculos funcionais ativos. Vedação absoluta pela Constituição Federal.'
    };
  }

  /**
   * Filtra dossiês com base no termo e filtros selecionados
   */
  function filtrarDossies(todosDossies) {
    var termoNorm = normalizarTexto(termoBusca);
    var termoMat = normalizarMatricula(termoBusca);

    return todosDossies.filter(function(d) {
      // 1. Termo de Busca (via índice pré-normalizado O(1) quando disponível)
      if (termoNorm) {
        if (d._searchBlob) {
          var matchFast = d._searchBlob.indexOf(termoNorm) !== -1;
          if (!matchFast && termoMat && d._normMats) {
            matchFast = d._normMats.some(function(mNorm) {
              return mNorm && (mNorm.indexOf(termoMat) !== -1 || termoMat.indexOf(mNorm) !== -1);
            });
          }
          if (!matchFast) return false;
        } else {
          var matchNome = normalizarTexto(d.nome).indexOf(termoNorm) !== -1;
          var matchMat = d.matriculas.some(function(m) {
            var mNorm = normalizarMatricula(m);
            return mNorm && (mNorm.indexOf(termoMat) !== -1 || termoMat.indexOf(mNorm) !== -1);
          });
          var matchCargo = d.cargos.some(function(c) {
            return normalizarTexto(c).indexOf(termoNorm) !== -1;
          });
          var matchLotacao = d.lotacoes.some(function(l) {
            return normalizarTexto(l).indexOf(termoNorm) !== -1;
          });
          var matchEnte = d.entes.some(function(e) {
            return normalizarTexto(e).indexOf(termoNorm) !== -1;
          });

          if (!matchNome && !matchMat && !matchCargo && !matchLotacao && !matchEnte) {
            return false;
          }
        }
      }

      // 2. Filtro Ente
      if (filtroEnte !== 'todos') {
        var eKey = normalizarTexto(filtroEnte).replace(/[^a-z0-9]/g, '');
        var bateuEnte = d.vinculos.some(function(v) {
          var vEnteId = normalizarTexto(v.enteId || '').replace(/[^a-z0-9]/g, '');
          var vEnte = normalizarTexto(v.ente || '').replace(/[^a-z0-9]/g, '');
          return vEnteId.indexOf(eKey) !== -1 || vEnte.indexOf(eKey) !== -1;
        });
        if (!bateuEnte) return false;
      }

      // 3. Filtro Quadro / Cargo
      if (filtroCargo !== 'todos') {
        var cKey = normalizarTexto(filtroCargo);
        var bateuQuadro = d.vinculos.some(function(v) {
          var qNorm = normalizarTexto(v.quadro || '');
          var cNorm = normalizarTexto(v.cargo || '');

          if (cKey === 'docente') {
            return qNorm === 'docente' || cNorm.indexOf('professor') !== -1;
          }
          if (cKey === 'gestao') {
            return cNorm.indexOf('diretor') !== -1 || cNorm.indexOf('coordenador') !== -1 || cNorm.indexOf('gestao') !== -1;
          }
          if (cKey === 'tecnico') {
            return qNorm === 'tecnico' || cNorm.indexOf('psicologo') !== -1 || cNorm.indexOf('assistente social') !== -1 || cNorm.indexOf('especialista') !== -1 || cNorm.indexOf('nutricionista') !== -1 || cNorm.indexOf('ti') !== -1;
          }
          if (cKey === 'administrativo') {
            return qNorm === 'administrativo' || cNorm.indexOf('administrativo') !== -1 || cNorm.indexOf('secretario') !== -1;
          }
          if (cKey === 'apoio') {
            return qNorm === 'apoio' || qNorm === 'operacional' || cNorm.indexOf('merend') !== -1 || cNorm.indexOf('motorista') !== -1 || cNorm.indexOf('asg') !== -1 || cNorm.indexOf('vigia') !== -1 || cNorm.indexOf('cuidador') !== -1 || cNorm.indexOf('servicos gerais') !== -1;
          }
          return qNorm.indexOf(cKey) !== -1 || cNorm.indexOf(cKey) !== -1;
        });
        if (!bateuQuadro) return false;
      }

      // 4. Filtro Regime
      if (filtroRegime !== 'todos') {
        var rKey = normalizarTexto(filtroRegime);
        var bateuRegime = d.vinculos.some(function(v) {
          return normalizarTexto(v.regime || '').indexOf(rKey) !== -1;
        });
        if (!bateuRegime) return false;
      }

      // 5. Filtro Vínculos / CF/88
      if (filtroVinculos !== 'todos') {
        if (filtroVinculos === 'unico' && d.vinculos.length !== 1) return false;
        if (filtroVinculos === 'multiplos' && d.vinculos.length <= 1) return false;
        if (filtroVinculos === 'duplo' && (d.vinculos.length !== 2 || !d.auditoria.licito)) return false;
        if (filtroVinculos === 'alerta' && d.auditoria.licito) return false;
      }

      return true;
    });
  }

  /**
   * Reseta os contadores de KPIs para o estado neutro de carregamento (--)
   */
  function zerarKpis() {
    var kpiTotalEl = document.getElementById('kpiServidoresTotal');
    var kpiMunEl = document.getElementById('kpiServidoresMunicipais');
    var kpiEstEl = document.getElementById('kpiServidoresEstaduais');
    var kpiMultEl = document.getElementById('kpiServidoresMultiplos');
    if (kpiTotalEl) kpiTotalEl.textContent = '--';
    if (kpiMunEl) kpiMunEl.textContent = '--';
    if (kpiEstEl) kpiEstEl.textContent = '--';
    if (kpiMultEl) kpiMultEl.textContent = '--';
  }

  /**
   * Exibe estado visual de carregamento na listagem
   */
  function exibirCarregando() {
    var tbody = document.getElementById('tabelaServidoresGeralBody');
    var statusEl = document.getElementById('servidoresContagemStatus');
    if (statusEl) {
      statusEl.textContent = 'Consultando quadro funcional dos entes monitorados...';
    }
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted text-center" style="padding: 24px;">Consultando quadro funcional dos entes monitorados...</td></tr>';
    }
  }

  /**
   * Aplica diretamente os quantitativos consolidados dos 16 entes
   */
  function aplicarKpisOficiais(kpis) {
    if (!kpis) return;
    var kpiTotalEl = document.getElementById('kpiServidoresTotal');
    var kpiMunEl = document.getElementById('kpiServidoresMunicipais');
    var kpiEstEl = document.getElementById('kpiServidoresEstaduais');
    var kpiMultEl = document.getElementById('kpiServidoresMultiplos');
    var badgeTotal = document.getElementById('kpiServidoresTotalBadge');

    if (kpiTotalEl && kpis.total_acervo) {
      kpiTotalEl.textContent = Number(kpis.total_acervo).toLocaleString('pt-BR');
    }
    if (kpiMunEl && kpis.total_municipais) {
      kpiMunEl.textContent = Number(kpis.total_municipais).toLocaleString('pt-BR');
    }
    if (kpiEstEl && kpis.total_estaduais) {
      kpiEstEl.textContent = Number(kpis.total_estaduais).toLocaleString('pt-BR');
    }
    if (kpiMultEl && kpis.total_multiplos) {
      kpiMultEl.textContent = Number(kpis.total_multiplos).toLocaleString('pt-BR');
    }
    if (badgeTotal && kpis.total_entes) {
      badgeTotal.textContent = kpis.total_entes + ' Entes';
    }
  }

  /**
   * Atualiza os KPIs no topo da tela com base nos dossiês carregados
   */
  function atualizarKpis(todosDossies) {
    var kpiTotalEl = document.getElementById('kpiServidoresTotal');
    var kpiMunEl = document.getElementById('kpiServidoresMunicipais');
    var kpiEstEl = document.getElementById('kpiServidoresEstaduais');
    var kpiMultEl = document.getElementById('kpiServidoresMultiplos');

    if (!kpiTotalEl) return;

    var totalVinculos = 0;
    var municipaisCount = 0;
    var estaduaisCount = 0;
    var pessoasMultiplosSet = new Set();
    var totalVinculosEmMultiplos = 0;

    todosDossies.forEach(function(d) {
      totalVinculos += d.vinculos.length;
      if (d.vinculos.length > 1) {
        var chavePessoa = normalizarChavePessoa(d.nome);
        if (chavePessoa) pessoasMultiplosSet.add(chavePessoa);
        totalVinculosEmMultiplos += d.vinculos.length;
      }
      d.vinculos.forEach(function(v) {
        var e = normalizarTexto(v.enteId || v.ente);
        var isEstadual = e.indexOf('governo') !== -1 || e.indexOf('estado') !== -1 || e.indexOf('seec') !== -1;
        if (isEstadual) {
          estaduaisCount++;
        } else {
          municipaisCount++;
        }
      });
    });

    var multiplosPessoasUnicas = pessoasMultiplosSet.size;

    // Atualiza os contadores exclusivamente a partir dos dados verdadeiros carregados
    if (totalVinculos >= 40000 || kpiTotalEl.textContent === '--') {
      kpiTotalEl.textContent = totalVinculos.toLocaleString('pt-BR');
      if (kpiMunEl) kpiMunEl.textContent = municipaisCount.toLocaleString('pt-BR');
      if (kpiEstEl) kpiEstEl.textContent = estaduaisCount.toLocaleString('pt-BR');
      if (kpiMultEl) {
        kpiMultEl.textContent = multiplosPessoasUnicas.toLocaleString('pt-BR');
        kpiMultEl.title = multiplosPessoasUnicas.toLocaleString('pt-BR') +
          ' servidores únicos com 2 ou mais vínculos (' +
          totalVinculosEmMultiplos.toLocaleString('pt-BR') +
          ' vínculos acumulados; contagem = 1 por pessoa)';
      }
    }
  }

  /**
   * Renderiza a visualização em Tabela Sintética
   */
  function renderizarTabela(listaPaginada) {
    var tbody = document.getElementById('tabelaServidoresGeralBody');
    if (!tbody) return;

    if (listaPaginada.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted text-center" style="padding: 24px;">Nenhum vínculo funcional localizado para os parâmetros informados.</td></tr>';
      return;
    }

    var roleAtual = obterRoleUsuarioAtual();
    var piiMask = window.OlymposPiiMask;
    var html = '';
    listaPaginada.forEach(function(d) {
      var auditoria = d.auditoria;
      var entesStr = d.entes.join('; ');
      var matsExibicao = d.matriculas.map(function(m) {
        return (piiMask && typeof piiMask.maskMatricula === 'function')
          ? piiMask.maskMatricula(m, roleAtual)
          : m;
      });
      var matStr = matsExibicao.join(', ') || 'N/I';
      var cargoPrin = d.cargos[0] || 'Docente';
      var lotacaoPrin = d.lotacoes[0] || 'Lotação não informada';
      var refTransp = d.mesReferencia || 'N/I';

      html += '<tr>' +
        '<td data-label="Servidor">' +
          '<div style="font-weight: 700; color: var(--text-main);">' + escapeHtml(d.nome) + '</div>' +
          '<div style="font-size: 11px; color: var(--text-muted);">Vínculos: ' + d.vinculos.length + ' • Jornada Est.: ' + d.cargaHorariaTotal + 'h</div>' +
        '</td>' +
        '<td data-label="Matrícula(s)"><span class="code-badge" style="font-size: 11.5px;">' + escapeHtml(matStr) + '</span></td>' +
        '<td data-label="Ente(s)"><span style="font-size: 12px; color: var(--text-secondary);">' + escapeHtml(entesStr) + '</span></td>' +
        '<td data-label="Cargo Principal"><span style="font-size: 12.5px; font-weight: 600;">' + escapeHtml(cargoPrin) + '</span></td>' +
        '<td data-label="Ref. Transparência"><span class="pill-badge pill-gold" style="font-size: 11px;">' + escapeHtml(refTransp) + '</span></td>' +
        '<td data-label="Lotação Principal"><span style="font-size: 12px; color: var(--text-muted);">' + escapeHtml(lotacaoPrin) + '</span></td>' +
        '<td data-label="Auditoria CF/88"><span class="pill-badge ' + auditoria.badgeClass + '" style="font-size: 11px;">' + escapeHtml(auditoria.badgeTexto) + '</span></td>' +
        '<td data-label="Ações" class="text-right">' +
          '<button type="button" class="btn btn-secondary btn-sm btn-abrir-dossie-tab" data-nome="' + escapeHtml(d.nome) + '">Dossiê</button>' +
        '</td>' +
      '</tr>';
    });

    tbody.innerHTML = html;

    tbody.querySelectorAll('.btn-abrir-dossie-tab').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var nome = this.getAttribute('data-nome');
        abrirDossieModal(nome);
      });
    });
  }

  /**
   * Renderiza os controles numéricos de paginação via helper global OlymposPagination
   */
  function renderizarPaginacao(totalItens) {
    if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
      var res = window.OlymposPagination.renderizarControles({
        containers: ['servidoresPaginacaoTopo', 'servidoresPaginacaoRodape'],
        statusEl: 'servidoresContagemStatus',
        infoEl: 'servidoresInfoPaginacao',
        totalItens: totalItens,
        paginaAtual: paginaAtual,
        itensPorPagina: itensPorPagina,
        rotuloItem: 'servidores públicos cadastrados',
        rotuloVazio: 'Nenhum servidor localizado',
        maxBotoes: 5,
        onPageChange: function(novaPagina) {
          paginaAtual = novaPagina;
          atualizarViewComCache();
        }
      });
      paginaAtual = res.paginaAtual;
      return;
    }

    var totalPaginas = Math.ceil(totalItens / itensPorPagina) || 1;
    if (paginaAtual > totalPaginas) paginaAtual = totalPaginas;
    if (paginaAtual < 1) paginaAtual = 1;
  }

  function ordenarDossies(lista, criterio) {
    var modo = String(criterio || 'nome_asc');
    var copia = lista.slice();
    var cmp = function(a, b) {
      return String(a || '').localeCompare(String(b || ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
    };
    copia.sort(function(a, b) {
      if (modo === 'nome_desc') return cmp(b.nome, a.nome);
      if (modo === 'cargo_asc') return cmp(a.cargos[0] || '', b.cargos[0] || '') || cmp(a.nome, b.nome);
      if (modo === 'cargo_desc') return cmp(b.cargos[0] || '', a.cargos[0] || '') || cmp(a.nome, b.nome);
      if (modo === 'ente_asc') return cmp(a.entes.join('; '), b.entes.join('; ')) || cmp(a.nome, b.nome);
      if (modo === 'ente_desc') return cmp(b.entes.join('; '), a.entes.join('; ')) || cmp(a.nome, b.nome);
      if (modo === 'lotacao_asc') return cmp(a.lotacoes[0] || '', b.lotacoes[0] || '') || cmp(a.nome, b.nome);
      if (modo === 'lotacao_desc') return cmp(b.lotacoes[0] || '', a.lotacoes[0] || '') || cmp(a.nome, b.nome);
      if (modo === 'matricula_asc') return cmp(a.matriculas.join(','), b.matriculas.join(',')) || cmp(a.nome, b.nome);
      if (modo === 'matricula_desc') return cmp(b.matriculas.join(','), a.matriculas.join(',')) || cmp(a.nome, b.nome);
      if (modo === 'referencia_desc') return cmp(b.mesReferencia || '', a.mesReferencia || '') || cmp(a.nome, b.nome);
      if (modo === 'referencia_asc') return cmp(a.mesReferencia || '', b.mesReferencia || '') || cmp(a.nome, b.nome);
      if (modo === 'vinculos_desc') return (b.vinculos.length - a.vinculos.length) || (b.cargaHorariaTotal - a.cargaHorariaTotal) || cmp(a.nome, b.nome);
      if (modo === 'vinculos_asc') return (a.vinculos.length - b.vinculos.length) || (a.cargaHorariaTotal - b.cargaHorariaTotal) || cmp(a.nome, b.nome);
      return cmp(a.nome, b.nome);
    });
    return copia;
  }

  function atualizarIndicadoresOrdenacaoServidores() {
    var tbl = document.getElementById('tabelaServidoresGeral');
    if (!tbl) return;
    var parts = String(ordenacaoAtiva || 'nome_asc').split('_');
    var activeCol = parts[0];
    var activeDir = parts[1] === 'desc' ? 'descending' : 'ascending';
    tbl.querySelectorAll('th[data-sort-col]').forEach(function(th) {
      var col = th.getAttribute('data-sort-col');
      var ind = th.querySelector('.th-sort-indicator');
      if (col === activeCol) {
        th.setAttribute('aria-sort', activeDir);
        if (ind) ind.textContent = activeDir === 'ascending' ? '▲' : '▼';
      } else {
        th.setAttribute('aria-sort', 'none');
        if (ind) ind.textContent = '↕';
      }
    });
  }

  /**
   * Recalcula a busca completa, filtros e re-renderiza
   */
  function atualizarConsultaCompleta() {
    var todos = carregarTodosDossies();
    atualizarKpis(todos);

    listaFiltradaCache = ordenarDossies(filtrarDossies(todos), ordenacaoAtiva);
    atualizarIndicadoresOrdenacaoServidores();
    paginaAtual = 1;
    atualizarViewComCache();
  }

  /**
   * Re-renderiza usando os resultados cacheados para paginação rápida (modo tabela)
   */
  function atualizarViewComCache() {
    var pag = (window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function')
      ? window.OlymposPagination.paginarLista(listaFiltradaCache, paginaAtual, itensPorPagina)
      : {
          items: listaFiltradaCache.slice((paginaAtual - 1) * itensPorPagina, paginaAtual * itensPorPagina),
          paginaAtual: paginaAtual,
          totalItens: listaFiltradaCache.length
        };

    paginaAtual = pag.paginaAtual;
    var tabContainer = document.getElementById('servidoresContainerTabela');
    if (tabContainer) tabContainer.classList.remove('hidden');

    renderizarTabela(pag.items);
    renderizarPaginacao(pag.totalItens);

    // Toggle botão limpar busca
    var btnLimpar = document.getElementById('btnLimparBuscaServidores');
    if (btnLimpar) {
      btnLimpar.classList.toggle('hidden', !termoBusca);
    }
  }

  function limparTodosFiltros() {
    termoBusca = '';
    filtroEnte = 'todos';
    filtroCargo = 'todos';
    filtroRegime = 'todos';
    filtroVinculos = 'todos';

    var input = document.getElementById('servidorBuscaInput');
    if (input) input.value = '';

    // Reset selects dropdown (M3)
    var selEnte = document.getElementById('filtroEnteSelect') || document.getElementById('servidorFiltroEnteSelect');
    if (selEnte) selEnte.value = 'todos';
    var selQuadro = document.getElementById('filtroQuadroSelect') || document.getElementById('servidorFiltroQuadroSelect');
    if (selQuadro) selQuadro.value = 'todos';
    var selRegime = document.getElementById('filtroRegimeSelect') || document.getElementById('servidorFiltroRegimeSelect');
    if (selRegime) selRegime.value = 'todos';
    var selVinculos = document.getElementById('filtroVinculosSelect') || document.getElementById('servidorFiltroVinculosSelect');
    if (selVinculos) selVinculos.value = 'todos';

    // Reset pills (fallback)
    document.querySelectorAll('[data-filtro-ente]').forEach(function(el) {
      el.classList.toggle('active', el.getAttribute('data-filtro-ente') === 'todos');
    });
    document.querySelectorAll('[data-filtro-cargo]').forEach(function(el) {
      el.classList.toggle('active', el.getAttribute('data-filtro-cargo') === 'todos');
    });
    document.querySelectorAll('[data-filtro-regime]').forEach(function(el) {
      el.classList.toggle('active', el.getAttribute('data-filtro-regime') === 'todos');
    });
    document.querySelectorAll('[data-filtro-vinculos]').forEach(function(el) {
      el.classList.toggle('active', el.getAttribute('data-filtro-vinculos') === 'todos');
    });

    atualizarConsultaCompleta();
  }

  function revelarPiiAuditadoModal(dossie) {
    var justInput = document.getElementById('inputJustificativaPiiDossie');
    var resultEl = document.getElementById('piiRevealedResultDossie');
    var btn = document.getElementById('btnRevelarPiiDossie');
    if (!resultEl) return;

    var justificativa = justInput ? String(justInput.value || '').trim() : '';
    if (justificativa.length < 5) {
      resultEl.classList.remove('hidden');
      resultEl.innerHTML = '<div style="padding:10px 12px; border-radius:8px; border:1px solid #ef4444; color:#b91c1c; font-size:12.5px;">Informe uma justificativa formal com pelo menos 5 caracteres para registro em <code>audit_logs</code>.</div>';
      if (justInput) justInput.focus();
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Consultando cofre auditado...';
    }

    if (!window.OlymposApi || typeof window.OlymposApi.chamar !== 'function') {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Revelar dados sensíveis (Auditado)';
      }
      resultEl.classList.remove('hidden');
      resultEl.innerHTML = '<div style="padding:10px 12px; border-radius:8px; border:1px solid #f59e0b; font-size:12.5px;">Gateway seguro indisponível neste ambiente offline.</div>';
      return;
    }

    window.OlymposApi.chamar(
      'servidores_revelar_pii',
      {
        dados: {
          servidor_id: dossie.supabaseId || null,
          nome: dossie.nome,
          matricula: dossie.matriculas[0] || '',
          justificativa: justificativa
        }
      },
      function(res) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Revelar dados sensíveis (Auditado)';
        }
        var payload = (res && (res.dados || res.data || res)) || {};
        var cpfDecrypted = payload.cpf_decrypted || payload.cpf || '*** Não localizado no cofre ***';
        var matDecrypted = payload.matricula_decrypted || payload.matricula || (dossie.matriculas[0] || 'N/I');

        limparTimerRevelacaoPii();
        var segundos = 60;
        resultEl.classList.remove('hidden');
        resultEl.innerHTML =
          '<div style="padding: 12px; border-radius: 8px; border: 1px solid #10b981; background: rgba(16, 185, 129, 0.08); font-size: 13px;">' +
            '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">' +
              '<strong>Dados Sensíveis Revelados (Evento Auditado)</strong>' +
              '<span id="piiRevealCountdown" class="pill-badge pill-amber" style="font-size:11px;">Oculta em 60s</span>' +
            '</div>' +
            '<div>CPF: <strong style="font-family:var(--font-mono);">' + escapeHtml(cpfDecrypted) + '</strong></div>' +
            '<div>Matrícula Cofre: <strong style="font-family:var(--font-mono);">' + escapeHtml(matDecrypted) + '</strong></div>' +
          '</div>';

        piiRevealIntervalId = setInterval(function() {
          segundos--;
          var badge = document.getElementById('piiRevealCountdown');
          if (badge) {
            badge.textContent = 'Oculta em ' + Math.max(segundos, 0) + 's';
          }
          if (segundos <= 0) {
            limparTimerRevelacaoPii();
          }
        }, 1000);

        piiRevealTimeoutId = setTimeout(function() {
          limparTimerRevelacaoPii();
        }, 60000);
      },
      function(err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Revelar dados sensíveis (Auditado)';
        }
        var msg = (err && (err.mensagem || err.message)) || 'Não foi possível decifrar os dados sensíveis no momento.';
        resultEl.classList.remove('hidden');
        resultEl.innerHTML = '<div style="padding:10px 12px; border-radius:8px; border:1px solid #ef4444; color:#b91c1c; font-size:12.5px;">' + escapeHtml(msg) + '</div>';
      }
    );
  }

  /**
   * Abre o Modal de Dossiê Funcional Completo
   */
  function abrirDossieModal(nomeOuMatricula) {
    limparTimerRevelacaoPii();
    var modal = document.getElementById('modalDossieServidor');
    var modalNome = document.getElementById('modalDossieServidorNome');
    var modalConteudo = document.getElementById('modalDossieServidorConteudo');

    if (!modal || !modalConteudo) return;

    var dossie = null;
    var todos = carregarTodosDossies();
    var termoNorm = normalizarTexto(nomeOuMatricula);

    for (var i = 0; i < todos.length; i++) {
      if (normalizarTexto(todos[i].nome) === termoNorm || todos[i].matriculas.some(function(m) { return normalizarMatricula(m) === normalizarMatricula(nomeOuMatricula); })) {
        dossie = todos[i];
        break;
      }
    }

    if (!dossie) return;
    servidorModalAtivo = dossie;

    if (modalNome) modalNome.textContent = dossie.nome;

    var roleAtual = obterRoleUsuarioAtual();
    var piiMask = window.OlymposPiiMask;
    var auditoria = dossie.auditoria;
    var vinculosHtml = dossie.vinculos.map(function(v, idx) {
      var matExibicao = v.matricula
        ? (piiMask && typeof piiMask.maskMatricula === 'function' ? piiMask.maskMatricula(v.matricula, roleAtual) : v.matricula)
        : 'Não informada';
      return '<div style="background: var(--bg-surface); padding: 14px; border: 1px solid var(--border-hairline); border-radius: 8px; margin-bottom: 10px;">' +
        '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">' +
          '<span class="pill-badge pill-gold">Vínculo #' + (idx + 1) + ' • ' + escapeHtml(v.ente) + '</span>' +
          '<span style="font-size: 12px; font-weight: 700; color: var(--text-muted);">Matrícula: ' + escapeHtml(matExibicao) + '</span>' +
        '</div>' +
        '<div style="font-size: 1.05rem; font-weight: 700; color: var(--text-main); margin-bottom: 4px;">' + escapeHtml(v.cargo) + (v.funcao && v.funcao !== v.cargo ? (' (' + escapeHtml(v.funcao) + ')') : '') + '</div>' +
        '<div style="font-size: 13px; color: var(--text-secondary); line-height: 1.6;">' +
          '<div>' + (window.OlymposIcons ? window.OlymposIcons.ui('olymposLogo') : '') + ' <strong>Lotação:</strong> ' + escapeHtml(v.lotacao) + '</div>' +
          '<div>' + (window.OlymposIcons ? window.OlymposIcons.ui('calendar') : '') + ' <strong>Ref. Transparência:</strong> ' + escapeHtml(v.mesReferencia || dossie.mesReferencia || 'N/I') + ' • Regime: ' + escapeHtml(v.regime) + '</div>' +
          '<div>' + (window.OlymposIcons ? window.OlymposIcons.ui('clock') : '') + ' <strong>Jornada Estimada:</strong> ' + escapeHtml(v.cargaHorariaTexto) + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    var podeRevelarPii = piiMask && typeof piiMask.canRevealSensitivePii === 'function' && piiMask.canRevealSensitivePii(roleAtual);
    var piiBoxHtml = podeRevelarPii
      ? '<div id="piiRevealBoxDossie" style="margin-top: 14px; padding: 14px; background: var(--bg-tonal); border: 1px dashed var(--border-hairline); border-radius: 8px;">' +
          '<div style="font-size: 13px; font-weight: 700; margin-bottom: 6px;">Decifração Pontual LGPD (Cofre Supabase pgcrypto)</div>' +
          '<label for="inputJustificativaPiiDossie" style="display:block; font-size:12px; color:var(--text-secondary); margin-bottom:6px;">Justificativa obrigatória da consulta (registrada em <code>audit_logs</code>):</label>' +
          '<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
            '<input type="text" id="inputJustificativaPiiDossie" class="input-clean" style="flex:1 1 240px;" placeholder="Ex.: Conferência de portaria / acúmulo funcional..." />' +
            '<button type="button" id="btnRevelarPiiDossie" class="btn btn-secondary btn-sm">Revelar dados sensíveis (Auditado)</button>' +
          '</div>' +
          '<div id="piiRevealedResultDossie" class="hidden" aria-live="polite" style="margin-top: 10px;"></div>' +
        '</div>'
      : '';

    var boxColor = auditoria.licito ? '#10B981' : '#EF4444';

    modalConteudo.innerHTML = '<div style="margin-bottom: 16px;">' +
      '<div style="display: flex; flex-wrap: wrap; gap: 12px; font-size: 13px; margin-bottom: 14px; padding: 10px 14px; background: var(--bg-tonal); border-radius: 8px; border: 1px solid var(--border-hairline);">' +
        '<span>CPF: <strong>*** (Protegido pela LGPD)</strong></span>' +
        '<span>•</span>' +
        '<span>Ref. Transparência: <strong>' + escapeHtml(dossie.mesReferencia || 'N/I') + '</strong></span>' +
        '<span>•</span>' +
        '<span>Total de Vínculos: <strong>' + dossie.vinculos.length + '</strong></span>' +
        '<span>•</span>' +
        '<span>Jornada Est. Acumulada: <strong>' + dossie.cargaHorariaTotal + 'h semanais</strong></span>' +
      '</div>' +

      '<h5 style="margin: 0 0 10px 0; font-size: 14px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">Vínculos Funcionais Identificados</h5>' +
      vinculosHtml +
      piiBoxHtml +

      '<div style="margin-top: 14px; padding: 12px 16px; background: var(--bg-surface); border-left: 4px solid ' + boxColor + '; border-radius: 6px; font-size: 13px;">' +
        '<div style="font-weight: 700; margin-bottom: 4px; color: var(--text-main);">Auditoria Constitucional de Acúmulo (CF/88 Art. 37, XVI)</div>' +
        '<div style="color: var(--text-secondary); line-height: 1.5;">' + escapeHtml(auditoria.parecer) + '</div>' +
      '</div>' +
    '</div>';

    var btnRevelar = document.getElementById('btnRevelarPiiDossie');
    if (btnRevelar) {
      btnRevelar.addEventListener('click', function() {
        revelarPiiAuditadoModal(dossie);
      });
    }

    modal.classList.remove('hidden');
  }

  function fecharDossieModal() {
    limparTimerRevelacaoPii();
    var modal = document.getElementById('modalDossieServidor');
    if (modal) modal.classList.add('hidden');
    servidorModalAtivo = null;
  }

  function copiarFichaDossie() {
    if (!servidorModalAtivo) return;
    var d = servidorModalAtivo;
    var roleAtual = obterRoleUsuarioAtual();
    var piiMask = window.OlymposPiiMask;
    var mats = d.matriculas.map(function(m) {
      return (piiMask && typeof piiMask.maskMatricula === 'function') ? piiMask.maskMatricula(m, roleAtual) : m;
    });
    var texto = '========================================\n' +
      'DOSSIÊ FUNCIONAL INTEGRADO — HUB OLYMPOS\n' +
      '========================================\n' +
      'Servidor: ' + d.nome + '\n' +
      'CPF: *** (Protegido pela LGPD)\n' +
      'Ref. Transparência: ' + (d.mesReferencia || 'N/I') + '\n' +
      'Matrícula(s): ' + (mats.join(', ') || 'N/I') + '\n' +
      'Total de Vínculos: ' + d.vinculos.length + '\n\n' +
      '--- VÍNCULOS REGISTRADOS ---\n';

    d.vinculos.forEach(function(v, idx) {
      var mExib = (piiMask && typeof piiMask.maskMatricula === 'function') ? piiMask.maskMatricula(v.matricula, roleAtual) : v.matricula;
      texto += '\n[Vínculo #' + (idx + 1) + ']\n' +
        'Ente: ' + v.ente + '\n' +
        'Matrícula: ' + (mExib || 'N/I') + '\n' +
        'Cargo: ' + v.cargo + '\n' +
        'Quadro: ' + v.quadro + '\n' +
        'Lotação: ' + v.lotacao + '\n' +
        'Ref. Transparência: ' + (v.mesReferencia || d.mesReferencia || 'N/I') + '\n';
    });

    texto += '\n--- AUDITORIA CF/88 ART. 37, XVI ---\n' +
      d.auditoria.parecer + '\n' +
      '========================================\n';

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(function() {
        if (window.OlymposApp && window.OlymposApp.showToast) {
          window.OlymposApp.showToast('Ficha do servidor copiada para a área de transferência!');
        }
      });
    }
  }

  /**
   * Exporta resultado atual para CSV (LGPD: zero CPF e matrículas mascaradas por perfil)
   */
  function exportarCsv() {
    if (!listaFiltradaCache || listaFiltradaCache.length === 0) {
      if (window.OlymposApp && window.OlymposApp.showToast) {
        window.OlymposApp.showToast('Nenhum registro para exportar.', true);
      }
      return;
    }

    var roleAtual = obterRoleUsuarioAtual();
    var piiMask = window.OlymposPiiMask;
    var csvRows = [];
    csvRows.push(['Nome', 'Matrículas', 'Ente(s)', 'Cargo Principal', 'Ref. Transparência', 'Lotação Principal', 'Parecer CF88'].map(function(c) {
      return '"' + String(c).replace(/"/g, '""') + '"';
    }).join(';'));

    listaFiltradaCache.forEach(function(d) {
      var mats = d.matriculas.map(function(m) {
        return (piiMask && typeof piiMask.maskMatricula === 'function') ? piiMask.maskMatricula(m, roleAtual) : m;
      });
      var row = [
        d.nome,
        mats.join(', '),
        d.entes.join(' | '),
        d.cargos[0] || '',
        d.mesReferencia || 'N/I',
        d.lotacoes[0] || '',
        d.auditoria.badgeTexto + ' - ' + d.auditoria.parecer
      ];
      csvRows.push(row.map(function(c) {
        return '"' + String(c).replace(/"/g, '""') + '"';
      }).join(';'));
    });

    var blob = new Blob(['\uFEFF' + csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'servidores_olympos_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * Exporta catálogo atual para JSON
   */
  function exportarJson() {
    if (!listaFiltradaCache || listaFiltradaCache.length === 0) {
      if (window.OlymposApp && window.OlymposApp.showToast) {
        window.OlymposApp.showToast('Nenhum registro para exportar.', true);
      }
      return;
    }

    var blob = new Blob([JSON.stringify(listaFiltradaCache, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'servidores_olympos_' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * Inicialização do módulo (Idempotente)
   */
  function init() {
    var viewSection = document.getElementById('page-servidores');
    if (!viewSection) return;

    // Vincula eventos se ainda não vinculados
    var buscaInput = document.getElementById('servidorBuscaInput');
    if (buscaInput && !buscaInput._bound) {
      buscaInput._bound = true;
      buscaInput.addEventListener('input', function() {
        var valor = this.value;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function() {
          termoBusca = valor;
          atualizarConsultaCompleta();
        }, 200);
      });
    }

    var btnLimpar = document.getElementById('btnLimparBuscaServidores');
    if (btnLimpar && !btnLimpar._bound) {
      btnLimpar._bound = true;
      btnLimpar.addEventListener('click', function() {
        termoBusca = '';
        if (buscaInput) buscaInput.value = '';
        atualizarConsultaCompleta();
      });
    }

    // Novos Selects Dropdown (M3)
    var selEnte = document.getElementById('filtroEnteSelect') || document.getElementById('servidorFiltroEnteSelect');
    if (selEnte && !selEnte._bound) {
      selEnte._bound = true;
      selEnte.addEventListener('change', function() {
        filtroEnte = selEnte.value || 'todos';
        atualizarConsultaCompleta();
      });
    }

    var selQuadro = document.getElementById('filtroQuadroSelect') || document.getElementById('servidorFiltroQuadroSelect');
    if (selQuadro && !selQuadro._bound) {
      selQuadro._bound = true;
      selQuadro.addEventListener('change', function() {
        filtroCargo = selQuadro.value || 'todos';
        atualizarConsultaCompleta();
      });
    }

    var selRegime = document.getElementById('filtroRegimeSelect') || document.getElementById('servidorFiltroRegimeSelect');
    if (selRegime && !selRegime._bound) {
      selRegime._bound = true;
      selRegime.addEventListener('change', function() {
        filtroRegime = selRegime.value || 'todos';
        atualizarConsultaCompleta();
      });
    }

    var selVinculos = document.getElementById('filtroVinculosSelect') || document.getElementById('servidorFiltroVinculosSelect');
    if (selVinculos && !selVinculos._bound) {
      selVinculos._bound = true;
      selVinculos.addEventListener('change', function() {
        filtroVinculos = selVinculos.value || 'todos';
        atualizarConsultaCompleta();
      });
    }

    var selOrdem = document.getElementById('filtroOrdemServidoresSelect');
    if (selOrdem && !selOrdem._bound) {
      selOrdem._bound = true;
      selOrdem.addEventListener('change', function() {
        ordenacaoAtiva = selOrdem.value || 'nome_asc';
        atualizarConsultaCompleta();
      });
    }

    var tblServ = document.getElementById('tabelaServidoresGeral');
    if (tblServ && !tblServ._sortBound) {
      tblServ._sortBound = true;
      tblServ.querySelectorAll('th[data-sort-col]').forEach(function(th) {
        var toggleCol = function() {
          var col = th.getAttribute('data-sort-col') || 'nome';
          var cur = String(ordenacaoAtiva || 'nome_asc');
          var defaultDir = (col === 'vinculos' || col === 'referencia') ? 'desc' : 'asc';
          if (cur === col + '_asc') ordenacaoAtiva = col + '_desc';
          else if (cur === col + '_desc') ordenacaoAtiva = col + '_asc';
          else ordenacaoAtiva = col + '_' + defaultDir;
          if (selOrdem && Array.from(selOrdem.options).some(function(o) { return o.value === ordenacaoAtiva; })) {
            selOrdem.value = ordenacaoAtiva;
          }
          atualizarConsultaCompleta();
        };
        th.addEventListener('click', toggleCol);
        th.addEventListener('keydown', function(ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            toggleCol();
          }
        });
      });
    }

    // Filtros de Ente (Fallback pills / data attributes)
    document.querySelectorAll('[data-filtro-ente]').forEach(function(btn) {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', function() {
          document.querySelectorAll('[data-filtro-ente]').forEach(function(b) { b.classList.remove('active'); });
          this.classList.add('active');
          filtroEnte = this.getAttribute('data-filtro-ente') || 'todos';
          atualizarConsultaCompleta();
        });
      }
    });

    // Filtros de Cargo/Quadro
    document.querySelectorAll('[data-filtro-cargo]').forEach(function(btn) {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', function() {
          document.querySelectorAll('[data-filtro-cargo]').forEach(function(b) { b.classList.remove('active'); });
          this.classList.add('active');
          filtroCargo = this.getAttribute('data-filtro-cargo') || 'todos';
          atualizarConsultaCompleta();
        });
      }
    });

    // Filtros de Regime
    document.querySelectorAll('[data-filtro-regime]').forEach(function(btn) {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', function() {
          document.querySelectorAll('[data-filtro-regime]').forEach(function(b) { b.classList.remove('active'); });
          this.classList.add('active');
          filtroRegime = this.getAttribute('data-filtro-regime') || 'todos';
          atualizarConsultaCompleta();
        });
      }
    });

    // Filtros de Vínculos / CF/88
    document.querySelectorAll('[data-filtro-vinculos]').forEach(function(btn) {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', function() {
          document.querySelectorAll('[data-filtro-vinculos]').forEach(function(b) { b.classList.remove('active'); });
          this.classList.add('active');
          filtroVinculos = this.getAttribute('data-filtro-vinculos') || 'todos';
          atualizarConsultaCompleta();
        });
      }
    });

    // Botões de Exportação e Impressão
    var btnCsv = document.getElementById('btnExportarServidoresCsv');
    if (btnCsv && !btnCsv._bound) {
      btnCsv._bound = true;
      btnCsv.addEventListener('click', exportarCsv);
    }
    var btnJson = document.getElementById('btnExportarServidoresJson');
    if (btnJson && !btnJson._bound) {
      btnJson._bound = true;
      btnJson.addEventListener('click', exportarJson);
    }
    var btnPrint = document.getElementById('btnImprimirServidores');
    if (btnPrint && !btnPrint._bound) {
      btnPrint._bound = true;
      btnPrint.addEventListener('click', function() { window.print(); });
    }

    // Modal Events
    var btnCloseModal = document.getElementById('closeModalDossieServidorBtn');
    if (btnCloseModal && !btnCloseModal._bound) {
      btnCloseModal._bound = true;
      btnCloseModal.addEventListener('click', fecharDossieModal);
    }
    var btnFecharModal = document.getElementById('btnFecharModalDossie');
    if (btnFecharModal && !btnFecharModal._bound) {
      btnFecharModal._bound = true;
      btnFecharModal.addEventListener('click', fecharDossieModal);
    }
    var btnCopiar = document.getElementById('btnCopiarFichaDossie');
    if (btnCopiar && !btnCopiar._bound) {
      btnCopiar._bound = true;
      btnCopiar.addEventListener('click', copiarFichaDossie);
    }
    var btnImprimirDossie = document.getElementById('btnImprimirFichaDossie');
    if (btnImprimirDossie && !btnImprimirDossie._bound) {
      btnImprimirDossie._bound = true;
      btnImprimirDossie.addEventListener('click', function() { window.print(); });
    }

    // Modal Backdrop Click
    var modalBackdrop = document.getElementById('modalDossieServidor');
    if (modalBackdrop && !modalBackdrop._bound) {
      modalBackdrop._bound = true;
      modalBackdrop.addEventListener('click', function(e) {
        if (e.target === modalBackdrop) {
          fecharDossieModal();
        }
      });
    }

    // Inicia KPIs com traços (--) e exibe estado de carregamento sem valores estáticos intermediários
    zerarKpis();
    exibirCarregando();

    // Carrega a base consolidada via Supabase SSOT (rpc_buscar_servidores_paginado) ou fallback compactado
    if (window.OlymposServidores && typeof window.OlymposServidores.carregarBaseConsolidadaAsync === 'function') {
      window.OlymposServidores.carregarBaseConsolidadaAsync().then(function() {
        atualizarConsultaCompleta();
      }).catch(function(err) {
        var tbody = document.getElementById('tabelaServidoresGeralBody');
        var todos = carregarTodosDossies();
        if (todos && todos.length > 0) {
          atualizarConsultaCompleta();
          return;
        }
        if (tbody) {
          tbody.innerHTML = '<tr><td colspan="8" class="text-center" style="padding: 24px;">' +
            '<div style="color: var(--danger); margin-bottom: 8px;">Falha ao consultar servidores (' + escapeHtml(err && err.message ? err.message : 'erro de rede') + ').</div>' +
            '<button type="button" class="btn btn-secondary btn-sm" id="btnRetryServidoresSSOT">Tentar novamente</button>' +
          '</td></tr>';
          var btnRetry = document.getElementById('btnRetryServidoresSSOT');
          if (btnRetry) {
            btnRetry.addEventListener('click', function() { init(); });
          }
        }
      });
    } else {
      atualizarConsultaCompleta();
    }
  }

  return {
    init: init,
    zerarKpis: zerarKpis,
    exibirCarregando: exibirCarregando,
    carregarTodosDossies: carregarTodosDossies,
    filtrarDossies: filtrarDossies,
    abrirDossieModal: abrirDossieModal,
    fecharDossieModal: fecharDossieModal,
    exportarCsv: exportarCsv,
    exportarJson: exportarJson,
    limparTodosFiltros: limparTodosFiltros
  };
})();
