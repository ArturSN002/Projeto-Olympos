/**
 * Hub Olympos — Setor de Transporte Escolar & Universitário (Onda 26 / V6.6.0)
 * Módulo lazy de gestão do Backoffice SMEB:
 *   - Painel Executivo & Verificação de Pasta Dedicada no Google Drive
 *   - Gestão Transacional de Semestres Letivos (no máx. 1 ATUAL)
 *   - Cadastro e Edição de Rotas e Frota
 *   - Cadastro e Georreferenciamento de Paradas no Mapa (Leaflet + MapLibre + Carto)
 */

import '../../styles/transporte.css';
import transporteHtml from '../../templates/pages/transporte.html?raw';
import transporteModalsHtml from '../../templates/modals/transporteModals.html?raw';
import { escapeHtml, showToast } from '../../core/navigationShell';
import { confirmarAcao } from '../../core/dialogService';
import { closeModal as closeDialogModal, openModal as openDialogModal } from '../../core/modalManager';
import { enhanceTable } from '../../core/tableStandard';
import { sanitizeHref } from '../../core/safeUrl';
import {
  formatarTurnosLabel,
  normalizarCodigoSemestre,
  normalizarPlacaVeiculo,
  ordenarSemestres,
  type SemestreStatus,
  type TransporteDashboardStats,
  type TransporteParada,
  type TransporteRota,
  type TransporteSemestre,
  type TransporteVeiculo,
  validarCoordenadasParada,
  validarPlacaVeiculo,
  type VeiculoStatus
} from '../../shared/transporte/types';
import {
  construirPayloadQrCarteira,
  renderizarHtmlCarteiraDigital,
  resolverVarianteTurnoCarteira,
  type CarteiraDigitalDTO
} from '../../shared/transporte/carteiraEngine';
import {
  interpolarTemplateResposta,
  RESPOSTAS_PRE_PRONTAS_PADRAO,
  type TemplateMensagemTransporte
} from '../../shared/transporte/comunicacaoTemplatesEngine';
import {
  parsearCsvMaestro,
  prepararLoteMigracaoMaestro,
  type RegistroMaestroNormalizado
} from '../../shared/transporte/maestroMigracaoEngine';
import {
  criarPreviaAnexoDrive,
  lerAnexoDriveBase64,
  obterStatusPastaDriveTransporte
} from './transporteDriveClient';
import {
  centralizarMapaParada,
  inicializarMapaParadas,
  invalidarMapaParadas,
  renderizarMarcadoresParadas
} from './paradasMap';

export const routeId = 'transporte';
export const htmlTemplate = transporteHtml;
export const modalTemplates = [{ id: 'modalTranspSemestre', html: transporteModalsHtml }];

type TranspTab = 'painel' | 'semestres' | 'rotas' | 'paradas' | 'auditoria' | 'mural' | 'templates' | 'lgpd';
type RecursoStatus = 'loading' | 'ok' | 'error' | 'cache';

const TRANSP_VALID_TABS: readonly TranspTab[] = [
  'painel',
  'semestres',
  'rotas',
  'paradas',
  'auditoria',
  'mural',
  'templates',
  'lgpd',
];
const TRANSP_TABS_AUDITAR: ReadonlySet<TranspTab> = new Set(['auditoria', 'lgpd']);
const TRANSP_TABS_VER: ReadonlySet<TranspTab> = new Set(['mural', 'templates']);

const CACHE_LOCAL_KEY = 'olympos_transp_backoffice_cache_v1';

interface CacheLocalTransporte {
  salvoEm: string;
  stats: TransporteDashboardStats | null;
  semestres: TransporteSemestre[];
  rotas: TransporteRota[];
  frota: TransporteVeiculo[];
  paradas: TransporteParada[];
}

const state = {
  mounted: false,
  tab: 'painel' as TranspTab,
  semestres: [] as TransporteSemestre[],
  rotas: [] as TransporteRota[],
  frota: [] as TransporteVeiculo[],
  paradas: [] as TransporteParada[],
  stats: null as TransporteDashboardStats | null,
  statusRecursos: {
    stats: 'loading' as RecursoStatus,
    semestres: 'loading' as RecursoStatus,
    rotas: 'loading' as RecursoStatus,
    frota: 'loading' as RecursoStatus,
    paradas: 'loading' as RecursoStatus,
  },
  cacheSalvoEm: null as string | null,
  mapaPronto: false,
  auditoriaFila: [] as any[],
  auditoriaDossie: null as { inscricao: any; estudante: any; anexos: any[]; fotoDataUrl?: string | null } | null,
  auditoriaRevisao: 0,
  viewerBlobUrl: '',
  viewerRevisao: 0,
  muralAvisos: [] as any[],
  templates: [...RESPOSTAS_PRE_PRONTAS_PADRAO] as TemplateMensagemTransporte[],
  templateAplicadoCodigo: '' as string,
  lgpdTitulares: [] as any[],
  previaMaestro: [] as RegistroMaestroNormalizado[],
  confirmacaoMaestro: null as { previa: string; semestre: string } | null,
};

function getSb(): any {
  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb) throw new Error('Cliente Supabase não inicializado.');
  return sb;
}

function temPerm(perm: string): boolean {
  const rbac = (window as any).OlymposRbac;
  return Boolean(rbac && typeof rbac.temPermissao === 'function' && rbac.temPermissao(perm));
}

function rbacJaResolvido(): boolean {
  const rbac = (window as any).OlymposRbac;
  const ctx = rbac && typeof rbac.getContextoAtual === 'function' ? rbac.getContextoAtual() : null;
  if (!ctx) return false;
  return Boolean(ctx.autenticado === true || ctx.autenticado === false || ctx.erroPermissao);
}

function resolverAbaTransporteAutorizada(tabRaw: string | null | undefined): {
  tab: TranspTab;
  autorizado: boolean;
  aguardandoRbac: boolean;
  invalida: boolean;
} {
  const limpa = String(tabRaw || '').trim().toLowerCase();
  if (!limpa) {
    return { tab: 'painel', autorizado: true, aguardandoRbac: false, invalida: false };
  }
  if (!TRANSP_VALID_TABS.includes(limpa as TranspTab)) {
    return { tab: 'painel', autorizado: false, aguardandoRbac: false, invalida: true };
  }
  const cand = limpa as TranspTab;
  const exigeAuditar = TRANSP_TABS_AUDITAR.has(cand);
  const exigeVer = TRANSP_TABS_VER.has(cand);
  if (!exigeAuditar && !exigeVer) {
    return { tab: cand, autorizado: true, aguardandoRbac: false, invalida: false };
  }
  const perm = exigeAuditar ? 'transporte.auditar' : 'transporte.ver';
  if (temPerm(perm)) {
    return { tab: cand, autorizado: true, aguardandoRbac: false, invalida: false };
  }
  const hidratando = Boolean(window.OlymposAuthBootstrap?.isHydratingSession?.());
  if (hidratando || !rbacJaResolvido()) {
    return { tab: 'painel', autorizado: false, aguardandoRbac: true, invalida: false };
  }
  return { tab: 'painel', autorizado: false, aguardandoRbac: false, invalida: false };
}

function lerTabDaUrlTransporte(): string | null {
  const hash = String(window.location.hash || '');
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return null;
  try {
    return new URLSearchParams(hash.slice(qIdx + 1)).get('tab');
  } catch {
    return null;
  }
}

function atualizarUrlAbaTransporte(tab: TranspTab, historyMode: 'push' | 'replace' | 'none'): void {
  if (historyMode === 'none') return;
  const route = String(window.location.hash || '').replace(/^#/, '').split('?')[0].trim();
  if (route !== 'transporte') return;
  const nextHash = tab === 'painel' ? '#transporte' : `#transporte?tab=${encodeURIComponent(tab)}`;
  if (window.location.hash === nextHash) return;
  if (historyMode === 'push') window.history.pushState(window.history.state, '', nextHash);
  else window.history.replaceState(window.history.state, '', nextHash);
}

function sincronizarAbaDaUrl(tabExplicita?: string | null): void {
  const raw = tabExplicita !== undefined ? tabExplicita : lerTabDaUrlTransporte();
  const res = resolverAbaTransporteAutorizada(raw);
  if (res.aguardandoRbac) {
    // Mantém URL intacta enquanto RBAC/sessão termina de carregar, sem exibir painel restrito.
    switchTab('painel', 'none');
    return;
  }
  if (res.invalida || (!res.autorizado && raw)) {
    switchTab('painel', 'replace');
    return;
  }
  switchTab(res.tab, 'none');
}

function bindOnce(el: EventTarget | null, evt: string, fn: EventListenerOrEventListenerObject): void {
  if (!el) return;
  const tagged = el as unknown as Record<string, boolean>;
  const key = `_transpBound_${evt}`;
  if (tagged[key]) return;
  tagged[key] = true;
  el.addEventListener(evt, fn);
}

function limparVisualizador(): void {
  state.viewerRevisao++;
  if (state.viewerBlobUrl) URL.revokeObjectURL(state.viewerBlobUrl);
  state.viewerBlobUrl = '';
  document.getElementById('transpDriveViewerPane')?.replaceChildren();
  document.getElementById('transpDriveViewerPane')?.removeAttribute('aria-busy');
  document.getElementById('transpDriveViewerMeta')?.replaceChildren();
}

function limparEstadoModalAuditoria(): void {
  state.auditoriaRevisao++;
  state.auditoriaDossie = null;
  limparVisualizador();
  for (const elementoId of ['transpAudDossieResumo', 'transpAudAnexosList', 'transpAudCarteiraPreview']) {
    document.getElementById(elementoId)?.replaceChildren();
  }
  for (const campoId of ['transpAudMotivoRevelacao', 'transpAudInscricaoId', 'transpAudParecer', 'transpAudObsInternas']) {
    const campo = document.getElementById(campoId) as HTMLInputElement | HTMLTextAreaElement | null;
    if (campo) campo.value = '';
  }
}

function openModal(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (id === 'modalTranspAuditoriaDetalhe') {
    bindOnce(el, 'close', limparEstadoModalAuditoria);
  }
  openDialogModal(el);
  (window as any).OlymposRbac?.aplicarAtributosPermissaoDom?.(el);
}

function closeModal(id: string): void {
  if (id === 'modalTranspAuditoriaDetalhe') {
    limparEstadoModalAuditoria();
  }
  const el = document.getElementById(id);
  if (el) closeDialogModal(el);
}

function fmtDataBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
}

