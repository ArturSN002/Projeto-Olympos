/**
 * Hub Olympos V6.3.5 — Web Component <olympos-toast-stack>
 * Empilha até 4 notificações simultâneas com severidade, pausa no hover e aria-live.
 * Zero dependências externas; retrocompatível com #globalToast.
 */

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export class OlymposToastStackElement extends HTMLElement {
  private listEl: HTMLDivElement | null = null;

  private supportsManualPopover(): boolean {
    return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
  }

  private showTopLayer(): void {
    if (!this.hasAttribute('popover') || typeof this.showPopover !== 'function') return;
    try {
      if (this.matches(':popover-open') && typeof this.hidePopover === 'function') {
        this.hidePopover();
      }
      this.showPopover();
    } catch {
      // Fallback CSS fixed permanece ativo
    }
  }

  private hideTopLayerIfEmpty(): void {
    if (!this.listEl || this.listEl.children.length > 0) return;
    if (!this.hasAttribute('popover') || typeof this.hidePopover !== 'function') return;
    try {
      if (this.matches(':popover-open')) {
        this.hidePopover();
      }
    } catch {
      // ignore
    }
  }

  connectedCallback(): void {
    if (!this.listEl) {
      this.setAttribute('role', 'region');
      this.setAttribute('aria-label', 'Notificações do sistema');
      this.setAttribute('aria-live', 'polite');
      this.setAttribute('aria-atomic', 'false');
      if (this.supportsManualPopover() && !this.hasAttribute('popover')) {
        this.setAttribute('popover', 'manual');
      }
      const list = document.createElement('div');
      list.className = 'olympos-toast-stack-list';
      this.appendChild(list);
      this.listEl = list;
    }
  }

  push(message: string, variant: ToastVariant = 'info', durationMs = 4200): HTMLElement {
    if (!this.listEl) this.connectedCallback();
    const list = this.listEl!;

    while (list.children.length >= 4) {
      list.firstElementChild?.remove();
    }

    this.showTopLayer();

    const item = document.createElement('div');
    item.className = `olympos-toast-item olympos-toast-item--${variant}`;
    item.setAttribute('role', variant === 'error' ? 'alert' : 'status');

    const kind = document.createElement('strong');
    kind.className = 'olympos-toast-kind';
    kind.textContent = { info: 'Informação', success: 'Sucesso', warning: 'Atenção', error: 'Erro' }[variant];
    const textMsg = String(message || '');
    const msgSpan = document.createElement('span');
    msgSpan.className = 'olympos-toast-msg';
    msgSpan.textContent = textMsg;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'olympos-toast-close';
    closeBtn.setAttribute('aria-label', 'Fechar notificação');
    closeBtn.textContent = '×';

    const progress = document.createElement('span');
    progress.className = 'olympos-toast-progress';
    progress.style.animationDuration = `${durationMs}ms`;

    item.appendChild(kind);
    item.appendChild(msgSpan);
    item.appendChild(closeBtn);
    item.appendChild(progress);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const pauseAutoDismiss = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      progress.style.animationPlayState = 'paused';
    };
    const scheduleDismiss = () => {
      if (durationMs > 0 && !item.classList.contains('is-leaving')) {
        timer = setTimeout(dismiss, durationMs);
      }
    };
    const dismiss = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const activeEl = document.activeElement;
      if (activeEl && item.contains(activeEl)) {
        const sibling = (item.nextElementSibling || item.previousElementSibling) as HTMLElement | null;
        const nextBtn = sibling?.querySelector<HTMLButtonElement>('.olympos-toast-close');
        nextBtn?.focus?.({ preventScroll: true });
      }
      item.classList.add('is-leaving');
      setTimeout(() => {
        item.remove();
        this.hideTopLayerIfEmpty();
      }, 180);
    };

    closeBtn.addEventListener('click', dismiss);
    item.addEventListener('mouseenter', pauseAutoDismiss);
    item.addEventListener('mouseleave', () => {
      progress.style.animationPlayState = 'running';
      scheduleDismiss();
    });
    item.addEventListener('focusin', pauseAutoDismiss);
    item.addEventListener('focusout', (ev) => {
      const nextFocused = ev.relatedTarget as Node | null;
      if (nextFocused && item.contains(nextFocused)) return;
      progress.style.animationPlayState = 'running';
      scheduleDismiss();
    });

    list.appendChild(item);
    try {
      const docWithAriaNotify = document as Document & {
        ariaNotify?: (text: string, opts?: { priority?: 'normal' | 'high' }) => void;
      };
      if (textMsg && typeof docWithAriaNotify.ariaNotify === 'function') {
        docWithAriaNotify.ariaNotify(textMsg, { priority: variant === 'error' ? 'high' : 'normal' });
      }
    } catch {
      // Fallback via aria-live no container
    }
    scheduleDismiss();
    return item;
  }
}

export function registerOlymposToastStack(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('olympos-toast-stack')) {
    customElements.define('olympos-toast-stack', OlymposToastStackElement);
  }
}

export function pushToast(
  msg: string,
  isError = false,
  variant?: ToastVariant,
): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  registerOlymposToastStack();

  let stack = document.querySelector('olympos-toast-stack') as OlymposToastStackElement | null;
  if (!stack) {
    stack = document.createElement('olympos-toast-stack') as OlymposToastStackElement;
    stack.id = 'olymposToastStack';
    document.body.appendChild(stack);
  }
  const resolvedVariant: ToastVariant = variant || (isError ? 'error' : 'success');
  return stack.push(msg, resolvedVariant);
}
