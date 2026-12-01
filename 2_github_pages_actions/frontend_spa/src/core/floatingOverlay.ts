/**
 * Hub Olympos V6.3 — Adaptador Lazy Floating UI (@floating-ui/dom)
 * Reposiciona menus dropdown do cabeçalho evitando cortes em bordas de viewport.
 */
const cleanupMap = new WeakMap<HTMLElement, () => void>();
const openMenus = new Set<HTMLElement>();

export async function attachFloatingDropdown(triggerEl: HTMLElement | null, menuEl: HTMLElement | null): Promise<void> {
  if (!triggerEl || !menuEl || typeof window === 'undefined') return;
  detachFloatingDropdown(menuEl);

  try {
    const { autoUpdate, computePosition, flip, offset, shift } = await import('@floating-ui/dom');
    if (!menuEl.closest('.nav-dropdown.open')) return;

    menuEl.classList.add('is-floating-positioned');
    menuEl.style.position = 'fixed';
    openMenus.add(menuEl);

    const preferRight = menuEl.classList.contains('dropdown-menu-right');
    const updatePos = async () => {
      if (!menuEl.closest('.nav-dropdown.open')) return;
      const pos = await computePosition(triggerEl, menuEl, {
        strategy: 'fixed',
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
