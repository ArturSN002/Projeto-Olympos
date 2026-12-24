/**
 * Onda F14 (Ciclo 02 Frontend) — Visão por Setor (Prazos & Evidências) e Painel de Programas (PDDE).
 * Carregado exclusivamente via import() dinâmico quando o operador seleciona as abas em #chamados.
 *
 * Invariantes:
 * - Elegibilidade ≠ Adesão (PDDE): escolas inelegíveis nunca são exibidas como "atrasadas".
 * - Resumo das Exceções consolida pendências/bloqueios sem gerar alertas individuais por escola.
 * - Degradação graciosa se as migrações da Onda B3 (088/089) ainda não estiverem aplicadas no banco.
 */

import '../../styles/f14Integracao.css';
import {
  type PainelSetorialPrazoItem,
  type PainelSetorialResponse,
  type ProgramaAdesaoEscola,
  type ProgramaCicloPrazo,
  type ProgramaResumoExcecoesResponse,
  agregarPainelSetorialLocal,
  normalizarResumoProgramaPdde,
  sanitizarUrlSeguraF14,
  traduzirErroSqlB3,
} from '../f14Contratos';
import { openChamadoTimelineDrawer } from '../chamadosTimelineDrawer';

let setorFiltroAtual = 'TODOS';
let cicloSelecionadoId = '';
let filtroPddeTabela: 'EXCECOES' | 'PENDENTE_ACAO' | 'ENVIADO_COMPROVADO' | 'INELEGIVEL' | 'TODAS' = 'EXCECOES';
let filtroMotivoAtivo = '';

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

function fmtDataBr(raw: string | null | undefined): string {
  if (!raw) return 'Sem prazo';
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return s;
  return dt.toLocaleDateString('pt-BR');
}

function getClient(): any {
  return window.OlymposSupabase?.getClient?.() || null;
}

function badgeUrgenciaHtml(urgencia?: PainelSetorialPrazoItem['urgencia_prazo']): string {
  switch (urgencia) {
    case 'VENCIDA':
      return '<span class="f14-status-badge f14-status-badge--danger">Vencida</span>';
    case 'VENCENDO_72H':
      return '<span class="f14-status-badge f14-status-badge--warn">Vence em ≤72h</span>';
    case 'CONCLUIDA':
      return '<span class="f14-status-badge f14-status-badge--ok">Concluída</span>';
    case 'NO_PRAZO':
      return '<span class="f14-status-badge f14-status-badge--info">No prazo</span>';
    default:
      return '<span class="f14-status-badge f14-status-badge--muted">Sem prazo</span>';
  }
}

function badgeElegibilidadeHtml(st: ProgramaAdesaoEscola['status_elegibilidade']): string {
  if (st === 'ELEGIVEL') return '<span class="f14-status-badge f14-status-badge--info">Elegível</span>';
  if (st === 'IMPEDIDA_UEX') return '<span class="f14-status-badge f14-status-badge--danger">Impedida (UEx)</span>';
  return '<span class="f14-status-badge f14-status-badge--muted">Inelegível</span>';
}

function badgeAdesaoHtml(st: ProgramaAdesaoEscola['status_adesao']): string {
  if (st === 'ENVIADO_COMPROVADO') return '<span class="f14-status-badge f14-status-badge--ok">Enviado c/ comprovante</span>';
  if (st === 'EXCECAO_BLOQUEADA') return '<span class="f14-status-badge f14-status-badge--danger">Exceção bloqueada</span>';
  if (st === 'EM_PREENCHIMENTO') return '<span class="f14-status-badge f14-status-badge--info">Em preenchimento</span>';
  if (st === 'NAO_APLICAVEL') return '<span class="f14-status-badge f14-status-badge--muted">Não aplicável</span>';
  return '<span class="f14-status-badge f14-status-badge--warn">Pendente de ação</span>';
}

