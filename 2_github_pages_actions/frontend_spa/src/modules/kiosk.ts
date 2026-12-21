/**
 * Onda 1 (Sprint 1.3 — Item 1.2): Modo Painel de Gabinete (Kiosk / TV 16:9).
 * Regra LGPD estrita: ZERO PII em qualquer quadrante (apenas protocolo, setor, assunto, status e SLA).
 */

import '../styles/kiosk.css';
import kioskHtml from '../templates/pages/kiosk.html?raw';
import { sanitizarTextoSeguroParaTv } from './comunicacao/kioskSanitizer';

export const routeId = 'kiosk';
export const htmlTemplate = kioskHtml;

const REFRESH_INTERVAL_MS = 120000;
const CACHE_MAX_AGE_MS = 2 * REFRESH_INTERVAL_MS;

interface KioskCachedState {
  prazos: Array<{
    numero_protocolo: string;
    setor: string;
    assunto_tipo: string;
    status: string;
    urgencia: boolean;
    auto_promovido_urgencia: boolean;
    data_limite_entrega: string | null;
    sla_estimado_entrega: string | null;
  }>;
  femurn: Array<{
    data_publicacao: string;
    edicao: string | null;
    codigo_femurn?: string | null;
    ato_tipo: string;
    titulo: string;
  }>;
  agenda: Array<{
    data_inicio: string;
    horario: string | null;
    titulo: string;
    setor: string;
    local: string | null;
  }>;
  mural: Array<{
    id: number;
    titulo: string;
    resumo: string | null;
    tipo: string;
    publicado_em: string;
  }>;
  telemetria: {
    oficios: number | null;
    portarias: number | null;
    pendenciasAbertas: number | null;
    slaPct: number | null;
  };
}

let refreshTimer: ReturnType<typeof setInterval> | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let cacheExpiryTimer: ReturnType<typeof setTimeout> | null = null;
let wakeLockSentinel: any = null;
let hashListenerBound = false;
let lastGoodData: KioskCachedState | null = null;
let versaoConsulta = 0;
let consultaAtual: AbortController | undefined;
// A cada dez segundos avança um bloco se a lista não couber na TV.
function avancarListas(): void {
  if (!document.body.classList.contains('kiosk-mode-active') || document.hidden) return;
  document.querySelectorAll<HTMLElement>('#page-kiosk .kiosk-list').forEach(lista => {
    if (lista.matches(':hover, :focus-within') || lista.scrollHeight <= lista.clientHeight) return;
    const fim = lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 2;
    lista.scrollTop = fim ? 0 : lista.scrollTop + Math.max(1, lista.clientHeight - 55);
  });
}

function esc(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function') {
    return window.OlymposApp.escapeHtml(String(v));
  }
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

import { rotuloAto } from '../core/rotulos';

function textoParaTv(v: string | null | undefined): string {
  return esc(sanitizarTextoSeguroParaTv(v));
}

function formatarDataCurta(iso: string | null | undefined): string {
  if (!iso) return 'Hoje';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(iso);
}

function atualizarRelogio(): void {
  const el = document.getElementById('kioskClock');
  if (!el) return;
  el.textContent = new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

async function solicitarWakeLock(): Promise<void> {
  const pill = document.getElementById('kioskWakeLockPill');
  try {
    const nav = navigator as any;
    if (nav && nav.wakeLock && typeof nav.wakeLock.request === 'function') {
      wakeLockSentinel = await nav.wakeLock.request('screen');
      if (pill) pill.textContent = 'Tela ativa';
      wakeLockSentinel?.addEventListener?.('release', () => {
        if (pill) pill.textContent = 'Tela Ativa: Liberado';
      });
    }
  } catch {
    if (pill) pill.textContent = 'Tela Ativa: Sistema';
  }
}

function liberarWakeLock(): void {
  try {
    if (wakeLockSentinel && typeof wakeLockSentinel.release === 'function') {
      void wakeLockSentinel.release();
    }
  } catch {}
  wakeLockSentinel = null;
}

function sairModoKiosk(): void {
  document.body.classList.remove('kiosk-mode-active');
  versaoConsulta++;
  consultaAtual?.abort();
  limparDadosKiosk();
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
  liberarWakeLock();
  if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
    document.exitFullscreen().catch(() => {});
  }
}

