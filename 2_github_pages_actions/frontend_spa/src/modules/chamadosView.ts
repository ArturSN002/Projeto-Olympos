/**
 * Hub Olympos V5.9 — Página Modular 14: Central de Chamados & Pendências da SMEB
 * Conectada à tabela Supabase public.pendencias_solicitacoes.
 * Fila FIFO (criado_em ASC), SLA útil via SlaEngine (08h00–15h00), Preact Signals, ZERO e-mail ao finalizar.
 */
import { enhanceSearchableSelect, syncSearchableSelect } from '../core/searchableSelect';
import {
  type ActiveFilterChip,
  loadModuleFilters,
  renderActiveFilterChips,
  saveModuleFilters,
} from '../core/filterState';

interface BoundElement extends HTMLElement {
  _bound?: boolean;
  _boundSpotlight?: boolean;
}

let isInitialized = false;
let isFetchingChamados = false;
let unsubscribeSignals: (() => void) | null = null;
let paginaAtual = 1;
const ITENS_POR_PAGINA = 12;
const CANONICAL_MOCK_CHAMADOS: any[] = [];

function limparFiltrosChamados(): void {
  const sig = window.OlymposSignals;
  if (!sig) return;
  sig.searchQuery.value = '';
  sig.filterSetor.value = 'TODOS';
  sig.filterStatus.value = 'ABERTOS';
  sig.filterUrgencia.value = 'TODOS';
  if (sig.filterInep) sig.filterInep.value = '';
  if (sig.filterProtocoloEntrada) sig.filterProtocoloEntrada.value = '';
  const buscaInput = document.getElementById('chamadosBuscaInput') as HTMLInputElement | null;
  if (buscaInput) buscaInput.value = '';
  const setorSel = document.getElementById('chamadosSetorSelect') as HTMLSelectElement | null;
  if (setorSel) {
    setorSel.value = 'TODOS';
    syncSearchableSelect(setorSel);
  }
  document.getElementById('filterStatusGroup')?.querySelectorAll('.filter-pill').forEach((p) => {
    p.classList.toggle('active', p.getAttribute('data-status') === 'ABERTOS');
  });
  document.getElementById('filterUrgenciaGroup')?.querySelectorAll('.filter-pill').forEach((p) => {
    p.classList.toggle('active', p.getAttribute('data-urgencia') === 'TODOS');
  });
  paginaAtual = 1;
  renderFila();
}

function sincronizarChipsChamados(resultCount: number): void {
  const sig = window.OlymposSignals;
  if (!sig) return;
  const search = String(sig.searchQuery?.value || '').trim();
  const setor = String(sig.filterSetor?.value || 'TODOS');
  const status = String(sig.filterStatus?.value || 'ABERTOS');
  const urgencia = String(sig.filterUrgencia?.value || 'TODOS');
  const inep = String(sig.filterInep?.value || '').trim();
  const protocolo = String(sig.filterProtocoloEntrada?.value || '').trim();

  const nextState: Record<string, string> = {};
  if (search) nextState.search = search;
  if (setor && setor !== 'TODOS') nextState.setor = setor;
  if (status && status !== 'ABERTOS') nextState.status = status;
  if (urgencia && urgencia !== 'TODOS') nextState.urgencia = urgencia;
  if (inep) nextState.inep = inep;
  if (protocolo) nextState.protocolo = protocolo;
  saveModuleFilters('chamados', nextState);

  const chips: ActiveFilterChip[] = [];
  if (search) chips.push({ key: 'search', label: 'Busca', value: search });
  if (setor && setor !== 'TODOS') chips.push({ key: 'setor', label: 'Setor', value: setor });
  if (status && status !== 'ABERTOS') chips.push({ key: 'status', label: 'Status', value: status });
  if (urgencia && urgencia !== 'TODOS') chips.push({ key: 'urgencia', label: 'Prioridade', value: urgencia });
  if (inep) chips.push({ key: 'inep', label: 'Escola/INEP', value: inep });
  if (protocolo) chips.push({ key: 'protocolo', label: 'Protocolo Entrada', value: protocolo.slice(0, 12) });

  renderActiveFilterChips(
    document.getElementById('chamadosActiveFilterChips'),
    chips,
    (key) => {
      if (key === 'search') {
        sig.searchQuery.value = '';
        const inp = document.getElementById('chamadosBuscaInput') as HTMLInputElement | null;
        if (inp) inp.value = '';
      } else if (key === 'setor') {
        sig.filterSetor.value = 'TODOS';
        const sel = document.getElementById('chamadosSetorSelect') as HTMLSelectElement | null;
        if (sel) {
          sel.value = 'TODOS';
          syncSearchableSelect(sel);
        }
      } else if (key === 'status') {
        sig.filterStatus.value = 'ABERTOS';
        document.getElementById('filterStatusGroup')?.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('active', p.getAttribute('data-status') === 'ABERTOS');
        });
      } else if (key === 'urgencia') {
        sig.filterUrgencia.value = 'TODOS';
        document.getElementById('filterUrgenciaGroup')?.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('active', p.getAttribute('data-urgencia') === 'TODOS');
        });
      } else if (key === 'inep' && sig.filterInep) {
        sig.filterInep.value = '';
      } else if (key === 'protocolo' && sig.filterProtocoloEntrada) {
        sig.filterProtocoloEntrada.value = '';
      }
      paginaAtual = 1;
      renderFila();
    },
    limparFiltrosChamados,
    `${resultCount} pendência(s)`,
  );
}

