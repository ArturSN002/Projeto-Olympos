/**
 * Hub Olympos V5.9 — Página Modular: Certificados & Declarações (A Lira de Orfeu)
 * Criação dinâmica de abas, campos Nota/CH com ECDSA, gestão de participantes e 3 gatilhos independentes.
 */
import { closeModal, openModal } from '../core/modalManager';

interface BoundElement extends HTMLElement {
  _bound?: boolean;
  _sortBound?: boolean;
}

let catalog: Array<{ id: string; nome: string; abas: string[] }> = [];
let isCatalogLoaded = false;
let currentParticipants: Array<Record<string, any>> = [];
let currentMetadata: Record<string, any> = {};
let sortModeParticipantes = 'linha_asc';
let paginaParticipantes = 1;
const ITENS_PARTICIPANTES_POR_PAGINA = 20;

function init(): void {
  bindEvents();
  const consulta = /[?&](?:v|cert_token|token|cert|id)=/i.test(location.hash);
  document.getElementById('page-certificados')?.classList.toggle('validacao-publica', consulta);
  if (!consulta && window.OlymposApp?.getSession?.() && !isCatalogLoaded) carregarCatalogo();
  void verificarTokenUrl();
}

async function verificarTokenUrl(): Promise<void> {
  document.getElementById('liraCryptoValidationBadge')?.remove();

  const hash = String(window.location.hash || '');
  const hashQuery = hash.indexOf('?') !== -1 ? hash.slice(hash.indexOf('?') + 1) : '';
  const searchQuery = String(window.location.search || '').replace(/^\?/, '');

  let token = '';
  let fromHash = false;
  let isExplicitCertParam = false;

  if (hashQuery) {
    const hashParams = new URLSearchParams(hashQuery);
    const tHash = hashParams.get('cert_token') || hashParams.get('v') || hashParams.get('token') || hashParams.get('cert') || hashParams.get('id') || '';
    if (tHash) {
      token = tHash.trim();
      fromHash = true;
      isExplicitCertParam = hashParams.has('cert_token');
    }
  }

  if (!token && searchQuery) {
    const searchParams = new URLSearchParams(searchQuery);
    if (searchParams.has('cert_token')) {
      token = String(searchParams.get('cert_token') || '').trim();
      isExplicitCertParam = true;
    } else if (searchParams.has('v')) {
      const candidate = String(searchParams.get('v') || '').trim();
      if (/^[A-Za-z0-9\-_]{12,}\.[A-Za-z0-9\-_]{12,}$/.test(candidate)) token = candidate;
    }
  }

  if (!token) {
    if (document.getElementById('page-certificados')?.classList.contains('validacao-publica')) exibirBadgeAutenticidade(null);
    return;
  }
  if (!fromHash && !isExplicitCertParam && !/^[A-Za-z0-9\-_]{12,}\.[A-Za-z0-9\-_]{12,}$/.test(token)) return;

  if (window.OlymposCertificadosCrypto) {
    const res = await window.OlymposCertificadosCrypto.verificarCertificadoOffline(token);
    if (location.hash === hash) exibirBadgeAutenticidade(res);
  }
}

function exibirBadgeAutenticidade(resultado: any): void {
  const container = document.getElementById('page-certificados');
  if (!container) return;

  let badge = document.getElementById('liraCryptoValidationBadge');
  if (!badge) {
    badge = document.createElement('div');
    badge.setAttribute('role', 'status');
    badge.id = 'liraCryptoValidationBadge';
    badge.style.cssText =
      'position:relative; padding:14px 40px 14px 14px; margin-bottom:16px; border-radius:10px; font-size:13px; line-height:1.5; display:block;';
    if (container.firstChild) container.insertBefore(badge, container.firstChild);
    else container.appendChild(badge);
  }

  const closeBtnHtml =
    '<button type="button" id="liraCryptoValidationCloseBtn" aria-label="Fechar aviso de verificação" style="position:absolute; top:8px; right:10px; background:transparent; border:none; color:inherit; cursor:pointer; font-size:16px; line-height:1; opacity:0.75;">×</button>';
  const esc = (v: unknown) => (window.OlymposApp ? window.OlymposApp.escapeHtml(v) : String(v || '--'));

  if (resultado && resultado.valido) {
    const c = resultado.certificado || {};
    badge.className = 'pill-badge pill-green';
    badge.innerHTML =
      closeBtnHtml +
      `<strong>${window.OlymposIcons ? window.OlymposIcons.ui('check') : ''} Certificado Autêntico Verificado</strong><br>` +
      `Titular: <strong>${esc(c.recipient_name || '--')}</strong> • ` +
      `Evento: <strong>${esc(c.event_name || '--')}</strong> • ` +
      `Carga Horária: <strong>${c.hours || '--'}h</strong> • ` +
      `ID: <code>${esc(c.cert_id || '--')}</code> ` +
      `<span style="font-size:11px;opacity:0.8;">(validado offline em ${resultado.tempoMs || '<2'}ms)</span>`;
  } else {
    badge.className = 'pill-badge pill-amber';
    badge.innerHTML =
      closeBtnHtml +
      `<strong>${window.OlymposIcons ? window.OlymposIcons.ui('alertTriangle') : ''} Assinatura Inválida ou Não Reconhecida</strong><br>` +
      'O token fornecido não pôde ser autenticado pela chave pública institucional da SMEB Ceará-Mirim/RN.';
  }

  document.getElementById('liraCryptoValidationCloseBtn')?.addEventListener('click', () => {
    if (container.classList.contains('validacao-publica')) location.hash = 'visao-geral';
    else badge?.remove();
  });
}

