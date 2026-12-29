/**
 * Hub Olympos V5.9 — Página Modular 10: Configurações, Gateway Dual-Front & Preferências
 */
import { closeModal, openModal } from '../core/modalManager';

interface BoundElement extends HTMLElement {
  _bound?: boolean;
}

interface UsuarioOperador {
  id: string;
  full_name?: string;
  nome?: string;
  email: string;
  role: string;
  setor_codigo?: string;
  cargo_setor?: string;
  department?: string;
  departamento?: string;
  ativo?: boolean;
}

let usuariosLista: UsuarioOperador[] = [];
let subtabAtiva = 'conexao';
let paginaUsuarios = 1;
let sortModeUsuarios = 'nome_asc';
const ITENS_USUARIOS_POR_PAGINA = 10;
const pingHistory: Array<{ ok: boolean; latency: number | null }> = [];



function init(initialSubtab?: string): void {
  if (initialSubtab) subtabAtiva = initialSubtab;
  bindEvents();
  carregarValoresAtuais();
  alternarSubtab(subtabAtiva, 'replace');
}

function bindEvents(): void {
  const bind = (id: string, evt: string, fn: EventListener) => {
    const el = document.getElementById(id) as BoundElement | null;
    if (el && !el._bound) {
      el._bound = true;
      el.addEventListener(evt, fn);
    }
  };

  bind('configTestarApiBtn', 'click', testarConexaoApi);
  bind('configLogoutBtn', 'click', () => window.OlymposApp.fazerLogout());
  bind('configLoginBtn', 'click', () => window.OlymposApp?.solicitarLogin?.());
  bind('ajustesSecao', 'change', (event: Event) => alternarSubtab((event.target as HTMLSelectElement).value, 'push'));
  bind('configTemaSelect', 'change', (e: Event) => {
    window.OlymposApp.definirTema((e.target as HTMLSelectElement).value);
  });

  const tabsContainer = document.getElementById('configSubtabsUi5') as BoundElement | null;
  if (tabsContainer && !tabsContainer._bound) {
    tabsContainer._bound = true;
    tabsContainer.addEventListener('click', (ev: Event) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('[role="tab"][data-subtab]');
      const nextTab = target?.getAttribute('data-subtab') || '';
      if (nextTab) {
        alternarSubtab(nextTab, 'push');
      }
    });
    tabsContainer.addEventListener('keydown', (ev: Event) => {
      const ke = ev as KeyboardEvent;
      const tabs = Array.from(tabsContainer.querySelectorAll<HTMLButtonElement>('[role="tab"][data-subtab]'));
      const index = tabs.indexOf(ke.target as HTMLButtonElement);
      if (index < 0 || tabs.length === 0) return;
      const nextMap: Record<string, number> = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      const nextIdx = nextMap[ke.key];
      if (nextIdx === undefined) return;
      ke.preventDefault();
      const nextBtn = tabs[nextIdx];
      nextBtn.focus();
      const nextTab = nextBtn.getAttribute('data-subtab') || '';
      if (nextTab) alternarSubtab(nextTab, 'push');
    });
  }

  document.querySelectorAll<BoundElement>('.subnav-tab[data-subtab], .subtab-btn[data-subtab]').forEach((btn) => {
    if (!btn._bound) {
      btn._bound = true;
      btn.addEventListener('click', () => {
        alternarSubtab(btn.getAttribute('data-subtab') || '');
      });
    }
  });

  bind('btnAbrirModalNovoUsuario', 'click', () => {
    window.OlymposApp?.abrirModalNovoUsuario?.();
  });

  bind('btnRecarregarUsuarios', 'click', () => {
    void carregarUsuarios();
  });
  bind('buscarOperadores', 'input', () => {
    paginaUsuarios = 1;
    renderizarTabelaUsuarios();
  });
  bind('usuariosSortSelect', 'change', function (this: HTMLSelectElement) {
    sortModeUsuarios = this.value || 'nome_asc';
    paginaUsuarios = 1;
    renderizarTabelaUsuarios();
  });

  bind('closeModalEditarUsuarioBtn', 'click', fecharModalEditarUsuario);
  bind('btnCancelarEditarUsuario', 'click', fecharModalEditarUsuario);

  const formEditarUser = document.getElementById('formEditarUsuario') as (HTMLFormElement & BoundElement) | null;
  if (formEditarUser && !formEditarUser._bound) {
    formEditarUser._bound = true;
    formEditarUser.addEventListener('submit', (e) => {
      void salvarEdicaoUsuario(e);
    });
  }

  const mapSetorToRole = (setorCod: string): string => {
    const rbac = window.OlymposRbac;
    if (rbac?.SETORES_MAP?.[setorCod]) return rbac.SETORES_MAP[setorCod].legacyRole;
    if (setorCod === 'MODERADOR') return 'MODERADOR';
    if (setorCod === 'GABINETE') return 'ADMIN_GABINETE';
    if (setorCod === 'RECURSOS_HUMANOS') return 'RH_COMISSAO';
    if (setorCod === 'JURIDICO') return 'JURIDICO';
    return 'PEDAGOGICO_EVENTOS';
  };

  bind('novoUsuarioSetor', 'change', (e: Event) => {
    const rSel = document.getElementById('novoUsuarioRole') as HTMLSelectElement | null;
    if (rSel) rSel.value = mapSetorToRole((e.target as HTMLSelectElement).value);
  });
  bind('editarUsuarioSetor', 'change', (e: Event) => {
    const rSel = document.getElementById('editarUsuarioRole') as HTMLSelectElement | null;
    if (rSel) rSel.value = mapSetorToRole((e.target as HTMLSelectElement).value);
  });
  bind('btnRecarregarUsuarios', 'click', () => {
    void carregarUsuarios();
  });
}

