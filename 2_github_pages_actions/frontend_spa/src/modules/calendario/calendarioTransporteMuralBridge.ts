/**
 * Hub Olympos — Onda F16 (Interação 5): Ponte Calendário Escolar ↔ Transporte ↔ Mural
 * Alinhado à migração 094 (LIVE): `public.rpc_calendario_publicar_aviso_transporte_revisado`.
 *
 * Guardrail estrito: NUNCA altera `transporte_rotas` nem grava no mural interno (`mural_publicacoes`).
 * O aviso revisado é publicado apenas no Mural do Portal do Transporte e expira na retomada.
 */
import '../../styles/f16Integracao.css';
import { closeModal, openModal } from '../../core/modalManager';
import type { RotaCatalogoDTO } from '../../shared/transporte/muralRotasEngine';
import type { CalendarioEvento } from './icsExport';
import {
  type AvisoTransportePublicadoRes,
  converterDatetimeLocalParaFortalezaIso,
  formatarIsoParaDatetimeLocal,
  gerarRascunhoAvisoTransporte,
  rotuloTipoImpacto,
  traduzirErroSqlB5,
} from '../f16Contratos';

const MODAL_ID = 'modalF16AvisoTransporte';
let eventoAtivo: CalendarioEvento | null = null;

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSb(): any {
  return window.OlymposSupabase?.getClient?.() || null;
}

function setStatus(msg: string, tipo: 'info' | 'ok' | 'err' = 'info'): void {
  const el = document.getElementById('f16TranspStatus');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('is-error', 'is-success', 'hidden');
  if (tipo === 'err') el.classList.add('is-error');
  if (tipo === 'ok') el.classList.add('is-success');
}

