/**
 * Onda F17.1 (Ciclo 5) — Bridge lazy de Roteirização Assistida de Transporte Escolar
 * Integra:
 *   - Edge Function `transporte-roteirizacao` (prévia OSRM, HTTP 429 cota compartilhada)
 *   - Migração 097 (`rpc_transporte_aplicar_ordem_paradas_revisada` + `transporte_roteirizacoes_historico`)
 *   - Sobreposição GeoJSON no mapa de paradas + exportação PDF vetorial (lazy `pdf-lib`)
 */

import '../../styles/f17Integracao.css';
import { confirmarAcao } from '../../core/dialogService';
import { closeModal, openModal } from '../../core/modalManager';
import { escapeHtml, showToast } from '../../core/navigationShell';
import { sanitizeHref } from '../../core/safeUrl';
import type { TransporteParada, TransporteRota } from '../../shared/transporte/types';
import {
  ALERTA_DISTANCIA_VIA_METROS,
  compararSequenciaParadas,
  filtrarParadasElegiveisRoteirizacao,
  formatarDistanciaMetros,
  formatarDuracaoSegundos,
  type HistoricoRoteirizacaoItem,
  MAX_OBSERVACAO_ROTEIRIZACAO,
  montarPayloadAplicarOrdemRevisada,
  montarPayloadReverterOrdem,
  type ParadaOriginalRoteirizacao,
  type PreviaRoteirizacaoResponse,
  type SelecaoRoteirizacao,
  traduzirErroRoteirizacao,
  type TurnoRoteirizacao,
  TURNOS_ROTEIRIZACAO,
  validarSelecaoRoteirizacao,
} from '../f17Contratos';
import { limparPreviaItinerarioNoMapa, renderizarPreviaItinerarioNoMapa } from './paradasMap';

export interface AbrirRoteirizacaoParams {
  rotas: TransporteRota[];
  paradas: TransporteParada[];
  rotaIdInicial?: string;
  podeOperar: boolean;
  onRecarregarTransporte: () => Promise<{ rotas: TransporteRota[]; paradas: TransporteParada[] }>;
}

const DIALOG_ID = 'modalTranspRoteirizacao';

let rotasCache: TransporteRota[] = [];
let paradasCache: TransporteParada[] = [];
let podeOperarAtual = false;
let onRecarregarCallback: (() => Promise<{ rotas: TransporteRota[]; paradas: TransporteParada[] }>) | null = null;

let selecaoPrevia: SelecaoRoteirizacao | null = null;
let paradasOriginaisSnapshot: ParadaOriginalRoteirizacao[] = [];
let previaAtual: PreviaRoteirizacaoResponse | null = null;
let historicoAtual: HistoricoRoteirizacaoItem[] = [];
let historicoSeq = 0;

function getSb(): any {
  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb) throw new Error('Cliente Supabase não inicializado.');
  return sb;
}

function toWinAnsiSafe(text: string): string {
  return String(text || '')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2022|\u00b7/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\xFF]/g, '');
}

function fmtDataHoraBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso).slice(0, 16);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yy = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${mi}`;
}

function setStatusBanner(texto: string, tipo: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById('f17RoteirizacaoStatus');
  if (!el) return;
  el.className = 'f17-status-banner';
  if (tipo !== 'info') el.classList.add(`is-${tipo}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

function obterRotaSelecionada(): TransporteRota | null {
  const id = (document.getElementById('f17RotaSelect') as HTMLSelectElement | null)?.value || '';
  return rotasCache.find((r) => r.id === id) || null;
}

function obterTurnoSelecionado(): TurnoRoteirizacao {
  const val = ((document.getElementById('f17TurnoSelect') as HTMLSelectElement | null)?.value || 'MATUTINO').toUpperCase();
  return (TURNOS_ROTEIRIZACAO as readonly string[]).includes(val) ? (val as TurnoRoteirizacao) : 'MATUTINO';
}