async function carregarPainelSetorial(setor: string): Promise<PainelSetorialResponse> {
  const client = getClient();
  if (client) {
    try {
      const { data, error } = await client.rpc('rpc_pendencias_painel_setorial_prazos', {
        p_setor_codigo: setor && setor !== 'TODOS' ? setor : null,
      });
      if (!error && data && typeof data === 'object' && Array.isArray((data as any).itens)) {
        return {
          totais: (data as any).totais || {
            total: 0,
            vencidas: 0,
            vencendo_72h: 0,
            aguardando_comprovante: 0,
            concluidas_com_evidencia: 0,
          },
          por_setor: Array.isArray((data as any).por_setor) ? (data as any).por_setor : [],
          itens: (data as any).itens,
          origem: 'RPC',
        };
      }
      if (error) {
        const trad = traduzirErroSqlB3(error, 'prazos');
        if (!trad.backendPendente) {
          console.warn('[F14] Erro em rpc_pendencias_painel_setorial_prazos:', error);
        }
      }
    } catch (err) {
      console.warn('[F14] Fallback local para painel setorial:', err);
    }
  }

  const tickets = window.OlymposSignals?.tickets?.value || [];
  return agregarPainelSetorialLocal(Array.isArray(tickets) ? tickets : [], setor);
}

