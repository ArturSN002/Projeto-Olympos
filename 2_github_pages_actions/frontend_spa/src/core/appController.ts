/**
 * Hub Olympos V5.9 — Controlador Central da Aplicação Modular (OlymposApp)
 */
import { defineImmutableGlobal } from './consoleSecurity';
import {
  abrirJanelaGeminiCompanion,
  alternarTema,
  atualizarStatusConexao,
  copiarKpi,
  copiarTexto,
  definirTema,
  escapeHtml,
  fecharDropdowns,
  hydrateVectorIcons,
  initTheme,
  renderSkeletonTable,
  renderizarItensLinksGerados,
  resetMobileApp,
  showToast,
  verificarStatusConexaoInicial
} from './navigationShell';
import {
  PUBLIC_PAGES,
  RBAC_TAB_PERMISSIONS,
  ROLE_LABELS,
  agendarPreloadInicial_,
  aplicarControleAcessoModularEDrive,
  aplicarModoVisitanteNaInterface,
  aplicarSessaoNaInterface,
  authState,
  fazerLogout,
  fecharModalLogin,
  getPermitidasSessao,
  getSessaoAtual,
  getSession,
  handleLoginSubmit,
  initSession,
  isModerador,
  obterLabelPerfilOrganico,
  obterRoleIdSessao,
  podeAcessarPagina,
  podeEditarMapa,
  podeEditarMemorias,
  solicitarLogin,
  solicitarMfaObrigatorio,
  atualizarTokenSessao
} from './authBootstrap';
import {
  abrirModalContadores,
  abrirModalMemoria,
  abrirModalNovoUsuario,
  abrirModalPerfilUsuario,
  atualizarPerfilProprio,
  carregarConfiguracaoBoletimEmails,
  fecharModalNovoUsuario,
  fecharModalPerfilUsuario,
  gerarSenhaParaFormularioNovoUsuario,
  handleNovoUsuarioSubmit,
  handleSalvarPerfilProprio,
  limparPendenciasMemoriaModal,
  recarregarMemoriaModalAoVivo,
  salvarBoletimEmails,
  salvarContadoresMd,
  salvarMemoriaMd,
  testarEnvioBoletim,
  toggleVisibilidadeSenhaNovoUsuario
} from './userDirectoryModal';

function bindOnce(el: Element | null, evt: string, fn: EventListenerOrEventListenerObject): void {
  if (!el) return;
  const tagged = el as unknown as Record<string, boolean>;
  const key = '_bound_' + evt;
  if (tagged[key]) return;
  tagged[key] = true;
  el.addEventListener(evt, fn);
}