function bindEvents(): void {
  const bind = (id: string, evt: string, fn: EventListener) => {
    const el = document.getElementById(id) as BoundElement | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener(evt, fn);
    }
  };

  bind('liraPlanilhaSelect', 'change', handlePlanilhaChange);
  bind('liraAbaSelect', 'change', carregarParticipantesAba);
  bind('liraHigienizarBtn', 'click', executarHigienizacao);
  bind('liraGerarPdfsBtn', 'click', () => { void executarGerarPdfs(); });
  bind('liraEnviarEmailsBtn', 'click', () => { void executarEnviarEmails(); });
  bind('liraExecutarBtn', 'click', () => { void executarLoteLira(); });
  bind('liraNovaAbaBtn', 'click', abrirModalNovaAba);
  bind('closeModalLiraNovaAbaBtn', 'click', fecharModalNovaAba);
  bind('btnCancelarNovaAbaLira', 'click', fecharModalNovaAba);
  bind('formLiraNovaAba', 'submit', salvarNovaAba);
  bind('liraFormQuickAdd', 'submit', adicionarParticipanteRapido);
  bind('liraColarLoteBtn', 'click', abrirModalColarLote);
  bind('closeModalLiraColarLoteBtn', 'click', fecharModalColarLote);
  bind('btnCancelarLiraColarLote', 'click', fecharModalColarLote);
  bind('btnProcessarLiraColarLote', 'click', processarColarLote);
  bind('liraRecarregarParticipantesBtn', 'click', carregarParticipantesAba);

  const selSort = document.getElementById('liraSortParticipantesSelect') as (HTMLSelectElement & BoundElement) | null;
  if (selSort && !selSort._bound) {
    selSort._bound = true;
    selSort.addEventListener('change', () => {
      sortModeParticipantes = selSort.value || 'linha_asc';
      paginaParticipantes = 1;
      renderizarPaginaParticipantes();
    });
  }

  const tblLira = document.getElementById('liraTabelaParticipantes') as BoundElement | null;
  if (tblLira && !tblLira._sortBound) {
    tblLira._sortBound = true;
    tblLira.querySelectorAll<HTMLElement>('th[data-lira-sort]').forEach((th) => {
      const toggleLira = () => {
        const col = th.getAttribute('data-lira-sort') || 'linha';
        const defDir = col === 'nota' || col === 'carga' ? 'desc' : 'asc';
        if (sortModeParticipantes === `${col}_asc`) sortModeParticipantes = `${col}_desc`;
        else if (sortModeParticipantes === `${col}_desc`) sortModeParticipantes = `${col}_asc`;
        else sortModeParticipantes = `${col}_${defDir}`;
        if (selSort && Array.from(selSort.options).some((o) => o.value === sortModeParticipantes)) {
          selSort.value = sortModeParticipantes;
        }
        paginaParticipantes = 1;
        renderizarPaginaParticipantes();
      };
      th.querySelector('button')?.addEventListener('click', toggleLira);
    });
  }
}

let cotaEnvio: number | undefined;
let leituraParticipantes = 0;
function orientarEmissao(aviso?: string): void {
  const pronta = !aviso && currentParticipants.length > 0;
  const semCota = cotaEnvio !== undefined && cotaEnvio <= 0;
  const mensagem = aviso || (!pronta ? 'Selecione uma aba com participantes para gerar os documentos.'
    : semCota ? 'Sem cota de e-mail. Você ainda pode gerar e revisar os PDFs.'
    : 'Gere e revise os documentos antes de enviar os e-mails.');
  const ajuda = document.getElementById('liraProximaAcao');
  if (ajuda) ajuda.textContent = mensagem;
  for (const id of ['liraGerarPdfsBtn','liraEnviarEmailsBtn','liraExecutarBtn']) {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (!btn) continue;
    btn.disabled = !pronta || (id !== 'liraGerarPdfsBtn' && semCota);
    btn.setAttribute('aria-describedby','liraProximaAcao');
  }
}

