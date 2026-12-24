/**
 * Hub Olympos — Módulo Calendário: Utilitários e Exportador iCal (.ics) RFC 5545
 * Secretaria Municipal de Educação Básica (SMEB de Ceará-Mirim/RN)
 */

export interface CalendarioSabadoLetivo {
  data: string;
  tema: string;
}

export interface CalendarioBimestre {
  id: number;
  numeroRomano: string;
  titulo: string;
  dataInicio: string;
  dataFim: string;
  diasLetivos: number;
  distribuicaoMeses: string;
  sabadosLetivos: CalendarioSabadoLetivo[];
  marcos: string[];
}

export interface CalendarioRecesso {
  dataInicio: string;
  dataFim: string;
  dias: number;
  descricao: string;
}

export interface CalendarioEvento {
  id: string;
  ano?: number;
  dataInicio: string;
  dataFim: string;
  titulo: string;
  descricao: string;
  categoria: string;
  letivo: boolean;
  bimestre?: number;
  tipoFeriado?: string;
  setor?: string;
  horario?: string;
  local?: string;
  publicoAlvo?: string;
  cor?: string;
  icone?: string;
  custom?: boolean;
  status?: string;
  concluidoEm?: string | null;
  updated_at?: string;
  tipoImpactoOperacional?:
    | 'NENHUM'
    | 'MUDANCA_HORARIO'
    | 'DIA_SEM_AULA'
    | 'FERIADO_MUNICIPAL'
    | 'CALENDARIO_UNIVERSITARIO'
    | 'FORMACAO_PEDAGOGICA';
  cargaHorariaHoras?: number | null;
  dataRetornoNormal?: string | null;
  codigosInepAfetados?: string[];
}

export interface CalendarioAnoData {
  ano: number;
  status: string;
  statusDescricao: string;
  totalDiasLetivos: number;
  metaLdb: number;
  diasPorMes: Record<number, number>;
  bimestres: CalendarioBimestre[];
  recesso: CalendarioRecesso;
  eventos: CalendarioEvento[];
}

export const MESES_NOMES: string[] = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const DIAS_SEMANA_NOMES: string[] = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado',
];

const CORES_CATEGORIA_AGENDA: Record<string, string> = {
  reuniao: '#2563EB',
  capacitacao: '#059669',
  visita_tecnica: '#D97706',
  audiencia: '#DB2777',
  agenda_intersetorial: '#7C3AED',
};

export function obterCorCategoriaEvento(cat?: string): string {
  const key = String(cat || 'agenda_intersetorial').trim();
  return CORES_CATEGORIA_AGENDA[key] || CORES_CATEGORIA_AGENDA.agenda_intersetorial;
}

export function ehCategoriaAgendaCustom(cat?: string): boolean {
  return (
    cat === 'agenda_intersetorial' ||
    cat === 'reuniao' ||
    cat === 'capacitacao' ||
    cat === 'visita_tecnica' ||
    cat === 'audiencia'
  );
}

export function padZero(num: number): string {
  return num < 10 ? '0' + num : String(num);
}

