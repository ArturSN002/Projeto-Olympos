/**
 * Onda F14 (Ciclo 02 Frontend) — Ponte Diário Oficial ↔ Pendências.
 * Carregada sob demanda ao clicar em "Gerar pendência" em um ato de #diario-oficial.
 *
 * Invariante: o Diário Oficial (publicacoes_diario) permanece como fonte primária imutável.
 * Nenhuma operação deste módulo altera ou exclui registros de publicacoes_diario.
 */

import '../styles/f14Integracao.css';
import {
  type DiarioCriarPendenciaPayload,
  type DiarioCriarPendenciaResponse,
  extrairTrechoOrigemDiario,
  sanitizarUrlSeguraF14,
  traduzirErroSqlB3,
} from './f14Contratos';
import { setButtonBusy } from '../core/uiStates';

export interface DiarioAtoParaPendencia {
  id?: string;
  codigo: string;
  data: string;
  titulo: string;
  url?: string;
  urlMateria?: string;
  resumoIa?: string;
  textoResumoOrigem?: string;
  prazosIa?: Array<Record<string, any> | string>;
}

const MODAL_ID = 'modalDiarioGerarPendencia';

const SETORES_CANONICOS: Array<{ codigo: string; label: string }> = [
  { codigo: 'GABINETE', label: 'Gabinete da Secretaria' },
  { codigo: 'ADMINISTRATIVO', label: 'Setor Administrativo' },
  { codigo: 'ENGENHARIA', label: 'Setor de Engenharia' },
  { codigo: 'RECURSOS_HUMANOS', label: 'Setor de Recursos Humanos' },
  { codigo: 'PEDAGOGICO', label: 'Setor Pedagógico' },
  { codigo: 'TRANSPORTE_ESCOLAR', label: 'Setor de Transporte Escolar' },
  { codigo: 'NUTRICAO', label: 'Setor de Nutrição' },
  { codigo: 'JURIDICO', label: 'Assessoria Jurídica' },
  { codigo: 'FINANCEIRO_TESOURARIA', label: 'Setor Financeiro e Tesouraria' },
];

let atoAtual: DiarioAtoParaPendencia | null = null;
let onCreatedCallback: ((res: DiarioCriarPendenciaResponse) => void) | null = null;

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

function showToast(msg: string, isErr = false): void {
  window.OlymposApp?.showToast?.(msg, isErr);
}

function abrirDialog(dlg: HTMLDialogElement): void {
  if (window.OlymposModalManager?.openModal) {
    window.OlymposModalManager.openModal(dlg);
    return;
  }
  if (!dlg.open && typeof dlg.showModal === 'function') {
    dlg.showModal();
  }
}

function fecharDialog(dlg: HTMLDialogElement): void {
  if (window.OlymposModalManager?.closeModal) {
    window.OlymposModalManager.closeModal(dlg);
    return;
  }
  if (dlg.open && typeof dlg.close === 'function') {
    dlg.close();
  }
}