function garantirDialogo(): HTMLDialogElement {
  const existing = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
  if (existing) return existing;

  const dialog = document.createElement('dialog');
  dialog.id = DIALOG_ID;
  dialog.className = 'olympos-native-dialog olympos-modal-dialog';
  dialog.setAttribute('aria-labelledby', 'f17RotTitle');
  dialog.innerHTML = `
    <div class="modal-card f17-dialog-card">
      <div class="modal-header">
        <div>
          <h3 id="f17RotTitle" class="modal-title">Revisar itinerário assistido</h3>
          <p class="f17-muted" style="margin:2px 0 0;">Comparação viária por turno, folha de campo em PDF e histórico reversível.</p>
        </div>
        <button type="button" id="f17RotFecharBtn" class="modal-close-btn" aria-label="Fechar revisão de itinerário">×</button>
      </div>
      <div class="modal-body f17-dialog-body">
        <div class="f17-guardrail-banner" role="note">
          <span><strong>Decisão humana obrigatória:</strong> a prévia não altera as paradas cadastradas. Aplicar uma nova ordem ou desfazer um evento exige confirmação explícita autenticada.</span>
        </div>

        <div id="f17RotModoBadge" class="f17-actions-row"></div>

        <section class="f17-section-card" aria-labelledby="f17RotSelHeading">
          <div class="f17-section-head">
            <h4 id="f17RotSelHeading">1. Seleção de rota, turno e extremos</h4>
            <span id="f17ParadasCountStatus" class="f17-badge f17-badge--info" role="status">0 paradas elegíveis</span>
          </div>
          <div class="f17-form-grid">
            <div class="f17-field">
              <label for="f17RotaSelect">Rota ativa</label>
              <select id="f17RotaSelect"></select>
            </div>
            <div class="f17-field">
              <label for="f17TurnoSelect">Turno</label>
              <select id="f17TurnoSelect"></select>
            </div>
            <div class="f17-field">
              <label for="f17InicioParadaSelect">Parada de início</label>
              <select id="f17InicioParadaSelect"></select>
            </div>
            <div class="f17-field">
              <label for="f17FimParadaSelect">Parada de fim</label>
              <select id="f17FimParadaSelect"></select>
            </div>
          </div>
          <div id="f17SelecaoAlerta" class="f17-status-banner is-warn hidden" role="alert"></div>
          <div class="f17-actions-row">
            <button type="button" id="f17BtnGerarPrevia" class="btn btn-primary btn-sm">Gerar prévia</button>
            <button type="button" id="f17BtnRecarregarHistorico" class="btn btn-secondary btn-sm">Atualizar histórico</button>
          </div>
        </section>

        <div id="f17RoteirizacaoStatus" class="f17-status-banner hidden" role="status" aria-live="polite"></div>

        <section id="f17PreviaSection" class="f17-section-card hidden" aria-labelledby="f17PreviaHeading">
          <div class="f17-section-head">
            <h4 id="f17PreviaHeading">2. Revisão da prévia sugerida</h4>
            <span id="f17PreviaEstadoBadge" class="f17-badge f17-badge--warn">PRÉVIA NÃO APLICADA</span>
          </div>
          <div id="f17PreviaKpis" class="f17-kpi-strip"></div>
          <div id="f17PreviaAtribuicao" class="f17-map-attribution hidden" role="note"></div>
          <div class="f17-table-wrap" tabindex="0" role="region" aria-label="Comparação entre ordem atual e ordem sugerida">
            <table class="f17-table">
              <thead>
                <tr>
                  <th>Ordem atual</th>
                  <th>Ordem sugerida</th>
                  <th>Parada</th>
                  <th>Extremo</th>
                  <th>Distância até a via</th>
                </tr>
              </thead>
              <tbody id="f17PreviaTbody"></tbody>
            </table>
          </div>
          <p class="f17-muted" style="margin:0;">Paradas acima de ${ALERTA_DISTANCIA_VIA_METROS} m da via recebem destaque para revisão em campo antes de confirmar.</p>

          <div id="f17AplicarWrap" class="f17-field">
            <label for="f17ObservacaoInput">Observação operacional (opcional, até ${MAX_OBSERVACAO_ROTEIRIZACAO} caracteres, sem dados pessoais)</label>
            <textarea id="f17ObservacaoInput" rows="2" maxlength="${MAX_OBSERVACAO_ROTEIRIZACAO}" placeholder="Ex.: Ajuste de sequência revisado com a coordenação de campo."></textarea>
          </div>

          <div class="f17-actions-row">
            <button type="button" id="f17BtnAplicarOrdem" class="btn btn-primary btn-sm">Confirmar e aplicar nova ordem</button>
            <button type="button" id="f17BtnExportarPdf" class="btn btn-secondary btn-sm">Exportar folha de itinerário (PDF)</button>
            <button type="button" id="f17BtnDescartarPrevia" class="btn btn-ghost btn-sm">Descartar prévia</button>
          </div>
        </section>

        <section class="f17-section-card" aria-labelledby="f17HistHeading">
          <div class="f17-section-head">
            <h4 id="f17HistHeading">3. Histórico de roteirizações da rota e turno</h4>
          </div>
          <div id="f17HistoricoBox" class="f17-history-list" aria-live="polite"></div>
        </section>
      </div>
      <div class="modal-footer">
        <button type="button" id="f17RotFecharFooterBtn" class="btn btn-secondary btn-sm">Fechar</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  const fechar = () => closeModal(dialog);
  dialog.querySelector('#f17RotFecharBtn')?.addEventListener('click', fechar);
  dialog.querySelector('#f17RotFecharFooterBtn')?.addEventListener('click', fechar);
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) fechar();
  });

  dialog.querySelector('#f17RotaSelect')?.addEventListener('change', () => {
    descartarPreviaLocal(false);
    popularTurnos();
    popularExtremos();
    void carregarHistorico();
  });
  dialog.querySelector('#f17TurnoSelect')?.addEventListener('change', () => {
    descartarPreviaLocal(false);
    popularExtremos();
    void carregarHistorico();
  });
  dialog.querySelector('#f17InicioParadaSelect')?.addEventListener('change', () => {
    descartarPreviaLocal(false);
    atualizarEstadoValidacao();
  });
  dialog.querySelector('#f17FimParadaSelect')?.addEventListener('change', () => {
    descartarPreviaLocal(false);
    atualizarEstadoValidacao();
  });

  dialog.querySelector('#f17BtnGerarPrevia')?.addEventListener('click', () => void solicitarPrevia());
  dialog.querySelector('#f17BtnDescartarPrevia')?.addEventListener('click', () => descartarPreviaLocal(true));
  dialog.querySelector('#f17BtnExportarPdf')?.addEventListener('click', () => void exportarFolhaPdf());
  dialog.querySelector('#f17BtnAplicarOrdem')?.addEventListener('click', () => void confirmarEAplicar());
  dialog.querySelector('#f17BtnRecarregarHistorico')?.addEventListener('click', () => void carregarHistorico());

  dialog.querySelector('#f17HistoricoBox')?.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('.f17-btn-reverter-historico');
    if (btn?.dataset.id) {
      void confirmarEReverter(btn.dataset.id);
    }
  });

  return dialog;
}

function popularRotas(rotaIdInicial?: string): void {
  const sel = document.getElementById('f17RotaSelect') as HTMLSelectElement | null;
  if (!sel) return;
  const ativas = rotasCache.filter((r) => r.ativa);
  if (ativas.length === 0) {
    sel.innerHTML = '<option value="">Nenhuma rota ativa</option>';
    return;
  }
  const prev = rotaIdInicial || sel.value;
  sel.innerHTML = ativas
    .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.codigo)} — ${escapeHtml(r.nome)}</option>`)
    .join('');
  if (prev && ativas.some((r) => r.id === prev)) {
    sel.value = prev;
  }
}