export function bindDynamicControls(): void {
  document.querySelectorAll('[data-nav-target]').forEach((el) => {
    if (el.tagName !== 'A' && el.tagName !== 'BUTTON') {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'link');
    }
    bindOnce(el, 'click', () => {
      const target = el.getAttribute('data-nav-target');
      document.body.classList.remove('nav-drawer-open');
      if (target) window.OlymposRouter.navegarPara(target);
    });
    if (el.tagName !== 'A' && el.tagName !== 'BUTTON') {
      bindOnce(el, 'keydown', (evt: Event) => {
        const e = evt as KeyboardEvent;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const target = el.getAttribute('data-nav-target');
          document.body.classList.remove('nav-drawer-open');
          if (target) window.OlymposRouter.navegarPara(target);
        }
      });
    }
  });

  bindOnce(document.getElementById('btnModoKiosk'), 'click', () => {
    if (window.OlymposRouter && typeof window.OlymposRouter.navegarPara === 'function') {
      window.OlymposRouter.navegarPara('kiosk');
    }
  });

  bindOnce(document.getElementById('closeUserProfileModalBtn'), 'click', fecharModalPerfilUsuario);

  const userProfileBackdrop = document.getElementById('userProfileModal');
  bindOnce(userProfileBackdrop, 'click', (evt: Event) => {
    if (evt.target === userProfileBackdrop) fecharModalPerfilUsuario();
  });

  bindOnce(document.getElementById('formUserProfile'), 'submit', (evt: Event) => {
    void handleSalvarPerfilProprio(evt);
  });

  bindOnce(document.getElementById('btnLogoutFromProfileModal'), 'click', () => {
    fecharModalPerfilUsuario();
    void fazerLogout();
  });

  bindOnce(document.getElementById('closeModalBtn'), 'click', () => {
    document.getElementById('memoriaModal')?.classList.add('hidden');
  });

  bindOnce(document.getElementById('closeContadoresModalBtn'), 'click', () => {
    document.getElementById('contadoresModal')?.classList.add('hidden');
  });

  bindOnce(document.getElementById('saveContadoresMdBtn'), 'click', salvarContadoresMd);
  bindOnce(document.getElementById('saveMemoriaBtn'), 'click', salvarMemoriaMd);
  bindOnce(document.getElementById('reloadMemoriaBtn'), 'click', () => recarregarMemoriaModalAoVivo(false));
  bindOnce(document.getElementById('clearMemoriaBtn'), 'click', () => {
    void limparPendenciasMemoriaModal();
  });

  bindOnce(document.getElementById('btnAbrirModalNovoUsuario'), 'click', () => {
    void abrirModalNovoUsuario();
  });
  bindOnce(document.getElementById('closeModalNovoUsuarioBtn'), 'click', fecharModalNovoUsuario);
  bindOnce(document.getElementById('btnCancelarNovoUsuario'), 'click', fecharModalNovoUsuario);
  bindOnce(document.getElementById('btnGerarSenhaNovoUsuario'), 'click', gerarSenhaParaFormularioNovoUsuario);
  bindOnce(document.getElementById('btnToggleVisibilidadeSenha'), 'click', toggleVisibilidadeSenhaNovoUsuario);

  bindOnce(document.getElementById('formNovoUsuario'), 'submit', (evt: Event) => {
    evt.preventDefault();
    void handleNovoUsuarioSubmit(evt);
  });

  bindOnce(document.getElementById('configSalvarBoletimEmailBtn'), 'click', () => {
    const inCfg = document.getElementById('configBoletimEmailInput') as HTMLInputElement | null;
    salvarBoletimEmails(inCfg ? inCfg.value : '');
  });
  bindOnce(document.getElementById('configTestarBoletimEmailBtn'), 'click', testarEnvioBoletim);
  bindOnce(document.getElementById('diarioSalvarBoletimEmailBtn'), 'click', () => {
    const inDiario = document.getElementById('diarioBoletimEmailInput') as HTMLInputElement | null;
    salvarBoletimEmails(inDiario ? inDiario.value : '');
  });

  if (document.getElementById('configBoletimEmailInput') || document.getElementById('diarioBoletimEmailInput')) {
    carregarConfiguracaoBoletimEmails();
  }

  bindOnce(document.getElementById('themeToggleBtn'), 'click', alternarTema);
  bindOnce(document.getElementById('btnAbrirMapaAtalhosConfig'), 'click', () => {
    if (window.OlymposShortcuts && typeof window.OlymposShortcuts.openHelpModal === 'function') {
      window.OlymposShortcuts.openHelpModal();
    }
  });
}

