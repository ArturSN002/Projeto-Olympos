/**
 * Hub Olympos V6.3.5 — Adaptador Lazy Vanilla Calendar Pro + <olympos-calendar>
 * Substitui FullCalendar v6 (Opção A) reduzindo ~70% do chunk de calendário.
 * Rigor LDB: 203 dias letivos oficiais imutáveis; popups descritivos por faixa.
 */
import type { Calendar, Options, Popups, Range } from 'vanilla-calendar-pro';
import type { CalendarioEvento } from './icsExport';

export type VanillaCalendarViewMode = 'default' | 'multiple' | 'year';

export interface MountVanillaCalendarOptions {
  containerEl: HTMLElement;
  year: number;
  month: number;
  events: CalendarioEvento[];
  viewMode?: VanillaCalendarViewMode;
  onSelectDay: (dateStr: string) => void;
  onNavigate?: (year: number, month: number, viewMode: VanillaCalendarViewMode) => void;
}

export class OlymposCalendarElement extends HTMLElement {
  connectedCallback(): void {
    if (!this.querySelector('.olympos-vc-inner')) {
      const inner = document.createElement('div');
      inner.className = 'olympos-vc-inner';
      this.appendChild(inner);
    }
  }
}

export function registerOlymposCalendar(): void {
  if (typeof customElements !== 'undefined' && !customElements.get('olympos-calendar')) {
    customElements.define('olympos-calendar', OlymposCalendarElement);
  }
}

const CATEGORY_MODIFIER: Record<string, string> = {
  feriado: 'vc-cat-feriado',
  recesso: 'vc-cat-recesso',
  sabado_letivo: 'vc-cat-sabado',
  jornada: 'vc-cat-jornada',
  matricula: 'vc-cat-matricula',
  exame: 'vc-cat-exame',
  agenda_intersetorial: 'vc-cat-agenda',
  reuniao: 'vc-cat-agenda',
  capacitacao: 'vc-cat-agenda',
  letivo: 'vc-cat-letivo',
};

let calendarInstance: Calendar | null = null;
let innerMountEl: HTMLElement | null = null;
let currentViewMode: VanillaCalendarViewMode = 'default';
let themeObserver: MutationObserver | null = null;

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPopupsAndHolidays(events: CalendarioEvento[]): {
  popups: Record<string, { modifier?: string; html?: string }>;
  holidays: string[];
} {
  const popups: Record<string, { modifier?: string; html?: string }> = {};
  const holidaysSet = new Set<string>();

  const sorted = (events || []).toSorted((a, b) => {
    const aCustom = a.custom ? 1 : 0;
    const bCustom = b.custom ? 1 : 0;
    return aCustom - bCustom;
  });

  for (const ev of sorted) {
    const start = String(ev.dataInicio || '').slice(0, 10);
    const end = String(ev.dataFim || ev.dataInicio || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) continue;

    const key = /^\d{4}-\d{2}-\d{2}$/.test(end) && end > start ? `${start}:${end}` : start;
    const cat = String(ev.categoria || 'letivo').toLowerCase();
    const mod = CATEGORY_MODIFIER[cat] || 'vc-cat-letivo';

    if (cat === 'feriado' && key === start) {
      holidaysSet.add(start);
    }

    const line = `<div><strong>${esc(ev.titulo)}</strong>${ev.setor ? ` <small>(${esc(ev.setor)})</small>` : ''}</div>`;
    const prev = popups[key];
    if (prev) {
      popups[key] = {
        modifier: ev.custom ? 'vc-cat-agenda' : mod,
        html: `${prev.html || ''}${line}`,
      };
    } else {
      popups[key] = { modifier: mod, html: line };
    }
  }

  return { popups, holidays: Array.from(holidaysSet) };
}