function podeAcessarBuscaAjustesFailClosed(): boolean {
  const session = window.OlymposApp?.getSession?.();
  const role = String(session?.perfil?.id || session?.profile?.role || '').toUpperCase();
  const isAuth = Boolean(session && (session.perfil || session.user || session.token) && role && role !== 'VISITANTE');
  if (!isAuth) return false;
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
}

function podeAcessarSubtabAjustes(subtabId: string): boolean {
  if (subtabId === 'conexao' || subtabId === 'aparencia' || subtabId === 'oraculo') return true;
  if (subtabId === 'busca') return podeAcessarBuscaAjustesFailClosed();
  const session = window.OlymposApp?.getSession?.();
  const role = String(session?.perfil?.id || session?.profile?.role || '').toUpperCase();
  const isAuth = Boolean(session && (session.perfil || session.user || session.token) && role !== 'VISITANTE');
  if (subtabId === 'automacoes') return isAuth;
  const isMod = Boolean(
    isAuth && (role === 'MODERADOR' || window.OlymposApp?.isModerador?.() || window.OlymposRbac?.isModerador?.()),
  );
  const isGab = Boolean(isAuth && (role === 'ADMIN_GABINETE' || window.OlymposRbac?.isGabinete?.()));
  if (subtabId === 'usuarios' || subtabId === 'personas') {
    return isMod || isGab;
  }
  if (subtabId === 'auditoria') {
    return isMod;
  }
  return false;
}

const AJUSTES_SUBTABS_DEF: Array<{ id: string; subtab: string; text: string; icon: string }> = [
  { id: 'subtabBtnAjustesConexao', subtab: 'conexao', text: 'Conectividade & Gateway', icon: 'action-settings' },
  { id: 'subtabBtnAjustesOraculo', subtab: 'oraculo', text: 'Pesquisa', icon: 'lightbulb' },
  { id: 'subtabBtnAjustesBusca', subtab: 'busca', text: 'Acervo', icon: 'search' },
  { id: 'subtabBtnAjustesAparencia', subtab: 'aparencia', text: 'Aparência & Tema', icon: 'palette' },
  { id: 'subtabBtnAjustesUsuarios', subtab: 'usuarios', text: 'Usuários & Permissões', icon: 'group' },
  { id: 'subtabBtnAjustesPersonas', subtab: 'personas', text: 'Personas & Memórias', icon: 'collaborate' },
  { id: 'subtabBtnAjustesAutomacoes', subtab: 'automacoes', text: 'Automações & Notificações', icon: 'bell' },
  { id: 'subtabBtnAjustesAuditoria', subtab: 'auditoria', text: 'Auditoria & DR', icon: 'shield' },
];

const detachedSubtabEls = new Map<string, HTMLElement>();

function sincronizarSubtabsUi5(activeId: string): void {
  const container = document.getElementById('configSubtabsUi5');
  if (!container) return;

  AJUSTES_SUBTABS_DEF.forEach((def) => {
    const existing = document.getElementById(def.id);
    if (existing && existing.parentElement === container) {
      detachedSubtabEls.set(def.subtab, existing);
    }
  });

  const allowedDefs = AJUSTES_SUBTABS_DEF.filter((def) => podeAcessarSubtabAjustes(def.subtab));
  const seletor = document.getElementById('ajustesSecao') as HTMLSelectElement | null;
  if (seletor) {
    seletor.replaceChildren(...allowedDefs.map(def => new Option(def.text, def.subtab)));
    seletor.value = activeId;
  }
  const allowedKeys = allowedDefs.map((d) => d.subtab);
  const currentKeys = Array.from(container.children).map((c) => c.getAttribute('data-subtab') || '');
  const needsReorder =
    currentKeys.length !== allowedKeys.length || currentKeys.some((k, idx) => k !== allowedKeys[idx]);

  if (needsReorder) {
    const allowedSet = new Set(allowedKeys);
    Array.from(container.children).forEach((child) => {
      const el = child as HTMLElement;
      const key = el.getAttribute('data-subtab') || '';
      if (key && !allowedSet.has(key)) {
        detachedSubtabEls.set(key, el);
        el.remove();
      }
    });

    allowedDefs.forEach((def) => {
      let tabEl = detachedSubtabEls.get(def.subtab) || document.getElementById(def.id);
      if (!tabEl) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.className = 'ol-tab-btn';
        btn.id = def.id;
        btn.setAttribute('data-subtab', def.subtab);
        btn.textContent = def.text;
        tabEl = btn;
        detachedSubtabEls.set(def.subtab, tabEl);
      }
      container.appendChild(tabEl);
    });
  }

  allowedDefs.forEach((def) => {
    const tabEl = detachedSubtabEls.get(def.subtab) || document.getElementById(def.id);
    if (!tabEl) return;
    const isCurrent = def.subtab === activeId;
    tabEl.classList.toggle('is-active', isCurrent);
    tabEl.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
    tabEl.setAttribute('tabindex', isCurrent ? '0' : '-1');
  });
}