export async function renderVisaoPrazosSetor(container: HTMLElement): Promise<void> {
  container.innerHTML =
    '<div class="f14-notice-box" role="status">Carregando visão de prazos e evidências por setor...</div>';

  const dados = await carregarPainelSetorial(setorFiltroAtual);
  const setoresDisponiveis = new Set<string>(['TODOS']);
  dados.por_setor.forEach((s) => setoresDisponiveis.add(s.setor));
  const ticketsAtuais = window.OlymposSignals?.tickets?.value || [];
  if (Array.isArray(ticketsAtuais)) {
    ticketsAtuais.forEach((t: any) => {
      const s = String(t.setor || t.setor_codigo || '').trim();
      if (s) setoresDisponiveis.add(s);
    });
  }

  const optionsSetor = Array.from(setoresDisponiveis)
    .sort((a, b) => (a === 'TODOS' ? -1 : b === 'TODOS' ? 1 : a.localeCompare(b, 'pt-BR')))
    .map(
      (s) =>
        `<option value="${esc(s)}" ${s === setorFiltroAtual ? 'selected' : ''}>${s === 'TODOS' ? 'Todos os setores' : esc(s)}</option>`,
    )
    .join('');

  const rowsHtml =
    dados.itens.length === 0
      ? `<tr><td colspan="6" class="text-muted" style="padding:20px;text-align:center;">Nenhuma pendência com prazo ou evidência neste recorte.</td></tr>`
      : dados.itens
          .map((item) => {
            const fonteUrl = sanitizarUrlSeguraF14(item.fonte_oficial_url);
            const fonteRotulo = item.fonte_oficial_rotulo || item.fonte_oficial_tipo || '';
            const fonteData = item.fonte_oficial_data ? ` (${fmtDataBr(item.fonte_oficial_data)})` : '';
            const fonteHtml = fonteUrl
              ? `<a href="${esc(fonteUrl)}" ${/^https?:\/\//i.test(fonteUrl) ? 'target="_blank" rel="noopener noreferrer"' : ''} class="folder-chip">${esc(fonteRotulo || 'Ver fonte')} ↗</a>${fonteData ? `<small class="text-muted">${esc(fonteData)}</small>` : ''}`
              : fonteRotulo
                ? `<span>${esc(fonteRotulo)}${esc(fonteData)}</span>`
                : '<span class="text-muted">Não informada</span>';

            const compUrl = sanitizarUrlSeguraF14(item.comprovante_entrega_url);
            const compHtml = compUrl
              ? item.comprovante_validado_em
                ? `<a href="${esc(compUrl)}" target="_blank" rel="noopener noreferrer" class="f14-status-badge f14-status-badge--ok">Comprovante verificado ↗</a>`
                : `<a href="${esc(compUrl)}" target="_blank" rel="noopener noreferrer" class="f14-status-badge f14-status-badge--info">Comprovante anexado ↗</a>`
              : item.comprovante_validado_em
                ? `<span class="f14-status-badge f14-status-badge--ok">Validado em ${esc(fmtDataBr(item.comprovante_validado_em))}</span>`
                : item.comprovante_drive_file_id
                  ? '<span class="f14-status-badge f14-status-badge--info">Comprovante anexado</span>'
                  : '<span class="f14-status-badge f14-status-badge--warn">Pendente de comprovante</span>';

            return `
              <tr>
                <td data-label="Setor"><strong>${esc(item.setor)}</strong>${item.numero_protocolo ? `<br/><small class="font-mono">#${esc(item.numero_protocolo)}</small>` : ''}</td>
                <td data-label="Demanda">${esc(item.assunto_tipo || 'Pendência operacional')}${item.trecho_origem_diario ? `<br/><small class="text-muted">Origem Diário Oficial</small>` : ''}</td>
                <td data-label="Prazo Oficial">${badgeUrgenciaHtml(item.urgencia_prazo)}<br/><small>${esc(fmtDataBr(item.data_limite_entrega))}</small></td>
                <td data-label="Responsável">${esc(item.responsavel_nome || 'Não atribuído')}</td>
                <td data-label="Fonte Oficial">${fonteHtml}</td>
                <td data-label="Comprovante">${compHtml}<br/><button type="button" class="btn btn-ghost btn-sm" style="margin-top:4px;" data-f14-open-ticket="${esc(item.id)}">Abrir detalhes</button></td>
              </tr>
            `;
          })
          .join('');

  const bannerOrigem =
    dados.origem === 'FALLBACK_LOCAL'
      ? '<span class="f14-status-badge f14-status-badge--info">Consolidado da fila local (aguardando RPC B3)</span>'
      : '<span class="f14-status-badge f14-status-badge--ok">Dados oficiais sincronizados</span>';

  container.innerHTML = `
    <div class="f14-panel-wrap" id="f14PrazosSetorPanel">
      <div class="f14-toolbar-row">
        <div class="f14-toolbar-field">
          <label for="f14SetorFiltroSelect">Filtrar por setor</label>
          <select id="f14SetorFiltroSelect" class="input-clean">${optionsSetor}</select>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${bannerOrigem}
          <button type="button" id="btnF14SetorAtualizar" class="btn btn-secondary btn-sm">Atualizar</button>
        </div>
      </div>

      <div class="f14-kpi-grid" role="group" aria-label="Indicadores de prazos e evidências por setor">
        <div class="f14-kpi-card f14-kpi-card--danger">
          <span class="f14-kpi-label">Vencidas</span>
          <strong class="f14-kpi-value" id="f14KpiVencidas">${dados.totais.vencidas}</strong>
          <span class="f14-kpi-hint">Prazo oficial ultrapassado</span>
        </div>
        <div class="f14-kpi-card f14-kpi-card--warn">
          <span class="f14-kpi-label">Vencendo em ≤72h</span>
          <strong class="f14-kpi-value" id="f14Kpi72h">${dados.totais.vencendo_72h}</strong>
          <span class="f14-kpi-hint">Prioridade imediata do setor</span>
        </div>
        <div class="f14-kpi-card f14-kpi-card--info">
          <span class="f14-kpi-label">Aguardando comprovante</span>
          <strong class="f14-kpi-value" id="f14KpiSemComprovante">${dados.totais.aguardando_comprovante}</strong>
          <span class="f14-kpi-hint">Abertas sem evidência anexada</span>
        </div>
        <div class="f14-kpi-card f14-kpi-card--ok">
          <span class="f14-kpi-label">Concluídas c/ evidência</span>
          <strong class="f14-kpi-value" id="f14KpiConcluidasEvidencia">${dados.totais.concluidas_com_evidencia}</strong>
          <span class="f14-kpi-hint">Comprovante registrado</span>
        </div>
      </div>

      <div class="f14-table-wrap">
        <table class="clean-table" aria-label="Prazos e evidências por setor">
          <thead>
            <tr>
              <th>Setor</th>
              <th>Demanda</th>
              <th>Prazo Oficial</th>
              <th>Responsável</th>
              <th>Fonte Oficial</th>
              <th>Comprovante</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#f14SetorFiltroSelect')?.addEventListener('change', (ev) => {
    setorFiltroAtual = (ev.target as HTMLSelectElement).value || 'TODOS';
    void renderVisaoPrazosSetor(container);
  });
  container.querySelector('#btnF14SetorAtualizar')?.addEventListener('click', () => {
    void renderVisaoPrazosSetor(container);
  });
  container.addEventListener(
    'click',
    (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-f14-open-ticket]');
      if (!btn) return;
      const ticketId = btn.getAttribute('data-f14-open-ticket');
      if (ticketId) void openChamadoTimelineDrawer(ticketId);
    },
    { once: true },
  );
}

