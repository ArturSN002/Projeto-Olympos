/**
 * Hub Olympos V5.9 — Motor de Autenticação GoTrue, Hidratação RBAC, MFA TOTP e Device Trust
 */
import { showToast } from './navigationShell';
import { defineImmutableGlobal, redactSensitiveText } from './consoleSecurity';
import { closeModal, openModal } from './modalManager';
import { getJwtToken } from '../services/supabaseClient';
import { clearAllModuleFilters } from './filterState';

export const PUBLIC_PAGES = ['visao-geral', 'comunidade', 'diario-oficial', 'escolas', 'oraculo', 'configuracoes', 'verificar-ato'];

const LEGACY_TAB_MAP: Record<string, string[]> = {
  'tab-apolo': ['visao-geral', 'oficios', 'personas', 'busca'],
  'tab-pincel': ['portarias', 'oficios'],
  'tab-licencas': ['licencas'],
  'tab-lira': ['certificados'],
  'tab-prometheus': ['diario-oficial', 'papiro-cadmo']
};

export const RBAC_TAB_PERMISSIONS: Record<string, string[]> = {
  MODERADOR: [
    'visao-geral', 'comunidade', 'oficios', 'portarias', 'licencas', 'certificados', 'relatorios',
    'diario-oficial', 'papiro-cadmo', 'servidores', 'escolas', 'inventario', 'transporte', 'chamados',
    'pendencias', 'personas', 'busca', 'oraculo', 'processos-seletivos', 'pss', 'mural', 'chat', 'auditoria', 'kiosk', 'configuracoes', 'verificar-ato'
  ],
  ADMIN_GABINETE: [
    'visao-geral', 'comunidade', 'oficios', 'portarias', 'licencas', 'certificados', 'relatorios',
    'diario-oficial', 'papiro-cadmo', 'servidores', 'escolas', 'inventario', 'transporte', 'chamados',
    'pendencias', 'personas', 'busca', 'oraculo', 'processos-seletivos', 'pss', 'mural', 'chat', 'kiosk', 'configuracoes', 'verificar-ato'
  ],
  RH_COMISSAO: [
    'visao-geral', 'comunidade', 'oficios', 'relatorios',
    'diario-oficial', 'papiro-cadmo', 'servidores', 'chamados', 'pendencias', 'personas',
    'busca', 'oraculo', 'processos-seletivos', 'pss', 'mural', 'chat', 'kiosk', 'configuracoes', 'verificar-ato'
  ],
  PEDAGOGICO_EVENTOS: [
    'visao-geral', 'comunidade', 'oficios', 'certificados', 'relatorios', 'servidores', 'chamados', 'pendencias',
    'personas', 'busca', 'oraculo', 'mural', 'chat', 'kiosk', 'configuracoes', 'verificar-ato'
  ],
  JURIDICO: [
    'visao-geral', 'comunidade', 'oficios', 'relatorios', 'diario-oficial',
    'papiro-cadmo', 'servidores', 'chamados', 'pendencias', 'personas', 'busca', 'oraculo',
    'processos-seletivos', 'pss', 'mural', 'chat', 'kiosk', 'configuracoes', 'verificar-ato'
  ]
};

export const ROLE_LABELS: Record<string, string> = {
  MODERADOR: 'Moderador do Sistema',
  ADMIN_GABINETE: 'Gabinete da Secretaria',
  RH_COMISSAO: 'Recursos Humanos e Portarias',
  PEDAGOGICO_EVENTOS: 'Pedagógico e Eventos',
  JURIDICO: 'Assessoria Jurídica',
  VISITANTE: 'Visitante (Acesso Público)'
};

const SETOR_ORGANICO_LABELS: Record<string, string> = {
  MODERADOR: 'Moderador do Sistema',
  GABINETE: 'Gabinete da Secretaria',
  PEDAGOGICO: 'Pedagógico',
  ADMINISTRATIVO: 'Administrativo',
  JURIDICO: 'Assessoria Jurídica',
  NUTRICAO: 'Nutrição & Alimentação Escolar',
  RECURSOS_HUMANOS: 'Recursos Humanos',
  TRANSPORTE_ESCOLAR: 'Transporte Escolar',
  FINANCEIRO_TESOURARIA: 'Financeiro & Tesouraria',
  ENGENHARIA: 'Engenharia e Infraestrutura'
};

export interface AuthState {
  currentUserSession: Record<string, any> | null;
  mfaFlowActive: boolean;
  mfaPendingCallbacks: Array<(verifiedSess: any) => void>;
  initialPreloadDoneForAuth: boolean;
  sessionHydrationPending: boolean;
}

export const authState: AuthState = {
  currentUserSession: null,
  mfaFlowActive: false,
  mfaPendingCallbacks: [],
  initialPreloadDoneForAuth: false,
  sessionHydrationPending: false
};

export function isHydratingSession(): boolean {
  return authState.sessionHydrationPending;
}

export function agendarPreloadInicial_(isAuth: boolean): void {
  const authBool = Boolean(isAuth);
  if (authBool && authState.initialPreloadDoneForAuth) return;
  if (authBool) authState.initialPreloadDoneForAuth = true;
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.preloadInitialRoutes === 'function') {
    window.OlymposRouteLoader.preloadInitialRoutes(authBool);
  }
}

export function decodificarAalJwt_(token: string | null | undefined): string {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return 'aal1';
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const claims = JSON.parse(atob(b64));
    return String((claims && claims.aal) || 'aal1').toLowerCase();
  } catch {
    return 'aal1';
  }
}

function normalizarTextoSemAcentos_(val: unknown): string {
  const s = String(val || '').trim();
  return (typeof s.normalize === 'function' ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s).toUpperCase();
}

export function normalizarPermissoesRbac(listaBruta: string[] | null | undefined, roleId: string): string[] {
  const set = new Set([
    'visao-geral', 'escolas', 'calendario', 'configuracoes', 'personas', 'busca', 'oraculo', 'servidores', 'chamados', 'pendencias'
  ]);
  const roleKey = String(roleId || '').trim().toUpperCase();
  const fonteLista = Array.isArray(listaBruta) && listaBruta.length > 0 ? listaBruta : RBAC_TAB_PERMISSIONS[roleKey] || [];

  (fonteLista || []).forEach((item) => {
    if (item === 'TODOS') {
      Object.keys(RBAC_TAB_PERMISSIONS).forEach((k) => {
        RBAC_TAB_PERMISSIONS[k].forEach((p) => set.add(p));
      });
      set.add('TODOS');
    } else if (LEGACY_TAB_MAP[item]) {
      LEGACY_TAB_MAP[item].forEach((p) => set.add(p));
    } else {
      set.add(item);
    }
  });
  return Array.from(set);
}

export function obterLabelPerfilOrganico(roleId?: string | null, profileOpt?: Record<string, any> | null): string {
  const r = normalizarTextoSemAcentos_(roleId);
  const prof = profileOpt && typeof profileOpt === 'object' ? profileOpt : null;
  const setorCod = prof && prof.setor_codigo ? String(prof.setor_codigo).trim().toUpperCase() : '';
  const cargoSet = prof && prof.cargo_setor ? String(prof.cargo_setor).trim().toUpperCase() : '';

  if (r === 'MODERADOR' || r.indexOf('MODERADOR') !== -1) return ROLE_LABELS.MODERADOR;
  if (setorCod === 'GABINETE' || r === 'ADMIN_GABINETE' || r.indexOf('ADMIN') !== -1 || r.indexOf('GABINETE') !== -1) {
    return ROLE_LABELS.ADMIN_GABINETE;
  }
  if (setorCod && SETOR_ORGANICO_LABELS[setorCod]) {
    const cargoPrefix = cargoSet === 'ENCARREGADO' ? 'Encarregado' : 'Membro';
    return `${cargoPrefix} • ${SETOR_ORGANICO_LABELS[setorCod]}`;
  }
  if (!r) return ROLE_LABELS.VISITANTE;
  if (ROLE_LABELS[r]) return ROLE_LABELS[r];
  if (r.indexOf('RH') !== -1 || r.indexOf('COMISSAO') !== -1 || r.indexOf('RECURSOS HUMANOS') !== -1) return ROLE_LABELS.RH_COMISSAO;
  if (r.indexOf('PEDAGOG') !== -1 || r.indexOf('EVENTO') !== -1) return ROLE_LABELS.PEDAGOGICO_EVENTOS;
  if (r.indexOf('JURID') !== -1) return ROLE_LABELS.JURIDICO;
  if (r.indexOf('VISITANTE') !== -1 || r.indexOf('PUBLICO') !== -1) return ROLE_LABELS.VISITANTE;
  return 'Operador Setorial';
}

