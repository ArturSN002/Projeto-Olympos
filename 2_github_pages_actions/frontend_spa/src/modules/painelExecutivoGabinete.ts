/**
 * Central Executiva do Gabinete (V6.1)
 * Painel consolidado exclusivo para MODERADOR e ADMIN_GABINETE com SLA,
 * Cotas de IA, Telemetria de Rotinas/Backup e Boletim Executivo PDF (lazy pdf-lib).
 */
import '../styles/onda21.css';
import { formatOfflineTimestampBr, getLatestOfflineTimestamp } from '../core/offlineCache';
import { getContextoAtual, isGabinete, isModerador } from '../core/rbacEngine';
import { SlaEngine } from '../core/slaEngine';

export interface PainelExecutivoInput {
  chamados: Array<Record<string, any>>;
  diarioExecucoes: Array<Record<string, any>>;
  syncJobs: Array<Record<string, any>>;
  backupRuns: Array<Record<string, any>>;
  cotasIa: Record<string, any> | null;
  offlineTimestampMs?: number | null;
}

export interface ResumoExecutivoGabinete {
  chamadosAbertos: number;
  chamadosNoPrazo: number;
  chamadosAtrasados: number;
  diarioUltimoStatus: string;
  diarioUltimaData: string;
  diarioTotalSalvos: number;
  iaResumo: string;
  iaNivelAlerta: 'ok' | 'warn' | 'alert';
  drUltimoStatus: string;
  drUltimaExecucao: string;
  syncFalhasRecentes: number;
  offlineSnapshotLabel: string;
}

function formatarDataCurtaBr(isoOuTexto: unknown): string {
  const txt = String(isoOuTexto || '').trim();
  if (!txt) return '--';
  const dt = new Date(txt);
  if (Number.isNaN(dt.getTime())) return txt.slice(0, 16);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toWinAnsiSafe(text: string): string {
  return String(text || '')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\xFF]/g, '');
}

export function calcularResumoExecutivoGabinete(input: PainelExecutivoInput): ResumoExecutivoGabinete {
  const chamados = Array.isArray(input.chamados) ? input.chamados : [];
  const agoraMs = Date.now();
  let chamadosAbertos = 0;
  let chamadosNoPrazo = 0;
  let chamadosAtrasados = 0;
  for (const c of chamados) {
    const st = String(c.status || 'ABERTO').toUpperCase();
    if (st === 'CONCLUIDO' || st === 'FINALIZADO' || st === 'RESOLVIDO' || st === 'ARQUIVADO') {
      continue;
    }
    chamadosAbertos += 1;
    let limiteMs: number;
    const prazoRaw = c.prazo_limite || c.data_limite_entrega || c.sla_estimado_entrega;
    if (prazoRaw) {
      const parsed = new Date(String(prazoRaw)).getTime();
      limiteMs = Number.isNaN(parsed) ? agoraMs : parsed;
    } else {
      const criadoDt = new Date(String(c.criado_em || c.created_at || ''));
      const baseDt = Number.isNaN(criadoDt.getTime()) ? new Date(agoraMs) : criadoDt;
      const isUrgente = c.urgencia === true || String(c.prioridade || '').toUpperCase() === 'URGENTE';
      const mult = isUrgente ? 1 : 2;
      limiteMs = SlaEngine.calcularSla(baseDt, mult).dataEntregaEstimada.getTime();
    }
    if (limiteMs < agoraMs) chamadosAtrasados += 1;
    else chamadosNoPrazo += 1;
  }

  const diarios = Array.isArray(input.diarioExecucoes) ? input.diarioExecucoes : [];
  const ultimoDiario = diarios[0] || null;
  const diarioUltimoStatus = ultimoDiario ? String(ultimoDiario.status || 'DESCONHECIDO').toUpperCase() : 'SEM REGISTRO';
  const diarioUltimaData = ultimoDiario ? formatarDataCurtaBr(ultimoDiario.executado_em || ultimoDiario.data_referencia) : '--';
  const diarioTotalSalvos = Number(ultimoDiario?.salvos ?? ultimoDiario?.total_salvos ?? 0) || 0;

  const cotas = input.cotasIa && typeof input.cotasIa === 'object' ? input.cotasIa : null;
  let geminiUsado = Number(cotas?.gemini_diario_usado ?? cotas?.usado_hoje ?? 0) || 0;
  let geminiLimite = Number(cotas?.gemini_diario_limite ?? cotas?.limite_diario ?? 0) || 0;
  if (geminiLimite === 0 && cotas?.modelos && typeof cotas.modelos === 'object') {
    for (const m of Object.values(cotas.modelos as Record<string, any>)) {
      if (m && typeof m === 'object') {
        geminiUsado += Number(m.usadas ?? 0) || 0;
        geminiLimite += Number(m.hard_cap ?? m.soft_cap ?? 0) || 0;
      }
    }
  }
  let iaResumo = 'Cotas operacionais estáveis';
  let iaNivelAlerta: 'ok' | 'warn' | 'alert' = 'ok';
  if (geminiLimite > 0) {
    const pct = Math.round((geminiUsado / geminiLimite) * 100);
    iaResumo = `Gemini ${geminiUsado}/${geminiLimite} (${pct}%)`;
    if (pct >= 90) iaNivelAlerta = 'alert';
    else if (pct >= 75) iaNivelAlerta = 'warn';
  }

  const syncs = Array.isArray(input.syncJobs) ? input.syncJobs : [];
  const syncFalhasRecentes = syncs.filter((s) => {
    const st = String(s.status || '').toUpperCase();
    return st === 'ERRO' || st === 'FALHA' || st === 'FAILED';
  }).length;

  const backups = Array.isArray(input.backupRuns) ? input.backupRuns : [];
  const ultimoBackup = backups[0] || null;
  const drUltimoStatus = ultimoBackup ? String(ultimoBackup.status || 'OK').toUpperCase() : 'SEM REGISTRO';
  const drUltimaExecucao = ultimoBackup ? formatarDataCurtaBr(ultimoBackup.executado_em || ultimoBackup.created_at) : '--';

  const offlineLabel = formatOfflineTimestampBr(input.offlineTimestampMs ?? getLatestOfflineTimestamp());

  return {
    chamadosAbertos,
    chamadosNoPrazo,
    chamadosAtrasados,
    diarioUltimoStatus,
    diarioUltimaData,
    diarioTotalSalvos,
    iaResumo,
    iaNivelAlerta,
    drUltimoStatus,
    drUltimaExecucao,
    syncFalhasRecentes,
    offlineSnapshotLabel: offlineLabel || 'Sem snapshot local',
  };
}

