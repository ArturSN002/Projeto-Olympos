import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachFloatingDropdown,
  detachAllFloatingDropdowns,
  detachFloatingDropdown,
  hideDeclarativeTooltip,
  initDeclarativeTooltips,
} from './floatingOverlay';

describe('floatingOverlay (Popover API + CSS Anchor Positioning + fallback)', () => {
  const originalCss = window.CSS;

  beforeEach(() => {
    document.body.replaceChildren();
    detachAllFloatingDropdowns();
    hideDeclarativeTooltip();
  });

  afterEach(() => {
    detachAllFloatingDropdowns();
    hideDeclarativeTooltip();
    Object.defineProperty(window, 'CSS', { value: originalCss, configurable: true, writable: true });
    vi.restoreAllMocks();
  });

  it('attachFloatingDropdown aplica CSS Anchor Positioning quando suportado e limpa no detach', async () => {
    Object.defineProperty(window, 'CSS', {
      configurable: true,
      writable: true,
      value: {
        supports: (prop: string, val: string) =>
          (prop === 'anchor-name' && val === '--a') ||
          (prop === 'position-area' && val === 'block-end'),
      },
    });

    document.body.innerHTML = `
      <div class="nav-dropdown open">
        <button id="ddTrigger" type="button">Workspace</button>
        <div id="ddMenu" class="dropdown-menu dropdown-menu-right"></div>
      </div>
    `;

    const trigger = document.getElementById('ddTrigger') as HTMLElement;
    const menu = document.getElementById('ddMenu') as HTMLElement;

    await attachFloatingDropdown(trigger, menu);

    expect(trigger.style.getPropertyValue('anchor-name')).toBe('--olympos-active-dropdown-anchor');
    expect(menu.classList.contains('is-floating-positioned')).toBe(true);
    expect(menu.classList.contains('is-anchor-positioned')).toBe(true);
    expect(menu.dataset.anchorAlign).toBe('end');

    detachFloatingDropdown(menu);

    expect(trigger.style.getPropertyValue('anchor-name')).toBe('');
    expect(menu.classList.contains('is-floating-positioned')).toBe(false);
    expect(menu.classList.contains('is-anchor-positioned')).toBe(false);
    expect(menu.dataset.anchorAlign).toBeUndefined();
  });

  it('attachFloatingDropdown ignora menus dentro de .mobile-drawer', async () => {
    document.body.innerHTML = `
      <aside class="mobile-drawer">
        <div class="nav-dropdown open">
          <button id="mobTrigger" type="button">Docs</button>
          <div id="mobMenu" class="dropdown-menu"></div>
        </div>
      </aside>
    `;

    const trigger = document.getElementById('mobTrigger') as HTMLElement;
    const menu = document.getElementById('mobMenu') as HTMLElement;

    await attachFloatingDropdown(trigger, menu);

    expect(menu.classList.contains('is-floating-positioned')).toBe(false);
    expect(trigger.style.getPropertyValue('anchor-name')).toBe('');
  });

  it('initDeclarativeTooltips exibe tooltip ancorado no hover/focus e oculta no Escape/pointerleave', async () => {
    Object.defineProperty(window, 'CSS', {
      configurable: true,
      writable: true,
      value: {
        supports: (prop: string, val: string) =>
          (prop === 'anchor-name' && val === '--a') ||
          (prop === 'position-area' && val === 'block-end'),
      },
    });

    const host = document.createElement('div');
    host.innerHTML = `<button id="tipBtn" type="button" data-tooltip="Chat Interno">Chat</button>`;
    document.body.appendChild(host);

    initDeclarativeTooltips(host);

    const btn = document.getElementById('tipBtn') as HTMLElement;
    btn.dispatchEvent(new Event('pointerenter', { bubbles: false }));
    await Promise.resolve();

    const tip = document.getElementById('olymposFloatingTooltip') as HTMLElement;
    expect(tip).not.toBeNull();
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.textContent).toBe('Chat Interno');
    expect(tip.classList.contains('hidden')).toBe(false);
    expect(tip.classList.contains('is-anchor-positioned')).toBe(true);
    expect(btn.style.getPropertyValue('anchor-name')).toBe('--olympos-active-tooltip-anchor');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tip.classList.contains('hidden')).toBe(true);
    expect(tip.classList.contains('is-anchor-positioned')).toBe(false);
    expect(btn.style.getPropertyValue('anchor-name')).toBe('');

    btn.dispatchEvent(new Event('focusin', { bubbles: true }));
    await Promise.resolve();
    expect(tip.classList.contains('hidden')).toBe(false);

    btn.dispatchEvent(new Event('pointerleave', { bubbles: false }));
    expect(tip.classList.contains('hidden')).toBe(true);
  });

  it('attachFloatingDropdown promove menu ao Top Layer via popover="manual" quando suportado e limpa ao fechar', async () => {
    Object.defineProperty(window, 'CSS', {
      configurable: true,
      writable: true,
      value: {
        supports: (prop: string, val: string) =>
          (prop === 'anchor-name' && val === '--a') ||
          (prop === 'position-area' && val === 'block-end'),
      },
    });

    const hasOrigPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    const origDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'popover');
    Object.defineProperty(HTMLElement.prototype, 'popover', {
      configurable: true,
      writable: true,
      value: null,
    });

    try {
      document.body.innerHTML = `
        <div class="nav-dropdown open">
          <button id="ddPopTrigger" type="button">Documentos</button>
          <div id="ddPopMenu" class="dropdown-menu"></div>
        </div>
      `;

      const trigger = document.getElementById('ddPopTrigger') as HTMLElement;
      const menu = document.getElementById('ddPopMenu') as HTMLElement;
      const showSpy = vi.fn();
      const hideSpy = vi.fn();
      let isOpen = false;
      menu.showPopover = () => {
        isOpen = true;
        showSpy();
      };
      menu.hidePopover = () => {
        isOpen = false;
        hideSpy();
      };
      const origMatches = menu.matches.bind(menu);
      menu.matches = (sel: string) => (sel === ':popover-open' ? isOpen : origMatches(sel));

      await attachFloatingDropdown(trigger, menu);

      expect(menu.getAttribute('popover')).toBe('manual');
      expect(showSpy).toHaveBeenCalledTimes(1);
      expect(menu.classList.contains('is-anchor-positioned')).toBe(true);

      detachFloatingDropdown(menu);

      expect(hideSpy).toHaveBeenCalledTimes(1);
      expect(menu.hasAttribute('popover')).toBe(false);
      expect(menu.classList.contains('is-anchor-positioned')).toBe(false);
    } finally {
      if (hasOrigPopover && origDesc) {
        Object.defineProperty(HTMLElement.prototype, 'popover', origDesc);
      } else {
        delete (HTMLElement.prototype as { popover?: unknown }).popover;
      }
    }
  });
});