function ensureThemeObserver(): void {
  if (themeObserver || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  themeObserver = new MutationObserver(() => {
    if (!calendarInstance) return;
    const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    try {
      calendarInstance.set({ selectedTheme: theme });
    } catch {
      // ignora
    }
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
}

export async function mountOrUpdateVanillaCalendar(
  opts: MountVanillaCalendarOptions,
): Promise<boolean> {
  registerOlymposCalendar();

  let inner = opts.containerEl.querySelector('.olympos-vc-inner') as HTMLElement | null;
  if (!inner) {
    inner = document.createElement('div');
    inner.className = 'olympos-vc-inner';
    opts.containerEl.appendChild(inner);
  }

  const desiredView: VanillaCalendarViewMode = opts.viewMode || currentViewMode;
  const { popups, holidays } = buildPopupsAndHolidays(opts.events);
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const monthIdx = Math.max(0, Math.min(11, opts.month)) as Range<12>;

  const baseOptions: Options = {
    type: desiredView,
    displayMonthsCount: desiredView === 'multiple' ? 2 : 1,
    locale: 'pt-BR',
    dateMin: '2026-01-01',
    dateMax: '2027-12-31',
    labels: {
      application: 'Calendário escolar',
      navigation: 'Navegação do calendário',
      arrowPrev: { month: 'Mês anterior', year: 'Anos anteriores' },
      arrowNext: { month: 'Próximo mês', year: 'Anos seguintes' },
      month: 'Selecionar mês. Mês atual',
      months: 'Meses',
      year: 'Selecionar ano. Ano atual',
      years: 'Anos',
      week: 'Dias da semana',
      dates: 'Dias do mês',
    },
    selectedTheme: theme,
    selectedYear: opts.year,
    selectedMonth: monthIdx,
    selectedHolidays: holidays,
    selectionDatesMode: 'single',
    selectionMonthsMode: true,
    selectionYearsMode: true,
    enableEdgeDatesOnly: false,
    popups: popups as Popups,
    onClickDate: (self, event) => {
      const target = event.target as HTMLElement | null;
      const cell = target && typeof target.closest === 'function' ? (target.closest('[data-vc-date]') as HTMLElement | null) : null;
      const dateStr = cell?.dataset?.vcDate || self.context.selectedDates?.[0] || '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        opts.onSelectDay(dateStr);
      }
    },
    onClickMonth: (self) => {
      if (currentViewMode === 'year') {
        currentViewMode = 'default';
        try {
          self.set({ type: 'default', displayMonthsCount: 1 });
        } catch {
          // ignora
        }
      }
      opts.onNavigate?.(self.context.selectedYear, self.context.selectedMonth, currentViewMode);
    },
    onClickYear: (self) => {
      opts.onNavigate?.(self.context.selectedYear, self.context.selectedMonth, currentViewMode);
    },
    onClickArrow: (self) => {
      opts.onNavigate?.(self.context.selectedYear, self.context.selectedMonth, currentViewMode);
    },
  };

  if (calendarInstance && innerMountEl === inner) {
    currentViewMode = desiredView;
    try {
      calendarInstance.set(baseOptions);
      return true;
    } catch {
      destroyVanillaCalendar();
    }
  }

  destroyVanillaCalendar();

  const [{ Calendar, months, annotations }] = await Promise.all([
    import('vanilla-calendar-pro'),
    import('vanilla-calendar-pro/styles/index.css'),
  ]);

  inner.replaceChildren();
  const mountNode = document.createElement('div');
  inner.appendChild(mountNode);
  innerMountEl = inner;
  currentViewMode = desiredView;

  calendarInstance = new Calendar(mountNode, {
    ...baseOptions,
    extensions: [months, annotations],
  });
  calendarInstance.init();
  ensureThemeObserver();
  return true;
}

export function setVanillaCalendarViewMode(viewName: VanillaCalendarViewMode): void {
  currentViewMode = viewName;
  if (!calendarInstance) return;
  try {
    calendarInstance.set({
      type: viewName,
      displayMonthsCount: viewName === 'multiple' ? 2 : 1,
    });
  } catch {
    // ignora
  }
}

export function destroyVanillaCalendar(): void {
  if (calendarInstance) {
    try {
      calendarInstance.destroy();
    } catch {
      // ignora
    }
    calendarInstance = null;
  }
  innerMountEl = null;
}
