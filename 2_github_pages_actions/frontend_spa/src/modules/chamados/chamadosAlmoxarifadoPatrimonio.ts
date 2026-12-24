/**
 * Onda F15 (Ciclo 03 Frontend) — Painel Lazy de Almoxarifado e Inventário no Drawer de Chamados.
 * Interação 6: Chamados ↔ Almoxarifado e Inventário.
 *
 * Invariantes:
 * - Estado tripartite explícito: Em Falta (FALTA_ESTOQUE) ≠ Reservado p/ Chamado (RESERVADO) ≠ Saída Efetivada (SAIDA_EFETIVADA).
 * - Proibição de baixa patrimonial prematura: o equipamento defeituoso permanece EM_MANUTENCAO (PENDENTE_CONFIRMACAO)
 *   até confirmação separada com laudo por usuário com `inventario.baixar_ajustar`.
 * - Degradação graciosa quando as migrações da Onda B4 (092–093) ainda não estão aplicadas no banco.
 */

import '../../styles/f15Integracao.css';
import {
  type ChamadoMaterialRegistro,
  type ChamadoTrocaPatrimonialRegistro,
  calcularSaldoDisponivelLote,
  classificarDisponibilidadeMaterial,
  labelStatusMaterialChamado,
  labelStatusTrocaPatrimonial,
  podeConfirmarDesfechoPatrimonial,
  resumirMateriaisChamado,
  traduzirErroSqlB4,
  validarVinculoTrocaPatrimonial,
} from '../f15Contratos';
import { setButtonBusy } from '../../core/uiStates';

interface LoteConsumivelResumo {
  id: string;
  codigo_lote: string;
  nome_item: string;
  unidade_medida: string;
  saldo_atual_deposito: number;
  saldo_reservado_deposito?: number | null;
  estoque_minimo: number;
}