function restaurarFiltrosChamados(): void {
  const saved = loadModuleFilters('chamados');
  const sig = window.OlymposSignals;
  if (!saved || !sig) return;
  if (saved.search) {
    sig.searchQuery.value = saved.search;
    const inp = document.getElementById('chamadosBuscaInput') as HTMLInputElement | null;
    if (inp) inp.value = saved.search;
  }
  if (saved.setor) {
    sig.filterSetor.value = saved.setor;
    const sel = document.getElementById('chamadosSetorSelect') as HTMLSelectElement | null;
    if (sel) {
      sel.value = saved.setor;
      syncSearchableSelect(sel);
    }
  }
  if (saved.status) {
    sig.filterStatus.value = saved.status;
    document.getElementById('filterStatusGroup')?.querySelectorAll('.filter-pill').forEach((p) => {
      p.classList.toggle('active', p.getAttribute('data-status') === saved.status);
    });
  }
  if (saved.urgencia) {
    sig.filterUrgencia.value = saved.urgencia;
    document.getElementById('filterUrgenciaGroup')?.querySelectorAll('.filter-pill').forEach((p) => {
      p.classList.toggle('active', p.getAttribute('data-urgencia') === saved.urgencia);
    });
  }
  if (saved.inep && sig.filterInep) {
    sig.filterInep.value = saved.inep;
  }
  if (saved.protocolo && sig.filterProtocoloEntrada) {
    sig.filterProtocoloEntrada.value = saved.protocolo;
  }
}

function init(): void {
  bindDOMEvents();
  restaurarFiltrosChamados();
  void enhanceSearchableSelect(
    document.getElementById('chamadosSetorSelect') as HTMLSelectElement | null,
    { placeholder: 'Filtrar setor...' },
  );
  void enhanceSearchableSelect(
    document.getElementById('novaPendenciaSetor') as HTMLSelectElement | null,
    { placeholder: 'Selecionar setor...' },
  );
  if (!isInitialized) {
    isInitialized = true;
    conectarReatividadeSignals();
    carregarChamados();
  } else {
    renderFila();
  }
}

function conectarReatividadeSignals(): void {
  if (window.OlymposSignals && typeof window.OlymposSignals.subscribe === 'function') {
    if (unsubscribeSignals) {
      try {
        unsubscribeSignals();
      } catch {
        // ignora unsubscribe anterior
      }
    }
    unsubscribeSignals = window.OlymposSignals.subscribe(() => {
      renderFila();
      atualizarTelemetriaHero();
    });
  }
}

