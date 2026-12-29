/**
 * Onda 1 (Sprint 1.4 — Item 1.4): Gerenciador Unificado de Modais & Focus Trap (WCAG 2.2 AA).
 * Monitora automaticamente todos os .modal-backdrop / [role="dialog"] com MutationObserver,
 * aplicando inert em <main id="view-root">, ciclo Tab/Shift+Tab, fechamento Escape e restauração de foco.
 */

interface ModalStackEntry {
  el: HTMLElement;
  trigger: HTMLElement | null;
}

const activeStack: ModalStackEntry[] = [];
const nativeDialogTriggers = new WeakMap<HTMLDialogElement, HTMLElement | null>();
const closingModals = new WeakSet<HTMLElement>();
let observer: MutationObserver | null = null;
let initialized = false;

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[contenteditable="true"]:not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

function isElementVisible(el: HTMLElement): boolean {
  if (!el || !el.isConnected) return false;
  if (el.classList.contains('hidden')) return false;
  if (el.hasAttribute('hidden')) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.style && el.style.display === 'none') return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((node) => {
    if (node.closest('.hidden')) return false;
    if (node.style && node.style.display === 'none') return false;
    if (node.hasAttribute('disabled')) return false;
    return node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
  });
}

function hoistModalOutOfInertTargets(el: HTMLElement): void {
  if (typeof document === 'undefined' || !el) return;
  const viewRoot = document.getElementById('view-root');
  const masthead = document.querySelector<HTMLElement>('.top-masthead');
  const hero = document.querySelector<HTMLElement>('.editorial-hero');
  const insideInertContainer =
    (viewRoot && viewRoot.contains(el)) ||
    (masthead && masthead.contains(el)) ||
    (hero && hero.contains(el));
  if (!insideInertContainer) return;

  const modalRoot = document.getElementById('modal-root') || document.body;
  if (modalRoot && modalRoot !== el.parentElement) {
    modalRoot.appendChild(el);
  }
}

function setBackgroundInert(enabled: boolean): void {
  const targets = [
    document.getElementById('view-root'),
    document.querySelector<HTMLElement>('.top-masthead'),
    document.querySelector<HTMLElement>('.editorial-hero')
  ];
  for (const target of targets) {
    if (!target) continue;
    if (enabled) {
      if (activeStack.some((entry) => target.contains(entry.el))) {
        continue;
      }
      (target as any).inert = true;
      target.setAttribute('inert', '');
    } else {
      (target as any).inert = false;
      target.removeAttribute('inert');
    }
  }
}

export function trapFocus(el: HTMLElement): void {
  const focusables = getFocusableElements(el);
  if (focusables.length > 0) {
    const preferred = el.querySelector<HTMLElement>('[autofocus]') || focusables[0];
    preferred?.focus?.({ preventScroll: true });
    return;
  }
  const card = el.querySelector<HTMLElement>('.modal-card, [role="document"]') || el;
  if (!card.hasAttribute('tabindex')) {
    card.setAttribute('tabindex', '-1');
  }
  card.focus?.({ preventScroll: true });
}

function isNativeDialog(el: Element | null | undefined): el is HTMLDialogElement {
  return Boolean(el && el.tagName && el.tagName.toUpperCase() === 'DIALOG');
}

function getTopOpenNativeDialog(): HTMLDialogElement | null {
  if (typeof document === 'undefined') return null;
  const openDialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).filter(
    (dialog) => dialog.isConnected && !dialog.classList.contains('hidden')
  );
  return openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : null;
}

export function getActiveModal(): HTMLElement | null {
  const topNativeDialog = getTopOpenNativeDialog();
  if (topNativeDialog) return topNativeDialog;
  if (activeStack.length === 0) return null;
  return activeStack[activeStack.length - 1].el;
}

export function wireNativeDialogElement(dialog: HTMLDialogElement): void {
  if (!dialog || dialog.dataset.dialogWired === '1') return;
  dialog.dataset.dialogWired = '1';

  dialog.addEventListener('close', () => {
    const triggerEl = nativeDialogTriggers.get(dialog);
    nativeDialogTriggers.delete(dialog);
    if (
      triggerEl &&
      triggerEl.isConnected &&
      typeof triggerEl.focus === 'function' &&
      (typeof window === 'undefined' ||
        typeof window.getComputedStyle !== 'function' ||
        window.getComputedStyle(triggerEl).display !== 'none')
    ) {
      requestAnimationFrame(() => {
        if (
          triggerEl.isConnected &&
          (document.activeElement === document.body || document.activeElement === null || !document.activeElement)
        ) {
          triggerEl.focus({ preventScroll: true });
        }
      });
    }
  });

  const isNonDismissible =
    dialog.getAttribute('data-non-dismissible') === 'true' || dialog.getAttribute('closedby') === 'none';

  if (isNonDismissible) {
    dialog.addEventListener('cancel', (ev) => {
      if (ev.cancelable) ev.preventDefault();
    });
    return;
  }

  if (dialog.getAttribute('closedby') === 'any') {
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const isOutside = (ev: PointerEvent): boolean => {
      const rect = dialog.getBoundingClientRect();
      return ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (ev: PointerEvent) => {
      pressedOutside = isOutside(ev);
    });
    dialog.addEventListener('pointerup', (ev: PointerEvent) => {
      const wasOutside = pressedOutside;
      pressedOutside = false;
      if (wasOutside && isOutside(ev)) {
        closeModal(dialog);
      }
    });
  }
}

