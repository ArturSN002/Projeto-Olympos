/**
 * Hub Olympos V6.3.5 — Web Component <olympos-datepicker>
 * Aprimora <input type="date"> com popup calendário (vanilla-calendar-pro lazy),
 * suporte a seleção de intervalo via atributo range-end e posicionamento Floating UI.
 */

import { OlymposIcons } from '../core/icons';

export class OlymposDatePickerElement extends HTMLElement {
  private startInput: HTMLInputElement | null = null;
  private triggerBtn: HTMLButtonElement | null = null;
  private popoverEl: HTMLDivElement | null = null;
  private calInstance: { destroy?: () => void } | null = null;
  private stopFloating: (() => void) | null = null;
  private isOpen = false;
  private initialized = false;
  private boundOutsideClick: ((e: Event) => void) | null = null;
  private boundKeyDown: ((e: KeyboardEvent) => void) | null = null;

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
    const input = this.querySelector('input[type="date"]') as HTMLInputElement | null;
    if (!input) return false;
    this.initialized = true;
    this.startInput = input;
    this.classList.add('olympos-dp-host');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'olympos-dp-trigger';
    btn.setAttribute('aria-label', `Abrir seletor de data para ${input.getAttribute('aria-label') || input.labels?.[0]?.textContent?.trim() || 'data'}`);
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('data-tooltip', this.hasAttribute('range-end') ? 'Selecionar intervalo no calendário' : 'Abrir calendário visual');
    btn.innerHTML = OlymposIcons.ui('calendar');
    this.triggerBtn = btn;

    this.appendChild(btn);

    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (this.isOpen) {
        this.closePopover();
      } else {
        void this.openPopover();
      }
    });
    return true;
  }

  disconnectedCallback(): void {
    this.closePopover();
  }

  private getEndInput(): HTMLInputElement | null {
    const endId = (this.getAttribute('range-end') || '').trim();
    if (!endId) return null;
    return document.getElementById(endId) as HTMLInputElement | null;
  }

  async openPopover(): Promise<void> {
    if (this.isOpen || !this.startInput || !this.triggerBtn) return;
    this.isOpen = true;
    this.triggerBtn.setAttribute('aria-expanded', 'true');

    const pop = document.createElement('div');
    pop.className = 'olympos-dp-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Seletor de Data');

    const calMount = document.createElement('div');
    calMount.className = 'olympos-dp-cal-inner';
    pop.appendChild(calMount);
    document.body.appendChild(pop);
    this.popoverEl = pop;

    try {
      const [{ Calendar, months, annotations }, { autoUpdate, computePosition, flip, offset, shift }] =
        await Promise.all([
          import('vanilla-calendar-pro'),
          import('@floating-ui/dom'),
          import('vanilla-calendar-pro/styles/index.css'),
        ]);

      if (!this.isOpen || !document.body.contains(pop) || !this.startInput) return;

      const endInput = this.getEndInput();
      const isRange = Boolean(endInput);
      const startVal = this.startInput.value;
      const endVal = endInput?.value || '';
      const selectedDates: string[] = [];
      if (startVal) selectedDates.push(startVal);
      if (endVal && endVal !== startVal) selectedDates.push(endVal);

      const currentTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

      const cal = new Calendar(calMount, {
        extensions: [months, annotations],
        type: 'default',
        locale: {
          months: {
            long: [
              'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
              'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
            ],
            short: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
          },
          weekdays: {
            long: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'],
            short: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
          },
        },
        selectedTheme: currentTheme,
        selectionDatesMode: isRange ? 'multiple-ranged' : 'single',
        selectedDates,
        onClickDate: (self) => {
          const picked = (self.context.selectedDates || []).toSorted();
          if (!picked.length || !this.startInput) return;
          if (isRange && endInput) {
            this.startInput.value = picked[0];
            this.startInput.dispatchEvent(new Event('input', { bubbles: true }));
            this.startInput.dispatchEvent(new Event('change', { bubbles: true }));
            if (picked.length >= 2) {
              endInput.value = picked[picked.length - 1];
              endInput.dispatchEvent(new Event('input', { bubbles: true }));
              endInput.dispatchEvent(new Event('change', { bubbles: true }));
              setTimeout(() => this.closePopover(), 120);
            }
          } else {
            this.startInput.value = picked[0];
            this.startInput.dispatchEvent(new Event('input', { bubbles: true }));
            this.startInput.dispatchEvent(new Event('change', { bubbles: true }));
            setTimeout(() => this.closePopover(), 90);
          }
        },
      });

      this.calInstance = cal;
      cal.init();

      this.stopFloating = autoUpdate(this.startInput, pop, () => {
        if (!this.startInput || !pop) return;
        void computePosition(this.startInput, pop, {
          strategy: 'fixed',
          placement: 'bottom-start',
          middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8, crossAxis: true })],
        }).then((pos) => {
          pop.style.left = `${Math.round(pos.x)}px`;
          pop.style.top = `${Math.round(pos.y)}px`;
        });
      });

      this.boundOutsideClick = (ev: Event) => {
        const tgt = ev.target as Node | null;
        if (tgt && !pop.contains(tgt) && !this.contains(tgt)) {
          this.closePopover();
        }
      };
      this.boundKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          this.closePopover();
          this.triggerBtn?.focus();
        }
      };

      setTimeout(() => {
        if (!this.isOpen) return;
        if (this.boundOutsideClick) document.addEventListener('pointerdown', this.boundOutsideClick);
        if (this.boundKeyDown) document.addEventListener('keydown', this.boundKeyDown);
      }, 0);
    } catch {
      this.closePopover();
    }
  }

  closePopover(): void {
    this.isOpen = false;
    this.triggerBtn?.setAttribute('aria-expanded', 'false');
    if (this.boundOutsideClick) {
      document.removeEventListener('pointerdown', this.boundOutsideClick);
      this.boundOutsideClick = null;
    }
    if (this.boundKeyDown) {
      document.removeEventListener('keydown', this.boundKeyDown);
      this.boundKeyDown = null;
    }
    if (this.stopFloating) {
      try {
        this.stopFloating();
      } catch {
        // ignora
      }
      this.stopFloating = null;
    }
    if (this.calInstance && typeof this.calInstance.destroy === 'function') {
      try {
        this.calInstance.destroy();
      } catch {
        // ignora
      }
      this.calInstance = null;
    }
    if (this.popoverEl) {
      this.popoverEl.remove();
      this.popoverEl = null;
    }
  }
}

export function registerOlymposDatePicker(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('olympos-datepicker')) {
    customElements.define('olympos-datepicker', OlymposDatePickerElement);
  }
}