export async function gerarBoletimExecutivoPdfBytes(
  resumo: ResumoExecutivoGabinete,
  mesLabel?: string
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const agora = new Date();
  const refLabel = mesLabel || `${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`;
  const emitidoEm = formatarDataCurtaBr(agora.toISOString());

  let y = 785;
  page.drawText(toWinAnsiSafe('SECRETARIA MUNICIPAL DE EDUCACAO BASICA DE CEARA-MIRIM/RN'), {
    x: 48,
    y,
    size: 11,
    font: fontBold,
    color: rgb(0.06, 0.2, 0.45),
  });
  y -= 22;
  page.drawText(toWinAnsiSafe(`Boletim Executivo do Gabinete - Competencia ${refLabel}`), {
    x: 48,
    y,
    size: 15,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  });
  y -= 18;
  page.drawText(toWinAnsiSafe(`Gerado pelo Hub Institucional SMEB em ${emitidoEm} (Documento sem dados pessoais)`), {
    x: 48,
    y,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.35, 0.4, 0.48),
  });

  y -= 28;
  page.drawLine({
    start: { x: 48, y },
    end: { x: 547, y },
    thickness: 1,
    color: rgb(0.82, 0.85, 0.9),
  });

  const linhas: Array<[string, string]> = [
    ['1. SLA de Chamados e Pendencias', `Abertos: ${resumo.chamadosAbertos} | No prazo: ${resumo.chamadosNoPrazo} | Atrasados: ${resumo.chamadosAtrasados}`],
    ['2. Diario Oficial (Coleta FEMURN)', `Status: ${resumo.diarioUltimoStatus} | Ultima coleta: ${resumo.diarioUltimaData} | Salvos: ${resumo.diarioTotalSalvos}`],
    ['3. Cotas e Governanca de IA', `${resumo.iaResumo}`],
    ['4. Sincronizacao e Disaster Recovery', `DR Backup: ${resumo.drUltimoStatus} (${resumo.drUltimaExecucao}) | Falhas Sync recentes: ${resumo.syncFalhasRecentes}`],
    ['5. Operacao Offline Segura (PWA)', `Ultimo snapshot local sem dados pessoais: ${resumo.offlineSnapshotLabel}`],
  ];

  y -= 26;
  for (const [titulo, detalhe] of linhas) {
    page.drawText(toWinAnsiSafe(titulo), {
      x: 48,
      y,
      size: 11.5,
      font: fontBold,
      color: rgb(0.08, 0.14, 0.25),
    });
    y -= 16;
    page.drawText(toWinAnsiSafe(detalhe), {
      x: 60,
      y,
      size: 10,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.32),
    });
    y -= 28;
  }

  return doc.save();
}