function lerCacheLocalTransporte(): CacheLocalTransporte | null {
  try {
    const raw = localStorage.getItem(CACHE_LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheLocalTransporte>;
    if (!parsed || !parsed.salvoEm || !Array.isArray(parsed.rotas) || !Array.isArray(parsed.paradas)) {
      return null;
    }
    return {
      salvoEm: String(parsed.salvoEm),
      stats: parsed.stats || null,
      semestres: Array.isArray(parsed.semestres) ? parsed.semestres : [],
      rotas: parsed.rotas,
      frota: Array.isArray(parsed.frota) ? parsed.frota : [],
      paradas: parsed.paradas,
    };
  } catch {
    return null;
  }
}

function salvarCacheLocalTransporte(): void {
  try {
    const snap: CacheLocalTransporte = {
      salvoEm: new Date().toISOString(),
      stats: state.stats,
      semestres: state.semestres,
      rotas: state.rotas,
      frota: state.frota,
      paradas: state.paradas,
    };
    localStorage.setItem(CACHE_LOCAL_KEY, JSON.stringify(snap));
    state.cacheSalvoEm = snap.salvoEm;
  } catch {
    // ignore quota errors
  }
}

function formatarDataHoraCopiaBr(iso: string | null): string {
  if (!iso) return 'data indisponível';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'data indisponível';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function atualizarContadorAba(
  id: string,
  count: number,
  status: RecursoStatus = 'ok',
  ocultarQuandoZero = false,
): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (status === 'loading' || status === 'error') {
    el.textContent = '…';
    el.classList.add('hidden');
    return;
  }
  if (ocultarQuandoZero && count <= 0) {
    el.textContent = '0';
    el.classList.add('hidden');
    return;
  }
  el.textContent = String(count);
  el.classList.remove('hidden');
}

function atualizarKpis(): void {
  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  const copiaLabel = () => `Cópia local de ${formatarDataHoraCopiaBr(state.cacheSalvoEm)}`;

  const stSem = state.statusRecursos.semestres;
  const stStats = state.statusRecursos.stats;
  if (stSem === 'loading' && stStats === 'loading') {
    setText('transpKpiSemestreAtual', '…');
    setText('transpKpiSemestreSub', 'Consultando semestre…');
  } else if (stSem === 'error' && stStats === 'error') {
    setText('transpKpiSemestreAtual', '—');
    setText('transpKpiSemestreSub', 'Falha ao consultar');
  } else {
    const semAtual =
      state.stats?.semestre_atual || state.semestres.find((s) => s.status === 'ATUAL') || null;
    setText('transpKpiSemestreAtual', semAtual ? semAtual.label : 'Não definido');
    setText(
      'transpKpiSemestreSub',
      stSem === 'cache'
        ? copiaLabel()
        : semAtual
          ? `Código ${semAtual.codigo} • ${semAtual.status}`
          : 'Cadastre um semestre na aba Semestres',
    );
  }

  const stRotas = state.statusRecursos.rotas;
  if (stRotas === 'loading') {
    setText('transpKpiRotasAtivas', '…');
    setText('transpKpiRotasSub', 'Consultando rotas…');
  } else if (stRotas === 'error') {
    setText('transpKpiRotasAtivas', '—');
    setText('transpKpiRotasSub', 'Falha ao consultar');
  } else {
    const rotasAtivas =
      stStats === 'ok' && state.stats?.rotas_ativas !== undefined
        ? state.stats.rotas_ativas
        : state.rotas.filter((r) => r.ativa).length;
    setText('transpKpiRotasAtivas', String(rotasAtivas));
    setText(
      'transpKpiRotasSub',
      stRotas === 'cache'
        ? copiaLabel()
        : state.rotas.length === 0
          ? 'Nenhuma rota cadastrada'
          : `${state.rotas.length} rota(s) no catálogo`,
    );
  }

  const stFrota = state.statusRecursos.frota;
  if (stFrota === 'loading') {
    setText('transpKpiVeiculosAtivos', '…');
    setText('transpKpiVeiculosSub', 'Consultando frota…');
  } else if (stFrota === 'error') {
    setText('transpKpiVeiculosAtivos', '—');
    setText('transpKpiVeiculosSub', 'Falha ao consultar');
  } else {
    const veiculosAtivos =
      stStats === 'ok' && state.stats?.veiculos_ativos !== undefined
        ? state.stats.veiculos_ativos
        : state.frota.filter((v) => v.status_veiculo === 'ATIVO').length;
    setText('transpKpiVeiculosAtivos', String(veiculosAtivos));
    setText(
      'transpKpiVeiculosSub',
      stFrota === 'cache'
        ? copiaLabel()
        : state.frota.length === 0
          ? 'Nenhum veículo cadastrado'
          : `${state.frota.length} veículo(s) na frota`,
    );
  }

  const stParadas = state.statusRecursos.paradas;
  if (stParadas === 'loading') {
    setText('transpKpiParadasAtivas', '…');
    setText('transpKpiParadasSub', 'Consultando paradas…');
  } else if (stParadas === 'error') {
    setText('transpKpiParadasAtivas', '—');
    setText('transpKpiParadasSub', 'Falha ao consultar');
  } else {
    const paradasAtivas =
      stStats === 'ok' && state.stats?.paradas_ativas !== undefined
        ? state.stats.paradas_ativas
        : state.paradas.filter((p) => p.ativa).length;
    setText('transpKpiParadasAtivas', String(paradasAtivas));
    setText(
      'transpKpiParadasSub',
      stParadas === 'cache'
        ? copiaLabel()
        : state.paradas.length === 0
          ? 'Nenhuma parada cadastrada'
          : `${state.paradas.length} parada(s) mapeada(s)`,
    );
  }

  setText('transpOverviewInscricoesAtivas', stStats === 'ok' || stStats === 'cache' ? String(state.stats?.inscricoes_ativas ?? '—') : '—');
  setText('transpOverviewAnexosConfirmados', stStats === 'ok' || stStats === 'cache' ? String(state.stats?.anexos_confirmados ?? '—') : '—');
  atualizarContadorAba('transpBadgeRotas', state.rotas.length, stRotas);
  atualizarContadorAba('transpBadgeParadas', state.paradas.length, stParadas);
}

function popularSelectsRotas(): void {
  const optionsHtml =
    '<option value="">Sem rota vinculada</option>' +
    state.rotas
      .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.codigo)} — ${escapeHtml(r.nome)}</option>`)
      .join('');

  ['transpVeiculoRotaId', 'transpParadaRotaId', 'transpAudRotaId', 'transpMuralRotaId'].forEach((id) => {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = optionsHtml;
      if (prev) sel.value = prev;
    }
  });
}

function renderTabelaSemestres(): void {
  const tbody = document.getElementById('transpSemestresTbody');
  if (!tbody) return;
  if (state.statusRecursos.semestres === 'loading') {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:1.25rem;">Consultando semestres…</td></tr>';
    return;
  }
  if (state.statusRecursos.semestres === 'error') {
    mostrarErroTabela(tbody, 6, {}, recarregar);
    return;
  }

  const canManage = temPerm('transporte.gerir_semestres');
  const rows = ordenarSemestres(state.semestres);

  if (rows.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" style="text-align:center; padding:1.25rem;">Nenhum semestre cadastrado ainda.</td></tr>';
  } else {
    tbody.innerHTML = rows
      .map((s) => {
        const badgeCls =
          s.status === 'ATUAL' ? 'success' : s.status === 'PASSADO' ? 'info' : 'warning';
        return `
        <tr>
          <td><span class="transp-code-pill">${escapeHtml(s.codigo)}</span></td>
          <td><strong>${escapeHtml(s.label)}</strong></td>
          <td>${escapeHtml(String(s.ano))} • ${escapeHtml(String(s.periodo))}º Sem.</td>
          <td>${escapeHtml(fmtDataBr(s.data_inicio))} a ${escapeHtml(fmtDataBr(s.data_fim))}</td>
          <td><span class="status-badge ${badgeCls}">${escapeHtml(s.status)}</span></td>
          <td>
            <div class="transp-header-actions">
              ${
                canManage
                  ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-edit-sem" data-id="${escapeHtml(s.id)}">Editar</button>`
                  : '<span class="transp-submeta">Somente leitura</span>'
              }
              ${
                canManage && s.status !== 'ATUAL'
                  ? `<button type="button" class="btn btn-primary btn-sm transp-btn-ativar-sem" data-id="${escapeHtml(s.id)}">Definir Atual</button>`
                  : ''
              }
              ${
                canManage && s.status !== 'ARQUIVADO'
                  ? `<button type="button" class="btn btn-ghost btn-sm transp-btn-arquivar-sem" data-id="${escapeHtml(s.id)}">Arquivar</button>`
                  : ''
              }
            </div>
          </td>
        </tr>`;
      })
      .join('');
  }
  enhanceTable(document.getElementById('transpSemestresTable') as HTMLTableElement | null);
}

function renderTabelaRotasEFrota(): void {
  const q = ((document.getElementById('transpSearchRotasFrota') as HTMLInputElement | null)?.value || '')
    .trim()
    .toLowerCase();
  const canOperate = temPerm('transporte.operar');
  const rotaById = new Map(state.rotas.map((r) => [r.id, r]));

  const rotasTbody = document.getElementById('transpRotasTbody');
  if (rotasTbody) {
    if (state.statusRecursos.rotas === 'loading') {
      rotasTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:1.25rem;">Consultando rotas…</td></tr>';
    } else if (state.statusRecursos.rotas === 'error') {
      mostrarErroTabela(rotasTbody, 6, {}, recarregar);
    } else {
      const rows = state.rotas.filter((r) => {
        if (!q) return true;
        const hay = [r.codigo, r.nome, r.origem, r.destino].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      });
      if (rows.length === 0) {
        rotasTbody.innerHTML = q
          ? '<tr><td colspan="6" style="text-align:center; padding:1.25rem;">Nenhuma rota corresponde à busca.</td></tr>'
          : '<tr><td colspan="6" style="text-align:center; padding:1.25rem;">Nenhuma rota cadastrada.</td></tr>';
      } else {
        rotasTbody.innerHTML = rows
          .map((r) => `
          <tr>
            <td><span class="transp-code-pill">${escapeHtml(r.codigo)}</span></td>
            <td>
              <strong>${escapeHtml(r.nome)}</strong>
              <div class="transp-submeta">${escapeHtml(r.origem || 'Origem n/d')} → ${escapeHtml(r.destino || 'Destino n/d')}</div>
            </td>
            <td>${escapeHtml(formatarTurnosLabel(r.turnos))}</td>
            <td>${escapeHtml(String(r.capacidade_estimada))} vagas</td>
            <td><span class="status-badge ${r.ativa ? 'success' : 'warning'}">${r.ativa ? 'Ativa' : 'Inativa'}</span></td>
            <td>
              <div class="transp-header-actions">
                ${
                  canOperate
                    ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-edit-rota" data-id="${escapeHtml(r.id)}">Editar</button>`
                    : ''
                }
                ${
                  r.ativa && temPerm('transporte.ver')
                    ? `<button type="button" class="btn btn-ghost btn-sm transp-btn-revisar-rota" data-id="${escapeHtml(r.id)}">Revisar itinerário</button>`
                    : !canOperate
                      ? '<span class="transp-submeta">—</span>'
                      : ''
                }
              </div>
            </td>
          </tr>`)
          .join('');
      }
      enhanceTable(document.getElementById('transpRotasTable') as HTMLTableElement | null);
    }
  }

  const frotaTbody = document.getElementById('transpFrotaTbody');
  if (frotaTbody) {
    if (state.statusRecursos.frota === 'loading') {
      frotaTbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Consultando frota…</td></tr>';
    } else if (state.statusRecursos.frota === 'error') {
      mostrarErroTabela(frotaTbody, 5, {}, recarregar);
    } else {
      const rows = state.frota.filter((v) => {
        if (!q) return true;
        const rNome = v.rota_id ? rotaById.get(v.rota_id)?.nome || '' : '';
        const hay = [v.placa, v.apelido, v.modelo, rNome].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      });
      if (rows.length === 0) {
        frotaTbody.innerHTML = q
          ? '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Nenhum veículo corresponde à busca.</td></tr>'
          : '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Nenhum veículo cadastrado.</td></tr>';
      } else {
        frotaTbody.innerHTML = rows
          .map((v) => {
            const rota = v.rota_id ? rotaById.get(v.rota_id) : undefined;
            const badgeCls =
              v.status_veiculo === 'ATIVO'
                ? 'success'
                : v.status_veiculo === 'RESERVA'
                  ? 'info'
                  : v.status_veiculo === 'MANUTENCAO'
                    ? 'warning'
                    : 'danger';
            return `
            <tr>
              <td><span class="transp-code-pill">${escapeHtml(v.placa)}</span></td>
              <td>
                <strong>${escapeHtml(v.apelido || v.modelo || 'Veículo')}</strong>
                <div class="transp-submeta">${escapeHtml(v.modelo || '')} • ${escapeHtml(String(v.capacidade))} lugares</div>
              </td>
              <td>${rota ? escapeHtml(rota.nome) : '<span class="transp-submeta">Sem vínculo</span>'}</td>
              <td><span class="status-badge ${badgeCls}">${escapeHtml(v.status_veiculo)}</span></td>
              <td>
                ${
                  canOperate
                    ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-edit-veiculo" data-id="${escapeHtml(v.id)}">Editar</button>`
                    : '<span class="transp-submeta">—</span>'
                }
              </td>
            </tr>`;
          })
          .join('');
      }
      enhanceTable(document.getElementById('transpFrotaTable') as HTMLTableElement | null);
    }
  }
}

function renderTabelaParadas(): void {
  const tbody = document.getElementById('transpParadasTbody');
  if (!tbody) return;
  if (state.statusRecursos.paradas === 'loading') {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Consultando paradas…</td></tr>';
    return;
  }
  if (state.statusRecursos.paradas === 'error') {
    mostrarErroTabela(tbody, 5, {}, recarregar);
    return;
  }
  const canOperate = temPerm('transporte.operar');
  const rotaById = new Map(state.rotas.map((r) => [r.id, r]));

  if (state.paradas.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Nenhuma parada georreferenciada.</td></tr>';
  } else {
    tbody.innerHTML = state.paradas
      .map((p) => {
        const rota = p.rota_id ? rotaById.get(p.rota_id) : undefined;
        return `
        <tr>
          <td><span class="transp-code-pill">#${escapeHtml(String(p.ordem_rota ?? 0))}</span></td>
          <td>
            <strong>${escapeHtml(p.nome)}</strong>
            <div class="transp-submeta">${escapeHtml(p.bairro || p.referencia || '—')}</div>
          </td>
          <td>${rota ? escapeHtml(rota.nome) : '<span class="transp-submeta">Geral</span>'}</td>
          <td>
            <button
              type="button"
              class="btn btn-ghost btn-sm transp-btn-focus-parada"
              data-lat="${escapeHtml(String(p.latitude))}"
              data-lng="${escapeHtml(String(p.longitude))}"
            >
              ${escapeHtml(Number(p.latitude).toFixed(5))}, ${escapeHtml(Number(p.longitude).toFixed(5))}
            </button>
          </td>
          <td>
            ${
              canOperate
                ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-edit-parada" data-id="${escapeHtml(p.id)}">Editar</button>`
                : '<span class="transp-submeta">—</span>'
            }
          </td>
        </tr>`;
      })
      .join('');
  }
  enhanceTable(document.getElementById('transpParadasTable') as HTMLTableElement | null);
  if (state.mapaPronto) {
    renderizarMarcadoresParadas(state.paradas, state.rotas);
  }
}

function renderAll(): void {
  atualizarKpis();
  popularSelectsRotas();
  renderTabelaSemestres();
  renderTabelaRotasEFrota();
  renderTabelaParadas();
}

async function verificarPastaDrive(): Promise<void> {
  const statusBox = document.getElementById('transpDriveStatusBox');
  const statusWrap = document.getElementById('transpDriveStatusWrap');
  const linkEl = document.getElementById('linkTranspAbrirPastaDrive') as HTMLAnchorElement | null;
  const setDriveState = (cls: 'is-loading' | 'is-ok' | 'is-warn') => {
    if (!statusWrap) return;
    statusWrap.classList.remove('is-loading', 'is-ok', 'is-warn');
    statusWrap.classList.add(cls);
  };
  setDriveState('is-loading');
  if (statusBox) statusBox.textContent = 'Consultando conexão com o Google Drive...';
  try {
    const res = await obterStatusPastaDriveTransporte();
    if (res.configured && res.folderId) {
      setDriveState('is-ok');
      if (statusBox) {
        statusBox.textContent = `Pasta conectada: ${res.folderName} (${res.subpastasCount ?? 0} subpasta(s) de semestre).`;
      }
      if (linkEl && res.folderUrl) {
        const safe = sanitizeHref(res.folderUrl, '');
        if (safe) {
          linkEl.href = safe;
          linkEl.classList.remove('hidden');
        }
      }
    } else {
      setDriveState('is-warn');
      if (statusBox) {
        statusBox.textContent =
          res.mensagem ||
          'Pasta dedicada ainda não configurada para o Transporte Escolar.';
      }
      linkEl?.classList.add('hidden');
    }
  } catch (err: any) {
    setDriveState('is-warn');
    if (statusBox) {
      statusBox.textContent = err?.message || 'Não foi possível consultar a pasta no Google Drive agora.';
    }
    linkEl?.classList.add('hidden');
  }
}

async function garantirMapaQuandoAbaVisivel(): Promise<void> {
  if (state.tab !== 'paradas') return;
  if (!state.mapaPronto) {
    state.mapaPronto = await inicializarMapaParadas('transpMapaParadas', (lat, lng) => {
      const live = document.getElementById('transpCoordLiveDisplay');
      if (live) live.textContent = `Lat: ${lat.toFixed(6)} | Lng: ${lng.toFixed(6)}`;
      const modal = document.getElementById('modalTranspParada');
      if (modal && !modal.classList.contains('hidden')) {
        const latIn = document.getElementById('transpParadaLat') as HTMLInputElement | null;
        const lngIn = document.getElementById('transpParadaLng') as HTMLInputElement | null;
        if (latIn) latIn.value = lat.toFixed(6);
        if (lngIn) lngIn.value = lng.toFixed(6);
        showToast('Coordenadas da parada capturadas do mapa!');
      }
    });
  }
  if (state.mapaPronto) {
    renderizarMarcadoresParadas(state.paradas, state.rotas);
    invalidarMapaParadas();
  }
}

function switchTab(tab: TranspTab, historyMode: 'push' | 'replace' | 'none' = 'push'): void {
  const resAuth = resolverAbaTransporteAutorizada(tab);
  const effectiveTab: TranspTab = resAuth.autorizado ? resAuth.tab : 'painel';
  state.tab = effectiveTab;
  if (!resAuth.aguardandoRbac) {
    atualizarUrlAbaTransporte(effectiveTab, resAuth.autorizado ? historyMode : 'replace');
  }
  tab = effectiveTab;
  document.getElementById('page-transporte')?.setAttribute('data-sec', tab);
  let activeBtn: HTMLButtonElement | null = null;
  document.querySelectorAll<HTMLButtonElement>('[data-transp-tab]').forEach((btn) => {
    const active = btn.dataset.transpTab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) activeBtn = btn;
  });
  if (activeBtn && typeof (activeBtn as HTMLButtonElement).scrollIntoView === 'function') {
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    (activeBtn as HTMLButtonElement).scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      behavior: reduceMotion ? 'auto' : 'smooth'
    });
  }
  document.getElementById('transpTabPainel')?.classList.toggle('hidden', tab !== 'painel');
  document.getElementById('transpTabSemestres')?.classList.toggle('hidden', tab !== 'semestres');
  document.getElementById('transpTabRotasFrota')?.classList.toggle('hidden', tab !== 'rotas');
  document.getElementById('transpTabParadas')?.classList.toggle('hidden', tab !== 'paradas');
  document.getElementById('transpTabAuditoria')?.classList.toggle('hidden', tab !== 'auditoria');
  document.getElementById('transpTabMural')?.classList.toggle('hidden', tab !== 'mural');
  document.getElementById('transpTabTemplates')?.classList.toggle('hidden', tab !== 'templates');
  document.getElementById('transpTabLgpdMigracao')?.classList.toggle('hidden', tab !== 'lgpd');

  if (tab === 'paradas') {
    void garantirMapaQuandoAbaVisivel();
  } else if (tab === 'auditoria') {
    void carregarFilaAuditoria();
    void carregarTemplatesMensagens(false);
  } else if (tab === 'mural') {
    void carregarMuralStaff();
  } else if (tab === 'templates') {
    void carregarTemplatesMensagens(true);
  } else if (tab === 'lgpd') {
    void carregarLgpdTitulares();
    void carregarLotesMigracaoMaestro();
  }
}

function abrirModalSemestre(sem?: TransporteSemestre): void {
  const form = document.getElementById('formTranspSemestre') as HTMLFormElement | null;
  if (form) form.reset();
  const titleEl = document.getElementById('modalTranspSemestreTitle');
  if (titleEl) titleEl.textContent = sem ? 'Editar Semestre Letivo' : 'Cadastrar Semestre Letivo';

  (document.getElementById('transpSemestreId') as HTMLInputElement).value = sem?.id || '';
  (document.getElementById('transpSemestreAno') as HTMLInputElement).value = String(
    sem?.ano || new Date().getFullYear()
  );
  (document.getElementById('transpSemestrePeriodo') as HTMLSelectElement).value = String(sem?.periodo || 1);
  (document.getElementById('transpSemestreStatus') as HTMLSelectElement).value = sem?.status || 'ATUAL';
  (document.getElementById('transpSemestreCodigo') as HTMLInputElement).value =
    sem?.codigo || `${new Date().getFullYear()}_1`;
  (document.getElementById('transpSemestreLabel') as HTMLInputElement).value =
    sem?.label || `${new Date().getFullYear()}.1`;
  (document.getElementById('transpSemestreInicio') as HTMLInputElement).value = sem?.data_inicio || '';
  (document.getElementById('transpSemestreFim') as HTMLInputElement).value = sem?.data_fim || '';
  (document.getElementById('transpSemestreObs') as HTMLTextAreaElement).value = sem?.observacoes || '';
  openModal('modalTranspSemestre');
}

function abrirModalRota(rota?: TransporteRota): void {
  const form = document.getElementById('formTranspRota') as HTMLFormElement | null;
  if (form) form.reset();
  const titleEl = document.getElementById('modalTranspRotaTitle');
  if (titleEl) titleEl.textContent = rota ? 'Editar Rota de Transporte' : 'Cadastrar Rota de Transporte';

  (document.getElementById('transpRotaId') as HTMLInputElement).value = rota?.id || '';
  (document.getElementById('transpRotaCodigo') as HTMLInputElement).value = rota?.codigo || '';
  (document.getElementById('transpRotaNome') as HTMLInputElement).value = rota?.nome || '';
  (document.getElementById('transpRotaOrigem') as HTMLInputElement).value = rota?.origem || '';
  (document.getElementById('transpRotaDestino') as HTMLInputElement).value = rota?.destino || '';
  (document.getElementById('transpRotaCapacidade') as HTMLInputElement).value = String(
    rota?.capacidade_estimada || 44
  );
  (document.getElementById('transpRotaAtiva') as HTMLSelectElement).value =
    rota?.ativa === false ? 'false' : 'true';
  (document.getElementById('transpRotaObs') as HTMLTextAreaElement).value = rota?.observacoes || '';

  const turnosSet = new Set((rota?.turnos || []).map((t) => String(t).toUpperCase()));
  document.querySelectorAll<HTMLInputElement>('input[name="transpRotaTurnos"]').forEach((cb) => {
    cb.checked = turnosSet.has(cb.value.toUpperCase());
  });
  openModal('modalTranspRota');
}

function abrirModalVeiculo(veic?: TransporteVeiculo): void {
  const form = document.getElementById('formTranspVeiculo') as HTMLFormElement | null;
  if (form) form.reset();
  popularSelectsRotas();
  const titleEl = document.getElementById('modalTranspVeiculoTitle');
  if (titleEl) titleEl.textContent = veic ? 'Editar Veículo da Frota' : 'Cadastrar Veículo da Frota';

  (document.getElementById('transpVeiculoId') as HTMLInputElement).value = veic?.id || '';
  (document.getElementById('transpVeiculoPlaca') as HTMLInputElement).value = veic?.placa || '';
  (document.getElementById('transpVeiculoCapacidade') as HTMLInputElement).value = String(
    veic?.capacidade || 44
  );
  (document.getElementById('transpVeiculoStatus') as HTMLSelectElement).value =
    veic?.status_veiculo || 'ATIVO';
  (document.getElementById('transpVeiculoApelido') as HTMLInputElement).value = veic?.apelido || '';
  (document.getElementById('transpVeiculoModelo') as HTMLInputElement).value = veic?.modelo || '';
  (document.getElementById('transpVeiculoRotaId') as HTMLSelectElement).value = veic?.rota_id || '';
  openModal('modalTranspVeiculo');
}

function abrirModalParada(parada?: TransporteParada): void {
  const form = document.getElementById('formTranspParada') as HTMLFormElement | null;
  if (form) form.reset();
  popularSelectsRotas();
  const titleEl = document.getElementById('modalTranspParadaTitle');
  if (titleEl) titleEl.textContent = parada ? 'Editar Parada Georreferenciada' : 'Cadastrar Parada Georreferenciada';

  (document.getElementById('transpParadaId') as HTMLInputElement).value = parada?.id || '';
  (document.getElementById('transpParadaNome') as HTMLInputElement).value = parada?.nome || '';
  (document.getElementById('transpParadaBairro') as HTMLInputElement).value = parada?.bairro || '';
  (document.getElementById('transpParadaRotaId') as HTMLSelectElement).value = parada?.rota_id || '';
  (document.getElementById('transpParadaOrdem') as HTMLInputElement).value = String(
    parada?.ordem_rota ?? 1
  );
  (document.getElementById('transpParadaAtiva') as HTMLSelectElement).value =
    parada?.ativa === false ? 'false' : 'true';
  (document.getElementById('transpParadaLat') as HTMLInputElement).value = String(
    parada?.latitude ?? -5.634
  );
  (document.getElementById('transpParadaLng') as HTMLInputElement).value = String(
    parada?.longitude ?? -35.428
  );
  (document.getElementById('transpParadaRef') as HTMLInputElement).value = parada?.referencia || '';
  openModal('modalTranspParada');
}

async function salvarSemestreSubmit(evt: Event): Promise<void> {
  evt.preventDefault();
  if (!temPerm('transporte.gerir_semestres')) {
    showToast('Sem permissão para gerir semestres.', true);
    return;
  }

  const id = (document.getElementById('transpSemestreId') as HTMLInputElement).value.trim();
  const ano = Number((document.getElementById('transpSemestreAno') as HTMLInputElement).value);
  const periodo = Number((document.getElementById('transpSemestrePeriodo') as HTMLSelectElement).value) as 1 | 2;
  const status = (document.getElementById('transpSemestreStatus') as HTMLSelectElement).value as SemestreStatus;
  const codigoRaw = (document.getElementById('transpSemestreCodigo') as HTMLInputElement).value;
  const codigo = normalizarCodigoSemestre(codigoRaw) || `${ano}_${periodo}`;
  const label = (document.getElementById('transpSemestreLabel') as HTMLInputElement).value.trim() || `${ano}.${periodo}`;
  const data_inicio = (document.getElementById('transpSemestreInicio') as HTMLInputElement).value || null;
  const data_fim = (document.getElementById('transpSemestreFim') as HTMLInputElement).value || null;
  const observacoes = (document.getElementById('transpSemestreObs') as HTMLTextAreaElement).value.trim() || null;

  try {
    const sb = getSb();
    const { error } = await sb.rpc('rpc_transporte_salvar_semestre', {
      p_payload: {
        id: id || null,
        ano,
        periodo,
        status,
        codigo,
        label,
        data_inicio,
        data_fim,
        observacoes
      }
    });
    if (error) throw error;
    closeModal('modalTranspSemestre');
    showToast(`Semestre ${label} salvo com sucesso!`);
    await recarregar();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao salvar semestre.', true);
  }
}

async function salvarRotaSubmit(evt: Event): Promise<void> {
  evt.preventDefault();
  if (!temPerm('transporte.operar')) {
    showToast('Sem permissão para operar rotas.', true);
    return;
  }

  const id = (document.getElementById('transpRotaId') as HTMLInputElement).value.trim();
  const codigo = (document.getElementById('transpRotaCodigo') as HTMLInputElement).value.trim().toUpperCase();
  const nome = (document.getElementById('transpRotaNome') as HTMLInputElement).value.trim();
  const origem = (document.getElementById('transpRotaOrigem') as HTMLInputElement).value.trim() || null;
  const destino = (document.getElementById('transpRotaDestino') as HTMLInputElement).value.trim() || null;
  const capacidade_estimada = Math.max(
    1,
    Number((document.getElementById('transpRotaCapacidade') as HTMLInputElement).value) || 44
  );
  const ativa = (document.getElementById('transpRotaAtiva') as HTMLSelectElement).value === 'true';
  const observacoes = (document.getElementById('transpRotaObs') as HTMLTextAreaElement).value.trim() || null;
  const turnos = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[name="transpRotaTurnos"]:checked')
  ).map((cb) => cb.value);

  try {
    const sb = getSb();
    const payload = { codigo, nome, origem, destino, capacidade_estimada, ativa, turnos, observacoes };
    const res = id
      ? await sb.from('transporte_rotas').update(payload).eq('id', id)
      : await sb.from('transporte_rotas').insert(payload);
    if (res.error) throw res.error;
    closeModal('modalTranspRota');
    showToast(`Rota ${nome} salva com sucesso!`);
    await recarregar();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao salvar rota.', true);
  }
}

async function salvarVeiculoSubmit(evt: Event): Promise<void> {
  evt.preventDefault();
  if (!temPerm('transporte.operar')) {
    showToast('Sem permissão para operar frota.', true);
    return;
  }

  const id = (document.getElementById('transpVeiculoId') as HTMLInputElement).value.trim();
  const placa = normalizarPlacaVeiculo(
    (document.getElementById('transpVeiculoPlaca') as HTMLInputElement).value
  );
  if (!validarPlacaVeiculo(placa)) {
    showToast('Informe uma placa válida (formato antigo ABC1234 ou Mercosul ABC1D23).', true);
    return;
  }

  const capacidade = Math.max(
    1,
    Number((document.getElementById('transpVeiculoCapacidade') as HTMLInputElement).value) || 44
  );
  const status_veiculo = (document.getElementById('transpVeiculoStatus') as HTMLSelectElement)
    .value as VeiculoStatus;
  const apelido = (document.getElementById('transpVeiculoApelido') as HTMLInputElement).value.trim() || null;
  const modelo = (document.getElementById('transpVeiculoModelo') as HTMLInputElement).value.trim() || null;
  const rota_id = (document.getElementById('transpVeiculoRotaId') as HTMLSelectElement).value || null;

  try {
    const sb = getSb();
    const payload = { placa, capacidade, status_veiculo, apelido, modelo, rota_id };
    const res = id
      ? await sb.from('transporte_frota').update(payload).eq('id', id)
      : await sb.from('transporte_frota').insert(payload);
    if (res.error) throw res.error;
    closeModal('modalTranspVeiculo');
    showToast(`Veículo ${placa} salvo com sucesso!`);
    await recarregar();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao salvar veículo.', true);
  }
}

async function salvarParadaSubmit(evt: Event): Promise<void> {
  evt.preventDefault();
  if (!temPerm('transporte.operar')) {
    showToast('Sem permissão para operar paradas.', true);
    return;
  }

  const id = (document.getElementById('transpParadaId') as HTMLInputElement).value.trim();
  const nome = (document.getElementById('transpParadaNome') as HTMLInputElement).value.trim();
  const bairro = (document.getElementById('transpParadaBairro') as HTMLInputElement).value.trim() || null;
  const referencia = (document.getElementById('transpParadaRef') as HTMLInputElement).value.trim() || null;
  const rota_id = (document.getElementById('transpParadaRotaId') as HTMLSelectElement).value || null;
  const ordem_rota = Math.max(
    0,
    Number((document.getElementById('transpParadaOrdem') as HTMLInputElement).value) || 0
  );
  const ativa = (document.getElementById('transpParadaAtiva') as HTMLSelectElement).value === 'true';
  const coordCheck = validarCoordenadasParada(
    (document.getElementById('transpParadaLat') as HTMLInputElement).value,
    (document.getElementById('transpParadaLng') as HTMLInputElement).value
  );
  if (!coordCheck.ok) {
    showToast(coordCheck.erro || 'Coordenadas inválidas.', true);
    return;
  }

  try {
    const sb = getSb();
    const payload = {
      nome,
      bairro,
      referencia,
      rota_id,
      ordem_rota,
      ativa,
      latitude: coordCheck.latitude,
      longitude: coordCheck.longitude
    };
    const res = id
      ? await sb.from('transporte_paradas').update(payload).eq('id', id)
      : await sb.from('transporte_paradas').insert(payload);
    if (res.error) throw res.error;
    closeModal('modalTranspParada');
    showToast(`Parada ${nome} salva com sucesso!`);
    await recarregar();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao salvar parada.', true);
  }
}

function bindEventsOnce(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-gestao]').forEach(btn => {
    btn.onclick = () => {
      const heading = document.getElementById(btn.dataset.gestao || '');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
        heading.scrollIntoView({ block: 'center' });
      }
    };
  });
  bindOnce(window, 'olympos:auth-changed', () => {
    closeModal('modalTranspAuditoriaDetalhe');
    const route = String(window.location.hash || '').replace(/^#/, '').split('?')[0].trim();
    if (route === 'transporte') {
      sincronizarAbaDaUrl();
    }
  });
  bindOnce(window, 'hashchange', () => {
    if (window.location.hash.split('?')[0] !== '#transporte') closeModal('modalTranspAuditoriaDetalhe');
  });
  document.querySelectorAll<HTMLButtonElement>('[data-transp-tab]').forEach((btn) => {
    bindOnce(btn, 'click', () => {
      const target = btn.dataset.transpTab as TranspTab | undefined;
      if (target) switchTab(target);
    });
  });

  const tablistEl = document.querySelector<HTMLElement>('.transp-tabs-group[role="tablist"]');
  bindOnce(tablistEl, 'keydown', (evt: Event) => {
    const kev = evt as KeyboardEvent;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(kev.key)) return;
    const visiveis = Array.from(
      tablistEl?.querySelectorAll<HTMLButtonElement>('[data-transp-tab]') || []
    ).filter((b) => !b.classList.contains('hidden') && !b.hasAttribute('hidden') && b.offsetParent !== null);
    if (visiveis.length === 0) return;
    const idxAtual = visiveis.indexOf(document.activeElement as HTMLButtonElement);
    if (idxAtual === -1) return;
    kev.preventDefault();
    let proxIdx = idxAtual;
    if (kev.key === 'ArrowRight') proxIdx = (idxAtual + 1) % visiveis.length;
    else if (kev.key === 'ArrowLeft') proxIdx = (idxAtual - 1 + visiveis.length) % visiveis.length;
    else if (kev.key === 'Home') proxIdx = 0;
    else if (kev.key === 'End') proxIdx = visiveis.length - 1;
    const alvo = visiveis[proxIdx];
    alvo.focus();
    const targetTab = alvo.dataset.transpTab as TranspTab | undefined;
    if (targetTab) switchTab(targetTab);
  });

  document.querySelectorAll<HTMLElement>('[data-transp-close]').forEach((btn) => {
    bindOnce(btn, 'click', () => {
      const id = btn.getAttribute('data-transp-close');
      if (id) closeModal(id);
    });
  });

  bindOnce(document.getElementById('btnTranspRecarregar'), 'click', () => void recarregar());
  bindOnce(document.getElementById('btnTranspTestarDrive'), 'click', () => void verificarPastaDrive());
  bindOnce(document.getElementById('btnTranspNovoSemestre'), 'click', () => abrirModalSemestre());
  bindOnce(document.getElementById('btnTranspNovaRota'), 'click', () => abrirModalRota());
  bindOnce(document.getElementById('btnTranspNovoVeiculo'), 'click', () => abrirModalVeiculo());
  bindOnce(document.getElementById('btnTranspNovaParada'), 'click', () => abrirModalParada());
  bindOnce(document.getElementById('btnTranspRevisarItinerarioRotas'), 'click', () => void abrirRoteirizacaoF17());
  bindOnce(document.getElementById('btnTranspRevisarItinerarioParadas'), 'click', () => void abrirRoteirizacaoF17());
  bindOnce(document.getElementById('btnTranspContasCampo'), 'click', () => void abrirModalContasCampo());
  bindOnce(document.getElementById('btnTranspContasBuscar'), 'click', () => void carregarContasCampo());
  bindOnce(document.getElementById('formTranspNovoFiscal'), 'submit', (e) => void salvarContaFiscalSubmit(e));
  bindOnce(document.getElementById('btnTranspInspecoesHist'), 'click', () => void abrirModalInspecoesFiscais());
  bindOnce(document.getElementById('btnTranspInspBuscar'), 'click', () => void carregarInspecoesFiscais());
  bindOnce(document.getElementById('transpInspResultadoFilter'), 'change', () => void carregarInspecoesFiscais());
  bindOnce(document.getElementById('transpContasBuscaInput'), 'keydown', (e: Event) => {
    if ((e as KeyboardEvent).key === 'Enter') {
      e.preventDefault();
      void carregarContasCampo();
    }
  });
  bindOnce(document.getElementById('transpSearchRotasFrota'), 'input', () => renderTabelaRotasEFrota());
  bindOnce(document.getElementById('formTranspFiltroAuditoria'), 'submit', (e) => {
    e.preventDefault();
    void carregarFilaAuditoria();
  });
  bindOnce(document.getElementById('transpAuditoriaStatusFilter'), 'change', () => void carregarFilaAuditoria());
  document.querySelectorAll<HTMLButtonElement>('[data-aud-decisao]').forEach((btn) => {
    bindOnce(btn, 'click', () => {
      const dec = btn.dataset.audDecisao;
      if (dec) void decidirAuditoria(dec);
    });
  });
  bindOnce(document.getElementById('btnTranspAudPdfCarteira'), 'click', () => void baixarPdfAuditoria('CARTEIRA'));
  bindOnce(document.getElementById('btnTranspAudPdfDeclaracao'), 'click', () => void baixarPdfAuditoria('DECLARACAO'));
  bindOnce(document.getElementById('btnTranspAudAplicarTemplate'), 'click', () => aplicarTemplateNoParecer());

  bindOnce(document.getElementById('btnTranspNovoAvisoMural'), 'click', () => abrirModalMuralAviso());
  bindOnce(document.getElementById('formTranspFiltroMural'), 'submit', (e) => {
    e.preventDefault();
    void carregarMuralStaff();
  });
  bindOnce(document.getElementById('transpMuralStatusFilter'), 'change', () => void carregarMuralStaff());
  bindOnce(document.getElementById('formTranspMuralAviso'), 'submit', (e) => void salvarAvisoMuralSubmit(e));

  bindOnce(document.getElementById('btnTranspNovoTemplate'), 'click', () => abrirModalTemplateMensagem());
  bindOnce(document.getElementById('formTranspTemplateMsg'), 'submit', (e) => void salvarTemplateMensagemSubmit(e));

  bindOnce(document.getElementById('formTranspFiltroLgpd'), 'submit', (e) => {
    e.preventDefault();
    void carregarLgpdTitulares();
  });
  bindOnce(document.getElementById('btnTranspMaestroDryRun'), 'click', () => void simularDryRunMaestro());
  bindOnce(document.getElementById('btnTranspMaestroConferir'), 'click', () => void conferirIdentidadesMaestro());
  bindOnce(document.getElementById('btnTranspMaestroImportar'), 'click', () => void confirmarImportacaoMaestro());
  bindOnce(document.getElementById('transpMaestroSemestre'), 'input', invalidarConfirmacaoMaestro);
  bindOnce(document.getElementById('transpMaestroFileInput'), 'change', () => {
    state.previaMaestro = [];
    document.getElementById('btnTranspMaestroConferir')?.setAttribute('disabled', '');
    invalidarConfirmacaoMaestro();
  });

  bindOnce(document.getElementById('formTranspSemestre'), 'submit', (e) => void salvarSemestreSubmit(e));
  bindOnce(document.getElementById('formTranspRota'), 'submit', (e) => void salvarRotaSubmit(e));
  bindOnce(document.getElementById('formTranspVeiculo'), 'submit', (e) => void salvarVeiculoSubmit(e));
  bindOnce(document.getElementById('formTranspParada'), 'submit', (e) => void salvarParadaSubmit(e));

  const anoIn = document.getElementById('transpSemestreAno') as HTMLInputElement | null;
  const perIn = document.getElementById('transpSemestrePeriodo') as HTMLSelectElement | null;
  const syncSugestaoSemestre = () => {
    const idVal = (document.getElementById('transpSemestreId') as HTMLInputElement | null)?.value;
    if (idVal) return;
    const ano = Number(anoIn?.value) || new Date().getFullYear();
    const per = Number(perIn?.value) || 1;
    const codEl = document.getElementById('transpSemestreCodigo') as HTMLInputElement | null;
    const lblEl = document.getElementById('transpSemestreLabel') as HTMLInputElement | null;
    if (codEl) codEl.value = `${ano}_${per}`;
    if (lblEl) lblEl.value = `${ano}.${per}`;
  };
  bindOnce(anoIn, 'change', syncSugestaoSemestre);
  bindOnce(perIn, 'change', syncSugestaoSemestre);

  const pageEl = document.getElementById('page-transporte');
  bindOnce(pageEl, 'click', (evt: Event) => {
    const target = evt.target as HTMLElement | null;
    if (!target) return;

    const editSem = target.closest<HTMLElement>('.transp-btn-edit-sem');
    if (editSem) {
      const s = state.semestres.find((item) => item.id === editSem.dataset.id);
      if (s) abrirModalSemestre(s);
      return;
    }

    const ativarSem = target.closest<HTMLElement>('.transp-btn-ativar-sem');
    if (ativarSem) {
      const s = state.semestres.find((item) => item.id === ativarSem.dataset.id);
      if (!s) return;
      void (async () => {
        const ok = await confirmarAcao({
          title: 'Definir Semestre Atual',
          message: `Deseja definir "${s.label}" como o semestre ATUAL para o Transporte Escolar? O semestre atual anterior passará para PASSADO.`,
          confirmLabel: 'Definir Atual'
        });
        if (!ok) return;
        try {
          const { error } = await getSb().rpc('rpc_transporte_definir_semestre_atual', { p_semestre_id: s.id });
          if (error) throw error;
          showToast(`Semestre ${s.label} definido como ATUAL.`);
          await recarregar();
        } catch (err: any) {
          showToast(err?.message || 'Falha ao definir semestre atual.', true);
        }
      })();
      return;
    }

    const arqSem = target.closest<HTMLElement>('.transp-btn-arquivar-sem');
    if (arqSem) {
      const s = state.semestres.find((item) => item.id === arqSem.dataset.id);
      if (!s) return;
      void (async () => {
        const ok = await confirmarAcao({
          title: 'Arquivar Semestre',
          message: `Arquivar o semestre "${s.label}"?`,
          confirmLabel: 'Arquivar',
          danger: true
        });
        if (!ok) return;
        try {
          const { error } = await getSb().rpc('rpc_transporte_alterar_status_semestre', {
            p_semestre_id: s.id,
            p_status: 'ARQUIVADO'
          });
          if (error) throw error;
          showToast(`Semestre ${s.label} arquivado.`);
          await recarregar();
        } catch (err: any) {
          showToast(err?.message || 'Falha ao arquivar semestre.', true);
        }
      })();
      return;
    }

    const editRota = target.closest<HTMLElement>('.transp-btn-edit-rota');
    if (editRota) {
      const r = state.rotas.find((item) => item.id === editRota.dataset.id);
      if (r) abrirModalRota(r);
      return;
    }

    const revisarRota = target.closest<HTMLElement>('.transp-btn-revisar-rota');
    if (revisarRota) {
      void abrirRoteirizacaoF17(revisarRota.dataset.id);
      return;
    }

    const editVeic = target.closest<HTMLElement>('.transp-btn-edit-veiculo');
    if (editVeic) {
      const v = state.frota.find((item) => item.id === editVeic.dataset.id);
      if (v) abrirModalVeiculo(v);
      return;
    }

    const editParada = target.closest<HTMLElement>('.transp-btn-edit-parada');
    if (editParada) {
      const p = state.paradas.find((item) => item.id === editParada.dataset.id);
      if (p) abrirModalParada(p);
      return;
    }

    const gotoTrigger = target.closest<HTMLElement>('[data-transp-goto]');
    if (gotoTrigger) {
      const destino = gotoTrigger.dataset.transpGoto as TranspTab | undefined;
      if (destino) {
        switchTab(destino);
        const tabBtn = document.querySelector<HTMLElement>(`[data-transp-tab="${destino}"]`);
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        tabBtn?.scrollIntoView({
          inline: 'nearest',
          block: 'nearest',
          behavior: reduceMotion ? 'auto' : 'smooth'
        });
      }
      return;
    }

    const focusParada = target.closest<HTMLElement>('.transp-btn-focus-parada');
    if (focusParada) {
      const lat = Number(focusParada.dataset.lat);
      const lng = Number(focusParada.dataset.lng);
      centralizarMapaParada(lat, lng);
    }
  });
}

let sequenciaPainel = 0;

async function abrirRoteirizacaoF17(rotaIdInicial?: string): Promise<void> {
  if (!temPerm('transporte.ver')) {
    showToast('Permissão transporte.ver necessária para consultar roteirizações.', true);
    return;
  }
  try {
    const mod = await import('./roteirizacaoAssistidaBridge');
    mod.abrirPainelRoteirizacaoAssistida({
      rotas: state.rotas,
      paradas: state.paradas,
      rotaIdInicial,
      podeOperar: temPerm('transporte.operar'),
      onRecarregarTransporte: async () => {
        await recarregar();
        return { rotas: state.rotas, paradas: state.paradas };
      },
    });
  } catch (err: any) {
    showToast(err?.message || 'Não foi possível abrir o painel de roteirização.', true);
  }
}

export async function recarregar(): Promise<void> {
  const consulta = ++sequenciaPainel;
  if (!temPerm('transporte.ver')) return;

  const badge = document.getElementById('transpViewModeBadge');
  if (badge) badge.textContent = 'Consultando transporte…';
  (window as any).OlymposRbac?.aplicarAtributosPermissaoDom?.(document.getElementById('page-transporte'));

  const cacheLocal = lerCacheLocalTransporte();
  const temConfirmado =
    state.statusRecursos.rotas === 'ok' ||
    state.statusRecursos.paradas === 'ok' ||
    state.statusRecursos.semestres === 'ok';
  if (!temConfirmado) {
    state.statusRecursos = {
      stats: 'loading',
      semestres: 'loading',
      rotas: 'loading',
      frota: 'loading',
      paradas: 'loading',
    };
    renderAll();
  }

  try {
    const sb = getSb();
    const [statsRes, semRes, rotasRes, frotaRes, paradasRes] = await Promise.all([
      sb.rpc('rpc_transporte_dashboard_stats', { p_semestre_id: null }),
      sb.from('transporte_semestres').select('*').order('ano', { ascending: false }),
      sb.from('transporte_rotas').select('*').order('nome', { ascending: true }),
      sb.from('transporte_frota').select('*').order('placa', { ascending: true }),
      sb.from('transporte_paradas').select('*').order('ordem_rota', { ascending: true }).order('id', { ascending: true })
    ]);

    if (consulta !== sequenciaPainel) return;

    const usarCache = (chave: keyof typeof state.statusRecursos, aplicar: (c: CacheLocalTransporte) => void) => {
      if (cacheLocal) {
        state.cacheSalvoEm = cacheLocal.salvoEm;
        aplicar(cacheLocal);
        state.statusRecursos[chave] = 'cache';
      } else {
        state.statusRecursos[chave] = 'error';
      }
    };

    if (!statsRes.error && statsRes.data) {
      state.stats = statsRes.data as TransporteDashboardStats;
      state.statusRecursos.stats = 'ok';
    } else {
      usarCache('stats', (c) => {
        state.stats = c.stats;
      });
    }

    if (!semRes.error && Array.isArray(semRes.data)) {
      state.semestres = semRes.data;
      state.statusRecursos.semestres = 'ok';
    } else {
      usarCache('semestres', (c) => {
        state.semestres = c.semestres;
      });
    }

    if (!rotasRes.error && Array.isArray(rotasRes.data)) {
      state.rotas = rotasRes.data;
      state.statusRecursos.rotas = 'ok';
    } else {
      usarCache('rotas', (c) => {
        state.rotas = c.rotas;
      });
    }

    if (!frotaRes.error && Array.isArray(frotaRes.data)) {
      state.frota = frotaRes.data;
      state.statusRecursos.frota = 'ok';
    } else {
      usarCache('frota', (c) => {
        state.frota = c.frota;
      });
    }

    if (!paradasRes.error && Array.isArray(paradasRes.data)) {
      state.paradas = paradasRes.data;
      state.statusRecursos.paradas = 'ok';
    } else {
      usarCache('paradas', (c) => {
        state.paradas = c.paradas;
      });
    }

    const todosOk =
      state.statusRecursos.semestres === 'ok' &&
      state.statusRecursos.rotas === 'ok' &&
      state.statusRecursos.frota === 'ok' &&
      state.statusRecursos.paradas === 'ok';
    if (todosOk) {
      salvarCacheLocalTransporte();
    }

    const erros = [statsRes, semRes, rotasRes, frotaRes, paradasRes]
      .flatMap((res, i) => (res.error ? [['indicadores', 'semestres', 'rotas', 'frota', 'paradas'][i]] : []));
    const sessao = [statsRes, semRes, rotasRes, frotaRes, paradasRes].some((r) => r.status === 401);
    const restrito = [statsRes, semRes, rotasRes, frotaRes, paradasRes].some(
      (r) => r.status === 403 || r.error?.code === '42501',
    );
    const usouCache = Object.values(state.statusRecursos).includes('cache');
    if (badge) {
      badge.textContent = sessao
        ? 'Sessão expirada. Entre novamente.'
        : erros.length
          ? usouCache
            ? `Falha na consulta (${erros.join(', ')}) · Cópia local de ${formatarDataHoraCopiaBr(state.cacheSalvoEm)}`
            : `${restrito ? 'Acesso restrito · ' : 'Falha na consulta · '}${erros.join(', ')}. Atualize para tentar novamente.`
          : !state.semestres.length
            ? 'Sem semestre cadastrado'
            : temPerm('transporte.operar')
              ? 'Acesso de edição'
              : 'Somente leitura';
    }
  } catch {
    if (consulta !== sequenciaPainel) return;
    if (cacheLocal) {
      state.cacheSalvoEm = cacheLocal.salvoEm;
      state.stats = cacheLocal.stats;
      state.semestres = cacheLocal.semestres;
      state.rotas = cacheLocal.rotas;
      state.frota = cacheLocal.frota;
      state.paradas = cacheLocal.paradas;
      state.statusRecursos = {
        stats: 'cache',
        semestres: 'cache',
        rotas: 'cache',
        frota: 'cache',
        paradas: 'cache',
      };
      if (badge) {
        badge.textContent = `${navigator.onLine ? 'Falha na consulta' : 'Sem conexão'} · Cópia local de ${formatarDataHoraCopiaBr(cacheLocal.salvoEm)}`;
      }
    } else {
      state.statusRecursos = {
        stats: 'error',
        semestres: 'error',
        rotas: 'error',
        frota: 'error',
        paradas: 'error',
      };
      if (badge) {
        badge.textContent = navigator.onLine
          ? 'Transporte indisponível. Atualize para tentar novamente.'
          : 'Sem conexão. Não há cópia local disponível.';
      }
    }
  }

  renderAll();
  void verificarPastaDrive();
  if (state.tab === 'paradas') {
    void garantirMapaQuandoAbaVisivel();
  }
}

function mostrarErroTabela(tbody: HTMLElement, colunas: number, erro: { code?: string; status?: number }, tentar: () => Promise<void>): void {
  const mensagem = erro?.status === 401 ? 'Sessão expirada. Entre novamente.'
    : erro?.code === '42501' || erro?.status === 403 ? 'Seu perfil não pode consultar estes dados.'
    : navigator.onLine ? 'Não foi possível carregar os dados.' : 'Sem conexão. Reconecte-se para consultar os dados.';
  tbody.innerHTML = `<tr><td colspan="${colunas}" role="alert">${mensagem} <button type="button" class="btn btn-secondary btn-sm">Tentar novamente</button></td></tr>`;
  tbody.querySelector('button')?.addEventListener('click', () => void tentar());
}

async function carregarContasCampo(): Promise<void> {
  const tbody = document.getElementById('transpContasTbody');
  if (!tbody) return;
  const busca = (document.getElementById('transpContasBuscaInput') as HTMLInputElement | null)?.value || '';
  tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1rem;">Carregando contas de campo...</td></tr>';

  try {
    const { data, error } = await getSb().rpc('rpc_transporte_listar_contas_campo', { p_busca: busca });
    if (error) throw error;
    const contas: any[] = Array.isArray(data?.contas) ? data.contas : [];
    if (contas.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1rem;">Nenhuma conta localizada.</td></tr>';
      return;
    }

    const podeResetar = temPerm('transporte.operar');
    tbody.innerHTML = contas
      .map(
        (c) => `
      <tr>
        <td>
          <strong>${escapeHtml(c.nome_exibicao)}</strong><br />
          <span class="transp-submeta">${escapeHtml(c.identificador_mascarado)}${c.email ? ` • ${escapeHtml(c.email)}` : ''}</span>
        </td>
        <td>
          <span class="badge badge-info">${escapeHtml(c.papel)}</span><br />
          <span class="transp-submeta">${escapeHtml(c.id_aluno || '—')}</span>
        </td>
        <td>
          <span class="badge ${c.primeiro_acesso ? 'badge-warning' : 'badge-success'}">
            ${c.primeiro_acesso ? 'Primeiro acesso pendente' : 'Senha ativa'}
          </span>
        </td>
        <td>
          ${
            podeResetar
              ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-reset-conta" data-id="${escapeHtml(c.id)}" data-nome="${escapeHtml(c.nome_exibicao)}">Resetar Senha</button>`
              : '<span class="transp-submeta">Somente leitura</span>'
          }
          ${podeResetar && c.primeiro_acesso && c.email
            ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-confirmar-contato" data-id="${escapeHtml(c.id)}">Confirmar contato no atendimento</button>`
            : ''}
        </td>
      </tr>
    `
      )
      .join('');

    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-reset-conta').forEach((btn) => {
      btn.addEventListener('click', () => {
        const contaId = btn.dataset.id || '';
        const nome = btn.dataset.nome || 'Estudante';
        void (async () => {
          const ok = await confirmarAcao({
            title: 'Reset Administrativo de Senha',
            message: `Deseja resetar a senha da conta de "${nome}"? As sessões ativas serão revogadas e será exigido novo Primeiro Acesso.`,
            confirmLabel: 'Resetar Senha',
            danger: true
          });
          if (!ok) return;
          try {
            const { error: errReset } = await getSb().rpc('rpc_transporte_resetar_senha_admin', {
              p_conta_id: contaId,
              p_motivo: 'Reset administrativo via Backoffice SMEB'
            });
            if (errReset) throw errReset;
            showToast(`Senha resetada para ${nome}. Oriente a definição de senha por PIN após confirmar o contato.`);
            await carregarContasCampo();
          } catch (err: any) {
            showToast(err?.message || 'Falha ao resetar senha da conta.', true);
          }
        })();
      });
    });
    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-confirmar-contato').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const confirmado = await confirmarAcao({
          title: 'Confirmar contato no atendimento',
          message: 'Confirme que verificou a identidade do titular e que ele controla o e-mail cadastrado. A confirmação exige uma sessão com autenticação em dois fatores.',
          confirmLabel: 'Confirmar controle do e-mail'
        });
        if (!confirmado) return;
        try {
          const { data, error } = await getSb().rpc('rpc_transporte_confirmar_contato_campo', {
            p_conta_id: btn.dataset.id,
            p_motivo: 'Controle do e-mail confirmado em atendimento SMEB'
          });
          if (error || data !== true) throw error || new Error('Não foi possível confirmar o contato.');
          showToast('Contato confirmado. O titular já pode solicitar um PIN pelo portal.');
        } catch (err) {
          showToast((err as Error).message, true);
        }
      });
    });
  } catch (err: any) {
    mostrarErroTabela(tbody, 4, err, carregarContasCampo);
  }
}

async function abrirModalContasCampo(): Promise<void> {
  openModal('modalTranspContasCampo');
  await carregarContasCampo();
}

function construirDtoCarteiraAuditoria(): CarteiraDigitalDTO | null {
  const dossie = state.auditoriaDossie;
  if (!dossie) return null;
  const i = dossie.inscricao || {};
  const e = dossie.estudante || {};
  return {
    idAluno: String(e.id_aluno || 'PENDENTE'),
    inscricaoId: String(i.id || ''),
    nomeCompleto: String(e.nome_completo || ''),
    cpfMascarado: String(e.cpf_mascarado || '***.***.***-**'),
    semestreCodigo: String(i.semestre_codigo || ''),
    semestreLabel: String(i.semestre_label || ''),
    rotaCodigo: String(i.rota_codigo || ''),
    rotaNome: String(i.rota_nome || 'A definir'),
    instituicaoEnsino: String(i.instituicao_ensino || ''),
    matriculaAcademica: String(i.matricula_academica || ''),
    turnos: Array.isArray(i.turnos) ? i.turnos : [],
    diasSemana: Array.isArray(i.dias_semana) ? i.dias_semana : [],
    transporte23h: Boolean(i.transporte_23h),
    pcd: Boolean(i.pcd),
    estagioAtivo: Boolean(i.estagio_ativo),
    statusAtividade: String(i.status_atividade || 'PENDENTE'),
    statusValidacao: String(i.status_validacao || 'PENDENTE'),
    statusDocs: String(i.status_docs || 'PENDENTE'),
    carteiraVarianteTurno: String(i.carteira_variante_turno || ''),
    carteiraVersao: Number(i.carteira_versao || 1),
    carteiraEmitidaEm: i.carteira_emitida_em || null,
    carteiraValidaAte: i.carteira_valida_ate || i.semestre_data_fim || null,
    hashValidacaoDeclaracao: String(i.hash_validacao_declaracao || ''),
    fotoDataUrl: dossie.fotoDataUrl || null
  };
}

async function renderizarPreviaCarteiraAuditoria(): Promise<void> {
  const box = document.getElementById('transpAudCarteiraPreview');
  if (!box) return;
  const dossie = state.auditoriaDossie;
  const dto = construirDtoCarteiraAuditoria();
  if (!dto) {
    box.replaceChildren();
    return;
  }
  let qrDataUrl = '';
  try {
    const QRCode = await import('qrcode');
    qrDataUrl = await QRCode.toDataURL(construirPayloadQrCarteira(dto), { width: 160, margin: 1 });
  } catch {
    qrDataUrl = '';
  }
  if (state.auditoriaDossie === dossie) box.innerHTML = renderizarHtmlCarteiraDigital(dto, qrDataUrl, escapeHtml);
}

async function visualizarAnexoSeguroDrive(fileId: string, nomeArquivo: string): Promise<void> {
  const pane = document.getElementById('transpDriveViewerPane');
  const meta = document.getElementById('transpDriveViewerMeta');
  const dossie = document.getElementById('modalTranspAuditoriaDetalhe');
  if (!pane || !meta || !dossie || dossie.classList.contains('hidden')) return;
  limparVisualizador();
  const revisao = state.viewerRevisao;
  meta.textContent = `Carregando ${nomeArquivo}…`;
  pane.setAttribute('aria-busy', 'true');

  try {
    const res = await lerAnexoDriveBase64(fileId);
    if (state.viewerRevisao !== revisao || dossie.classList.contains('hidden')) return;
    const { url, pdf } = criarPreviaAnexoDrive(res);
    state.viewerBlobUrl = url;
    meta.textContent = res.nomeArquivo || nomeArquivo;

    if (pdf) {
      const abrir = document.createElement('a');
      abrir.className = 'btn btn-secondary btn-sm';
      abrir.href = url;
      abrir.target = '_blank';
      abrir.rel = 'noopener noreferrer';
      abrir.textContent = 'Abrir PDF em nova aba';
      const dispositivoAppleMovel = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (navigator.pdfViewerEnabled !== false && !dispositivoAppleMovel) {
        const frame = document.createElement('iframe');
        frame.src = url;
        frame.title = 'Visualização segura de PDF';
        pane.append(frame);
      }
      pane.append(abrir);
    } else {
      const img = document.createElement('img');
      img.alt = `Anexo ${res.nomeArquivo || nomeArquivo}`;
      img.src = url;
      pane.append(img);
    }
  } catch (err) {
    if (state.viewerRevisao !== revisao || dossie.classList.contains('hidden')) return;
    meta.textContent = err instanceof Error ? err.message : 'Não foi possível visualizar o anexo. Tente novamente.';
  } finally {
    if (state.viewerRevisao === revisao) pane.removeAttribute('aria-busy');
  }
}

async function carregarFilaAuditoria(): Promise<void> {
  if (!temPerm('transporte.auditar') && !temPerm('transporte.operar')) return;
  const tbody = document.getElementById('transpAuditoriaTbody');
  if (!tbody) return;

  const statusVal = (document.getElementById('transpAuditoriaStatusFilter') as HTMLSelectElement | null)?.value || '';
  const busca = (document.getElementById('transpAuditoriaBusca') as HTMLInputElement | null)?.value || '';
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Carregando fila de auditoria...</td></tr>';

  try {
    const semAtual = state.semestres.find((s) => s.status === 'ATUAL');
    const { data, error } = await getSb().rpc('rpc_transporte_listar_fila_auditoria', {
      p_semestre_id: semAtual?.id || null,
      p_status_validacao: statusVal,
      p_busca: busca
    });
    if (error) throw error;

    const c = data?.contadores || {};
    atualizarContadorAba('transpBadgeAuditoria', Number(c.pendentes ?? 0), 'ok', true);
    const contBox = document.getElementById('transpAuditoriaContadores');
    if (contBox) {
      contBox.innerHTML = `
        <span class="badge badge-warning">Pendentes: ${escapeHtml(String(c.pendentes ?? 0))}</span>
        <span class="badge badge-info">Em análise: ${escapeHtml(String(c.em_analise ?? 0))}</span>
        <span class="badge badge-success">Aprovados: ${escapeHtml(String(c.aprovados ?? 0))}</span>
      `;
    }

    const itens: any[] = Array.isArray(data?.itens) ? data.itens : [];
    state.auditoriaFila = itens;
    if (itens.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.25rem;">Nenhuma inscrição encontrada na fila.</td></tr>';
      return;
    }

    tbody.innerHTML = itens
      .map((item) => {
        const varVisual = resolverVarianteTurnoCarteira(item.turnos);
        const valCls =
          item.status_validacao === 'APROVADO' || item.status_validacao === 'APROVADO_MANUAL'
            ? 'success'
            : item.status_validacao === 'REJEITADO'
              ? 'danger'
              : 'warning';
        return `
        <tr>
          <td>
            <span class="transp-code-pill">${escapeHtml(item.id_aluno || 'PENDENTE')}</span>
            <div><strong>${escapeHtml(item.nome_completo)}</strong></div>
            <div class="transp-submeta">${escapeHtml(item.cpf_mascarado)} • ${escapeHtml(item.instituicao_ensino || '—')}</div>
          </td>
          <td>
            <div><strong>${escapeHtml(item.rota_nome || 'A definir')}</strong></div>
            <div class="transp-submeta">${escapeHtml(formatarTurnosLabel(item.turnos))} (${escapeHtml(varVisual.sigla)})</div>
          </td>
          <td>${escapeHtml(String(item.anexos_confirmados ?? 0))} anexo(s)</td>
          <td>
            <span class="status-badge ${valCls}">${escapeHtml(item.status_validacao)}</span>
            <div class="transp-submeta">Atividade: ${escapeHtml(item.status_atividade)}</div>
          </td>
          <td>
            <button type="button" class="btn btn-primary btn-sm transp-btn-abrir-auditoria" data-id="${escapeHtml(item.inscricao_id)}">
              Auditar Dossiê
            </button>
          </td>
        </tr>`;
      })
      .join('');

    enhanceTable(document.getElementById('transpAuditoriaTable') as HTMLTableElement | null);
    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-abrir-auditoria').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.id) void abrirDossieAuditoria(btn.dataset.id);
      });
    });
  } catch (err: any) {
    mostrarErroTabela(tbody, 5, err, carregarFilaAuditoria);
  }
}

async function abrirDossieAuditoria(inscricaoId: string, motivo = ''): Promise<void> {
  const revisao = ++state.auditoriaRevisao;
  limparVisualizador();
  document.getElementById('transpAudAnexosList')?.replaceChildren();
  const meta = document.getElementById('transpDriveViewerMeta');
  if (meta) meta.textContent = 'Selecione um anexo para visualizar.';

  try {
    const { data, error } = motivo
      ? await getSb().rpc('rpc_transporte_revelar_dossie', { p_inscricao_id: inscricaoId, p_motivo: motivo })
      : await getSb().rpc('rpc_transporte_detalhar_inscricao_auditoria', { p_inscricao_id: inscricaoId });
    if (state.auditoriaRevisao !== revisao) return;
    if (error || !data?.ok) throw error || new Error('Dossiê indisponível.');

    const i = data.inscricao || {};
    const e = data.estudante || {};
    const anexos: any[] = Array.isArray(data.anexos) ? data.anexos : [];
    state.auditoriaDossie = { inscricao: i, estudante: e, anexos, fotoDataUrl: null };
    const blocoRevelar = document.getElementById('transpAudRevelarBloco');
    const motivoEl = document.getElementById('transpAudMotivoRevelacao') as HTMLInputElement | null;
    if (motivoEl) motivoEl.value = '';
    if (blocoRevelar) blocoRevelar.hidden = Boolean(motivo) || !temPerm('transporte.auditar');
    const btnRevelar = document.getElementById('btnTranspAudRevelar');
    if (btnRevelar) btnRevelar.onclick = () => {
      const justificativa = motivoEl?.value.trim() || '';
      if (justificativa.length < 10) {
        showToast('Informe uma justificativa com pelo menos 10 caracteres.', true);
        return;
      }
      void abrirDossieAuditoria(inscricaoId, justificativa);
    };

    (document.getElementById('transpAudInscricaoId') as HTMLInputElement).value = String(i.id || inscricaoId);
    (document.getElementById('transpAudParecer') as HTMLTextAreaElement).value = String(i.parecer_estudante || '');
    (document.getElementById('transpAudObsInternas') as HTMLTextAreaElement).value = String(i.observacoes_internas || '');
    (document.getElementById('transpAudValidaAte') as HTMLInputElement).value = String(i.carteira_valida_ate || i.semestre_data_fim || '').slice(0, 10);
    const selRota = document.getElementById('transpAudRotaId') as HTMLSelectElement | null;
    if (selRota && i.rota_id) selRota.value = String(i.rota_id);
    state.templateAplicadoCodigo = '';
    popularSelectTemplatesAuditoria();

    const varTurno = resolverVarianteTurnoCarteira(i.turnos);
    const resumo = document.getElementById('transpAudDossieResumo');
    if (resumo) {
      resumo.innerHTML = `
        <strong>${escapeHtml(e.nome_completo)}</strong> (${escapeHtml(e.id_aluno || 'PENDENTE')} • ${escapeHtml(e.cpf_mascarado)})<br />
        Semestre <strong>${escapeHtml(i.semestre_label || i.semestre_codigo)}</strong> • Variante Carteirinha: <strong>${escapeHtml(varTurno.tituloCartao)} (${escapeHtml(varTurno.sigla)})</strong><br />
      Embarque preferencial · ${escapeHtml(state.paradas.find(p => p.id === i.parada_preferencial_id)?.nome || (i.parada_preferencial_id ? 'Ponto indisponível' : 'Sem preferência'))}<br />
      Situação · ${escapeHtml(i.status_validacao)} / ${escapeHtml(i.status_atividade)}
      `;
    }

    const listEl = document.getElementById('transpAudAnexosList');
    if (listEl) {
      listEl.innerHTML =
        anexos.length === 0
          ? '<p class="transp-submeta">Nenhum anexo enviado para esta inscrição.</p>'
          : anexos
              .map(
                (a) => `
          <div class="transp-aud-anexo-row">
            <div>
              <strong>${escapeHtml(a.tipo_documento)}</strong> <span class="transp-code-pill">v${escapeHtml(String(a.versao || 1))}</span>
              <div class="transp-submeta">${escapeHtml(a.nome_arquivo)} • ${escapeHtml(a.status_upload)}</div>
            </div>
            ${a.drive_file_id ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-ver-drive" data-file-id="${escapeHtml(a.drive_file_id)}" data-nome="${escapeHtml(a.nome_arquivo)}">Visualizar Seguro</button>` : ''}
          </div>`
              )
              .join('');

      listEl.querySelectorAll<HTMLButtonElement>('.transp-btn-ver-drive').forEach((btn) => {
        btn.addEventListener('click', () => {
          const fid = btn.dataset.fileId || '';
          const nome = btn.dataset.nome || 'anexo';
          void visualizarAnexoSeguroDrive(fid, nome);
        });
      });
    }

    openModal('modalTranspAuditoriaDetalhe');
    await renderizarPreviaCarteiraAuditoria();
  } catch (err: any) {
    if (state.auditoriaRevisao !== revisao) return;
    showToast(err?.message || 'Falha ao abrir dossiê de auditoria.', true);
  }
}

async function decidirAuditoria(decisao: string): Promise<void> {
  const inscricaoId = (document.getElementById('transpAudInscricaoId') as HTMLInputElement | null)?.value || '';
  const parecer = (document.getElementById('transpAudParecer') as HTMLTextAreaElement | null)?.value.trim() || '';
  const obs = (document.getElementById('transpAudObsInternas') as HTMLTextAreaElement | null)?.value.trim() || '';
  const rotaId = (document.getElementById('transpAudRotaId') as HTMLSelectElement | null)?.value || null;
  const validaAte = (document.getElementById('transpAudValidaAte') as HTMLInputElement | null)?.value || null;

  if ((decisao === 'PENDENCIA' || decisao === 'REJEITAR') && !parecer) {
    showToast('Informe o parecer ao estudante antes de apontar pendência ou rejeitar.', true);
    return;
  }

  try {
    const { data, error } = await getSb().rpc('rpc_transporte_decidir_auditoria', {
      p_payload: {
        inscricao_id: inscricaoId,
        decisao,
        parecer_estudante: parecer || null,
        observacoes_internas: obs || null,
        rota_id: rotaId || null,
        carteira_valida_ate: validaAte || null
      }
    });
    if (error || !data?.ok) throw error || new Error('Falha ao registrar decisão.');

    showToast(`Decisão "${decisao}" aplicada com sucesso!`);
    if (parecer && state.auditoriaDossie?.estudante?.id) {
      try {
        await getSb().rpc('rpc_transporte_registrar_notificacao_template', {
          p_payload: {
            estudante_id: state.auditoriaDossie.estudante.id,
            inscricao_id: inscricaoId,
            rota_id: rotaId || state.auditoriaDossie.inscricao?.rota_id || null,
            template_codigo: state.templateAplicadoCodigo || null,
            titulo: `Atualização da Auditoria (${decisao})`,
            mensagem: parecer,
            canal: 'PORTAL_MURAL'
          }
        });
      } catch {
        // log não bloqueia a auditoria
      }
    }
    if (state.auditoriaDossie) {
      state.auditoriaDossie.inscricao.status_atividade = data.status_atividade;
      state.auditoriaDossie.inscricao.status_validacao = data.status_validacao;
      state.auditoriaDossie.inscricao.status_docs = data.status_docs;
      state.auditoriaDossie.inscricao.carteira_variante_turno = data.carteira_variante_turno;
      state.auditoriaDossie.inscricao.carteira_valida_ate = data.carteira_valida_ate;
      state.auditoriaDossie.inscricao.hash_validacao_declaracao = data.hash_validacao_declaracao;
      state.auditoriaDossie.inscricao.carteira_versao = data.carteira_versao;
      await renderizarPreviaCarteiraAuditoria();
    }
    await carregarFilaAuditoria();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao aplicar decisão da auditoria.', true);
  }
}

async function baixarPdfAuditoria(tipo: 'CARTEIRA' | 'DECLARACAO'): Promise<void> {
  const dto = construirDtoCarteiraAuditoria();
  if (!dto) {
    showToast('Abra um dossiê antes de gerar o PDF.', true);
    return;
  }
  try {
    const pdfMod = await import('./documentosPdf');
    const bytes =
      tipo === 'CARTEIRA'
        ? await pdfMod.gerarPdfCarteirinhaEstudante(dto)
        : await pdfMod.gerarPdfDeclaracaoTransporte(dto);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const blob = new Blob([ab], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tipo.toLowerCase()}_${dto.idAluno || 'transporte'}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`PDF (${tipo}) gerado nativamente com sucesso!`);
  } catch (err: any) {
    showToast(err?.message || 'Falha ao gerar PDF nativo.', true);
  }
}

export async function mount(): Promise<void> {
  bindEventsOnce();
  state.mounted = true;

  const apiObj = {
    init: () => {
      sincronizarAbaDaUrl();
      void recarregar();
    },
    recarregar,
    sincronizarAbaDaUrl,
  };
  (window as any).OlymposViews = (window as any).OlymposViews || {};
  (window as any).OlymposViews.transporte = apiObj;

  sincronizarAbaDaUrl();
  // A inicialização do roteador chama recarregar uma única vez.
}

async function salvarContaFiscalSubmit(e: Event): Promise<void> {
  e.preventDefault();
  if (!temPerm('transporte.operar')) {
    showToast('Sem permissão para cadastrar fiscais.', true);
    return;
  }
  const nome = (document.getElementById('transpFiscalNome') as HTMLInputElement | null)?.value.trim() || '';
  const ident = (document.getElementById('transpFiscalIdentificador') as HTMLInputElement | null)?.value.trim() || '';
  const email = (document.getElementById('transpFiscalEmail') as HTMLInputElement | null)?.value.trim() || '';
  if (nome.length < 3 || ident.length < 4) {
    showToast('Informe nome (>= 3) e identificador (>= 4) para o fiscal.', true);
    return;
  }
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_criar_conta_fiscal', {
      p_nome_exibicao: nome,
      p_identificador: ident,
      p_email: email || null
    });
    if (error || !data?.ok) throw error || new Error('Falha ao provisionar fiscal.');
    showToast(`Fiscal ${data.conta?.nome_exibicao || nome} provisionado com sucesso!`);
    (document.getElementById('formTranspNovoFiscal') as HTMLFormElement | null)?.reset();
    await carregarContasCampo();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao provisionar conta fiscal.', true);
  }
}

async function abrirModalInspecoesFiscais(): Promise<void> {
  openModal('modalTranspInspecoesHist');
  await carregarInspecoesFiscais();
}

async function carregarInspecoesFiscais(): Promise<void> {
  const tbody = document.getElementById('transpInspTbody');
  if (!tbody) return;
  const resultado = (document.getElementById('transpInspResultadoFilter') as HTMLSelectElement | null)?.value || '';
  const busca = (document.getElementById('transpInspBuscaInput') as HTMLInputElement | null)?.value || '';
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1rem;">Carregando registros de fiscalização...</td></tr>';
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_listar_inspecoes_fiscais', {
      p_semestre_id: null,
      p_resultado: resultado,
      p_busca: busca
    });
    if (error) throw error;
    const rows: any[] = Array.isArray(data?.inspecoes) ? data.inspecoes : [];
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1rem;">Nenhuma inspeção registrada.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td><span class="transp-submeta">${escapeHtml(String(r.inspecionado_em || '').slice(0, 16).replace('T', ' '))}</span></td>
        <td><strong>${escapeHtml(r.fiscal_nome || 'Fiscal')}</strong><br /><span class="transp-submeta">${escapeHtml(r.fiscal_identificador || '')}</span></td>
        <td><strong>${escapeHtml(r.estudante_nome || 'Não vinculado')}</strong><br /><span class="transp-submeta">${escapeHtml(r.estudante_protocolo || r.id_aluno_informado || '—')}</span></td>
        <td><span class="badge ${r.resultado === 'VALIDA' ? 'badge-success' : r.resultado === 'VENCIDA' ? 'badge-warning' : 'badge-danger'}">${escapeHtml(r.resultado)}</span></td>
        <td><span class="badge badge-info">${escapeHtml(r.modo_leitura || 'ONLINE')}</span></td>
      </tr>
    `
      )
      .join('');
  } catch (err: any) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1rem;">${escapeHtml(err?.message || 'Erro ao carregar fiscalizações.')}</td></tr>`;
  }
}