function bindDOMEvents(): void {
  const buscaInput = document.getElementById('chamadosBuscaInput') as (HTMLInputElement & BoundElement) | null;
  if (buscaInput && !buscaInput._bound) {
    buscaInput._bound = true;
    buscaInput.addEventListener('input', (e: Event) => {
      if (window.OlymposSignals) {
        paginaAtual = 1;
        window.OlymposSignals.searchQuery.value = (e.target as HTMLInputElement).value;
        renderFila();
      }
    });
  }

  const setorSelect = document.getElementById('chamadosSetorSelect') as (HTMLSelectElement & BoundElement) | null;
  if (setorSelect && !setorSelect._bound) {
    setorSelect._bound = true;
    setorSelect.addEventListener('change', (e: Event) => {
      if (window.OlymposSignals) {
        paginaAtual = 1;
        window.OlymposSignals.filterSetor.value = (e.target as HTMLSelectElement).value;
        renderFila();
      }
    });
  }

  const btnAtualizar = document.getElementById('chamadosAtualizarBtn') as BoundElement | null;
  if (btnAtualizar && !btnAtualizar._bound) {
    btnAtualizar._bound = true;
    btnAtualizar.addEventListener('click', () => {
      paginaAtual = 1;
      carregarChamados(true);
    });
  }

  const statusGroup = document.getElementById('filterStatusGroup') as BoundElement | null;
  if (statusGroup && !statusGroup._bound) {
    statusGroup._bound = true;
    statusGroup.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target && typeof target.closest === 'function' ? target.closest('.filter-pill') : null;
      if (!btn) return;
      const status = btn.getAttribute('data-status');
      if (status && window.OlymposSignals) {
        statusGroup.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('active', p === btn);
        });
        paginaAtual = 1;
        window.OlymposSignals.filterStatus.value = status;
        renderFila();
      }
    });
  }

  const urgGroup = document.getElementById('filterUrgenciaGroup') as BoundElement | null;
  if (urgGroup && !urgGroup._bound) {
    urgGroup._bound = true;
    urgGroup.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target && typeof target.closest === 'function' ? target.closest('.filter-pill') : null;
      if (!btn) return;
      const urg = btn.getAttribute('data-urgencia');
      if (urg && window.OlymposSignals) {
        urgGroup.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('active', p === btn);
        });
        paginaAtual = 1;
        window.OlymposSignals.filterUrgencia.value = urg;
        renderFila();
      }
    });
  }
}

function obterSupabaseClient(): any {
  if (!window.OlymposSupabase) return null;
  if (typeof window.OlymposSupabase.getClient === 'function') {
    return window.OlymposSupabase.getClient() || window.OlymposSupabase.client || null;
  }
  return window.OlymposSupabase.client || null;
}

function obterOperadorAtual(): string {
  if (window.OlymposApp && typeof window.OlymposApp.getSession === 'function') {
    const sess = window.OlymposApp.getSession();
    if (sess && (sess.nome || sess.email)) {
      return String(sess.nome || sess.email);
    }
  }
  return 'Operador Hub Olympos';
}

function parseDataSegura(val: unknown, fallback?: Date): Date {
  if (!val) return fallback || new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? fallback || new Date() : val;
  const s = String(val).trim();
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (dmy) {
    return new Date(
      parseInt(dmy[3], 10),
      parseInt(dmy[2], 10) - 1,
      parseInt(dmy[1], 10),
      dmy[4] ? parseInt(dmy[4], 10) : 8,
      dmy[5] ? parseInt(dmy[5], 10) : 0,
      dmy[6] ? parseInt(dmy[6], 10) : 0
    );
  }
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? fallback || new Date() : parsed;
}

function extrairLinksAnexosSafe(ticket: Record<string, any> | null): string[] {
  if (!ticket) return [];
  const candidatos: string[] = [];
  if (Array.isArray(ticket.anexos_links)) {
    ticket.anexos_links.forEach((item: unknown) => {
      if (item) candidatos.push(String(item));
    });
  }
  if (ticket.anexos) {
    String(ticket.anexos)
      .split(/[\r\n,;|]+|\s+(?=https?:\/\/)/i)
      .forEach((part) => {
        const trimmed = String(part || '').trim();
        if (trimmed) candidatos.push(trimmed);
      });
  }
  const vistos: Record<string, boolean> = {};
  const validos: string[] = [];
  for (let i = 0; i < candidatos.length; i++) {
    const raw = candidatos[i].trim();
    if (!/^https?:\/\/\S+/i.test(raw)) continue;
    if (!vistos[raw]) {
      vistos[raw] = true;
      validos.push(raw);
    }
  }
  return validos;
}