function usuarioPodeVerPainelExecutivo(): boolean {
  const ctx = getContextoAtual();
  if (!ctx?.autenticado) return false;
  return isModerador() || isGabinete() || ctx.roleLegado === 'ADMIN_GABINETE';
}

function triggerDownloadPdf(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

let ultimoResumoRenderizado: ResumoExecutivoGabinete | null = null;

function renderPainel(root: HTMLElement, resumo: ResumoExecutivoGabinete, loading = false): void {
  ultimoResumoRenderizado = resumo;
  const slaClass = resumo.chamadosAtrasados > 0 ? 'exec-pill-alert' : 'exec-pill-ok';
  const diarioClass =
    resumo.diarioUltimoStatus === 'SUCESSO' || resumo.diarioUltimoStatus === 'OK'
      ? 'exec-pill-ok'
      : resumo.diarioUltimoStatus === 'SEM REGISTRO'
        ? 'exec-pill-warn'
        : 'exec-pill-alert';
  const iaClass =
    resumo.iaNivelAlerta === 'alert' ? 'exec-pill-alert' : resumo.iaNivelAlerta === 'warn' ? 'exec-pill-warn' : 'exec-pill-ok';
  const drClass = resumo.syncFalhasRecentes > 0 ? 'exec-pill-warn' : 'exec-pill-ok';
  const mostrarGraficoSla = !loading && resumo.chamadosAbertos > 0;

  root.innerHTML = `
    <section class="exec-gabinete-card" aria-label="Central Executiva do Gabinete">
      <div class="exec-gabinete-header">
        <div class="exec-gabinete-title-wrap">
          <h3>Central Executiva do Gabinete</h3>
          <p>Consolidado operacional de SLA, Diário Oficial, Cotas IA e Continuidade Institucional.</p>
        </div>
        <div class="exec-gabinete-actions">
          <button type="button" id="btnAtualizarPainelExecutivo" class="btn btn-secondary btn-sm" ${loading ? 'disabled' : ''}>
            ${loading ? 'Atualizando...' : 'Atualizar Indicadores'}
          </button>
          <button type="button" id="btnExportarBoletimExecutivoPdf" class="btn btn-primary btn-sm">
            Gerar Boletim Mensal (PDF)
          </button>
        </div>
      </div>
      <div class="exec-gabinete-body${mostrarGraficoSla ? ' has-chart' : ''}">
        <div class="exec-kpi-grid">
          <article class="exec-kpi-box">
            <span class="exec-kpi-label">SLA de Chamados</span>
            <strong class="exec-kpi-value">${resumo.chamadosAbertos} aberto(s)</strong>
            <span class="exec-status-pill ${slaClass}">${resumo.chamadosAtrasados} atrasado(s) • ${resumo.chamadosNoPrazo} no prazo</span>
          </article>
          <article class="exec-kpi-box">
            <span class="exec-kpi-label">Diário Oficial (FEMURN)</span>
            <strong class="exec-kpi-value">${escapeHtml(resumo.diarioTotalSalvos)} ato(s)</strong>
            <span class="exec-status-pill ${diarioClass}">${escapeHtml(resumo.diarioUltimoStatus)} • ${escapeHtml(resumo.diarioUltimaData)}</span>
          </article>
          <article class="exec-kpi-box">
            <span class="exec-kpi-label">Cotas &amp; Governança IA</span>
            <strong class="exec-kpi-value">${escapeHtml(resumo.iaResumo)}</strong>
            <span class="exec-status-pill ${iaClass}">${resumo.iaNivelAlerta === 'ok' ? 'Consumo saudável' : 'Atenção ao limite'}</span>
          </article>
          <article class="exec-kpi-box">
            <span class="exec-kpi-label">Sync &amp; Backup (DR)</span>
            <strong class="exec-kpi-value">${escapeHtml(resumo.drUltimoStatus)}</strong>
            <span class="exec-status-pill ${drClass}">Backup: ${escapeHtml(resumo.drUltimaExecucao)} • Falhas Sync: ${resumo.syncFalhasRecentes}</span>
          </article>
        </div>
        <div id="execSlaChartWrap" class="olympos-exec-chart-wrap${mostrarGraficoSla ? '' : ' hidden'}" aria-label="Distribuição de SLA de Chamados"></div>
      </div>
    </section>
  `;

  if (mostrarGraficoSla) {
    const slaChartEl = document.getElementById('execSlaChartWrap');
    if (slaChartEl) {
      void import('../core/chartsAdapter')
        .then((charts) =>
          charts.renderDoughnutChart(slaChartEl, {
            labels: ['No prazo', 'Atrasados'],
            values: [resumo.chamadosNoPrazo, resumo.chamadosAtrasados],
            colors: ['#10b981', '#ef4444'],
            ariaLabel: 'Distribuição de SLA de Chamados abertos',
          }),
        )
        .catch(() => {});
    }
  }

  const btnRefresh = document.getElementById('btnAtualizarPainelExecutivo');
  if (btnRefresh) {
    btnRefresh.addEventListener('click', () => {
      void carregarEMostrar(root);
    });
  }

  const btnPdf = document.getElementById('btnExportarBoletimExecutivoPdf') as HTMLButtonElement | null;
  if (btnPdf) {
    btnPdf.addEventListener('click', async () => {
      btnPdf.disabled = true;
      btnPdf.textContent = 'Gerando PDF...';
      try {
        const ref = ultimoResumoRenderizado || resumo;
        const bytes = await gerarBoletimExecutivoPdfBytes(ref);
        const hoje = new Date().toISOString().slice(0, 10);
        triggerDownloadPdf(bytes, `Boletim_Executivo_SMEB_${hoje}.pdf`);
        window.OlymposApp?.mostrarToast?.('Boletim Executivo PDF gerado com sucesso.');
      } catch (err) {
        console.warn('[PainelExecutivo] Erro ao gerar boletim PDF:', err);
        window.OlymposApp?.mostrarToast?.('Não foi possível gerar o Boletim PDF neste navegador.');
      } finally {
        btnPdf.disabled = false;
        btnPdf.textContent = 'Gerar Boletim Mensal (PDF)';
      }
    });
  }
}

async function carregarEMostrar(root: HTMLElement): Promise<void> {
  renderPainel(
    root,
    ultimoResumoRenderizado ||
      calcularResumoExecutivoGabinete({
        chamados: [],
        diarioExecucoes: [],
        syncJobs: [],
        backupRuns: [],
        cotasIa: null,
      }),
    true
  );

  const client = window.OlymposSupabase?.getClient?.();
  if (!client) {
    renderPainel(
      root,
      calcularResumoExecutivoGabinete({
        chamados: [],
        diarioExecucoes: [],
        syncJobs: [],
        backupRuns: [],
        cotasIa: null,
      }),
      false
    );
    return;
  }

  const [chamadosRes, diarioRes, syncRes, backupRes, cotasRes] = await Promise.allSettled([
    client.from('pendencias_solicitacoes').select('status,urgencia,criado_em,data_limite_entrega,sla_estimado_entrega').limit(150),
    client.from('diario_execucoes').select('*').order('executado_em', { ascending: false }).limit(5),
    client.from('sync_jobs').select('*').order('executado_em', { ascending: false }).limit(20),
    client.from('backup_runs').select('*').order('executado_em', { ascending: false }).limit(5),
    client.rpc('rpc_obter_status_cotas_ia'),
  ]);

  const extractArray = (r: PromiseSettledResult<any>): Array<Record<string, any>> => {
    if (r.status !== 'fulfilled' || !r.value || r.value.error) return [];
    return Array.isArray(r.value.data) ? r.value.data : [];
  };

  const cotasData =
    cotasRes.status === 'fulfilled' && cotasRes.value && !cotasRes.value.error ? cotasRes.value.data : null;

  const resumo = calcularResumoExecutivoGabinete({
    chamados: extractArray(chamadosRes),
    diarioExecucoes: extractArray(diarioRes),
    syncJobs: extractArray(syncRes),
    backupRuns: extractArray(backupRes),
    cotasIa: cotasData && typeof cotasData === 'object' ? (cotasData as Record<string, any>) : null,
  });

  renderPainel(root, resumo, false);
}

export async function mountPainelExecutivoGabinete(rootId = 'painelExecutivoGabineteRoot'): Promise<void> {
  const root = document.getElementById(rootId);
  if (!root) return;

  if (!usuarioPodeVerPainelExecutivo()) {
    root.classList.add('hidden');
    root.replaceChildren();
    return;
  }

  root.classList.remove('hidden');
  await carregarEMostrar(root);
}

export default mountPainelExecutivoGabinete;