function popularTurnos(): void {
  const sel = document.getElementById('f17TurnoSelect') as HTMLSelectElement | null;
  if (!sel) return;
  const rota = obterRotaSelecionada();
  const turnos = rota && Array.isArray(rota.turnos) && rota.turnos.length > 0
    ? rota.turnos.filter((t) => (TURNOS_ROTEIRIZACAO as readonly string[]).includes(t))
    : [];
  if (turnos.length === 0) {
    sel.innerHTML = '<option value="">Sem turno cadastrado</option>';
    return;
  }
  const prev = sel.value;
  sel.innerHTML = turnos
    .map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
    .join('');
  if (prev && turnos.includes(prev)) sel.value = prev;
}

function popularExtremos(): void {
  const rota = obterRotaSelecionada();
  const turno = obterTurnoSelecionado();
  const elegiveis = rota ? filtrarParadasElegiveisRoteirizacao(paradasCache, rota.id, turno) : [];

  const countBadge = document.getElementById('f17ParadasCountStatus');
  if (countBadge) {
    countBadge.textContent = `${elegiveis.length} ${elegiveis.length === 1 ? 'parada elegível' : 'paradas elegíveis'}`;
    countBadge.className = `f17-badge ${elegiveis.length >= 2 && elegiveis.length <= 30 ? 'f17-badge--ok' : 'f17-badge--warn'}`;
  }

  const selIni = document.getElementById('f17InicioParadaSelect') as HTMLSelectElement | null;
  const selFim = document.getElementById('f17FimParadaSelect') as HTMLSelectElement | null;
  if (!selIni || !selFim) return;

  if (elegiveis.length === 0) {
    selIni.innerHTML = '<option value="">Sem paradas elegíveis</option>';
    selFim.innerHTML = '<option value="">Sem paradas elegíveis</option>';
  } else {
    const opts = elegiveis
      .map((p, idx) => `<option value="${escapeHtml(p.id)}">#${idx + 1} (ord ${escapeHtml(String(p.ordem_rota))}) — ${escapeHtml(p.nome)}</option>`)
      .join('');
    selIni.innerHTML = opts;
    selFim.innerHTML = opts;
    selIni.value = elegiveis[0].id;
    selFim.value = elegiveis.length > 1 ? elegiveis[elegiveis.length - 1].id : elegiveis[0].id;
  }

  atualizarEstadoValidacao();
}