function carregarChamados(forcarRecarregamento?: boolean): void {
  const sessao = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  if (!sessao || !sessao.perfil) {
    armazenarNaFila([]);
    return;
  }

  if (isFetchingChamados && !forcarRecarregamento) {
    return;
  }
  isFetchingChamados = true;

  const container = document.getElementById('chamadosListaContainer');
  if (container && (!window.OlymposSignals || window.OlymposSignals.tickets.peek().length === 0 || forcarRecarregamento)) {
    container.innerHTML =
      `<div class="empty-state-card" style="padding: 36px; text-align: center;"><div class="empty-state-icon">${window.OlymposIcons ? window.OlymposIcons.ui('hourglass') : ''}</div><p>Carregando solicitações em aberto...</p></div>`;
  }

  const sbClient = obterSupabaseClient();
  if (sbClient) {
    sbClient
      .from('pendencias_solicitacoes')
      .select('*')
      .order('criado_em', { ascending: true })
      .then((res: any) => {
        if (!res.error && res.data && res.data.length > 0) {
          isFetchingChamados = false;
          armazenarNaFila(res.data);
          return;
        }
        consultarFallbackGas();
      })
      .catch((err: unknown) => {
        console.warn('[Chamados] Erro ao consultar Supabase, acionando fallback GAS:', err);
        consultarFallbackGas();
      });
  } else {
    consultarFallbackGas();
  }
}

function consultarFallbackGas(): void {
  if (window.OlymposApi && typeof window.OlymposApi.chamar === 'function') {
    window.OlymposApi.chamar(
      'chamados_listar',
      {},
      (res: any) => {
        isFetchingChamados = false;
        const dados = res && res.chamados ? res.chamados : res && res.data ? res.data : res;
        armazenarNaFila(Array.isArray(dados) && dados.length > 0 ? dados : CANONICAL_MOCK_CHAMADOS);
      },
      () => {
        isFetchingChamados = false;
        armazenarNaFila(CANONICAL_MOCK_CHAMADOS);
      }
    );
  } else {
    isFetchingChamados = false;
    armazenarNaFila(CANONICAL_MOCK_CHAMADOS);
  }
}