async function carregarDadosProgramasPdde(): Promise<{
  ciclos: ProgramaCicloPrazo[];
  escolas: ProgramaAdesaoEscola[];
  resumo: ProgramaResumoExcecoesResponse | null;
  erroBackend?: string;
}> {
  const client = getClient();
  if (!client) {
    return { ciclos: [], escolas: [], resumo: null, erroBackend: 'Autentique-se para consultar os ciclos de programas da rede.' };
  }

  const { data: ciclosRaw, error: errCiclos } = await client
    .from('programas_ciclos_prazos')
    .select('*')
    .order('exercicio_ano', { ascending: false });

  if (errCiclos) {
    const trad = traduzirErroSqlB3(errCiclos, 'pdde');
    return { ciclos: [], escolas: [], resumo: null, erroBackend: trad.mensagem };
  }

  const ciclos = (Array.isArray(ciclosRaw) ? ciclosRaw : []) as ProgramaCicloPrazo[];
  if (ciclos.length === 0) {
    return { ciclos: [], escolas: [], resumo: null };
  }

  if (!cicloSelecionadoId || !ciclos.some((c) => c.id === cicloSelecionadoId)) {
    cicloSelecionadoId = ciclos[0].id;
  }

  let resumoRpc: Partial<ProgramaResumoExcecoesResponse> | null = null;
  const { data: rpcData, error: rpcErr } = await client.rpc('rpc_programa_resumo_excecoes', {
    p_ciclo_id: cicloSelecionadoId,
  });
  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    resumoRpc = rpcData as Partial<ProgramaResumoExcecoesResponse>;
  }

  const { data: escolasRaw } = await client
    .from('programas_adesao_escolas')
    .select('*')
    .eq('ciclo_id', cicloSelecionadoId)
    .order('codigo_inep', { ascending: true });

  const escolas = (Array.isArray(escolasRaw) ? escolasRaw : []) as ProgramaAdesaoEscola[];
  const resumo = normalizarResumoProgramaPdde({
    ciclo_id: cicloSelecionadoId,
    escolas,
    resumoRpc,
  });

  return { ciclos, escolas, resumo };
}

function filtrarEscolasPdde(escolas: ProgramaAdesaoEscola[]): ProgramaAdesaoEscola[] {
  let base = escolas;
  if (filtroPddeTabela === 'EXCECOES') {
    base = escolas.filter(
      (e) =>
        (e.status_elegibilidade === 'ELEGIVEL' && e.status_adesao !== 'ENVIADO_COMPROVADO') ||
        e.status_elegibilidade === 'IMPEDIDA_UEX',
    );
  } else if (filtroPddeTabela === 'PENDENTE_ACAO') {
    base = escolas.filter((e) => e.status_elegibilidade === 'ELEGIVEL' && e.status_adesao !== 'ENVIADO_COMPROVADO');
  } else if (filtroPddeTabela === 'ENVIADO_COMPROVADO') {
    base = escolas.filter((e) => e.status_elegibilidade === 'ELEGIVEL' && e.status_adesao === 'ENVIADO_COMPROVADO');
  } else if (filtroPddeTabela === 'INELEGIVEL') {
    base = escolas.filter((e) => e.status_elegibilidade !== 'ELEGIVEL');
  }

  if (filtroMotivoAtivo) {
    base = base.filter((e) => {
      const m = String(e.motivo_excecao || e.motivo_elegibilidade || '').trim();
      return m === filtroMotivoAtivo;
    });
  }
  return base;
}

