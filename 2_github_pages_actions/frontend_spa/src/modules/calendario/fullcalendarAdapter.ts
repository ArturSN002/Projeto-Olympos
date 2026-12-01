/**
 * Hub Olympos V6.3 — Adaptador Lazy FullCalendar v6 (#calendario)
 * Carregado exclusivamente via import() dinâmico (0 B no entry chunk main-*.js).
 * Rigor LDB: eventos oficiais dos 203 dias letivos são estritamente read-only;
 * somente compromissos custom da Agenda Intersetorial permitem drag-and-drop.
 */
import type { Calendar, EventInput } from '@fullcalendar/core';
import type { CalendarioEvento } from './icsExport';

export type FullCalendarViewName =
  | 'dayGridMonth'
  | 'timeGridWeek'
  | 'timeGridDay'
  | 'listMonth'
  | 'multiMonthYear';

export interface MountFullCalendarOptions {
  containerEl: HTMLElement;
  year: number;
  month: number;
  events: CalendarioEvento[];
  canEdit: boolean;
  viewMode?: FullCalendarViewName;
  onSelectDay: (dateStr: string) => void;
  onDatesChange?: (year: number, month: number, viewType: FullCalendarViewName) => void;
  onRescheduleCustomEvent?: (
    ev: CalendarioEvento,
    newStartDate: string,
    newEndDate: string,
  ) => boolean | Promise<boolean>;
}

let calendarInstance: Calendar | null = null;
let currentMountEl: HTMLElement | null = null;
let currentViewMode: FullCalendarViewName = 'dayGridMonth';
let suppressDatesCallback = false;

const CATEGORY_COLORS: Record<string, { bg: string; text: string }> = {
  feriado: { bg: '#dc2626', text: '#ffffff' },
  recesso: { bg: '#d97706', text: '#ffffff' },
  sabado_letivo: { bg: '#7c3aed', text: '#ffffff' },
  jornada: { bg: '#0891b2', text: '#ffffff' },
  matricula: { bg: '#059669', text: '#ffffff' },
  exame: { bg: '#db2777', text: '#ffffff' },
  agenda_intersetorial: { bg: '#1d4ed8', text: '#ffffff' },
  reuniao: { bg: '#2563eb', text: '#ffffff' },
  capacitacao: { bg: '#0d9488', text: '#ffffff' },
  letivo: { bg: '#334155', text: '#ffffff' },
};

function addOneDayIso(dateStr: string): string {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1));
  return dt.toISOString().slice(0, 10);
}

function subtractOneDayIso(dateStr: string): string {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - 1));
  return dt.toISOString().slice(0, 10);
}

function formatDateLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toFullCalendarEvents(events: CalendarioEvento[], canEdit: boolean): EventInput[] {
  return (events || []).map((ev, idx) => {
    const startStr = String(ev.dataInicio || '').slice(0, 10);
    const endRaw = String(ev.dataFim || ev.dataInicio || '').slice(0, 10);
    const isCustomAgenda = Boolean(ev.custom);
    const editable = Boolean(isCustomAgenda && canEdit);
    const palette = CATEGORY_COLORS[String(ev.categoria || '').toLowerCase()] || CATEGORY_COLORS.letivo;

    // FullCalendar allDay `end` é exclusivo; soma +1 dia quando multi-dia ou inclusivo
    const endExclusive = endRaw >= startStr ? addOneDayIso(endRaw) : addOneDayIso(startStr);

    return {
      id: ev.id || `cal-ev-${idx}-${startStr}`,
      title: ev.titulo,
      start: startStr,
      end: endExclusive,
      allDay: true,
      editable,
      startEditable: editable,
      durationEditable: false,
      backgroundColor: palette.bg,
      borderColor: palette.bg,
      textColor: palette.text,
      classNames: editable ? ['fc-event-custom-draggable'] : ['fc-event-ldb-locked'],
      extendedProps: {
        rawEvent: ev,
        isCustomAgenda,
      },
    };
  });
}