export function obterRoleIdSessao(sessao?: Record<string, any> | null): string {
  const s = sessao !== undefined ? sessao : authState.currentUserSession;
  if (!s || !s.perfil) return 'VISITANTE';
  const rawId = normalizarTextoSemAcentos_(s.perfil.id || s.perfil.role || s.perfil.nome || '');
  if (RBAC_TAB_PERMISSIONS[rawId]) return rawId;
  if (rawId.indexOf('MODERADOR') !== -1) return 'MODERADOR';
  if (rawId.indexOf('ADMIN') !== -1 || rawId.indexOf('GABINETE') !== -1) return 'ADMIN_GABINETE';
  if (rawId.indexOf('RH') !== -1 || rawId.indexOf('COMISSAO') !== -1 || rawId.indexOf('RECURSOS HUMANOS') !== -1) return 'RH_COMISSAO';
  if (rawId.indexOf('PEDAGOG') !== -1 || rawId.indexOf('EVENTO') !== -1) return 'PEDAGOGICO_EVENTOS';
  if (rawId.indexOf('JURID') !== -1) return 'JURIDICO';
  return 'VISITANTE';
}

export function isModerador(sessao?: Record<string, any> | null): boolean {
  return obterRoleIdSessao(sessao) === 'MODERADOR';
}

export function podeEditarMapa(sessao?: Record<string, any> | null): boolean {
  const r = obterRoleIdSessao(sessao);
  return r === 'MODERADOR' || r === 'ADMIN_GABINETE';
}

export function podeEditarMemorias(sessao?: Record<string, any> | null): boolean {
  const s = sessao !== undefined ? sessao : authState.currentUserSession;
  if (!s || !s.perfil) return false;
  if (s.perfil.podeEditarMemorias === false) return false;
  if (s.perfil.podeEditarMemorias === true) return true;
  const r = obterRoleIdSessao(s);
  return r === 'MODERADOR' || r === 'ADMIN_GABINETE';
}

export function getPermitidasSessao(sessao?: Record<string, any> | null): string[] {
  const s = sessao !== undefined ? sessao : authState.currentUserSession;
  if (!s || !s.perfil) {
    return PUBLIC_PAGES.slice();
  }
  const roleId = obterRoleIdSessao(s);
  if (window.OlymposRbac && typeof window.OlymposRbac.getContextoAtual === 'function') {
    const ctx = window.OlymposRbac.getContextoAtual();
    if (ctx && ctx.autenticado && Array.isArray(ctx.paginasPermitidas) && ctx.paginasPermitidas.length > 0) {
      return normalizarPermissoesRbac(ctx.paginasPermitidas, roleId);
    }
  }
  const abasBrutas =
    Array.isArray(s.perfil.abasPermitidas) && s.perfil.abasPermitidas.length > 0
      ? s.perfil.abasPermitidas
      : RBAC_TAB_PERMISSIONS[roleId] || [];
  return normalizarPermissoesRbac(abasBrutas, roleId);
}

export function podeAcessarPagina(pageId?: string, sessao?: Record<string, any> | null): boolean {
  const s = sessao !== undefined ? sessao : authState.currentUserSession;
  const target = String(pageId || 'visao-geral').trim();
  if (PUBLIC_PAGES.includes(target)) {
    return true;
  }
  if (!s || !s.perfil) {
    return false;
  }
  if (window.OlymposRbac && typeof window.OlymposRbac.podeAcessarPagina === 'function') {
    const ctx = window.OlymposRbac.getContextoAtual();
    if (ctx && ctx.autenticado) {
      return window.OlymposRbac.podeAcessarPagina(target, ctx);
    }
  }
  const permitidas = getPermitidasSessao(s);
  return permitidas.includes('TODOS') || permitidas.includes(target);
}

function cloneSessionSnapshot(sess: Record<string, any> | null): Record<string, any> | null {
  if (!sess) return null;
  const clone: Record<string, any> = {
    ...sess,
    perfil:
      sess.perfil && typeof sess.perfil === 'object'
        ? {
            ...sess.perfil,
            abasPermitidas: Array.isArray(sess.perfil.abasPermitidas)
              ? [...sess.perfil.abasPermitidas]
              : sess.perfil.abasPermitidas,
          }
        : sess.perfil,
    profile: sess.profile && typeof sess.profile === 'object' ? { ...sess.profile } : sess.profile,
    user: sess.user && typeof sess.user === 'object' ? { ...sess.user } : sess.user,
    paginasPermitidas: Array.isArray(sess.paginasPermitidas) ? [...sess.paginasPermitidas] : sess.paginasPermitidas,
  };
  return clone;
}

export function getSession(): Record<string, any> | null {
  return cloneSessionSnapshot(authState.currentUserSession);
}

export function getSessaoAtual(): Record<string, any> | null {
  return cloneSessionSnapshot(authState.currentUserSession);
}

export function acionarOnboardingTour(roleId?: string): void {
  const targetRole = roleId || obterRoleIdSessao(authState.currentUserSession) || 'VISITANTE';
  setTimeout(() => {
    window.OlymposOnboarding?.iniciarSeNecessario?.(targetRole);
  }, 600);
}

export function atualizarTokenSessao(novoToken: string): void {
  if (!novoToken) return;
  if (authState.currentUserSession) {
    authState.currentUserSession.token = novoToken;
    authState.currentUserSession.access_token = novoToken;
    try {
      sessionStorage.setItem('olympos_session_rbac', JSON.stringify(authState.currentUserSession));
    } catch {
      // ignore
    }
  }
}

function drenarCallbacksMfa_(verifiedSession: any): void {
  const callbacks = authState.mfaPendingCallbacks.slice();
  authState.mfaPendingCallbacks = [];
  for (let i = 0; i < callbacks.length; i++) {
    try {
      callbacks[i](verifiedSession);
    } catch (eCb) {
      console.warn('[OlymposApp] Erro em callback pós-MFA:', eCb);
    }
  }
}

export function solicitarLogin(): Promise<void> {
  const existing = document.getElementById('loginScreen');
  if (existing) {
    openModal(existing);
    window.setTimeout(() => {
      document.getElementById('loginUserInput')?.focus?.();
    }, 0);
    return Promise.resolve();
  }
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    return window.OlymposRouteLoader.ensureModal('login').then(() => {
      const modal = document.getElementById('loginScreen');
      if (modal) {
        openModal(modal);
        window.setTimeout(() => {
          document.getElementById('loginUserInput')?.focus?.();
        }, 0);
      }
    });
  }
  return Promise.resolve();
}

export function aplicarControleAcessoModularEDrive(
  sessaoArg?: Record<string, any> | null,
  permitidasArg?: string[]
): void {
  const sessao = sessaoArg !== undefined ? sessaoArg : authState.currentUserSession;
  const roleId = obterRoleIdSessao(sessao);
  const isAuth = Boolean(sessao && sessao.perfil && roleId !== 'VISITANTE');
  const permitidas = Array.isArray(permitidasArg) ? permitidasArg : getPermitidasSessao(sessao);
  const temTodos = isAuth && (permitidas.includes('TODOS') || roleId === 'MODERADOR');

  let cardsVisiveis = 0;
  document.querySelectorAll('.quick-module-card[data-nav-target]').forEach((el) => {
    const card = el as HTMLElement;
    const target = card.getAttribute('data-nav-target');
    if (!target) return;
    const permitido = isAuth && (temTodos || permitidas.includes(target));
    card.classList.toggle('hidden', !permitido);
    card.style.display = permitido ? '' : 'none';
    card.setAttribute('aria-hidden', permitido ? 'false' : 'true');
    if (permitido) {
      cardsVisiveis++;
      card.setAttribute('data-vis-order', String(cardsVisiveis));
    } else {
      card.removeAttribute('data-vis-order');
    }
  });

  const secModular = document.getElementById('operacoesModularesSection');
  if (secModular) {
    secModular.classList.toggle('hidden', cardsVisiveis === 0);
    const gridModular = secModular.querySelector('.quick-modules-grid');
    if (gridModular) {
      gridModular.setAttribute('data-visible-count', String(cardsVisiveis));
    }
  }

  const avaliarElementoAcesso = (el: Element): boolean => {
    const reqAuth = el.getAttribute('data-requires-auth') === 'true';
    const rolesAttr = el.getAttribute('data-access-roles');
    const pageAttr = el.getAttribute('data-access-page');

    if (reqAuth && !isAuth) return false;
    if (rolesAttr) {
      if (!isAuth) return false;
      const allowedRoles = rolesAttr
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean);
      const isGabineteSetor = Boolean(window.OlymposRbac?.isGabinete?.());
      const matchRole =
        roleId === 'MODERADOR' ||
        allowedRoles.includes(roleId) ||
        (allowedRoles.includes('ADMIN_GABINETE') && isGabineteSetor);
      if (allowedRoles.length > 0 && !matchRole) {
        return false;
      }
    }
    if (pageAttr) {
      if (isAuth) {
        if (!temTodos && !permitidas.includes(pageAttr)) return false;
      } else if (!PUBLIC_PAGES.includes(pageAttr)) {
        return false;
      }
    }
    return true;
  };

  document.querySelectorAll('[data-requires-auth], [data-access-roles], [data-access-page]').forEach((node) => {
    const el = node as HTMLElement;
    if (el.classList.contains('quick-module-card')) return;
    const visivel = avaliarElementoAcesso(el);
    el.classList.toggle('hidden', !visivel);
    el.style.display = visivel ? '' : 'none';
    el.setAttribute('aria-hidden', visivel ? 'false' : 'true');
  });

  const telemetryStrip = (document.getElementById('heroTelemetryStrip') ||
    document.querySelector('.telemetry-strip')) as HTMLElement | null;
  if (telemetryStrip) {
    const paginaAtualStrip =
      (window.OlymposRouter && typeof window.OlymposRouter.getPaginaAtual === 'function' && window.OlymposRouter.getPaginaAtual()) ||
      (document.body && document.body.getAttribute('data-active-page')) ||
      'visao-geral';
    const mostrarTelemetryStrip = Boolean(isAuth && paginaAtualStrip === 'visao-geral');
    telemetryStrip.classList.toggle('hidden', !mostrarTelemetryStrip);
    telemetryStrip.style.display = mostrarTelemetryStrip ? '' : 'none';
    telemetryStrip.setAttribute('aria-hidden', mostrarTelemetryStrip ? 'false' : 'true');
  }

  document.querySelectorAll('[data-visitante-only="true"]').forEach((node) => {
    const el = node as HTMLElement;
    const visivel = !isAuth;
    el.classList.toggle('hidden', !visivel);
    el.style.display = visivel ? '' : 'none';
    el.setAttribute('aria-hidden', visivel ? 'false' : 'true');
  });

  const drawerDriveSec = (document.getElementById('mobileDrawerDriveSection') ||
    document.querySelector('.mobile-drawer-drive-section')) as HTMLElement | null;
  if (drawerDriveSec) {
    const driveItems = drawerDriveSec.querySelectorAll('.drawer-drive-item');
    const hasVisibleDriveItem = Array.from(driveItems).some((item) => !item.classList.contains('hidden'));
    drawerDriveSec.classList.toggle('hidden', !hasVisibleDriveItem);
    drawerDriveSec.style.display = hasVisibleDriveItem ? '' : 'none';
  }

  const headerDriveActions = document.getElementById('operacoesModularesDriveActions');
  if (headerDriveActions) {
    const chips = headerDriveActions.querySelectorAll('.folder-chip');
    const hasVisibleChip = Array.from(chips).some((chip) => !chip.classList.contains('hidden'));
    headerDriveActions.classList.toggle('hidden', !hasVisibleChip);
    headerDriveActions.style.display = hasVisibleChip ? 'flex' : 'none';
  }

  if (window.OlymposRbac && typeof window.OlymposRbac.aplicarAtributosPermissaoDom === 'function') {
    window.OlymposRbac.aplicarAtributosPermissaoDom();
  }
}