function popularSelectTemplatesAuditoria(): void {
  const sel = document.getElementById('transpAudTemplateSelect') as HTMLSelectElement | null;
  if (!sel) return;
  const ativos = state.templates.filter((t) => t.ativo !== false);
  sel.innerHTML =
    '<option value="">Selecione um modelo de resposta...</option>' +
    ativos.map((t) => `<option value="${escapeHtml(t.codigo)}">${escapeHtml(t.titulo)} (${escapeHtml(t.categoria_ocorrencia)})</option>`).join('');
}

function aplicarTemplateNoParecer(): void {
  const sel = document.getElementById('transpAudTemplateSelect') as HTMLSelectElement | null;
  const parecerEl = document.getElementById('transpAudParecer') as HTMLTextAreaElement | null;
  if (!sel || !parecerEl) return;
  const codigo = sel.value;
  if (!codigo) {
    showToast('Selecione uma resposta pré-pronta antes de aplicar.', true);
    return;
  }
  const tmpl = state.templates.find((t) => t.codigo === codigo);
  if (!tmpl) return;
  const est = state.auditoriaDossie?.estudante || {};
  const insc = state.auditoriaDossie?.inscricao || {};
  const textoInterpolado = interpolarTemplateResposta(tmpl.corpo_template, {
    nome: est.nome_completo,
    protocolo: est.id_aluno,
    semestre: insc.semestre_label || insc.semestre_codigo,
    rota: insc.rota_nome
  });
  parecerEl.value = textoInterpolado.slice(0, 500);
  state.templateAplicadoCodigo = tmpl.codigo;
  showToast(`Template "${tmpl.codigo}" aplicado ao parecer.`);
}

