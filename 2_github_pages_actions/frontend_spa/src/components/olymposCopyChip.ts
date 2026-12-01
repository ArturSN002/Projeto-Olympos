/**
 * Hub Olympos V6.3.5 — Web Component <olympos-copy-chip>
 * Cópia em 1 clique com Clipboard API, fallback seguro e micro-feedback "Copiado ✓".
 */

async function copyStringSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // continua para fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export class OlymposCopyChipElement extends HTMLElement {
  private btnEl: HTMLButtonElement | null = null;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  static get observedAttributes(): string[] {
    return ['value', 'label'];
  }

  connectedCallback(): void {
    this.render();
  }

  attributeChangedCallback(): void {
    this.updateButtonLabel();
  }

  disconnectedCallback(): void {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
  }

  private getCopyValue(): string {
    return (this.getAttribute('value') || this.textContent || '').trim();
  }

  private getDisplayLabel(): string {
    return (this.getAttribute('label') || this.getCopyValue() || 'Copiar').trim();
  }

  private updateButtonLabel(copied = false): void {
    if (!this.btnEl) return;
    if (copied) {
      this.btnEl.textContent = 'Copiado ✓';
      this.btnEl.classList.add('is-copied');
    } else {
      this.btnEl.textContent = `⎘ ${this.getDisplayLabel()}`;
      this.btnEl.classList.remove('is-copied');
    }
  }

  private render(): void {
    if (this.btnEl) {
      this.updateButtonLabel();
      return;
    }
    const val = this.getCopyValue();
    this.textContent = '';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'olympos-copy-chip-btn';
    btn.setAttribute('aria-label', `Copiar ${val || 'conteúdo'}`);
    btn.setAttribute('title', 'Clique para copiar');
    this.btnEl = btn;
    this.updateButtonLabel(false);

    btn.addEventListener('click', () => {
      void this.handleCopy();
    });

    this.appendChild(btn);
  }

  async handleCopy(): Promise<void> {
    const val = this.getCopyValue();
    if (!val) return;
    const ok = await copyStringSafe(val);
    if (!ok) {
      (window as any).OlymposApp?.showToast?.('Não foi possível copiar para a área de transferência.', true);
      return;
    }
    this.updateButtonLabel(true);
    (window as any).OlymposShortcuts?.anunciarLeitorTela?.(`Conteúdo ${val} copiado.`);
    if (this.resetTimer) clearTimeout(this.resetTimer);
    this.resetTimer = setTimeout(() => {
      this.updateButtonLabel(false);
    }, 1800);
  }
}

export function registerOlymposCopyChip(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('olympos-copy-chip')) {
    customElements.define('olympos-copy-chip', OlymposCopyChipElement);
  }
}