function carregarCatalogo(): void {
  const planSelect = document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null;
  if (!planSelect) return;
  leituraParticipantes++;
  currentParticipants = [];
  atualizarBadgeCota(undefined);
  orientarEmissao('Consultando planilhas…');
  planSelect.innerHTML = '<option value="">Carregando planilhas de eventos...</option>';

  window.OlymposApi.chamar(
    'certificados_catalogo',
    {},
    (res: any) => {
      catalog = Array.isArray(res) ? res : (res && res.planilhas) || [];
      isCatalogLoaded = true;
      planSelect.replaceChildren();

      if (res && res.cotaRestante !== undefined) atualizarBadgeCota(res.cotaRestante);

      if (catalog.length === 0) {
        planSelect.innerHTML = '<option value="">Nenhuma planilha encontrada</option>';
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
    },
    (err: any) => {
      planSelect.innerHTML = '<option value="">Falha ao listar planilhas</option>';
      orientarEmissao('Não foi possível consultar as planilhas. Tente atualizar novamente.');
      window.OlymposApp?.showToast?.(`Erro ao consultar eventos: ${err?.message || 'falha'}`, true);
    }
  );
}

function atualizarBadgeCota(cota: number | undefined): void {
  const badge = document.getElementById('liraCotaBadge');
  if (!badge) return;
  cotaEnvio = cota;
  orientarEmissao();
  badge.textContent = cota === undefined ? 'Limite de envio não informado' : `Envios disponíveis · ${cota}`;
  badge.className = cota !== undefined && cota <= 10 ? 'pill-badge pill-amber' : 'pill-badge pill-blue';
}

function handlePlanilhaChange(): void {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const abaSelect = document.getElementById('liraAbaSelect') as HTMLSelectElement | null;
  if (!abaSelect) return;
  abaSelect.replaceChildren();

  const found = catalog.find((c) => c.id === planId);
  if (!found || !found.abas || !found.abas.length) {
    leituraParticipantes++;
    abaSelect.innerHTML = '<option value="">Nenhuma aba disponível</option>';
    renderizarTabelaParticipantes([]);
    return;
  }

  found.abas.forEach((aba, idx) => {
    const opt = document.createElement('option');
    opt.value = aba;
    opt.textContent = aba;
    if (idx === 0) opt.selected = true;
    abaSelect.appendChild(opt);
  });

  carregarParticipantesAba();
}

function carregarParticipantesAba(): void {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';
  const consulta = ++leituraParticipantes;
  currentParticipants = [];
  orientarEmissao(planId && sheetName ? 'Consultando participantes…' : 'Escolha uma planilha e uma aba.');
  const contagem = document.getElementById('liraParticipantesContagem');
  const tbody = document.getElementById('liraTabelaParticipantesBody');

  if (!planId || !sheetName) {
    if (contagem) contagem.textContent = 'Nenhuma aba selecionada';
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-muted text-center" style="padding: 24px;">Selecione uma planilha e aba para carregar os participantes.</td></tr>';
    return;
  }

  if (contagem) contagem.textContent = `Carregando participantes da aba ${sheetName}...`;
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-muted text-center" style="padding: 24px;">Lendo registros da planilha...</td></tr>';

  window.OlymposApi.chamar(
    'certificados_listar_participantes',
    { spreadsheetId: planId, sheetName },
    (res: any) => {
      if (consulta !== leituraParticipantes) return;
      if (res && res.ok) {
        currentMetadata = res.metadados || {};
        currentParticipants = res.participantes || [];
        renderizarTabelaParticipantes(currentParticipants);
      } else {
        orientarEmissao('Não foi possível ler a aba selecionada.');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="text-danger text-center" style="padding: 20px;">${(res && res.mensagem) || 'Erro ao carregar participantes.'}</td></tr>`;
        if (contagem) contagem.textContent = 'Erro ao ler aba';
      }
    },
    (err: any) => {
      if (consulta !== leituraParticipantes) return;
      orientarEmissao('Falha na consulta. Atualize a lista de participantes.');
      const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
      if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="text-danger text-center" style="padding: 20px;">Falha: ${msg}</td></tr>`;
      if (contagem) contagem.textContent = 'Falha na conexão';
    }
  );
}

function ordenarParticipantesLista(lista: Array<Record<string, any>>): Array<Record<string, any>> {
  const modo = String(sortModeParticipantes || 'linha_asc');
  const cmp = (a: unknown, b: unknown) =>
    String(a || '').localeCompare(String(b || ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
  const parseNum = (v: unknown) => {
    const m = String(v || '').replace(',', '.').match(/\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : -1;
  };
  const copia = (lista || []).slice();
  copia.sort((a, b) => {
    if (modo === 'linha_desc') return Number(b.linha || 0) - Number(a.linha || 0);
    if (modo === 'nome_asc') return cmp(a.nome, b.nome);
    if (modo === 'nome_desc') return cmp(b.nome, a.nome);
    if (modo === 'email_asc') return cmp(a.email, b.email);
    if (modo === 'email_desc') return cmp(b.email, a.email);
    if (modo === 'nota_desc') return parseNum(b.nota) - parseNum(a.nota) || cmp(a.nome, b.nome);
    if (modo === 'nota_asc') return parseNum(a.nota) - parseNum(b.nota) || cmp(a.nome, b.nome);
    if (modo === 'carga_desc') return parseNum(b.cargaHoraria || currentMetadata.period) - parseNum(a.cargaHoraria || currentMetadata.period) || cmp(a.nome, b.nome);
    if (modo === 'carga_asc') return parseNum(a.cargaHoraria || currentMetadata.period) - parseNum(b.cargaHoraria || currentMetadata.period) || cmp(a.nome, b.nome);
    if (modo === 'status_asc') return cmp(a.emailStatus || 'Não enviado', b.emailStatus || 'Não enviado') || cmp(a.nome, b.nome);
    if (modo === 'status_desc') return cmp(b.emailStatus || 'Não enviado', a.emailStatus || 'Não enviado') || cmp(a.nome, b.nome);
    return Number(a.linha || 0) - Number(b.linha || 0);
  });
  return copia;
}

function atualizarIndicadoresSortParticipantes(): void {
  const tbl = document.getElementById('liraTabelaParticipantes');
  if (!tbl) return;
  const [colAtiva, dirRaw] = String(sortModeParticipantes || 'linha_asc').split('_');
  const dirAtiva = dirRaw === 'desc' ? 'descending' : 'ascending';
  tbl.querySelectorAll<HTMLElement>('th[data-lira-sort]').forEach((th) => {
    const c = th.getAttribute('data-lira-sort');
    const ind = th.querySelector('.th-sort-indicator');
    if (c === colAtiva) {
      th.setAttribute('aria-sort', dirAtiva);
      if (ind) ind.textContent = dirAtiva === 'ascending' ? '▲' : '▼';
    } else {
      th.setAttribute('aria-sort', 'none');
      if (ind) ind.textContent = '↕';
    }
  });
}

function renderizarPaginaParticipantes(): void {
  const tbody = document.getElementById('liraTabelaParticipantesBody');
  const contagem = document.getElementById('liraParticipantesContagem');
  const pagBar = document.getElementById('certificadosPaginacaoBar');
  if (!tbody) return;

  const lista = ordenarParticipantesLista(currentParticipants || []);
  atualizarIndicadoresSortParticipantes();
  if (lista.length === 0) {
    if (contagem) contagem.textContent = `Nenhum participante${currentMetadata.eventName ? ` • Evento: ${currentMetadata.eventName}` : ''}`;
    if (pagBar) pagBar.classList.add('hidden');
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted text-center" style="padding: 24px;">Nenhum participante cadastrado nesta aba. Use o formulário acima ou "Colar em Lote".</td></tr>';
    return;
  }

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(lista, paginaParticipantes, ITENS_PARTICIPANTES_POR_PAGINA)
      : { items: lista, paginaAtual: 1, totalPaginas: 1, totalItens: lista.length, inicio: 1, fim: lista.length };
  paginaParticipantes = pag.paginaAtual;

  if (contagem) {
    contagem.textContent = `Exibindo ${pag.inicio}–${pag.fim} de ${lista.length} participante${lista.length === 1 ? '' : 's'}${currentMetadata.eventName ? ` • Evento: ${currentMetadata.eventName}` : ''}`;
  }

  const esc = window.OlymposApp?.escapeHtml || ((s: unknown) => String(s || ''));
  let html = '';

  pag.items.forEach((p: Record<string, any>) => {
    const pdfCell = p.pdfUrl
      ? `<a href="${esc(p.pdfUrl)}" target="_blank" rel="noopener" class="folder-chip" style="font-size:11px; padding:3px 8px;">PDF Oficial ↗</a>`
      : '<span class="text-muted">Pendente</span>';

    let statusCell = '<span class="text-muted">Não enviado</span>';
    if (p.emailStatus === 'Enviado') {
      statusCell = `<span class="pill-badge pill-green" style="font-size:11px;">${window.OlymposIcons ? window.OlymposIcons.ui('check') : ''} Enviado</span>`;
    } else if (p.emailStatus && String(p.emailStatus).startsWith('Erro')) {
      statusCell = `<span class="pill-badge pill-amber" style="font-size:11px;" title="${esc(p.emailStatus)}">${window.OlymposIcons ? window.OlymposIcons.ui('alertTriangle') : ''} Erro Envio</span>`;
    } else if (p.emailStatus) {
      statusCell = `<span class="pill-badge pill-gold" style="font-size:11px;" title="${esc(p.emailStatus)}">${esc(String(p.emailStatus).substring(0, 18))}...</span>`;
    }

    html +=
      '<tr>' +
      `<td data-label="Linha" style="font-family:monospace; font-size:11.5px; color:var(--text-muted);">${p.linha || '--'}</td>` +
      `<td data-label="Nome Completo"><strong>${esc(p.nome)}</strong></td>` +
      `<td data-label="E-mail" style="font-size:12px;">${esc(p.email)}</td>` +
      `<td data-label="Nota" style="font-size:12px; text-align:center;">${p.nota ? esc(p.nota) : '<span class="text-muted">--</span>'}</td>` +
      `<td data-label="Carga Horária" style="font-size:12px; text-align:center;">${p.cargaHoraria ? esc(p.cargaHoraria) : `<span class="text-muted">${currentMetadata.period || '--'}</span>`}</td>` +
      `<td data-label="Certificado (PDF)">${pdfCell}</td>` +
      `<td data-label="Status Envio">${statusCell}</td>` +
      '</tr>';
  });

  tbody.innerHTML = html;

  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const pagRes = window.OlymposPagination.renderizarControles({
      barEl: 'certificadosPaginacaoBar',
      containers: 'certificadosPaginacaoControles',
      infoEl: 'certificadosPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual: paginaParticipantes,
      itensPorPagina: ITENS_PARTICIPANTES_POR_PAGINA,
      rotuloItem: 'participantes',
      onPageChange: (novaPagina: number) => {
        paginaParticipantes = novaPagina;
        renderizarPaginaParticipantes();
      }
    });
    paginaParticipantes = pagRes.paginaAtual;
  }
}

function renderizarTabelaParticipantes(participantes: Array<Record<string, any>>): void {
  currentParticipants = Array.isArray(participantes) ? participantes : [];
  orientarEmissao();
  paginaParticipantes = 1;
  renderizarPaginaParticipantes();
}

function adicionarParticipanteRapido(e?: Event): void {
  e?.preventDefault?.();
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';

  if (!planId || !sheetName) {
    window.OlymposApp?.showToast?.('Selecione uma planilha e aba antes de adicionar participantes.', true);
    return;
  }

  const inpNome = document.getElementById('liraQuickNome') as HTMLInputElement | null;
  const inpEmail = document.getElementById('liraQuickEmail') as HTMLInputElement | null;
  const inpNota = document.getElementById('liraQuickNota') as HTMLInputElement | null;
  const inpCarga = document.getElementById('liraQuickCarga') as HTMLInputElement | null;
  const btnAdd = document.getElementById('liraQuickAddBtn') as HTMLButtonElement | null;

  const nome = inpNome ? inpNome.value.trim() : '';
  const email = inpEmail ? inpEmail.value.trim() : '';
  const nota = inpNota ? inpNota.value.trim() : '';
  const cargaHoraria = inpCarga ? inpCarga.value.trim() : '';

  if (!nome || !email) {
    window.OlymposApp?.showToast?.('Preencha o nome completo e o e-mail do participante.', true);
    return;
  }

  if (btnAdd) {
    btnAdd.disabled = true;
    btnAdd.textContent = 'Salvando...';
  }

  window.OlymposApi.chamar(
    'certificados_salvar_participante',
    { spreadsheetId: planId, sheetName, participante: { linha: null, nome, email, nota, cargaHoraria } },
    (res: any) => {
      if (btnAdd) {
        btnAdd.disabled = false;
        btnAdd.textContent = '+ Adicionar';
      }
      if (res && res.ok) {
        if (inpNome) inpNome.value = '';
        if (inpEmail) inpEmail.value = '';
        if (inpNota) inpNota.value = '';
        if (inpCarga) inpCarga.value = '';
        window.OlymposApp?.showToast?.('Participante adicionado com sucesso!');
        carregarParticipantesAba();
      } else {
        window.OlymposApp?.showToast?.(`Erro ao salvar participante: ${(res && res.mensagem) || 'Erro desconhecido'}`, true);
      }
    },
    (err: any) => {
      if (btnAdd) {
        btnAdd.disabled = false;
        btnAdd.textContent = '+ Adicionar';
      }
      window.OlymposApp?.showToast?.(`Falha na requisição: ${err?.message || 'erro'}`, true);
    }
  );
}

function abrirModalNovaAba(): void {
  const modal = document.getElementById('modalLiraNovaAba');
  const feedback = document.getElementById('liraNovaAbaFeedback');
  const form = document.getElementById('formLiraNovaAba') as HTMLFormElement | null;
  feedback?.classList.add('hidden');
  form?.reset();
  if (modal) openModal(modal);
}

function fecharModalNovaAba(): void {
  const modal = document.getElementById('modalLiraNovaAba');
  if (modal) closeModal(modal);
}

function salvarNovaAba(e?: Event): void {
  e?.preventDefault?.();
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const feedback = document.getElementById('liraNovaAbaFeedback');
  const btnSalvar = document.getElementById('btnSalvarNovaAbaLira') as HTMLButtonElement | null;

  if (!planId) {
    window.OlymposApp?.showToast?.('Selecione uma planilha no menu principal antes de criar uma aba.', true);
    return;
  }

  const form = document.getElementById('formLiraNovaAba') as (HTMLFormElement & Record<string, any>) | null;
  if (!form) return;

  const nomeAba = form.nomeAba ? form.nomeAba.value.trim() : '';
  const modalidade = form.modalidade ? form.modalidade.value : 'CERTIFICADO';
  const eventName = form.eventName ? form.eventName.value.trim() : '';
  const templateId = form.templateId ? form.templateId.value.trim() : '';
  const folderId = form.folderId ? form.folderId.value.trim() : '';
  const eventDate = form.eventDate ? form.eventDate.value.trim() : '';
  const period = form.period ? form.period.value.trim() : '40h';
  const responsavel = form.responsavel ? form.responsavel.value.trim() : '';
  const emailContato = form.emailContato ? form.emailContato.value.trim() : '';
  const bonusMessage = form.bonusMessage ? form.bonusMessage.value.trim() : '';

  if (!nomeAba || !eventName || !eventDate) {
    if (feedback) {
      feedback.innerHTML = '<span class="text-danger">Preencha Nome da Aba, Nome do Evento e Data do Evento.</span>';
      feedback.classList.remove('hidden');
    }
    return;
  }

  if (btnSalvar) {
    btnSalvar.disabled = true;
    btnSalvar.textContent = 'Criando aba na planilha...';
  }
  if (feedback) {
    feedback.innerHTML = 'Criando nova aba de evento e estruturando metadados A2:H2...';
    feedback.classList.remove('hidden');
  }

  window.OlymposApi.chamar(
    'certificados_criar_aba',
    {
      spreadsheetId: planId,
      dadosAba: { nomeAba, modalidade, eventName, templateId, folderId, eventDate, period, responsavel, emailContato, bonusMessage }
    },
    (res: any) => {
      if (btnSalvar) {
        btnSalvar.disabled = false;
        btnSalvar.textContent = '+ Criar Aba de Evento';
      }
      if (res && res.ok) {
        fecharModalNovaAba();
        window.OlymposApp?.showToast?.(`Nova aba "${nomeAba}" criada com sucesso!`);
        const found = catalog.find((c) => c.id === planId);
        if (found) {
          found.abas = found.abas || [];
          if (found.abas.indexOf(nomeAba) === -1) found.abas.push(nomeAba);
        }
        const abaSelect = document.getElementById('liraAbaSelect') as HTMLSelectElement | null;
        if (abaSelect) {
          const opt = document.createElement('option');
          opt.value = nomeAba;
          opt.textContent = nomeAba;
          opt.selected = true;
          abaSelect.appendChild(opt);
          abaSelect.value = nomeAba;
        }
        carregarParticipantesAba();
      } else if (feedback) {
        feedback.innerHTML = `<span class="text-danger">Erro: ${(res && res.mensagem) || 'Falha ao criar aba.'}</span>`;
      }
    },
    (err: any) => {
      if (btnSalvar) {
        btnSalvar.disabled = false;
        btnSalvar.textContent = '+ Criar Aba de Evento';
      }
      if (feedback) {
        const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
        feedback.innerHTML = `<span class="text-danger">Falha na chamada: ${msg}</span>`;
      }
    }
  );
}

function abrirModalColarLote(): void {
  const modal = document.getElementById('modalLiraColarLote');
  const textarea = document.getElementById('liraColarLoteTextarea') as HTMLTextAreaElement | null;
  const feedback = document.getElementById('liraColarLoteFeedback');
  if (textarea) textarea.value = '';
  feedback?.classList.add('hidden');
  if (modal) openModal(modal);
}

function fecharModalColarLote(): void {
  const modal = document.getElementById('modalLiraColarLote');
  if (modal) closeModal(modal);
}

function processarColarLote(): void {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';
  const textarea = document.getElementById('liraColarLoteTextarea') as HTMLTextAreaElement | null;
  const feedback = document.getElementById('liraColarLoteFeedback');
  const btn = document.getElementById('btnProcessarLiraColarLote') as HTMLButtonElement | null;

  if (!planId || !sheetName) {
    window.OlymposApp?.showToast?.('Selecione uma planilha e aba antes de importar.', true);
    return;
  }

  const texto = textarea ? textarea.value.trim() : '';
  if (!texto) {
    if (feedback) {
      feedback.innerHTML = '<span class="text-danger">Cole os dados dos participantes na caixa de texto.</span>';
      feedback.classList.remove('hidden');
    }
    return;
  }

  const linhas = texto.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const participantes: Array<{ email: string; nome: string; nota: string; cargaHoraria: string }> = [];

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i].trim();
    const partes = linha.includes('\t')
      ? linha.split('\t')
      : linha.includes(';')
        ? linha.split(';')
        : linha.includes(',')
          ? linha.split(',')
          : [linha];

    let email = '';
    let nome = '';
    let nota = '';
    let carga = '';

    if (partes[0] && partes[0].includes('@')) {
      email = partes[0].trim();
      nome = partes[1] ? partes[1].trim() : '';
      nota = partes[2] ? partes[2].trim() : '';
      carga = partes[3] ? partes[3].trim() : '';
    } else if (partes[1] && partes[1].includes('@')) {
      nome = partes[0].trim();
      email = partes[1].trim();
      nota = partes[2] ? partes[2].trim() : '';
      carga = partes[3] ? partes[3].trim() : '';
    } else {
      nome = partes[0] ? partes[0].trim() : '';
      email = partes[1] ? partes[1].trim() : '';
    }

    if (email || nome) participantes.push({ email, nome, nota, cargaHoraria: carga });
  }

  if (participantes.length === 0) {
    if (feedback) {
      feedback.innerHTML = '<span class="text-danger">Nenhum participante válido identificado nas linhas coladas.</span>';
      feedback.classList.remove('hidden');
    }
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = `Importando ${participantes.length} participante(s)...`;
  }
  if (feedback) {
    feedback.innerHTML = `Enviando ${participantes.length} participante(s) para a planilha...`;
    feedback.classList.remove('hidden');
  }

  window.OlymposApi.chamar(
    'certificados_salvar_lote',
    { spreadsheetId: planId, sheetName, participantes },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Importar Participantes';
      }
      if (res && res.ok) {
        fecharModalColarLote();
        window.OlymposApp?.showToast?.(`${res.inseridos} participante(s) importado(s) com sucesso!`);
        carregarParticipantesAba();
      } else if (feedback) {
        feedback.innerHTML = `<span class="text-danger">Erro ao importar: ${(res && res.mensagem) || 'Falha no lote'}</span>`;
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Importar Participantes';
      }
      if (feedback) {
        const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
        feedback.innerHTML = `<span class="text-danger">Falha na importação: ${msg}</span>`;
      }
    }
  );
}