async function carregarMuralStaff(): Promise<void> {
  const tbody = document.getElementById('transpMuralTbody');
  if (!tbody) return;
  const status = (document.getElementById('transpMuralStatusFilter') as HTMLSelectElement | null)?.value || '';
  const busca = (document.getElementById('transpMuralBusca') as HTMLInputElement | null)?.value || '';
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1rem;">Carregando mural...</td></tr>';

  try {
    const { data, error } = await getSb().rpc('rpc_transporte_staff_listar_mural', {
      p_status: status,
      p_busca: busca
    });
    if (error) throw error;
    const rows: any[] = Array.isArray(data?.avisos) ? data.avisos : [];
    state.muralAvisos = rows;
    const pendentesMod = rows.filter((r) => r.status_moderacao === 'PENDENTE_MODERACAO').length;
    atualizarContadorAba('transpBadgeMural', pendentesMod, 'ok', true);
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1rem;">Nenhum aviso no mural.</td></tr>';
      return;
    }

    const canMod = temPerm('transporte.operar') || temPerm('transporte.auditar');
    tbody.innerHTML = rows
      .map(
        (m) => {
          const origemBadge =
            m.origem_calendario === 'UNIVERSITARIO'
              ? 'Calendário Universitário'
              : m.origem_calendario === 'FERIADO_MUNICIPAL'
                ? 'Feriado Municipal'
                : m.origem_calendario === 'OPERACIONAL_TRANSPORTE'
                  ? 'Calendário Transporte'
                  : '';
          const qtdRotas = Array.isArray(m.rotas_afetadas_ids) ? m.rotas_afetadas_ids.length : 0;
          const retornoTxt = m.operacao_volta_normal_em
            ? `Retorno: ${new Date(m.operacao_volta_normal_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
            : '';
          return `
      <tr>
        <td>
          <strong>${m.fixado ? '[FIXADO] ' : ''}${escapeHtml(m.titulo)}</strong>
          ${origemBadge ? ` <span class="badge badge-info">${escapeHtml(origemBadge)}</span>` : ''}<br />
          <span class="transp-submeta">${escapeHtml(m.categoria)} • ${escapeHtml(String(m.texto || '').slice(0, 70))}</span>
          ${retornoTxt ? `<br /><span class="transp-submeta">${escapeHtml(retornoTxt)}</span>` : ''}
        </td>
        <td>
          ${escapeHtml(m.autor_exibicao)}<br />
          <span class="transp-submeta">${qtdRotas > 0 ? `${qtdRotas} rota(s) afetada(s)` : escapeHtml(m.rota_nome || 'Geral')}</span>
        </td>
        <td>
          <span class="badge ${m.status_moderacao === 'APROVADA' ? 'badge-success' : m.status_moderacao === 'REJEITADA' ? 'badge-danger' : 'badge-warning'}">${escapeHtml(m.status_moderacao)}</span>
        </td>
        <td>+${Number(m.votos_positivos || 0)} / -${Number(m.votos_negativos || 0)}</td>
        <td>
          ${
            canMod
              ? `<div class="transp-header-actions">
                  ${m.status_moderacao !== 'APROVADA' ? `<button type="button" class="btn btn-primary btn-sm transp-btn-mural-aprovar" data-id="${escapeHtml(m.id)}">Aprovar</button>` : ''}
                  ${m.status_moderacao !== 'REJEITADA' ? `<button type="button" class="btn btn-ghost btn-sm transp-btn-mural-rejeitar" data-id="${escapeHtml(m.id)}">Rejeitar</button>` : ''}
                  <button type="button" class="btn btn-secondary btn-sm transp-btn-mural-fixar" data-id="${escapeHtml(m.id)}" data-fixado="${m.fixado ? '1' : '0'}">${m.fixado ? 'Desafixar' : 'Fixar'}</button>
                </div>`
              : '<span class="transp-submeta">Somente leitura</span>'
          }
        </td>
      </tr>
    `;
        }
      )
      .join('');

    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-mural-aprovar').forEach((btn) => {
      btn.addEventListener('click', () => void moderarAvisoMural(btn.dataset.id || '', 'APROVADA'));
    });
    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-mural-rejeitar').forEach((btn) => {
      btn.addEventListener('click', () => void moderarAvisoMural(btn.dataset.id || '', 'REJEITADA'));
    });
    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-mural-fixar').forEach((btn) => {
      btn.addEventListener('click', () => void moderarAvisoMural(btn.dataset.id || '', undefined, btn.dataset.fixado !== '1'));
    });
  } catch (err: any) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1rem;">${escapeHtml(err?.message || 'Erro ao carregar mural.')}</td></tr>`;
  }
}

function abrirModalMuralAviso(): void {
  const form = document.getElementById('formTranspMuralAviso') as HTMLFormElement | null;
  if (form) form.reset();
  (document.getElementById('transpMuralId') as HTMLInputElement).value = '';
  popularSelectsRotas();
  openModal('modalTranspMuralAviso');
}

async function salvarAvisoMuralSubmit(e: Event): Promise<void> {
  e.preventDefault();
  try {
    const id = (document.getElementById('transpMuralId') as HTMLInputElement).value || null;
    const titulo = (document.getElementById('transpMuralTitulo') as HTMLInputElement).value.trim();
    const categoria = (document.getElementById('transpMuralCategoria') as HTMLSelectElement).value;
    const rotaId = (document.getElementById('transpMuralRotaId') as HTMLSelectElement).value || null;
    const texto = (document.getElementById('transpMuralTexto') as HTMLTextAreaElement).value.trim();
    const fixado = (document.getElementById('transpMuralFixado') as HTMLInputElement).checked;
    const { error } = await getSb().rpc('rpc_transporte_staff_salvar_aviso_mural', {
      p_payload: {
        id,
        titulo,
        categoria,
        rota_id: rotaId,
        texto,
        fixado,
        status_moderacao: 'APROVADA',
        ativo: true
      }
    });
    if (error) throw error;
    closeModal('modalTranspMuralAviso');
    showToast('Aviso publicado no mural oficial!');
    await carregarMuralStaff();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao publicar aviso no mural.', true);
  }
}

async function moderarAvisoMural(id: string, novoStatus?: string, fixado?: boolean): Promise<void> {
  if (!id) return;
  try {
    const atual = state.muralAvisos.find((x) => x.id === id);
    const payload: Record<string, unknown> = {
      id,
      status_moderacao: novoStatus || atual?.status_moderacao || 'APROVADA'
    };
    if (typeof fixado === 'boolean') payload.fixado = fixado;
    const { error } = await getSb().rpc('rpc_transporte_staff_salvar_aviso_mural', { p_payload: payload });
    if (error) throw error;
    showToast('Mural atualizado com sucesso!');
    await carregarMuralStaff();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao moderar aviso.', true);
  }
}

async function carregarTemplatesMensagens(renderTabela = true): Promise<void> {
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_listar_templates_mensagens', { p_apenas_ativos: false });
    if (!error && Array.isArray(data?.templates) && data.templates.length > 0) {
      state.templates = data.templates;
    }
  } catch {
    // mantém fallback estático em memória caso offline
  }
  popularSelectTemplatesAuditoria();
  if (!renderTabela) return;

  const tbody = document.getElementById('transpTemplatesTbody');
  if (!tbody) return;
  const canEdit = temPerm('transporte.operar') || temPerm('transporte.auditar');
  tbody.innerHTML = state.templates
    .map(
      (t) => `
    <tr>
      <td><span class="transp-code-pill">${escapeHtml(t.codigo)}</span><br /><strong>${escapeHtml(t.titulo)}</strong></td>
      <td>${escapeHtml(t.categoria_ocorrencia)}</td>
      <td><span class="transp-submeta">${escapeHtml(t.corpo_template)}</span></td>
      <td><span class="badge ${t.ativo ? 'badge-success' : 'badge-warning'}">${t.ativo ? 'ATIVO' : 'INATIVO'}</span></td>
      <td>
        ${
          canEdit
            ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-edit-tmpl" data-codigo="${escapeHtml(t.codigo)}">Editar</button>`
            : '<span class="transp-submeta">Somente leitura</span>'
        }
      </td>
    </tr>
  `
    )
    .join('');

  tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-edit-tmpl').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tmpl = state.templates.find((x) => x.codigo === btn.dataset.codigo);
      if (tmpl) abrirModalTemplateMensagem(tmpl);
    });
  });
}

function abrirModalTemplateMensagem(tmpl?: TemplateMensagemTransporte): void {
  const form = document.getElementById('formTranspTemplateMsg') as HTMLFormElement | null;
  if (form) form.reset();
  (document.getElementById('transpTmplId') as HTMLInputElement).value = tmpl?.id || '';
  (document.getElementById('transpTmplCodigo') as HTMLInputElement).value = tmpl?.codigo || '';
  (document.getElementById('transpTmplCategoria') as HTMLSelectElement).value = tmpl?.categoria_ocorrencia || 'GERAL';
  (document.getElementById('transpTmplTitulo') as HTMLInputElement).value = tmpl?.titulo || '';
  (document.getElementById('transpTmplCorpo') as HTMLTextAreaElement).value = tmpl?.corpo_template || '';
  openModal('modalTranspTemplateMsg');
}

async function salvarTemplateMensagemSubmit(e: Event): Promise<void> {
  e.preventDefault();
  try {
    const payload = {
      id: (document.getElementById('transpTmplId') as HTMLInputElement).value || null,
      codigo: (document.getElementById('transpTmplCodigo') as HTMLInputElement).value.trim().toUpperCase(),
      categoria_ocorrencia: (document.getElementById('transpTmplCategoria') as HTMLSelectElement).value,
      titulo: (document.getElementById('transpTmplTitulo') as HTMLInputElement).value.trim(),
      corpo_template: (document.getElementById('transpTmplCorpo') as HTMLTextAreaElement).value.trim(),
      ativo: true
    };
    const { error } = await getSb().rpc('rpc_transporte_salvar_template_mensagem', { p_payload: payload });
    if (error) throw error;
    closeModal('modalTranspTemplateMsg');
    showToast(`Template ${payload.codigo} salvo!`);
    await carregarTemplatesMensagens(true);
  } catch (err: any) {
    showToast(err?.message || 'Erro ao salvar template.', true);
  }
}

async function carregarLgpdTitulares(): Promise<void> {
  const tbody = document.getElementById('transpLgpdTbody');
  if (!tbody) return;
  const busca = (document.getElementById('transpLgpdBusca') as HTMLInputElement | null)?.value || '';
  tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:1rem;">Carregando titulares...</td></tr>';

  try {
    const { data, error } = await getSb().rpc('rpc_transporte_lgpd_listar_titulares', { p_busca: busca });
    if (error) throw error;
    const rows: any[] = Array.isArray(data?.titulares) ? data.titulares : [];
    state.lgpdTitulares = rows;
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:1rem;">Nenhum titular localizado.</td></tr>';
      return;
    }

    const podeExportar = temPerm('transporte.revelar_pii') || temPerm('transporte.lgpd_excluir');
    const podeAnonimizar = temPerm('transporte.lgpd_excluir');
    tbody.innerHTML = rows
      .map(
        (t) => `
      <tr>
        <td>
          <strong>${escapeHtml(t.nome_completo)}</strong><br />
          <span class="transp-submeta">${escapeHtml(t.id_aluno || 'SEM PROTOCOLO')} • ${escapeHtml(t.cpf_mascarado)}</span>
        </td>
        <td>
          <span class="badge ${t.anonimizado_em ? 'badge-warning' : 'badge-success'}">${t.anonimizado_em ? 'ANONIMIZADO NO BANCO · CONFERÊNCIA EXTERNA PENDENTE' : 'ATIVO'}</span>
        </td>
        <td>
          <div class="transp-header-actions">
            ${
              podeExportar && !t.anonimizado_em
                ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-lgpd-export" data-id="${escapeHtml(t.estudante_id)}" data-nome="${escapeHtml(t.nome_completo)}">Portabilidade JSON</button>`
                : ''
            }
            ${podeAnonimizar && t.anonimizado_em
              ? `<button type="button" class="btn btn-secondary btn-sm transp-btn-lgpd-tratamento" data-id="${escapeHtml(t.estudante_id)}">Conferir destinos</button>`
              : ''}
            ${
              podeAnonimizar && !t.anonimizado_em
                ? `<button type="button" class="btn btn-ghost btn-sm transp-btn-lgpd-anon" data-id="${escapeHtml(t.estudante_id)}" data-nome="${escapeHtml(t.nome_completo)}">Anonimizar LGPD</button>`
                : ''
            }
          </div>
        </td>
      </tr>
    `
      )
      .join('');

    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-lgpd-export').forEach((btn) => {
      btn.addEventListener('click', () => void exportarPortabilidadeLgpd(btn.dataset.id || ''));
    });
    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-lgpd-anon').forEach((btn) => {
      btn.addEventListener('click', () => void anonimizarTitularLgpd(btn.dataset.id || '', btn.dataset.nome || 'Titular'));
    });
    tbody.querySelectorAll<HTMLButtonElement>('.transp-btn-lgpd-tratamento').forEach((btn) => {
      btn.addEventListener('click', () => void carregarTratamentoLgpd(btn.dataset.id || ''));
    });
  } catch (err: any) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:1rem;">${escapeHtml(err?.message || 'Erro ao listar titulares LGPD.')}</td></tr>`;
  }
}

