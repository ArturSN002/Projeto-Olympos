/**
 * Console editorial, métricas agregadas e simulador local do Atendimento Oficial
 * (sub-aba Automações de `#configuracoes`).
 *
 * Garantias:
 *   - Elegibilidade estrita: apenas encarregado ativo do Gabinete com `mural.publicar` e AAL2.
 *   - Perfis não elegíveis não disparam nenhuma consulta ao banco e não veem o painel.
 *   - Nunca exibe segredo, telefone, ID de evento ou mensagem pessoal.
 *   - Simulador 100% local sobre o catálogo em memória (zero chamadas à Edge).
 */

import '../../styles/f20Vitrine.css';
import {
  avaliarElegibilidadeConsoleAtendimento,
  CANAL_LABELS,
  CATALOGO_ATENDIMENTO_PADRAO,
  INTENCAO_LABELS,
  ORIENTACAO_MAX_CHARS,
  simularAtendimentoLocal,
  validarOrientacaoEditorial,
  type AtendimentoCanal,
  type AtendimentoIntencaoCatalogo,
  type CatalogoIntencaoItem,
  type MetricaDiariaAtendimento,
} from '../f20AtendimentoContratos';
import { formatarDataCivilBr } from '../f20Contratos';

let rootIdAtual = '';
let catalogoAtual: CatalogoIntencaoItem[] = CATALOGO_ATENDIMENTO_PADRAO.map((c) => ({ ...c }));
let metricasAtual: MetricaDiariaAtendimento[] = [];
let filtroCanalAtual: '' | AtendimentoCanal = '';
let tabelaNaoImplantada = false;
let authListenerRegistrado = false;
let evalSeq = 0;