function alternarSubtab(subtabId: string, historyMode: 'push' | 'replace' | 'none' = 'replace'): void {
  if (!subtabId) return;
  if (!podeAcessarSubtabAjustes(subtabId)) {
    if (subtabId === 'busca') {
      window.OlymposViews?.busca?.limparEstado?.('Acesso ao Acervo indisponível para o seu perfil atual.');
      subtabId = 'oraculo';
    } else {
      subtabId = 'conexao';
    }
  }
  subtabAtiva = subtabId;
  if (historyMode !== 'none' && /^#(?:configuracoes|ajustes|auditoria|personas|oraculo|busca)(?:\?|$)/.test(location.hash)) {
    const hash = subtabId === 'conexao' ? '#configuracoes' : '#configuracoes?tab=' + encodeURIComponent(subtabId);
    const alias = (subtabId === 'auditoria' || subtabId === 'oraculo' || subtabId === 'busca') && location.hash === '#' + subtabId;
    if (!alias && location.hash !== hash) {
      if (historyMode === 'push') history.pushState(history.state, '', hash);
      else history.replaceState(history.state, '', hash);
    }
  }
  sincronizarSubtabsUi5(subtabId);
  const router = window.OlymposRouter as
    | { getPaginaAtual?: () => string; atualizarCabecalho?: (p: string, s?: string | null) => void }
    | undefined;
  if (!router?.getPaginaAtual || router.getPaginaAtual() === 'configuracoes') {
    router?.atualizarCabecalho?.('configuracoes', subtabId);
  }

  document.querySelectorAll('.subnav-tab[data-subtab], .subtab-btn[data-subtab]').forEach((btn) => {
    const isCurrent = btn.getAttribute('data-subtab') === subtabId;
    btn.classList.toggle('active', isCurrent);
    if (btn.getAttribute('role') === 'tab') {
      btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
    }
  });

  const mapSubpanes: Record<string, string> = {
    conexao: 'subpaneAjustesConexao',
    oraculo: 'subpaneAjustesOraculo',
    busca: 'subpaneAjustesBusca',
    aparencia: 'subpaneAjustesAparencia',
    usuarios: 'subpaneAjustesUsuarios',
    personas: 'subpaneAjustesPersonas',
    automacoes: 'subpaneAjustesAutomacoes',
    auditoria: 'subpaneAjustesAuditoria'
  };

  Object.keys(mapSubpanes).forEach((key) => {
    const el = document.getElementById(mapSubpanes[key]);
    if (el) {
      const isCurrent = key === subtabId;
      el.classList.toggle('active', isCurrent);
      el.classList.toggle('hidden', !isCurrent);
      el.style.display = isCurrent ? 'block' : 'none';
    }
  });

  if (subtabId === 'conexao') {
    if (pingHistory.length === 0) testarConexaoApi();
  } else if (subtabId === 'usuarios') {
    void carregarUsuarios();
    if (typeof window.OlymposConfigRbacMount === 'function') window.OlymposConfigRbacMount();
    if (typeof window.OlymposConfigOnboardingMount === 'function') window.OlymposConfigOnboardingMount();
  } else if (subtabId === 'personas') {
    window.OlymposViews?.personas?.init?.();
    if (typeof window.OlymposConfigPersonasMount === 'function') window.OlymposConfigPersonasMount();
  } else if (subtabId === 'automacoes') {
    if (typeof window.OlymposConfigAutomacoesMount === 'function') window.OlymposConfigAutomacoesMount();
  } else if (subtabId === 'oraculo') {
    if (typeof window.OlymposConfigOraculoMount === 'function') window.OlymposConfigOraculoMount();
  } else if (subtabId === 'busca') {
    if (typeof window.OlymposConfigBuscaMount === 'function') window.OlymposConfigBuscaMount();
  } else if (subtabId === 'auditoria') {
    if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
      alternarSubtab('conexao');
      return;
    }
    if (typeof window.OlymposConfigAuditoriaMount === 'function') window.OlymposConfigAuditoriaMount();
  }

  window.OlymposIcons?.hydrateAll?.();
}

async function carregarUsuarios(): Promise<void> {
  const container = document.getElementById('tabelaUsuariosContainer');
  const pagBar = document.getElementById('usuariosPaginacaoBar');
  if (!container) return;

  if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
    container.replaceChildren();
    if (pagBar) pagBar.classList.add('hidden');
    return;
  }

  container.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted);">Carregando operadores do Supabase...</div>';
  if (pagBar) pagBar.classList.add('hidden');

  let lista: UsuarioOperador[] | null = null;
  if (window.OlymposSupabase && typeof window.OlymposSupabase.listarPerfisUsuarios === 'function') {
    try {
      lista = await window.OlymposSupabase.listarPerfisUsuarios();
    } catch (err) {
      console.warn('[Configuracoes] Falha ao consultar Supabase profiles:', err);
    }
  }

  if (!Array.isArray(lista)) {
    usuariosLista = [];
    container.innerHTML = '<p role="alert">Não foi possível carregar os operadores.</p><button type="button" class="btn btn-secondary">Tentar novamente</button>';
    container.querySelector('button')?.addEventListener('click', () => void carregarUsuarios());
    return;
  }

  usuariosLista = lista;
  renderizarTabelaUsuarios();
}