async function carregarTratamentoLgpd(estudanteId: string): Promise<void> {
  const box = document.getElementById('transpLgpdTratamentoBox');
  if (!box || !estudanteId) return;
  box.textContent = 'Consultando os destinos do tratamento...';
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_tratamento_lgpd', { p_estudante_id: estudanteId });
    if (error) throw error;
    const destinos = Array.isArray(data) ? data : [];
    box.innerHTML = destinos.length
      ? `<ul>${destinos.map((item) => `<li>${escapeHtml(item.destino)} — ${escapeHtml(item.estado)}</li>`).join('')}</ul>`
      : '<p>Nenhuma evidência por destino registrada. Encaminhe para a revisão de privacidade.</p>';
  } catch (err) {
    box.textContent = (err as Error).message;
  }
}

async function exportarPortabilidadeLgpd(estudanteId: string): Promise<void> {
  if (!estudanteId) return;
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_lgpd_exportar_titular', { p_estudante_id: estudanteId });
    if (error || !data?.ok) throw error || new Error('Falha ao exportar dados LGPD.');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lgpd_portabilidade_${data.titular?.id_aluno || estudanteId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Portabilidade LGPD exportada em JSON com sucesso!');
  } catch (err: any) {
    showToast(err?.message || 'Erro ao exportar portabilidade LGPD.', true);
  }
}