function garantirModalDom(): HTMLDialogElement {
  let dlg = document.getElementById(MODAL_ID) as HTMLDialogElement | null;
  if (dlg) return dlg;

  dlg = document.createElement('dialog');
  dlg.id = MODAL_ID;
  dlg.className = 'olympos-native-dialog olympos-modal-dialog olympos-modal-lg';
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'diarioPrazoModalTitle');

  const setorOptions = SETORES_CANONICOS.map(
    (s) => `<option value="${s.codigo}">${esc(s.label)}</option>`,
  ).join('');

  dlg.innerHTML = `
    <div class="modal-card modal-card-lg">
      <div class="modal-header">
        <div class="modal-title-wrap">
          <span class="modal-context">Diário Oficial ↔ Central de Pendências</span>
          <h3 id="diarioPrazoModalTitle" class="modal-title">Gerar Pendência deste Prazo</h3>
        </div>
        <button type="button" id="btnFecharDiarioPrazoModal" class="modal-close-btn" aria-label="Fechar modal">&times;</button>
      </div>
      <form id="formDiarioGerarPendencia" class="modal-body modal-fields">
        <div id="diarioPrazoOrigemBox" class="f14-diario-origin-box"></div>
        <div id="diarioPrazoChipsBox" class="hidden">
          <span class="form-label">Prazos detectados no ato (clique para preencher)</span>
          <div id="diarioPrazoChipsList" class="f14-prazo-chips"></div>
        </div>
        <div>
          <label for="diarioPrazoAssunto" class="form-label">Título / Tarefa Operacional *</label>
          <input type="text" id="diarioPrazoAssunto" class="form-input" required maxlength="160" placeholder="Ex.: Cumprir prazo publicado na Portaria" />
        </div>
        <div>
          <label for="diarioPrazoTrecho" class="form-label">Trecho Literal de Origem *</label>
          <textarea id="diarioPrazoTrecho" class="form-input" rows="3" required placeholder="Copie ou revise o trecho do ato que fundamenta o prazo..."></textarea>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;">
          <div>
            <label for="diarioPrazoSetor" class="form-label">Setor Responsável *</label>
            <select id="diarioPrazoSetor" class="form-input" required>${setorOptions}</select>
          </div>
          <div>
            <label for="diarioPrazoDataLimite" class="form-label">Prazo Limite (opcional)</label>
            <input type="date" id="diarioPrazoDataLimite" class="form-input" />
          </div>
        </div>
        <div>
          <label for="diarioPrazoComprovante" class="form-label">Documento Comprobatório Esperado (opcional)</label>
          <input type="text" id="diarioPrazoComprovante" class="form-input" maxlength="200" placeholder="Ex.: Ofício protocolado, ata assinada ou recibo de envio" />
        </div>
        <div id="diarioPrazoFeedback" class="output-panel output-warning hidden" role="status"></div>
        <div class="modal-footer modal-footer-end">
          <button type="button" id="btnCancelarDiarioPrazo" class="btn btn-secondary">Cancelar</button>
          <button type="submit" id="btnSalvarDiarioPrazo" class="btn btn-primary">Criar Pendência</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(dlg);

  const modalRef = dlg;
  dlg.querySelector('#btnFecharDiarioPrazoModal')?.addEventListener('click', () => fecharDialog(modalRef));
  dlg.querySelector('#btnCancelarDiarioPrazo')?.addEventListener('click', () => fecharDialog(modalRef));
  dlg.querySelector('#formDiarioGerarPendencia')?.addEventListener('submit', (ev) => {
    void handleSubmit(ev, modalRef);
  });

  return dlg;
}

async function handleSubmit(ev: Event, dlg: HTMLDialogElement): Promise<void> {
  ev.preventDefault();
  if (!atoAtual) return;

  const client = window.OlymposSupabase?.getClient?.();
  const feedbackEl = dlg.querySelector('#diarioPrazoFeedback') as HTMLElement | null;
  const submitBtn = dlg.querySelector('#btnSalvarDiarioPrazo') as HTMLButtonElement | null;

  const assunto = (dlg.querySelector('#diarioPrazoAssunto') as HTMLInputElement | null)?.value.trim() || '';
  const trecho = (dlg.querySelector('#diarioPrazoTrecho') as HTMLTextAreaElement | null)?.value.trim() || '';
  const setor = (dlg.querySelector('#diarioPrazoSetor') as HTMLSelectElement | null)?.value.trim() || 'GABINETE';
  const dataLimite = (dlg.querySelector('#diarioPrazoDataLimite') as HTMLInputElement | null)?.value.trim() || null;
  const docComp = (dlg.querySelector('#diarioPrazoComprovante') as HTMLInputElement | null)?.value.trim() || null;

  if (feedbackEl) {
    feedbackEl.classList.add('hidden');
    feedbackEl.textContent = '';
  }

  if (assunto.length < 3 || trecho.length < 5) {
    if (feedbackEl) {
      feedbackEl.textContent = 'Preencha o título da tarefa e o trecho literal de origem.';
      feedbackEl.classList.remove('hidden');
    }
    return;
  }

  if (!client) {
    if (feedbackEl) {
      feedbackEl.textContent = 'Autentique-se para gerar pendências a partir do Diário Oficial.';
      feedbackEl.classList.remove('hidden');
    }
    return;
  }

  const linkAto = sanitizarUrlSeguraF14(atoAtual.urlMateria || atoAtual.url || '');
  const payload: DiarioCriarPendenciaPayload = {
    codigo_femurn: atoAtual.codigo || atoAtual.id || '',
    publicacao_diario_id: atoAtual.id || null,
    assunto_tipo: assunto,
    setor_responsavel: setor,
    data_limite_entrega: dataLimite,
    trecho_origem: trecho,
    link_ato: linkAto || null,
    documento_comprobatorio_exigido: docComp,
    data_publicacao: /^\d{4}-\d{2}-\d{2}/.test(atoAtual.data) ? atoAtual.data.slice(0, 10) : null,
  };

  if (submitBtn) setButtonBusy(submitBtn, true, 'Criando...');
  try {
    const { data, error } = await client.rpc('rpc_diario_criar_pendencia_de_ato', {
      p_payload: payload,
    });

    if (error) {
      const trad = traduzirErroSqlB3(error, 'diario');
      if (feedbackEl) {
        feedbackEl.textContent = trad.mensagem;
        feedbackEl.classList.remove('hidden');
      }
      showToast(trad.mensagem, true);
      return;
    }

    const res: DiarioCriarPendenciaResponse = {
      pendencia_id: (data as any)?.pendencia_id ?? (data as any)?.id ?? '',
      numero_protocolo: (data as any)?.numero_protocolo || null,
      codigo_femurn: atoAtual.codigo,
      status: String((data as any)?.status || 'RECEBIDO'),
      duplicado: Boolean((data as any)?.duplicado),
    };

    if (onCreatedCallback) onCreatedCallback(res);
    fecharDialog(dlg);
    if (res.duplicado) {
      showToast(
        `Pendência ${res.numero_protocolo || ''} já estava ativa para este ato e trecho (vínculo reaproveitado).`,
      );
    } else {
      showToast(
        res.numero_protocolo
          ? `Pendência ${res.numero_protocolo} criada a partir do ato ${atoAtual.codigo || ''}.`
          : 'Pendência registrada na Central a partir do Diário Oficial.',
      );
    }
  } finally {
    if (submitBtn) setButtonBusy(submitBtn, false);
  }
}

export function abrirModalPendenciaDoDiario(
  ato: DiarioAtoParaPendencia,
  onCreated?: (res: DiarioCriarPendenciaResponse) => void,
): void {
  atoAtual = ato;
  onCreatedCallback = onCreated || null;

  const dlg = garantirModalDom();
  const origemBox = dlg.querySelector('#diarioPrazoOrigemBox') as HTMLElement | null;
  const chipsBox = dlg.querySelector('#diarioPrazoChipsBox') as HTMLElement | null;
  const chipsList = dlg.querySelector('#diarioPrazoChipsList') as HTMLElement | null;
  const assuntoEl = dlg.querySelector('#diarioPrazoAssunto') as HTMLInputElement | null;
  const trechoEl = dlg.querySelector('#diarioPrazoTrecho') as HTMLTextAreaElement | null;
  const dataEl = dlg.querySelector('#diarioPrazoDataLimite') as HTMLInputElement | null;
  const compEl = dlg.querySelector('#diarioPrazoComprovante') as HTMLInputElement | null;
  const feedbackEl = dlg.querySelector('#diarioPrazoFeedback') as HTMLElement | null;

  const href = sanitizarUrlSeguraF14(ato.urlMateria || ato.url || '');
  if (origemBox) {
    origemBox.innerHTML = `
      <div><strong>Fonte primária preservada:</strong> Código <code>${esc(ato.codigo || ato.id || 'N/I')}</code> • Publicação: ${esc(ato.data || '--')}</div>
      <div style="color:var(--text-secondary);">${esc(ato.titulo)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <small class="text-muted">O Diário Oficial continua sendo a fonte; o Olympos acompanha o cumprimento.</small>
        ${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="folder-chip">Abrir ato original ↗</a>` : ''}
      </div>
    `;
  }

  const prazos = Array.isArray(ato.prazosIa) ? ato.prazosIa : [];
  if (chipsBox && chipsList) {
    if (prazos.length > 0) {
      chipsList.innerHTML = prazos
        .map((p, idx) => {
          const obj = typeof p === 'object' && p ? p : null;
          const texto = typeof p === 'string' ? p : String(obj?.trecho || obj?.texto || obj?.descricao || obj?.valor || '');
          const dataSug = obj?.data_limite || obj?.data || '';
          const label = texto.length > 52 ? `${texto.slice(0, 49)}...` : texto;
          return `<button type="button" class="f14-prazo-chip-btn" data-prazo-idx="${idx}" data-prazo-texto="${esc(texto)}" data-prazo-data="${esc(dataSug)}">${esc(label || 'Prazo detectado')}</button>`;
        })
        .join('');
      chipsList.querySelectorAll<HTMLButtonElement>('[data-prazo-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (trechoEl) trechoEl.value = btn.getAttribute('data-prazo-texto') || '';
          const dt = btn.getAttribute('data-prazo-data') || '';
          if (dataEl && /^\d{4}-\d{2}-\d{2}/.test(dt)) dataEl.value = dt.slice(0, 10);
        });
      });
      chipsBox.classList.remove('hidden');
    } else {
      chipsList.replaceChildren();
      chipsBox.classList.add('hidden');
    }
  }

  if (assuntoEl) assuntoEl.value = ato.titulo ? `Prazo: ${ato.titulo}`.slice(0, 160) : '';
  if (trechoEl) trechoEl.value = extrairTrechoOrigemDiario(ato);
  if (dataEl) dataEl.value = '';
  if (compEl) compEl.value = '';
  if (feedbackEl) {
    feedbackEl.classList.add('hidden');
    feedbackEl.textContent = '';
  }

  abrirDialog(dlg);
  assuntoEl?.focus();
}
