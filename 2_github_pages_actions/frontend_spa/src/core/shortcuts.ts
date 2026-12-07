/**
 * Onda 1 (Sprint 1.4 — Item 1.4): Atalhos de Teclado, Regiões aria-live e Modo Alto Contraste (WCAG 2.2 AA).
 */

import { syncMetaColorScheme } from './navigationShell';
import { attachDialogLightDismissFallback } from './dialogService';

const HIGH_CONTRAST_STORAGE_KEY = 'olympos_high_contrast';
const DENSITY_STORAGE_KEY = 'olympos_density';

const ALT_ROUTE_MAP: Record<string, string> = {
  '0': 'oraculo',
  '1': 'visao-geral',
  '2': 'oficios',
  '3': 'portarias',
  '4': 'certificados',
  '5': 'diario-oficial',
  '6': 'papiro-cadmo',
  '7': 'servidores',
  '8': 'chamados',
  '9': 'configuracoes'
};

let initialized = false;
let politeClearTimer: ReturnType<typeof setTimeout> | null = null;

export function anunciarLeitorTela(mensagem: string, assertive = false): void {
  if (typeof document === 'undefined' || !mensagem) return;
  const el = document.getElementById(assertive ? 'srLiveAssertive' : 'srLivePolite');
  if (!el) return;

  if (politeClearTimer) clearTimeout(politeClearTimer);
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = String(mensagem);
  });
  politeClearTimer = setTimeout(() => {
    if (el.textContent === mensagem) el.textContent = '';
  }, 5000);
}

export function isHighContrastEnabled(): boolean {
  try {
    return localStorage.getItem(HIGH_CONTRAST_STORAGE_KEY) === '1';
  } catch {
    return document.documentElement.getAttribute('data-contrast') === 'high';
  }
}

function sincronizarControlesAltoContraste(ativo: boolean): void {
  const btnHeader = document.getElementById('btnAltoContrasteHeader');
  if (btnHeader) {
    btnHeader.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    btnHeader.classList.toggle('is-active', ativo);
  }
  const chkConfig = document.getElementById('configAltoContrasteToggle') as HTMLInputElement | null;
  if (chkConfig) {
    chkConfig.checked = ativo;
    chkConfig.setAttribute('aria-checked', ativo ? 'true' : 'false');
  }
}

export function isCompactDensityEnabled(): boolean {
  try {
    return localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact';
  } catch {
    return document.documentElement.getAttribute('data-density') === 'compact';
  }
}

function sincronizarControleDensidade(compacto: boolean): void {
  const chkDensidade = document.getElementById('configDensidadeCompactaToggle') as HTMLInputElement | null;
  if (chkDensidade) {
    chkDensidade.checked = compacto;
    chkDensidade.setAttribute('aria-checked', compacto ? 'true' : 'false');
  }
}

export function setCompactDensity(enabled: boolean, announce = true): void {
  if (enabled) {
    document.documentElement.setAttribute('data-density', 'compact');
  } else {
    document.documentElement.removeAttribute('data-density');
  }
  try {
    localStorage.setItem(DENSITY_STORAGE_KEY, enabled ? 'compact' : 'comfortable');
  } catch {
    // ignore storage fallback
  }
  sincronizarControleDensidade(enabled);
  if (announce) {
    anunciarLeitorTela(enabled ? 'Densidade compacta ativada.' : 'Densidade confortável ativada.');
  }
}

export function toggleCompactDensity(): boolean {
  const next = !isCompactDensityEnabled();
  setCompactDensity(next, true);
  return next;
}

export function setHighContrast(enabled: boolean, announce = true): void {
  if (enabled) {
    document.documentElement.setAttribute('data-contrast', 'high');
  } else {
    document.documentElement.removeAttribute('data-contrast');
  }
  syncMetaColorScheme();
  try {
    localStorage.setItem(HIGH_CONTRAST_STORAGE_KEY, enabled ? '1' : '0');
  } catch {}

  sincronizarControlesAltoContraste(enabled);
  if (announce) {
    anunciarLeitorTela(enabled ? 'Modo alto contraste ativado.' : 'Modo alto contraste desativado.');
  }
}

export function toggleHighContrast(): boolean {
  const next = !isHighContrastEnabled();
  setHighContrast(next, true);
  return next;
}