function bindGlobalElements(): void {
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', (e: Event) => {
      e.preventDefault();
      void handleLoginSubmit();
    });
  }

  const brandHome = document.getElementById('brandHomeLink');
  if (brandHome) {
    brandHome.addEventListener('click', () => {
      window.OlymposRouter.navegarPara('visao-geral');
    });
  }

  const btnGemini = document.getElementById('topGeminiBtn');
  if (btnGemini) {
    btnGemini.addEventListener('click', () => {
      fecharDropdowns();
      abrirJanelaGeminiCompanion();
    });
  }

  const dropdownWorkspaceMenu = document.getElementById('dropdownWorkspaceMenu');
  if (dropdownWorkspaceMenu) {
    dropdownWorkspaceMenu.querySelectorAll('a.dropdown-item').forEach((link) => {
      link.addEventListener('click', fecharDropdowns);
    });
  }

  const btnUser = document.getElementById('userSessionBtn');
  if (btnUser) {
    btnUser.addEventListener('click', () => {
      if (!authState.currentUserSession || !authState.currentUserSession.perfil) {
        solicitarLogin();
      } else {
        void abrirModalPerfilUsuario();
      }
    });
  }

  document.getElementById('closeLoginModalBtn')?.addEventListener('click', () => fecharModalLogin());
  document.getElementById('closeLoginScreenXBtn')?.addEventListener('click', () => fecharModalLogin());

  const loginModalBackdrop = document.getElementById('loginScreen');
  if (loginModalBackdrop) {
    loginModalBackdrop.addEventListener('click', (e: MouseEvent) => {
      if (e.target === loginModalBackdrop) fecharModalLogin();
    });
  }

  document.getElementById('mobileMenuToggleBtn')?.addEventListener('click', () => {
    document.body.classList.toggle('nav-drawer-open');
  });

  document.getElementById('sidebarBackdrop')?.addEventListener('click', () => {
    document.body.classList.remove('nav-drawer-open');
  });

  document.querySelectorAll('.drawer-close-btn').forEach((btn) => {
    btn.addEventListener('click', () => document.body.classList.remove('nav-drawer-open'));
  });

  document.querySelectorAll('.mobile-nav-inner .nav-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (link.classList.contains('nav-dropdown-trigger') || !link.getAttribute('data-page')) return;
      document.body.classList.remove('nav-drawer-open');
    });
  });

  const btnMobileReset = document.getElementById('mobileResetSiteBtn');
  if (btnMobileReset) {
    btnMobileReset.addEventListener('click', async (e: Event) => {
      e.preventDefault();
      const msgReset =
        'Esta ação irá:\n' +
        '1. Limpar todo o cache offline do aplicativo;\n' +
        '2. Desregistrar versões anteriores em segundo plano;\n' +
        '3. Baixar a versão mais recente do portal;\n' +
        '4. Recarregar o sistema limpo.\n\nDeseja continuar?';
      const conf =
        window.OlymposDialog && typeof window.OlymposDialog.confirmarAcao === 'function'
          ? await window.OlymposDialog.confirmarAcao({
              title: 'Reiniciar Aplicativo Móvel',
              message: msgReset,
              confirmLabel: 'Resetar aplicativo',
              danger: true
            })
          : false;
      if (conf) {
        void resetMobileApp();
      }
    });
  }

  document.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', (e: Event) => {
      const page = link.getAttribute('data-page');
      if (!page) return;
      e.preventDefault();
      document.body.classList.remove('nav-drawer-open');
      fecharDropdowns();
      window.OlymposRouter.navegarPara(page);
    });
  });

  const getVisibleDropdownItems = (menu: Element | null): HTMLElement[] => {
    if (!menu) return [];
    return Array.from(menu.querySelectorAll('.dropdown-item')).filter((item) => {
      const el = item as HTMLElement;
      return !el.classList.contains('hidden') && el.offsetParent !== null;
    }) as HTMLElement[];
  };

  document.querySelectorAll('.nav-dropdown-trigger').forEach((trigger) => {
    trigger.addEventListener('click', (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      const parent = trigger.closest('.nav-dropdown');
      if (!parent) return;
      const isOpen = parent.classList.contains('open');
      fecharDropdowns();
      if (!isOpen) {
        parent.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        const menuEl = parent.querySelector('.dropdown-menu') as HTMLElement | null;
        if (menuEl) {
          void import('./floatingOverlay')
            .then((m) => m.attachFloatingDropdown(trigger as HTMLElement, menuEl))
            .catch(() => {});
        }
      }
    });

    trigger.addEventListener('keydown', (evt: Event) => {
      const e = evt as KeyboardEvent;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const parent = trigger.closest('.nav-dropdown');
      const menu = parent ? parent.querySelector('.dropdown-menu') : null;
      const items = getVisibleDropdownItems(menu);
      if (!parent || items.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      fecharDropdowns();
      parent.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      if (menu) {
        void import('./floatingOverlay')
          .then((m) => m.attachFloatingDropdown(trigger as HTMLElement, menu as HTMLElement))
          .catch(() => {});
      }
      const targetItem = e.key === 'ArrowUp' ? items[items.length - 1] : items[0];
      targetItem?.focus?.();
    });
  });

  document.querySelectorAll('.dropdown-menu').forEach((menu) => {
    menu.addEventListener('keydown', (evt: Event) => {
      const e = evt as KeyboardEvent;
      const items = getVisibleDropdownItems(menu);
      if (items.length === 0) return;
      const currentIdx = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(currentIdx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(currentIdx - 1 + items.length) % items.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        const parent = menu.closest('.nav-dropdown');
        const trigger = parent ? (parent.querySelector('.nav-dropdown-trigger') as HTMLElement | null) : null;
        fecharDropdowns();
        trigger?.focus?.();
      }
    });
  });

  const globalToastEl = document.getElementById('globalToast') as (HTMLElement & { _boundClose?: boolean; _timer?: ReturnType<typeof setTimeout> }) | null;
  if (globalToastEl && !globalToastEl._boundClose) {
    globalToastEl._boundClose = true;
    globalToastEl.setAttribute('title', 'Clique para fechar');
    globalToastEl.addEventListener('click', () => {
      globalToastEl.classList.add('hidden');
      if (document.body) document.body.classList.remove('has-active-toast');
      if (globalToastEl._timer) clearTimeout(globalToastEl._timer);
    });
  }

  if (typeof document !== 'undefined' && document.body && !document.getElementById('btnBackToTop')) {
    const btnTop = document.createElement('button');
    btnTop.type = 'button';
    btnTop.id = 'btnBackToTop';
    btnTop.className = 'back-to-top-fab hidden';
    btnTop.setAttribute('aria-label', 'Voltar ao topo da página');
    btnTop.setAttribute('title', 'Voltar ao topo');
    btnTop.innerHTML =
      window.OlymposIcons && typeof window.OlymposIcons.ui === 'function' ? window.OlymposIcons.ui('arrowUp') || '↑' : '↑';
    btnTop.addEventListener('click', () => {
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
    document.body.appendChild(btnTop);

    const syncBackToTop = () => {
      btnTop.classList.toggle('hidden', window.scrollY <= 460);
    };
    window.addEventListener('scroll', syncBackToTop, { passive: true });
    syncBackToTop();
  }

  document.addEventListener('click', (e: MouseEvent) => {
    const tgt = e.target as Element | null;
    if (!tgt || typeof tgt.closest !== 'function' || !tgt.closest('.nav-dropdown')) {
      fecharDropdowns();
    }
  });

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      document.body.classList.remove('nav-drawer-open');
      fecharDropdowns();
      const modalLogin = document.getElementById('loginScreen');
      if (modalLogin && !modalLogin.classList.contains('hidden')) {
        fecharModalLogin();
      }
      const modalPerfil = document.getElementById('userProfileModal');
      if (modalPerfil && !modalPerfil.classList.contains('hidden')) {
        fecharModalPerfilUsuario();
      }
    }
  });

  window.addEventListener('hashchange', fecharModalPerfilUsuario);

  const inTopSearch = document.getElementById('topQuickSearchInput') as HTMLInputElement | null;
  const btnTopSearch = document.getElementById('topQuickSearchBtn');
  if (btnTopSearch && inTopSearch) {
    const exec = () => {
      const val = inTopSearch.value.trim();
      if (val) {
        window.OlymposRouter.navegarPara('busca');
        if (window.OlymposViews && window.OlymposViews.busca) {
          window.OlymposViews.busca.dispararComTermo(val);
        }
      }
    };
    btnTopSearch.addEventListener('click', exec);
    inTopSearch.addEventListener('keypress', (e: KeyboardEvent) => {
      if (e.key === 'Enter') exec();
    });
  }

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === '/' && inTopSearch) {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        inTopSearch.focus();
      }
    }
  });

  const closeDrawer = () => document.body?.classList.remove('nav-drawer-open');
  const sidebarBackdropEl = document.getElementById('sidebarBackdrop') as (HTMLElement & { _boundClose?: boolean }) | null;
  if (sidebarBackdropEl && !sidebarBackdropEl._boundClose) {
    sidebarBackdropEl._boundClose = true;
    sidebarBackdropEl.addEventListener('click', closeDrawer);
  }
  const drawerCloseBtnEl = document.querySelector('#mobileSidebar .drawer-close-btn') as (HTMLElement & { _boundClose?: boolean }) | null;
  if (drawerCloseBtnEl && !drawerCloseBtnEl._boundClose) {
    drawerCloseBtnEl._boundClose = true;
    drawerCloseBtnEl.addEventListener('click', closeDrawer);
  }
  const mobileResetBtnEl = document.getElementById('mobileResetSiteBtn') as (HTMLElement & { _boundReset?: boolean }) | null;
  if (mobileResetBtnEl && !mobileResetBtnEl._boundReset) {
    mobileResetBtnEl._boundReset = true;
    mobileResetBtnEl.addEventListener('click', () => {
      void resetMobileApp();
    });
  }

  bindDynamicControls();
}