function atualizarEstadoValidacao(): { ok: boolean; erro?: string } {
  const rota = obterRotaSelecionada();
  const turno = obterTurnoSelecionado();
  const elegiveis = rota ? filtrarParadasElegiveisRoteirizacao(paradasCache, rota.id, turno) : [];
  const ini = (document.getElementById('f17InicioParadaSelect') as HTMLSelectElement | null)?.value || '';
  const fim = (document.getElementById('f17FimParadaSelect') as HTMLSelectElement | null)?.value || '';

  const valid = validarSelecaoRoteirizacao({
    rota,
    turno,
    inicioParadaId: ini,
    fimParadaId: fim,
    paradasElegiveis: elegiveis,
  });

  const alerta = document.getElementById('f17SelecaoAlerta');
  if (alerta) {
    if (!valid.ok && valid.erro) {
      alerta.textContent = valid.erro;
      alerta.classList.remove('hidden');
    } else {
      alerta.textContent = '';
      alerta.classList.add('hidden');
    }
  }

  const btnPrevia = document.getElementById('f17BtnGerarPrevia') as HTMLButtonElement | null;
  if (btnPrevia) {
    btnPrevia.classList.toggle('hidden', !podeOperarAtual);
    btnPrevia.disabled = !podeOperarAtual || !valid.ok;
  }

  const aplicarWrap = document.getElementById('f17AplicarWrap');
  const btnAplicar = document.getElementById('f17BtnAplicarOrdem') as HTMLButtonElement | null;
  aplicarWrap?.classList.toggle('hidden', !podeOperarAtual);
  btnAplicar?.classList.toggle('hidden', !podeOperarAtual);

  return valid;
}

function descartarPreviaLocal(mostrarAviso: boolean): void {
  previaAtual = null;
  selecaoPrevia = null;
  paradasOriginaisSnapshot = [];
  document.getElementById('f17PreviaSection')?.classList.add('hidden');
  document.getElementById('f17PreviaTbody')?.replaceChildren();
  document.getElementById('f17PreviaKpis')?.replaceChildren();
  document.getElementById('f17PreviaAtribuicao')?.classList.add('hidden');
  const obs = document.getElementById('f17ObservacaoInput') as HTMLTextAreaElement | null;
  if (obs) obs.value = '';
  limparPreviaItinerarioNoMapa();
  if (mostrarAviso) {
    setStatusBanner('Prévia descartada. A ordem cadastrada permaneceu intacta.', 'info');
  }
}