function decodificarAalJwt(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = JSON.parse(atob(padded)) as { aal?: unknown };
    return typeof json?.aal === 'string' ? json.aal.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function obterAalAtual(): Promise<string> {
  const supa = window.OlymposSupabase;
  if (supa && typeof supa.checkMfaStatus === 'function') {
    try {
      const st = await supa.checkMfaStatus();
      const level = String(st?.currentAal || st?.currentLevel || '').toLowerCase();
      if (level === 'aal1' || level === 'aal2') return level;
    } catch {
      // Fallback para o JWT da sessão local
    }
  }
  const appSess = window.OlymposApp?.getSession?.();
  const fromApp = decodificarAalJwt(appSess?.access_token || appSess?.token);
  if (fromApp) return fromApp;
  try {
    const supaSess = await supa?.getSession?.();
    const fromSupa = decodificarAalJwt(supaSess?.access_token);
    if (fromSupa) return fromSupa;
  } catch {
    // noop
  }
  return 'aal1';
}

async function obterContextoConfirmado(forcarRefresh: boolean): Promise<{
  autenticado: boolean;
  ativo: boolean;
  setorCodigo: string | null;
  cargoSetor: string | null;
  permissoes: string[];
  origem: string | null;
}> {
  const appSess = window.OlymposApp?.getSession?.();
  if (!appSess || !appSess.perfil) {
    return {
      autenticado: false,
      ativo: false,
      setorCodigo: null,
      cargoSetor: null,
      permissoes: [],
      origem: 'visitante',
    };
  }

  const rbac = (window as any).OlymposRbac;
  let ctx = rbac && typeof rbac.getContextoAtual === 'function' ? rbac.getContextoAtual() : null;
  if (
    rbac &&
    typeof rbac.carregarContextoAcesso === 'function' &&
    (forcarRefresh || !ctx || ctx.origem !== 'rpc')
  ) {
    ctx = await rbac.carregarContextoAcesso(forcarRefresh);
  }
  if (!ctx) {
    return {
      autenticado: false,
      ativo: false,
      setorCodigo: null,
      cargoSetor: null,
      permissoes: [],
      origem: null,
    };
  }
  return {
    autenticado: Boolean(ctx.autenticado),
    ativo: ctx.ativo !== false,
    setorCodigo: ctx.setorCodigo || null,
    cargoSetor: ctx.cargoSetor || null,
    permissoes: Array.isArray(ctx.permissoes) ? ctx.permissoes.slice() : [],
    origem: typeof ctx.origem === 'string' ? ctx.origem : null,
  };
}

function renderizarPermissoesNaoConfirmadas(root: HTMLElement): void {
  root.classList.remove('hidden');
  root.replaceChildren();

  const card = document.createElement('section');
  card.className = 'f20-shell f20-atendimento-card f20-console-card';
  card.setAttribute('aria-labelledby', 'consoleAtendPermAvisoTitulo');

  const badge = document.createElement('span');
  badge.className = 'f20-badge f20-badge--warn';
  badge.textContent = 'Permissões não confirmadas';

  const h = document.createElement('h3');
  h.id = 'consoleAtendPermAvisoTitulo';
  h.className = 'f20-atendimento-title';
  h.textContent = 'Atendimento oficial · Acesso aguardando confirmação';

  const p = document.createElement('p');
  p.className = 'f20-note';
  p.setAttribute('role', 'alert');
  p.textContent =
    'Não foi possível confirmar suas permissões efetivas no servidor. Por segurança, o console editorial e as métricas permanecem bloqueados até a confirmação. Nenhuma consulta às tabelas foi enviada.';

  const btnWrap = document.createElement('div');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnConsoleAtendReconfirmarPermissoes';
  btn.className = 'btn btn-secondary btn-sm';
  btn.textContent = 'Tentar confirmar novamente';
  btn.addEventListener('click', () => {
    void reavaliarConsoleAtendimentoConversacional(true);
  });
  btnWrap.appendChild(btn);

  card.append(badge, h, p, btnWrap);
  root.appendChild(card);
}

function isTabelaAusente(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const status = Number(err?.status || 0);
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    status === 404 ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function setFeedbackConsole(texto: string, tom: 'info' | 'ok' | 'warn' | 'error' = 'info', alerta = false): void {
  const el = document.getElementById('consoleAtendFeedback');
  if (!el) return;
  if (!texto) {
    el.className = 'f20-status-banner hidden';
    el.textContent = '';
    return;
  }
  el.className = `f20-status-banner${tom !== 'info' ? ` is-${tom}` : ''}`;
  el.setAttribute('role', alerta ? 'alert' : 'status');
  el.textContent = texto;
}

function limparDadosEmMemoria(): void {
  catalogoAtual = CATALOGO_ATENDIMENTO_PADRAO.map((c) => ({ ...c }));
  metricasAtual = [];
  filtroCanalAtual = '';
  tabelaNaoImplantada = false;
}

function renderizarRequerAal2(root: HTMLElement): void {
  root.classList.remove('hidden');
  root.replaceChildren();

  const card = document.createElement('section');
  card.className = 'f20-shell f20-atendimento-card f20-console-card';
  card.setAttribute('aria-labelledby', 'consoleAtendAal2Titulo');

  const badge = document.createElement('span');
  badge.className = 'f20-badge f20-badge--warn';
  badge.textContent = 'Verificação em duas etapas necessária';

  const h = document.createElement('h3');
  h.id = 'consoleAtendAal2Titulo';
  h.className = 'f20-atendimento-title';
  h.textContent = 'Atendimento oficial · Edição protegida por 2FA';

  const p = document.createElement('p');
  p.className = 'f20-note';
  p.textContent =
    'A leitura e a edição do catálogo editorial e das métricas agregadas exigem verificação em duas etapas (2FA). Nenhuma consulta foi enviada.';

  const btnWrap = document.createElement('div');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnConsoleAtendValidarMfa';
  btn.className = 'btn btn-primary btn-sm';
  btn.textContent = 'Concluir verificação em duas etapas';
  btn.addEventListener('click', () => {
    window.OlymposApp?.solicitarMfaObrigatorio?.();
  });
  btnWrap.appendChild(btn);

  card.append(badge, h, p, btnWrap);
  root.appendChild(card);
}

function renderizarListaCatalogo(): void {
  const host = document.getElementById('consoleAtendCatalogoLista');
  if (!host) return;
  host.replaceChildren();

  const ordenados = [...catalogoAtual].sort((a, b) => (a.atalho ?? 99) - (b.atalho ?? 99));
  for (const item of ordenados) {
    const row = document.createElement('article');
    row.className = 'f20-atendimento-item';
    row.dataset.intencao = item.intencao;

    const head = document.createElement('div');
    head.className = 'f20-atendimento-item-head';

    const titleWrap = document.createElement('div');
    const codeBadge = document.createElement('span');
    codeBadge.className = 'f20-badge f20-badge--info f20-mono';
    codeBadge.textContent = item.atalho !== null ? `Opção ${item.atalho}` : '/status';

    const title = document.createElement('strong');
    title.className = 'f20-atendimento-item-title';
    title.textContent = item.titulo;
    titleWrap.append(codeBadge, title);

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'f20-atendimento-toggle';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = item.ativo;
    chk.id = `consoleAtendAtivo_${item.intencao}`;
    chk.setAttribute('aria-label', `Ativar intenção ${item.titulo}`);
    const toggleTxt = document.createElement('span');
    toggleTxt.textContent = item.ativo ? 'Ativo' : 'Suspenso';
    chk.addEventListener('change', () => {
      toggleTxt.textContent = chk.checked ? 'Ativo' : 'Suspenso';
    });
    toggleLabel.append(chk, toggleTxt);
    head.append(titleWrap, toggleLabel);

    const field = document.createElement('div');
    field.className = 'f20-field';
    const lbl = document.createElement('label');
    lbl.htmlFor = `consoleAtendOrientacao_${item.intencao}`;
    lbl.textContent = 'Orientação editorial exibida no atendimento';
    const ta = document.createElement('textarea');
    ta.id = `consoleAtendOrientacao_${item.intencao}`;
    ta.className = 'input-clean';
    ta.rows = 2;
    ta.maxLength = ORIENTACAO_MAX_CHARS;
    ta.value = item.orientacao;
    field.append(lbl, ta);

    const foot = document.createElement('div');
    foot.className = 'f20-atendimento-item-foot';
    const itemMsg = document.createElement('span');
    itemMsg.className = 'f20-note';
    itemMsg.id = `consoleAtendMsg_${item.intencao}`;

    const btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'btn btn-primary btn-sm';
    btnSave.dataset.saveIntencao = item.intencao;
    btnSave.textContent = 'Salvar orientação';
    btnSave.disabled = tabelaNaoImplantada;
    btnSave.addEventListener('click', () => {
      void salvarItemCatalogo(item.intencao, ta.value, chk.checked, itemMsg, btnSave);
    });
    foot.append(itemMsg, btnSave);

    row.append(head, field, foot);
    host.appendChild(row);
  }
}

async function salvarItemCatalogo(
  intencao: AtendimentoIntencaoCatalogo,
  orientacaoBruta: string,
  ativo: boolean,
  msgEl: HTMLElement,
  btn: HTMLButtonElement,
): Promise<void> {
  const valid = validarOrientacaoEditorial(orientacaoBruta);
  if (!valid.ok) {
    msgEl.textContent = valid.erro;
    setFeedbackConsole(valid.erro, 'warn', true);
    return;
  }

  const client = window.OlymposSupabase?.getClient?.();
  if (!client) {
    setFeedbackConsole('Sessão institucional indisponível para salvar alterações.', 'error', true);
    return;
  }

  btn.disabled = true;
  msgEl.textContent = 'Salvando...';
  try {
    const { error } = await client
      .from('atendimento_intencoes_catalogo')
      .update({ orientacao: valid.valor, ativo })
      .eq('intencao', intencao);
    if (error) throw error;

    catalogoAtual = catalogoAtual.map((c) =>
      c.intencao === intencao ? { ...c, orientacao: valid.valor, ativo } : c,
    );
    msgEl.textContent = 'Salvo.';
    setFeedbackConsole(`Orientação de "${INTENCAO_LABELS[intencao]}" atualizada com sucesso.`, 'ok', false);
  } catch (err: any) {
    const txt = err?.message || 'Não foi possível salvar a orientação.';
    msgEl.textContent = txt;
    setFeedbackConsole(txt, 'error', true);
  } finally {
    btn.disabled = tabelaNaoImplantada;
  }
}

function renderizarMetricas(): void {
  const resumoHost = document.getElementById('consoleAtendMetricasResumo');
  const tbody = document.getElementById('consoleAtendMetricasBody');
  if (!resumoHost || !tbody) return;

  resumoHost.replaceChildren();
  const totaisPorCanal: Record<AtendimentoCanal, number> = {
    WEB_PUBLICO: 0,
    TELEGRAM: 0,
    WHATSAPP_CLOUD: 0,
  };
  for (const m of metricasAtual) {
    if (m.canal in totaisPorCanal) {
      totaisPorCanal[m.canal] += Number(m.consultas) || 0;
    }
  }
  (['WEB_PUBLICO', 'TELEGRAM', 'WHATSAPP_CLOUD'] as AtendimentoCanal[]).forEach((canal) => {
    const tile = document.createElement('div');
    tile.className = 'f20-atendimento-metric-tile';
    const lbl = document.createElement('span');
    lbl.className = 'f20-note';
    lbl.textContent = CANAL_LABELS[canal];
    const val = document.createElement('strong');
    val.className = 'f20-atendimento-metric-value';
    val.textContent = String(totaisPorCanal[canal]);
    tile.append(lbl, val);
    resumoHost.appendChild(tile);
  });

  tbody.replaceChildren();
  const filtradas = filtroCanalAtual
    ? metricasAtual.filter((m) => m.canal === filtroCanalAtual)
    : metricasAtual;
  if (filtradas.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'text-muted';
    td.textContent = tabelaNaoImplantada
      ? 'Métricas indisponíveis até a implantação da base de atendimento neste ambiente.'
      : 'Nenhuma consulta agregada registrada para o filtro atual.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const m of filtradas) {
    const tr = document.createElement('tr');
    const tdDia = document.createElement('td');
    tdDia.textContent = formatarDataCivilBr(m.dia);
    const tdCanal = document.createElement('td');
    tdCanal.textContent = CANAL_LABELS[m.canal] || m.canal;
    const tdInt = document.createElement('td');
    tdInt.textContent = INTENCAO_LABELS[m.intencao] || m.intencao;
    const tdQtd = document.createElement('td');
    tdQtd.textContent = String(m.consultas);
    tr.append(tdDia, tdCanal, tdInt, tdQtd);
    tbody.appendChild(tr);
  }
}

function executarSimulador(): void {
  const input = document.getElementById('consoleAtendSimInput') as HTMLInputElement | null;
  const outMeta = document.getElementById('consoleAtendSimMeta');
  const outPre = document.getElementById('consoleAtendSimSaida');
  const wrap = document.getElementById('consoleAtendSimWrap');
  if (!input || !outMeta || !outPre || !wrap) return;

  const comando = input.value.trim() || 'menu';
  const sim = simularAtendimentoLocal(comando, catalogoAtual);
  outMeta.textContent = `Simulação local · Intenção: ${INTENCAO_LABELS[sim.intencao]}${sim.codigo ? ` · Código: ${sim.codigo}` : ''}`;
  outPre.textContent = sim.resposta;
  wrap.classList.remove('hidden');
}

function renderizarEsqueletoAutorizado(root: HTMLElement): void {
  root.classList.remove('hidden');
  root.innerHTML =
    '<section class="f20-shell f20-atendimento-card f20-console-card" aria-labelledby="consoleAtendTitulo">' +
      '<div class="f20-atendimento-head">' +
        '<div>' +
          '<span class="f20-badge f20-badge--info">Gabinete · Editorial e métricas agregadas</span>' +
          '<h3 id="consoleAtendTitulo" class="f20-atendimento-title">Atendimento conversacional oficial</h3>' +
          '<p class="f20-note">Ajuste as orientações públicas das intenções e acompanhe os totais de consultas admitidas. Nenhum segredo, telefone, identificador de evento ou mensagem pessoal é exibido aqui.</p>' +
        '</div>' +
        '<button type="button" id="btnConsoleAtendRecarregar" class="btn btn-secondary btn-sm">Atualizar dados</button>' +
      '</div>' +

      '<div id="consoleAtendFeedback" class="f20-status-banner hidden" role="status" aria-live="polite"></div>' +

      '<div class="f20-atendimento-section">' +
        '<h4 class="f20-card-title">Catálogo editorial</h4>' +
        '<div id="consoleAtendCatalogoLista" class="f20-atendimento-list"></div>' +
      '</div>' +

      '<div class="f20-atendimento-section">' +
        '<div class="f20-atendimento-head">' +
          '<div>' +
            '<h4 class="f20-card-title">Métricas diárias (consultas admitidas)</h4>' +
            '<p class="f20-note">A existência de métricas não comprova disponibilidade ativa de provedores externos. O painel de estado dos adaptadores será integrado em etapa própria.</p>' +
          '</div>' +
          '<div class="f20-field">' +
            '<label for="consoleAtendFiltroCanal">Filtrar por canal</label>' +
            '<select id="consoleAtendFiltroCanal" class="input-clean">' +
              '<option value="">Todos os canais</option>' +
              '<option value="WEB_PUBLICO">Web Público</option>' +
              '<option value="TELEGRAM">Telegram Oficial</option>' +
              '<option value="WHATSAPP_CLOUD">WhatsApp Cloud API</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div id="consoleAtendMetricasResumo" class="f20-atendimento-metrics-grid"></div>' +
        '<div class="table-wrapper table-responsive">' +
          '<table class="clean-table" aria-label="Totais diários de consultas admitidas">' +
            '<thead><tr><th>Data</th><th>Canal</th><th>Intenção</th><th>Consultas</th></tr></thead>' +
            '<tbody id="consoleAtendMetricasBody"></tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="f20-atendimento-section">' +
        '<h4 class="f20-card-title">Simulador editorial local (sem rede)</h4>' +
        '<p class="f20-note">Testa o comportamento das orientações em memória com dados sintéticos, sem chamar o serviço público nem somar consultas.</p>' +
        '<form id="consoleAtendSimForm" class="f20-atendimento-input-row">' +
          '<label class="sr-only" for="consoleAtendSimInput">Comando para simulação local</label>' +
          '<input type="text" id="consoleAtendSimInput" class="input-clean f20-mono" value="menu" placeholder="Ex.: menu, 1 01000001, 2 SMEB-FORM-..., 3, 4 ABCDEF12, /status PEND-2026-100001-123" autocomplete="off" />' +
          '<button type="submit" id="btnConsoleAtendSimular" class="btn btn-secondary btn-sm">Simular localmente</button>' +
        '</form>' +
        '<div id="consoleAtendSimWrap" class="f20-atendimento-response hidden">' +
          '<div id="consoleAtendSimMeta" class="f20-atendimento-response-meta"></div>' +
          '<pre id="consoleAtendSimSaida" class="f20-atendimento-response-text" tabindex="-1"></pre>' +
        '</div>' +
      '</div>' +
    '</section>';

  document.getElementById('btnConsoleAtendRecarregar')?.addEventListener('click', () => {
    void reavaliarConsoleAtendimentoConversacional(true);
  });
  document.getElementById('consoleAtendFiltroCanal')?.addEventListener('change', (ev) => {
    filtroCanalAtual = ((ev.target as HTMLSelectElement).value || '') as '' | AtendimentoCanal;
    renderizarMetricas();
  });
  document.getElementById('consoleAtendSimForm')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    executarSimulador();
  });
}