export function bootOlymposApp(): void {
  hydrateVectorIcons();
  initTheme();
  initSession();
  bindGlobalElements();
  if (window.OlymposRouter && typeof window.OlymposRouter.init === 'function') {
    window.OlymposRouter.init();
    if (document.body && typeof window.OlymposRouter.getPaginaAtual === 'function') {
      document.body.setAttribute('data-active-page', window.OlymposRouter.getPaginaAtual());
    }
  }
  verificarStatusConexaoInicial();
  agendarPreloadInicial_(Boolean(authState.currentUserSession && !authState.mfaFlowActive));
}

export const OlymposApp = {
  showToast,
  copiarTexto,
  copiarKpi,
  renderizarItensLinksGerados,
  abrirModalContadores,
  abrirModalMemoria,
  abrirModalNovoUsuario,
  fecharModalNovoUsuario,
  solicitarLogin,
  handleLoginSubmit,
  fazerLogout,
  definirTema,
  alternarTema,
  atualizarStatusConexao,
  getSession,
  getSessaoAtual,
  atualizarTokenSessao,
  abrirJanelaGeminiCompanion,
  renderSkeletonTable,
  carregarConfiguracaoBoletimEmails,
  salvarBoletimEmails,
  testarEnvioBoletim,
  fecharDropdowns,
  resetMobileApp,
  escapeHtml,
  hydrateVectorIcons,
  bindDynamicControls,
  solicitarMfaObrigatorio,
  PUBLIC_PAGES,
  RBAC_TAB_PERMISSIONS,
  ROLE_LABELS,
  obterLabelPerfilOrganico,
  obterRoleIdSessao,
  isModerador,
  podeEditarMapa,
  podeEditarMemorias,
  atualizarPerfilProprio,
  abrirModalPerfilUsuario,
  fecharModalPerfilUsuario,
  aplicarModoVisitanteNaInterface,
  aplicarSessaoNaInterface,
  aplicarControleAcessoModularEDrive,
  fecharModalLogin,
  podeAcessarPagina,
  getPermitidasSessao,
  boot: bootOlymposApp
};

if (typeof window !== 'undefined') {
  defineImmutableGlobal('OlymposApp', OlymposApp);
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        OlymposApp.boot();
      });
    } else {
      OlymposApp.boot();
    }
  }
}

export default OlymposApp;