function renderizarPrevia(): void {
  if (!previaAtual || !selecaoPrevia) return;
  const sec = document.getElementById('f17PreviaSection');
  const kpis = document.getElementById('f17PreviaKpis');
  const tbody = document.getElementById('f17PreviaTbody');
  const atribBox = document.getElementById('f17PreviaAtribuicao');
  if (!sec || !kpis || !tbody) return;

  const comparacao = compararSequenciaParadas(paradasOriginaisSnapshot, previaAtual.paradas);
  const alertasVia = comparacao.filter((r) => r.alertaDistanciaVia).length;

  kpis.innerHTML = `
    <div class="f17-kpi-box">
      <span>Distância total</span>
      <strong>${escapeHtml(formatarDistanciaMetros(previaAtual.distancia_metros))}</strong>
    </div>
    <div class="f17-kpi-box">
      <span>Duração estimada</span>
      <strong>${escapeHtml(formatarDuracaoSegundos(previaAtual.duracao_estimada_segundos))}</strong>
    </div>
    <div class="f17-kpi-box">
      <span>Paradas</span>
      <strong>${escapeHtml(String(comparacao.length))}</strong>
    </div>
    <div class="f17-kpi-box">
      <span>Avisos &gt; ${ALERTA_DISTANCIA_VIA_METROS} m</span>
      <strong>${escapeHtml(String(alertasVia))}</strong>
    </div>
  `;

  if (atribBox) {
    if (previaAtual.atribuicao) {
      const lic = sanitizeHref(previaAtual.atribuicao.licenca, 'https://www.openstreetmap.org/copyright');
      const fix = sanitizeHref(previaAtual.atribuicao.corrigir_mapa, 'https://www.openstreetmap.org/fixthemap');
      atribBox.innerHTML =
        `Créditos do trajeto (${escapeHtml(previaAtual.provedor)}): <strong>${escapeHtml(previaAtual.atribuicao.roteamento)}</strong> · ` +
        `${escapeHtml(previaAtual.atribuicao.dados)} (` +
        `<a href="${escapeHtml(lic)}" target="_blank" rel="noopener noreferrer">Licença ODbL</a> · ` +
        `<a href="${escapeHtml(fix)}" target="_blank" rel="noopener noreferrer">Corrigir mapa</a>).`;
      atribBox.classList.remove('hidden');
    } else {
      atribBox.classList.add('hidden');
    }
  }

  tbody.innerHTML = comparacao
    .map(
      (r) => `
      <tr class="${r.alertaDistanciaVia ? 'f17-row-warn' : ''}">
        <td>#${escapeHtml(String(r.ordem_anterior_pos))} <span class="f17-muted">(cad. ${escapeHtml(String(r.ordem_anterior_valor))})</span></td>
        <td><strong>#${escapeHtml(String(r.ordem_sugerida))}</strong></td>
        <td>${escapeHtml(r.nome)}</td>
        <td>${r.papel ? `<span class="f17-badge f17-badge--info">${r.papel === 'INICIO' ? 'Início' : 'Fim'}</span>` : '—'}</td>
        <td>
          ${escapeHtml(String(r.distancia_ate_via_metros))} m
          ${r.alertaDistanciaVia ? '<span class="f17-badge f17-badge--warn">Revisar em campo</span>' : ''}
        </td>
      </tr>`,
    )
    .join('');

  sec.classList.remove('hidden');
  renderizarPreviaItinerarioNoMapa(previaAtual.geometria, previaAtual.paradas, previaAtual.atribuicao);
}

async function extrairErroEdge(error: any, data: any): Promise<{ erro: any; status?: number }> {
  let status: number | undefined;
  let body: any = data;
  if (error?.context && typeof error.context === 'object') {
    status = Number(error.context.status) || undefined;
    if (typeof error.context.json === 'function') {
      try {
        body = await error.context.json();
      } catch {
        // mantém body anterior
      }
    }
  }
  const merged = {
    code: body?.code || error?.code,
    mensagem: body?.mensagem || body?.message || error?.message,
    status: status ?? body?.status ?? error?.status,
  };
  return { erro: merged, status: merged.status };
}

async function solicitarPrevia(): Promise<void> {
  if (!podeOperarAtual) return;
  const valid = atualizarEstadoValidacao();
  if (!valid.ok) {
    setStatusBanner(valid.erro || 'Revise a seleção antes de gerar a prévia.', 'warn');
    return;
  }

  const rota = obterRotaSelecionada();
  const turno = obterTurnoSelecionado();
  const ini = (document.getElementById('f17InicioParadaSelect') as HTMLSelectElement | null)?.value || '';
  const fim = (document.getElementById('f17FimParadaSelect') as HTMLSelectElement | null)?.value || '';
  if (!rota) return;

  const snapshot = filtrarParadasElegiveisRoteirizacao(paradasCache, rota.id, turno);
  const selecao: SelecaoRoteirizacao = {
    rota_id: rota.id,
    turno,
    inicio_parada_id: ini,
    fim_parada_id: fim,
  };

  const btn = document.getElementById('f17BtnGerarPrevia') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Calculando prévia...';
  }
  setStatusBanner('Consultando motor de roteirização (sem alterar o cadastro)...', 'info');

  try {
    const { data, error } = await getSb().functions.invoke('transporte-roteirizacao', { body: selecao });
    if (error || !data?.ok) {
      const { erro, status } = await extrairErroEdge(error, data);
      setStatusBanner(traduzirErroRoteirizacao(erro, status), status === 429 ? 'warn' : 'error');
      return;
    }

    paradasOriginaisSnapshot = snapshot;
    selecaoPrevia = selecao;
    previaAtual = data as PreviaRoteirizacaoResponse;
    renderizarPrevia();
    setStatusBanner('Prévia calculada. Revise a comparação abaixo antes de aplicar ou exportar.', 'ok');
  } catch (err: any) {
    setStatusBanner(traduzirErroRoteirizacao(err), 'error');
  } finally {
    if (btn) {
      btn.textContent = 'Gerar prévia';
      atualizarEstadoValidacao();
    }
  }
}

