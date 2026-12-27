/**
 * Onda F18.1 (Ciclo 6) — Bridge lazy de Auditoria Preventiva da Folha (Migração 099).
 *
 * Regras de acesso e governança:
 *   - Acesso restrito a perfis ativos ENCARREGADO de GABINETE, JURIDICO ou RECURSOS_HUMANOS,
 *     com `servidores.ver` e sessão `aal2` (verificado via `checkMfaStatus()`).
 *   - O moderador global fica bloqueado conforme normalização da 038 / validação da 099.
 *   - Limpa estado em memória ao sair, trocar de perfil ou mudar a competência.
 *   - Descarta respostas assíncronas atrasadas (`consultaSeq`).
 *   - Nenhuma consulta periódica automática (a leitura é auditada no backend).
 *   - Montar minuta apenas preenche rascunho em #oficios sem numerar, emitir ou alterar achado.
 */

import '../../styles/f18Integracao.css';
import { confirmarAcao } from '../../core/dialogService';
import { closeModal, openModal } from '../../core/modalManager';
import { escapeHtml, showToast } from '../../core/navigationShell';
import { getContextoAtual, temPermissao } from '../../core/rbacEngine';
import {
  type AchadoAuditoriaFolha,
  avaliarAcessoAuditoriaFolha,
  contarEmEsclarecimento,
  montarRascunhoMinutaEsclarecimento,
  normalizarParecerSaneamento,
  PARECER_MAX_LEN,
  PARECER_MIN_LEN,
  type ResumoAuditoriaFolhaResponse,
  rotuloStatusSaneamento,
  rotuloTipologiaFolha,
  SEVERIDADE_LABEL_MAP,
  STATUS_SANEAMENTO_LABELS,
  statusPermitidosParaTransicao,
  TIPOLOGIAS_AUDITORIA_FOLHA,
  traduzirErroAuditoriaFolha,
  validarCompetenciaAuditoria,
  validarSaneamentoFolha,
} from '../f18Contratos';

export const F18_MINUTA_DRAFT_STORAGE_KEY = 'olympos_f18_minuta_draft_v1';

const DIALOG_ID = 'modalComplianceFolhaTce';

let authListenerBound = false;
let currentAalCache = 'aal1';
let acessoPermitido = false;
let resumoAtual: ResumoAuditoriaFolhaResponse | null = null;
let achadoSelecionadoId = '';
let consultaSeq = 0;
let salvandoDecisao = false;

function getSb(): any {
  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb) throw new Error('Cliente Supabase não inicializado.');
  return sb;
}