async function carregarDadosConsole(): Promise<void> {
  const seq = evalSeq;
  const client = window.OlymposSupabase?.getClient?.();
  if (!client) {
    setFeedbackConsole('Cliente de dados indisponível neste momento.', 'error', true);
    return;
  }

  tabelaNaoImplantada = false;
  setFeedbackConsole('Carregando catálogo editorial e métricas agregadas...', 'info', false);

  try {
    const [catRes, metRes] = await Promise.all([
      client
        .from('atendimento_intencoes_catalogo')
        .select('intencao,atalho,titulo,orientacao,ativo')
        .order('atalho', { ascending: true, nullsFirst: false }),
      client
        .from('atendimento_metricas_diarias')
        .select('dia,canal,intencao,consultas')
        .order('dia', { ascending: false })
        .limit(100),
    ]);
    if (seq !== evalSeq) return;

    if (catRes.error || metRes.error) {
      const err = catRes.error || metRes.error;
      if (isTabelaAusente(err)) {
        tabelaNaoImplantada = true;
        catalogoAtual = CATALOGO_ATENDIMENTO_PADRAO.map((c) => ({ ...c }));
        metricasAtual = [];
        setFeedbackConsole(
          'As tabelas do atendimento oficial ainda não estão disponíveis neste ambiente. O simulador local segue funcional com o catálogo-base.',
          'warn',
          false,
        );
      } else {
        setFeedbackConsole(err?.message || 'Não foi possível carregar os dados do atendimento.', 'error', true);
      }
      renderizarListaCatalogo();
      renderizarMetricas();
      return;
    }

    catalogoAtual = Array.isArray(catRes.data) ? (catRes.data as CatalogoIntencaoItem[]) : [];
    metricasAtual = Array.isArray(metRes.data) ? (metRes.data as MetricaDiariaAtendimento[]) : [];
    setFeedbackConsole('Catálogo e métricas carregados.', 'ok', false);
    renderizarListaCatalogo();
    renderizarMetricas();
  } catch (err: any) {
    if (seq !== evalSeq) return;
    setFeedbackConsole(err?.message || 'Falha ao consultar o atendimento oficial.', 'error', true);
    renderizarListaCatalogo();
    renderizarMetricas();
  }
}