function limparDadosKiosk(): void {
  if (cacheExpiryTimer) clearTimeout(cacheExpiryTimer);
  cacheExpiryTimer = null;
  lastGoodData = null;
  for (const id of ['kioskPrazosList', 'kioskFemurnList', 'kioskAgendaList']) {
    document.getElementById(id)?.replaceChildren();
  }
  for (const id of ['kioskKpiOficios', 'kioskKpiPortarias', 'kioskKpiPendencias', 'kioskKpiSlaRate']) {
    const el = document.getElementById(id);
    if (el) el.textContent = '—';
  }
}

function renderizarQuadrantes(st: KioskCachedState): void {
  const prazosEl = document.getElementById('kioskPrazosList');
  const femurnEl = document.getElementById('kioskFemurnList');
  const agendaEl = document.getElementById('kioskAgendaList');

  if (prazosEl) {
    if (st.prazos.length === 0) {
      prazosEl.innerHTML = '<div class="kiosk-card-sub">Nenhuma pendência aberta na fila operacional.</div>';
    } else {
      prazosEl.innerHTML = st.prazos
        .map((p) => {
          const isUrgent = Boolean(p.urgencia || p.auto_promovido_urgencia);
          const prazo = p.data_limite_entrega ? formatarDataCurta(p.data_limite_entrega) : (p.sla_estimado_entrega || 'Expediente');
          return (
            `<div class="kiosk-card-row${isUrgent ? ' is-urgent' : ''}">` +
              '<div>' +
                `<div class="kiosk-card-main">${[p.numero_protocolo, p.assunto_tipo].filter(Boolean).map((v) => textoParaTv(v)).join(' • ') || 'Pendência sem identificação'}</div>` +
                `<div class="kiosk-card-sub">Setor: ${textoParaTv(p.setor || "Não informado")} • Status: ${textoParaTv(p.status === 'EM_ANALISE' ? 'Em análise' : p.status === 'EM_ANDAMENTO' ? 'Em andamento' : p.status === 'PENDENTE' ? 'Pendente' : p.status)}</div>` +
              '</div>' +
              `<span class="kiosk-status-pill${isUrgent ? ' is-warning' : ''}">${isUrgent ? 'URGENTE • ' : ''}${textoParaTv(prazo)}</span>` +
            '</div>'
          );
        })
        .join('');
    }
  }

  if (femurnEl) {
    if (st.femurn.length === 0) {
      femurnEl.innerHTML = '<div class="kiosk-card-sub">Sem atos FEMURN recentes indexados.</div>';
    } else {
      femurnEl.innerHTML = st.femurn
        .map((f) => (
          '<div class="kiosk-card-row">' +
            '<div>' +
              `<div class="kiosk-card-main">${textoParaTv(f.titulo)}</div>` +
              `<div class="kiosk-card-sub">${textoParaTv(rotuloAto(f.ato_tipo))}${f.edicao && f.edicao !== f.codigo_femurn && !/^(?=.*[a-f])[a-f\d]{8}$/i.test(f.edicao) ? ' • Edição ' + textoParaTv(f.edicao) : ''}</div>` +
            '</div>' +
            `<span class="kiosk-status-pill">${textoParaTv(formatarDataCurta(f.data_publicacao))}</span>` +
          '</div>'
        ))
        .join('');
    }
  }

  if (agendaEl) {
    const agendaRows = st.agenda
      .map((a) => (
        '<div class="kiosk-card-row">' +
          '<div>' +
            `<div class="kiosk-card-main">${textoParaTv(a.titulo)}</div>` +
            `<div class="kiosk-card-sub">${[a.setor, a.local].filter(Boolean).map(v => textoParaTv(v)).join(' • ')}</div>` +
          '</div>' +
          `<span class="kiosk-status-pill">${textoParaTv(formatarDataCurta(a.data_inicio))}${a.horario ? ` ${textoParaTv(a.horario)}` : ''}</span>` +
        '</div>'
      ));

    const muralRows = (st.mural || [])
      .map((m) => {
        const tituloSeguro = sanitizarTextoSeguroParaTv(m.titulo, 90);
        const resumoSeguro = sanitizarTextoSeguroParaTv(m.resumo, 110);
        return (
          '<div class="kiosk-card-row">' +
            '<div>' +
              `<div class="kiosk-card-main">${esc(tituloSeguro)}</div>` +
              `<div class="kiosk-card-sub">Mural SMEB${resumoSeguro ? ` • ${esc(resumoSeguro)}` : ''}</div>` +
            '</div>' +
            `<span class="kiosk-status-pill">${textoParaTv(m.tipo || 'COMUNICADO')}</span>` +
          '</div>'
        );
      });

    const combined = [...agendaRows, ...muralRows];
    if (combined.length === 0) {
      agendaEl.innerHTML = '<div class="kiosk-card-sub">Nenhum compromisso próximo na Agenda Intersetorial ou Mural.</div>';
    } else {
      agendaEl.innerHTML = combined.join('');
    }
  }

  const elOf = document.getElementById('kioskKpiOficios');
  const elPt = document.getElementById('kioskKpiPortarias');
  const elPd = document.getElementById('kioskKpiPendencias');
  const elSla = document.getElementById('kioskKpiSlaRate');

  if (elOf) elOf.textContent = String(st.telemetria.oficios ?? '—');
  if (elPt) elPt.textContent = String(st.telemetria.portarias ?? '—');
  if (elPd) elPd.textContent = String(st.telemetria.pendenciasAbertas ?? '—');
  if (elSla) elSla.textContent = st.telemetria.slaPct === null ? '—' : `${st.telemetria.slaPct}%`;
}

