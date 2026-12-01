/**
 * Hub Olympos V6.3.5 — Web Component <olympos-toast-stack>
 * Empilha até 4 notificações simultâneas com severidade, pausa no hover e aria-live.
 * Zero dependências externas; retrocompatível com #globalToast.
 */

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export class OlymposToastStackElement extends HTMLElement {
  private listEl: HTMLDivElement | null = null;

  connectedCallback(): void {
    if (!this.listEl) {
      this.setAttribute('aria-live', 'polite');
      this.setAttribute('aria-atomic', 'false');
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

    const item = document.createElement('div');
    item.className = `olympos-toast-item olympos-toast-item--${variant}`;
    item.setAttribute('role', variant === 'error' ? 'alert' : 'status');

    const msgSpan = document.createElement('span');
    msgSpan.className = 'olympos-toast-msg';
    msgSpan.textContent = String(message || '');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'olympos-toast-close';
    closeBtn.setAttribute('aria-label', 'Fechar notificação');
    closeBtn.textContent = '×';

    const progress = document.createElement('span');
    progress.className = 'olympos-toast-progress';
    progress.style.animationDuration = `${durationMs}ms`;

    item.appendChild(msgSpan);
    item.appendChild(closeBtn);
    item.appendChild(progress);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const dismiss = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      item.classList.add('is-leaving');
      setTimeout(() => item.remove(), 180);
    };

    const scheduleDismiss = () => {
      if (durationMs > 0) {
        timer = setTimeout(dismiss, durationMs);
      }
    };

    closeBtn.addEventListener('click', dismiss);
    item.addEventListener('mouseenter', () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      progress.style.animationPlayState = 'paused';
    });
    item.addEventListener('mouseleave', () => {
      progress.style.animationPlayState = 'running';
      if (!item.classList.contains('is-leaving')) {
        scheduleDismiss();
      }
    });

    list.appendChild(item);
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