export async function reavaliarConsoleAtendimentoConversacional(forcarRefresh = false): Promise<void> {
  const root = rootIdAtual ? document.getElementById(rootIdAtual) : null;
  if (!root) return;

  const seq = ++evalSeq;
  if (forcarRefresh) {
    limparDadosEmMemoria();
  }
  const ctx = await obterContextoConfirmado(forcarRefresh);
  if (seq !== evalSeq) return;
  const aal = await obterAalAtual();
  if (seq !== evalSeq) return;

  const status = avaliarElegibilidadeConsoleAtendimento(ctx, aal);
  if (status === 'NEGADO') {
    limparDadosEmMemoria();
    root.classList.add('hidden');
    root.replaceChildren();
    return;
  }

  if (status === 'PERMISSOES_NAO_CONFIRMADAS') {
    limparDadosEmMemoria();
    renderizarPermissoesNaoConfirmadas(root);
    return;
  }

  if (status === 'REQUER_AAL2') {
    limparDadosEmMemoria();
    renderizarRequerAal2(root);
    return;
  }

  renderizarEsqueletoAutorizado(root);
  await carregarDadosConsole();
}

export async function mountConsoleAtendimentoConversacional(containerId: string): Promise<void> {
  rootIdAtual = containerId;
  if (!authListenerRegistrado && typeof window !== 'undefined') {
    authListenerRegistrado = true;
    window.addEventListener('olympos:auth-changed', () => {
      void reavaliarConsoleAtendimentoConversacional();
    });
  }
  await reavaliarConsoleAtendimentoConversacional();
}