function competenciaPadrao(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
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

function setStatusFolha(texto: string, tipo: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById('f18FolhaStatusBanner');
  if (!el) return;
  el.className = 'f18-status-banner';
  if (tipo !== 'info') el.classList.add(`is-${tipo}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

function limparEstadoMemoria(opts?: { limparCompetencia?: boolean }): void {
  consultaSeq++;
  resumoAtual = null;
  achadoSelecionadoId = '';
  salvandoDecisao = false;

  const parecerEl = document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null;
  if (parecerEl) parecerEl.value = '';
  atualizarContadorParecer();

  if (opts?.limparCompetencia) {
    const compEl = document.getElementById('f18FolhaCompetenciaInput') as HTMLInputElement | null;
    if (compEl) compEl.value = competenciaPadrao();
  }

  renderizarResumo();
  renderizarPainelDecisao();
}

function garantirDialogo(): HTMLDialogElement {
  const existing = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
  if (existing) return existing;

  const dialog = document.createElement('dialog');
  dialog.id = DIALOG_ID;
  dialog.className = 'olympos-native-dialog olympos-modal-dialog';
  dialog.setAttribute('aria-labelledby', 'f18FolhaTitle');
  dialog.innerHTML = `
    <div class="modal-card f18-dialog-card">
      <div class="modal-header">
        <div>
          <h3 id="f18FolhaTitle" class="modal-title">Auditoria preventiva da folha · TCE-RN</h3>
          <p class="f18-muted" style="margin:2px 0 0;">Triagem assistida por competência (migração 099) com decisão humana auditada.</p>
        </div>
        <button type="button" id="f18FolhaFecharBtn" class="modal-close-btn" aria-label="Fechar auditoria preventiva da folha">×</button>
      </div>
      <div class="modal-body f18-dialog-body">
        <div class="f18-guardrail-banner" role="note">
          <span><strong>Revisão humana obrigatória:</strong> os indícios não decidem regularidade, não notificam automaticamente e não alteram folha ou licenças. Não registre dados pessoais ou clínicos no parecer.</span>
        </div>

        <div id="f18FolhaPerfilInfo" class="f18-actions-row"></div>
        <div id="f18FolhaAcessoNegado" class="f18-status-banner is-error hidden" role="alert"></div>
        <div id="f18FolhaStatusBanner" class="f18-status-banner hidden" role="status" aria-live="polite"></div>

        <div id="f18FolhaConteudo" class="f18-stack">
          <section class="f18-section-card" aria-labelledby="f18FolhaSec1">
            <div class="f18-section-head">
              <h4 id="f18FolhaSec1">1. Consultar competência</h4>
              <span class="f18-muted">A leitura é auditada. Sem atualização automática.</span>
            </div>
            <form id="formF18FolhaConsulta" class="f18-form-grid">
              <div class="f18-field">
                <label for="f18FolhaCompetenciaInput">Competência (AAAA-MM) *</label>
                <input id="f18FolhaCompetenciaInput" type="text" inputmode="numeric" maxlength="7" placeholder="2026-12" value="${competenciaPadrao()}" required />
              </div>
              <div class="f18-actions-row">
                <button type="submit" id="btnF18FolhaConsultar" class="btn btn-primary btn-sm">Consultar competência</button>
              </div>
            </form>
          </section>

          <section id="f18FolhaResumoSection" class="f18-section-card hidden" aria-labelledby="f18FolhaSec2">
            <div class="f18-section-head">
              <h4 id="f18FolhaSec2">2. Indicadores e achados da competência</h4>
              <span id="f18FolhaCompBadge" class="f18-badge f18-badge--info"></span>
            </div>

            <div id="f18FolhaEstadoLote" class="f18-status-banner hidden" role="status"></div>

            <div id="f18FolhaKpis" class="f18-kpi-grid hidden">
              <div class="f18-kpi-box"><span>Total de achados</span><strong id="f18FolhaKpiTotal">0</strong></div>
              <div class="f18-kpi-box"><span>Pendentes</span><strong id="f18FolhaKpiPendentes">0</strong></div>
              <div class="f18-kpi-box"><span>Em esclarecimento</span><strong id="f18FolhaKpiEsclarecimento">0</strong></div>
              <div class="f18-kpi-box"><span>Encerrados</span><strong id="f18FolhaKpiEncerrados">0</strong></div>
            </div>

            <div id="f18FolhaTipologias" class="f18-chip-grid hidden"></div>
            <div id="f18FolhaTabelaWrap"></div>
          </section>

          <section id="f18FolhaDecisaoSection" class="f18-section-card hidden" aria-labelledby="f18FolhaSec3">
            <div class="f18-section-head">
              <h4 id="f18FolhaSec3">3. Registrar decisão de saneamento</h4>
              <button type="button" id="btnF18FolhaCancelarDecisao" class="btn btn-ghost btn-sm">Cancelar seleção</button>
            </div>
            <div id="f18FolhaDecisaoAlvo" class="f18-muted"></div>
            <form id="formF18FolhaDecisao" class="f18-stack">
              <div class="f18-form-grid">
                <div class="f18-field">
                  <label for="f18FolhaDestinoSelect">Novo encaminhamento *</label>
                  <select id="f18FolhaDestinoSelect" required></select>
                </div>
              </div>
              <div class="f18-field">
                <label for="f18FolhaParecerInput">Parecer técnico (${PARECER_MIN_LEN} a ${PARECER_MAX_LEN} caracteres, sem dados pessoais ou clínicos) *</label>
                <textarea id="f18FolhaParecerInput" maxlength="${PARECER_MAX_LEN}" placeholder="Descreva a justificativa objetiva e as evidências documentais conferidas..." required></textarea>
                <div id="f18FolhaParecerCount" class="f18-muted" aria-live="polite">0 / ${PARECER_MAX_LEN} caracteres normalizados</div>
              </div>
              <div class="f18-actions-row">
                <button type="submit" id="btnF18FolhaSalvarDecisao" class="btn btn-primary btn-sm">Confirmar decisão</button>
              </div>
            </form>
          </section>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" id="f18FolhaFecharFooterBtn" class="btn btn-secondary btn-sm">Fechar</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  const fechar = () => closeModal(dialog);
  dialog.querySelector('#f18FolhaFecharBtn')?.addEventListener('click', fechar);
  dialog.querySelector('#f18FolhaFecharFooterBtn')?.addEventListener('click', fechar);
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) fechar();
  });

  dialog.querySelector('#f18FolhaCompetenciaInput')?.addEventListener('input', () => {
    // Limpa lista e parecer ao trocar a competência
    if (resumoAtual) {
      limparEstadoMemoria();
      setStatusFolha('Competência alterada. Clique em "Consultar competência" para carregar os dados.', 'info');
    }
  });

  dialog.querySelector('#formF18FolhaConsulta')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void consultarCompetencia();
  });

  dialog.querySelector('#f18FolhaTabelaWrap')?.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    const btnDec = target?.closest<HTMLButtonElement>('.f18-btn-selecionar-achado');
    if (btnDec?.dataset.id) {
      achadoSelecionadoId = btnDec.dataset.id;
      const parecerEl = document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null;
      if (parecerEl) parecerEl.value = '';
      atualizarContadorParecer();
      renderizarPainelDecisao();
      document.getElementById('f18FolhaDestinoSelect')?.focus();
      return;
    }
    const btnMin = target?.closest<HTMLButtonElement>('.f18-btn-minuta-achado');
    if (btnMin?.dataset.id) {
      abrirMinutaParaAchado(btnMin.dataset.id);
    }
  });

  dialog.querySelector('#btnF18FolhaCancelarDecisao')?.addEventListener('click', () => {
    achadoSelecionadoId = '';
    const parecerEl = document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null;
    if (parecerEl) parecerEl.value = '';
    atualizarContadorParecer();
    renderizarPainelDecisao();
  });

  dialog.querySelector('#f18FolhaParecerInput')?.addEventListener('input', atualizarContadorParecer);
  dialog.querySelector('#formF18FolhaDecisao')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void registrarDecisao();
  });

  if (!authListenerBound) {
    authListenerBound = true;
    window.addEventListener('olympos:auth-changed', () => {
      limparEstadoMemoria({ limparCompetencia: true });
      setStatusFolha('', 'info');
      const dlg = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
      if (dlg?.open) {
        void atualizarAcessoEPerfil();
      }
    });
  }

  return dialog;
}