export async function renderVisaoProgramasPdde(container: HTMLElement): Promise<void> {
  container.innerHTML =
    '<div class="f14-notice-box" role="status">Carregando painel de programas e exceções (PDDE)...</div>';

  const { ciclos, escolas, resumo, erroBackend } = await carregarDadosProgramasPdde();

  if (erroBackend) {
    container.innerHTML = `<div class="f14-notice-box" role="status"><strong>Painel PDDE indisponível neste ambiente.</strong><br/>${esc(erroBackend)}</div>`;
    return;
  }

  if (ciclos.length === 0 || !resumo) {
    container.innerHTML =
      '<div class="f14-notice-box" role="status">Nenhum ciclo de programa (ex.: PDDE) cadastrado ainda. Assim que a equipe cadastrar um ciclo, o placar de elegibilidade vs. adesão aparecerá aqui.</div>';
    return;
  }

  const cicloAtivo = ciclos.find((c) => c.id === cicloSelecionadoId) || ciclos[0];
  const fonteUrl = sanitizarUrlSeguraF14(cicloAtivo.fonte_oficial_url);
  const escolasFiltradas = filtrarEscolasPdde(escolas);

  const optionsCiclo = ciclos
    .map(
      (c) =>
        `<option value="${esc(c.id)}" ${c.id === cicloSelecionadoId ? 'selected' : ''}>${esc(c.programa_sigla)} ${c.exercicio_ano} — ${esc(c.titulo)}</option>`,
    )
    .join('');

  const excecoesChipsHtml =
    resumo.excecoes_por_motivo.length === 0
      ? '<p class="text-muted" style="margin:0;font-size:0.84rem;">Nenhuma exceção aberta neste ciclo. Todas as escolas elegíveis já comprovaram o envio.</p>'
      : `<div class="f14-excecoes-list">
          ${resumo.excecoes_por_motivo
            .map((grp) => {
              const active = filtroMotivoAtivo === grp.motivo ? ' is-active' : '';
              return `<button type="button" class="f14-excecao-chip-btn${active}" data-f14-pdde-motivo="${esc(grp.motivo)}" aria-pressed="${filtroMotivoAtivo === grp.motivo ? 'true' : 'false'}">
                <span>${esc(grp.motivo)}</span>
                <span class="f14-excecao-count">${grp.total} escola(s)</span>
              </button>`;
            })
            .join('')}
        </div>`;

  const rowsHtml =
    escolasFiltradas.length === 0
      ? '<tr><td colspan="5" class="text-muted" style="padding:20px;text-align:center;">Nenhuma escola neste filtro.</td></tr>'
      : escolasFiltradas
          .map((e) => {
            const compUrl = sanitizarUrlSeguraF14(e.comprovante_url);
            const compHtml = compUrl
              ? `<a href="${esc(compUrl)}" target="_blank" rel="noopener noreferrer" class="folder-chip">Comprovante ↗</a>${e.protocolo_envio ? `<br/><small class="font-mono">${esc(e.protocolo_envio)}</small>` : ''}`
              : e.status_elegibilidade !== 'ELEGIVEL'
                ? '<span class="text-muted">Não exigido</span>'
                : '<span class="text-muted">Pendente</span>';

            const detalhe = e.motivo_excecao || e.motivo_elegibilidade || '';
            return `
              <tr>
                <td data-label="Escola / INEP"><strong>${esc(e.escola_nome || `Unidade INEP ${e.codigo_inep}`)}</strong><br/><small class="font-mono">INEP ${esc(e.codigo_inep)}</small></td>
                <td data-label="Elegibilidade">${badgeElegibilidadeHtml(e.status_elegibilidade)}</td>
                <td data-label="Adesão / Envio">${badgeAdesaoHtml(e.status_adesao)}${detalhe ? `<br/><small class="text-muted">${esc(detalhe)}</small>` : ''}</td>
                <td data-label="Comprovante">${compHtml}</td>
                <td data-label="Ações" class="text-right">
                  <button type="button" class="btn btn-secondary btn-sm" data-f14-pdde-ficha-inep="${esc(e.codigo_inep)}" data-f14-pdde-ficha-escola="${esc(e.escola_id || '')}">Ficha 360</button>
                </td>
              </tr>
            `;
          })
          .join('');

  const c = resumo.contadores;
  container.innerHTML = `
    <div class="f14-panel-wrap" id="f14PddePanel">
      <div class="f14-toolbar-row">
        <div class="f14-toolbar-field">
          <label for="f14PddeCicloSelect">Ciclo do programa</label>
          <select id="f14PddeCicloSelect" class="input-clean">${optionsCiclo}</select>
        </div>
        <button type="button" id="btnF14PddeAtualizar" class="btn btn-secondary btn-sm">Atualizar</button>
      </div>

      <div class="f14-meta-banner">
        <div>
          <strong>Prazo limite:</strong> ${esc(fmtDataBr(cicloAtivo.prazo_limite))}
          ${cicloAtivo.documento_comprobatorio_exigido ? ` • <strong>Evidência exigida:</strong> ${esc(cicloAtivo.documento_comprobatorio_exigido)}` : ''}
        </div>
        <div>
          ${
            fonteUrl
              ? `<a href="${esc(fonteUrl)}" target="_blank" rel="noopener noreferrer" class="folder-chip">${esc(cicloAtivo.fonte_oficial_rotulo || 'Fonte oficial')} ↗</a>`
              : esc(cicloAtivo.fonte_oficial_rotulo || '')
          }
        </div>
      </div>

      <div class="f14-kpi-grid" role="group" aria-label="Placar PDDE separando elegibilidade de adesão">
        <div class="f14-kpi-card f14-kpi-card--info">
          <span class="f14-kpi-label">Elegíveis</span>
          <strong class="f14-kpi-value" id="f14PddeKpiElegiveis">${c.elegiveis}</strong>
          <span class="f14-kpi-hint">De ${c.total_rede} unidade(s) no ciclo</span>
        </div>
        <div class="f14-kpi-card f14-kpi-card--ok">
          <span class="f14-kpi-label">Já enviaram</span>
          <strong class="f14-kpi-value" id="f14PddeKpiEnviados">${c.enviados_comprovados}</strong>
          <span class="f14-kpi-hint">Com comprovante registrado</span>
        </div>
        <div class="f14-kpi-card f14-kpi-card--warn">
          <span class="f14-kpi-label">Precisam agir</span>
          <strong class="f14-kpi-value" id="f14PddeKpiPendentes">${c.pendentes_acao + c.excecoes_bloqueadas}</strong>
          <span class="f14-kpi-hint">Elegíveis sem envio comprovado</span>
        </div>
        <div class="f14-kpi-card f14-kpi-card--neutral">
          <span class="f14-kpi-label">Inelegíveis / Impedidas</span>
          <strong class="f14-kpi-value" id="f14PddeKpiInelegiveis">${c.inelegiveis + c.impedidas_uex}</strong>
          <span class="f14-kpi-hint">Não confundidas com atraso</span>
        </div>
      </div>

      <section class="f14-excecoes-card" id="f14PddeExcecoesBox" aria-label="Resumo das exceções da rede">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <h3 style="margin:0;font-size:1rem;">Resumo das Exceções da Rede</h3>
            <p class="text-muted" style="margin:2px 0 0;font-size:0.8rem;">Foco consolidado apenas nas pendências e impedimentos — sem gerar aviso individual por escola.</p>
          </div>
          ${filtroMotivoAtivo ? '<button type="button" id="btnF14PddeLimparMotivo" class="btn btn-ghost btn-sm">Limpar filtro de motivo</button>' : ''}
        </div>
        ${excecoesChipsHtml}
      </section>

      <div class="filter-pills-group" role="group" aria-label="Filtrar unidades do ciclo">
        ${(
          [
            ['EXCECOES', 'Exceções'],
            ['PENDENTE_ACAO', 'Precisam agir'],
            ['ENVIADO_COMPROVADO', 'Já enviaram'],
            ['INELEGIVEL', 'Inelegíveis / Impedidas'],
            ['TODAS', 'Todas'],
          ] as const
        )
          .map(
            ([key, label]) =>
              `<button type="button" class="filter-pill${filtroPddeTabela === key ? ' active' : ''}" aria-pressed="${filtroPddeTabela === key ? 'true' : 'false'}" data-f14-pdde-filtro="${key}">${label}</button>`,
          )
          .join('')}
      </div>

      <div class="f14-table-wrap">
        <table class="clean-table" aria-label="Situação das escolas no programa">
          <thead>
            <tr>
              <th>Escola / INEP</th>
              <th>Elegibilidade</th>
              <th>Adesão / Envio</th>
              <th>Comprovante</th>
              <th class="text-right">Ações</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#f14PddeCicloSelect')?.addEventListener('change', (ev) => {
    cicloSelecionadoId = (ev.target as HTMLSelectElement).value;
    filtroMotivoAtivo = '';
    void renderVisaoProgramasPdde(container);
  });
  container.querySelector('#btnF14PddeAtualizar')?.addEventListener('click', () => {
    void renderVisaoProgramasPdde(container);
  });
  container.querySelector('#btnF14PddeLimparMotivo')?.addEventListener('click', () => {
    filtroMotivoAtivo = '';
    void renderVisaoProgramasPdde(container);
  });

  container.querySelectorAll<HTMLButtonElement>('[data-f14-pdde-filtro]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filtroPddeTabela = (btn.getAttribute('data-f14-pdde-filtro') as typeof filtroPddeTabela) || 'EXCECOES';
      filtroMotivoAtivo = '';
      void renderVisaoProgramasPdde(container);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-f14-pdde-motivo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-f14-pdde-motivo') || '';
      filtroMotivoAtivo = filtroMotivoAtivo === m ? '' : m;
      filtroPddeTabela = 'EXCECOES';
      void renderVisaoProgramasPdde(container);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-f14-pdde-ficha-inep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inep = btn.getAttribute('data-f14-pdde-ficha-inep') || null;
      const escolaId = btn.getAttribute('data-f14-pdde-ficha-escola') || null;
      void import('../escolas/fichaEscola360Drawer').then((m) =>
        m.openFichaEscola360Drawer({ id: escolaId, inep }),
      );
    });
  });
}