function renderizarTabelaUsuarios(): void {
  const container = document.getElementById('tabelaUsuariosContainer');
  const pagBar = document.getElementById('usuariosPaginacaoBar');
  if (!container) return;

  if (!Array.isArray(usuariosLista) || usuariosLista.length === 0) {
    if (pagBar) pagBar.classList.add('hidden');
    container.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted);">Nenhum operador cadastrado no momento.</div>';
    return;
  }

  const session = window.OlymposApp ? window.OlymposApp.getSession() : null;
  const currentUserId = (session && (session.id || session.user?.id || session.profile?.id)) || '';
  const currentEmail = String((session && (session.email || session.usuario || session.user?.email)) || '').trim().toLowerCase();

  const cmp = (a: unknown, b: unknown) => String(a || '').localeCompare(String(b || ''), 'pt-BR', { sensitivity: 'base' });
  const termo = document.querySelector<HTMLInputElement>('#buscarOperadores')?.value.trim().toLowerCase() || '';
  const listaOrdenada = usuariosLista.filter(u => !termo || [
    u.full_name, u.nome, u.email, u.setor_codigo, u.department, u.departamento, u.role, u.ativo === false ? 'desativado' : 'ativo'
  ].join(' ').toLowerCase().includes(termo)).toSorted((a, b) => {
    const na = a.full_name || a.nome || a.email || '';
    const nb = b.full_name || b.nome || b.email || '';
    const ra = a.setor_codigo || a.role || '';
    const rb = b.setor_codigo || b.role || '';
    const da = a.department || a.departamento || '';
    const db = b.department || b.departamento || '';
    const sa = a.ativo !== false ? 0 : 1;
    const sb = b.ativo !== false ? 0 : 1;
    if (sortModeUsuarios === 'nome_desc') return cmp(nb, na);
    if (sortModeUsuarios === 'role_asc') return cmp(ra, rb) || cmp(na, nb);
    if (sortModeUsuarios === 'setor_asc') return cmp(da, db) || cmp(na, nb);
    if (sortModeUsuarios === 'status_asc') return sa - sb || cmp(na, nb);
    return cmp(na, nb);
  });

  const pag =
    window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function'
      ? window.OlymposPagination.paginarLista(listaOrdenada, paginaUsuarios, ITENS_USUARIOS_POR_PAGINA)
      : { items: listaOrdenada, paginaAtual: 1, totalPaginas: 1, totalItens: listaOrdenada.length, inicio: 1, fim: listaOrdenada.length };
  paginaUsuarios = pag.paginaAtual;

  const getRoleBadge = (userObj: UsuarioOperador) => {
    const r = String(userObj?.role || '').toUpperCase();
    const setorCod = userObj?.setor_codigo || '';
    const cargoSet = userObj?.cargo_setor || '';
    const labelOrganico =
      window.OlymposRbac && typeof window.OlymposRbac.formatarCargoSetorBadge === 'function'
        ? window.OlymposRbac.formatarCargoSetorBadge(setorCod, cargoSet, r)
        : window.OlymposApp && typeof window.OlymposApp.obterLabelPerfilOrganico === 'function'
          ? window.OlymposApp.obterLabelPerfilOrganico(r)
          : r;
    const labelSafe = window.OlymposApp?.escapeHtml ? window.OlymposApp.escapeHtml(labelOrganico) : labelOrganico;
    if (r === 'MODERADOR' || setorCod === 'MODERADOR') return `<span class="pill-badge pill-gold" style="font-size: 0.72rem;">${labelSafe}</span>`;
    if (r === 'ADMIN_GABINETE' || setorCod === 'GABINETE') return `<span class="pill-badge pill-purple" style="font-size: 0.72rem;">${labelSafe}</span>`;
    if (r === 'JURIDICO' || setorCod === 'JURIDICO') return `<span class="pill-badge pill-blue" style="font-size: 0.72rem;">${labelSafe}</span>`;
    if (r === 'RH_COMISSAO' || setorCod === 'RECURSOS_HUMANOS') return `<span class="pill-badge pill-amber" style="font-size: 0.72rem;">${labelSafe}</span>`;
    return `<span class="pill-badge pill-green" style="font-size: 0.72rem;">${labelSafe}</span>`;
  };

  const rowsHtml = pag.items
    .map((u: UsuarioOperador) => {
      const isSelf = Boolean(
        (currentUserId && String(u.id) === String(currentUserId)) ||
          (currentEmail && String(u.email || '').trim().toLowerCase() === currentEmail)
      );
      const esc = (v: unknown) => (window.OlymposApp ? window.OlymposApp.escapeHtml(v) : String(v || ''));
      const nomeSafe = esc(u.full_name || u.nome || u.email);
      const emailSafe = esc(u.email || '--');
      const deptSafe = esc(u.department || u.departamento || 'Secretaria Municipal de Educacao');
      const isAtivo = u.ativo !== false;

      return `
        <tr>
          <td data-label="Operador">
            <div style="font-weight: 600; color: var(--text-primary);">${nomeSafe}</div>
            <div style="font-size: 0.76rem; color: var(--text-muted); font-family: var(--font-mono);">${emailSafe}</div>
          </td>
          <td data-label="Perfil de Acesso">${getRoleBadge(u)}</td>
          <td data-label="Lotação / Setor" style="font-size: 0.85rem; color: var(--text-secondary);">${deptSafe}</td>
          <td data-label="Status">
            <span class="pill-badge ${isAtivo ? 'pill-green' : 'pill-red'}" style="font-size: 0.7rem;">
              ${isAtivo ? `${window.OlymposIcons ? window.OlymposIcons.ui('check') : ''} Ativo` : `${window.OlymposIcons ? window.OlymposIcons.ui('close') : ''} Suspenso`}
            </span>
          </td>
          <td data-label="Ações" style="text-align: right; white-space: nowrap;">
            <div style="display: inline-flex; gap: 6px;">
              <button type="button" class="btn btn-secondary btn-sm" style="font-size: 0.75rem; padding: 4px 8px; display: inline-flex; align-items: center; gap: 4px;" data-usr-action="edit" data-usr-id="${esc(u.id)}">
                <span class="svg-icon-inline" style="width: 13px; height: 13px;">${window.OlymposIcons ? window.OlymposIcons.ui('edit') : ''}</span> Editar
              </button>
              <button type="button" class="btn btn-danger btn-sm" style="font-size: 0.75rem; padding: 4px 8px; display: inline-flex; align-items: center; gap: 4px;" ${isSelf ? 'disabled title="Você não pode excluir sua própria conta"' : ''} data-usr-action="delete" data-usr-id="${esc(u.id)}">
                <span class="svg-icon-inline" style="width: 13px; height: 13px;">${window.OlymposIcons ? window.OlymposIcons.ui('trash') : ''}</span> Excluir
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const thSortAttr = (colKey: string, label: string, extraStyle?: string) => {
    const ativoAsc = sortModeUsuarios === `${colKey}_asc`;
    const ativoDesc = sortModeUsuarios === `${colKey}_desc`;
    const ind = ativoAsc ? '▲' : ativoDesc ? '▼' : '⇅';
    return `<th class="th-sortable" data-usr-sort="${colKey}" style="cursor:pointer;${extraStyle || ''}">${label} <span class="th-sort-indicator">${ind}</span></th>`;
  };

  container.innerHTML = `
      <div class="table-wrapper table-responsive">
        <table class="clean-table table-responsive-cards" data-custom-sort="true" style="width: 100%; font-size: 0.88rem;">
          <thead>
            <tr>
              ${thSortAttr('nome', 'Operador')}
              ${thSortAttr('role', 'Perfil de Acesso')}
              ${thSortAttr('setor', 'Lotação / Setor')}
              ${thSortAttr('status', 'Status')}
              <th style="text-align: right;">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;

  container.querySelectorAll<HTMLElement>('th[data-usr-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const col = th.getAttribute('data-usr-sort') || 'nome';
      sortModeUsuarios = col === 'nome' ? (sortModeUsuarios === 'nome_asc' ? 'nome_desc' : 'nome_asc') : `${col}_asc`;
      const sel = document.getElementById('usuariosSortSelect') as HTMLSelectElement | null;
      if (sel) sel.value = sortModeUsuarios;
      paginaUsuarios = 1;
      renderizarTabelaUsuarios();
    });
  });

  const boundContainer = container as HTMLElement & { _usrActionsBound?: boolean };
  if (!boundContainer._usrActionsBound) {
    boundContainer._usrActionsBound = true;
    boundContainer.addEventListener('click', (ev: Event) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-usr-action]');
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-usr-action');
      const uid = btn.getAttribute('data-usr-id') || '';
      if (!uid) return;
      if (action === 'edit') {
        void abrirModalEditarUsuario(uid);
      } else if (action === 'delete') {
        void excluirUsuario(uid);
      }
    });
  }

  if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
    const pagRes = window.OlymposPagination.renderizarControles({
      barEl: 'usuariosPaginacaoBar',
      containers: 'usuariosPaginacaoControles',
      infoEl: 'usuariosPaginacaoInfo',
      totalItens: pag.totalItens,
      paginaAtual: paginaUsuarios,
      itensPorPagina: ITENS_USUARIOS_POR_PAGINA,
      rotuloItem: 'usuários',
      onPageChange: (novaPagina: number) => {
        paginaUsuarios = novaPagina;
        renderizarTabelaUsuarios();
      }
    });
    paginaUsuarios = pagRes.paginaAtual;
  }

  window.OlymposIcons?.hydrateAll?.();
}