function atualizarContadorParecer(): void {
  const parecerEl = document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null;
  const counterEl = document.getElementById('f18FolhaParecerCount');
  if (!counterEl) return;
  const len = normalizarParecerSaneamento(parecerEl?.value).length;
  counterEl.textContent = `${len} / ${PARECER_MAX_LEN} caracteres normalizados${len > 0 && len < PARECER_MIN_LEN ? ` (mínimo ${PARECER_MIN_LEN})` : ''}`;
}

async function atualizarAcessoEPerfil(): Promise<boolean> {
  const infoBox = document.getElementById('f18FolhaPerfilInfo');
  const bloqueio = document.getElementById('f18FolhaAcessoNegado');
  const conteudo = document.getElementById('f18FolhaConteudo');
  const seq = consultaSeq;

  let aal = 'aal1';
  try {
    const supa = (window as any).OlymposSupabase;
    if (supa && typeof supa.checkMfaStatus === 'function') {
      const st = await supa.checkMfaStatus();
      aal = String(st?.currentLevel || st?.currentAal || 'aal1').toLowerCase();
    }
  } catch {
    aal = 'aal1';
  }
  if (seq !== consultaSeq) return false;
  currentAalCache = aal;

  const ctx = getContextoAtual();
  const aval = avaliarAcessoAuditoriaFolha(ctx, aal);
  acessoPermitido = aval.permitido;

  if (infoBox) {
    const badges: string[] = [];
    if (ctx?.setorNome) {
      badges.push(
        `<span class="f18-badge f18-badge--info">${escapeHtml(ctx.setorNome)} (${escapeHtml(ctx.cargoSetor || ctx.roleLegado)})</span>`,
      );
    }
    badges.push(
      aal === 'aal2'
        ? '<span class="f18-badge f18-badge--ok">Sessão MFA: AAL2</span>'
        : `<span class="f18-badge f18-badge--warn">Sessão MFA: ${escapeHtml(aal.toUpperCase())}</span>`,
    );
    infoBox.innerHTML = badges.join(' ');
  }

  conteudo?.classList.toggle('hidden', !aval.permitido);
  if (bloqueio) {
    bloqueio.classList.toggle('hidden', aval.permitido);
    if (!aval.permitido) {
      bloqueio.textContent = aval.motivo || 'Acesso negado à auditoria preventiva da folha.';
    }
  }
  return aval.permitido;
}