export function aplicarModoVisitanteNaInterface(): void {
  if (document.body) {
    document.body.classList.add('is-visitante');
  }

  const userSessionBtn = document.getElementById('userSessionBtn');
  const userBadgeName = document.getElementById('userBadgeName');
  const userBadgeRole = document.getElementById('userBadgeRole');
  const avatarInitials = document.getElementById('userAvatarInitials');

  if (userSessionBtn) {
    userSessionBtn.title = 'Entrar no Hub Olympos';
    userSessionBtn.setAttribute('aria-label', 'VS Entrar Visitante — Entrar com Conta Institucional');
    userSessionBtn.classList.remove('is-authenticated');
  }
  if (userBadgeName) userBadgeName.textContent = 'Entrar';
  if (userBadgeRole) userBadgeRole.textContent = obterLabelPerfilOrganico('VISITANTE');
  if (avatarInitials) avatarInitials.textContent = 'VS';

  const userProfileModal = document.getElementById('userProfileModal');
  if (userProfileModal) closeModal(userProfileModal);

  document.querySelectorAll('.nav-link').forEach((link) => {
    const pageTarget = link.getAttribute('data-page');
    if (!pageTarget) return;
    link.classList.toggle('hidden', !PUBLIC_PAGES.includes(pageTarget));
  });

  document.querySelectorAll('.nav-dropdown').forEach((dd) => {
    const items = dd.querySelectorAll('.dropdown-item');
    if (items.length > 0) {
      const hasVisible = Array.from(items).some((item) => !item.classList.contains('hidden'));
      dd.classList.toggle('hidden', !hasVisible);
    } else {
      dd.classList.add('hidden');
    }
  });

  const blocoGestao = document.getElementById('blocoGestaoUsuarios');
  const avisoRestrito = document.getElementById('avisoAcessoUsuariosRestrito');
  if (blocoGestao) blocoGestao.classList.add('hidden');
  if (avisoRestrito) avisoRestrito.classList.remove('hidden');

  const modalLogin = document.getElementById('loginScreen');
  if (modalLogin) closeModal(modalLogin);

  // Limpa imediatamente o cache interno de escolas ao sair / entrar em modo visitante (B9.1 / F20.1)
  try {
    localStorage.removeItem('olympos_escolas_municipais');
    localStorage.removeItem('olympos_escolas_ceara_mirim_v1');
    localStorage.removeItem('olympos_escolas_ceara_mirim');
  } catch {
    // ignore
  }
  try {
    (window as any).BANCO_SEMENTE_ESCOLAS = undefined;
  } catch {
    // ignore
  }
  void window.OlymposOfflineCache?.clearOfflineSnapshot?.('escolas');

  aplicarControleAcessoModularEDrive(null, PUBLIC_PAGES);

  if (window.OlymposViews) {
    if (window.OlymposViews.visaoGeral && typeof window.OlymposViews.visaoGeral.resetarEstadoLogout === 'function') {
      window.OlymposViews.visaoGeral.resetarEstadoLogout();
    }
    if (window.OlymposViews.visaoGeral && typeof window.OlymposViews.visaoGeral.atualizarSaudacaoVisitante === 'function') {
      window.OlymposViews.visaoGeral.atualizarSaudacaoVisitante();
    }
    if (window.OlymposViews.escolas && typeof window.OlymposViews.escolas.atualizarPermissoesMapa === 'function') {
      window.OlymposViews.escolas.atualizarPermissoesMapa();
    }
    if (window.OlymposViews.papiroCadmo && typeof window.OlymposViews.papiroCadmo.atualizarPermissoesMapa === 'function') {
      window.OlymposViews.papiroCadmo.atualizarPermissoesMapa();
    }
  }

  if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
    window.OlymposIcons.hydrateAll();
  }
  try {
    window.dispatchEvent(new CustomEvent('olympos:auth-changed', { detail: { sessao: null } }));
  } catch {
    // ignore
  }
}

export function aplicarSessaoNaInterface(sessao: Record<string, any> | null): void {
  if (!sessao || !sessao.perfil) return;

  if (window.OlymposRbac && typeof window.OlymposRbac.getContextoAtual === 'function' && !window.OlymposRbac.getContextoAtual().autenticado) {
    window.OlymposRbac.hidratarContextoLocal(sessao.profile || sessao);
  }

  if (document.body) {
    document.body.classList.remove('is-visitante');
  }

  const roleId = obterRoleIdSessao(sessao);
  const nomeExibicao = sessao.nome || sessao.usuario || obterLabelPerfilOrganico(roleId, sessao.profile);
  const userSessionBtn = document.getElementById('userSessionBtn');
  const userBadgeName = document.getElementById('userBadgeName');
  const userBadgeRole = document.getElementById('userBadgeRole');
  const avatarInitials = document.getElementById('userAvatarInitials');

  if (userSessionBtn) {
    userSessionBtn.title = 'Minha Conta e Perfil (Clique para visualizar ou editar)';
    userSessionBtn.classList.add('is-authenticated');
    userSessionBtn.removeAttribute('aria-label');
  }
  if (userBadgeName) userBadgeName.textContent = nomeExibicao;
  if (userBadgeRole) {
    const setorCod = sessao.profile && sessao.profile.setor_codigo;
    const cargoSet = sessao.profile && sessao.profile.cargo_setor;
    userBadgeRole.textContent =
      window.OlymposRbac && typeof window.OlymposRbac.formatarCargoSetorBadge === 'function'
        ? window.OlymposRbac.formatarCargoSetorBadge(setorCod, cargoSet, roleId)
        : obterLabelPerfilOrganico(roleId, sessao.profile);
  }
  if (avatarInitials) {
    const partes = String(nomeExibicao).split(/\s+/).filter(Boolean);
    const iniciais =
      partes.length >= 2 ? (partes[0][0] + partes[1][0]).toUpperCase() : String(nomeExibicao).substring(0, 2).toUpperCase();
    avatarInitials.textContent = iniciais;
  }

  const permitidas = normalizarPermissoesRbac(sessao.perfil.abasPermitidas, roleId);
  document.querySelectorAll('.nav-link').forEach((link) => {
    const pageTarget = link.getAttribute('data-page');
    if (!pageTarget) return;
    link.classList.toggle('hidden', !(permitidas.includes(pageTarget) || permitidas.includes('TODOS')));
  });

  document.querySelectorAll('.nav-dropdown').forEach((dd) => {
    const items = dd.querySelectorAll('.dropdown-item');
    if (items.length > 0) {
      const hasVisible = Array.from(items).some((item) => !item.classList.contains('hidden'));
      dd.classList.toggle('hidden', !hasVisible);
    }
  });

  const isMod = isModerador(sessao);
  const blocoGestao = document.getElementById('blocoGestaoUsuarios');
  const avisoRestrito = document.getElementById('avisoAcessoUsuariosRestrito');
  if (blocoGestao) blocoGestao.classList.toggle('hidden', !isMod);
  if (avisoRestrito) avisoRestrito.classList.toggle('hidden', isMod);

  aplicarControleAcessoModularEDrive(sessao, permitidas);
  if (window.OlymposChatBadge && typeof window.OlymposChatBadge.refresh === 'function') {
    window.OlymposChatBadge.refresh();
  }

  if (window.OlymposViews) {
    if (window.OlymposViews.visaoGeral && typeof window.OlymposViews.visaoGeral.atualizarSaudacaoVisitante === 'function') {
      window.OlymposViews.visaoGeral.atualizarSaudacaoVisitante();
    }
    if (window.OlymposViews.escolas && typeof window.OlymposViews.escolas.atualizarPermissoesMapa === 'function') {
      window.OlymposViews.escolas.atualizarPermissoesMapa();
    }
    if (window.OlymposViews.papiroCadmo && typeof window.OlymposViews.papiroCadmo.atualizarPermissoesMapa === 'function') {
      window.OlymposViews.papiroCadmo.atualizarPermissoesMapa();
    }
  }
  if (window.OlymposIcons && typeof window.OlymposIcons.hydrateAll === 'function') {
    window.OlymposIcons.hydrateAll();
  }
  try {
    window.dispatchEvent(new CustomEvent('olympos:auth-changed', { detail: { sessao } }));
  } catch {
    // ignore
  }
}