async function exportarFolhaPdf(): Promise<void> {
  if (!previaAtual || !selecaoPrevia) return;
  const rota = rotasCache.find((r) => r.id === selecaoPrevia?.rota_id);
  const btn = document.getElementById('f17BtnExportarPdf') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Gerando PDF...';
  }

  try {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

    let page = doc.addPage([595.28, 841.89]);
    let y = 790;
    const ensureSpace = (minY: number) => {
      if (y < minY) {
        page = doc.addPage([595.28, 841.89]);
        y = 790;
      }
    };

    page.drawText(toWinAnsiSafe('SMEB CEARA-MIRIM/RN - FOLHA DE CAMPO DE ITINERARIO'), {
      x: 44,
      y,
      size: 11,
      font: fontBold,
      color: rgb(0.125, 0.22, 0.53),
    });
    y -= 20;
    page.drawText(toWinAnsiSafe('STATUS: PREVIA NAO APLICADA (SUJEITA A REVISAO HUMANA)'), {
      x: 44,
      y,
      size: 10,
      font: fontBold,
      color: rgb(0.7, 0.32, 0.03),
    });
    y -= 20;
    page.drawText(
      toWinAnsiSafe(`Rota: ${rota ? `${rota.codigo} - ${rota.nome}` : selecaoPrevia.rota_id} | Turno: ${selecaoPrevia.turno}`),
      { x: 44, y, size: 10.5, font: fontBold, color: rgb(0.07, 0.09, 0.15) },
    );
    y -= 16;
    page.drawText(
      toWinAnsiSafe(
        `Distancia: ${formatarDistanciaMetros(previaAtual.distancia_metros)} | Duracao estimada (sem embarque): ${formatarDuracaoSegundos(previaAtual.duracao_estimada_segundos)} | Provedor: ${previaAtual.provedor}`,
      ),
      { x: 44, y, size: 9.5, font: fontRegular, color: rgb(0.25, 0.3, 0.36) },
    );
    y -= 22;

    const comp = compararSequenciaParadas(paradasOriginaisSnapshot, previaAtual.paradas);
    page.drawText(toWinAnsiSafe('ORDEM SUGERIDA | ANTERIOR | PARADA | EXTREMOS | DIST. VIA'), {
      x: 44,
      y,
      size: 8.5,
      font: fontBold,
      color: rgb(0.12, 0.16, 0.23),
    });
    y -= 10;
    page.drawLine({ start: { x: 44, y }, end: { x: 551, y }, thickness: 0.8, color: rgb(0.78, 0.82, 0.88) });
    y -= 14;

    for (const row of comp) {
      ensureSpace(70);
      const papel = row.papel === 'INICIO' ? 'INICIO' : row.papel === 'FIM' ? 'FIM' : '-';
      const alerta = row.alertaDistanciaVia ? ' [REVISAR]' : '';
      const linha = `#${row.ordem_sugerida} | Ant. #${row.ordem_anterior_pos} (cad ${row.ordem_anterior_valor}) | ${row.nome.slice(0, 40)} | ${papel} | ${row.distancia_ate_via_metros} m${alerta}`;
      page.drawText(toWinAnsiSafe(linha), {
        x: 44,
        y,
        size: 9,
        font: row.alertaDistanciaVia ? fontBold : fontRegular,
        color: row.alertaDistanciaVia ? rgb(0.47, 0.21, 0.06) : rgb(0.1, 0.12, 0.18),
      });
      y -= 15;
    }

    ensureSpace(70);
    y -= 14;
    page.drawLine({ start: { x: 44, y }, end: { x: 551, y }, thickness: 0.8, color: rgb(0.78, 0.82, 0.88) });
    y -= 14;
    if (previaAtual.atribuicao) {
      page.drawText(
        toWinAnsiSafe(`Creditos: ${previaAtual.atribuicao.roteamento} | ${previaAtual.atribuicao.dados}`),
        { x: 44, y, size: 8, font: fontRegular, color: rgb(0.32, 0.36, 0.42) },
      );
      y -= 12;
      page.drawText(
        toWinAnsiSafe(`Licenca: ${previaAtual.atribuicao.licenca} | Corrigir mapa: ${previaAtual.atribuicao.corrigir_mapa}`),
        { x: 44, y, size: 8, font: fontRegular, color: rgb(0.32, 0.36, 0.42) },
      );
      y -= 12;
    }
    page.drawText(toWinAnsiSafe(`Emitido em ${fmtDataHoraBr(new Date().toISOString())} - Hub Olympos`), {
      x: 44,
      y,
      size: 8,
      font: fontRegular,
      color: rgb(0.38, 0.42, 0.48),
    });

    const bytes = await doc.save();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `folha_itinerario_${rota?.codigo || 'rota'}_${selecaoPrevia.turno}.pdf`.replace(/[^A-Za-z0-9_.-]/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Folha de itinerário (PDF) exportada com sucesso!');
  } catch {
    setStatusBanner('Não foi possível gerar a folha de itinerário em PDF neste navegador.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Exportar folha de itinerário (PDF)';
    }
  }
}

