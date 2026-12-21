/**
 * Onda 15 — Painel de Telemetria & Observabilidade de Pipelines
 * Exibe execuções consolidadas de `public.diario_execucoes` (Fogo de Prometheus)
 * e `public.sync_jobs` (Drive <-> Supabase) na sub-aba Automações de Configurações.
 */

export interface DiarioExecucaoRow {
  id?: number;
  executado_em: string;
  data_referencia: string;
  modo_coleta: string;
  usou_fallback_data?: boolean;
  status: string;
  duracao_ms: number;
  horario_brt: string;
  dentro_sla_08h: boolean;
  total_publicacoes: number;
  total_smeb: number;
  ia_tentativas: number;
  ia_sucessos?: number;
  ia_falhas_402: number;
  ia_falhas_429: number;
  ia_outras_falhas?: number;
  taxa_falha_ia: number;
  metodo_upload_drive?: string;
  detalhes_json?: {
    ia_por_modelo?: Record<string, { tentativas: number; falhas_402: number; falhas_429: number; outras_falhas: number }>;
  };
}

export interface SyncJobRow {
  id?: number;
  executado_em: string;
  origem: string;
  tipo_escopo: string;
  metodo: string;
  status: string;
  duracao_ms: number;
  pastas_processadas: number;
  total_encontrados: number;
  total_sincronizados: number;
  incompleto?: boolean;
  erros_count?: number;
}

export interface ResumoTelemetriaPipelines {
  totalDiarios: number;
  slaPct: number | null;
  ultimoHorarioBrt: string;
  taxaFalhaIaPct: number;
  totalFalhas402: number;
  totalFalhas429: number;
  totalTentativas: number;
  totalOutras: number;
  totalSyncs: number;
  syncRestCount: number;
  syncFallbackCount: number;
  syncAvgMs: number;
  ultimoSyncEncontrado: number;
  ultimoSyncSincronizado: number;
  ultimoSyncStatus: string;
}