function executarHigienizacao(): void {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';
  const out = document.getElementById('liraOutput');

  if (!planId || !sheetName) {
    window.OlymposApp?.showToast?.('Selecione uma planilha e uma aba de participantes.', true);
    return;
  }

  if (out) out.innerHTML = 'Padronizando nomes em Title Case, removendo espaços invisíveis e corrigindo domínios de e-mail...';

  window.OlymposApi.chamar(
    'certificados_higienizar',
    { spreadsheetId: planId, sheetName },
    (res: any) => {
      if (res && res.ok) {
        const dupEmails = (res.duplicatasEmails && res.duplicatasEmails.length) || 0;
        const dupNomes = (res.duplicatasNomes && res.duplicatasNomes.length) || 0;
        const esc = window.OlymposApp?.escapeHtml || ((s: unknown) => String(s || ''));
        if (out) {
          out.innerHTML =
            `<div style="font-family:var(--font-display); font-weight:700; color:var(--text-main); margin-bottom:8px;">Higienização Pré-Voo Concluída — ${esc(res.aba || sheetName)}</div>` +
            '<div style="display:flex; flex-wrap:wrap; gap:8px;">' +
              `<span class="pill-badge pill-green">Nomes ajustados: ${res.nomesCorrigidos || 0}</span>` +
              `<span class="pill-badge pill-blue">E-mails corrigidos: ${res.emailsCorrigidos || 0}</span>` +
              `<span class="pill-badge ${dupEmails + dupNomes > 0 ? 'pill-gold' : 'pill-green'}">Duplicidades sinalizadas: ${dupEmails + dupNomes}</span>` +
            '</div>';
        }
        window.OlymposApp?.showToast?.('Lista de participantes padronizada com sucesso!');
        carregarParticipantesAba();
      } else if (out) {
        out.innerHTML = `<span class="text-danger">${(res && res.mensagem) || 'Falha ao higienizar aba.'}</span>`;
      }
    },
    (err: any) => {
      if (out) {
        const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
        out.innerHTML = `<span class="text-danger">Erro: ${msg}</span>`;
      }
    }
  );
}