async function abrirModalEditarUsuario(id: string): Promise<void> {
  if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
    window.OlymposApp.showToast('Ação restrita ao perfil Moderador.', true);
    return;
  }
  const user = usuariosLista.find((u) => u.id === id);
  if (!user) return;

  if (!document.getElementById('modalEditarUsuario') && window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('usuarios');
  }
  const modal = document.getElementById('modalEditarUsuario');
  if (!modal) return;

  const inId = document.getElementById('editarUsuarioId') as HTMLInputElement | null;
  const inNome = document.getElementById('editarUsuarioNome') as HTMLInputElement | null;
  const inEmail = document.getElementById('editarUsuarioEmail') as HTMLInputElement | null;
  const inRole = document.getElementById('editarUsuarioRole') as HTMLSelectElement | null;
  const inSetor = document.getElementById('editarUsuarioSetor') as HTMLSelectElement | null;
  const inCargo = document.getElementById('editarUsuarioCargoSetor') as HTMLSelectElement | null;
  const inDept = document.getElementById('editarUsuarioDepartamento') as HTMLInputElement | null;
  const inAtivo = document.getElementById('editarUsuarioAtivo') as HTMLSelectElement | null;
  const feedback = document.getElementById('editarUsuarioFeedback');

  const inferredSetor =
    window.OlymposRbac && typeof window.OlymposRbac.inferirSetorPorRoleLegado === 'function'
      ? window.OlymposRbac.inferirSetorPorRoleLegado(user.role, user.setor_codigo)
      : user.setor_codigo || 'RECURSOS_HUMANOS';
  const inferredCargo =
    window.OlymposRbac && typeof window.OlymposRbac.inferirCargoPorRoleLegado === 'function'
      ? window.OlymposRbac.inferirCargoPorRoleLegado(user.role, user.cargo_setor)
      : user.cargo_setor || 'MEMBRO';
  const isTargetMod =
    inferredSetor === 'MODERADOR' || inferredCargo === 'MODERADOR' || String(user.role || '').toUpperCase() === 'MODERADOR';

  if (inId) inId.value = user.id;
  if (inNome) inNome.value = user.full_name || user.nome || '';
  if (inEmail) inEmail.value = user.email || '';
  if (inRole) {
    inRole.value = user.role || 'RH_COMISSAO';
    inRole.disabled = isTargetMod;
  }
  if (inSetor) {
    inSetor.value = inferredSetor;
    inSetor.disabled = isTargetMod;
  }
  if (inCargo) {
    inCargo.value = inferredCargo;
    inCargo.disabled = isTargetMod;
  }
  if (inDept) inDept.value = user.department || user.departamento || 'Secretaria Municipal de Educacao';
  if (inAtivo) {
    inAtivo.value = user.ativo !== false ? 'true' : 'false';
    inAtivo.disabled = isTargetMod;
  }
  if (feedback) {
    feedback.classList.add('hidden');
    feedback.textContent = '';
  }

  openModal(modal);
}

