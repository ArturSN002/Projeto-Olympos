/**
 * OlymposSignals — Motor de Reatividade Baseado em Signals (@preact/signals-core pattern)
 * Hub Olympos V5.9 — SMEB Ceará-Mirim/RN
 */
export interface ReactiveSignal<T> {
  value: T;
  peek: () => T;
  subscribe: (callback: (v: T) => void) => () => void;
  readonly subscribersCount: number;
}

export function signal<T>(initialValue: T): ReactiveSignal<T> {
  let _value = initialValue;
  const subscribers = new Set<(v: T) => void>();

  function read(): T {
    return _value;
  }

  function write(newValue: T): void {
    if (_value !== newValue) {
      _value = newValue;
      const snapshot = Array.from(subscribers);
      for (let i = 0; i < snapshot.length; i++) {
        try {
          snapshot[i](_value);
        } catch (err) {
          console.error('[Signals] Erro no subscriber:', err);
        }
      }
    }
  }

  return {
    get value() {
      return read();
    },
    set value(v: T) {
      write(v);
    },
    peek(): T {
      return _value;
    },
    subscribe(callback: (v: T) => void): () => void {
      subscribers.add(callback);
      try {
        callback(_value);
      } catch (err) {
        console.error('[Signals] Erro na subscrição inicial:', err);
      }
      return function unsubscribe() {
        subscribers.delete(callback);
      };
    },
    get subscribersCount(): number {
      return subscribers.size;
    }
  };
}

export function computed<T>(fn: () => T) {
  const s = signal<T>(fn());
  return {
    get value(): T {
      return fn();
    },
    subscribe: s.subscribe,
    peek(): T {
      return fn();
    }
  };
}

export function effect(fn: () => void | (() => void)): () => void {
  let cleanup: void | (() => void);
  function run(): void {
    if (typeof cleanup === 'function') {
      try {
        cleanup();
      } catch {
        // ignore cleanup error
      }
    }
    cleanup = fn();
  }
  run();
  return function stopEffect(): void {
    if (typeof cleanup === 'function') {
      try {
        cleanup();
      } catch {
        // ignore cleanup error
      }
    }
  };
}

export type TicketRecord = Record<string, any>;

const ticketsSignal = signal<TicketRecord[]>([]);
const filterUrgenciaSignal = signal<string>('TODOS');
const filterSetorSignal = signal<string>('TODOS');
const filterStatusSignal = signal<string>('ABERTOS');
const filterInepSignal = signal<string>('');
const filterProtocoloEntradaSignal = signal<string>('');
const searchQuerySignal = signal<string>('');

function parseDateSafe(val: unknown): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  const s = String(val).trim();
  if (s.includes('T') || s.endsWith('Z')) {
    return new Date(s);
  }
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2}))?/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10) - 1;
    const year = parseInt(dmy[3], 10);
    const hour = dmy[4] ? parseInt(dmy[4], 10) : 8;
    const min = dmy[5] ? parseInt(dmy[5], 10) : 0;
    return new Date(year, month, day, hour, min, 0);
  }
  return new Date(s);
}

function isUrgentOriginal(ticket: TicketRecord | null | undefined): boolean {
  if (!ticket) return false;
  if (ticket.urgencia === true || ticket.urgente_solicitado === true || ticket.urgente === true) {
    return true;
  }
  const val =
    ticket.urgencia != null
      ? ticket.urgencia
      : ticket.urgente_solicitado != null
        ? ticket.urgente_solicitado
        : ticket.urgente || '';
  const norm = String(val).trim().toLowerCase();
  return norm === 'sim' || norm === 'true' || norm === '1';
}

function computeTicketState(ticket: TicketRecord, nowDt?: Date | string | number): TicketRecord {
  const item = Object.assign({}, ticket);
  const now = nowDt ? parseDateSafe(nowDt) : new Date();
  const criadoEm = parseDateSafe(item.criado_em || item.carimbo_data_hora || item.created_at || item.data_abertura);
  const diffMs = Math.max(0, now.getTime() - criadoEm.getTime());
  const idadeHoras = diffMs / (1000 * 3600);

  const isOrigUrgent = isUrgentOriginal(item);
  const statusUpper = String(item.status || '').toUpperCase();
  const isLido = !!(
    item.lido_em ||
    item.lido ||
    statusUpper === 'EM_ANDAMENTO' ||
    statusUpper === 'EM_ATENDIMENTO' ||
    statusUpper === 'RESOLVIDO'
  );
  const isFinalizado = !!(item.finalizado_em || statusUpper === 'RESOLVIDO' || statusUpper === 'CONCLUIDO');

  const escalonado = !isOrigUrgent && !isLido && !isFinalizado && idadeHoras >= 24;
  const urgenciaAtiva = isOrigUrgent || escalonado;

  item.urgencia_ativa = urgenciaAtiva;
  item.urgente = urgenciaAtiva;
  item.escalonado_24h = escalonado;
  item.horas_em_aberto = Math.round(idadeHoras * 10) / 10;
  item.idade_horas = item.horas_em_aberto;

  return item;
}