function severidadeBadgeClass(sev: string): string {
  if (sev === 'ALTA') return 'f18-badge--danger';
  if (sev === 'MEDIA') return 'f18-badge--warn';
  return 'f18-badge--info';
}

function statusBadgeClass(status: string): string {
  if (status === 'PENDENTE_VERIFICACAO') return 'f18-badge--danger';
  if (status === 'NOTIFICADO_ESCLARECIMENTO') return 'f18-badge--warn';
  return 'f18-badge--ok';
}

function renderizarResumo(): void {
  const sec = document.getElementById('f18FolhaResumoSection');
  const compBadge = document.getElementById('f18FolhaCompBadge');
  const estadoEl = document.getElementById('f18FolhaEstadoLote');
  const kpisEl = document.getElementById('f18FolhaKpis');
  const tipEl = document.getElementById('f18FolhaTipologias');
  const tableWrap = document.getElementById('f18FolhaTabelaWrap');

  if (!sec || !estadoEl || !kpisEl || !tipEl || !tableWrap) return;
  if (!resumoAtual) {
    sec.classList.add('hidden');
    tableWrap.replaceChildren();
    tipEl.replaceChildren();
    return;
  }

  sec.classList.remove('hidden');
  if (compBadge) compBadge.textContent = `Competência ${resumoAtual.competencia}`;

  const achados = Array.isArray(resumoAtual.achados) ? resumoAtual.achados : [];
  const emEscl = contarEmEsclarecimento(achados);
  const pendentes = Number(resumoAtual.pendentes ?? 0);
  const total = Number(resumoAtual.total ?? achados.length);
  const encerrados = Math.max(0, total - pendentes - emEscl);

  if (!resumoAtual.processada) {
    estadoEl.className = 'f18-status-banner is-warn';
    estadoEl.textContent =
      'Competência ainda sem lote processado. A cobertura depende da conciliação de vínculos na origem.';
    estadoEl.classList.remove('hidden');
    kpisEl.classList.add('hidden');
    tipEl.classList.add('hidden');
    tableWrap.replaceChildren();
    return;
  }

  if (total === 0) {
    estadoEl.className = 'f18-status-banner is-ok';
    estadoEl.textContent =
      'Nenhum indício no lote processado. Este resultado reflete exclusivamente os vínculos conciliados enviados na competência.';
    estadoEl.classList.remove('hidden');
  } else {
    estadoEl.classList.add('hidden');
  }

  kpisEl.classList.remove('hidden');
  const setKpi = (id: string, val: number) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setKpi('f18FolhaKpiTotal', total);
  setKpi('f18FolhaKpiPendentes', pendentes);
  setKpi('f18FolhaKpiEsclarecimento', emEscl);
  setKpi('f18FolhaKpiEncerrados', encerrados);

  tipEl.classList.remove('hidden');
  const mapaTip = resumoAtual.por_tipologia || {};
  tipEl.innerHTML = TIPOLOGIAS_AUDITORIA_FOLHA.map((t) => {
    const qtd = Number(mapaTip[t.codigo] ?? 0);
    return `<div class="f18-chip"><span>${escapeHtml(t.rotulo)}</span><strong class="f18-mono">${qtd}</strong></div>`;
  }).join('');

  if (achados.length === 0) {
    tableWrap.replaceChildren();
    return;
  }

  const podeMinuta = temPermissao('oficios.emitir');
  tableWrap.innerHTML = `
    <div class="f18-table-wrap" tabindex="0" role="region" aria-label="Indícios preventivos da folha para revisão humana">
      <table class="f18-table">
        <thead>
          <tr>
            <th>Referência</th>
            <th>Tipologia e severidade</th>
            <th>Carga semanal</th>
            <th>Entes envolvidos</th>
            <th>Situação</th>
            <th>Atualizado em</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${achados
            .map((a) => {
              const carga =
                a.soma_carga_horaria === null || a.soma_carga_horaria === undefined
                  ? 'Não informada'
                  : `${a.soma_carga_horaria} h`;
              const entes = Array.isArray(a.entes_envolvidos) && a.entes_envolvidos.length
                ? a.entes_envolvidos.join(', ')
                : '—';
              const permiteDecidir = statusPermitidosParaTransicao(a.status_saneamento).length > 0;
              return `
                <tr data-achado-id="${escapeHtml(a.id)}">
                  <td>
                    <strong>${escapeHtml(a.nome_exibicao_mascarado)}</strong>
                    <div class="f18-mono f18-muted">ID ${escapeHtml(a.id.slice(0, 8))}</div>
                  </td>
                  <td>
                    <div>${escapeHtml(rotuloTipologiaFolha(a.tipologia))}</div>
                    <span class="f18-badge ${severidadeBadgeClass(a.severidade)}">${escapeHtml(SEVERIDADE_LABEL_MAP[a.severidade] || a.severidade)}</span>
                  </td>
                  <td>${escapeHtml(carga)}</td>
                  <td>${escapeHtml(entes)}</td>
                  <td><span class="f18-badge ${statusBadgeClass(a.status_saneamento)}">${escapeHtml(rotuloStatusSaneamento(a.status_saneamento))}</span></td>
                  <td class="f18-mono">${escapeHtml(fmtDataHoraBr(a.atualizado_em))}</td>
                  <td>
                    <div class="f18-actions-row">
                      ${
                        permiteDecidir
                          ? `<button type="button" class="btn btn-primary btn-sm f18-btn-selecionar-achado" data-id="${escapeHtml(a.id)}">Registrar decisão</button>`
                          : '<span class="f18-muted">Encerrado</span>'
                      }
                      ${
                        podeMinuta
                          ? `<button type="button" class="btn btn-secondary btn-sm f18-btn-minuta-achado" data-id="${escapeHtml(a.id)}">Montar minuta</button>`
                          : ''
                      }
                    </div>
                  </td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderizarPainelDecisao(): void {
  const sec = document.getElementById('f18FolhaDecisaoSection');
  const alvoEl = document.getElementById('f18FolhaDecisaoAlvo');
  const selEl = document.getElementById('f18FolhaDestinoSelect') as HTMLSelectElement | null;
  if (!sec || !alvoEl || !selEl) return;

  const achado = resumoAtual?.achados.find((a) => a.id === achadoSelecionadoId);
  if (!achado) {
    sec.classList.add('hidden');
    return;
  }

  const permitidos = statusPermitidosParaTransicao(achado.status_saneamento);
  if (permitidos.length === 0) {
    sec.classList.add('hidden');
    return;
  }

  sec.classList.remove('hidden');
  alvoEl.textContent = `Achado selecionado: ${achado.nome_exibicao_mascarado} · ${rotuloTipologiaFolha(achado.tipologia)} · Situação atual: ${rotuloStatusSaneamento(achado.status_saneamento)}.`;
  selEl.innerHTML = permitidos
    .map((s) => `<option value="${s}">${escapeHtml(STATUS_SANEAMENTO_LABELS[s])}</option>`)
    .join('');
}

async function consultarCompetencia(
  compOverride?: string,
  opts?: { preserveStatusBanner?: boolean },
): Promise<void> {
  if (!acessoPermitido) return;
  const compInput = document.getElementById('f18FolhaCompetenciaInput') as HTMLInputElement | null;
  const valid = validarCompetenciaAuditoria(compOverride ?? compInput?.value);
  if (!valid.ok) {
    setStatusFolha(valid.erro || 'Competência inválida.', 'warn');
    return;
  }

  const seq = ++consultaSeq;
  const btn = document.getElementById('btnF18FolhaConsultar') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  if (!opts?.preserveStatusBanner) {
    setStatusFolha(`Consultando competência ${valid.valor}...`, 'info');
  }
  try {
    const { data, error } = await getSb().rpc('rpc_auditoria_folha_resumo_preventivo', {
      p_competencia: valid.valor,
    });
    if (seq !== consultaSeq) return;
    if (error) {
      resumoAtual = null;
      achadoSelecionadoId = '';
      renderizarResumo();
      renderizarPainelDecisao();
      setStatusFolha(traduzirErroAuditoriaFolha(error), 'error');
      return;
    }

    resumoAtual = data as ResumoAuditoriaFolhaResponse;
    if (!resumoAtual.achados?.some((a) => a.id === achadoSelecionadoId)) {
      achadoSelecionadoId = '';
    }
    renderizarResumo();
    renderizarPainelDecisao();
    if (!opts?.preserveStatusBanner) {
      setStatusFolha(
        resumoAtual.processada
          ? `Resumo da competência ${resumoAtual.competencia} carregado (${resumoAtual.total} achado(s)).`
          : `Competência ${resumoAtual.competencia} ainda sem lote processado.`,
        resumoAtual.processada ? 'ok' : 'warn',
      );
    }
  } catch (err: any) {
    if (seq !== consultaSeq) return;
    setStatusFolha(traduzirErroAuditoriaFolha(err), 'error');
  } finally {
    if (seq === consultaSeq && btn) btn.disabled = false;
  }
}

async function registrarDecisao(): Promise<void> {
  if (salvandoDecisao || !resumoAtual) return;
  const achado = resumoAtual.achados.find((a) => a.id === achadoSelecionadoId) as AchadoAuditoriaFolha | undefined;
  const destino = (document.getElementById('f18FolhaDestinoSelect') as HTMLSelectElement | null)?.value || '';
  const parecerRaw = (document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null)?.value || '';

  const valid = validarSaneamentoFolha({
    achadoId: achado?.id || '',
    statusAtual: achado?.status_saneamento || '',
    statusDestino: destino,
    parecer: parecerRaw,
  });
  if (!valid.ok || !achado) {
    setStatusFolha(valid.erro || 'Revise os campos da decisão.', 'warn');
    return;
  }

  const confirmed = await confirmarAcao({
    title: 'Confirmar decisão de saneamento',
    message: `Registrar "${rotuloStatusSaneamento(destino)}" para ${achado.nome_exibicao_mascarado} (${rotuloTipologiaFolha(achado.tipologia)})? Esta ação é auditada e decisões finais não podem ser reabertas.`,
    confirmLabel: 'Registrar decisão',
    cancelLabel: 'Voltar',
  });
  if (!confirmed) return;

  salvandoDecisao = true;
  const btn = document.getElementById('btnF18FolhaSalvarDecisao') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  const compAtual = resumoAtual.competencia;

  try {
    const { error } = await getSb().rpc('rpc_auditoria_folha_registrar_saneamento', {
      p_achado_id: achado.id,
      p_status: destino,
      p_parecer: valid.parecerNormalizado,
    });
    if (error) {
      if (error.code === 'PT409') {
        const avisoConflito = `${traduzirErroAuditoriaFolha(error)} A decisão não foi aplicada; o resumo foi atualizado com a situação vigente.`;
        achadoSelecionadoId = '';
        const parecerEl = document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null;
        if (parecerEl) parecerEl.value = '';
        atualizarContadorParecer();
        renderizarPainelDecisao();
        setStatusFolha(avisoConflito, 'warn');
        await consultarCompetencia(compAtual, { preserveStatusBanner: true });
      } else {
        setStatusFolha(traduzirErroAuditoriaFolha(error), 'error');
      }
      return;
    }

    achadoSelecionadoId = '';
    const parecerEl = document.getElementById('f18FolhaParecerInput') as HTMLTextAreaElement | null;
    if (parecerEl) parecerEl.value = '';
    atualizarContadorParecer();
    renderizarPainelDecisao();
    await consultarCompetencia(compAtual);
    setStatusFolha(`Decisão "${rotuloStatusSaneamento(destino)}" registrada com sucesso e resumo atualizado.`, 'ok');
    showToast('Decisão de saneamento registrada.');
  } catch (err: any) {
    setStatusFolha(traduzirErroAuditoriaFolha(err), 'error');
  } finally {
    salvandoDecisao = false;
    if (btn) btn.disabled = false;
  }
}

function abrirMinutaParaAchado(achadoId: string): void {
  if (!resumoAtual) return;
  const achado = resumoAtual.achados.find((a) => a.id === achadoId);
  if (!achado) return;
  const minuta = montarRascunhoMinutaEsclarecimento(achado, resumoAtual.competencia);
  try {
    sessionStorage.setItem(F18_MINUTA_DRAFT_STORAGE_KEY, JSON.stringify(minuta));
  } catch {
    // noop
  }
  const dlg = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
  if (dlg) closeModal(dlg);
  if (window.OlymposApp && typeof window.OlymposApp.navegarPara === 'function') {
    window.OlymposApp.navegarPara('oficios');
  } else {
    window.location.hash = '#oficios';
  }
  showToast('Rascunho de esclarecimento preparado em Ofícios (sem numeração nem envio).');
}

export function abrirComplianceFolhaTce(): void {
  const dialog = garantirDialogo();
  limparEstadoMemoria({ limparCompetencia: true });
  setStatusFolha('', 'info');
  openModal(dialog);
  void atualizarAcessoEPerfil();
  // Mantém currentAalCache sincronizado ao reabrir
  void currentAalCache;
}
