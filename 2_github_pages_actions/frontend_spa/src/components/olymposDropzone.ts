/**
 * Hub Olympos V6.3.5 — Web Component <olympos-dropzone>
 * Aprimora qualquer <input type="file"> interno com arrastar-e-soltar,
 * validação prévia (MIME / tamanho máx.), preview de imagem e limpeza rápida.
 */

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export class OlymposDropzoneElement extends HTMLElement {
  private inputEl: HTMLInputElement | null = null;
  private statusEl: HTMLDivElement | null = null;
  private previewUrl: string | null = null;
  private initialized = false;

  connectedCallback(): void {
    if (this.initialized) return;
    if (!this.setup()) {
      queueMicrotask(() => {
        if (!this.initialized && this.isConnected) {
          this.setup();
        }
      });
    }
  }

  private setup(): boolean {
    if (this.initialized) return true;
    const input = this.querySelector('input[type="file"]') as HTMLInputElement | null;
    if (!input) return false;
    this.initialized = true;
    this.inputEl = input;

    const isCompact = this.getAttribute('compact') === 'true';
    const labelHint = this.getAttribute('hint') || 'Arraste um arquivo ou clique para selecionar';
    const acceptAttr = input.getAttribute('accept') || '';

    input.classList.add('olympos-dropzone-native-input');

    const zone = document.createElement('div');
    zone.className = isCompact ? 'olympos-dropzone-box is-compact' : 'olympos-dropzone-box';
    zone.setAttribute('tabindex', '0');
    zone.setAttribute('role', 'button');
    zone.setAttribute('aria-label', labelHint);

    const promptRow = document.createElement('div');
    promptRow.className = 'olympos-dropzone-prompt';
    promptRow.innerHTML =
      `<span class="olympos-dropzone-title">${labelHint}</span>` +
      (acceptAttr ? `<span class="olympos-dropzone-accept">${acceptAttr}</span>` : '');

    const status = document.createElement('div');
    status.className = 'olympos-dropzone-status hidden';

    zone.appendChild(promptRow);
    zone.appendChild(status);
    this.statusEl = status;

    this.insertBefore(zone, input);

    zone.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('.olympos-dropzone-clear')) return;
      input.click();
    });

    zone.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        input.click();
      }
    });

    zone.addEventListener('dragenter', (ev) => {
      ev.preventDefault();
      zone.classList.add('is-drag-over');
    });
    zone.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      zone.classList.add('is-drag-over');
    });
    zone.addEventListener('dragleave', () => {
      zone.classList.remove('is-drag-over');
    });
    zone.addEventListener('drop', (ev) => {
      ev.preventDefault();
      zone.classList.remove('is-drag-over');
      const files = ev.dataTransfer?.files;
      if (!files || !files.length) return;
      this.assignFiles(files);
    });

    input.addEventListener('change', () => {
      this.validateAndRenderPreview();
    });
    return true;
  }

  disconnectedCallback(): void {
    this.revokePreview();
  }

  private revokePreview(): void {
    if (this.previewUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(this.previewUrl);
      } catch {
        // ignora
      }
    }
    this.previewUrl = null;
  }

  private assignFiles(files: FileList): void {
    if (!this.inputEl) return;
    if (typeof DataTransfer !== 'undefined') {
      const dt = new DataTransfer();
      Array.from(files).forEach((f) => dt.items.add(f));
      this.inputEl.files = dt.files;
    }
    this.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  }

  private validateAndRenderPreview(): void {
    if (!this.inputEl || !this.statusEl) return;
    this.revokePreview();

    const file = this.inputEl.files?.[0];
    if (!file) {
      this.statusEl.classList.add('hidden');
      this.statusEl.replaceChildren();
      return;
    }

    const maxMb = Math.max(1, Number(this.getAttribute('max-mb') || 5) || 5);
    const maxBytes = maxMb * 1024 * 1024;
    if (file.size > maxBytes) {
      this.inputEl.value = '';
      this.statusEl.classList.add('hidden');
      this.statusEl.replaceChildren();
      (window as any).OlymposApp?.showToast?.(
        `Arquivo excede o limite de ${maxMb} MB (${formatBytes(file.size)}).`,
        true,
      );
      return;
    }

    this.statusEl.replaceChildren();
    this.statusEl.classList.remove('hidden');

    if (file.type.startsWith('image/') && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      this.previewUrl = URL.createObjectURL(file);
      const img = document.createElement('img');
      img.className = 'olympos-dropzone-thumb';
      img.src = this.previewUrl;
      img.alt = file.name;
      this.statusEl.appendChild(img);
    }

    const meta = document.createElement('span');
    meta.className = 'olympos-dropzone-filemeta';
    meta.textContent = `${file.name} (${formatBytes(file.size)})`;

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'olympos-dropzone-clear';
    clearBtn.setAttribute('aria-label', 'Remover arquivo selecionado');
    clearBtn.textContent = '×';
    clearBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (this.inputEl) {
        this.inputEl.value = '';
        this.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      this.revokePreview();
      if (this.statusEl) {
        this.statusEl.classList.add('hidden');
        this.statusEl.replaceChildren();
      }
    });

    this.statusEl.appendChild(meta);
    this.statusEl.appendChild(clearBtn);
  }
}

export function registerOlymposDropzone(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('olympos-dropzone')) {
    customElements.define('olympos-dropzone', OlymposDropzoneElement);
  }
}
