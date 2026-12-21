/**
 * Hub Olympos — Camada de Overlays Flutuantes (Onda F2)
 * Usa Popover API + CSS Anchor Positioning nativos quando suportados,
 * mantendo @floating-ui/dom sob demanda como fallback automático cross-browser.
 */
const cleanupMap = new WeakMap<HTMLElement, () => void>();
const openMenus = new Set<HTMLElement>();
const boundTooltipRoots = new WeakSet<Document | HTMLElement>();
let tooltipEscapeBound = false;
let activeTooltipAnchor: HTMLElement | null = null;

const DROPDOWN_ANCHOR_NAME = '--olympos-active-dropdown-anchor';
const TOOLTIP_ANCHOR_NAME = '--olympos-active-tooltip-anchor';

export function supportsNativePopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover')
  );
}

export function supportsNativeAnchorPositioning(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.CSS?.supports === 'function' &&
    window.CSS.supports('anchor-name', '--a') &&
    window.CSS.supports('position-area', 'block-end')
  );
}

export async function attachFloatingDropdown(
  triggerEl: HTMLElement | null,
  menuEl: HTMLElement | null,
): Promise<void> {
  if (!triggerEl || !menuEl || typeof window === 'undefined') return;
  if (menuEl.closest('.mobile-drawer')) return;
  detachAllFloatingDropdowns();

  if (!menuEl.closest('.nav-dropdown.open')) return;
  const preferRight = menuEl.classList.contains('dropdown-menu-right');

  if (supportsNativeAnchorPositioning()) {
    const usePopover = supportsNativePopover() && typeof menuEl.showPopover === 'function';
    if (usePopover) {
      menuEl.setAttribute('popover', 'manual');
    }
    triggerEl.style.setProperty('anchor-name', DROPDOWN_ANCHOR_NAME);
    menuEl.classList.add('is-floating-positioned', 'is-anchor-positioned');
    menuEl.dataset.anchorAlign = preferRight ? 'end' : 'start';
    menuEl.style.left = '';
    menuEl.style.top = '';
    menuEl.style.position = '';
    if (usePopover) {
      try {
        if (!menuEl.matches(':popover-open')) {
          menuEl.showPopover();
        }
      } catch {
        // ignora caso top layer indisponível
      }
    }
    openMenus.add(menuEl);

    cleanupMap.set(menuEl, () => {
      if (usePopover && typeof menuEl.hidePopover === 'function') {
        try {
          if (menuEl.matches(':popover-open')) {
            menuEl.hidePopover();
          }
        } catch {
          // ignora caso já fechado
        }
      }
      menuEl.removeAttribute('popover');
      triggerEl.style.removeProperty('anchor-name');
      menuEl.classList.remove('is-floating-positioned', 'is-anchor-positioned');
      delete menuEl.dataset.anchorAlign;
      menuEl.style.left = '';
      menuEl.style.top = '';
      menuEl.style.position = '';
      openMenus.delete(menuEl);
    });
    return;
  }

  try {
    const { autoUpdate, computePosition, flip, offset, shift } = await import('@floating-ui/dom');
    if (!menuEl.closest('.nav-dropdown.open')) return;

    menuEl.classList.add('is-floating-positioned');
    menuEl.classList.remove('is-anchor-positioned');
    delete menuEl.dataset.anchorAlign;
    menuEl.style.position = 'absolute';
    openMenus.add(menuEl);

    const updatePos = async () => {
      if (!menuEl.closest('.nav-dropdown.open')) return;
      const pos = await computePosition(triggerEl, menuEl, {
        strategy: 'absolute',
        placement: preferRight ? 'bottom-end' : 'bottom-start',
        middleware: [
          offset(6),
          flip({
            fallbackPlacements: [preferRight ? 'bottom-start' : 'bottom-end'],
            padding: 8,
          }),
          shift({ padding: 8 }),
        ],
      });
      menuEl.style.left = `${Math.round(pos.x)}px`;
      menuEl.style.top = `${Math.round(pos.y)}px`;
    };

    const stopAutoUpdate = autoUpdate(triggerEl, menuEl, () => {
      void updatePos();
    });

    cleanupMap.set(menuEl, () => {
      try {
        stopAutoUpdate();
      } catch {
        // ignora
      }
      menuEl.classList.remove('is-floating-positioned', 'is-anchor-positioned');
      delete menuEl.dataset.anchorAlign;
      menuEl.style.left = '';
      menuEl.style.top = '';
      menuEl.style.position = '';
      openMenus.delete(menuEl);
    });
  } catch {
    // Fallback automático para CSS posicionado caso chunk offline falhe
  }
}

export function detachFloatingDropdown(menuEl: HTMLElement | null): void {
  if (!menuEl) return;
  const fn = cleanupMap.get(menuEl);
  if (fn) {
    fn();
    cleanupMap.delete(menuEl);
  }
}