async function atualizarPainelKiosk(): Promise<void> {
  consultaAtual?.abort();
  consultaAtual = new AbortController();
  const { signal } = consultaAtual;
  const consulta = ++versaoConsulta;
  const consultaValida = () => consulta === versaoConsulta && document.body.classList.contains('kiosk-mode-active');
  const statusEl = document.getElementById('kioskSyncStatus');
  const client = window.OlymposSupabase?.getClient?.();

  if (!client) {
    if (statusEl) {
      statusEl.textContent = 'Modo offline — aguardando conexão Supabase';
      statusEl.classList.add('is-warning');
    }
    if (lastGoodData) renderizarQuadrantes(lastGoodData);
    return;
  }

  try {
    const hojeIso = new Date().toISOString().slice(0, 10);
    const anoAtivo = new Date().getFullYear();

    const [resPend, resFemurn, resAgenda, resMural, resOficiosCount, resPortariasCount, resAllPendCount, resResolvedCount] = await Promise.all([
      // Consulta estritamente não-pessoal: apenas protocolo, setor, assunto, status e prazo
      client
        .from('pendencias_solicitacoes')
        .select('numero_protocolo,setor,assunto_tipo,status,urgencia,auto_promovido_urgencia,data_limite_entrega,sla_estimado_entrega', { count: 'exact' })
        .in('status', ['PENDENTE', 'EM_ANDAMENTO'])
        .order('urgencia', { ascending: false })
        .order('data_limite_entrega', { ascending: true, nullsFirst: false })
        .limit(6),
      client
        .from('publicacoes_diario')
        .select('data_publicacao,edicao,codigo_femurn,ato_tipo,titulo')
        .order('data_publicacao', { ascending: false })
        .limit(5),
      client
        .from('calendario_agenda')
        .select('data_inicio,horario,titulo,setor,local')
        .gte('data_inicio', hojeIso)
        .order('data_inicio', { ascending: true })
        .limit(4),
      client
        .from('mural_publicacoes')
        .select('id,titulo,resumo,tipo,publicado_em')
        .eq('escopo', 'GERAL_SMEB')
        .eq('exibir_no_kiosk', true)
        .is('arquivado_em', null)
        .order('fixado', { ascending: false })
        .order('publicado_em', { ascending: false })
        .limit(3),
      client
        .from('documentos_emitidos')
        .select('id', { count: 'exact', head: true })
        .eq('tipo', 'OFICIO')
        .eq('ano', anoAtivo).abortSignal(signal),
      client
        .from('documentos_emitidos')
        .select('id', { count: 'exact', head: true })
        .eq('tipo', 'PORTARIA')
        .eq('ano', anoAtivo).abortSignal(signal),
      client
        .from('pendencias_solicitacoes')
        .select('id', { count: 'exact', head: true }).abortSignal(signal),
      client
        .from('pendencias_solicitacoes')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'RESOLVIDO').abortSignal(signal)
    ]);

    if (!consultaValida()) return;
    const anyFatalError = Boolean(resPend.error && resFemurn.error && resAgenda.error);
    if (anyFatalError) {
      throw new Error('Falha nas consultas principais do painel.');
    }

    const totalPend = resAllPendCount.count;
    const totalResolv = resResolvedCount.count;
    const prazosList = Array.isArray(resPend.data) ? resPend.data : [];

    const nextState: KioskCachedState = {
      prazos: prazosList,
      femurn: Array.isArray(resFemurn.data) ? resFemurn.data : [],
      agenda: Array.isArray(resAgenda.data) ? resAgenda.data : [],
      mural: Array.isArray(resMural.data) ? resMural.data : [],
      telemetria: {
        oficios: resOficiosCount.count,
        portarias: resPortariasCount.count,
        pendenciasAbertas: resPend.error ? null : resPend.count ?? (prazosList.length < 6 ? prazosList.length : null),
        slaPct: typeof totalPend === 'number' && typeof totalResolv === 'number'
          ? (totalPend > 0 ? Math.round((totalResolv / totalPend) * 100) : null)
          : null
      }
    };

    lastGoodData = nextState;
    renderizarQuadrantes(nextState);
    if (cacheExpiryTimer) clearTimeout(cacheExpiryTimer);
    cacheExpiryTimer = setTimeout(() => {
      limparDadosKiosk();
      if (statusEl) {
        statusEl.textContent = 'Atualização vencida. Aguardando sincronização.';
        statusEl.classList.add('is-warning');
      }
    }, CACHE_MAX_AGE_MS);

    if (statusEl) {
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const incompleta = [resPend, resFemurn, resAgenda, resMural, resOficiosCount, resPortariasCount, resAllPendCount, resResolvedCount]
        .some((res) => Boolean(res.error));
      statusEl.textContent = `${incompleta ? 'Atualização parcial' : 'Última atualização'}: ${hora}`;
      statusEl.classList.toggle('is-warning', incompleta);
    }
  } catch {
    if (!consultaValida()) return;
    if (statusEl) {
      statusEl.textContent = lastGoodData ? 'Modo contingência — exibindo a última atualização disponível' : 'Painel indisponível. Aguardando sincronização.';
      statusEl.classList.add('is-warning');
    }
    if (lastGoodData) renderizarQuadrantes(lastGoodData);
  }
}