async function recarregarCadastroLocal(): Promise<void> {
  if (!onRecarregarCallback) return;
  const fresh = await onRecarregarCallback();
  rotasCache = fresh.rotas;
  paradasCache = fresh.paradas;
  popularExtremos();
}

async function confirmarEAplicar(): Promise<void> {
  if (!podeOperarAtual || !previaAtual || !selecaoPrevia) return;
  const ok = await confirmarAcao({
    title: 'Confirmar e aplicar nova ordem',
    message: `Aplicar a sequência sugerida de ${previaAtual.paradas.length} paradas no turno ${selecaoPrevia.turno}? A operação será registrada no histórico reversível.`,
    confirmLabel: 'Aplicar nova ordem',
  });
  if (!ok) return;

  const obs = (document.getElementById('f17ObservacaoInput') as HTMLTextAreaElement | null)?.value || '';
  const p_payload = montarPayloadAplicarOrdemRevisada({
    selecao: selecaoPrevia,
    paradasOriginais: paradasOriginaisSnapshot,
    previa: previaAtual,
    observacao: obs,
  });

  const btn = document.getElementById('f17BtnAplicarOrdem') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;

  try {
    const { data, error } = await getSb().rpc('rpc_transporte_aplicar_ordem_paradas_revisada', { p_payload });
    if (error) {
      const msg = traduzirErroRoteirizacao(error, error?.status);
      setStatusBanner(msg, error.code === 'PT409' ? 'warn' : 'error');
      if (error.code === 'PT409') {
        await recarregarCadastroLocal();
        await carregarHistorico();
      }
      return;
    }

    if (data?.alterada === false) {
      setStatusBanner('A ordem sugerida já estava vigente. Nenhuma alteração foi gravada.', 'info');
      showToast('Ordem já estava vigente.');
      return;
    }

    descartarPreviaLocal(false);
    await recarregarCadastroLocal();
    await carregarHistorico();
    setStatusBanner('Nova ordem aplicada e registrada no histórico. Você pode desfazer a aplicação abaixo.', 'ok');
    showToast('Ordem das paradas atualizada com sucesso!');
  } catch (err: any) {
    setStatusBanner(traduzirErroRoteirizacao(err), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function confirmarEReverter(historicoId: string): Promise<void> {
  if (!podeOperarAtual || !historicoId) return;
  const ok = await confirmarAcao({
    title: 'Desfazer aplicação de ordem',
    message: 'Restaurar as posições originais registradas neste evento do histórico?',
    confirmLabel: 'Desfazer aplicação',
    danger: true,
  });
  if (!ok) return;

  try {
    const p_payload = montarPayloadReverterOrdem(historicoId);
    const { error } = await getSb().rpc('rpc_transporte_aplicar_ordem_paradas_revisada', { p_payload });
    if (error) {
      const msg = traduzirErroRoteirizacao(error, error?.status);
      setStatusBanner(msg, error.code === 'PT409' ? 'warn' : 'error');
      if (error.code === 'PT409') {
        await recarregarCadastroLocal();
        await carregarHistorico();
      }
      return;
    }

    descartarPreviaLocal(false);
    await recarregarCadastroLocal();
    await carregarHistorico();
    setStatusBanner('Aplicação desfeita. As posições originais das paradas foram restauradas.', 'ok');
    showToast('Ordem original restaurada com sucesso!');
  } catch (err: any) {
    setStatusBanner(traduzirErroRoteirizacao(err), 'error');
  }
}

function nomeParada(id: string): string {
  return paradasCache.find((p) => p.id === id)?.nome || id.slice(0, 8);
}

function formatarSequenciaResumida(ordem: readonly { parada_id: string; ordem_rota: number }[] | undefined): string {
  if (!Array.isArray(ordem) || ordem.length === 0) return '—';
  return ordem
    .map((o) => `#${o.ordem_rota} ${nomeParada(o.parada_id)}`)
    .join(' → ');
}

function renderizarHistorico(): void {
  const box = document.getElementById('f17HistoricoBox');
  if (!box) return;
  if (historicoAtual.length === 0) {
    box.innerHTML = '<p class="f17-muted" style="margin:0;">Nenhum evento de roteirização registrado para esta rota e turno.</p>';
    return;
  }

  const revertidos = new Set(
    historicoAtual.map((h) => h.reversao_de).filter((id): id is string => Boolean(id)),
  );

  box.innerHTML = historicoAtual
    .map((h) => {
      const isReversao = Boolean(h.reversao_de);
      const jaRevertido = revertidos.has(h.id);
      return `
        <article class="f17-history-item" data-historico-id="${escapeHtml(h.id)}">
          <div class="f17-section-head">
            <div class="f17-actions-row">
              <span class="f17-badge ${isReversao ? 'f17-badge--info' : jaRevertido ? 'f17-badge--warn' : 'f17-badge--ok'}">
                ${isReversao ? `Reversão de ${escapeHtml(String(h.reversao_de).slice(0, 8))}` : jaRevertido ? 'Aplicação (desfeita)' : 'Aplicação'}
              </span>
              <span class="f17-muted">${escapeHtml(fmtDataHoraBr(h.aplicado_em))}</span>
            </div>
            ${
              !isReversao && !jaRevertido && podeOperarAtual
                ? `<button type="button" class="btn btn-secondary btn-sm f17-btn-reverter-historico" data-id="${escapeHtml(h.id)}">Desfazer aplicação</button>`
                : ''
            }
          </div>
          <div class="f17-mono"><strong>Antes:</strong> ${escapeHtml(formatarSequenciaResumida(h.ordem_anterior))}</div>
          <div class="f17-mono"><strong>Depois:</strong> ${escapeHtml(formatarSequenciaResumida(h.ordem_aplicada))}</div>
          ${
            !isReversao && (h.distancia_metros !== null || h.duracao_estimada_segundos !== null)
              ? `<div class="f17-muted">Distância: ${escapeHtml(formatarDistanciaMetros(h.distancia_metros))} · Duração estimada: ${escapeHtml(formatarDuracaoSegundos(h.duracao_estimada_segundos))}</div>`
              : ''
          }
          ${h.observacao_operacional ? `<div class="f17-muted">Obs.: ${escapeHtml(h.observacao_operacional)}</div>` : ''}
        </article>`;
    })
    .join('');
}

async function carregarHistorico(): Promise<void> {
  const box = document.getElementById('f17HistoricoBox');
  const rota = obterRotaSelecionada();
  const turno = obterTurnoSelecionado();
  if (!box) return;
  if (!rota) {
    historicoAtual = [];
    renderizarHistorico();
    return;
  }

  const seq = ++historicoSeq;
  box.innerHTML = '<p class="f17-muted" style="margin:0;">Consultando histórico...</p>';
  try {
    const { data, error } = await getSb()
      .from('transporte_roteirizacoes_historico')
      .select(
        'id, rota_id, turno, inicio_parada_id, fim_parada_id, distancia_metros, duracao_estimada_segundos, ordem_anterior, ordem_aplicada, geometria_geojson, observacao_operacional, aplicado_por, aplicado_em, reversao_de',
      )
      .eq('rota_id', rota.id)
      .eq('turno', turno)
      .order('aplicado_em', { ascending: false })
      .limit(25);
    if (seq !== historicoSeq) return;
    if (error) {
      box.innerHTML = `<div class="f17-status-banner is-error">${escapeHtml(traduzirErroRoteirizacao(error))}</div>`;
      return;
    }
    historicoAtual = Array.isArray(data) ? (data as HistoricoRoteirizacaoItem[]) : [];
    renderizarHistorico();
  } catch (err: any) {
    if (seq !== historicoSeq) return;
    box.innerHTML = `<div class="f17-status-banner is-error">${escapeHtml(traduzirErroRoteirizacao(err))}</div>`;
  }
}

export function abrirPainelRoteirizacaoAssistida(params: AbrirRoteirizacaoParams): void {
  rotasCache = params.rotas;
  paradasCache = params.paradas;
  podeOperarAtual = params.podeOperar;
  onRecarregarCallback = params.onRecarregarTransporte;

  const dialog = garantirDialogo();
  const modoBadge = document.getElementById('f17RotModoBadge');
  if (modoBadge) {
    modoBadge.innerHTML = podeOperarAtual
      ? '<span class="f17-badge f17-badge--ok">Operação habilitada (transporte.operar)</span>'
      : '<span class="f17-badge f17-badge--info">Somente leitura — consulta ao histórico (transporte.ver)</span>';
  }

  descartarPreviaLocal(false);
  setStatusBanner('', 'info');
  popularRotas(params.rotaIdInicial);
  popularTurnos();
  popularExtremos();
  openModal(dialog);
  void carregarHistorico();
}