export async function mountOrUpdateFullCalendar(opts: MountFullCalendarOptions): Promise<boolean> {
  const targetDateStr = `${opts.year}-${String(opts.month + 1).padStart(2, '0')}-01`;
  const desiredView = opts.viewMode || currentViewMode;
  const fcEvents = toFullCalendarEvents(opts.events, opts.canEdit);

  if (calendarInstance && currentMountEl === opts.containerEl) {
    suppressDatesCallback = true;
    try {
      calendarInstance.batchRendering(() => {
        calendarInstance?.removeAllEvents();
        fcEvents.forEach((ev) => {
          calendarInstance?.addEvent(ev);
        });
        if (calendarInstance && calendarInstance.view.type !== desiredView) {
          calendarInstance.changeView(desiredView);
        }
        const curDate = calendarInstance?.getDate();
        if (!curDate || curDate.getFullYear() !== opts.year || curDate.getMonth() !== opts.month) {
          calendarInstance?.gotoDate(targetDateStr);
        }
      });
    } finally {
      suppressDatesCallback = false;
    }
    return true;
  }

  destroyFullCalendar();

  const [
    { Calendar: FullCalendarClass },
    ptBrMod,
    dayGridPlugin,
    timeGridPlugin,
    listPlugin,
    multiMonthPlugin,
    interactionPlugin,
  ] = await Promise.all([
    import('@fullcalendar/core'),
    import('@fullcalendar/core/locales/pt-br'),
    import('@fullcalendar/daygrid'),
    import('@fullcalendar/timegrid'),
    import('@fullcalendar/list'),
    import('@fullcalendar/multimonth'),
    import('@fullcalendar/interaction'),
  ]);

  const ptBrLocale = ptBrMod.default;
  currentMountEl = opts.containerEl;
  currentViewMode = desiredView;

  calendarInstance = new FullCalendarClass(opts.containerEl, {
    plugins: [
      dayGridPlugin.default,
      timeGridPlugin.default,
      listPlugin.default,
      multiMonthPlugin.default,
      interactionPlugin.default,
    ],
    locale: ptBrLocale,
    initialView: desiredView,
    initialDate: targetDateStr,
    headerToolbar: false,
    height: 'auto',
    dayMaxEvents: 3,
    navLinks: false,
    selectable: false,
    editable: false,
    events: fcEvents,
    dateClick: (info) => {
      if (info.dateStr) {
        opts.onSelectDay(info.dateStr.slice(0, 10));
      }
    },
    eventClick: (info) => {
      const start = info.event.start;
      const raw = info.event.extendedProps?.rawEvent as CalendarioEvento | undefined;
      const dateStr = raw?.dataInicio || (start ? formatDateLocalIso(start) : '');
      if (dateStr) {
        opts.onSelectDay(dateStr.slice(0, 10));
      }
    },
    eventDrop: async (info) => {
      const raw = info.event.extendedProps?.rawEvent as CalendarioEvento | undefined;
      const isCustom = Boolean(info.event.extendedProps?.isCustomAgenda && raw?.custom);
      if (!isCustom || !raw || !opts.canEdit || !opts.onRescheduleCustomEvent) {
        info.revert();
        return;
      }
      const newStart = info.event.start ? formatDateLocalIso(info.event.start) : raw.dataInicio;
      const endExclusive = info.event.end ? formatDateLocalIso(info.event.end) : '';
      const newEnd = endExclusive ? subtractOneDayIso(endExclusive) : newStart;
      try {
        const ok = await opts.onRescheduleCustomEvent(raw, newStart, newEnd < newStart ? newStart : newEnd);
        if (!ok) {
          info.revert();
        }
      } catch {
        info.revert();
      }
    },
    datesSet: (info) => {
      if (suppressDatesCallback || !opts.onDatesChange) return;
      const midDate = info.view.currentStart || info.start;
      const vt = info.view.type as FullCalendarViewName;
      currentViewMode = vt;
      if (midDate) {
        opts.onDatesChange(midDate.getFullYear(), midDate.getMonth(), vt);
      }
    },
  });

  suppressDatesCallback = true;
  try {
    calendarInstance.render();
  } finally {
    suppressDatesCallback = false;
  }

  return true;
}

export function setFullCalendarViewMode(viewName: FullCalendarViewName): void {
  currentViewMode = viewName;
  if (!calendarInstance) return;
  suppressDatesCallback = true;
  try {
    calendarInstance.changeView(viewName);
  } finally {
    suppressDatesCallback = false;
  }
}

export function navigateFullCalendarDate(year: number, month: number): void {
  if (!calendarInstance) return;
  suppressDatesCallback = true;
  try {
    calendarInstance.gotoDate(`${year}-${String(month + 1).padStart(2, '0')}-01`);
  } finally {
    suppressDatesCallback = false;
  }
}

export function destroyFullCalendar(): void {
  if (calendarInstance) {
    try {
      calendarInstance.destroy();
    } catch {
      // ignora
    }
    calendarInstance = null;
  }
  currentMountEl = null;
}