async function anonimizarTitularLgpd(estudanteId: string, nome: string): Promise<void> {
  const just = (document.getElementById('transpLgpdJustificativa') as HTMLInputElement | null)?.value.trim() || '';
  if (just.length < 10) {
    showToast('Informe justificativa formal (>= 10 caracteres) antes de anonimizar.', true);
    return;
  }
  const ok = await confirmarAcao({
    title: 'Anonimizar dados no banco',
    message: `A anonimização de "${nome}" no banco é irreversível. O tratamento das cópias externas requer conferência.`,
    confirmLabel: 'Anonimizar no banco',
    danger: true
  });
  if (!ok) return;
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_lgpd_anonimizar_titular', {
      p_estudante_id: estudanteId,
      p_justificativa: just
    });
    if (error || !data?.ok) throw error || new Error('A anonimização no banco não foi confirmada.');
    showToast('Anonimização registrada no banco. A conferência das cópias externas está pendente.');
    await carregarLgpdTitulares();
  } catch (err: any) {
    showToast(err?.message || 'Erro ao executar anonimização LGPD.', true);
  }
}

async function simularDryRunMaestro(): Promise<void> {
  const input = document.getElementById('transpMaestroFileInput') as HTMLInputElement | null;
  const box = document.getElementById('transpMaestroDryRunBox');
  const conferir = document.getElementById('btnTranspMaestroConferir') as HTMLButtonElement | null;
  if (conferir) conferir.disabled = true;
  state.previaMaestro = [];
  invalidarConfirmacaoMaestro();
  const file = input?.files?.[0];
  if (!file || !box) {
    showToast('Selecione um arquivo histórico do Transporte em .json ou .csv.', true);
    return;
  }
  try {
    const texto = await file.text();
    let rows: Record<string, unknown>[] = [];
    if (file.name.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(texto);
      rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.registros) ? parsed.registros : [];
    } else {
      rows = parsearCsvMaestro(texto);
    }
    const dryRun = prepararLoteMigracaoMaestro(rows);
    if (input?.files?.[0] !== file) return;
    state.previaMaestro = dryRun.totalLidos <= 500 ? dryRun.validos : [];
    if (conferir) conferir.disabled = state.previaMaestro.length === 0;

    box.innerHTML = `
      <strong>Dry-Run (${escapeHtml(file.name)}):</strong>
      ${dryRun.totalLidos} lido(s) • <strong>${dryRun.validos.length} válido(s)</strong> • ${dryRun.invalidos.length} rejeitado(s)
      ${dryRun.duplicadosCpf.length > 0 ? ` • ${dryRun.duplicadosCpf.length} duplicado(s)` : ''}
      ${dryRun.totalLidos > 500 ? '<p>Divida o arquivo em lotes de até 500 linhas para conferir as identidades.</p>' : ''}
    `;
    showToast(`Simulação Dry-Run concluída: ${dryRun.validos.length} registro(s) apto(s).`);
  } catch (err: any) {
    box.textContent = `Falha ao ler o arquivo de origem (${err?.message || 'formato inválido'}).`;
    showToast('Erro ao simular a importação histórica.', true);
  }
}

