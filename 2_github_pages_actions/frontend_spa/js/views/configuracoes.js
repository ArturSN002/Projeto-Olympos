/**
 * Hub Olympos V2.03 — Página Modular 10: Configurações, Gateway Dual-Front & Preferências
 */
window.OlymposViews = window.OlymposViews || {};

window.OlymposViews.configuracoes = (function() {
  let usuariosLista = [];
  let subtabAtiva = 'conexao';
  let paginaUsuarios = 1;
  let sortModeUsuarios = 'nome_asc';
  const ITENS_USUARIOS_POR_PAGINA = 15;
  const pingHistory = [];

  const MOCK_USUARIOS_FALLBACK = [
    {
      id: 'usr_moderador_00',
      full_name: 'Artur Silva',
      email: 'asn0373@gmail.com',
      role: 'MODERADOR',
      department: 'Gabinete do Secretário',
      ativo: true
    },
    {
      id: 'usr_gabinete_01',
      full_name: 'Gabinete Executivo SMEB',
      email: 'gabinete@smeb.cearamirim.rn.gov.br',
      role: 'ADMIN_GABINETE',
      department: 'Gabinete da Secretária',
      ativo: true
    },
    {
      id: 'usr_rh_02',
      full_name: 'Comissão de Portarias e RH',
      email: 'rh@smeb.cearamirim.rn.gov.br',
      role: 'RH_COMISSAO',
      department: 'Recursos Humanos',
      ativo: true
    },
    {
      id: 'usr_ped_03',
      full_name: 'Coordenação Pedagógica & Eventos',
      email: 'pedagogico@smeb.cearamirim.rn.gov.br',
      role: 'PEDAGOGICO_EVENTOS',
      department: 'Diretoria Pedagógica',
      ativo: true
    },
    {
      id: 'usr_jur_04',
      full_name: 'Assessoria Jurídica SMEB',
      email: 'juridico@smeb.cearamirim.rn.gov.br',
      role: 'JURIDICO',
      department: 'Assessoria Jurídica',
      ativo: true
    }
  ];

  function init(initialSubtab) {
    if (initialSubtab) {
      subtabAtiva = initialSubtab;
    }
    bindEvents();
    carregarValoresAtuais();
    alternarSubtab(subtabAtiva);
  }

  function bindEvents() {
    const bind = function(id, evt, fn) {
      const el = document.getElementById(id);
      if (el && !el._bound) {
        el._bound = true;
        el.addEventListener(evt, fn);
      }
    };

    bind('configTestarApiBtn', 'click', testarConexaoApi);
    bind('configLogoutBtn', 'click', function() {
      window.OlymposApp.fazerLogout();
    });
    bind('configTemaSelect', 'change', function(e) {
      window.OlymposApp.definirTema(e.target.value);
    });

    // Sub-abas de Ajustes
    document.querySelectorAll('.subnav-tab[data-subtab], .subtab-btn[data-subtab]').forEach(function(btn) {
      if (!btn._bound) {
        btn._bound = true;
        btn.addEventListener('click', function() {
          alternarSubtab(btn.getAttribute('data-subtab'));
        });
      }
    });

    // Usuários: Abrir modal novo usuário
    bind('btnAbrirModalNovoUsuario', 'click', function() {
      if (window.OlymposApp && typeof window.OlymposApp.abrirModalNovoUsuario === 'function') {
        window.OlymposApp.abrirModalNovoUsuario();
      }
    });

    // Usuários: Atualizar lista
    bind('btnRecarregarUsuarios', 'click', function() {
      carregarUsuarios();
    });
    bind('usuariosSortSelect', 'change', function() {
      sortModeUsuarios = this.value || 'nome_asc';
      paginaUsuarios = 1;
      renderizarTabelaUsuarios();
    });

    // Modal Editar Usuário
    bind('closeModalEditarUsuarioBtn', 'click', fecharModalEditarUsuario);
    bind('btnCancelarEditarUsuario', 'click', fecharModalEditarUsuario);

    const formEditarUser = document.getElementById('formEditarUsuario');
    if (formEditarUser && !formEditarUser._bound) {
      formEditarUser._bound = true;
      formEditarUser.addEventListener('submit', salvarEdicaoUsuario);
    }

    // Sincroniza selects Setor <-> Role legada nos modais Novo e Editar Usuário
    const mapSetorToRole = function(setorCod) {
      const rbac = window.OlymposRbac;
      if (rbac && rbac.SETORES_MAP && rbac.SETORES_MAP[setorCod]) {
        return rbac.SETORES_MAP[setorCod].legacyRole;
      }
      if (setorCod === 'MODERADOR') return 'MODERADOR';
      if (setorCod === 'GABINETE') return 'ADMIN_GABINETE';
      if (setorCod === 'RECURSOS_HUMANOS') return 'RH_COMISSAO';
      if (setorCod === 'JURIDICO') return 'JURIDICO';
      return 'PEDAGOGICO_EVENTOS';
    };

    bind('novoUsuarioSetor', 'change', function(e) {
      const rSel = document.getElementById('novoUsuarioRole');
      if (rSel) rSel.value = mapSetorToRole(e.target.value);
    });
    bind('editarUsuarioSetor', 'change', function(e) {
      const rSel = document.getElementById('editarUsuarioRole');
      if (rSel) rSel.value = mapSetorToRole(e.target.value);
    });
  }

  function alternarSubtab(subtabId) {
    if (!subtabId) return;
    subtabAtiva = subtabId;

    // Atualiza botões
    document.querySelectorAll('.subnav-tab[data-subtab], .subtab-btn[data-subtab]').forEach(function(btn) {
      const match = btn.getAttribute('data-subtab') === subtabId;
      btn.classList.toggle('active', match);
    });

    // Mapeamento das seções
    const mapSubpanes = {
      'conexao': 'subpaneAjustesConexao',
      'oraculo': 'subpaneAjustesOraculo',
      'aparencia': 'subpaneAjustesAparencia',
      'usuarios': 'subpaneAjustesUsuarios',
      'personas': 'subpaneAjustesPersonas',
      'automacoes': 'subpaneAjustesAutomacoes',
      'auditoria': 'subpaneAjustesAuditoria'
    };

    Object.keys(mapSubpanes).forEach(function(key) {
      const el = document.getElementById(mapSubpanes[key]);
      if (el) {
        const isCurrent = key === subtabId;
        el.classList.toggle('active', isCurrent);
        el.classList.toggle('hidden', !isCurrent);
        el.style.display = isCurrent ? 'block' : 'none';
      }
    });

    if (subtabId === 'conexao') {
      if (pingHistory.length === 0) {
        testarConexaoApi();
      }
    } else if (subtabId === 'usuarios') {
      carregarUsuarios();
      if (typeof window.OlymposConfigRbacMount === 'function') {
        window.OlymposConfigRbacMount();
      }
    } else if (subtabId === 'personas') {
      if (window.OlymposViews && window.OlymposViews.personas && typeof window.OlymposViews.personas.init === 'function') {
        window.OlymposViews.personas.init();
      }
    } else if (subtabId === 'oraculo') {
      if (typeof window.OlymposConfigOraculoMount === 'function') {
        window.OlymposConfigOraculoMount();
      }
    } else if (subtabId === 'auditoria') {
      if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
        alternarSubtab('conexao');
        return;
      }
      if (typeof window.OlymposConfigAuditoriaMount === 'function') {
        window.OlymposConfigAuditoriaMount();
      }
    }

    if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
      window.OlymposIcons.hydrateAll();
    }
  }

  async function carregarUsuarios() {
    const container = document.getElementById('tabelaUsuariosContainer');
    const pagBar = document.getElementById('usuariosPaginacaoBar');
    if (!container) return;

    if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
      container.innerHTML = '';
      if (pagBar) pagBar.classList.add('hidden');
      return;
    }

    container.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted);">Carregando operadores do Supabase...</div>';
    if (pagBar) pagBar.classList.add('hidden');

    let lista = null;
    if (window.OlymposSupabase && typeof window.OlymposSupabase.listarPerfisUsuarios === 'function') {
      try {
        lista = await window.OlymposSupabase.listarPerfisUsuarios();
      } catch (err) {
        console.warn('[Configuracoes] Falha ao consultar Supabase profiles:', err);
      }
    }

    if (!Array.isArray(lista) || lista.length === 0) {
      lista = MOCK_USUARIOS_FALLBACK;
    }

    usuariosLista = lista;
    paginaUsuarios = 1;
    renderizarTabelaUsuarios();
  }

  function renderizarTabelaUsuarios() {
    const container = document.getElementById('tabelaUsuariosContainer');
    const pagBar = document.getElementById('usuariosPaginacaoBar');
    if (!container) return;

    if (!Array.isArray(usuariosLista) || usuariosLista.length === 0) {
      if (pagBar) pagBar.classList.add('hidden');
      container.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted);">Nenhum operador cadastrado no momento.</div>';
      return;
    }

    const session = window.OlymposApp ? window.OlymposApp.getSession() : null;
    const currentUserId = (session && (session.id || (session.user && session.user.id) || (session.profile && session.profile.id))) || '';
    const currentEmail = String((session && (session.email || session.usuario || (session.user && session.user.email))) || '').trim().toLowerCase();

    const ordenarListaUsuarios = function(lista) {
      const copy = lista.slice();
      const mode = sortModeUsuarios || 'nome_asc';
      const cmp = function(a, b) { return String(a || '').localeCompare(String(b || ''), 'pt-BR', { sensitivity: 'base' }); };
      copy.sort(function(a, b) {
        const na = a.full_name || a.nome || a.email || '';
        const nb = b.full_name || b.nome || b.email || '';
        const ra = (a.setor_codigo || a.role || '');
        const rb = (b.setor_codigo || b.role || '');
        const da = (a.department || a.departamento || '');
        const db = (b.department || b.departamento || '');
        const sa = a.ativo !== false ? 0 : 1;
        const sb = b.ativo !== false ? 0 : 1;
        if (mode === 'nome_desc') return cmp(nb, na);
        if (mode === 'role_asc') return cmp(ra, rb) || cmp(na, nb);
        if (mode === 'setor_asc') return cmp(da, db) || cmp(na, nb);
        if (mode === 'status_asc') return (sa - sb) || cmp(na, nb);
        return cmp(na, nb);
      });
      return copy;
    };

    const listaOrdenada = ordenarListaUsuarios(usuariosLista);

    const pag = (window.OlymposPagination && typeof window.OlymposPagination.paginarLista === 'function')
      ? window.OlymposPagination.paginarLista(listaOrdenada, paginaUsuarios, ITENS_USUARIOS_POR_PAGINA)
      : { items: listaOrdenada, paginaAtual: 1, totalPaginas: 1, totalItens: listaOrdenada.length, inicio: 1, fim: listaOrdenada.length };
    paginaUsuarios = pag.paginaAtual;

    const getRoleBadge = function(userObj) {
      const r = String((userObj && userObj.role) || '').toUpperCase();
      const setorCod = (userObj && userObj.setor_codigo) || '';
      const cargoSet = (userObj && userObj.cargo_setor) || '';
      const labelOrganico = (window.OlymposRbac && typeof window.OlymposRbac.formatarCargoSetorBadge === 'function')
        ? window.OlymposRbac.formatarCargoSetorBadge(setorCod, cargoSet, r)
        : ((window.OlymposApp && typeof window.OlymposApp.obterLabelPerfilOrganico === 'function')
          ? window.OlymposApp.obterLabelPerfilOrganico(r)
          : r);
      const labelSafe = (window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function')
        ? window.OlymposApp.escapeHtml(labelOrganico)
        : labelOrganico;
      if (r === 'MODERADOR' || setorCod === 'MODERADOR') {
        return '<span class="pill-badge pill-gold" style="font-size: 0.72rem;">' + labelSafe + '</span>';
      }
      if (r === 'ADMIN_GABINETE' || setorCod === 'GABINETE') {
        return '<span class="pill-badge pill-purple" style="font-size: 0.72rem;">' + labelSafe + '</span>';
      }
      if (r === 'JURIDICO' || setorCod === 'JURIDICO') {
        return '<span class="pill-badge pill-blue" style="font-size: 0.72rem;">' + labelSafe + '</span>';
      }
      if (r === 'RH_COMISSAO' || setorCod === 'RECURSOS_HUMANOS') {
        return '<span class="pill-badge pill-amber" style="font-size: 0.72rem;">' + labelSafe + '</span>';
      }
      return '<span class="pill-badge pill-green" style="font-size: 0.72rem;">' + labelSafe + '</span>';
    };

    const rowsHtml = pag.items.map(function(u) {
      const isSelf = Boolean(
        (currentUserId && String(u.id) === String(currentUserId)) ||
        (currentEmail && String(u.email || '').trim().toLowerCase() === currentEmail)
      );
      const nomeSafe = window.OlymposApp ? window.OlymposApp.escapeHtml(u.full_name || u.nome || u.email) : (u.full_name || u.nome || u.email);
      const emailSafe = window.OlymposApp ? window.OlymposApp.escapeHtml(u.email || '--') : (u.email || '--');
      const deptSafe = window.OlymposApp ? window.OlymposApp.escapeHtml(u.department || u.departamento || 'Secretaria Municipal de Educacao') : (u.department || 'Secretaria Municipal de Educacao');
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
              ${isAtivo ? (window.OlymposIcons ? window.OlymposIcons.ui('check') : '') + ' Ativo' : (window.OlymposIcons ? window.OlymposIcons.ui('close') : '') + ' Suspenso'}
            </span>
          </td>
          <td data-label="Ações" style="text-align: right; white-space: nowrap;">
            <div style="display: inline-flex; gap: 6px;">
              <button type="button" class="btn btn-secondary btn-sm" style="font-size: 0.75rem; padding: 4px 8px; display: inline-flex; align-items: center; gap: 4px;" onclick="window.OlymposViews.configuracoes.abrirModalEditarUsuario('${u.id}')">
                <span class="svg-icon-inline" style="width: 13px; height: 13px;">${window.OlymposIcons ? window.OlymposIcons.ui('edit') : ''}</span> Editar
              </button>
              <button type="button" class="btn btn-danger btn-sm" style="font-size: 0.75rem; padding: 4px 8px; display: inline-flex; align-items: center; gap: 4px;" ${isSelf ? 'disabled title="Você não pode excluir sua própria conta"' : ''} onclick="window.OlymposViews.configuracoes.excluirUsuario('${u.id}')">
                <span class="svg-icon-inline" style="width: 13px; height: 13px;">${window.OlymposIcons ? window.OlymposIcons.ui('trash') : ''}</span> Excluir
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    const thSortAttr = function(colKey, label, extraStyle) {
      const ativoAsc = sortModeUsuarios === (colKey + '_asc');
      const ativoDesc = sortModeUsuarios === (colKey + '_desc');
      const ind = ativoAsc ? '▲' : (ativoDesc ? '▼' : '⇅');
      return '<th class="th-sortable" data-usr-sort="' + colKey + '" style="cursor:pointer;' + (extraStyle || '') + '">' +
        label + ' <span class="th-sort-indicator">' + ind + '</span></th>';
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

    container.querySelectorAll('th[data-usr-sort]').forEach(function(th) {
      th.addEventListener('click', function() {
        const col = th.getAttribute('data-usr-sort');
        if (col === 'nome') {
          sortModeUsuarios = (sortModeUsuarios === 'nome_asc') ? 'nome_desc' : 'nome_asc';
        } else {
          sortModeUsuarios = col + '_asc';
        }
        const sel = document.getElementById('usuariosSortSelect');
        if (sel) sel.value = sortModeUsuarios;
        paginaUsuarios = 1;
        renderizarTabelaUsuarios();
      });
    });

    if (window.OlymposPagination && typeof window.OlymposPagination.renderizarControles === 'function') {
      const pagRes = window.OlymposPagination.renderizarControles({
        barEl: 'usuariosPaginacaoBar',
        containers: 'usuariosPaginacaoControles',
        infoEl: 'usuariosPaginacaoInfo',
        totalItens: pag.totalItens,
        paginaAtual: paginaUsuarios,
        itensPorPagina: ITENS_USUARIOS_POR_PAGINA,
        rotuloItem: 'usuários',
        onPageChange: function(novaPagina) {
          paginaUsuarios = novaPagina;
          renderizarTabelaUsuarios();
        }
      });
      paginaUsuarios = pagRes.paginaAtual;
    }

    if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
      window.OlymposIcons.hydrateAll();
    }
  }

  function abrirModalEditarUsuario(id) {
    if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
      window.OlymposApp.showToast('Ação restrita ao perfil Moderador.', true);
      return;
    }
    const user = usuariosLista.find(function(u) { return u.id === id; });
    if (!user) return;

    const modal = document.getElementById('modalEditarUsuario');
    if (!modal) return;

    const inId = document.getElementById('editarUsuarioId');
    const inNome = document.getElementById('editarUsuarioNome');
    const inEmail = document.getElementById('editarUsuarioEmail');
    const inRole = document.getElementById('editarUsuarioRole');
    const inSetor = document.getElementById('editarUsuarioSetor');
    const inCargo = document.getElementById('editarUsuarioCargoSetor');
    const inDept = document.getElementById('editarUsuarioDepartamento');
    const inAtivo = document.getElementById('editarUsuarioAtivo');
    const feedback = document.getElementById('editarUsuarioFeedback');

    const inferredSetor = (window.OlymposRbac && typeof window.OlymposRbac.inferirSetorPorRoleLegado === 'function')
      ? window.OlymposRbac.inferirSetorPorRoleLegado(user.role, user.setor_codigo)
      : (user.setor_codigo || 'RECURSOS_HUMANOS');
    const inferredCargo = (window.OlymposRbac && typeof window.OlymposRbac.inferirCargoPorRoleLegado === 'function')
      ? window.OlymposRbac.inferirCargoPorRoleLegado(user.role, user.cargo_setor)
      : (user.cargo_setor || 'MEMBRO');
    const isTargetMod = inferredSetor === 'MODERADOR' || inferredCargo === 'MODERADOR' || String(user.role || '').toUpperCase() === 'MODERADOR';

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

    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  function fecharModalEditarUsuario() {
    const modal = document.getElementById('modalEditarUsuario');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
  }

  async function salvarEdicaoUsuario(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
      window.OlymposApp.showToast('Ação restrita ao perfil Moderador.', true);
      return;
    }

    const inId = document.getElementById('editarUsuarioId');
    const inNome = document.getElementById('editarUsuarioNome');
    const inRole = document.getElementById('editarUsuarioRole');
    const inSetor = document.getElementById('editarUsuarioSetor');
    const inCargo = document.getElementById('editarUsuarioCargoSetor');
    const inDept = document.getElementById('editarUsuarioDepartamento');
    const inAtivo = document.getElementById('editarUsuarioAtivo');
    const feedback = document.getElementById('editarUsuarioFeedback');
    const btnSalvar = document.getElementById('btnSalvarEdicaoUsuario');

    if (!inId || !inNome || !inRole) return;

    const userId = inId.value;
    const nome = inNome.value.trim();
    const existing = usuariosLista.find(function(u) { return u.id === userId; });
    const wasMod = existing && String(existing.role || '').toUpperCase() === 'MODERADOR';
    const setorCodigo = inSetor ? inSetor.value : (existing && existing.setor_codigo) || 'PEDAGOGICO';
    const cargoSetor = inCargo ? inCargo.value : (existing && existing.cargo_setor) || 'MEMBRO';
    let role = inRole.value;
    if (window.OlymposRbac && window.OlymposRbac.SETORES_MAP && window.OlymposRbac.SETORES_MAP[setorCodigo]) {
      role = window.OlymposRbac.SETORES_MAP[setorCodigo].legacyRole;
    }
    const department = inDept ? inDept.value.trim() : 'Secretaria Municipal de Educacao';
    const ativo = inAtivo ? (inAtivo.value === 'true') : true;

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

    const payload = {
      full_name: nome,
      role: role,
      setor_codigo: setorCodigo,
      cargo_setor: cargoSetor,
      ativo: ativo,
      department: department
    };

    const hasClient = Boolean(window.OlymposSupabase && typeof window.OlymposSupabase.getClient === 'function' && window.OlymposSupabase.getClient());
    let sucesso = false;
    if (window.OlymposSupabase) {
      try {
        if (typeof window.OlymposSupabase.atualizarOperadorHierarquia === 'function') {
          try {
            const rpcRes = await window.OlymposSupabase.atualizarOperadorHierarquia(userId, payload);
            if (rpcRes && rpcRes.ok) {
              sucesso = true;
            }
          } catch (_eRpc) {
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
      if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
        window.OlymposApp.showToast('Falha ao atualizar perfil de usuário no Supabase.', true);
      }
      return;
    }

    // Atualiza localmente no cache apenas após sucesso (ou modo demo sem cliente)
    const idx = usuariosLista.findIndex(function(u) { return u.id === userId; });
    if (idx >= 0) {
      usuariosLista[idx] = Object.assign({}, usuariosLista[idx], payload);
      try {
        localStorage.setItem('olympos_usuarios_perfis_cache', JSON.stringify(usuariosLista));
      } catch (eStorage) {}
    }

    fecharModalEditarUsuario();
    carregarUsuarios();

    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Perfil do usuário "' + nome + '" atualizado com sucesso!');
    }
  }

  async function excluirUsuario(id) {
    if (!id) return;
    if (window.OlymposApp && typeof window.OlymposApp.isModerador === 'function' && !window.OlymposApp.isModerador()) {
      window.OlymposApp.showToast('Ação restrita ao perfil Moderador.', true);
      return;
    }

    const session = window.OlymposApp ? window.OlymposApp.getSession() : null;
    const currentUserId = (session && (session.id || (session.user && session.user.id) || (session.profile && session.profile.id))) || '';
    const currentEmail = String((session && (session.email || session.usuario || (session.user && session.user.email))) || '').trim().toLowerCase();
    const user = usuariosLista.find(function(u) { return u.id === id; });

    const isSelfTarget = Boolean(
      (currentUserId && String(id) === String(currentUserId)) ||
      (currentEmail && String(id).trim().toLowerCase() === currentEmail) ||
      (user && currentEmail && String(user.email || '').trim().toLowerCase() === currentEmail)
    );

    if (isSelfTarget) {
      if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
        window.OlymposApp.showToast('Ação proibida: você não pode excluir a si mesmo.', true);
      }
      return;
    }

    const nome = user ? (user.full_name || user.email) : id;

    const okDel = window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Revogar Acessos e Excluir Operador',
          message: 'Deseja realmente revogar os acessos e excluir o operador "' + nome + '"?',
          confirmLabel: 'Excluir operador',
          danger: true
        })
      : false;
    if (!okDel) {
      return;
    }

    if (window.OlymposSupabase && typeof window.OlymposSupabase.excluirPerfilUsuario === 'function') {
      try {
        await window.OlymposSupabase.excluirPerfilUsuario(id);
      } catch (err) {
        console.warn('[Configuracoes] Erro ao excluir no Supabase:', err);
      }
    }

    usuariosLista = usuariosLista.filter(function(u) { return u.id !== id; });
    try {
      localStorage.setItem('olympos_usuarios_perfis_cache', JSON.stringify(usuariosLista));
    } catch (eStorage) {}

    carregarUsuarios();

    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Operador "' + nome + '" removido com sucesso!');
    }
  }

  function carregarValoresAtuais() {
    const selTema = document.getElementById('configTemaSelect');
    if (selTema) selTema.value = document.documentElement.getAttribute('data-theme') || 'light';

    const session = window.OlymposApp.getSession();
    const userLabel = document.getElementById('configUserLabel');
    const userRole = document.getElementById('configUserRole');
    const userTabs = document.getElementById('configUserTabs');

    if (session && session.perfil) {
      if (userLabel) userLabel.textContent = session.nome || session.usuario;
      if (userRole) {
        const roleId = (typeof window.OlymposApp.obterRoleIdSessao === 'function')
          ? window.OlymposApp.obterRoleIdSessao(session)
          : (session.perfil.id || session.perfil.nome);
        userRole.textContent = (typeof window.OlymposApp.obterLabelPerfilOrganico === 'function')
          ? window.OlymposApp.obterLabelPerfilOrganico(roleId)
          : (session.perfil.nome || roleId);
      }
      if (userTabs) userTabs.textContent = (session.perfil.abasPermitidas || []).join(', ');
    }
  }

  function classificarEstabilidade(ok, latency) {
    if (!ok) return 'Instável / Offline';
    if (typeof latency !== 'number' || isNaN(latency)) return 'Estável';
    if (latency < 400) return 'Excelente';
    if (latency < 1200) return 'Estável';
    return 'Lenta (Alta Latência)';
  }

  function testarConexaoApi() {
    const btn = document.getElementById('configTestarApiBtn');
    const resBox = document.getElementById('configTestResult');
    const elStatus = document.getElementById('configGwStatusMetric');
    const elLat = document.getElementById('configGwLatencyMetric');
    const elStab = document.getElementById('configGwStabilityMetric');
    const elRoute = document.getElementById('configGwRouteMetric');

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Aferindo...';
    }
    if (resBox) {
      resBox.innerHTML = 'Verificando estabilidade e tempo de resposta do Edge Gateway...';
    }

    window.OlymposApi.testarConexao(function(res) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Verificar Estabilidade';
      }

      const ok = Boolean(res && res.ok);
      const latency = (res && typeof res.latency === 'number') ? res.latency : null;
      pingHistory.push({ ok: ok, latency: latency });
      if (pingHistory.length > 5) pingHistory.shift();

      const validPings = pingHistory.filter(function(p) { return p.ok && typeof p.latency === 'number'; });
      const okCount = pingHistory.filter(function(p) { return p.ok; }).length;
      const uptimePct = Math.round((okCount / pingHistory.length) * 100);
      const avgLat = validPings.length > 0
        ? Math.round(validPings.reduce(function(acc, p) { return acc + p.latency; }, 0) / validPings.length)
        : null;

      const estabilidade = classificarEstabilidade(ok, latency);
      const horaAtual = new Date().toLocaleTimeString('pt-BR');
      const via = (res && res.via) ? res.via : 'Edge Gateway Supabase';

      if (elStatus) {
        elStatus.textContent = ok ? 'Online' : 'Offline';
        elStatus.style.color = ok ? 'var(--success)' : 'var(--danger)';
      }
      if (elLat) {
        elLat.textContent = latency !== null ? (latency + ' ms') : '-- ms';
      }
      if (elStab) {
        elStab.textContent = estabilidade + ' (' + uptimePct + '%)';
      }
      if (elRoute) {
        elRoute.textContent = via;
      }

      if (resBox) {
        if (ok) {
          resBox.innerHTML =
            '<div style="color:var(--success); font-weight:700;">Gateway Estável e Operacional</div>' +
            '<div style="margin-top:4px; font-family:var(--font-mono); font-size:11.5px;">' +
              'Último RTT: ' + (latency !== null ? latency : '--') + ' ms' +
              (avgLat !== null ? (' • Média (' + pingHistory.length + ' teste(s)): ' + avgLat + ' ms') : '') +
              ' • Estabilidade: ' + uptimePct + '%' +
              ' • Sistema: ' + window.OlymposApp.escapeHtml((res.data && res.data.sistema) || 'Projeto Olympos Gateway') +
              ' • Verificado às ' + horaAtual +
            '</div>';
        } else {
          resBox.innerHTML =
            '<div style="color:var(--danger); font-weight:700;">Falha de Conectividade no Gateway</div>' +
            '<div style="margin-top:4px; font-size:12px;">' +
              window.OlymposApp.escapeHtml((res && res.error) || 'Gateway indisponível no momento.') +
              ' (' + horaAtual + ')' +
            '</div>';
        }
      }
      window.OlymposApp.atualizarStatusConexao(ok);
    });
  }

  return {
    init: init,
    alternarSubtab: alternarSubtab,
    carregarUsuarios: carregarUsuarios,
    abrirModalEditarUsuario: abrirModalEditarUsuario,
    fecharModalEditarUsuario: fecharModalEditarUsuario,
    salvarEdicaoUsuario: salvarEdicaoUsuario,
    excluirUsuario: excluirUsuario
  };
})();