export function closeModal(el?: HTMLElement | null, opts?: { viaCloseButton?: boolean; force?: boolean }): void {
  const target = el || getActiveModal();
  if (!target) return;

  if (!opts?.force && target.getAttribute('data-non-dismissible') === 'true') {
    return;
  }

  if (isNativeDialog(target)) {
    if (target.open || target.hasAttribute('open')) {
      if (typeof target.close === 'function') {
        try {
          target.close();
        } catch {
          target.removeAttribute('open');
        }
      } else {
        target.removeAttribute('open');
      }
    }
    return;
  }

  // Evita recursão infinita quando o handler do botão .modal-close-btn chama closeModal(modal)
  if (opts?.viaCloseButton && !closingModals.has(target)) {
    const closeBtn = target.querySelector<HTMLElement>(
      '#btnFecharNotifDrawer, #btnFecharModalAtalhos, #closeSetupModalBtn, #closeLoginScreenXBtn, #closeLoginModalBtn, .icon-capsule-btn[aria-label*="Fechar"], button[aria-label*="Fechar"], .modal-close-btn'
    );
    if (closeBtn && typeof closeBtn.click === 'function') {
      closingModals.add(target);
      try {
        closeBtn.click();
      } finally {
        closingModals.delete(target);
      }
      if (!isElementVisible(target)) {
        syncVisibleModals();
        return;
      }
    }
  }

  target.classList.add('hidden');
  target.style.display = 'none';
  syncVisibleModals();
}

export function openModal(el: HTMLElement): void {
  if (!el) return;
  if (isNativeDialog(el)) {
    wireNativeDialogElement(el);
    const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (activeEl && !el.contains(activeEl) && activeEl !== document.body) {
      nativeDialogTriggers.set(el, activeEl);
    }
    el.classList.remove('hidden');
    if (el.style.display === 'none') {
      el.style.display = '';
    }
    if (!el.open && !el.hasAttribute('open')) {
      if (typeof el.showModal === 'function') {
        try {
          el.showModal();
        } catch {
          el.setAttribute('open', '');
        }
      } else {
        el.setAttribute('open', '');
      }
    }
    return;
  }
  hoistModalOutOfInertTargets(el);
  el.classList.remove('hidden');
  const computedDisplay = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
    ? window.getComputedStyle(el).display
    : '';
  if (el.style.display === 'none' || computedDisplay === 'none') {
    el.style.display = 'flex';
  }
  syncVisibleModals();
}

function syncVisibleModals(): void {
  const allDialogs = Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop, #mobileSidebar[role="dialog"]'));
  const currentlyVisible = new Set<HTMLElement>(allDialogs.filter(isElementVisible));

  // Remover da pilha modais que fecharam ou saíram do DOM
  for (let i = activeStack.length - 1; i >= 0; i--) {
    const entry = activeStack[i];
    if (!currentlyVisible.has(entry.el)) {
      activeStack.splice(i, 1);
      if (activeStack.length === 0) {
        setBackgroundInert(false);
      }
      const triggerEl = entry.trigger;
      if (
        triggerEl &&
        triggerEl.isConnected &&
        typeof triggerEl.focus === 'function' &&
        (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function' || window.getComputedStyle(triggerEl).display !== 'none')
      ) {
        triggerEl.focus({ preventScroll: true });
        requestAnimationFrame(() => {
          if (
            triggerEl.isConnected &&
            document.activeElement !== triggerEl &&
            document.activeElement === document.body
          ) {
            triggerEl.focus({ preventScroll: true });
          }
        });
      }
    }
  }

  // Empilhar modais recém-abertos
  for (const el of currentlyVisible) {
    hoistModalOutOfInertTargets(el);
    const alreadyInStack = activeStack.some((entry) => entry.el === el);
    if (!alreadyInStack) {
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      let trigger = activeEl && !el.contains(activeEl) ? activeEl : null;
      if (!trigger && el.id === 'mobileSidebar') {
        trigger = document.getElementById('mobileMenuToggleBtn');
      }
      if (!el.getAttribute('role')) el.setAttribute('role', 'dialog');
      if (!el.getAttribute('aria-modal')) el.setAttribute('aria-modal', 'true');
      activeStack.push({ el, trigger });
      setBackgroundInert(true);
      requestAnimationFrame(() => {
        if (isElementVisible(el)) {
          trapFocus(el);
        }
      });
    }
  }
}

function handleKeyDown(ev: KeyboardEvent): void {
  const topModal = getActiveModal();
  if (!topModal || isNativeDialog(topModal) || !isElementVisible(topModal)) return;

  if (ev.key === 'Escape') {
    if (topModal.getAttribute('data-non-dismissible') !== 'true') {
      ev.preventDefault();
      ev.stopPropagation();
      closeModal(topModal, { viaCloseButton: true });
    }
    return;
  }

  if (ev.key === 'Tab') {
    const focusables = getFocusableElements(topModal);
    if (focusables.length === 0) {
      ev.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const current = document.activeElement as HTMLElement | null;

    if (ev.shiftKey) {
      if (!current || current === first || !topModal.contains(current)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (!current || current === last || !topModal.contains(current)) {
      ev.preventDefault();
      first.focus();
    }
  }
}

export function initModalManager(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  document.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('click', (ev) => {
    const topModal = getActiveModal();
    if (!topModal || isNativeDialog(topModal) || ev.target !== topModal) return;
    if (topModal.getAttribute('data-non-dismissible') === 'true') return;
    closeModal(topModal, { viaCloseButton: true });
  });

  observer = new MutationObserver(() => {
    syncVisibleModals();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'aria-hidden']
  });

  syncVisibleModals();
}

if (typeof window !== 'undefined') {
  window.OlymposModalManager = {
    init: initModalManager,
    open: openModal,
    openModal,
    close: closeModal,
    closeModal,
    getActiveModal,
    trapFocus
  };
}