export function detachAllFloatingDropdowns(): void {
  Array.from(openMenus).forEach((menu) => {
    detachFloatingDropdown(menu);
  });
}

function ensureTooltipEl(): HTMLElement {
  let el = document.getElementById('olymposFloatingTooltip');
  if (!el) {
    el = document.createElement('div');
    el.id = 'olymposFloatingTooltip';
    el.className = 'olympos-floating-tooltip hidden';
    el.setAttribute('role', 'tooltip');
    if (supportsNativePopover()) {
      el.setAttribute('popover', 'manual');
    }
    document.body.appendChild(el);
  }
  return el;
}

export function hideDeclarativeTooltip(): void {
  if (activeTooltipAnchor) {
    activeTooltipAnchor.style.removeProperty('anchor-name');
  }
  activeTooltipAnchor = null;
  const el = document.getElementById('olymposFloatingTooltip');
  if (el) {
    el.classList.remove('is-anchor-positioned');
    el.classList.add('hidden');
    if (supportsNativePopover() && typeof el.hidePopover === 'function') {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch {
        // ignora caso já fechado ou ambiente sem top layer
      }
    }
  }
}

export function initDeclarativeTooltips(root: Document | HTMLElement = document): void {
  if (typeof document === 'undefined' || !root || boundTooltipRoots.has(root)) return;
  boundTooltipRoots.add(root);

  const showFor = async (anchor: HTMLElement) => {
    const msg = (anchor.getAttribute('data-tooltip') || '').trim();
    if (!msg) return;
    if (activeTooltipAnchor && activeTooltipAnchor !== anchor) {
      activeTooltipAnchor.style.removeProperty('anchor-name');
    }
    activeTooltipAnchor = anchor;
    const tip = ensureTooltipEl();
    tip.textContent = msg;
    tip.classList.remove('hidden');

    if (supportsNativePopover() && typeof tip.showPopover === 'function') {
      try {
        if (!tip.matches(':popover-open')) {
          tip.showPopover();
        }
      } catch {
        // ignora caso top layer indisponível
      }
    }

    if (supportsNativeAnchorPositioning()) {
      anchor.style.setProperty('anchor-name', TOOLTIP_ANCHOR_NAME);
      tip.classList.add('is-anchor-positioned');
      tip.style.left = '';
      tip.style.top = '';
      return;
    }

    tip.classList.remove('is-anchor-positioned');
    try {
      const { computePosition, flip, offset, shift } = await import('@floating-ui/dom');
      if (activeTooltipAnchor !== anchor) return;
      const pos = await computePosition(anchor, tip, {
        strategy: 'fixed',
        placement: 'top',
        middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
      });
      tip.style.left = `${Math.round(pos.x)}px`;
      tip.style.top = `${Math.round(pos.y)}px`;
    } catch {
      const r = anchor.getBoundingClientRect();
      tip.style.left = `${Math.round(r.left)}px`;
      tip.style.top = `${Math.round(Math.max(8, r.top - 32))}px`;
    }
  };

  root.addEventListener(
    'pointerenter',
    (ev: Event) => {
      const tgt = ev.target as HTMLElement | null;
      const anchor =
        tgt && typeof tgt.closest === 'function'
          ? (tgt.closest('[data-tooltip]') as HTMLElement | null)
          : null;
      if (anchor) void showFor(anchor);
    },
    true,
  );

  root.addEventListener(
    'focusin',
    (ev: Event) => {
      const tgt = ev.target as HTMLElement | null;
      const anchor =
        tgt && typeof tgt.closest === 'function'
          ? (tgt.closest('[data-tooltip]') as HTMLElement | null)
          : null;
      if (anchor) void showFor(anchor);
    },
    true,
  );

  root.addEventListener(
    'pointerleave',
    (ev: Event) => {
      const tgt = ev.target as HTMLElement | null;
      if (tgt && typeof tgt.closest === 'function' && tgt.closest('[data-tooltip]') === activeTooltipAnchor) {
        hideDeclarativeTooltip();
      }
    },
    true,
  );

  root.addEventListener(
    'focusout',
    (ev: Event) => {
      const tgt = ev.target as HTMLElement | null;
      if (tgt && typeof tgt.closest === 'function' && tgt.closest('[data-tooltip]') === activeTooltipAnchor) {
        hideDeclarativeTooltip();
      }
    },
    true,
  );

  if (!tooltipEscapeBound) {
    tooltipEscapeBound = true;
    document.addEventListener('click', hideDeclarativeTooltip, true);
    window.addEventListener('hashchange', hideDeclarativeTooltip);
    document.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') hideDeclarativeTooltip();
    });
  }
}