export function fecharModalLogin(opcoes?: { forcarVisitante?: boolean }): void {
  const opts = opcoes || {};
  const modal = document.getElementById('loginScreen');
  if (modal) closeModal(modal);

  const submitBtn = document.getElementById('loginSubmitBtn') as HTMLButtonElement | null;
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Acessar Ambiente Olympos';
  }

  if (opts.forcarVisitante || !authState.currentUserSession || !authState.currentUserSession.perfil) {
    authState.currentUserSession = null;
    try {
      sessionStorage.removeItem('olympos_session_rbac');
      sessionStorage.removeItem('olympos_rbac_profile_cache');
      localStorage.removeItem('olympos_session');
    } catch {
      // ignore
    }
    aplicarModoVisitanteNaInterface();
    if (window.OlymposChatBadge && typeof window.OlymposChatBadge.clearOnLogout === 'function') {
      window.OlymposChatBadge.clearOnLogout();
    }
  } else {
    aplicarControleAcessoModularEDrive(authState.currentUserSession);
  }

  if (window.OlymposRouter && typeof window.OlymposRouter.navegarPara === 'function') {
    const cur =
      typeof window.OlymposRouter.getPaginaAtual === 'function'
        ? window.OlymposRouter.getPaginaAtual()
        : window.location.hash.replace('#', '').trim() || 'visao-geral';
    const consultaPublica = /^#(?:certificados\?(?:.*&)?(?:v|cert_token|token|cert|id)=|inventario\?(?:.*&)?(?:item|codigo|lote)=)/i.test(location.hash);
    if (!consultaPublica && !podeAcessarPagina(cur)) {
      window.OlymposRouter.navegarPara('visao-geral');
    }
  }
}

export async function fazerLogout(opcoes?: { motivo?: string }): Promise<void> {
  const opts = opcoes || {};
  const motivo = String(opts.motivo || 'voluntario').toLowerCase();
  if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.stopIdleMonitor === 'function') {
    window.OlymposSessionGuard.stopIdleMonitor();
  }
  if (window.OlymposDraftGuard && typeof window.OlymposDraftGuard.clearAllDrafts === 'function') {
    window.OlymposDraftGuard.clearAllDrafts();
  }
  clearAllModuleFilters();
  if (window.OlymposDeviceTrust) {
    try {
      const curJwt =
        (authState.currentUserSession && (authState.currentUserSession.access_token || authState.currentUserSession.token)) ||
        (await getJwtToken());
      const curUid = (authState.currentUserSession && authState.currentUserSession.user && authState.currentUserSession.user.id) || '';
      if (motivo === 'inatividade' || motivo === 'revogacao_global') {
        if (typeof window.OlymposDeviceTrust.revogarAparelho === 'function') {
          await window.OlymposDeviceTrust.revogarAparelho(curJwt, { userId: curUid });
        }
      } else if (curJwt && curUid && typeof window.OlymposDeviceTrust.marcarJanelaCurtaPosLogout === 'function') {
        await window.OlymposDeviceTrust.marcarJanelaCurtaPosLogout(curJwt, curUid);
      } else if (typeof window.OlymposDeviceTrust.clearActiveTrustToken === 'function') {
        window.OlymposDeviceTrust.clearActiveTrustToken();
      }
    } catch {
      // ignore
    }
  }
  if (window.OlymposSupabase && typeof window.OlymposSupabase.logout === 'function') {
    try {
      await window.OlymposSupabase.logout();
    } catch {
      // silencia
    }
  }
  try {
    localStorage.removeItem('olympos_session');
    sessionStorage.removeItem('olympos_session_rbac');
    sessionStorage.removeItem('olympos_rbac_profile_cache');
  } catch {
    // ignore
  }
  authState.currentUserSession = null;
  // Uma consulta em andamento pode ter persistido filtros enquanto o logout aguardava a rede.
  clearAllModuleFilters();
  authState.mfaFlowActive = false;
  authState.mfaPendingCallbacks = [];
  authState.initialPreloadDoneForAuth = false;
  authState.sessionHydrationPending = false;
  if (window.OlymposRbac && typeof window.OlymposRbac.limparContextoAcesso === 'function') {
    window.OlymposRbac.limparContextoAcesso();
  }
  aplicarModoVisitanteNaInterface();
  if (window.OlymposChatBadge && typeof window.OlymposChatBadge.clearOnLogout === 'function') {
    window.OlymposChatBadge.clearOnLogout();
  }
  if (window.OlymposViews && window.OlymposViews.visaoGeral && typeof window.OlymposViews.visaoGeral.resetarEstadoLogout === 'function') {
    window.OlymposViews.visaoGeral.resetarEstadoLogout();
  }
  const modalLogin = document.getElementById('loginScreen');
  if (modalLogin) closeModal(modalLogin);
  showToast('Sessão encerrada.');
  if (window.OlymposRouter && typeof window.OlymposRouter.navegarPara === 'function') {
    window.OlymposRouter.navegarPara('visao-geral');
  }
}

export async function abrirModalMfaDesafio(factorId: string, onSucesso?: (sess?: any) => void): Promise<void> {
  authState.mfaFlowActive = true;
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('mfa');
  }
  const modal = document.getElementById('modalMfaDesafio');
  if (!modal) {
    authState.mfaFlowActive = false;
    if (typeof onSucesso === 'function') onSucesso();
    return;
  }
  const inputCode = document.getElementById('mfaChallengeCode') as HTMLInputElement | null;
  const feedback = document.getElementById('mfaDesafioFeedback');
  const form = document.getElementById('formMfaDesafio');
  const btnConfirm = document.getElementById('btnConfirmarMfaDesafio') as HTMLButtonElement | null;
  const btnCancel = document.getElementById('btnCancelarMfaDesafio');
  const btnClose = document.getElementById('closeModalMfaDesafioBtn');
  const chkTrustDevice = document.getElementById('mfaTrustDeviceCheckbox') as HTMLInputElement | null;

  if (inputCode) inputCode.value = '';
  if (chkTrustDevice) chkTrustDevice.checked = false;
  if (btnConfirm) btnConfirm.disabled = false;
  if (feedback) {
    feedback.textContent = '';
    feedback.classList.add('hidden');
  }
  openModal(modal);
  if (inputCode) inputCode.focus();

  function fechar(cancelado: boolean): void {
    authState.mfaFlowActive = false;
    if (modal) closeModal(modal, { force: true });
    if (btnConfirm) btnConfirm.disabled = false;
    if (form) form.onsubmit = null;
    if (btnCancel) btnCancel.onclick = null;
    if (btnClose) btnClose.onclick = null;
    if (cancelado) authState.mfaPendingCallbacks = [];
  }

  if (btnCancel) {
    btnCancel.onclick = () => {
      fechar(true);
      void fazerLogout();
    };
  }
  if (btnClose) {
    btnClose.onclick = () => {
      fechar(true);
      void fazerLogout();
    };
  }

  if (form) {
    form.onsubmit = async (e: Event) => {
      e.preventDefault();
      if (btnConfirm && btnConfirm.disabled) return;
      const code = inputCode ? inputCode.value.trim() : '';
      if (code.length !== 6) {
        if (feedback) {
          feedback.textContent = 'Informe os 6 dígitos numéricos do autenticador.';
          feedback.classList.remove('hidden');
        }
        return;
      }
      try {
        if (btnConfirm) btnConfirm.disabled = true;
        if (feedback) {
          feedback.textContent = 'Validando código TOTP...';
          feedback.classList.remove('hidden');
        }
        const verifyData = await window.OlymposSupabase.challengeAndVerifyMfa(factorId, code);
        const verifiedSess =
          (verifyData && verifyData.session) || (verifyData && verifyData.access_token ? { access_token: verifyData.access_token } : null);
        const trustChecked = Boolean(chkTrustDevice && chkTrustDevice.checked);
        if (trustChecked && window.OlymposDeviceTrust && typeof window.OlymposDeviceTrust.registrarAparelhoConfiavel === 'function') {
          try {
            const aal2Jwt =
              (verifiedSess && verifiedSess.access_token) ||
              (await getJwtToken());
            const sbSess =
              window.OlymposSupabase && typeof window.OlymposSupabase.getSession === 'function'
                ? await window.OlymposSupabase.getSession()
                : null;
            const uid = (sbSess && sbSess.user && sbSess.user.id) || (verifiedSess && verifiedSess.user && verifiedSess.user.id) || '';
            if (aal2Jwt && uid) {
              await window.OlymposDeviceTrust.registrarAparelhoConfiavel(aal2Jwt, uid);
              showToast('Aparelho registrado na lista de confiança (15 min pós-logout).');
            }
          } catch (eDtReg) {
            console.warn('[DeviceTrust] Falha opcional ao registrar aparelho:', eDtReg);
          }
        }
        fechar(false);
        if (typeof onSucesso === 'function') onSucesso(verifiedSess);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (btnConfirm) btnConfirm.disabled = false;
        if (feedback) {
          feedback.textContent = msg || 'Código TOTP inválido ou expirado. Tente novamente.';
          feedback.classList.remove('hidden');
        }
      }
    };
  }
}