export async function mount(): Promise<void> {
  document.body.classList.add('kiosk-mode-active');
  atualizarRelogio();

  if (clockTimer) clearInterval(clockTimer);
  let segundos = 0;
  clockTimer = setInterval(() => {
    atualizarRelogio();
    if (++segundos % 10 === 0) avancarListas();
  }, 1000);

  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    void atualizarPainelKiosk();
  }, REFRESH_INTERVAL_MS);

  await solicitarWakeLock();
  void atualizarPainelKiosk();

  document.getElementById('kioskRefreshNowBtn')?.addEventListener('click', () => {
    void atualizarPainelKiosk();
  });

  document.getElementById('kioskFullscreenBtn')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  document.getElementById('kioskExitBtn')?.addEventListener('click', () => {
    sairModoKiosk();
    window.OlymposRouter?.navegarPara?.('visao-geral');
  });

  if (!hashListenerBound) {
    hashListenerBound = true;
    window.addEventListener('hashchange', () => {
      const h = window.location.hash.replace('#', '').trim();
      if (h !== 'kiosk') {
        sairModoKiosk();
      }
    });
    window.addEventListener('olympos:auth-changed', () => {
      versaoConsulta++;
      limparDadosKiosk();
      const statusEl = document.getElementById('kioskSyncStatus');
      if (statusEl) statusEl.textContent = 'Aguardando dados da sessão atual.';
    });
    document.addEventListener('visibilitychange', () => {
      const h = window.location.hash.replace('#', '').trim();
      if (h === 'kiosk' && document.visibilityState === 'visible') {
        void solicitarWakeLock();
      }
    });
  }
}