async function executarGerarPdfs(): Promise<void> {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';
  const modalidade = (document.getElementById('liraModalidadeSelect') as HTMLSelectElement | null)?.value || 'CERTIFICADO';
  const out = document.getElementById('liraOutput');
  const doneBox = document.getElementById('liraCompletedJobBox');
  const btn = document.getElementById('liraGerarPdfsBtn') as HTMLButtonElement | null;

  if (!planId || !sheetName) {
    window.OlymposApp?.showToast?.('Selecione uma planilha e uma aba válidas.', true);
    return;
  }

  const okPdf =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Gerar Certificados em PDF',
          message: `Iniciar a geração dos certificados em PDF para a aba "${sheetName}"? (Esta etapa gera apenas os documentos, sem envio de e-mails.)`,
          confirmLabel: 'Gerar PDFs'
        })
      : true;
  if (!okPdf) return;

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Gerando certificados em PDF...';
  }
  doneBox?.classList.add('hidden');
  if (out) out.innerHTML = 'Gerando certificados em PDF e salvando na pasta oficial...';

  window.OlymposApi.chamar(
    'certificados_gerar_pdfs',
    { spreadsheetId: planId, sheetName, modalidade },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
      orientarEmissao();
        btn.textContent = 'Gerar PDFs';
      }

      if (res && res.ok) {
        const pdfs = res.pdfsGerados !== undefined ? res.pdfsGerados : 0;
        const arquivos = res.arquivosGerados || [];
        const checkSvg = window.OlymposIcons ? window.OlymposIcons.ui('check') : '';
        const esc = window.OlymposApp?.escapeHtml || ((s: unknown) => String(s || ''));

        if (doneBox) {
          doneBox.innerHTML =
            '<div class="job-result-header">' +
              `<div class="job-result-title"><span class="job-done-badge">${checkSvg}</span><span>Geração de Certificados Concluída — ${esc(res.evento || 'Evento')}</span></div>` +
              '<div class="button-group">' +
                (arquivos.length > 0 ? '<button type="button" id="liraCopyAllPdfsBtn" class="btn btn-secondary btn-sm">Copiar Todos os Links</button>' : '') +
                (res.pastaDestinoUrl ? `<a href="${esc(res.pastaDestinoUrl)}" target="_blank" rel="noopener" class="folder-chip">Abrir Pasta do Evento ↗</a>` : '') +
              '</div>' +
            '</div>' +
            `<div style="font-size:13.5px; color:var(--text-secondary);"><strong>${pdfs} certificado(s) gerado(s)</strong> com QR Code de autenticidade (nenhum e-mail enviado).</div>` +
            '<div class="job-links-list" id="liraGeneratedPdfsList"></div>';

          doneBox.classList.remove('hidden');

          window.OlymposApp?.renderizarItensLinksGerados?.(document.getElementById('liraGeneratedPdfsList'), arquivos);

          const copyAll = document.getElementById('liraCopyAllPdfsBtn');
          if (copyAll && arquivos.length > 0) {
            copyAll.addEventListener('click', () => {
              const txt = arquivos.map((a: any) => `${a.identificador || 'Participante'}: ${a.url || ''}`).join('\n');
              window.OlymposApp?.copiarTexto?.(txt, `${arquivos.length} link(s) de certificados`);
            });
          }
        }

        if (out) out.innerHTML = 'PDFs gerados com sucesso! Links individuais disponíveis acima.';
        window.OlymposApp?.showToast?.(`${pdfs} PDF(s) gerado(s) com sucesso!`);
        carregarParticipantesAba();
      } else if (out) {
        out.innerHTML = `<span class="text-danger">${(res && res.mensagem) || 'Falha na geração de PDFs.'}</span>`;
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
      orientarEmissao();
        btn.textContent = 'Gerar PDFs';
      }
      if (out) {
        const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
        out.innerHTML = `<span class="text-danger">Erro na geração: ${msg}</span>`;
      }
    }
  );
}