export async function abrirModalMfaEnroll(onSucesso?: (sess?: any) => void): Promise<void> {
  authState.mfaFlowActive = true;
  if (window.OlymposRouteLoader && typeof window.OlymposRouteLoader.ensureModal === 'function') {
    await window.OlymposRouteLoader.ensureModal('mfa');
  }
  const modal = document.getElementById('modalMfaEnroll');
  if (!modal) {
    authState.mfaFlowActive = false;
    if (typeof onSucesso === 'function') onSucesso();
    return;
  }
  const qrContainer = document.getElementById('mfaQrCodeContainer');
  const secretText = document.getElementById('mfaSecretKeyText');
  const inputCode = document.getElementById('mfaEnrollCode') as HTMLInputElement | null;
  const feedback = document.getElementById('mfaEnrollFeedback');
  const form = document.getElementById('formMfaEnroll');
  const btnConfirm = document.getElementById('btnConfirmarMfaEnroll') as HTMLButtonElement | null;
  const btnCopy = document.getElementById('btnCopiarMfaSecret');
  const btnCancel = document.getElementById('btnCancelarMfaEnroll');
  const btnClose = document.getElementById('closeModalMfaEnrollBtn');

  if (inputCode) inputCode.value = '';
  if (btnConfirm) btnConfirm.disabled = false;
  if (feedback) {
    feedback.textContent = '';
    feedback.classList.add('hidden');
  }
  openModal(modal);

  function fechar(cancelado: boolean): void {
    authState.mfaFlowActive = false;
    if (modal) closeModal(modal, { force: true });
    if (btnConfirm) btnConfirm.disabled = false;
    if (form) form.onsubmit = null;
    if (btnCancel) btnCancel.onclick = null;
    if (btnClose) btnClose.onclick = null;
    if (btnCopy) btnCopy.onclick = null;
    if (cancelado) authState.mfaPendingCallbacks = [];
  }

  if (btnCancel) {
    btnCancel.onclick = () => {
      fechar(true);
      void fazerLogout();
    };
  }
  if (btnClose) {
    btnClose.onclick = () => {
      fechar(true);
      void fazerLogout();
    };
  }

  try {
    if (qrContainer) qrContainer.innerHTML = '<span style="font-size:12px;color:var(--text-muted);">Gerando credencial TOTP...</span>';
    const enrollData = await window.OlymposSupabase.enrollMfaTotp();
    const factorId = enrollData.id;
    const totp = enrollData.totp || {};

    if (secretText) {
      secretText.textContent = totp.secret || 'CHAVE-INDISPONÍVEL';
    }
    if (btnCopy) {
      btnCopy.onclick = () => {
        if (totp.secret && navigator.clipboard) {
          navigator.clipboard.writeText(totp.secret).then(() => {
            showToast('Chave secreta copiada para a área de transferência!');
          });
        }
      };
    }

    if (qrContainer) {
      let qrRaw = String((totp && totp.qr_code) || '').trim();
      if (qrRaw.includes('%3Csvg') || qrRaw.includes('%3C%73%76%67') || qrRaw.includes('%3csvg')) {
        try {
          qrRaw = decodeURIComponent(qrRaw);
        } catch {
          // ignore
        }
      }

      const svgMatch = qrRaw.match(/<svg[\s\S]*?<\/svg>/i);
      if (svgMatch) {
        qrContainer.innerHTML = svgMatch[0];
        const svgEl = qrContainer.querySelector('svg');
        if (svgEl) {
          svgEl.removeAttribute('width');
          svgEl.removeAttribute('height');
          svgEl.setAttribute('role', 'img');
          svgEl.setAttribute('aria-label', 'QR Code de Autenticação TOTP');
          svgEl.style.width = '170px';
          svgEl.style.height = '170px';
          svgEl.style.maxWidth = '100%';
          svgEl.style.display = 'block';
          svgEl.style.margin = '0 auto';
          svgEl.style.borderRadius = '8px';
          svgEl.style.border = '1px solid var(--border-hairline, rgba(255,255,255,0.12))';
          svgEl.style.background = '#ffffff';
          svgEl.style.padding = '8px';
          svgEl.style.boxSizing = 'border-box';
        }
      } else if (qrRaw.startsWith('data:image/')) {
        const img = document.createElement('img');
        img.src = qrRaw;
        img.alt = 'QR Code TOTP';
        img.style.width = '170px';
        img.style.height = '170px';
        img.style.maxWidth = '100%';
        img.style.display = 'block';
        img.style.margin = '0 auto';
        img.style.borderRadius = '8px';
        img.style.border = '1px solid var(--border-hairline, rgba(255,255,255,0.12))';
        img.style.background = '#ffffff';
        img.style.padding = '8px';
        img.style.boxSizing = 'border-box';
        qrContainer.replaceChildren();
        qrContainer.appendChild(img);
      } else if (totp && totp.uri) {
        const uriWrapper = document.createElement('div');
        uriWrapper.style.fontSize = '11.5px';
        uriWrapper.style.wordBreak = 'break-all';
        uriWrapper.style.padding = '8px';
        uriWrapper.style.background = 'var(--bg-surface)';
        uriWrapper.style.borderRadius = '6px';
        const codeEl = document.createElement('code');
        codeEl.textContent = totp.uri;
        uriWrapper.appendChild(codeEl);
        qrContainer.replaceChildren();
        qrContainer.appendChild(uriWrapper);
      } else {
        qrContainer.innerHTML = '<span style="font-size:12px;color:var(--text-muted);">QR Code indisponível. Utilize a chave manual abaixo.</span>';
      }
    }

    if (form) {
      form.onsubmit = async (e: Event) => {
        e.preventDefault();
        if (btnConfirm && btnConfirm.disabled) return;
        const code = inputCode ? inputCode.value.trim() : '';
        if (code.length !== 6) {
          if (feedback) {
            feedback.textContent = 'Informe os 6 dígitos numéricos do autenticador.';
            feedback.classList.remove('hidden');
          }
          return;
        }
        try {
          if (btnConfirm) btnConfirm.disabled = true;
          if (feedback) {
            feedback.textContent = 'Confirmando ativação TOTP...';
            feedback.classList.remove('hidden');
          }
          const verifyData = await window.OlymposSupabase.challengeAndVerifyMfa(factorId, code);
          const verifiedSess =
            (verifyData && verifyData.session) || (verifyData && verifyData.access_token ? { access_token: verifyData.access_token } : null);
          fechar(false);
          showToast('Segundo Fator (TOTP MFA) ativado com sucesso!');
          if (typeof onSucesso === 'function') onSucesso(verifiedSess);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (btnConfirm) btnConfirm.disabled = false;
          if (feedback) {
            feedback.textContent = msg || 'Código TOTP incorreto. Verifique o horário do seu dispositivo e tente novamente.';
            feedback.classList.remove('hidden');
          }
        }
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (feedback) {
      feedback.textContent = 'Erro ao inicializar MFA: ' + (msg || err);
      feedback.classList.remove('hidden');
    }
  }
}

export async function solicitarMfaObrigatorio(onSucesso?: (sess?: any) => void): Promise<void> {
  if (typeof onSucesso === 'function') {
    authState.mfaPendingCallbacks.push(onSucesso);
  }
  if (authState.mfaFlowActive) return;
  if (!window.OlymposSupabase || typeof window.OlymposSupabase.checkMfaStatus !== 'function') {
    authState.mfaPendingCallbacks = [];
    return;
  }
  authState.mfaFlowActive = true;
  try {
    const mfaStatus = await window.OlymposSupabase.checkMfaStatus();
    if (!mfaStatus || !mfaStatus.supported) {
      authState.mfaFlowActive = false;
      authState.mfaPendingCallbacks = [];
      return;
    }
    const currentAal = mfaStatus.currentAal || mfaStatus.currentLevel;
    if (currentAal === 'aal2') {
      const freshToken = await getJwtToken();
      if (freshToken) atualizarTokenSessao(freshToken);
      authState.mfaFlowActive = false;
      drenarCallbacksMfa_(freshToken ? { access_token: freshToken } : null);
      return;
    }
    if (mfaStatus.hasEnrolled && currentAal !== 'aal2') {
      const factorId =
        mfaStatus.verifiedFactors && mfaStatus.verifiedFactors[0]
          ? mfaStatus.verifiedFactors[0].id
          : mfaStatus.factors[0] && mfaStatus.factors[0].id;
      await abrirModalMfaDesafio(factorId, (verifiedSession) => {
        if (verifiedSession && verifiedSession.access_token) {
          atualizarTokenSessao(verifiedSession.access_token);
        }
        drenarCallbacksMfa_(verifiedSession);
      });
    } else if (!mfaStatus.hasEnrolled) {
      await abrirModalMfaEnroll((verifiedSession) => {
        if (verifiedSession && verifiedSession.access_token) {
          atualizarTokenSessao(verifiedSession.access_token);
        }
        drenarCallbacksMfa_(verifiedSession);
      });
    } else {
      authState.mfaFlowActive = false;
    }
  } catch (e) {
    authState.mfaFlowActive = false;
    authState.mfaPendingCallbacks = [];
    console.warn('[OlymposApp] Falha ao iniciar desafio MFA:', e);
  }
}

export async function handleLoginSubmit(): Promise<void> {
  const userInputEl = (document.getElementById('loginUserInput') || document.getElementById('loginEmail')) as HTMLInputElement | null;
  const passInputEl = (document.getElementById('loginPasswordInput') || document.getElementById('loginSenha')) as HTMLInputElement | null;
  const userInput = userInputEl ? userInputEl.value.trim() : '';
  const passInput = passInputEl ? passInputEl.value.trim() : '';
  const btn = document.getElementById('loginSubmitBtn') as HTMLButtonElement | null;

  if (!userInput || !passInput) {
    showToast('Informe identificador/e-mail e senha de acesso.', true);
    return;
  }

  if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.getLockoutRemainingSeconds === 'function') {
    const lockSec = window.OlymposSessionGuard.getLockoutRemainingSeconds();
    if (lockSec > 0) {
      showToast(`Muitas tentativas inválidas. Aguarde ${lockSec}s antes de tentar novamente.`, true);
      return;
    }
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Validando credenciais...';
  }

  if (window.OlymposSupabase && window.OlymposSupabase.isConfigured()) {
    try {
      const authResult = await window.OlymposSupabase.login(userInput, passInput);
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Acessar Ambiente Olympos';
      }

      if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.resetLoginAttempts === 'function') {
        window.OlymposSessionGuard.resetLoginAttempts();
      }

      const profile = authResult.profile || {};
      if (profile.ativo === false) {
        showToast('Conta de operador suspensa pelo Moderador.', true);
        if (window.OlymposSupabase && typeof window.OlymposSupabase.logout === 'function') {
          try {
            await window.OlymposSupabase.logout();
          } catch {
            // ignore
          }
        }
        return;
      }
      const role = profile.role || 'RH_COMISSAO';
      const ctxLogin =
        window.OlymposRbac && typeof window.OlymposRbac.hidratarContextoLocal === 'function'
          ? window.OlymposRbac.hidratarContextoLocal(profile)
          : null;
      const abas =
        ctxLogin && ctxLogin.paginasPermitidas
          ? ctxLogin.paginasPermitidas
          : RBAC_TAB_PERMISSIONS[role] || RBAC_TAB_PERMISSIONS.RH_COMISSAO;

      async function concluirSessaoLogin(tokenAal: string | null, aalLevel?: string, deviceTrustResult?: any): Promise<void> {
        let finalToken = tokenAal;
        if (!finalToken) {
          try {
            finalToken = await getJwtToken();
          } catch {
            // ignore
          }
        }
        finalToken = finalToken || (authResult.session && authResult.session.access_token) || '';

        const organicRoleLabel = obterLabelPerfilOrganico(role, profile);
        const dtToken = (deviceTrustResult && deviceTrustResult.deviceTrustToken) || '';
        const dtUntilMs =
          deviceTrustResult && deviceTrustResult.trustedUntil ? Date.parse(deviceTrustResult.trustedUntil) : 0;
        authState.currentUserSession = {
          ok: true,
          token: finalToken,
          access_token: finalToken,
          deviceTrustToken: dtToken,
          deviceTrustedUntil: Number.isFinite(dtUntilMs) ? dtUntilMs : 0,
          usuario: authResult.user.email,
          nome: profile.full_name || authResult.user.email,
          department: profile.department || '',
          user: { id: authResult.user.id, email: authResult.user.email },
          profile,
          perfil: { id: role, nome: organicRoleLabel, abasPermitidas: abas }
        };

        if (window.OlymposRbac && typeof window.OlymposRbac.hidratarContextoLocal === 'function') {
          window.OlymposRbac.hidratarContextoLocal(profile);
        }

        try {
          localStorage.removeItem('olympos_session');
          sessionStorage.setItem('olympos_session_rbac', JSON.stringify(authState.currentUserSession));
          sessionStorage.setItem('olympos_rbac_profile_cache', JSON.stringify(profile));
        } catch {
          // ignore
        }
        const lsModal = document.getElementById('loginScreen');
        if (lsModal) closeModal(lsModal);
        aplicarSessaoNaInterface(authState.currentUserSession);

        if (window.OlymposRbac && typeof window.OlymposRbac.carregarContextoAcesso === 'function') {
          window.OlymposRbac.carregarContextoAcesso(true)
            .then((ctxAtualizado: any) => {
              if (authState.currentUserSession && ctxAtualizado && ctxAtualizado.autenticado) {
                authState.currentUserSession.perfil.abasPermitidas = ctxAtualizado.paginasPermitidas;
                authState.currentUserSession.profile = Object.assign({}, authState.currentUserSession.profile || {}, {
                  setor_codigo: ctxAtualizado.setorCodigo,
                  cargo_setor: ctxAtualizado.cargoSetor,
                  ativo: ctxAtualizado.ativo
                });
                aplicarSessaoNaInterface(authState.currentUserSession);
              }
            })
            .catch(() => {});
        }

        if (window.OlymposTermoSigilo && typeof window.OlymposTermoSigilo.verificarEAplicarTermoSigilo === 'function') {
          const aceito = await window.OlymposTermoSigilo.verificarEAplicarTermoSigilo(authState.currentUserSession);
          if (!aceito) return;
        }

        if (window.OlymposSessionGuard) {
          if (typeof window.OlymposSessionGuard.startIdleMonitor === 'function') {
            window.OlymposSessionGuard.startIdleMonitor(role);
          }
          if (typeof window.OlymposSessionGuard.registrarSessaoAtiva === 'function') {
            window.OlymposSessionGuard.registrarSessaoAtiva(authResult.user.id, aalLevel || 'aal1');
          }
        }

        showToast('Bem-vindo(a), ' + (profile.full_name || authResult.user.email) + '!');

        const curPage = window.OlymposRouter.getPaginaAtual();
        const hashRaw = window.location.hash.replace(/^#/, '').trim();
        const qIdx = hashRaw.indexOf('?');
        const hashRoute = qIdx >= 0 ? hashRaw.slice(0, qIdx).trim() : hashRaw;
        const hashQuery = qIdx >= 0 && hashRoute === curPage ? hashRaw.slice(qIdx) : undefined;
        if (curPage === 'visao-geral') {
          if (window.OlymposViews && window.OlymposViews.visaoGeral) {
            window.OlymposViews.visaoGeral.recarregar();
          } else {
            window.OlymposRouter.navegarPara('visao-geral', true);
          }
        } else {
          window.OlymposRouter.navegarPara(curPage, true, hashQuery);
        }
        agendarPreloadInicial_(true);
        acionarOnboardingTour(role);
      }

      const isMfaMandatory =
        typeof window.OlymposSupabase.isRoleMfaMandatory === 'function'
          ? window.OlymposSupabase.isRoleMfaMandatory(role, profile.setor_codigo, profile.cargo_setor)
          : role === 'MODERADOR' || role === 'ADMIN_GABINETE' || role === 'JURIDICO';

      let mfaStatus: any = { supported: false, currentLevel: 'aal1', nextLevel: 'aal1', hasEnrolled: false, factors: [], verifiedFactors: [] };
      if (typeof window.OlymposSupabase.checkMfaStatus === 'function') {
        mfaStatus = await window.OlymposSupabase.checkMfaStatus();
      }

      if (mfaStatus && mfaStatus.supported) {
        const currentAal = mfaStatus.currentAal || mfaStatus.currentLevel;
        if (mfaStatus.hasEnrolled && currentAal !== 'aal2') {
          let dtLogin: any = null;
          if (window.OlymposDeviceTrust && typeof window.OlymposDeviceTrust.tentarValidarAparelhoConfiavel === 'function') {
            const baseJwt = (authResult.session && authResult.session.access_token) || '';
            dtLogin = await window.OlymposDeviceTrust.tentarValidarAparelhoConfiavel(baseJwt, authResult.user.id);
          }
          if (dtLogin && dtLogin.ok && dtLogin.deviceTrustToken) {
            await concluirSessaoLogin(authResult.session && authResult.session.access_token, 'aal1', dtLogin);
            showToast('Aparelho confiável validado (janela curta pós-logout). Ações críticas ainda exigem 2FA.');
            return;
          }
          const factorId =
            mfaStatus.verifiedFactors && mfaStatus.verifiedFactors[0]
              ? mfaStatus.verifiedFactors[0].id
              : mfaStatus.factors[0] && mfaStatus.factors[0].id;
          await abrirModalMfaDesafio(factorId, (verifiedSession) => {
            const aal2Tok = verifiedSession && verifiedSession.access_token ? verifiedSession.access_token : null;
            void concluirSessaoLogin(aal2Tok, 'aal2');
            drenarCallbacksMfa_(verifiedSession);
          });
          return;
        } else if (isMfaMandatory && (!mfaStatus.hasEnrolled || currentAal !== 'aal2')) {
          if (!mfaStatus.hasEnrolled) {
            await abrirModalMfaEnroll((verifiedSession) => {
              const aal2Tok = verifiedSession && verifiedSession.access_token ? verifiedSession.access_token : null;
              void concluirSessaoLogin(aal2Tok, 'aal2');
              drenarCallbacksMfa_(verifiedSession);
            });
            return;
          }
        }
      }

      await concluirSessaoLogin(null, (mfaStatus && (mfaStatus.currentAal || mfaStatus.currentLevel)) || 'aal1');
      return;
    } catch (err) {
      console.warn('[handleLoginSubmit] Falha no Supabase Auth:', redactSensitiveText(err instanceof Error ? err.message : String(err)));
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Acessar Ambiente Olympos';
      }
      if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.recordFailedLoginAttempt === 'function') {
        const att = window.OlymposSessionGuard.recordFailedLoginAttempt();
        if (att.lockSeconds > 0) {
          showToast(`Muitas tentativas inválidas. Login bloqueado temporariamente por ${att.lockSeconds}s.`, true);
          return;
        }
      }
      const msg = err instanceof Error ? err.message : '';
      showToast(msg ? 'Falha na autenticação: ' + msg : 'Credenciais inválidas no Supabase Auth.', true);
      return;
    }
  }

  window.OlymposApi.chamar(
    'auth_login',
    { usuario: userInput, senha: passInput },
    (res: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Acessar Ambiente Olympos';
      }

      if (res && res.ok) {
        if (res.perfil) {
          const resolvedRoleId = obterRoleIdSessao(res);
          if (!res.perfil.id && resolvedRoleId !== 'VISITANTE') {
            res.perfil.id = resolvedRoleId;
          }
          res.perfil.nome = obterLabelPerfilOrganico(resolvedRoleId);
        }
        authState.currentUserSession = res;
        try {
          localStorage.removeItem('olympos_session');
          sessionStorage.setItem('olympos_session_rbac', JSON.stringify(res));
          if (res.perfil) {
            sessionStorage.setItem('olympos_rbac_profile_cache', JSON.stringify(res.perfil));
          }
        } catch {
          // ignore
        }
        const lsModal = document.getElementById('loginScreen');
        if (lsModal) lsModal.classList.add('hidden');
        aplicarSessaoNaInterface(res);
        showToast(res.mensagem || 'Acesso autenticado com sucesso!');

        if (window.OlymposViews && window.OlymposViews.visaoGeral) {
          window.OlymposViews.visaoGeral.recarregar();
        }
        const curLoginPage = window.OlymposRouter.getPaginaAtual();
        const hashRawLogin = window.location.hash.replace(/^#/, '').trim();
        const qIdxLogin = hashRawLogin.indexOf('?');
        const hashRouteLogin = qIdxLogin >= 0 ? hashRawLogin.slice(0, qIdxLogin).trim() : hashRawLogin;
        const hashQueryLogin = qIdxLogin >= 0 && hashRouteLogin === curLoginPage ? hashRawLogin.slice(qIdxLogin) : undefined;
        window.OlymposRouter.navegarPara(curLoginPage, true, hashQueryLogin);
        acionarOnboardingTour(obterRoleIdSessao(res));
      } else {
        showToast((res && res.mensagem) || 'Credenciais inválidas. Configure o Supabase no botão abaixo.', true);
      }
    },
    (err: any) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Acessar Ambiente Olympos';
      }
      showToast('Falha de comunicação ao autenticar: ' + (err && err.message ? err.message : ''), true);
    }
  );
}