function fecharModalEditarUsuario(): void {
  const modal = document.getElementById('modalEditarUsuario');
  if (modal) {
    closeModal(modal);
  }
}

async function salvarEdicaoUsuario(e?: Event): Promise<void> {
  e?.preventDefault?.();
  if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
    window.OlymposApp.showToast('Ação restrita ao perfil Moderador.', true);
    return;
  }

  const inId = document.getElementById('editarUsuarioId') as HTMLInputElement | null;
  const inNome = document.getElementById('editarUsuarioNome') as HTMLInputElement | null;
  const inRole = document.getElementById('editarUsuarioRole') as HTMLSelectElement | null;
  const inSetor = document.getElementById('editarUsuarioSetor') as HTMLSelectElement | null;
  const inCargo = document.getElementById('editarUsuarioCargoSetor') as HTMLSelectElement | null;
  const inDept = document.getElementById('editarUsuarioDepartamento') as HTMLInputElement | null;
  const inAtivo = document.getElementById('editarUsuarioAtivo') as HTMLSelectElement | null;
  const feedback = document.getElementById('editarUsuarioFeedback');
  const btnSalvar = document.getElementById('btnSalvarEdicaoUsuario') as HTMLButtonElement | null;

  if (!inId || !inNome || !inRole) return;

  const userId = inId.value;
  const nome = inNome.value.trim();
  const existing = usuariosLista.find((u) => u.id === userId);
  const wasMod = existing && String(existing.role || '').toUpperCase() === 'MODERADOR';
  const setorCodigo = inSetor ? inSetor.value : (existing && existing.setor_codigo) || 'PEDAGOGICO';
  const cargoSetor = inCargo ? inCargo.value : (existing && existing.cargo_setor) || 'MEMBRO';
  let role = inRole.value;
  if (window.OlymposRbac?.SETORES_MAP?.[setorCodigo]) {
    role = window.OlymposRbac.SETORES_MAP[setorCodigo].legacyRole;
  }
  const department = inDept ? inDept.value.trim() : 'Secretaria Municipal de Educacao';
  const ativo = inAtivo ? inAtivo.value === 'true' : true;

  if (!wasMod && (role === 'MODERADOR' || setorCodigo === 'MODERADOR' || cargoSetor === 'MODERADOR')) {
    if (feedback) {
      feedback.textContent = 'Governança: não é permitido promover um segundo Moderador.';
      feedback.className = 'output-panel output-error';
      feedback.classList.remove('hidden');
    }
    return;
  }

  if (!nome) {
    if (feedback) {
      feedback.textContent = 'O nome completo é obrigatório.';
      feedback.className = 'output-panel output-error';
      feedback.classList.remove('hidden');
    }
    return;
  }

  if (btnSalvar) {
    btnSalvar.disabled = true;
    btnSalvar.textContent = 'Salvando...';
  }

  const payload = { full_name: nome, role, setor_codigo: setorCodigo, cargo_setor: cargoSetor, ativo, department };
  const hasClient = Boolean(window.OlymposSupabase && typeof window.OlymposSupabase.getClient === 'function' && window.OlymposSupabase.getClient());
  let sucesso = false;

  if (window.OlymposSupabase) {
    try {
      if (typeof window.OlymposSupabase.atualizarOperadorHierarquia === 'function') {
        try {
          const rpcRes = await window.OlymposSupabase.atualizarOperadorHierarquia(userId, payload);
          if (rpcRes && rpcRes.ok) sucesso = true;
        } catch {
          sucesso = false;
        }
      }
      if (!sucesso && typeof window.OlymposSupabase.atualizarPerfilUsuario === 'function') {
        sucesso = await window.OlymposSupabase.atualizarPerfilUsuario(userId, payload);
      } else if (sucesso && department && typeof window.OlymposSupabase.atualizarPerfilUsuario === 'function') {
        await window.OlymposSupabase.atualizarPerfilUsuario(userId, payload);
      }
    } catch (err) {
      console.warn('[Configuracoes] Falha na atualização do perfil:', err);
    }
  }

  if (btnSalvar) {
    btnSalvar.disabled = false;
    btnSalvar.textContent = 'Salvar Alterações';
  }

  if (hasClient && !sucesso) {
    if (feedback) {
      feedback.textContent = 'Não foi possível salvar as alterações no Supabase. Verifique permissões e tente novamente.';
      feedback.className = 'output-panel output-error';
      feedback.classList.remove('hidden');
    }
    window.OlymposApp?.showToast?.('Falha ao atualizar perfil de usuário no Supabase.', true);
    return;
  }

  const idx = usuariosLista.findIndex((u) => u.id === userId);
  if (idx >= 0) {
    usuariosLista[idx] = Object.assign({}, usuariosLista[idx], payload);
    try {
      localStorage.setItem('olympos_usuarios_perfis_cache', JSON.stringify(usuariosLista));
    } catch {
      // ignora erro localStorage
    }
  }

  fecharModalEditarUsuario();
  void carregarUsuarios();
  window.OlymposApp?.showToast?.(`Perfil do usuário "${nome}" atualizado com sucesso!`);
}