function esc(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (window.OlymposApp && typeof window.OlymposApp.escapeHtml === 'function') {
    return window.OlymposApp.escapeHtml(String(val));
  }
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function detalharFalhasIA(d: DiarioExecucaoRow): string {
  const modelos = Object.entries(d.detalhes_json?.ia_por_modelo || {});
  if (!modelos.length) return '';
  const linhas = modelos.map(([modelo, m]) =>
    `<div><strong>${esc(modelo)}</strong> · ${Number(m?.tentativas || 0)} tentativas · ${Number(m?.falhas_402 || 0)} por faturamento · ${Number(m?.falhas_429 || 0)} por limite · ${Number(m?.outras_falhas || 0)} outras</div>`,
  );
  return `<details><summary>Por modelo</summary>${linhas.join('')}</details>`;
}

function formatarDuracaoMs(ms: number): string {
  const n = Math.max(0, Number(ms || 0) || 0);
  if (n < 1000) return `${Math.round(n)} ms`;
  if (n < 60_000) return `${(n / 1000).toFixed(1)} s`;
  return `${(n / 60_000).toFixed(1)} min`;
}

function formatarDataBr(iso: string | null | undefined): string {
  if (!iso) return '--';
  const raw = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(raw);
  if (isNaN(dt.getTime())) return raw;
  return dt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function badgeStatusHtml(status: string): string {
  const up = String(status || 'OK').trim().toUpperCase();
  if (up === 'OK') return '<span class="pill-badge pill-green">OK</span>';
  if (up === 'PARCIAL') return '<span class="pill-badge pill-gold">PARCIAL</span>';
  return `<span class="pill-badge pill-red">${esc(up)}</span>`;
}

export function calcularResumoTelemetria(
  diarios: DiarioExecucaoRow[],
  syncJobs: SyncJobRow[],
): ResumoTelemetriaPipelines {
  const totalDiarios = diarios.length;
  const dentroSla = diarios.filter((d) => Boolean(d.dentro_sla_08h)).length;
  const slaPct = totalDiarios > 0 ? Math.round((dentroSla / totalDiarios) * 100) : null;
  const ultimoHorarioBrt = totalDiarios > 0 && diarios[0].horario_brt ? String(diarios[0].horario_brt) : '--';

  let totalTentativas = 0;
  let totalFalhas402 = 0;
  let totalFalhas429 = 0;
  let totalOutras = 0;
  let somaTaxas = 0;

  for (const d of diarios) {
    totalTentativas += Math.max(0, Number(d.ia_tentativas || 0));
    totalFalhas402 += Math.max(0, Number(d.ia_falhas_402 || 0));
    totalFalhas429 += Math.max(0, Number(d.ia_falhas_429 || 0));
    totalOutras += Math.max(0, Number(d.ia_outras_falhas || 0));
    somaTaxas += Math.max(0, Number(d.taxa_falha_ia || 0));
  }

  const taxaFalhaIaPct = totalTentativas > 0
    ? Number((((totalFalhas402 + totalFalhas429 + totalOutras) / totalTentativas) * 100).toFixed(1))
    : (totalDiarios > 0 ? Number((somaTaxas / totalDiarios).toFixed(1)) : 0);

  const totalSyncs = syncJobs.length;
  let syncRestCount = 0;
  let syncFallbackCount = 0;
  let somaSyncMs = 0;

  for (const s of syncJobs) {
    const met = String(s.metodo || '').toUpperCase();
    if (met === 'DRIVE_REST_V3') syncRestCount++;
    else if (met === 'DRIVE_APP_FALLBACK') syncFallbackCount++;
    somaSyncMs += Math.max(0, Number(s.duracao_ms || 0));
  }

  const syncAvgMs = totalSyncs > 0 ? Math.round(somaSyncMs / totalSyncs) : 0;
  const ultimoSync = totalSyncs > 0 ? syncJobs[0] : null;

  return {
    totalDiarios,
    slaPct,
    ultimoHorarioBrt,
    taxaFalhaIaPct,
    totalFalhas402,
    totalFalhas429,
    totalTentativas,
    totalOutras,
    totalSyncs,
    syncRestCount,
    syncFallbackCount,
    syncAvgMs,
    ultimoSyncEncontrado: ultimoSync ? Math.max(0, Number(ultimoSync.total_encontrados || 0)) : 0,
    ultimoSyncSincronizado: ultimoSync ? Math.max(0, Number(ultimoSync.total_sincronizados || 0)) : 0,
    ultimoSyncStatus: ultimoSync ? String(ultimoSync.status || 'OK') : '--',
  };
}

function renderTelemetria(
  root: HTMLElement,
  diarios: DiarioExecucaoRow[],
  syncJobs: SyncJobRow[],
  errMsg = '',
): void {
  const resumo = calcularResumoTelemetria(diarios, syncJobs);

  const diarioRowsHtml = diarios.length > 0
    ? diarios.slice(0, 8).map((d) => `
      <tr>
        <td>${esc(formatarDataBr(d.data_referencia))}</td>
        <td><code>${esc(d.horario_brt || '--')}</code></td>
        <td>${d.dentro_sla_08h ? '<span class="pill-badge pill-green">No SLA</span>' : '<span class="pill-badge pill-gold">Atraso</span>'}</td>
        <td>${esc(formatarDuracaoMs(d.duracao_ms))}</td>
        <td>${Number(d.total_publicacoes || 0)} (${Number(d.total_smeb || 0)} SMEB)</td>
        <td>${Number(d.ia_falhas_402 || 0)} / ${Number(d.ia_falhas_429 || 0)} (${Number(d.taxa_falha_ia || 0)}%)${detalharFalhasIA(d)}</td>
        <td>${badgeStatusHtml(d.status)}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="7" class="text-muted text-center" style="padding:14px;">Nenhuma execução do Fogo de Prometheus registrada ainda.</td></tr>';

  const syncRowsHtml = syncJobs.length > 0
    ? syncJobs.slice(0, 8).map((s) => `
      <tr>
        <td>${esc(formatarDataBr(s.executado_em))}</td>
        <td>${esc(s.tipo_escopo || 'TODOS')}</td>
        <td><code>${esc(s.metodo || 'DRIVE_REST_V3')}</code></td>
        <td>${esc(formatarDuracaoMs(s.duracao_ms))}</td>
        <td>${Number(s.total_encontrados || 0)} / ${Number(s.total_sincronizados || 0)}</td>
        <td>${badgeStatusHtml(s.status)}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="6" class="text-muted text-center" style="padding:14px;">Nenhuma sincronização Drive registrada ainda.</td></tr>';

  const avisoErro = errMsg
    ? `<div class="output-panel output-warning" style="margin-bottom:12px; font-size:0.82rem;">${esc(errMsg)}</div>`
    : '';

  root.innerHTML = `
    <div id="pipelineTelemetriaPanel" class="surface-card" style="margin-top:16px; border:1px solid var(--border-hairline);">
      <div class="card-header-row" style="margin-bottom:12px;">
        <div>
          <span class="section-eyebrow">MONITORAMENTO OPERACIONAL • DESEMPENHO DOS FLUXOS AUTOMATIZADOS</span>
          <h3 class="section-title" style="font-size:1.1rem;">Telemetria de Execuções (Fogo de Prometheus &amp; Sync Drive)</h3>
          <p class="section-desc" style="margin-bottom:0;">Monitoramento de SLA de publicação (&le; 08:00 BRT), falhas HTTP 402/429 de IA e método Drive REST v3 vs fallback.</p>
        </div>
        <button type="button" id="btnRecarregarTelemetriaPipelines" class="btn btn-secondary btn-sm">Atualizar Telemetria</button>
      </div>
      ${avisoErro}
      <div class="ia-quota-grid" style="margin-bottom:16px;">
        <div class="ia-quota-card">
          <div style="font-size:0.75rem; color:var(--text-muted);">SLA Publicação (&le; 08:00 BRT)</div>
          <strong style="font-size:1.15rem;">${resumo.slaPct !== null ? `${resumo.slaPct}%` : '--'}</strong>
          <div style="font-size:0.72rem; color:var(--text-muted); margin-top:4px;">Último horário BRT: ${esc(resumo.ultimoHorarioBrt)}</div>
        </div>
        <div class="ia-quota-card">
          <div style="font-size:0.75rem; color:var(--text-muted);">Falhas da IA · todas as causas</div>
          <strong style="font-size:1.15rem;">${resumo.totalTentativas ? resumo.taxaFalhaIaPct + '%' : '—'}</strong>
          <div style="font-size:0.72rem; color:var(--text-muted); margin-top:4px;">402: ${resumo.totalFalhas402} • 429: ${resumo.totalFalhas429} • Outras: ${resumo.totalOutras} • Tentativas: ${resumo.totalTentativas}</div>
        </div>
        <div class="ia-quota-card">
          <div style="font-size:0.75rem; color:var(--text-muted);">Método Sync Drive (Docs)</div>
          <strong style="font-size:1.05rem;">REST v3 (${resumo.syncRestCount}) vs Fallback (${resumo.syncFallbackCount})</strong>
          <div style="font-size:0.72rem; color:var(--text-muted); margin-top:4px;">Duração média: ${esc(formatarDuracaoMs(resumo.syncAvgMs))}</div>
        </div>
        <div class="ia-quota-card">
          <div style="font-size:0.75rem; color:var(--text-muted);">Última Sincronização Docs</div>
          <strong style="font-size:1.05rem;">${resumo.ultimoSyncSincronizado} / ${resumo.ultimoSyncEncontrado}</strong>
          <div style="font-size:0.72rem; color:var(--text-muted); margin-top:4px;">Status: ${esc(resumo.ultimoSyncStatus)} (${resumo.totalSyncs} job(s))</div>
        </div>
      </div>

      <div style="display:grid; gap:16px;">
        <div class="table-wrapper table-responsive">
          <table class="clean-table" id="tabelaTelemetriaDiario">
            <thead>
              <tr>
                <th>Data Ref.</th>
                <th>Horário BRT</th>
                <th>SLA 08:00</th>
                <th>Duração</th>
                <th>Publicações</th>
                <th>Falhas IA (402/429)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${diarioRowsHtml}</tbody>
          </table>
        </div>
        <div class="table-wrapper table-responsive">
          <table class="clean-table" id="tabelaTelemetriaSyncJobs">
            <thead>
              <tr>
                <th>Executado em</th>
                <th>Escopo</th>
                <th>Método</th>
                <th>Duração</th>
                <th>Encontrados / Sinc.</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${syncRowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const btnRefresh = root.querySelector<HTMLButtonElement>('#btnRecarregarTelemetriaPipelines');
  if (btnRefresh) {
    btnRefresh.addEventListener('click', () => {
      void mountPipelineTelemetria(root.id);
    });
  }
}

export async function mountPipelineTelemetria(containerId = 'pipelineTelemetriaPanelRoot'): Promise<void> {
  const root = document.getElementById(containerId);
  if (!root) return;

  const sessao = window.OlymposApp?.getSession?.();
  if (!sessao || !sessao.perfil || sessao.perfil.id === 'VISITANTE') {
    root.replaceChildren();
    return;
  }

  const client = window.OlymposSupabase?.getClient?.();
  if (!client) {
    renderTelemetria(root, [], [], 'Cliente Supabase indisponível para leitura de telemetria.');
    return;
  }

  root.innerHTML = '<div style="padding:14px; font-size:0.84rem; color:var(--text-muted);">Carregando telemetria de pipelines...</div>';

  try {
    const [diarioRes, syncRes] = await Promise.all([
      client.from('diario_execucoes').select('*').order('executado_em', { ascending: false }).limit(15),
      client.from('sync_jobs').select('*').order('executado_em', { ascending: false }).limit(15),
    ]);

    if (diarioRes?.error && syncRes?.error) {
      renderTelemetria(
        root,
        [],
        [],
        'Telemetria indisponível para este perfil ou migrations pendentes.',
      );
      return;
    }

    const diarios = Array.isArray(diarioRes?.data) ? (diarioRes.data as DiarioExecucaoRow[]) : [];
    const syncs = Array.isArray(syncRes?.data) ? (syncRes.data as SyncJobRow[]) : [];
    renderTelemetria(root, diarios, syncs);
  } catch (err: any) {
    renderTelemetria(root, [], [], `Falha ao consultar telemetria: ${err?.message || 'erro desconhecido'}`);
  }
}

export default mountPipelineTelemetria;