function sortChronologicalAsc(list: TicketRecord[]): TicketRecord[] {
  return list.toSorted((a, b) => {
    const da = parseDateSafe(a.criado_em || a.carimbo_data_hora || a.created_at || a.data_abertura).getTime();
    const db = parseDateSafe(b.criado_em || b.carimbo_data_hora || b.created_at || b.data_abertura).getTime();
    return da - db;
  });
}

function loadTickets(tickets: TicketRecord[]): void {
  const sorted = sortChronologicalAsc(Array.isArray(tickets) ? tickets : []);
  ticketsSignal.value = sorted;
}

function addTicket(ticket: TicketRecord): void {
  if (!ticket) return;
  const current = ticketsSignal.peek().slice();
  current.push(ticket);
  ticketsSignal.value = sortChronologicalAsc(current);
}

function updateTicket(id: string | number, patch: Partial<TicketRecord>): void {
  const current = ticketsSignal.peek().slice();
  const idx = current.findIndex((t) => String(t.id) === String(id));
  if (idx !== -1) {
    current[idx] = Object.assign({}, current[idx], patch);
    ticketsSignal.value = sortChronologicalAsc(current);
  }
}

function getActiveQueue(nowDt?: Date | string | number): TicketRecord[] {
  const list = ticketsSignal.value;
  const result: TicketRecord[] = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t.status === 'RESOLVIDO' || t.status === 'CONCLUIDO') {
      continue;
    }
    result.push(computeTicketState(t, nowDt));
  }
  return result;
}

function getFilteredTickets(nowDt?: Date | string | number): TicketRecord[] {
  const rawList = ticketsSignal.value;
  const urgFilter = filterUrgenciaSignal.value;
  const setorFilter = filterSetorSignal.value;
  const statusFilter = filterStatusSignal.value;
  const inepFilter = (filterInepSignal.value || '').trim();
  const protoFilter = (filterProtocoloEntradaSignal.value || '').trim();
  const query = (searchQuerySignal.value || '').trim().toLowerCase();

  const filtered: TicketRecord[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const enriched = computeTicketState(rawList[i], nowDt);

    const status = String(enriched.status || 'ABERTO').toUpperCase();
    if (statusFilter === 'ABERTOS') {
      if (status === 'RESOLVIDO' || status === 'CONCLUIDO') continue;
    } else if (statusFilter === 'EM_ATENDIMENTO') {
      if (status !== 'EM_ATENDIMENTO' && status !== 'EM_ANDAMENTO') continue;
    } else if (statusFilter === 'CONCLUIDOS') {
      if (status !== 'RESOLVIDO' && status !== 'CONCLUIDO') continue;
    }

    if (urgFilter === 'URGENTE') {
      if (!enriched.urgencia_ativa) continue;
    } else if (urgFilter === 'PADRAO') {
      if (enriched.urgencia_ativa) continue;
    }

    if (setorFilter && setorFilter !== 'TODOS') {
      const tSetor = String(enriched.setor || '').toLowerCase();
      if (tSetor !== setorFilter.toLowerCase()) continue;
    }

    if (inepFilter) {
      const matchInep =
        String(enriched.codigo_inep || '').trim() === inepFilter ||
        (inepFilter === 'esc_000' && String(enriched.escola_id || '').trim() === 'esc_000');
      if (!matchInep) continue;
    }

    if (protoFilter) {
      if (String(enriched.protocolo_entrada_id || '').trim() !== protoFilter) continue;
    }

    if (query) {
      const haystack = [
        enriched.id,
        enriched.numero_protocolo,
        enriched.nome,
        enriched.nome_completo,
        enriched.email,
        enriched.email_solicitante,
        enriched.setor,
        enriched.assunto_tipo,
        enriched.justificativa,
        enriched.descricao,
        enriched.codigo_inep,
        enriched.escola_id,
        enriched.categoria_operacional,
        enriched.protocolo_entrada_id,
        enriched.dia_entrega,
        enriched.data_limite_entrega,
        enriched.dia_entrega_solicitado
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(query)) continue;
    }

    filtered.push(enriched);
  }

  return filtered;
}

export const OlymposSignals = {
  signal,
  computed,
  effect,
  tickets: ticketsSignal,
  filterUrgencia: filterUrgenciaSignal,
  filterSetor: filterSetorSignal,
  filterStatus: filterStatusSignal,
  filterInep: filterInepSignal,
  filterProtocoloEntrada: filterProtocoloEntradaSignal,
  searchQuery: searchQuerySignal,
  loadTickets,
  load_tickets: loadTickets,
  addTicket,
  add_ticket: addTicket,
  updateTicket,
  getActiveQueue,
  get_active_queue: getActiveQueue,
  getFilteredTickets,
  subscribe(callback: (v: TicketRecord[]) => void): () => void {
    return ticketsSignal.subscribe(callback);
  }
};

if (typeof window !== 'undefined') {
  window.OlymposSignals = OlymposSignals;
}

export default OlymposSignals;
