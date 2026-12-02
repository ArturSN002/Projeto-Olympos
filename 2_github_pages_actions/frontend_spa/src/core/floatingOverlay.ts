/**
 * Hub Olympos V6.3 — Adaptador Lazy Floating UI (@floating-ui/dom)
 * Reposiciona menus dropdown do cabeçalho evitando cortes em bordas de viewport.
 */
const cleanupMap = new WeakMap<HTMLElement, () => void>();
const openMenus = new Set<HTMLElement>();

export async function attachFloatingDropdown(triggerEl: HTMLElement | null, menuEl: HTMLElement | null): Promise<void> {
  if (!triggerEl || !menuEl || typeof window === 'undefined') return;
  if (menuEl.closest('.mobile-drawer')) return;
  detachAllFloatingDropdowns();

  try {
    const { autoUpdate, computePosition, flip, offset, shift } = await import('@floating-ui/dom');
    if (!menuEl.closest('.nav-dropdown.open')) return;

    menuEl.classList.add('is-floating-positioned');
    menuEl.style.position = 'absolute';
    openMenus.add(menuEl);

    const preferRight = menuEl.classList.contains('dropdown-menu-right');
    const updatePos = async () => {
      if (!menuEl.closest('.nav-dropdown.open')) return;
      const pos = await computePosition(triggerEl, menuEl, {
        strategy: 'absolute',
        placement: preferRight ? 'bottom-end' : 'bottom-start',
        middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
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
      menuEl.classList.remove('is-floating-positioned');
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

let tooltipInitDone = false;
let activeTooltipAnchor: HTMLElement | null = null;

function ensureTooltipEl(): HTMLElement {
  let el = document.getElementById('olymposFloatingTooltip');
  if (!el) {
    el = document.createElement('div');
    el.id = 'olymposFloatingTooltip';
    el.className = 'olympos-floating-tooltip hidden';
    el.setAttribute('role', 'tooltip');
    document.body.appendChild(el);
  }
  return el;
}

export function hideDeclarativeTooltip(): void {
  activeTooltipAnchor = null;
  const el = document.getElementById('olymposFloatingTooltip');
  if (el) {
    el.classList.add('hidden');
  }
}

export function initDeclarativeTooltips(root: Document | HTMLElement = document): void {
  if (tooltipInitDone || typeof document === 'undefined') return;
  tooltipInitDone = true;

  const showFor = async (anchor: HTMLElement) => {
    const msg = (anchor.getAttribute('data-tooltip') || '').trim();
    if (!msg) return;
    activeTooltipAnchor = anchor;
    const tip = ensureTooltipEl();
    tip.textContent = msg;
    tip.classList.remove('hidden');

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

  root.addEventListener('pointerenter', (ev: Event) => {
    const tgt = ev.target as HTMLElement | null;
    const anchor = tgt && typeof tgt.closest === 'function' ? (tgt.closest('[data-tooltip]') as HTMLElement | null) : null;
    if (anchor) void showFor(anchor);
  }, true);

  root.addEventListener('focusin', (ev: Event) => {
    const tgt = ev.target as HTMLElement | null;
    const anchor = tgt && typeof tgt.closest === 'function' ? (tgt.closest('[data-tooltip]') as HTMLElement | null) : null;
    if (anchor) void showFor(anchor);
  }, true);

  root.addEventListener('pointerleave', (ev: Event) => {
    const tgt = ev.target as HTMLElement | null;
    if (tgt && typeof tgt.closest === 'function' && tgt.closest('[data-tooltip]') === activeTooltipAnchor) {
      hideDeclarativeTooltip();
    }
  }, true);

  root.addEventListener('focusout', (ev: Event) => {
    const tgt = ev.target as HTMLElement | null;
    if (tgt && typeof tgt.closest === 'function' && tgt.closest('[data-tooltip]') === activeTooltipAnchor) {
      hideDeclarativeTooltip();
    }
  }, true);

  document.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') hideDeclarativeTooltip();
  });
}