async function excluirUsuario(id: string): Promise<void> {
  if (!id) return;
  if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
    window.OlymposApp.showToast('Ação restrita ao perfil Moderador.', true);
    return;
  }

  const session = window.OlymposApp ? window.OlymposApp.getSession() : null;
  const currentUserId = (session && (session.id || session.user?.id || session.profile?.id)) || '';
  const currentEmail = String((session && (session.email || session.usuario || session.user?.email)) || '').trim().toLowerCase();
  const user = usuariosLista.find((u) => u.id === id);

  const isSelfTarget = Boolean(
    (currentUserId && String(id) === String(currentUserId)) ||
      (currentEmail && String(id).trim().toLowerCase() === currentEmail) ||
      (user && currentEmail && String(user.email || '').trim().toLowerCase() === currentEmail)
  );

  if (isSelfTarget) {
    window.OlymposApp?.showToast?.('Ação proibida: você não pode excluir a si mesmo.', true);
    return;
  }

  const nome = user ? user.full_name || user.email : id;
  const okDel =
    window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Revogar Acessos e Excluir Operador',
          message: `Deseja realmente revogar os acessos e excluir o operador "${nome}"?`,
          confirmLabel: 'Excluir operador',
          danger: true
        })
      : false;
  if (!okDel) return;

  if (window.OlymposSupabase && typeof window.OlymposSupabase.excluirPerfilUsuario === 'function') {
    try {
      await window.OlymposSupabase.excluirPerfilUsuario(id);
    } catch (err) {
      console.warn('[Configuracoes] Erro ao excluir no Supabase:', err);
    }
  }

  usuariosLista = usuariosLista.filter((u) => u.id !== id);
  try {
    localStorage.setItem('olympos_usuarios_perfis_cache', JSON.stringify(usuariosLista));
  } catch {
    // ignora erro localStorage
  }

  void carregarUsuarios();
  window.OlymposApp?.showToast?.(`Operador "${nome}" removido com sucesso!`);
}