function garantirModal(): HTMLDialogElement {
  let dlg = document.getElementById(MODAL_ID) as HTMLDialogElement | null;
  if (dlg) return dlg;

  dlg = document.createElement('dialog');
  dlg.id = MODAL_ID;
  dlg.className = 'olympos-native-dialog olympos-modal-dialog';
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'f16AvisoTranspTitle');
  dlg.innerHTML = `
    <div class="modal-card" style="max-width:680px; width:100%;">
      <div class="modal-header">
        <div class="modal-title-wrap">
          <span class="cal-modal-badge" id="f16AvisoTranspOrigemBadge">Transporte Escolar</span>
          <h3 id="f16AvisoTranspTitle" class="modal-title">Revisar Aviso ao Mural do Transporte</h3>
        </div>
        <button id="f16AvisoTranspCloseBtn" class="icon-capsule-btn" type="button" aria-label="Fechar modal">&times;</button>
      </div>
      <form id="f16FormAvisoTransporte">
        <div class="modal-body modal-body-scroll">
          <div class="f16-guardrail-banner" role="note">
            <strong>Proteção operacional:</strong>
            <span>As rotas permanentes não serão alteradas. O aviso revisado vai exclusivamente para o Mural do Portal do Transporte e expira automaticamente na retomada da operação.</span>
          </div>

          <div class="field-group">
            <label for="f16AvisoTranspTitulo">Título do aviso (3 a 120 caracteres) *</label>
            <input id="f16AvisoTranspTitulo" type="text" class="input-clean" minlength="3" maxlength="120" required />
          </div>

          <div class="field-group">
            <label for="f16AvisoTranspTexto">Mensagem revisada para os estudantes (5 a 800 caracteres) *</label>
            <textarea id="f16AvisoTranspTexto" class="input-clean" rows="3" minlength="5" maxlength="800" required></textarea>
          </div>

          <div class="field-group">
            <label for="f16AvisoTranspRetorno">Operação volta ao normal em (expiração automática, fuso -03:00) *</label>
            <input id="f16AvisoTranspRetorno" type="datetime-local" class="input-clean" required />
          </div>

          <div class="field-group">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">
              <label style="margin:0;">Rotas afetadas (selecione 1 ou mais) *</label>
              <div class="f16-rotas-actions" style="margin:0;">
                <button type="button" id="f16BtnSelecionarTodasRotas" class="btn btn-secondary btn-sm">Selecionar todas</button>
                <button type="button" id="f16BtnLimparRotas" class="btn btn-ghost btn-sm">Limpar</button>
              </div>
            </div>
            <div id="f16AvisoTranspRotasList" class="f16-rotas-checklist" role="group" aria-label="Rotas afetadas">
              <p class="section-desc" style="margin:0;">Carregando rotas ativas...</p>
            </div>
          </div>

          <div id="f16TranspStatus" class="f16-inline-status hidden" role="status" aria-live="polite"></div>
        </div>
        <div class="modal-footer modal-footer-end">
          <button type="button" id="f16AvisoTranspCancelBtn" class="btn btn-secondary btn-sm">Cancelar</button>
          <button type="submit" id="f16AvisoTranspSubmitBtn" class="btn btn-primary btn-sm">Publicar aviso revisado</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(dlg);

  const fechar = () => closeModal(dlg!);
  dlg.querySelector('#f16AvisoTranspCloseBtn')?.addEventListener('click', fechar);
  dlg.querySelector('#f16AvisoTranspCancelBtn')?.addEventListener('click', fechar);
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) fechar();
  });

  dlg.querySelector('#f16BtnSelecionarTodasRotas')?.addEventListener('click', () => {
    dlg!.querySelectorAll<HTMLInputElement>('input[name="f16RotaAfetada"]').forEach((cb) => {
      cb.checked = true;
    });
  });
  dlg.querySelector('#f16BtnLimparRotas')?.addEventListener('click', () => {
    dlg!.querySelectorAll<HTMLInputElement>('input[name="f16RotaAfetada"]').forEach((cb) => {
      cb.checked = false;
    });
  });

  dlg.querySelector('#f16FormAvisoTransporte')?.addEventListener('submit', (e) => {
    e.preventDefault();
    void enviarAvisoRevisado();
  });

  return dlg;
}

async function carregarRotasAtivas(): Promise<void> {
  const host = document.getElementById('f16AvisoTranspRotasList');
  if (!host) return;
  host.innerHTML = '<p class="section-desc" style="margin:0;">Carregando rotas ativas...</p>';
  const sb = getSb();
  if (!sb) {
    host.innerHTML = '<p class="section-desc" style="margin:0;">Conecte-se ao Supabase para carregar as rotas ativas.</p>';
    return;
  }
  try {
    const { data, error } = await sb.functions.invoke('transporte-publico', {
      body: { action: 'obterCatalogoRotasEMural', payload: {} },
    });
    if (error) throw error;
    if (data?.ok !== true || !Array.isArray(data.rotas)) {
      throw new Error('Resposta inválida do catálogo de rotas.');
    }
    const rotas: Pick<RotaCatalogoDTO, 'id' | 'codigo' | 'nome' | 'turnos'>[] = [...data.rotas];
    if (rotas.length === 0) {
      host.innerHTML = '<p class="section-desc" style="margin:0;">Nenhuma rota ativa cadastrada no momento.</p>';
      return;
    }
    host.innerHTML = rotas
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'))
      .map(
        (r) => `
      <label class="f16-rota-check-item">
        <input type="checkbox" name="f16RotaAfetada" value="${esc(r.id)}" />
        <span>
          <strong>${esc(r.codigo)}</strong> — ${esc(r.nome)}
          ${Array.isArray(r.turnos) && r.turnos.length > 0 ? `<br /><small class="text-muted">${esc(r.turnos.join(', '))}</small>` : ''}
        </span>
      </label>`,
      )
      .join('');
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Carregar rotas ativas');
    host.innerHTML = `<p class="section-desc" style="margin:0;">${esc(tr.mensagem)}</p>`;
  }
}

async function enviarAvisoRevisado(): Promise<void> {
  if (!eventoAtivo) return;
  const btn = document.getElementById('f16AvisoTranspSubmitBtn') as HTMLButtonElement | null;
  const titulo = ((document.getElementById('f16AvisoTranspTitulo') as HTMLInputElement | null)?.value || '').trim();
  const texto = ((document.getElementById('f16AvisoTranspTexto') as HTMLTextAreaElement | null)?.value || '').trim();
  const retornoLocal = (document.getElementById('f16AvisoTranspRetorno') as HTMLInputElement | null)?.value || '';
  const rotasIds = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[name="f16RotaAfetada"]:checked'),
  ).map((cb) => cb.value);

  if (titulo.length < 3 || titulo.length > 120) {
    setStatus('Informe um título entre 3 e 120 caracteres.', 'err');
    return;
  }
  if (texto.length < 5 || texto.length > 800) {
    setStatus('Informe uma mensagem entre 5 e 800 caracteres.', 'err');
    return;
  }
  if (rotasIds.length === 0) {
    setStatus('Selecione pelo menos uma rota afetada antes de publicar o aviso.', 'err');
    return;
  }
  const retornoIso = converterDatetimeLocalParaFortalezaIso(retornoLocal);
  if (!retornoIso || !Number.isFinite(Date.parse(retornoIso))) {
    setStatus('Informe uma data/hora válida para o retorno normal da operação.', 'err');
    return;
  }
  if (Date.parse(retornoIso) <= Date.now()) {
    setStatus('A data/hora de retorno normal precisa estar no futuro.', 'err');
    return;
  }

  const sb = getSb();
  if (!sb) {
    setStatus('Cliente Supabase não inicializado.', 'err');
    return;
  }

  if (btn) btn.disabled = true;
  setStatus('Publicando aviso revisado no Mural do Transporte...', 'info');
  try {
    const p_payload = {
      evento_calendario_id: eventoAtivo.id,
      titulo,
      texto,
      rotas_afetadas_ids: rotasIds,
      operacao_volta_normal_em: retornoIso,
    };
    const { data, error } = await sb.rpc('rpc_calendario_publicar_aviso_transporte_revisado', { p_payload });
    if (error) throw error;
    const res = (data || {}) as AvisoTransportePublicadoRes;
    const statusMod = String(res.status_moderacao || '').toUpperCase();
    const prefixoDup = res.duplicado ? 'Aviso já existente (idempotente). ' : '';
    if (statusMod === 'APROVADA') {
      setStatus(`${prefixoDup}Aviso publicado imediatamente no Mural do Portal do Transporte (${rotasIds.length} rota(s)).`, 'ok');
      window.OlymposApp?.showToast?.('Aviso publicado no Mural do Transporte!');
    } else {
      setStatus(
        `${prefixoDup}Aviso enviado para a fila de moderação do Transporte (status: ${statusMod || 'PENDENTE_MODERACAO'}).`,
        'ok',
      );
      window.OlymposApp?.showToast?.('Aviso enviado para moderação do Transporte.');
    }
  } catch (err) {
    const tr = traduzirErroSqlB5(err, 'Publicar aviso no Transporte');
    setStatus(tr.mensagem, 'err');
    window.OlymposApp?.showToast?.(tr.mensagem, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function abrirModalAvisoTransporteCalendario(evento: CalendarioEvento): Promise<void> {
  eventoAtivo = evento;
  const dlg = garantirModal();
  const badge = document.getElementById('f16AvisoTranspOrigemBadge');
  if (badge) badge.textContent = rotuloTipoImpacto(evento.tipoImpactoOperacional);

  const rascunho = gerarRascunhoAvisoTransporte(evento);
  const tituloIn = document.getElementById('f16AvisoTranspTitulo') as HTMLInputElement | null;
  const textoIn = document.getElementById('f16AvisoTranspTexto') as HTMLTextAreaElement | null;
  const retornoIn = document.getElementById('f16AvisoTranspRetorno') as HTMLInputElement | null;
  if (tituloIn) tituloIn.value = rascunho.titulo;
  if (textoIn) textoIn.value = rascunho.texto;
  if (retornoIn) retornoIn.value = formatarIsoParaDatetimeLocal(rascunho.operacaoVoltaNormalEm);

  const statusEl = document.getElementById('f16TranspStatus');
  if (statusEl) {
    statusEl.textContent = '';
    statusEl.classList.add('hidden');
    statusEl.classList.remove('is-error', 'is-success');
  }

  openModal(dlg);
  await carregarRotasAtivas();
}