export function openHelpModal(): void {
  let modal = document.getElementById('modalAtalhosTeclado') as HTMLDialogElement | null;
  if (!modal) {
    const root = document.getElementById('modal-root') || document.body;
    modal = document.createElement('dialog') as HTMLDialogElement;
    modal.id = 'modalAtalhosTeclado';
    modal.className = 'olympos-native-dialog olympos-help-dialog';
    modal.setAttribute('closedby', 'any');
    modal.setAttribute('aria-labelledby', 'modalAtalhosTitulo');

    modal.innerHTML =
      '<div class="modal-card">' +
        '<div class="modal-header">' +
          '<div class="modal-title-wrap">' +
            '<span class="section-eyebrow" style="font-size: 10px;">ACESSIBILIDADE WCAG 2.2 AA</span>' +
            '<h3 id="modalAtalhosTitulo" style="margin: 2px 0 0; font-size: 1.2rem;">Mapa de Atalhos de Teclado</h3>' +
          '</div>' +
          '<button type="button" id="btnFecharModalAtalhos" class="icon-capsule-btn" aria-label="Fechar mapa de atalhos" autofocus>✕</button>' +
        '</div>' +
        '<div class="modal-body" style="padding: 18px 22px;">' +
          '<table class="clean-table" style="font-size: 13px;">' +
            '<thead><tr><th>Atalho</th><th>Ação no Sistema</th></tr></thead>' +
            '<tbody>' +
              '<tr><td><code>Ctrl + K</code> / <code>Cmd + K</code></td><td>Paleta rápida de navegação e comandos</td></tr>' +
              '<tr><td><code>Ctrl + Enter</code> / <code>Cmd + Enter</code></td><td>Enviar formulário ou ação principal ativa</td></tr>' +
              '<tr><td><code>/</code></td><td>Focar pesquisa ativa ou abrir o Oráculo Semântico</td></tr>' +
              '<tr><td><code>Alt + 0</code> / <code>Alt + 1</code></td><td>Oráculo Vetorial / Visão Geral</td></tr>' +
              '<tr><td><code>Alt + 2</code> / <code>Alt + 3</code></td><td>Ofícios / Portarias e Acervo 2026</td></tr>' +
              '<tr><td><code>Alt + 4</code> / <code>Alt + 5</code></td><td>Certificados / Diário Oficial FEMURN</td></tr>' +
              '<tr><td><code>Alt + 6</code> / <code>Alt + 7</code></td><td>Permutas / Consulta de Servidores</td></tr>' +
              '<tr><td><code>Alt + 8</code> / <code>Alt + 9</code></td><td>Pendências / Configurações &amp; Segurança</td></tr>' +
              '<tr><td><code>?</code></td><td>Abrir este mapa de atalhos</td></tr>' +
              '<tr><td><code>Esc</code></td><td>Fechar modal ou central de notificações ativa</td></tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    root.appendChild(modal);
    const closeHelp = () => {
      if (window.OlymposModalManager && typeof window.OlymposModalManager.closeModal === 'function') {
        window.OlymposModalManager.closeModal(modal!);
      } else if (modal && typeof modal.close === 'function') {
        try {
          modal.close();
        } catch {
          modal.removeAttribute('open');
        }
      } else if (modal) {
        modal.removeAttribute('open');
      }
    };
    attachDialogLightDismissFallback(modal, closeHelp);
    document.getElementById('btnFecharModalAtalhos')?.addEventListener('click', closeHelp);
  }

  if (window.OlymposModalManager && typeof window.OlymposModalManager.openModal === 'function') {
    window.OlymposModalManager.openModal(modal);
  } else if (typeof modal.showModal === 'function') {
    try {
      modal.showModal();
    } catch {
      modal.setAttribute('open', '');
    }
  } else {
    modal.setAttribute('open', '');
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable || el.closest?.('[contenteditable="true"]')) return true;
  return false;
}

function focarCampoBusca(): void {
  const visibleSearch = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="search"]')).find(
    (inp) => !inp.closest('.hidden') && !inp.disabled && inp.offsetParent !== null
  );
  if (visibleSearch) {
    visibleSearch.focus();
    visibleSearch.select?.();
    anunciarLeitorTela('Campo de pesquisa focado.');
    return;
  }

  const podeBusca = window.OlymposApp?.podeAcessarPagina?.('oraculo') !== false;
  const destino = podeBusca ? 'oraculo' : 'servidores';
  window.OlymposRouter?.navegarPara?.(destino);
  setTimeout(() => {
    const targetInput = (document.getElementById('oraculoQueryInput') ||
      document.getElementById('pageBuscaInput') ||
      document.getElementById('servidoresSearchInput')) as HTMLInputElement | null;
    targetInput?.focus?.();
  }, 180);
}