function filtrarPorIsolamentoSetorial(lista: any[]): any[] {
  if (!Array.isArray(lista)) return [];
  const rbac = window.OlymposRbac;
  if (!rbac || typeof rbac.isModerador !== 'function') return lista;
  if (rbac.isModerador() || rbac.isGabinete()) return lista;

  const meuSetor = String(rbac.getSetorAtual() || '').toUpperCase();
  const minhaSigla = String(rbac.getSiglaOficioAtual() || '').toUpperCase();
  const infoSetor = rbac.SETORES_MAP && rbac.SETORES_MAP[meuSetor];
  const nomeSetorNorm = String(infoSetor ? infoSetor.nome : '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const sess = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  const meuUid = sess && (sess.user?.id || sess.profile?.id || '');
  const meuEmail = String((sess && (sess.user?.email || sess.usuario)) || '').trim().toLowerCase();

  return lista.filter((t) => {
    if (meuUid && t.responsavel_id && String(t.responsavel_id) === String(meuUid)) return true;
    if (meuEmail && t.email && String(t.email).trim().toLowerCase() === meuEmail) return true;
    const tSetorCod = String(t.setor_codigo || '').toUpperCase();
    if (tSetorCod && meuSetor && tSetorCod === meuSetor) return true;
    const tSetorRaw = String(t.setor || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (!tSetorRaw) return false;
    if (tSetorRaw === meuSetor || tSetorRaw === minhaSigla) return true;
    if (nomeSetorNorm && (nomeSetorNorm.indexOf(tSetorRaw) !== -1 || tSetorRaw.indexOf(meuSetor.replace(/_/g, ' ')) !== -1)) {
      return true;
    }
    return false;
  });
}

function armazenarNaFila(lista: any[]): void {
  const listaIsolada = filtrarPorIsolamentoSetorial(lista);
  if (window.OlymposSignals) {
    window.OlymposSignals.loadTickets(listaIsolada);
  }
  renderFila();
  atualizarTelemetriaHero();
}

function formatarDataHora(val: unknown): string {
  if (!val) return '--';
  const d = new Date(val as string | number);
  if (isNaN(d.getTime())) return String(val);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

function calcularSlaCard(ticket: Record<string, any>, filaIndex: number): string {
  const rawDt = ticket.criado_em || ticket.carimbo_data_hora || ticket.created_at || new Date();
  if (window.SlaEngine && typeof window.SlaEngine.calcularSla === 'function') {
    try {
      const sla = window.SlaEngine.calcularSla(rawDt, filaIndex);
      return sla.textoFormatado || (sla.dataEntregaEstimada ? formatarDataHora(sla.dataEntregaEstimada) : '--');
    } catch {
      return formatarDataHora(rawDt);
    }
  }
  return formatarDataHora(rawDt);
}

function buildCardActions(ticket: Record<string, any>, status: string): string {
  const idSafe = window.OlymposApp ? window.OlymposApp.escapeHtml(ticket.id) : ticket.id;
  if (status === 'RESOLVIDO' || status === 'CONCLUIDO') {
    return `<span class="text-success" style="font-weight: 600; font-size: 0.82rem;">${window.OlymposIcons ? window.OlymposIcons.ui('check') : ''} Demanda concluída com sucesso</span>`;
  }

  const parts: string[] = [];
  if (status !== 'EM_ATENDIMENTO' && status !== 'EM_ANDAMENTO') {
    parts.push(`
        <button type="button" class="btn-atendimento-chamado"
                onclick="window.marcarAtendimentoChamado('${idSafe}')"
                data-action="chamados_marcar_atendimento"
                title="Marcar chamado como em atendimento">
          ${window.OlymposIcons ? window.OlymposIcons.ui('eye') : ''} Em Atendimento
        </button>
      `);
  }

  parts.push(`
      <button type="button" class="btn btn-primary btn-finalizar-chamado"
              onclick="window.finalizarChamado('${idSafe}')"
              data-action="chamados_finalizar"
              title="Confirmar conclusão da solicitação">
        Finalizar
      </button>
    `);

  return parts.join('\n');
}

function bindSpotlightInteractions(container: HTMLElement): void {
  if (!container || typeof container.querySelectorAll !== 'function') return;
  container.querySelectorAll<BoundElement>('.spotlight-card').forEach((card) => {
    if (card._boundSpotlight) return;
    card._boundSpotlight = true;
    card.addEventListener('mousemove', (e: MouseEvent) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
      card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
    });
  });
}

function renderFila(): void {
  const container = document.getElementById('chamadosListaContainer');
  if (!container) return;

  if (!window.OlymposSignals) {
    container.innerHTML = '<div class="empty-state-card"><p>Módulo de Signals não inicializado.</p></div>';
    return;
  }

  const tickets = window.OlymposSignals.getFilteredTickets();
  const allTickets = window.OlymposSignals.tickets.value;
  const pagBar = document.getElementById('chamadosPaginacaoBar');

  atualizarKpisView(allTickets);
  sincronizarChipsChamados(tickets.length);

  if (!tickets || tickets.length === 0) {
    if (pagBar) pagBar.classList.add('hidden');
    const canCreate = !document.getElementById('btnNovaPendenciaInterna')?.classList.contains('hidden');
    container.innerHTML = `
        <div id="emptyChamadosState" class="empty-state-card olympos-empty-state" style="padding: 40px 20px; text-align: center; background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg);">
          <div class="empty-state-icon" style="font-size: 2.2rem; margin-bottom: 8px;">${window.OlymposIcons ? window.OlymposIcons.ui('party') : ''}</div>
          <h4 style="font-size: 1.15rem; color: var(--text-primary); margin: 0 0 6px;">Nenhuma pendência encontrada</h4>
          <p style="font-size: 0.88rem; color: var(--text-secondary); margin: 0;">Não há chamados com os filtros selecionados no momento.</p>
          <div class="empty-state-actions">
            <button type="button" id="chamadosEmptyClearBtn" class="btn btn-secondary btn-sm">Limpar filtros</button>
            ${canCreate ? '<button type="button" id="chamadosEmptyNovaBtn" class="btn btn-primary btn-sm">+ Nova Pendência</button>' : ''}
          </div>
        </div>
      `;
    document.getElementById('chamadosEmptyClearBtn')?.addEventListener('click', limparFiltrosChamados);
    document.getElementById('chamadosEmptyNovaBtn')?.addEventListener('click', () => {
      document.getElementById('btnNovaPendenciaInterna')?.click();
    });
    return;
  }

  const esc =
    window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function'
      ? window.OlymposApp.escapeHtml
      : (v: unknown) => String(v == null ? '' : v);
  const iconPaperclip = window.OlymposIcons ? window.OlymposIcons.ui('paperclip') : '';

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(tickets, paginaAtual, ITENS_POR_PAGINA)
      : { items: tickets, paginaAtual: 1, totalPaginas: 1, totalItens: tickets.length, inicio: 1, fim: tickets.length, inicioIndice: 0 };
  paginaAtual = pag.paginaAtual;

  const htmlParts: string[] = [];
  for (let i = 0; i < pag.items.length; i++) {
    const t = pag.items[i];
    const isUrgent = Boolean(t.urgencia_ativa);
    const isEscalated = Boolean(t.escalonado_24h);
    const slaFormatado = calcularSlaCard(t, (pag.inicioIndice || 0) + i);
    const status = String(t.status || 'ABERTO').toUpperCase();

    const badgeUrgente = isUrgent
      ? `<span class="badge-urgente badge badge-urgent animate-pulse">${window.OlymposIcons ? window.OlymposIcons.ui('siren') : ''} ${isEscalated ? 'ESCALONADO 24H' : 'URGENTE'}</span>`
      : '';

    const actionsHtml = buildCardActions(t, status);
    const protocoloExibir = t.numero_protocolo || t.id;
    const solicitanteNome = t.nome || t.nome_completo || 'Solicitante SMEB';
    const solicitanteEmail = t.email || t.email_solicitante || '';
    const setorExibir = t.setor || 'Geral';
    const dataLimiteExibir = t.dia_entrega || t.data_limite_entrega || t.dia_entrega_solicitado || 'Conforme fila';
    const aberturaRaw = t.carimbo_data_hora || t.criado_em || t.created_at;
    const assuntoTipo = t.assunto_tipo || '';
    const justificativaExibir = t.justificativa || t.descricao || 'Sem justificativa informada.';
    const linksAnexos = extrairLinksAnexosSafe(t);

    const anexosHtml =
      linksAnexos.length > 0
        ? `<div class="chamado-anexos" style="margin-top: 8px; display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.82rem;">` +
          linksAnexos
            .map((url, idx) => {
              const label = linksAnexos.length > 1 ? `Ver Documento Anexo ${idx + 1} ↗` : 'Ver Documento Anexo ↗';
              return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="color: var(--accent-primary); text-decoration: underline;">${iconPaperclip} ${label}</a>`;
            })
            .join('') +
          `</div>`
        : '';

    const assuntoHtml = assuntoTipo
      ? `<span class="badge-assunto" style="background: var(--bg-base); color: var(--text-primary); border: 1px solid var(--border-hairline); padding: 2px 8px; border-radius: 9999px; font-size: 0.72rem; font-weight: 600;">${esc(assuntoTipo)}</span>`
      : '';

    const catOp = String(t.categoria_operacional || '').toUpperCase();
    const catOpHtml =
      catOp && catOp !== 'GERAL'
        ? `<span class="badge-assunto" style="background: var(--bg-base); color: var(--text-primary); border: 1px solid var(--border-hairline); padding: 2px 8px; border-radius: 9999px; font-size: 0.72rem; font-weight: 600;">${catOp === 'MANUTENCAO_ESCOLAR' ? 'Manutenção Escolar' : esc(catOp)}</span>`
        : '';

    const inepPillHtml =
      t.codigo_inep || t.escola_id
        ? `<button type="button" class="chamado-inep-pill" data-open-ficha-inep="${esc(t.codigo_inep || '')}" data-open-ficha-escola="${esc(t.escola_id || '')}" title="Abrir Ficha Escola 360">${t.codigo_inep ? `INEP ${esc(t.codigo_inep)}` : `Unidade ${esc(t.escola_id)}`}</button>`
        : '';

    const protoEntradaHtml = t.protocolo_entrada_id
      ? `<button type="button" class="chamado-proto-btn" data-filter-protocolo-entrada="${esc(t.protocolo_entrada_id)}" title="Filtrar chamados deste ofício/protocolo">Protocolo 1:N</button>`
      : '';

    const emailHtml = solicitanteEmail ? ` • <span>E-mail: <strong>${esc(solicitanteEmail)}</strong></span>` : '';

    htmlParts.push(`
        <div class="chamado-card surface-card spotlight-card ${isUrgent ? 'chamado-urgente' : ''}"
             data-id="${esc(t.id)}"
             data-status="${esc(status)}"
             data-urgente="${isUrgent ? 'true' : 'false'}">
          <div class="chamado-header">
            <span class="chamado-id font-mono">#${esc(protocoloExibir)}</span>
            ${t.numero_protocolo ? `<olympos-copy-chip value="${esc(t.numero_protocolo)}" label="Copiar protocolo"></olympos-copy-chip>` : ''}
            ${inepPillHtml}
            ${catOpHtml}
            ${protoEntradaHtml}
            ${assuntoHtml}
            ${badgeUrgente}
            <span class="badge-sla sla-badge">Previsão: ${esc(slaFormatado)}</span>
            <span class="badge-status" style="background: var(--bg-base); color: var(--text-muted); border: 1px solid var(--border-hairline);">${esc(status)}</span>
          </div>

          <div class="chamado-body">
            <h4 class="text-primary">${esc(solicitanteNome)}</h4>
            <p class="text-secondary">
              <span>Setor: <strong>${esc(setorExibir)}</strong></span>${emailHtml} •
              <span>Data limite: <strong>${esc(dataLimiteExibir)}</strong></span> •
              <span class="text-muted">Carimbo: ${esc(formatarDataHora(aberturaRaw))} (aguardando há ${esc(t.horas_em_aberto || 0)}h)</span>
            </p>
            <div class="chamado-descricao">
              ${esc(justificativaExibir)}
            </div>
            ${anexosHtml}
          </div>

          <div class="chamado-actions">
            ${actionsHtml}
          </div>
        </div>
      `);
  }

  container.innerHTML = htmlParts.join('\n');
  bindSpotlightInteractions(container);

  if (!(container as BoundElement & { _boundF13Clicks?: boolean })._boundF13Clicks) {
    (container as BoundElement & { _boundF13Clicks?: boolean })._boundF13Clicks = true;
    container.addEventListener('click', (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;

      const fichaBtn = target.closest<HTMLElement>('[data-open-ficha-inep]');
      if (fichaBtn) {
        ev.stopPropagation();
        const inep = fichaBtn.getAttribute('data-open-ficha-inep') || null;
        const escolaId = fichaBtn.getAttribute('data-open-ficha-escola') || null;
        void import('./escolas/fichaEscola360Drawer').then((m) =>
          m.openFichaEscola360Drawer({ id: escolaId, inep })
        );
        return;
      }

      const protoBtn = target.closest<HTMLElement>('[data-filter-protocolo-entrada]');
      if (protoBtn) {
        ev.stopPropagation();
        const protoId = protoBtn.getAttribute('data-filter-protocolo-entrada') || '';
        if (window.OlymposSignals?.filterProtocoloEntrada) {
          window.OlymposSignals.filterProtocoloEntrada.value = protoId;
          paginaAtual = 1;
          renderFila();
        }
      }
    });
  }

  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const resPag = window.OlymposPagination.renderizarControles({
      barEl: 'chamadosPaginacaoBar',
      containers: 'chamadosPaginacaoControles',
      infoEl: 'chamadosPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual,
      itensPorPagina: ITENS_POR_PAGINA,
      rotuloItem: 'chamados',
      rotuloVazio: 'Nenhuma pendência encontrada',
      onPageChange: (novaPagina: number) => {
        paginaAtual = novaPagina;
        renderFila();
      }
    });
    paginaAtual = resPag.paginaAtual;
  }
}

function atualizarKpisView(tickets: any[]): void {
  if (!Array.isArray(tickets)) return;
  const now = new Date();
  let totalAbertos = 0;
  let urgentes = 0;
  let resolvidos = 0;
  let earliestPending: Date | null = null;

  for (let i = 0; i < tickets.length; i++) {
    const t = tickets[i];
    const st = String(t.status || '').toUpperCase();
    if (st === 'RESOLVIDO' || st === 'CONCLUIDO') {
      resolvidos++;
    } else {
      totalAbertos++;
      const dt = parseDataSegura(t.criado_em || t.carimbo_data_hora || t.created_at, now);
      if (!earliestPending || dt < earliestPending) earliestPending = dt;
      const isOrigUrgent =
        t.urgencia === true ||
        t.urgente === true ||
        ['sim', 'true', '1'].indexOf(
          String(t.urgencia != null ? t.urgencia : t.urgente_solicitado || '').trim().toLowerCase()
        ) !== -1;
      const ageHours = Math.max(0, (now.getTime() - dt.getTime()) / (3600 * 1000));
      if (isOrigUrgent || (!t.lido_em && ageHours >= 24)) urgentes++;
    }
  }

  const elTotal = document.getElementById('kpiChamadosTotal');
  const elFila = document.getElementById('kpiChamadosFilaTotal');
  const elUrg = document.getElementById('kpiChamadosUrgentes');
  const elUrgBadge = document.getElementById('kpiChamadosUrgentesBadge');
  const elRes = document.getElementById('kpiChamadosResolvidos');
  const elSlaMedio = document.getElementById('kpiChamadosSlaMedio');

  if (elTotal) elTotal.textContent = String(totalAbertos);
  if (elFila) elFila.textContent = `${totalAbertos} na fila`;
  if (elUrg) elUrg.textContent = String(urgentes);
  if (elUrgBadge) elUrgBadge.innerHTML = `${window.OlymposIcons ? window.OlymposIcons.ui('siren') : ''} ${urgentes} Urgentes`;
  if (elRes) elRes.textContent = String(resolvidos);

  if (elSlaMedio) {
    if (earliestPending && window.SlaEngine) {
      try {
        const pred = window.SlaEngine.calcularSla(earliestPending, totalAbertos - 1);
        elSlaMedio.textContent = pred.textoFormatado ? pred.textoFormatado.split(' ')[0] : 'Hoje';
      } catch {
        elSlaMedio.textContent = '08h–15h';
      }
    } else {
      elSlaMedio.textContent = '08h–15h';
    }
  }
}

function atualizarTelemetriaHero(): void {
  const elHeroChamados = document.getElementById('heroTelemetryChamados');
  if (!elHeroChamados) return;
  const sessao = window.OlymposApp && typeof window.OlymposApp.getSession === 'function' ? window.OlymposApp.getSession() : null;
  if (!sessao || !sessao.perfil) {
    elHeroChamados.textContent = '--';
    return;
  }
  if (!window.OlymposSignals) return;
  const fila = window.OlymposSignals.getActiveQueue();
  elHeroChamados.textContent = `${fila.length} demandas`;
  if (window.OlymposViews?.visaoGeral && typeof window.OlymposViews.visaoGeral.atualizarTelemetriaCientifica === 'function') {
    window.OlymposViews.visaoGeral.atualizarTelemetriaCientifica();
  }
}

function marcarAtendimento(id: string): void {
  if (!id) return;
  const nowIso = new Date().toISOString();
  const operador = obterOperadorAtual();

  if (window.OlymposSignals) {
    window.OlymposSignals.updateTicket(id, {
      status: 'EM_ANDAMENTO',
      lido_em: nowIso,
      atendido_por: operador
    });
  }

  window.OlymposApp?.showToast?.(`Chamado #${id} em atendimento.`, 'info');

  window.OlymposApi?.chamar?.('chamados_marcar_atendimento', { id, atendido_por: operador }, () => {}, () => {});

  const sbClient = obterSupabaseClient();
  if (sbClient) {
    sbClient
      .from('pendencias_solicitacoes')
      .update({ status: 'EM_ANDAMENTO', lido_em: nowIso })
      .eq('id', id)
      .then((res: any) => {
        if (res && res.error) console.warn('[Chamados] Erro ao atualizar atendimento no Supabase:', res.error);
      });
  }
}

function finalizar(id: string): void {
  if (!id) return;
  const nowIso = new Date().toISOString();
  const operador = obterOperadorAtual();
  const obsResolucao = 'Finalização confirmada via interface de usuário';

  // [SEGURANCA] RESTRIÇÃO ESTRITA: ZERO DISPARO DE E-MAIL AO FINALIZAR
  if (window.OlymposSignals) {
    window.OlymposSignals.updateTicket(id, {
      status: 'RESOLVIDO',
      finalizado_em: nowIso,
      resolvido_por: operador,
      observacoes_resolucao: obsResolucao
    });
  }

  window.OlymposApp?.showToast?.(`Chamado #${id} finalizado com sucesso!`, 'success');

  window.OlymposApi?.chamar?.(
    'chamados_finalizar',
    { id, resolvido_por: operador, observacoes: obsResolucao },
    () => {},
    () => {}
  );

  const sbClient = obterSupabaseClient();
  if (sbClient) {
    sbClient
      .from('pendencias_solicitacoes')
      .update({
        status: 'RESOLVIDO',
        finalizado_em: nowIso,
        resolvido_por: operador,
        observacoes_resolucao: obsResolucao
      })
      .eq('id', id)
      .then((res: any) => {
        if (res && res.error) console.warn('[Chamados] Erro ao finalizar chamado no Supabase:', res.error);
      });
  }
}

export const chamadosView = {
  init,
  carregarChamados,
  marcarAtendimento,
  finalizar,
  renderFila
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.chamados = chamadosView;
  window.OlymposChamados = chamadosView;
  window.finalizarChamado = finalizar;
  window.marcarAtendimentoChamado = marcarAtendimento;
}

export default chamadosView;