export function escapeHtml(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(str?: string | null): string {
  return escapeHtml(str);
}

export function formatarCategoriaLabel(cat: string): string {
  const labels: Record<string, string> = {
    todos: 'Todos os Eventos',
    letivo: 'Dias Letivos',
    feriado: 'Feriados / Recessos',
    matricula: 'Matrículas',
    jornada: 'Jornadas Pedagógicas',
    sabado_letivo: 'Sábados Letivos',
    exame: 'Exames & Avaliações',
    comemorativa: 'Semanas Comemorativas',
    agenda_intersetorial: 'Agenda Intersetorial',
    reuniao: 'Reunião Setorial',
    capacitacao: 'Capacitação / Formação',
    visita_tecnica: 'Visita Técnica',
    audiencia: 'Audiência Pública',
  };
  return labels[cat] || cat;
}

export function formatarDataCurta(dataIso?: string): string {
  if (!dataIso) return '';
  const p = dataIso.split('-');
  return p[2] + '/' + p[1];
}

export function formatarDataExtensa(dataIso?: string): string {
  if (!dataIso) return '';
  const p = dataIso.split('-');
  const d = parseInt(p[2], 10);
  const m = parseInt(p[1], 10) - 1;
  return d + ' de ' + (MESES_NOMES[m] || '');
}

export function formatarPeriodoEvento(inicio?: string, fim?: string): string {
  if (!inicio) return '';
  if (inicio === fim || !fim) {
    return formatarDataExtensa(inicio);
  }
  return formatarDataCurta(inicio) + ' a ' + formatarDataCurta(fim);
}

export function obterMesDeData(dataIso?: string): number {
  if (!dataIso) return 0;
  const partes = dataIso.split('-');
  return parseInt(partes[1], 10) - 1;
}

export function formatarIcalDate(dataIso: string): string {
  return dataIso.replace(/-/g, '');
}

export function formatarIcalDateFimExclusiva(dataIso: string): string {
  // RFC 5545 requer que DTEND para eventos de dia inteiro seja o dia seguinte à data final inclusiva
  const partes = dataIso.split('-');
  const ano = parseInt(partes[0], 10);
  const mes = parseInt(partes[1], 10) - 1;
  const dia = parseInt(partes[2], 10);
  const nextDay = new Date(ano, mes, dia + 1);
  const y = nextDay.getFullYear();
  const m = padZero(nextDay.getMonth() + 1);
  const d = padZero(nextDay.getDate());
  return '' + y + m + d;
}

export function formatarIcalTimestamp(d: Date): string {
  return (
    '' +
    d.getUTCFullYear() +
    padZero(d.getUTCMonth() + 1) +
    padZero(d.getUTCDate()) +
    'T' +
    padZero(d.getUTCHours()) +
    padZero(d.getUTCMinutes()) +
    padZero(d.getUTCSeconds()) +
    'Z'
  );
}

export function sanitizarIcalTexto(str?: string): string {
  if (!str) return '';
  return str
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Gera e dispara o download do arquivo .ics do calendário oficial/planejado
 */
export function exportarCalendarioIcal(
  selectedYear: number,
  dados: CalendarioAnoData,
  todosEventos: CalendarioEvento[]
): void {
  const agora = new Date();
  const dtStamp = formatarIcalTimestamp(agora);

  const linhas: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SMEB Ceara-Mirim//Hub Olympos Calendario Escolar//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Calendário Escolar SMEB Ceará-Mirim ' + selectedYear,
    'X-WR-TIMEZONE:America/Fortaleza',
    'X-WR-CALDESC:Calendário Escolar Oficial (' +
      dados.totalDiasLetivos +
      ' dias letivos) - Secretaria Municipal de Educação Básica de Ceará-Mirim/RN',
  ];

  todosEventos.forEach((ev) => {
    const uid = 'evt-' + selectedYear + '-' + ev.id + '@olympos.smeb.cearamirim.rn.gov.br';
    const dtStart = formatarIcalDate(ev.dataInicio);
    const dtEnd = formatarIcalDateFimExclusiva(ev.dataFim || ev.dataInicio);

    linhas.push('BEGIN:VEVENT');
    linhas.push('UID:' + uid);
    linhas.push('DTSTAMP:' + dtStamp);
    linhas.push('DTSTART;VALUE=DATE:' + dtStart);
    linhas.push('DTEND;VALUE=DATE:' + dtEnd);
    linhas.push('SUMMARY:' + sanitizarIcalTexto(ev.titulo));
    const descPartes: string[] = [];
    if (ev.descricao) descPartes.push(ev.descricao);
    if (ev.setor) descPartes.push('Responsável: ' + ev.setor);
    if (ev.horario) descPartes.push('Horário: ' + ev.horario);
    if (ev.local) descPartes.push('Local: ' + ev.local);
    linhas.push('DESCRIPTION:' + sanitizarIcalTexto(descPartes.join(' | ')));
    linhas.push('LOCATION:' + sanitizarIcalTexto(ev.local || 'Ceará-Mirim - RN'));
    linhas.push(
      'CATEGORIES:' + sanitizarIcalTexto(formatarCategoriaLabel(ev.categoria) + (ev.setor ? ',' + ev.setor : ''))
    );
    linhas.push('STATUS:CONFIRMED');
    linhas.push('TRANSP:' + (ev.letivo ? 'OPAQUE' : 'TRANSPARENT'));
    linhas.push('END:VEVENT');
  });

  linhas.push('END:VCALENDAR');

  const icsContent = linhas.join('\r\n') + '\r\n';

  try {
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const downloadLink = document.createElement('a');
    downloadLink.href = url;
    downloadLink.download = 'calendario_escolar_smeb_' + selectedYear + '.ics';
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    URL.revokeObjectURL(url);

    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Calendário ' + selectedYear + ' exportado com sucesso (.ics)!');
    }
  } catch (err) {
    console.error('[calendario/icsExport] Falha ao exportar iCal:', err);
    if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
      window.OlymposApp.showToast('Erro ao exportar arquivo .ics');
    }
  }
}