export function initSession(): void {
  try {
    localStorage.removeItem('olympos_session');
  } catch {
    // ignore
  }

  try {
    const cachedRbac = sessionStorage.getItem('olympos_session_rbac');
    if (cachedRbac) {
      const sessionObj = JSON.parse(cachedRbac);
      const cachedRole = sessionObj && sessionObj.perfil ? obterRoleIdSessao(sessionObj) : 'VISITANTE';
      if (sessionObj && sessionObj.perfil && cachedRole !== 'VISITANTE') {
        const cachedToken = sessionObj.access_token || sessionObj.token || '';
        const requiresMfa = cachedRole === 'MODERADOR' || cachedRole === 'ADMIN_GABINETE' || cachedRole === 'JURIDICO';
        const dtTrustedUntil = Number(sessionObj.deviceTrustedUntil || 0);
        const hasValidDeviceTrust = Boolean(
          sessionObj.deviceTrustToken && Number.isFinite(dtTrustedUntil) && dtTrustedUntil > Date.now()
        );
        if (hasValidDeviceTrust && window.OlymposDeviceTrust && typeof window.OlymposDeviceTrust.setActiveTrustToken === 'function') {
          window.OlymposDeviceTrust.setActiveTrustToken(sessionObj.deviceTrustToken);
        }
        if (requiresMfa && decodificarAalJwt_(cachedToken) !== 'aal2' && !hasValidDeviceTrust) {
          sessionStorage.removeItem('olympos_session_rbac');
        } else {
          authState.currentUserSession = sessionObj;
          aplicarSessaoNaInterface(authState.currentUserSession);
          if (window.OlymposRbac && typeof window.OlymposRbac.carregarContextoAcesso === 'function') {
            window.OlymposRbac.carregarContextoAcesso(true)
              .then((ctxAtualizado: any) => {
                if (authState.currentUserSession && ctxAtualizado && ctxAtualizado.autenticado) {
                  authState.currentUserSession.perfil.abasPermitidas = ctxAtualizado.paginasPermitidas;
                  authState.currentUserSession.profile = Object.assign({}, authState.currentUserSession.profile || {}, {
                    setor_codigo: ctxAtualizado.setorCodigo,
                    cargo_setor: ctxAtualizado.cargoSetor,
                    ativo: ctxAtualizado.ativo
                  });
                  aplicarSessaoNaInterface(authState.currentUserSession);
                }
              })
              .catch(() => {});
          }
          if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.startIdleMonitor === 'function') {
            window.OlymposSessionGuard.startIdleMonitor(cachedRole);
          }
          acionarOnboardingTour(cachedRole);
          return;
        }
      } else {
        sessionStorage.removeItem('olympos_session_rbac');
        sessionStorage.removeItem('olympos_rbac_profile_cache');
      }
    }
  } catch {
    try {
      sessionStorage.removeItem('olympos_session_rbac');
    } catch {
      // ignore
    }
  }

  authState.currentUserSession = null;
  authState.mfaFlowActive = false;
  authState.mfaPendingCallbacks = [];
  authState.initialPreloadDoneForAuth = false;
  authState.sessionHydrationPending = false;
  if (window.OlymposRbac && typeof window.OlymposRbac.limparContextoAcesso === 'function') {
    window.OlymposRbac.limparContextoAcesso();
  }
  aplicarModoVisitanteNaInterface();
  if (window.OlymposChatBadge && typeof window.OlymposChatBadge.clearOnLogout === 'function') {
    window.OlymposChatBadge.clearOnLogout();
  }

  const initialHash = window.location.hash.replace('#', '').trim();
  const initialHashRoute = initialHash.split('?')[0].trim();
  const isInitialPublicQr =
    (initialHashRoute === 'inventario' && /[?&](?:item|codigo|lote)=/i.test(initialHash)) ||
    (initialHashRoute === 'certificados' && initialHash.indexOf('?') !== -1);

  if (window.OlymposSupabase && typeof window.OlymposSupabase.isConfigured === 'function' && window.OlymposSupabase.isConfigured()) {
    authState.sessionHydrationPending = true;
    window.OlymposSupabase.getSession().then(async (sbSession: any) => {
      if (!sbSession || !sbSession.user || authState.currentUserSession) {
        authState.sessionHydrationPending = false;
        if (!authState.currentUserSession && initialHashRoute && !PUBLIC_PAGES.includes(initialHashRoute) && !isInitialPublicQr) {
          if (window.OlymposRouter && typeof window.OlymposRouter.navegarPara === 'function') {
            window.OlymposRouter.navegarPara('visao-geral', true);
          } else {
            window.location.hash = '#visao-geral';
          }
          solicitarLogin();
        } else if (!authState.currentUserSession) {
          acionarOnboardingTour('VISITANTE');
        }
        return;
      }
      try {
        const client = window.OlymposSupabase.getClient();
        let profData: any = null;
        const resProf = await client
          .from('profiles')
          .select('id, email, full_name, role, department, setor_codigo, cargo_setor, ativo, termo_sigilo_aceito_em, termo_sigilo_versao, onboarding_version_seen')
          .eq('id', sbSession.user.id)
          .maybeSingle();
        if (resProf && !resProf.error && resProf.data) {
          profData = resProf.data;
        } else {
          const resLegacy = await client
            .from('profiles')
            .select('id, email, full_name, role, department, termo_sigilo_aceito_em, termo_sigilo_versao, onboarding_version_seen')
            .eq('id', sbSession.user.id)
            .maybeSingle();
          profData = resLegacy ? resLegacy.data : null;
        }
        const profile = profData || {
          id: sbSession.user.id,
          email: sbSession.user.email,
          full_name: sbSession.user.email,
          role: (sbSession.user.app_metadata && sbSession.user.app_metadata.role) || 'PEDAGOGICO_EVENTOS'
        };
        if (profile.ativo === false) {
          authState.sessionHydrationPending = false;
          showToast('Conta de operador suspensa pelo Moderador.', true);
          await fazerLogout();
          return;
        }
        const role = profile.role || 'PEDAGOGICO_EVENTOS';
        const ctxRbacInit =
          window.OlymposRbac && typeof window.OlymposRbac.hidratarContextoLocal === 'function'
            ? window.OlymposRbac.hidratarContextoLocal(profile)
            : null;
        const abas =
          ctxRbacInit && ctxRbacInit.paginasPermitidas
            ? ctxRbacInit.paginasPermitidas
            : RBAC_TAB_PERMISSIONS[role] || RBAC_TAB_PERMISSIONS.PEDAGOGICO_EVENTOS;

        const finishHydration = (finalAccessToken: string | null, deviceTrustResult?: any) => {
          authState.sessionHydrationPending = false;
          const tok = finalAccessToken || sbSession.access_token;
          const dtToken = (deviceTrustResult && deviceTrustResult.deviceTrustToken) || '';
          const dtUntilMs =
            deviceTrustResult && deviceTrustResult.trustedUntil ? Date.parse(deviceTrustResult.trustedUntil) : 0;
          authState.currentUserSession = {
            ok: true,
            token: tok,
            access_token: tok,
            deviceTrustToken: dtToken,
            deviceTrustedUntil: Number.isFinite(dtUntilMs) ? dtUntilMs : 0,
            usuario: sbSession.user.email,
            nome: profile.full_name || sbSession.user.email,
            department: profile.department || '',
            user: { id: sbSession.user.id, email: sbSession.user.email },
            profile,
            perfil: { id: role, nome: obterLabelPerfilOrganico(role, profile), abasPermitidas: abas }
          };
          if (window.OlymposRbac && typeof window.OlymposRbac.hidratarContextoLocal === 'function') {
            window.OlymposRbac.hidratarContextoLocal(profile);
          }
          try {
            sessionStorage.setItem('olympos_session_rbac', JSON.stringify(authState.currentUserSession));
            sessionStorage.setItem('olympos_rbac_profile_cache', JSON.stringify(profile));
          } catch {
            // ignore
          }
          aplicarSessaoNaInterface(authState.currentUserSession);
          const loginModal = document.getElementById('loginScreen');
          if (loginModal) closeModal(loginModal);
          if (window.OlymposRbac && typeof window.OlymposRbac.carregarContextoAcesso === 'function') {
            window.OlymposRbac.carregarContextoAcesso(true)
              .then((ctxAtualizado: any) => {
                if (authState.currentUserSession && ctxAtualizado && ctxAtualizado.autenticado) {
                  authState.currentUserSession.perfil.abasPermitidas = ctxAtualizado.paginasPermitidas;
                  authState.currentUserSession.profile = Object.assign({}, authState.currentUserSession.profile || {}, {
                    setor_codigo: ctxAtualizado.setorCodigo,
                    cargo_setor: ctxAtualizado.cargoSetor,
                    ativo: ctxAtualizado.ativo
                  });
                  aplicarSessaoNaInterface(authState.currentUserSession);
                }
              })
              .catch(() => {});
          }
          if (window.OlymposSessionGuard && typeof window.OlymposSessionGuard.startIdleMonitor === 'function') {
            window.OlymposSessionGuard.startIdleMonitor(role);
          }
          if (window.OlymposRouter) {
            const targetPage = initialHash || window.OlymposRouter.getPaginaAtual();
            const parsedTarget = String(targetPage || '').split('?');
            const targetRoute = parsedTarget[0].trim();
            const targetQuery = parsedTarget.length > 1 ? '?' + parsedTarget.slice(1).join('?') : undefined;
            if (targetRoute === 'visao-geral' && window.OlymposViews && window.OlymposViews.visaoGeral) {
              window.OlymposViews.visaoGeral.recarregar();
            } else {
              window.OlymposRouter.navegarPara(targetRoute, true, targetQuery);
            }
          }
          agendarPreloadInicial_(true);
          acionarOnboardingTour(role);
        };

        const isMfaMandatory =
          typeof window.OlymposSupabase.isRoleMfaMandatory === 'function'
            ? window.OlymposSupabase.isRoleMfaMandatory(role, profile.setor_codigo, profile.cargo_setor)
            : role === 'MODERADOR' || role === 'ADMIN_GABINETE' || role === 'JURIDICO';

        if (isMfaMandatory && decodificarAalJwt_(sbSession.access_token) !== 'aal2' && typeof window.OlymposSupabase.checkMfaStatus === 'function') {
          let dtHydration: any = null;
          if (window.OlymposDeviceTrust && typeof window.OlymposDeviceTrust.tentarValidarAparelhoConfiavel === 'function') {
            dtHydration = await window.OlymposDeviceTrust.tentarValidarAparelhoConfiavel(sbSession.access_token, sbSession.user.id);
          }
          if (dtHydration && dtHydration.ok && dtHydration.deviceTrustToken) {
            finishHydration(sbSession.access_token, dtHydration);
            return;
          }
          const mfaSt = await window.OlymposSupabase.checkMfaStatus();
          const curAal = mfaSt && (mfaSt.currentAal || mfaSt.currentLevel);
          if (mfaSt && mfaSt.supported && curAal !== 'aal2') {
            authState.sessionHydrationPending = false;
            await solicitarMfaObrigatorio((verifiedSess) => {
              const tok = (verifiedSess && verifiedSess.access_token) || null;
              finishHydration(tok);
            });
            return;
          }
          const freshTok = (await getJwtToken()) || sbSession.access_token;
          finishHydration(freshTok);
          return;
        }

        finishHydration(sbSession.access_token);
      } catch (eHydrate) {
        authState.sessionHydrationPending = false;
        console.warn('[OlymposApp] Falha silenciosa ao hidratar sessão Supabase:', eHydrate);
        if (!authState.currentUserSession && initialHashRoute && !PUBLIC_PAGES.includes(initialHashRoute) && !isInitialPublicQr) {
          if (window.OlymposRouter && typeof window.OlymposRouter.navegarPara === 'function') {
            window.OlymposRouter.navegarPara('visao-geral', true);
          } else {
            window.location.hash = '#visao-geral';
          }
          solicitarLogin();
        }
      }
    });
    return;
  }

  if (initialHashRoute && !PUBLIC_PAGES.includes(initialHashRoute) && !isInitialPublicQr) {
    window.location.hash = '#visao-geral';
    solicitarLogin();
  } else {
    acionarOnboardingTour('VISITANTE');
  }
}

export const OlymposAuthBootstrap = {
  PUBLIC_PAGES: Object.freeze([...PUBLIC_PAGES]),
  RBAC_TAB_PERMISSIONS: Object.freeze(RBAC_TAB_PERMISSIONS),
  ROLE_LABELS: Object.freeze(ROLE_LABELS),
  initSession,
  isHydratingSession,
  solicitarLogin,
  fecharModalLogin,
  handleLoginSubmit,
  fazerLogout,
  solicitarMfaObrigatorio,
  atualizarTokenSessao,
  getSession,
  getSessaoAtual,
  obterLabelPerfilOrganico,
  obterRoleIdSessao,
  isModerador,
  podeEditarMapa,
  podeEditarMemorias,
  podeAcessarPagina,
  getPermitidasSessao,
  normalizarPermissoesRbac,
  aplicarModoVisitanteNaInterface,
  aplicarSessaoNaInterface,
  aplicarControleAcessoModularEDrive,
  decodificarAalJwt_
};

if (typeof window !== 'undefined') {
  defineImmutableGlobal('OlymposAuthBootstrap', OlymposAuthBootstrap);
}