function invalidarConfirmacaoMaestro(): void {
  state.confirmacaoMaestro = null;
  document.getElementById('btnTranspMaestroImportar')?.setAttribute('disabled', '');
  document.getElementById('transpMaestroConferencia')?.replaceChildren();
}

async function conferirIdentidadesMaestro(): Promise<void> {
  const registros = state.previaMaestro;
  const box = document.getElementById('transpMaestroConferencia');
  if (!box || registros.length === 0) return;
  invalidarConfirmacaoMaestro();
  const campoSemestre = document.getElementById('transpMaestroSemestre') as HTMLInputElement | null;
  const semestre = campoSemestre?.value.trim() || '';
  box.textContent = 'Conferindo identidades no cadastro do Transporte...';
  try {
    const { data, error } = await getSb().functions.invoke('transporte-publico', {
      body: {
        action: 'preverImportacaoMaestro',
        payload: { semestre_codigo: semestre, registros: registros.map(({ cpf_digits, id_aluno }) => ({ cpf_digits, id_aluno })) }
      }
    });
    if (registros !== state.previaMaestro || semestre !== (campoSemestre?.value.trim() || '')) return;
    if (error || !data?.ok) throw error || new Error('A conferência não foi concluída.');
    box.textContent = `${Number(data.lidos)} conferido(s) • ${Number(data.novos)} novo(s) • ${Number(data.existentes)} existente(s) • ${Number(data.conflitos)} conflito(s).`;
    if (data.importacaoAtiva && !Number(data.conflitos) && typeof data.previa === 'string' && /^[0-9]{4}_[12]$/.test(semestre)) {
      state.confirmacaoMaestro = { previa: data.previa, semestre };
      document.getElementById('btnTranspMaestroImportar')?.removeAttribute('disabled');
    }
  } catch (err) {
    if (registros === state.previaMaestro) box.textContent = (err as Error).message;
  }
}