function dispararEnvioRapido(ev: KeyboardEvent, activeModal: HTMLElement | null): boolean {
  const modalId = activeModal?.id || '';
  if (
    modalId === 'olymposCommandPaletteModal' ||
    modalId === 'modalAtalhosTeclado' ||
    modalId === 'olymposDialogModal'
  ) {
    return false;
  }

  const targetEl = ev.target instanceof HTMLElement ? ev.target : null;
  const form =
    targetEl?.closest?.('form') ||
    (activeModal ? activeModal.querySelector<HTMLFormElement>('form') : null);

  if (form && !form.closest('.hidden')) {
    if (form.getAttribute('data-no-ctrl-enter') === 'true') {
      return false;
    }
    const submitBtn = form.querySelector<HTMLButtonElement | HTMLInputElement>(
      'button[type="submit"], input[type="submit"]'
    );
    if (submitBtn) {
      if (submitBtn.disabled || submitBtn.classList.contains('btn-danger')) {
        return false;
      }
    }
    ev.preventDefault();
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(submitBtn instanceof HTMLElement ? submitBtn : undefined);
    } else {
      submitBtn?.click?.();
    }
    anunciarLeitorTela('Formulário enviado pelo atalho Ctrl+Enter.');
    return true;
  }

  const actionHost = targetEl?.closest?.<HTMLElement>('[data-ctrl-enter-target]');
  const btnId = actionHost?.getAttribute('data-ctrl-enter-target');
  if (btnId) {
    const actionBtn = document.getElementById(btnId) as HTMLButtonElement | null;
    if (
      actionBtn &&
      !actionBtn.disabled &&
      !actionBtn.classList.contains('hidden') &&
      !actionBtn.classList.contains('btn-danger')
    ) {
      ev.preventDefault();
      actionBtn.click();
      return true;
    }
  }
  return false;
}

function handleGlobalKeyDown(ev: KeyboardEvent): void {
  if (ev.isComposing) return;
  const activeModal = window.OlymposModalManager?.getActiveModal?.();

  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 'k' || ev.key === 'K')) {
    ev.preventDefault();
    if (activeModal && activeModal.id === 'olymposCommandPaletteModal') {
      import('./commandPalette').then((m) => m.closeCommandPalette());
      return;
    }
    if (activeModal) return;
    import('./commandPalette').then((m) => m.openCommandPalette());
    return;
  }

  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.key === 'Enter') {
    dispararEnvioRapido(ev, activeModal || null);
    return;
  }

  if (ev.ctrlKey || ev.metaKey) return;

  if (ev.key === 'Escape') {
    const drawer = document.getElementById('notificacoesDrawer');
    const isDrawerOpen = Boolean(
      drawer &&
        (drawer.tagName.toUpperCase() === 'DIALOG'
          ? (drawer as HTMLDialogElement).open || drawer.hasAttribute('open')
          : !drawer.classList.contains('hidden'))
    );
    if (isDrawerOpen) {
      ev.preventDefault();
      window.OlymposNotifications?.close?.();
    }
    return;
  }

  if (activeModal) return;

  if (ev.altKey && ALT_ROUTE_MAP[ev.key]) {
    ev.preventDefault();
    const rota = ALT_ROUTE_MAP[ev.key];
    window.OlymposRouter?.navegarPara?.(rota);
    anunciarLeitorTela(`Navegando para ${rota}.`);
    return;
  }

  if (isEditableElement(ev.target)) return;

  if (ev.key === '/') {
    ev.preventDefault();
    focarCampoBusca();
  } else if (ev.key === '?') {
    ev.preventDefault();
    openHelpModal();
  }
}

export function initShortcuts(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  setHighContrast(isHighContrastEnabled(), false);
  setCompactDensity(isCompactDensityEnabled(), false);

  document.addEventListener('keydown', handleGlobalKeyDown);

  document.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest?.('#btnAltoContrasteHeader')) {
      toggleHighContrast();
    }
  });

  document.addEventListener('change', (ev) => {
    const target = ev.target as HTMLInputElement | null;
    if (!target) return;
    if (target.id === 'configAltoContrasteToggle') {
      setHighContrast(Boolean(target.checked), true);
    } else if (target.id === 'configDensidadeCompactaToggle') {
      setCompactDensity(Boolean(target.checked), true);
    }
  });

  window.addEventListener('hashchange', () => {
    requestAnimationFrame(() => {
      sincronizarControlesAltoContraste(isHighContrastEnabled());
      sincronizarControleDensidade(isCompactDensityEnabled());
    });
  });
}

if (typeof window !== 'undefined') {
  window.OlymposShortcuts = {
    init: initShortcuts,
    openHelpModal,
    anunciarLeitorTela,
    setHighContrast,
    toggleHighContrast,
    isHighContrastEnabled,
    isCompactDensityEnabled,
    setCompactDensity,
    toggleCompactDensity,
  };
}