async function executarEnviarEmails(): Promise<void> {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';
  const modalidade = (document.getElementById('liraModalidadeSelect') as HTMLSelectElement | null)?.value || 'CERTIFICADO';
  const out = document.getElementById('liraOutput');
  const doneBox = document.getElementById('liraCompletedJobBox');
  const btn = document.getElementById('liraEnviarEmailsBtn') as HTMLButtonElement | null;

  if (!planId || !sheetName) {
    window.OlymposApp?.showToast?.('Selecione uma planilha e uma aba válidas.', true);
    return;
  }

  const okEmail =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Enviar Certificados por E-mail',
          message: `Iniciar envio de e-mails para participantes com PDF gerado na aba "${sheetName}"? (Não recria PDFs.)`,
          confirmLabel: 'Enviar e-mails'
        })
      : true;
  if (!okEmail) return;

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Disparando e-mails oficiais...';
  }
  doneBox?.classList.add('hidden');
  if (out) out.innerHTML = 'Enviando e-mails oficiais com o certificado em anexo...';

  window.OlymposApi.chamar(
    'certificados_enviar_emails',
    { spreadsheetId: planId, sheetName, modalidade },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
      orientarEmissao();
        btn.textContent = 'Enviar e-mails';
      }

      if (res && res.ok) {
        const emails = res.emailsEnviados !== undefined ? res.emailsEnviados : 0;
        const checkSvg = window.OlymposIcons ? window.OlymposIcons.ui('check') : '';
        const esc = window.OlymposApp?.escapeHtml || ((s: unknown) => String(s || ''));

        if (res.cotaRestante !== undefined) atualizarBadgeCota(res.cotaRestante);

        if (doneBox) {
          doneBox.innerHTML =
            `<div class="job-result-header"><div class="job-result-title"><span class="job-done-badge">${checkSvg}</span><span>Envio de E-mails Concluído — ${esc(res.evento || 'Evento')}</span></div></div>` +
            `<div style="font-size:13.5px; color:var(--text-secondary);"><strong>${emails} e-mail(s) oficial(is) enviado(s)</strong> • Envios restantes hoje: <strong>${res.cotaRestante !== undefined ? res.cotaRestante : '--'}</strong>${res.agendamentoPosCota ? ` • Retomada automática agendada para ${esc(res.agendamentoPosCota.horarioAgendado)}` : ''}</div>`;
          doneBox.classList.remove('hidden');
        }

        if (out) out.innerHTML = 'Envio finalizado com sucesso. Status atualizado na planilha.';
        window.OlymposApp?.showToast?.(`${emails} e-mail(s) enviado(s) com sucesso!`);
        carregarParticipantesAba();
      } else if (out) {
        out.innerHTML = `<span class="text-danger">${(res && res.mensagem) || 'Falha no envio de e-mails.'}</span>`;
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
      orientarEmissao();
        btn.textContent = 'Enviar e-mails';
      }
      if (out) {
        const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
        out.innerHTML = `<span class="text-danger">Erro no envio: ${msg}</span>`;
      }
    }
  );
}