interface ItemPatrimonioResumo {
  id: string;
  codigo_unico: string;
  nome_detalhado: string;
  status_item: string;
  lotacao_atual_escola_id?: string | null;
  lotacao_atual_nome?: string | null;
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

function getClient(): any {
  return window.OlymposSupabase?.getClient?.() || null;
}

function temPerm(perm: string): boolean {
  const rbac = (window as any).OlymposRbac;
  return Boolean(rbac && typeof rbac.temPermissao === 'function' && rbac.temPermissao(perm));
}

function showToast(msg: string, isErr = false): void {
  window.OlymposApp?.showToast?.(msg, isErr);
}

function fmtDataHoraBr(raw?: string | null): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function badgeMaterialHtml(status: string): string {
  const st = String(status || '').toUpperCase();
  const cls =
    st === 'FALTA_ESTOQUE'
      ? 'f15-badge--falta'
      : st === 'RESERVADO'
        ? 'f15-badge--reservado'
        : st === 'SAIDA_EFETIVADA'
          ? 'f15-badge--saida'
          : 'f15-badge--muted';
  return `<span class="f15-badge ${cls}">${esc(labelStatusMaterialChamado(st))}</span>`;
}

function badgeTrocaHtml(status: string): string {
  const st = String(status || '').toUpperCase();
  const cls =
    st === 'PENDENTE_CONFIRMACAO'
      ? 'f15-badge--reservado'
      : st === 'BAIXA_CONFIRMADA'
        ? 'f15-badge--falta'
        : st === 'RETORNADO_ESTOQUE'
          ? 'f15-badge--saida'
          : 'f15-badge--muted';
  return `<span class="f15-badge ${cls}">${esc(labelStatusTrocaPatrimonial(st))}</span>`;
}

function deveAbrirPorPadrao(ticket: Record<string, any>): boolean {
  const setor = String(ticket?.setor || ticket?.setor_codigo || '').toUpperCase();
  const cat = String(ticket?.categoria_operacional || '').toUpperCase();
  return Boolean(
    setor.includes('ENGENHARIA') ||
      cat.includes('MANUTENCAO') ||
      ticket?.codigo_inep ||
      ticket?.escola_id,
  );
}

export interface PainelAlmoxarifadoOptions {
  onMutated?: () => Promise<void> | void;
}

export async function renderPainelAlmoxarifadoPatrimonioNoChamado(
  host: HTMLElement,
  ticket: Record<string, any>,
  opts: PainelAlmoxarifadoOptions = {},
): Promise<void> {
  if (!ticket || ticket.id === undefined || ticket.id === null) {
    host.classList.add('hidden');
    host.replaceChildren();
    return;
  }

  const podeVer =
    temPerm('inventario.ver') ||
    temPerm('inventario.reservar_chamado') ||
    temPerm('inventario.movimentar') ||
    Boolean((window as any).OlymposRbac?.isModerador?.());

  if (!podeVer) {
    host.classList.add('hidden');
    host.replaceChildren();
    return;
  }

  const podeReservar = temPerm('inventario.reservar_chamado') || temPerm('inventario.movimentar');
  const podeEfetivarSaida = temPerm('inventario.movimentar');
  const podeBaixar = temPerm('inventario.baixar_ajustar');
  const pendenciaId = ticket.id;
  const openAttr = deveAbrirPorPadrao(ticket) ? ' open' : '';

  host.classList.remove('hidden');
  host.innerHTML =
    `<details class="f15-drawer-section" id="f15DrawerDetails"${openAttr}>` +
      '<summary class="f15-drawer-summary">' +
        '<span>Almoxarifado e Patrimônio</span>' +
        '<span class="f15-badge f15-badge--muted">Carregando...</span>' +
      '</summary>' +
      '<div class="f15-drawer-body"><div class="f15-notice">Consultando materiais, reservas e vínculos patrimoniais...</div></div>' +
    '</details>';

  const client = getClient();
  if (!client) {
    host.innerHTML =
      `<details class="f15-drawer-section"${openAttr}>` +
        '<summary class="f15-drawer-summary"><span>Almoxarifado e Patrimônio</span></summary>' +
        '<div class="f15-drawer-body"><div class="f15-notice">Cliente Supabase indisponível para consultar almoxarifado e patrimônio.</div></div>' +
      '</details>';
    return;
  }

  let materiais: ChamadoMaterialRegistro[] = [];
  let trocas: ChamadoTrocaPatrimonialRegistro[] = [];
  let lotes: LoteConsumivelResumo[] = [];
  let itens: ItemPatrimonioResumo[] = [];
  let b4MateriaisPendente = false;
  let b4TrocasPendente = false;
  let avisoMateriais = '';
  let avisoTrocas = '';

  const [matRes, trocaRes, lotesRes, itensRes] = await Promise.all([
    client
      .from('chamados_materiais_almoxarifado')
      .select('*')
      .eq('pendencia_id', pendenciaId)
      .order('solicitado_em', { ascending: false }),
    client
      .from('chamados_trocas_patrimoniais')
      .select('*')
      .eq('pendencia_id', pendenciaId)
      .order('criado_em', { ascending: false }),
    client
      .from('inventario_catalogo_lotes')
      .select('id,codigo_lote,nome_item,unidade_medida,saldo_atual_deposito,saldo_reservado_deposito,estoque_minimo')
      .eq('modo_rastreio', 'CONSUMIVEL_QUANTITATIVO')
      .order('nome_item', { ascending: true })
      .limit(200),
    client
      .from('inventario_itens')
      .select('id,codigo_unico,nome_detalhado,status_item,lotacao_atual_escola_id,lotacao_atual_nome')
      .order('codigo_unico', { ascending: true })
      .limit(400),
  ]);

  if (matRes?.error) {
    const trad = traduzirErroSqlB4(matRes.error, 'materiais');
    b4MateriaisPendente = Boolean(trad.backendPendente);
    avisoMateriais = trad.mensagem;
  } else if (Array.isArray(matRes?.data)) {
    materiais = matRes.data as ChamadoMaterialRegistro[];
  }

  if (trocaRes?.error) {
    const trad = traduzirErroSqlB4(trocaRes.error, 'troca');
    b4TrocasPendente = Boolean(trad.backendPendente);
    avisoTrocas = trad.mensagem;
  } else if (Array.isArray(trocaRes?.data)) {
    trocas = trocaRes.data as ChamadoTrocaPatrimonialRegistro[];
  }

  if (!lotesRes?.error && Array.isArray(lotesRes?.data)) {
    lotes = lotesRes.data as LoteConsumivelResumo[];
  } else if (lotesRes?.error) {
    // Fallback compatível antes da coluna saldo_reservado_deposito (migração 092).
    const retry = await client
      .from('inventario_catalogo_lotes')
      .select('id,codigo_lote,nome_item,unidade_medida,saldo_atual_deposito,estoque_minimo')
      .eq('modo_rastreio', 'CONSUMIVEL_QUANTITATIVO')
      .order('nome_item', { ascending: true })
      .limit(200);
    if (!retry?.error && Array.isArray(retry?.data)) {
      lotes = retry.data as LoteConsumivelResumo[];
    }
  }

  if (!itensRes?.error && Array.isArray(itensRes?.data)) {
    itens = itensRes.data as ItemPatrimonioResumo[];
  }

  const loteById = new Map(lotes.map((l) => [l.id, l]));
  const itemById = new Map(itens.map((i) => [i.id, i]));
  const resumoMat = resumirMateriaisChamado(materiais);
  const trocasPendentesCount = trocas.filter((t) => t.status_confirmacao === 'PENDENTE_CONFIRMACAO').length;

  const escolaIdChamado = String(ticket.escola_id || '').trim();
  const defeituososElegiveis = itens.filter((i) => i.status_item !== 'BAIXADO');
  const defeituososDaEscola = escolaIdChamado
    ? defeituososElegiveis.filter((i) => String(i.lotacao_atual_escola_id || '') === escolaIdChamado)
    : [];
  const listaDefeituosos = defeituososDaEscola.length > 0 ? defeituososDaEscola : defeituososElegiveis;
  const substitutosDisponiveis = itens.filter((i) => i.status_item === 'EM_ESTOQUE');

  const materiaisCardsHtml = b4MateriaisPendente
    ? `<div class="f15-notice" role="status">${esc(avisoMateriais)}</div>`
    : avisoMateriais
      ? `<div class="f15-notice" role="status">${esc(avisoMateriais)}</div>`
      : materiais.length === 0
        ? '<p class="text-muted" style="margin:0;font-size:0.8rem;">Nenhum material solicitado ou reservado para este chamado ainda.</p>'
        : `<div class="f15-item-list">
            ${materiais
              .map((m) => {
                const lt = loteById.get(m.lote_id);
                const codigo = m.codigo_lote || lt?.codigo_lote || m.lote_id;
                const nome = m.nome_item || lt?.nome_item || 'Material de almoxarifado';
                const un = m.unidade_medida || lt?.unidade_medida || 'UN';
                const saldoDisp = lt ? calcularSaldoDisponivelLote(lt).saldo_disponivel : 0;
                const podePromoverFalta =
                  podeReservar &&
                  m.status_material === 'FALTA_ESTOQUE' &&
                  saldoDisp >= m.quantidade_solicitada;
                const podeSaidaItem = podeEfetivarSaida && m.status_material === 'RESERVADO';
                return `
                  <article class="f15-item-card" data-f15-mat-id="${esc(m.id)}">
                    <div class="f15-item-head">
                      <div>
                        <strong>${esc(nome)}</strong>
                        <span class="font-mono" style="margin-left:6px;font-size:0.75rem;">${esc(codigo)}</span>
                      </div>
                      ${badgeMaterialHtml(m.status_material)}
                    </div>
                    <div class="f15-item-meta">
                      <span>Solicitado: <strong>${esc(m.quantidade_solicitada)} ${esc(un)}</strong></span>
                      ${m.status_material === 'RESERVADO' ? `<span>Reservado: <strong>${esc(m.quantidade_reservada)} ${esc(un)}</strong></span>` : ''}
                      ${m.status_material === 'FALTA_ESTOQUE' && lt ? `<span>Disponível agora: <strong>${esc(saldoDisp)} ${esc(un)}</strong></span>` : ''}
                      ${m.status_material === 'SAIDA_EFETIVADA' ? `<span>Entregue: <strong>${esc(m.quantidade_entregue ?? m.quantidade_solicitada)} ${esc(un)}</strong></span>` : ''}
                      ${m.remessa_codigo ? `<span>Remessa: <code class="font-mono">${esc(m.remessa_codigo)}</code></span>` : ''}
                      ${m.recebido_por_nome ? `<span>Recebido por: ${esc(m.recebido_por_nome)}</span>` : ''}
                      ${m.efetivado_em ? `<span>Saída em: ${esc(fmtDataHoraBr(m.efetivado_em))}</span>` : ''}
                    </div>
                    ${m.observacao ? `<div style="font-size:0.77rem;color:var(--ol-ink-secondary,var(--text-secondary));">${esc(m.observacao)}</div>` : ''}
                    ${
                      podePromoverFalta
                        ? `<div class="f15-actions-row">
                            <button type="button" class="btn btn-secondary btn-sm f15-btn-promover-falta" data-lote-id="${esc(m.lote_id)}" data-qtd="${esc(m.quantidade_solicitada)}" data-obs="${esc(m.observacao || '')}">Tentar Reservar Agora</button>
                          </div>`
                        : ''
                    }
                    ${
                      podeSaidaItem
                        ? `<div class="f15-actions-row">
                            <input type="text" class="input-clean f15-saida-recebedor" minlength="3" maxlength="150" placeholder="Recebido por (nome)" aria-label="Nome de quem recebeu ${esc(nome)}" style="flex:1;min-width:160px;" />
                            <button type="button" class="btn btn-primary btn-sm f15-btn-efetivar-saida" data-registro-id="${esc(m.id)}">Efetivar Saída</button>
                          </div>`
                        : ''
                    }
                  </article>
                `;
              })
              .join('')}
          </div>`;

  const loteOptionsHtml =
    '<option value="">Selecione um material...</option>' +
    lotes
      .map((l) => {
        const s = calcularSaldoDisponivelLote(l);
        return `<option value="${esc(l.id)}" data-saldo-disp="${s.saldo_disponivel}" data-saldo-fisico="${s.saldo_fisico}" data-saldo-res="${s.saldo_reservado}" data-un="${esc(l.unidade_medida || 'UN')}">${esc(l.codigo_lote)} — ${esc(l.nome_item)} (Disp.: ${s.saldo_disponivel} | Físico: ${s.saldo_fisico} | Res.: ${s.saldo_reservado} ${esc(l.unidade_medida || 'UN')})</option>`;
      })
      .join('');

  const formMaterialHtml =
    podeReservar && !b4MateriaisPendente
      ? `<form id="f15FormSolicitarMaterial" class="f15-form-card">
          <strong style="font-size:0.8rem;">Solicitar ou Reservar Material</strong>
          <div class="f15-form-grid">
            <div class="f15-field" style="grid-column:1/-1;">
              <label for="f15MatLoteSelect">Lote consumível (Almoxarifado)</label>
              <select id="f15MatLoteSelect" class="input-clean" required>${loteOptionsHtml}</select>
            </div>
            <div class="f15-field">
              <label for="f15MatQuantidade">Quantidade</label>
              <input type="number" id="f15MatQuantidade" class="input-clean" min="1" step="1" value="1" required />
            </div>
            <div class="f15-field">
              <label for="f15MatObs">Observação (opcional)</label>
              <input type="text" id="f15MatObs" class="input-clean" maxlength="500" placeholder="Ex.: Para reparo do quadro elétrico" />
            </div>
          </div>
          <div id="f15MatPreview" class="f15-preview-hint" aria-live="polite">Selecione um material para conferir o saldo disponível.</div>
          <div class="f15-actions-row">
            <button type="submit" id="f15BtnSolicitarMat" class="btn btn-secondary btn-sm">Registrar Solicitação / Reserva</button>
          </div>
        </form>`
      : '';

  const trocasCardsHtml = b4TrocasPendente
    ? `<div class="f15-notice" role="status">${esc(avisoTrocas)}</div>`
    : avisoTrocas
      ? `<div class="f15-notice" role="status">${esc(avisoTrocas)}</div>`
      : trocas.length === 0
        ? '<p class="text-muted" style="margin:0;font-size:0.8rem;">Nenhuma troca patrimonial vinculada a este chamado.</p>'
        : `<div class="f15-item-list">
            ${trocas
              .map((t) => {
                const def = itemById.get(t.item_defeituoso_id);
                const sub = t.item_substituto_id ? itemById.get(t.item_substituto_id) : undefined;
                const defLbl = `${t.item_defeituoso_codigo || def?.codigo_unico || t.item_defeituoso_id} — ${t.item_defeituoso_nome || def?.nome_detalhado || 'Equipamento'}`;
                const subLbl = t.item_substituto_id
                  ? `${t.item_substituto_codigo || sub?.codigo_unico || t.item_substituto_id} — ${t.item_substituto_nome || sub?.nome_detalhado || 'Substituto'}`
                  : 'Sem substituto imediato';
                const podeConfirmar = podeConfirmarDesfechoPatrimonial(podeBaixar, t.status_confirmacao);
                return `
                  <article class="f15-item-card" data-f15-troca-id="${esc(t.id)}">
                    <div class="f15-item-head">
                      <strong>${esc(defLbl)}</strong>
                      ${badgeTrocaHtml(t.status_confirmacao)}
                    </div>
                    <div class="f15-item-meta">
                      <span>Substituto: <strong>${esc(subLbl)}</strong></span>
                      ${t.criado_em ? `<span>Vinculado em: ${esc(fmtDataHoraBr(t.criado_em))}</span>` : ''}
                      ${t.confirmado_em ? `<span>Confirmado em: ${esc(fmtDataHoraBr(t.confirmado_em))}</span>` : ''}
                    </div>
                    ${t.motivo_troca ? `<div style="font-size:0.78rem;"><strong>Motivo:</strong> ${esc(t.motivo_troca)}</div>` : ''}
                    ${t.laudo_tecnico ? `<div style="font-size:0.78rem;"><strong>Laudo:</strong> ${esc(t.laudo_tecnico)}</div>` : ''}
                    ${
                      podeConfirmar
                        ? `<div class="f15-form-card" style="padding:10px;">
                            <div class="f15-field">
                              <label for="f15Laudo-${esc(t.id)}">Laudo técnico para confirmação</label>
                              <input type="text" id="f15Laudo-${esc(t.id)}" class="input-clean f15-troca-laudo-input" placeholder="Descreva o parecer técnico para baixar ou retornar ao estoque..." />
                            </div>
                            <div class="f15-actions-row">
                              <button type="button" class="btn btn-danger btn-sm f15-btn-desfecho" data-troca-id="${esc(t.id)}" data-decisao="CONFIRMAR_BAIXA">Confirmar Baixa Definitiva</button>
                              <button type="button" class="btn btn-secondary btn-sm f15-btn-desfecho" data-troca-id="${esc(t.id)}" data-decisao="RETORNAR_ESTOQUE">Retornar ao Estoque</button>
                              <button type="button" class="btn btn-ghost btn-sm f15-btn-desfecho" data-troca-id="${esc(t.id)}" data-decisao="CANCELAR">Cancelar Troca</button>
                            </div>
                          </div>`
                        : t.status_confirmacao === 'PENDENTE_CONFIRMACAO'
                          ? '<div class="f15-preview-hint">Aguardando confirmação e laudo por perfil com permissão de baixa patrimonial (<code>inventario.baixar_ajustar</code>).</div>'
                          : ''
                    }
                  </article>
                `;
              })
              .join('')}
          </div>`;

  const defOptionsHtml =
    '<option value="">Selecione o bem defeituoso...</option>' +
    listaDefeituosos
      .map(
        (i) =>
          `<option value="${esc(i.id)}" data-status="${esc(i.status_item)}">${esc(i.codigo_unico)} — ${esc(i.nome_detalhado)} (${esc(i.lotacao_atual_nome || i.status_item)})</option>`,
      )
      .join('');

  const subOptionsHtml =
    '<option value="">Sem substituto imediato</option>' +
    substitutosDisponiveis
      .map(
        (i) =>
          `<option value="${esc(i.id)}" data-status="${esc(i.status_item)}">${esc(i.codigo_unico)} — ${esc(i.nome_detalhado)} (Em Estoque)</option>`,
      )
      .join('');

  const formTrocaHtml =
    podeReservar && !b4TrocasPendente
      ? `<form id="f15FormRegistrarTroca" class="f15-form-card">
          <strong style="font-size:0.8rem;">Registrar Troca de Equipamento</strong>
          <div class="f15-form-grid">
            <div class="f15-field">
              <label for="f15TrocaDefeituosoSelect">Bem defeituoso${defeituososDaEscola.length > 0 ? ' (desta escola)' : ''}</label>
              <select id="f15TrocaDefeituosoSelect" class="input-clean" required>${defOptionsHtml}</select>
            </div>
            <div class="f15-field">
              <label for="f15TrocaSubstitutoSelect">Substituto (Em Estoque)</label>
              <select id="f15TrocaSubstitutoSelect" class="input-clean">${subOptionsHtml}</select>
            </div>
            <div class="f15-field" style="grid-column:1/-1;">
              <label for="f15TrocaMotivo">Motivo técnico *</label>
              <input type="text" id="f15TrocaMotivo" class="input-clean" required minlength="5" maxlength="250" placeholder="Ex.: Equipamento sem ligar; recolhido para laudo técnico" />
            </div>
          </div>
          <div id="f15TrocaFeedback" class="f15-preview-hint hidden" role="status"></div>
          <div class="f15-actions-row">
            <button type="submit" id="f15BtnRegistrarTroca" class="btn btn-secondary btn-sm">Vincular Troca (Em Manutenção)</button>
          </div>
        </form>`
      : '';

  const summaryBadges: string[] = [];
  if (resumoMat.totais.em_falta > 0) summaryBadges.push(`<span class="f15-badge f15-badge--falta">${resumoMat.totais.em_falta} falta</span>`);
  if (resumoMat.totais.reservados > 0) summaryBadges.push(`<span class="f15-badge f15-badge--reservado">${resumoMat.totais.reservados} reserva</span>`);
  if (resumoMat.totais.saidas_efetivadas > 0) summaryBadges.push(`<span class="f15-badge f15-badge--saida">${resumoMat.totais.saidas_efetivadas} saída</span>`);
  if (trocasPendentesCount > 0) summaryBadges.push(`<span class="f15-badge f15-badge--info">${trocasPendentesCount} troca pend.</span>`);
  if (summaryBadges.length === 0) summaryBadges.push('<span class="f15-badge f15-badge--muted">Sem vínculos</span>');

  host.innerHTML = `
    <details class="f15-drawer-section" id="f15DrawerDetails"${openAttr}>
      <summary class="f15-drawer-summary">
        <span>Almoxarifado e Patrimônio</span>
        <span class="f15-summary-counts">${summaryBadges.join('')}</span>
      </summary>
      <div class="f15-drawer-body">
        <div class="f15-block">
          <h4 class="f15-block-title">Materiais e Almoxarifado</h4>
          <div class="f15-kpi-strip" role="group" aria-label="Resumo tripartite de materiais do chamado">
            <div class="f15-kpi-mini f15-kpi-mini--falta">
              <span class="f15-kpi-mini-label">Em Falta</span>
              <strong class="f15-kpi-mini-value" id="f15KpiFalta">${resumoMat.totais.em_falta}</strong>
            </div>
            <div class="f15-kpi-mini f15-kpi-mini--reservado">
              <span class="f15-kpi-mini-label">Reservado</span>
              <strong class="f15-kpi-mini-value" id="f15KpiReservado">${resumoMat.totais.reservados}</strong>
            </div>
            <div class="f15-kpi-mini f15-kpi-mini--saida">
              <span class="f15-kpi-mini-label">Saída Efetivada</span>
              <strong class="f15-kpi-mini-value" id="f15KpiSaida">${resumoMat.totais.saidas_efetivadas}</strong>
            </div>
          </div>
          ${materiaisCardsHtml}
          ${formMaterialHtml}
        </div>

        <div class="f15-block">
          <h4 class="f15-block-title">Troca de Equipamento e Vínculo Patrimonial</h4>
          <div class="f15-invariant-banner" role="note">
            <strong>Sem baixa patrimonial prematura:</strong> vincular um equipamento defeituoso move o bem apenas para <strong>Em Manutenção</strong> (pendente de confirmação). A baixa definitiva exige laudo técnico separado e permissão <code>inventario.baixar_ajustar</code>.
          </div>
          ${trocasCardsHtml}
          ${formTrocaHtml}
        </div>
      </div>
    </details>
  `;

  // Prévia ao vivo: Reserva vs Falta
  const loteSel = host.querySelector('#f15MatLoteSelect') as HTMLSelectElement | null;
  const qtdInp = host.querySelector('#f15MatQuantidade') as HTMLInputElement | null;
  const previewEl = host.querySelector('#f15MatPreview') as HTMLElement | null;
  const atualizarPreview = () => {
    if (!loteSel || !qtdInp || !previewEl) return;
    const opt = loteSel.selectedOptions[0];
    if (!opt || !opt.value) {
      previewEl.className = 'f15-preview-hint';
      previewEl.textContent = 'Selecione um material para conferir o saldo disponível.';
      return;
    }
    const disp = Number(opt.getAttribute('data-saldo-disp') || 0);
    const qtd = Number(qtdInp.value || 0);
    const cls = classificarDisponibilidadeMaterial(disp, qtd);
    previewEl.className =
      cls.statusPrevisto === 'FALTA_ESTOQUE'
        ? 'f15-preview-hint f15-preview-hint--falta'
        : 'f15-preview-hint f15-preview-hint--reservado';
    previewEl.textContent = cls.resumo;
  };
  loteSel?.addEventListener('change', atualizarPreview);
  qtdInp?.addEventListener('input', atualizarPreview);

  // Submit: Solicitar / Reservar Material
  const formMat = host.querySelector('#f15FormSolicitarMaterial') as HTMLFormElement | null;
  formMat?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const loteId = loteSel?.value || '';
    const qtd = Math.floor(Number(qtdInp?.value || 0));
    const obs = (host.querySelector('#f15MatObs') as HTMLInputElement | null)?.value.trim() || null;
    const btn = host.querySelector('#f15BtnSolicitarMat') as HTMLButtonElement | null;
    if (!loteId || qtd <= 0) {
      showToast('Selecione um lote e informe quantidade válida.', true);
      return;
    }
    if (btn) setButtonBusy(btn, true, 'Registrando...');
    try {
      const { data, error } = await client.rpc('rpc_chamado_reservar_ou_apontar_falta_material', {
        p_payload: {
          pendencia_id: pendenciaId,
          lote_id: loteId,
          quantidade: qtd,
          observacao: obs,
        },
      });
      if (error) {
        showToast(traduzirErroSqlB4(error, 'materiais').mensagem, true);
        return;
      }
      const st = String((data as any)?.status_material || '');
      const duplicado = Boolean((data as any)?.duplicado);
      if (duplicado) {
        showToast('Pedido equivalente já está ativo neste chamado.');
      } else {
        showToast(
          st === 'RESERVADO'
            ? 'Material reservado para este chamado (saída física ainda pendente).'
            : 'Falta de estoque registrada para acompanhamento do almoxarifado.',
        );
      }
      await renderPainelAlmoxarifadoPatrimonioNoChamado(host, ticket, opts);
      await opts.onMutated?.();
    } finally {
      if (btn) setButtonBusy(btn, false);
    }
  });

  // Click: Promover Falta -> Reserva em 1 clique (quando houver saldo disponível)
  host.querySelectorAll<HTMLButtonElement>('.f15-btn-promover-falta').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const loteId = btn.getAttribute('data-lote-id') || '';
      const qtd = Math.floor(Number(btn.getAttribute('data-qtd') || 0));
      const obsRaw = btn.getAttribute('data-obs') || '';
      if (!loteId || qtd <= 0) return;
      setButtonBusy(btn, true, 'Reservando...');
      try {
        const { data, error } = await client.rpc('rpc_chamado_reservar_ou_apontar_falta_material', {
          p_payload: {
            pendencia_id: pendenciaId,
            lote_id: loteId,
            quantidade: qtd,
            observacao: obsRaw.trim() || null,
          },
        });
        if (error) {
          showToast(traduzirErroSqlB4(error, 'materiais').mensagem, true);
          return;
        }
        const st = String((data as any)?.status_material || '');
        const duplicado = Boolean((data as any)?.duplicado);
        if (st === 'RESERVADO' && !duplicado) {
          showToast('Falta promovida para reserva ativa neste chamado.');
        } else if (duplicado) {
          showToast('Pedido equivalente já está ativo neste chamado.');
        } else {
          showToast('Saldo ainda insuficiente para reservar a quantidade solicitada.', true);
        }
        await renderPainelAlmoxarifadoPatrimonioNoChamado(host, ticket, opts);
        await opts.onMutated?.();
      } finally {
        setButtonBusy(btn, false);
      }
    });
  });

  // Click: Efetivar Saída Física
  host.querySelectorAll<HTMLButtonElement>('.f15-btn-efetivar-saida').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const registroId = btn.getAttribute('data-registro-id') || '';
      const card = btn.closest('.f15-item-card');
      const recebidoPor =
        (card?.querySelector('.f15-saida-recebedor') as HTMLInputElement | null)?.value.trim() || '';
      if (!registroId) return;
      if (recebidoPor.length < 3) {
        showToast('Informe o nome de quem recebeu o material (mínimo 3 caracteres) antes de efetivar a saída.', true);
        return;
      }
      setButtonBusy(btn, true, 'Efetivando...');
      try {
        const { data, error } = await client.rpc('rpc_chamado_efetivar_saida_material', {
          p_registro_id: registroId,
          p_recebido_por: recebidoPor,
        });
        if (error) {
          showToast(traduzirErroSqlB4(error, 'saida').mensagem, true);
          return;
        }
        const remessa = String((data as any)?.remessa_codigo || '');
        if ((data as any)?.duplicado) {
          showToast(remessa ? `Saída já havia sido efetivada (Remessa ${remessa}).` : 'Saída já havia sido efetivada.');
        } else {
          showToast(remessa ? `Saída efetivada! Remessa ${remessa} gerada.` : 'Saída física efetivada.');
        }
        await renderPainelAlmoxarifadoPatrimonioNoChamado(host, ticket, opts);
        await opts.onMutated?.();
      } finally {
        setButtonBusy(btn, false);
      }
    });
  });

  // Submit: Registrar Troca Patrimonial
  const formTroca = host.querySelector('#f15FormRegistrarTroca') as HTMLFormElement | null;
  formTroca?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const defSel = host.querySelector('#f15TrocaDefeituosoSelect') as HTMLSelectElement | null;
    const subSel = host.querySelector('#f15TrocaSubstitutoSelect') as HTMLSelectElement | null;
    const motivoInp = host.querySelector('#f15TrocaMotivo') as HTMLInputElement | null;
    const feedback = host.querySelector('#f15TrocaFeedback') as HTMLElement | null;
    const btn = host.querySelector('#f15BtnRegistrarTroca') as HTMLButtonElement | null;

    const valid = validarVinculoTrocaPatrimonial({
      itemDefeituosoId: defSel?.value || '',
      itemDefeituosoStatus: defSel?.selectedOptions[0]?.getAttribute('data-status') || '',
      itemSubstitutoId: subSel?.value || null,
      itemSubstitutoStatus: subSel?.selectedOptions[0]?.getAttribute('data-status') || null,
      motivo: motivoInp?.value || '',
    });

    if (!valid.valido) {
      if (feedback) {
        feedback.className = 'f15-preview-hint f15-preview-hint--falta';
        feedback.textContent = valid.erro || 'Revise os dados da troca.';
      }
      return;
    }

    if (btn) setButtonBusy(btn, true, 'Vinculando...');
    try {
      const { error } = await client.rpc('rpc_chamado_registrar_troca_patrimonial', {
        p_payload: {
          pendencia_id: pendenciaId,
          codigo_inep: ticket.codigo_inep || null,
          escola_id: ticket.escola_id || null,
          item_defeituoso_id: defSel?.value,
          item_substituto_id: subSel?.value || null,
          motivo_troca: (motivoInp?.value || '').trim(),
        },
      });
      if (error) {
        const trad = traduzirErroSqlB4(error, 'troca');
        if (feedback) {
          feedback.className = 'f15-preview-hint f15-preview-hint--falta';
          feedback.textContent = trad.mensagem;
        }
        showToast(trad.mensagem, true);
        return;
      }
      showToast('Troca registrada: bem defeituoso movido para Em Manutenção (aguardando confirmação de baixa).');
      await renderPainelAlmoxarifadoPatrimonioNoChamado(host, ticket, opts);
      await opts.onMutated?.();
    } finally {
      if (btn) setButtonBusy(btn, false);
    }
  });

  // Click: Confirmar Desfecho Patrimonial (apenas inventario.baixar_ajustar)
  host.querySelectorAll<HTMLButtonElement>('.f15-btn-desfecho').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const trocaId = btn.getAttribute('data-troca-id') || '';
      const decisao = btn.getAttribute('data-decisao') || '';
      const laudoEl = host.querySelector(`#f15Laudo-${CSS.escape(trocaId)}`) as HTMLInputElement | null;
      const laudo = laudoEl?.value.trim() || '';
      if (laudo.length < 5) {
        showToast('Informe o laudo técnico (mínimo 5 caracteres) antes de confirmar o desfecho.', true);
        laudoEl?.focus();
        return;
      }
      setButtonBusy(btn, true, 'Confirmando...');
      try {
        const { data, error } = await client.rpc('rpc_chamado_confirmar_desfecho_patrimonial', {
          p_troca_id: trocaId,
          p_decisao: decisao,
          p_laudo: laudo,
        });
        if (error) {
          showToast(traduzirErroSqlB4(error, 'desfecho').mensagem, true);
          return;
        }
        if ((data as any)?.duplicado) {
          showToast('Este desfecho patrimonial já havia sido confirmado.');
        } else if (decisao === 'CONFIRMAR_BAIXA') {
          showToast('Baixa patrimonial definitiva confirmada com laudo.');
        } else if (decisao === 'CANCELAR') {
          showToast('Troca cancelada: lotação original restaurada e substituto devolvido ao depósito.');
        } else {
          showToast('Equipamento retornado ao estoque com laudo.');
        }
        await renderPainelAlmoxarifadoPatrimonioNoChamado(host, ticket, opts);
        await opts.onMutated?.();
      } finally {
        setButtonBusy(btn, false);
      }
    });
  });
}