async function confirmarImportacaoMaestro(): Promise<void> {
  const confirmacao = state.confirmacaoMaestro;
  const registros = state.previaMaestro;
  const botao = document.getElementById('btnTranspMaestroImportar') as HTMLButtonElement | null;
  if (!confirmacao || !botao || botao.disabled) return;
  if (!await confirmarAcao({
    title: 'Confirmar importação histórica',
    message: `Gravar ${registros.length} registro(s) conferido(s) no semestre ${confirmacao.semestre}?`,
    confirmLabel: 'Gravar lote conferido'
  })) return;
  if (confirmacao !== state.confirmacaoMaestro) return;
  botao.disabled = true;
  try {
    const arquivo = (document.getElementById('transpMaestroFileInput') as HTMLInputElement | null)?.files?.[0];
    const { data, error } = await getSb().functions.invoke('transporte-publico', {
      body: {
        action: 'confirmarImportacaoMaestro',
        payload: { previa: confirmacao.previa, semestre_codigo: confirmacao.semestre, nome_arquivo: arquivo?.name, registros }
      }
    });
    if (error || !data?.ok) throw error || new Error('A importação não foi confirmada.');
    if (confirmacao === state.confirmacaoMaestro) invalidarConfirmacaoMaestro();
    showToast(`Lote confirmado. ${Number(data.importados)} novo(s), ${Number(data.atualizados)} atualizado(s), ${Number(data.ignorados)} ignorado(s).`);
    await carregarLotesMigracaoMaestro();
  } catch (err) {
    if (confirmacao === state.confirmacaoMaestro) botao.disabled = false;
    showToast((err as Error).message, true);
  }
}

async function carregarLotesMigracaoMaestro(): Promise<void> {
  const tbody = document.getElementById('transpMaestroLotesTbody');
  if (!tbody) return;
  try {
    const { data, error } = await getSb().rpc('rpc_transporte_listar_lotes_migracao');
    if (error) throw error;
    const lotes: any[] = Array.isArray(data?.lotes) ? data.lotes : [];
    if (lotes.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:1rem;">Nenhum lote importado ainda.</td></tr>';
      return;
    }
    tbody.innerHTML = lotes
      .map(
        (l) => `
      <tr>
        <td><strong>${escapeHtml(l.nome_arquivo)}</strong><br /><span class="transp-code-pill">${escapeHtml(l.semestre_codigo)}</span></td>
        <td>+${Number(l.importados || 0)} novos / ${Number(l.atualizados || 0)} atual. (${Number(l.total_linhas || 0)} total)</td>
        <td><span class="transp-submeta">${escapeHtml(String(l.criado_em || '').slice(0, 16).replace('T', ' '))}</span></td>
      </tr>
    `
      )
      .join('');
  } catch {
    // ignora falha silenciosa de listagem inicial
  }
}