async function executarLoteLira(): Promise<void> {
  const planId = (document.getElementById('liraPlanilhaSelect') as HTMLSelectElement | null)?.value || '';
  const sheetName = (document.getElementById('liraAbaSelect') as HTMLSelectElement | null)?.value || '';
  const modalidade = (document.getElementById('liraModalidadeSelect') as HTMLSelectElement | null)?.value || 'CERTIFICADO';
  const out = document.getElementById('liraOutput');
  const doneBox = document.getElementById('liraCompletedJobBox');
  const btn = document.getElementById('liraExecutarBtn') as HTMLButtonElement | null;

  if (!planId || !sheetName) {
    window.OlymposApp?.showToast?.('Selecione uma planilha e uma aba válidas.', true);
    return;
  }

  const okLote =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Gerar PDFs e Enviar E-mails',
          message: `Iniciar geração de PDFs com QR Code e envio por e-mail para a aba "${sheetName}"?`,
          confirmLabel: 'Iniciar lote'
        })
      : true;
  if (!okLote) return;

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Emitindo PDFs e enviando e-mails...';
  }
  doneBox?.classList.add('hidden');
  if (out) out.innerHTML = 'Processando certificados (geração de PDFs e envio institucional)...';

  window.OlymposApi.chamar(
    'certificados_executar',
    { spreadsheetId: planId, sheetName, modalidade },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
      orientarEmissao();
        btn.textContent = 'Gerar e enviar PDFs';
      }

      if (res && res.ok) {
        const pdfs = res.pdfsGerados !== undefined ? res.pdfsGerados : res.gerados || 0;
        const emails = res.emailsEnviados !== undefined ? res.emailsEnviados : res.enviados || 0;
        const arquivos = res.arquivosGerados || [];
        const checkSvg = window.OlymposIcons ? window.OlymposIcons.ui('check') : '';
        const esc = window.OlymposApp?.escapeHtml || ((s: unknown) => String(s || ''));

        if (res.cotaRestante !== undefined) atualizarBadgeCota(res.cotaRestante);

        if (doneBox) {
          doneBox.innerHTML =
            '<div class="job-result-header">' +
              `<div class="job-result-title"><span class="job-done-badge">${checkSvg}</span><span>Finalização Confirmada — ${esc(res.evento || 'Evento')}</span></div>` +
              '<div class="button-group">' +
                (arquivos.length > 0 ? '<button type="button" id="liraCopyAllBtn" class="btn btn-secondary btn-sm">Copiar Todos os Links</button>' : '') +
                (res.pastaDestinoUrl ? `<a href="${esc(res.pastaDestinoUrl)}" target="_blank" rel="noopener" class="folder-chip">Abrir Pasta do Evento ↗</a>` : '') +
              '</div>' +
            '</div>' +
            `<div style="font-size:13.5px; color:var(--text-secondary);"><strong>${pdfs} certificado(s) gerado(s)</strong> • <strong>${emails} e-mail(s) enviado(s)</strong> • Envios restantes: <strong>${res.cotaRestante !== undefined ? res.cotaRestante : '--'}</strong>${res.agendamentoPosCota ? ` • Retomada automática agendada para ${esc(res.agendamentoPosCota.horarioAgendado)}` : ''}</div>` +
            '<div class="job-links-list" id="liraGeneratedLinksList"></div>';

          doneBox.classList.remove('hidden');

          window.OlymposApp?.renderizarItensLinksGerados?.(document.getElementById('liraGeneratedLinksList'), arquivos);

          const copyAll = document.getElementById('liraCopyAllBtn');
          if (copyAll && arquivos.length > 0) {
            copyAll.addEventListener('click', () => {
              const txt = arquivos.map((a: any) => `${a.identificador || 'Participante'}: ${a.url || ''}`).join('\n');
              window.OlymposApp?.copiarTexto?.(txt, `${arquivos.length} link(s) de certificados`);
            });
          }
        }

        if (out) out.innerHTML = 'Processamento finalizado com sucesso. Os links individuais dos PDFs estão listados acima.';
        window.OlymposApp?.showToast?.('Certificados processados com sucesso!');
        carregarParticipantesAba();
        window.OlymposViews?.visaoGeral?.recarregar?.();
      } else if (out) {
        out.innerHTML = `<span class="text-danger">${(res && res.mensagem) || 'Falha na execução do lote.'}</span>`;
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
      orientarEmissao();
        btn.textContent = 'Gerar e enviar PDFs';
      }
      if (out) {
        const msg = window.OlymposApp ? window.OlymposApp.escapeHtml(err.message) : err.message;
        out.innerHTML = `<span class="text-danger">Erro na execução: ${msg}</span>`;
      }
    }
  );
}

export const certificadosView = {
  init,
  carregarCatalogo,
  carregarParticipantesAba,
  verificarTokenUrl,
  exibirBadgeAutenticidade
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.certificados = certificadosView;
}

export default certificadosView;