function carregarValoresAtuais(): void {
  const selTema = document.getElementById('configTemaSelect') as HTMLSelectElement | null;
  if (selTema) selTema.value = document.documentElement.getAttribute('data-theme') || 'light';

  const session = window.OlymposApp.getSession();
  const userLabel = document.getElementById('configUserLabel');
  const userRole = document.getElementById('configUserRole');
  const userTabs = document.getElementById('configUserTabs');

  if (session && session.perfil) {
    if (userLabel) userLabel.textContent = session.nome || session.usuario;
    if (userRole) {
      const roleId =
        typeof window.OlymposApp.obterRoleIdSessao === 'function'
          ? window.OlymposApp.obterRoleIdSessao(session)
          : session.perfil.id || session.perfil.nome;
      userRole.textContent =
        typeof window.OlymposApp.obterLabelPerfilOrganico === 'function'
          ? window.OlymposApp.obterLabelPerfilOrganico(roleId)
          : session.perfil.nome || roleId;
    }
    if (userTabs) {
      const nomes: Record<string, string> = { 'visao-geral': 'Visão geral', 'diario-oficial': 'Diário Oficial',
        'papiro-cadmo': 'Permutas', 'processos-seletivos': 'Processos seletivos', configuracoes: 'Ajustes',
        chamados: 'Pendências', oraculo: 'Pesquisa', personas: 'Memórias', inventario: 'Inventário',
        oficios: 'Ofícios', relatorios: 'Relatórios', calendario: 'Calendário', licencas: 'Licenças', pendencias: 'Pendências' };
      userTabs.textContent = (session.perfil.abasPermitidas || []).map((aba: string) =>
        nomes[aba] || aba.replace(/-/g, ' ').replace(/^./, v => v.toUpperCase())).join(' · ');
    }
  } else {
    if (userLabel) userLabel.textContent = 'Visitante (não autenticado)';
    if (userRole) userRole.textContent = 'Acesso Público';
    if (userTabs) userTabs.textContent = 'Páginas públicas';
  }
}

function classificarEstabilidade(ok: boolean, latency: number | null): string {
  if (!ok) return 'Instável / Offline';
  if (typeof latency !== 'number' || isNaN(latency)) return 'velocidade não aferida';
  if (latency < 400) return 'Excelente';
  if (latency < 1200) return 'Estável';
  return 'Lenta';
}

function testarConexaoApi(): void {
  const btn = document.getElementById('configTestarApiBtn') as HTMLButtonElement | null;
  const resBox = document.getElementById('configTestResult');
  const elStatus = document.getElementById('configGwStatusMetric');
  const elLat = document.getElementById('configGwLatencyMetric');
  const elStab = document.getElementById('configGwStabilityMetric');
  const elRoute = document.getElementById('configGwRouteMetric');

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Verificando…';
  }
  if (elStatus) elStatus.textContent = 'Verificando…';
  if (resBox) resBox.innerHTML = 'Consultando o serviço…';

  window.OlymposApi.testarConexao((res: any) => {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Testar conexão';
    }

    const ok = Boolean(res && res.ok);
    const latency = res && typeof res.latency === 'number' ? res.latency : null;
    pingHistory.push({ ok, latency });
    if (pingHistory.length > 5) pingHistory.shift();

    const validPings = pingHistory.filter((p) => p.ok && typeof p.latency === 'number');
    const okCount = pingHistory.filter((p) => p.ok).length;
    const uptimePct = Math.round((okCount / pingHistory.length) * 100);
    const avgLat =
      validPings.length > 0
        ? Math.round(validPings.reduce((acc, p) => acc + (p.latency || 0), 0) / validPings.length)
        : null;

    const estabilidade = classificarEstabilidade(ok, latency);
    const horaAtual = new Date().toLocaleTimeString('pt-BR');
    const via = res?.via || 'Edge Gateway Supabase';

    if (elStatus) {
      elStatus.textContent = ok ? 'Conectado · ' + estabilidade : 'Indisponível';
      elStatus.style.color = ok ? 'var(--success)' : 'var(--danger)';
    }
    if (elLat) elLat.textContent = latency !== null ? `${latency} ms` : '-- ms';
    if (elStab) elStab.textContent = `${uptimePct}% das últimas ${pingHistory.length} verificações com sucesso`;
    if (elRoute) elRoute.textContent = via;

    if (resBox) {
      if (ok) {
        resBox.innerHTML =
          '<div style="font-weight:700;">' + (estabilidade.startsWith('Lenta') ? 'Serviço disponível com resposta lenta. Tente novamente em instantes.' : 'Serviço disponível.') + '</div>' +
          '<div style="margin-top:4px;">' +
          (avgLat !== null ? `Tempo médio de resposta · ${avgLat} ms em ${validPings.length} consulta(s)` : 'Tempo de resposta não medido') +
            ` • Verificado às ${horaAtual}` +
          '</div>';
      } else {
        resBox.innerHTML =
          '<div style="color:var(--danger); font-weight:700;">Serviço indisponível. Verifique sua conexão e tente novamente.</div>' +
          `<div style="margin-top:4px; font-size:12px;">Última tentativa às ${horaAtual}</div>`;
      }
    }
    window.OlymposApp.atualizarStatusConexao(ok);
  });
}

function revalidarSubtabAtiva(): void {
  const target = subtabAtiva || 'conexao';
  if (!podeAcessarSubtabAjustes(target) && target === 'busca') {
    window.OlymposViews?.busca?.limparEstado?.('Acesso ao Acervo encerrado para esta sessão.');
    alternarSubtab('oraculo', 'replace');
    return;
  }
  alternarSubtab(target, 'replace');
}

export const configuracoesView = {
  init,
  alternarSubtab,
  revalidarSubtabAtiva,
  carregarValoresAtuais,
  carregarUsuarios,
  abrirModalEditarUsuario,
  fecharModalEditarUsuario,
  salvarEdicaoUsuario,
  excluirUsuario
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.configuracoes = configuracoesView;
}

export default configuracoesView;
