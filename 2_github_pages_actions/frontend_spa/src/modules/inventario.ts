/**
 * Hub Olympos — A Forja de Hefesto (Inventário Patrimonial & Almoxarifado SMEB)
 * - Modo Público QR Code (`?item=...` sem permissão `inventario.ver`): exibe cartão enxuto de conferência patrimonial.
 * - Modo Gestão (`inventario.ver` / `cadastrar` / `movimentar` / `baixar_ajustar`):
 *   controle de bens unitários (`SMEB-PAT-...`), consumíveis (`SMEB-CON-...`), movimentação em lote,
 *   impressão de etiquetas QR, exportação XLSX segura e integração híbrida Supabase + Google Drive/Docs.
 */

import '../styles/inventario.css';
import '../styles/f15Integracao.css';
import {
  type ChamadoMaterialRegistro,
  type ChamadoTrocaPatrimonialRegistro,
  calcularSaldoDisponivelLote,
  labelStatusMaterialChamado,
  labelStatusTrocaPatrimonial,
  podeConfirmarDesfechoPatrimonial,
  traduzirErroSqlB4,
} from './f15Contratos';
import inventarioHtml from '../templates/pages/inventario.html?raw';
import inventarioModalsHtml from '../templates/modals/inventarioModals.html?raw';
import { enhanceTable } from '../core/tableStandard';
import { ensureEscolasSeedData } from '../core/lazyData';
import { openMediaLightbox } from '../core/mediaLightbox';
import { closeModal as closeDialogModal, openModal as openDialogModal } from '../core/modalManager';
import { enhanceSearchableSelect } from '../core/searchableSelect';
import { sanitizeHref } from '../core/safeUrl';
import { sanitizeRowsForExport } from '../core/safeSpreadsheet';
import {
  type ActiveFilterChip,
  loadModuleFilters,
  renderActiveFilterChips,
  saveModuleFilters,
} from '../core/filterState';
import { renderTableEmptyState } from '../core/uiStates';
import {
  abrirImpressaoEtiquetasQr,
  buildInventarioItemUrl,
  extrairCodigoDeLeituraQr,
  iniciarLeitorCameraQr,
  renderQrSvg
} from './inventario/qrPatrimonio';
import {
  enviarAnexoInventarioDrive,
  gerarTermoEntregaDrive,
  InventarioTipoAnexo,
  obterPastaDriveInventario
} from './inventario/inventarioDriveClient';

export const routeId = 'inventario';
export const htmlTemplate = inventarioHtml;
export const modalTemplates = [{ id: 'modalInventarioEntrada', html: inventarioModalsHtml }];

interface EscolaRef {
  id: string;
  inep: string;
  nome: string;
  diretor: string;
  zona?: string;
}

interface InventarioItem {
  id: string;
  codigo_unico: string;
  lote_id: string;
  tombamento_prefeitura: string | null;
  numero_serie: string | null;
  nome_detalhado: string;
  categoria: string;
  descricao: string | null;
  marca_modelo: string | null;
  estado_conservacao: string;
  status_item: string;
  data_entrada_deposito: string | null;
  data_saida_deposito: string | null;
  data_ultima_movimentacao: string | null;
  lotacao_atual_tipo: string;
  lotacao_atual_escola_id: string | null;
  lotacao_atual_setor_codigo: string | null;
  lotacao_atual_nome: string;
  ambiente_detalhe: string | null;
  lotacao_anterior_nome: string | null;
  responsavel_atual_nome: string | null;
  observacoes: string | null;
}

interface InventarioLote {
  id: string;
  codigo_lote: string;
  nome_item: string;
  categoria: string;
  modo_rastreio: 'UNITARIO_CODIGO' | 'CONSUMIVEL_QUANTITATIVO';
  unidade_medida: string;
  descricao: string | null;
  marca_modelo: string | null;
  fornecedor_origem: string | null;
  documento_entrada: string | null;
  valor_unitario: number | null;
  data_entrada_deposito: string;
  quantidade_entrada: number;
  saldo_atual_deposito: number;
  saldo_reservado_deposito?: number | null;
  estoque_minimo: number;
  observacoes: string | null;
}

interface InventarioMovimentacao {
  id: string;
  remessa_codigo: string;
  item_id: string | null;
  lote_id: string | null;
  pendencia_id?: number | string | null;
  tipo_movimentacao: string;
  tipo_termo?: string | null;
  quantidade: number;
  origem_nome: string;
  destino_nome: string;
  destino_ambiente: string | null;
  recebido_por_nome: string | null;
  recebido_por_cargo: string | null;
  motivo_observacao: string | null;
  termo_drive_url: string | null;
  realizado_em: string;
}

interface InventarioAnexo {
  id: string;
  item_id: string | null;
  lote_id: string | null;
  movimentacao_id: string | null;
  remessa_codigo: string | null;
  tipo_anexo: string;
  nome_arquivo: string;
  mime_type: string;
  tamanho_bytes: number;
  drive_file_id: string;
  drive_view_url: string;
  legenda: string | null;
  criado_em: string;
}

const CATEGORIA_LABELS: Record<string, string> = {
  MOBILIARIO: 'Mobiliário',
  INFORMATICA: 'Informática & TI',
  ELETRODOMESTICO: 'Eletrodoméstico',
  AUDIOVISUAL: 'Audiovisual',
  EXPEDIENTE: 'Expediente',
  LIMPEZA: 'Limpeza',
  PEDAGOGICO: 'Pedagógico',
  ESPORTE: 'Esporte & Lazer',
  FERRAMENTA: 'Ferramentas',
  OUTRO: 'Outro'
};

const STATUS_LABELS: Record<string, string> = {
  EM_ESTOQUE: 'Em Estoque',
  ALOCADO: 'Alocado',
  EM_MANUTENCAO: 'Em Manutenção',
  BAIXADO: 'Baixado'
};

const ESTADO_LABELS: Record<string, string> = {
  NOVO: 'Novo',
  BOM: 'Bom',
  REGULAR: 'Regular',
  AVARIADO: 'Avariado',
  INSERVIVEL: 'Inservível'
};

const LOTACAO_LABELS: Record<string, string> = {
  DEPOSITO: 'Depósito Central',
  ESCOLA: 'Escola',
  SETOR_SEDE: 'Setor SMEB',
  EXTERNO_MANUTENCAO: 'Manutenção Externa',
  BAIXADO: 'Baixado'
};

const MOV_LABELS: Record<string, string> = {
  ENTRADA_DEPOSITO: 'Entrada no Depósito',
  REPOSICAO_CONSUMIVEL: 'Reposição de Estoque',
  SAIDA_ESCOLA: 'Saída p/ Escola',
  SAIDA_SETOR: 'Saída p/ Setor',
  EMPRESTIMO: 'Empréstimo Patrimonial',
  TRANSFERENCIA: 'Transferência entre Locais',
  RETORNO_DEPOSITO: 'Devolução ao Depósito',
  ENVIO_MANUTENCAO: 'Envio Manutenção',
  RETORNO_MANUTENCAO: 'Retorno Manutenção',
  ATUALIZACAO_ESTADO: 'Atualização de Estado',
  BAIXA_PATRIMONIAL: 'Baixa Patrimonial'
};

const ANEXO_LABELS: Record<string, string> = {
  FOTO_ENTRADA: 'Foto Entrada',
  FOTO_ENTREGA: 'Foto Entrega',
  FOTO_AVARIA: 'Foto Avaria',
  TERMO_ENTREGA_DOCS: 'Termo Google Docs',
  TERMO_ASSINADO_SCAN: 'Termo Assinado',
  NOTA_FISCAL: 'Nota Fiscal',
  LAUDO: 'Laudo Técnico',
  OUTRO: 'Outro'
};

const state = {
  mounted: false,
  tab: 'itens' as 'itens' | 'consumiveis' | 'historico' | 'pendencias-chamados',
  itens: [] as InventarioItem[],
  lotes: [] as InventarioLote[],
  movs: [] as InventarioMovimentacao[],
  anexos: [] as InventarioAnexo[],
  trocasChamados: [] as ChamadoTrocaPatrimonialRegistro[],
  materiaisChamados: [] as ChamadoMaterialRegistro[],
  f15BackendNotice: '' as string,
  desfechoTarget: null as ChamadoTrocaPatrimonialRegistro | null,
  saidaChamadoTarget: null as ChamadoMaterialRegistro | null,
  escolas: [] as EscolaRef[],
  selectedIds: new Set<string>(),
  cartUnitarioIds: [] as string[],
  cartConsumiveis: [] as Array<{ loteId: string; quantidade: number }>,
  excluirTarget: null as null | { tipo: 'ITEM' | 'LOTE'; id: string; codigo: string; nome: string; avisoExtra?: string },
  dossieItem: null as InventarioItem | null,
  stopCameraFn: null as null | (() => void),
  lastQrHandled: ''
};

function esc(val: unknown): string {
  const fn = (window as any).OlymposApp?.escapeHtml;
  if (typeof fn === 'function') return fn(val);
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg: string, isErr = false): void {
  const fn = (window as any).OlymposApp?.showToast;
  if (typeof fn === 'function') {
    fn(msg, isErr);
  }
}

function getSb(): any {
  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb) throw new Error('Supabase não inicializado.');
  return sb;
}

function temPerm(perm: string): boolean {
  const rbac = (window as any).OlymposRbac;
  return Boolean(rbac && typeof rbac.temPermissao === 'function' && rbac.temPermissao(perm));
}

function podeExcluirModerador(): boolean {
  const rbac = (window as any).OlymposRbac;
  return temPerm('inventario.excluir') && Boolean(rbac && typeof rbac.isModerador === 'function' && rbac.isModerador());
}

function getHashQrCodigo(): string {
  const hash = String(window.location.hash || '');
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return '';
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  const raw = params.get('item') || params.get('codigo') || params.get('lote') || '';
  return extrairCodigoDeLeituraQr(raw);
}

function fmtDataBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const s = String(iso).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

function fmtDataHoraBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
}

function badgeStatusHtml(status: string): string {
  const label = STATUS_LABELS[status] || (status === 'EM_USO' ? 'Em uso' : status);
  const cls =
    status === 'EM_ESTOQUE'
      ? 'status-badge success'
      : status === 'ALOCADO' || status === 'EM_USO'
      ? 'status-badge info'
      : status === 'EM_MANUTENCAO'
      ? 'status-badge warning'
      : 'status-badge danger';
  return `<span class="${cls}">${esc(label)}</span>`;
}

function badgeEstadoHtml(estado: string): string {
  const label = ESTADO_LABELS[estado] || estado;
  const cls =
    estado === 'NOVO' || estado === 'BOM'
      ? 'status-badge success'
      : estado === 'REGULAR'
      ? 'status-badge warning'
      : 'status-badge danger';
  return `<span class="${cls}">${esc(label)}</span>`;
}

function openModal(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (id === 'modalInventarioQrScanner' && !el.dataset.invCloseBound) {
    el.dataset.invCloseBound = '1';
    el.addEventListener('close', () => {
      pararCameraScanner();
    });
  }
  openDialogModal(el);
  (window as any).OlymposRbac?.aplicarAtributosPermissaoDom?.(el);
}

function closeModal(id: string): void {
  const el = document.getElementById(id);
  if (el) closeDialogModal(el);
  if (id === 'modalInventarioQrScanner') {
    pararCameraScanner();
  }
}

function pararCameraScanner(): void {
  if (state.stopCameraFn) {
    try {
      state.stopCameraFn();
    } catch {
      // ignore stop errors
    }
    state.stopCameraFn = null;
  }
  const video = document.getElementById('invScannerVideo');
  const btn = document.getElementById('btnInvScannerCameraToggle');
  if (video) video.classList.add('hidden');
  if (btn) btn.textContent = 'Ativar Câmera';
}

async function carregarCatalogoEscolas(): Promise<void> {
  const map = new Map<string, EscolaRef>();
  try {
    const seeds = await ensureEscolasSeedData();
    if (Array.isArray(seeds)) {
      seeds.forEach((e: any) => {
        const id = String(e.id || e.inep || '').trim();
        if (!id || !e.nome) return;
        map.set(id, {
          id,
          inep: String(e.inep || id),
          nome: String(e.nome),
          diretor: String(e.diretor || e.gestor || ''),
          zona: String(e.zona || '')
        });
      });
    }
  } catch {
    // continua com fallback do banco
  }

  try {
    const sb = getSb();
    const { data } = await sb
      .from('escolas')
      .select('id,inep,nome,diretor,zona')
      .order('nome', { ascending: true });
    if (Array.isArray(data)) {
      data.forEach((e: any) => {
        const id = String(e.id || '').trim();
        if (!id || !e.nome) return;
        const prev = map.get(id);
        map.set(id, {
          id,
          inep: String(e.inep || prev?.inep || ''),
          nome: String(e.nome),
          diretor: String(e.diretor || prev?.diretor || ''),
          zona: String(e.zona || prev?.zona || '')
        });
      });
    }
  } catch {
    // usa seed se leitura direta de escolas falhar
  }

  state.escolas = Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  popularSelectsEscolasESetores();
}

function popularSelectsEscolasESetores(): void {
  const escolaSel = document.getElementById('invMovEscolaSelect') as HTMLSelectElement | null;
  if (escolaSel) {
    escolaSel.innerHTML =
      '<option value="">Selecione a escola...</option>' +
      state.escolas
        .map(
          (e) =>
            `<option value="${esc(e.id)}">${esc(e.nome)}${e.inep ? ` (INEP ${esc(e.inep)})` : ''}</option>`
        )
        .join('');
    void enhanceSearchableSelect(escolaSel, { placeholder: 'Buscar escola...' });
  }

  const datalist = document.getElementById('invEscolasDatalist');
  if (datalist) {
    const setoresObj: Record<string, any> = (window as any).OlymposRbac?.SETORES_ORGANIZACIONAIS || {};
    const optionsEscolas = state.escolas.map((e) => `<option value="${esc(e.nome)}"></option>`).join('');
    const optionsSetores = Object.values(setoresObj)
      .map((s: any) => `<option value="${esc(s?.nome || s?.codigo || '')}"></option>`)
      .join('');
    datalist.innerHTML = optionsEscolas + optionsSetores;
  }

  const setorSel = document.getElementById('invMovSetorSelect') as HTMLSelectElement | null;
  if (setorSel) {
    const setoresObj: Record<string, any> = (window as any).OlymposRbac?.SETORES_ORGANIZACIONAIS || {};
    const setores = Object.entries(setoresObj);
    setorSel.innerHTML =
      '<option value="">Selecione o setor...</option>' +
      setores
        .map(([code, meta]) => `<option value="${esc(code)}">${esc(meta?.nome || code)}</option>`)
        .join('');
    void enhanceSearchableSelect(setorSel, { placeholder: 'Buscar setor...' });
  }
}

async function consultarQrPublico(rawCodigo: string): Promise<void> {
  const code = extrairCodigoDeLeituraQr(rawCodigo);
  const bodyEl = document.getElementById('invPublicQrCardBody');
  const inputEl = document.getElementById('invPublicQrInput') as HTMLInputElement | null;
  if (inputEl && code) inputEl.value = code;
  if (!bodyEl) return;

  if (!code) {
    bodyEl.innerHTML = `
      <div class="inv-meta-item">
        <small>Conferência Patrimonial</small>
        <strong>Informe ou leia um código patrimonial para exibir a ficha pública.</strong>
      </div>`;
    return;
  }

  bodyEl.innerHTML = `<div class="inv-meta-item"><small>Consultando...</small><strong>Verificando registro ${esc(code)} na base SMEB...</strong></div>`;
  try {
    const sb = getSb();
    const { data, error } = await sb.rpc('rpc_inventario_consultar_qr_publico', { p_codigo: code });
    if (error) throw error;
    if (!data || data.encontrado !== true) {
      bodyEl.innerHTML = `
        <div class="inv-meta-item">
          <small>Código não encontrado</small>
          <strong>Nenhum bem ou lote localizado para o identificador ${esc(code)}.</strong>
        </div>`;
      return;
    }

    const isCons = data.tipo_registro === 'CONSUMIVEL';
    const metaCards = [
      { k: 'Código SMEB', v: data.codigo || code },
      { k: 'Nome do Bem', v: data.nome || '—' },
      { k: 'Categoria', v: CATEGORIA_LABELS[data.categoria] || data.categoria || '—' },
      { k: 'Marca / Modelo', v: data.marca_modelo || 'Não informado' },
      { k: 'Estado / Conservação', v: isCons ? `${data.saldo_atual_deposito ?? 0} ${data.unidade_medida || 'UN'} em depósito` : ESTADO_LABELS[data.estado_conservacao] || data.estado_conservacao || '—' },
      { k: 'Status', v: isCons ? 'Consumível Controlado' : STATUS_LABELS[data.status] || data.status || '—' },
      { k: 'Lotação Atual', v: `${data.lotacao_atual_nome || 'Depósito Central SMEB'}${data.ambiente_detalhe ? ` • ${data.ambiente_detalhe}` : ''}` },
      { k: 'Lotação Anterior', v: data.lotacao_anterior_nome || 'Sem movimentação anterior' },
      { k: 'Entrada no Depósito', v: fmtDataBr(data.data_entrada_deposito) },
      { k: 'Última Saída / Mov.', v: data.data_saida_deposito ? fmtDataBr(data.data_saida_deposito) : fmtDataHoraBr(data.data_ultima_movimentacao) }
    ];

    if (data.tombamento_prefeitura) {
      metaCards.splice(1, 0, { k: 'Tombamento Prefeitura', v: data.tombamento_prefeitura });
    }

    bodyEl.innerHTML = `
      <div class="inv-meta-grid">
        ${metaCards
          .map(
            (m) => `
          <div class="inv-meta-item">
            <small>${esc(m.k)}</small>
            <strong>${esc(m.v)}</strong>
          </div>`
          )
          .join('')}
      </div>
      <p class="inv-submeta" style="margin-top: 0.75rem;">
        Visualização pública enxuta. Notas fiscais, valores, fornecedores, fotos no Drive e registro de entrega requerem acesso autenticado do setor Administrativo/Gabinete.
      </p>`;
  } catch {
    bodyEl.innerHTML = '<div class="inv-meta-item" role="alert"><small>Consulta indisponível</small><strong>Não foi possível consultar este código. Tente novamente em instantes.</strong></div>';
  }
}

async function carregarDadosCompletos(): Promise<void> {
  const sb = getSb();
  const [itensRes, lotesRes, movsRes, anexosRes] = await Promise.all([
    sb.from('inventario_itens').select('*').order('atualizado_em', { ascending: false }).limit(800),
    sb.from('inventario_catalogo_lotes').select('*').order('criado_em', { ascending: false }).limit(400),
    sb.from('inventario_movimentacoes').select('*').order('realizado_em', { ascending: false }).limit(400),
    sb.from('inventario_anexos').select('*').order('criado_em', { ascending: false }).limit(500)
  ]);

  if (itensRes.error) throw itensRes.error;
  if (lotesRes.error) throw lotesRes.error;
  if (movsRes.error) throw movsRes.error;
  if (anexosRes.error) throw anexosRes.error;

  state.itens = Array.isArray(itensRes.data) ? itensRes.data : [];
  state.lotes = Array.isArray(lotesRes.data) ? lotesRes.data : [];
  state.movs = Array.isArray(movsRes.data) ? movsRes.data : [];
  state.anexos = Array.isArray(anexosRes.data) ? anexosRes.data : [];

  // Onda F15: carrega filas de trocas patrimoniais e materiais em chamados (degradação graciosa antes da B4).
  const [trocasRes, matChamadosRes] = await Promise.all([
    sb.from('chamados_trocas_patrimoniais').select('*').order('criado_em', { ascending: false }).limit(200),
    sb.from('chamados_materiais_almoxarifado').select('*').order('solicitado_em', { ascending: false }).limit(200),
  ]);
  const avisos: string[] = [];
  if (trocasRes?.error) {
    state.trocasChamados = [];
    avisos.push(traduzirErroSqlB4(trocasRes.error, 'troca').mensagem);
  } else {
    state.trocasChamados = Array.isArray(trocasRes?.data) ? trocasRes.data : [];
  }
  if (matChamadosRes?.error) {
    state.materiaisChamados = [];
    const msg = traduzirErroSqlB4(matChamadosRes.error, 'materiais').mensagem;
    if (!avisos.includes(msg)) avisos.push(msg);
  } else {
    state.materiaisChamados = Array.isArray(matChamadosRes?.data) ? matChamadosRes.data : [];
  }
  state.f15BackendNotice = avisos.join(' ');

  atualizarBadgePendenciasChamados();
  popularFiltroCategorias();
  atualizarKpis();
  renderAllTables();
}

function atualizarBadgePendenciasChamados(): void {
  const badge = document.getElementById('invTabTrocasBadge');
  if (!badge) return;
  const trocasPend = state.trocasChamados.filter((t) => t.status_confirmacao === 'PENDENTE_CONFIRMACAO').length;
  const matPend = state.materiaisChamados.filter(
    (m) => m.status_material === 'RESERVADO' || m.status_material === 'FALTA_ESTOQUE',
  ).length;
  const total = trocasPend + matPend;
  badge.textContent = String(total);
  badge.classList.toggle('hidden', total === 0);
}

function popularFiltroCategorias(): void {
  const sel = document.getElementById('invFilterCategoria') as HTMLSelectElement | null;
  if (!sel) return;
  const savedCat = loadModuleFilters('inventario')?.categoria || '';
  const current = sel.value || savedCat;
  const cats = new Set<string>();
  state.itens.forEach((i) => cats.add(i.categoria));
  state.lotes.forEach((l) => cats.add(l.categoria));
  const list = Array.from(cats).filter(Boolean).sort();
  sel.innerHTML =
    '<option value="">Categoria: Todas</option>' +
    list.map((c) => `<option value="${esc(c)}">${esc(CATEGORIA_LABELS[c] || c)}</option>`).join('');
  if (current && list.includes(current)) {
    sel.value = current;
  }
}

function atualizarKpis(): void {
  const totalItens = state.itens.length;
  const emDeposito = state.itens.filter((i) => i.status_item === 'EM_ESTOQUE').length;
  const alocados = state.itens.filter((i) => i.status_item === 'ALOCADO' || i.status_item === 'EM_MANUTENCAO').length;
  const consumiveis = state.lotes.filter((l) => l.modo_rastreio === 'CONSUMIVEL_QUANTITATIVO');
  const alertasMinimo = consumiveis.filter((l) => calcularSaldoDisponivelLote(l).abaixo_minimo).length;

  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('invKpiTotalItens', String(totalItens));
  setText('invKpiEmDeposito', String(emDeposito));
  setText('invKpiAlocados', String(alocados));
  setText('invKpiConsumiveisBaixos', String(alertasMinimo));
  setText('invKpiConsumiveisSub', `${consumiveis.length} ${consumiveis.length === 1 ? 'lote monitorado' : 'lotes monitorados'}`);
}

function getItensFiltrados(): InventarioItem[] {
  const q = ((document.getElementById('invSearchInput') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
  const status = (document.getElementById('invFilterStatus') as HTMLSelectElement | null)?.value || '';
  const cat = (document.getElementById('invFilterCategoria') as HTMLSelectElement | null)?.value || '';
  const lot = (document.getElementById('invFilterLotacao') as HTMLSelectElement | null)?.value || '';
  const est = (document.getElementById('invFilterEstado') as HTMLSelectElement | null)?.value || '';

  return state.itens.filter((item) => {
    if (status && item.status_item !== status) return false;
    if (cat && item.categoria !== cat) return false;
    if (lot && item.lotacao_atual_tipo !== lot) return false;
    if (est && item.estado_conservacao !== est) return false;
    if (q) {
      const hay = [
        item.codigo_unico,
        item.tombamento_prefeitura,
        item.numero_serie,
        item.nome_detalhado,
        item.marca_modelo,
        item.lotacao_atual_nome,
        item.lotacao_anterior_nome,
        item.responsavel_atual_nome
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function atualizarBatchBar(): void {
  const bar = document.getElementById('invBatchBar');
  const txt = document.getElementById('invBatchCountText');
  if (!bar || !txt) return;
  const count = state.selectedIds.size;
  txt.textContent = `${count} item(ns) selecionado(s)`;
  bar.classList.toggle('hidden', count === 0);
}

function limparFiltrosInventario(): void {
  ['invSearchInput', 'invFilterStatus', 'invFilterCategoria', 'invFilterLotacao', 'invFilterEstado'].forEach((id) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = '';
  });
  renderAllTables();
}

function restaurarFiltrosInventario(): void {
  const saved = loadModuleFilters('inventario');
  if (!saved) return;
  const map: Array<[string, string]> = [
    ['invSearchInput', saved.q || ''],
    ['invFilterStatus', saved.status || ''],
    ['invFilterCategoria', saved.categoria || ''],
    ['invFilterLotacao', saved.lotacao || ''],
    ['invFilterEstado', saved.estado || ''],
  ];
  map.forEach(([id, val]) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el && val) el.value = val;
  });
}

function sincronizarChipsInventario(resultCount: number): void {
  const q = ((document.getElementById('invSearchInput') as HTMLInputElement | null)?.value || '').trim();
  const status = (document.getElementById('invFilterStatus') as HTMLSelectElement | null)?.value || '';
  const categoria = (document.getElementById('invFilterCategoria') as HTMLSelectElement | null)?.value || '';
  const lotacao = (document.getElementById('invFilterLotacao') as HTMLSelectElement | null)?.value || '';
  const estado = (document.getElementById('invFilterEstado') as HTMLSelectElement | null)?.value || '';

  const nextState: Record<string, string> = {};
  if (q) nextState.q = q;
  if (status) nextState.status = status;
  if (categoria) nextState.categoria = categoria;
  if (lotacao) nextState.lotacao = lotacao;
  if (estado) nextState.estado = estado;
  saveModuleFilters('inventario', nextState);

  const chips: ActiveFilterChip[] = [];
  if (q) chips.push({ key: 'q', label: 'Busca', value: q });
  if (status) chips.push({ key: 'status', label: 'Status', value: STATUS_LABELS[status] || status });
  if (categoria) chips.push({ key: 'categoria', label: 'Categoria', value: CATEGORIA_LABELS[categoria] || categoria });
  if (lotacao) chips.push({ key: 'lotacao', label: 'Lotação', value: LOTACAO_LABELS[lotacao] || lotacao });
  if (estado) chips.push({ key: 'estado', label: 'Conservação', value: ESTADO_LABELS[estado] || estado });

  renderActiveFilterChips(
    document.getElementById('invActiveFilterChips'),
    chips,
    (key) => {
      const fieldMap: Record<string, string> = {
        q: 'invSearchInput',
        status: 'invFilterStatus',
        categoria: 'invFilterCategoria',
        lotacao: 'invFilterLotacao',
        estado: 'invFilterEstado',
      };
      const el = document.getElementById(fieldMap[key]) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = '';
      renderAllTables();
    },
    limparFiltrosInventario,
    `${resultCount} item(ns)`,
  );
}

function renderTabelaItens(): void {
  const tbody = document.getElementById('invItensTbody');
  if (!tbody) return;
  const rows = getItensFiltrados();
  if (state.tab === 'itens') sincronizarChipsInventario(rows.length);
  else document.getElementById('invActiveFilterChips')?.classList.add('hidden');
  const podeMovimentar = temPerm('inventario.movimentar');
  const podeExcluir = podeExcluirModerador();

  if (rows.length === 0) {
    renderTableEmptyState(tbody, {
      colspan: 10,
      icon: 'box',
      title: state.itens.length ? 'Nenhum bem encontrado' : 'Nenhum bem cadastrado',
      description: state.itens.length ? 'Revise os filtros aplicados.' : 'Os bens aparecerão aqui após o registro de entrada.',
      ...(state.itens.length ? { actionLabel: 'Limpar filtros', onAction: limparFiltrosInventario } : {}),
    });
  } else {
    tbody.innerHTML = rows
      .map((it) => {
        const checked = state.selectedIds.has(it.id) ? 'checked' : '';
        const anexosCount = state.anexos.filter((a) => a.item_id === it.id).length;
        return `
        <tr>
          <td>
            <input type="checkbox" class="inv-row-check" data-id="${esc(it.id)}" ${checked} aria-label="Selecionar ${esc(it.codigo_unico)}" />
          </td>
          <td data-sort-value="${esc(it.codigo_unico)}">
            <span class="inv-code-pill">${esc(it.codigo_unico)}</span>
            <olympos-copy-chip value="${esc(it.codigo_unico)}" label="Copiar"></olympos-copy-chip>
            ${it.tombamento_prefeitura ? `<div class="inv-submeta">Tomb.: ${esc(it.tombamento_prefeitura)}</div>` : ''}
          </td>
          <td>
            <strong>${esc(it.nome_detalhado)}</strong>
            <div class="inv-submeta">
              ${esc(it.marca_modelo || it.descricao || 'Sem detalhes adicionais')}
              ${anexosCount > 0 ? ` • 📎 ${anexosCount}` : ''}
            </div>
          </td>
          <td>${esc(CATEGORIA_LABELS[it.categoria] || it.categoria)}</td>
          <td>${badgeEstadoHtml(it.estado_conservacao)}</td>
          <td>${badgeStatusHtml(it.status_item)}</td>
          <td>
            <strong>${esc(it.lotacao_atual_nome)}</strong>
            ${it.ambiente_detalhe ? `<div class="inv-submeta">${esc(it.ambiente_detalhe)}</div>` : ''}
          </td>
          <td>${esc(it.lotacao_anterior_nome || '—')}</td>
          <td data-sort-value="${esc(it.data_entrada_deposito || '')}">
            <div>Ent.: ${esc(fmtDataBr(it.data_entrada_deposito))}</div>
            <div class="inv-submeta">Saída: ${esc(fmtDataBr(it.data_saida_deposito))}</div>
          </td>
          <td>
            <div class="inv-header-actions">
              <button type="button" class="btn btn-secondary btn-sm inv-btn-dossie" data-id="${esc(it.id)}">Dossiê / QR</button>
              ${
                podeMovimentar
                  ? `<button type="button" class="btn btn-primary btn-sm inv-btn-mover" data-id="${esc(it.id)}">Movimentar</button>`
                  : ''
              }
              ${
                podeExcluir
                  ? `<button type="button" class="btn btn-danger btn-sm inv-btn-excluir-item" data-id="${esc(it.id)}">Excluir</button>`
                  : ''
              }
            </div>
          </td>
        </tr>`;
      })
      .join('');
  }

  enhanceTable(document.getElementById('invItensTable') as HTMLTableElement | null);
  atualizarBatchBar();
}

function renderTabelaLotes(): void {
  const tbody = document.getElementById('invLotesTbody');
  if (!tbody) return;
  const q = ((document.getElementById('invSearchInput') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
  const cat = (document.getElementById('invFilterCategoria') as HTMLSelectElement | null)?.value || '';
  const podeMovimentar = temPerm('inventario.movimentar');
  const podeExcluir = podeExcluirModerador();

  const rows = state.lotes.filter((l) => {
    if (cat && l.categoria !== cat) return false;
    if (q) {
      const hay = [l.codigo_lote, l.nome_item, l.marca_modelo, l.fornecedor_origem, l.documento_entrada]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (rows.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="9" style="text-align:center; padding: 1.5rem; color: var(--text-muted);">Nenhum lote ou consumível registrado ainda.</td></tr>';
  } else {
    tbody.innerHTML = rows
      .map((l) => {
        const isCons = l.modo_rastreio === 'CONSUMIVEL_QUANTITATIVO';
        const saldo = calcularSaldoDisponivelLote(l);
        const alerta = isCons && saldo.abaixo_minimo;
        return `
        <tr>
          <td><span class="inv-code-pill">${esc(l.codigo_lote)}</span></td>
          <td><span class="status-badge ${isCons ? 'warning' : 'info'}">${isCons ? 'Consumível' : 'Unitário'}</span></td>
          <td>
            <strong>${esc(l.nome_item)}</strong>
            <div class="inv-submeta">${esc(l.marca_modelo || l.fornecedor_origem || l.documento_entrada || '—')}</div>
          </td>
          <td>${esc(CATEGORIA_LABELS[l.categoria] || l.categoria)}</td>
          <td>${esc(l.quantidade_entrada)} ${esc(l.unidade_medida)}</td>
          <td>
            <div class="f15-saldo-breakdown">
              <strong class="${alerta ? 'text-danger' : ''}">${esc(saldo.saldo_disponivel)} ${esc(l.unidade_medida)} disponível</strong>
              ${
                isCons
                  ? `<span class="f15-saldo-sub">Físico: ${esc(saldo.saldo_fisico)} ${esc(l.unidade_medida)}</span>` +
                    (saldo.saldo_reservado > 0
                      ? `<span class="f15-saldo-sub f15-saldo-sub--reservado">Reservado em chamados: ${esc(saldo.saldo_reservado)} ${esc(l.unidade_medida)}</span>`
                      : `<span class="f15-saldo-sub">Reservado: 0 ${esc(l.unidade_medida)}</span>`)
                  : ''
              }
              ${alerta ? '<div class="inv-submeta" style="color: var(--ol-danger);">Abaixo do mínimo (disponível)</div>' : ''}
            </div>
          </td>
          <td>${isCons ? `${esc(l.estoque_minimo)} ${esc(l.unidade_medida)}` : '—'}</td>
          <td data-sort-value="${esc(l.data_entrada_deposito)}">${esc(fmtDataBr(l.data_entrada_deposito))}</td>
          <td>
            <div class="inv-header-actions">
              ${
                isCons && podeMovimentar
                  ? `<button type="button" class="btn btn-primary btn-sm inv-btn-cons-cart" data-lote-id="${esc(l.id)}">+ Incluir na Saída</button>
                     <button type="button" class="btn btn-secondary btn-sm inv-btn-cons-mov" data-lote-id="${esc(l.id)}">Ajustar / Repor</button>`
                  : `<button type="button" class="btn btn-secondary btn-sm inv-btn-filtrar-lote" data-lote-id="${esc(l.id)}">Ver Itens</button>`
              }
              ${
                podeExcluir
                  ? `<button type="button" class="btn btn-danger btn-sm inv-btn-excluir-lote" data-lote-id="${esc(l.id)}">Excluir</button>`
                  : ''
              }
            </div>
          </td>
        </tr>`;
      })
      .join('');
  }
  enhanceTable(document.getElementById('invLotesTable') as HTMLTableElement | null);
}

function renderTabelaMovs(): void {
  const tbody = document.getElementById('invMovsTbody');
  if (!tbody) return;
  const q = ((document.getElementById('invSearchInput') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
  const itemById = new Map(state.itens.map((i) => [i.id, i]));
  const loteById = new Map(state.lotes.map((l) => [l.id, l]));
  const podeMovimentar = temPerm('inventario.movimentar');

  const rows = state.movs.filter((m) => {
    if (!q) return true;
    const it = m.item_id ? itemById.get(m.item_id) : undefined;
    const lt = m.lote_id ? loteById.get(m.lote_id) : undefined;
    const hay = [
      m.remessa_codigo,
      MOV_LABELS[m.tipo_movimentacao] || m.tipo_movimentacao,
      m.tipo_termo,
      m.origem_nome,
      m.destino_nome,
      m.destino_ambiente,
      m.recebido_por_nome,
      it?.codigo_unico,
      it?.nome_detalhado,
      lt?.codigo_lote,
      lt?.nome_item
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  if (rows.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="9" style="text-align:center; padding: 1.5rem; color: var(--text-muted);">Nenhuma movimentação encontrada para o filtro atual.</td></tr>';
  } else {
    tbody.innerHTML = rows
      .map((m) => {
        const it = m.item_id ? itemById.get(m.item_id) : undefined;
        const lt = m.lote_id ? loteById.get(m.lote_id) : undefined;
        const ref = it ? `${it.codigo_unico} • ${it.nome_detalhado}` : lt ? `${lt.codigo_lote} • ${lt.nome_item}` : 'Remessa';
        const isEntrada = m.tipo_movimentacao === 'ENTRADA_DEPOSITO' || m.tipo_movimentacao === 'REPOSICAO_CONSUMIVEL';
        const termoBadge = !isEntrada && m.tipo_termo
          ? `<div class="inv-submeta">Termo de ${m.tipo_termo === 'EMPRESTIMO' ? 'Empréstimo' : 'Entrega'}</div>`
          : '';
        const safeTermoUrl = sanitizeHref(m.termo_drive_url, '');
        let termoCell = '<span class="inv-submeta">—</span>';
        if (safeTermoUrl) {
          termoCell = `<a href="${esc(safeTermoUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Abrir Docs</a>`;
        } else if (podeMovimentar && !isEntrada) {
          termoCell = `<button type="button" class="btn btn-secondary btn-sm inv-btn-gerar-termo-retro" data-remessa="${esc(m.remessa_codigo)}">Gerar Termo</button>`;
        }
        return `
        <tr>
          <td data-sort-value="${esc(m.realizado_em)}">${esc(fmtDataHoraBr(m.realizado_em))}</td>
          <td>
            <span class="inv-code-pill">${esc(m.remessa_codigo)}</span>
            ${m.pendencia_id ? `<div class="inv-submeta"><span class="f15-badge f15-badge--info">Chamado #${esc(m.pendencia_id)}</span></div>` : ''}
          </td>
          <td>
            ${esc(MOV_LABELS[m.tipo_movimentacao] || m.tipo_movimentacao)}
            ${termoBadge}
          </td>
          <td>${esc(ref)}</td>
          <td>${esc(m.quantidade || 1)}</td>
          <td>${esc(m.origem_nome)}</td>
          <td>
            <strong>${esc(m.destino_nome)}</strong>
            ${m.destino_ambiente ? `<div class="inv-submeta">${esc(m.destino_ambiente)}</div>` : ''}
          </td>
          <td>${esc(m.recebido_por_nome || '—')}</td>
          <td>${termoCell}</td>
        </tr>`;
      })
      .join('');
  }
  enhanceTable(document.getElementById('invMovsTable') as HTMLTableElement | null);
}

function renderTabelaPendenciasChamados(): void {
  const noticeEl = document.getElementById('invF15BackendNotice');
  if (noticeEl) {
    noticeEl.textContent = state.f15BackendNotice;
    noticeEl.classList.toggle('hidden', !state.f15BackendNotice);
  }

  const itemById = new Map(state.itens.map((i) => [i.id, i]));
  const loteById = new Map(state.lotes.map((l) => [l.id, l]));
  const podeBaixar = temPerm('inventario.baixar_ajustar');
  const podeMovimentar = temPerm('inventario.movimentar');
  const podeReservar = temPerm('inventario.reservar_chamado') || podeMovimentar;
  const q = ((document.getElementById('invSearchInput') as HTMLInputElement | null)?.value || '').trim().toLowerCase();

  const trocasFiltradas = state.trocasChamados.filter((t) => {
    if (!q) return true;
    const def = itemById.get(t.item_defeituoso_id);
    const sub = t.item_substituto_id ? itemById.get(t.item_substituto_id) : undefined;
    const hay = [
      t.pendencia_id,
      t.codigo_inep,
      t.item_defeituoso_codigo || def?.codigo_unico,
      t.item_defeituoso_nome || def?.nome_detalhado,
      t.item_substituto_codigo || sub?.codigo_unico,
      t.item_substituto_nome || sub?.nome_detalhado,
      t.motivo_troca,
      t.laudo_tecnico,
      labelStatusTrocaPatrimonial(t.status_confirmacao),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const trocasBody = document.getElementById('invTrocasPendentesTbody');
  if (trocasBody) {
    if (trocasFiltradas.length === 0) {
      trocasBody.innerHTML =
        `<tr><td colspan="6" style="text-align:center;padding:1.25rem;color:var(--text-muted);">${q ? 'Nenhuma troca encontrada para a busca atual.' : 'Nenhuma troca patrimonial vinculada a chamados.'}</td></tr>`;
    } else {
      trocasBody.innerHTML = trocasFiltradas
        .map((t) => {
          const def = itemById.get(t.item_defeituoso_id);
          const sub = t.item_substituto_id ? itemById.get(t.item_substituto_id) : undefined;
          const badgeCls =
            t.status_confirmacao === 'PENDENTE_CONFIRMACAO'
              ? 'f15-badge--reservado'
              : t.status_confirmacao === 'BAIXA_CONFIRMADA'
                ? 'f15-badge--falta'
                : t.status_confirmacao === 'RETORNADO_ESTOQUE'
                  ? 'f15-badge--saida'
                  : 'f15-badge--muted';
          const podeConf = podeConfirmarDesfechoPatrimonial(podeBaixar, t.status_confirmacao);
          return `
            <tr>
              <td>
                <span class="inv-code-pill">${esc(t.item_defeituoso_codigo || def?.codigo_unico || t.item_defeituoso_id)}</span>
                <div class="inv-submeta">${esc(t.item_defeituoso_nome || def?.nome_detalhado || '—')}</div>
              </td>
              <td>${
                t.item_substituto_id
                  ? `<span class="inv-code-pill">${esc(t.item_substituto_codigo || sub?.codigo_unico || t.item_substituto_id)}</span><div class="inv-submeta">${esc(t.item_substituto_nome || sub?.nome_detalhado || '')}</div>`
                  : '<span class="inv-submeta">Sem substituto</span>'
              }</td>
              <td>
                <button type="button" class="btn btn-ghost btn-sm inv-btn-abrir-chamado" data-pendencia-id="${esc(t.pendencia_id)}">Abrir Chamado #${esc(t.pendencia_id)}</button>
                ${t.codigo_inep ? `<div class="inv-submeta">INEP ${esc(t.codigo_inep)}</div>` : ''}
              </td>
              <td>${esc(t.motivo_troca || '—')}${t.laudo_tecnico ? `<div class="inv-submeta"><strong>Laudo:</strong> ${esc(t.laudo_tecnico)}</div>` : ''}</td>
              <td><span class="f15-badge ${badgeCls}">${esc(labelStatusTrocaPatrimonial(t.status_confirmacao))}</span></td>
              <td>${
                podeConf
                  ? `<button type="button" class="btn btn-primary btn-sm inv-btn-confirmar-desfecho" data-troca-id="${esc(t.id)}">Confirmar Desfecho</button>`
                  : t.status_confirmacao === 'PENDENTE_CONFIRMACAO'
                    ? '<span class="inv-submeta">Requer inventario.baixar_ajustar</span>'
                    : '<span class="inv-submeta">Concluído</span>'
              }</td>
            </tr>
          `;
        })
        .join('');
    }
  }

  const materiaisFiltrados = state.materiaisChamados.filter((m) => {
    if (!q) return true;
    const lt = loteById.get(m.lote_id);
    const hay = [
      m.pendencia_id,
      m.codigo_lote || lt?.codigo_lote,
      m.nome_item || lt?.nome_item,
      m.remessa_codigo,
      m.recebido_por_nome,
      m.observacao,
      labelStatusMaterialChamado(m.status_material),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const matBody = document.getElementById('invMateriaisChamadosTbody');
  if (matBody) {
    if (materiaisFiltrados.length === 0) {
      matBody.innerHTML =
        `<tr><td colspan="6" style="text-align:center;padding:1.25rem;color:var(--text-muted);">${q ? 'Nenhuma reserva ou falta encontrada para a busca atual.' : 'Nenhuma reserva ou falta de material registrada em chamados.'}</td></tr>`;
    } else {
      matBody.innerHTML = materiaisFiltrados
        .map((m) => {
          const lt = loteById.get(m.lote_id);
          const un = m.unidade_medida || lt?.unidade_medida || 'UN';
          const saldoDisp = lt ? calcularSaldoDisponivelLote(lt).saldo_disponivel : 0;
          const badgeCls =
            m.status_material === 'FALTA_ESTOQUE'
              ? 'f15-badge--falta'
              : m.status_material === 'RESERVADO'
                ? 'f15-badge--reservado'
                : m.status_material === 'SAIDA_EFETIVADA'
                  ? 'f15-badge--saida'
                  : 'f15-badge--muted';
          const podeSaida = podeMovimentar && m.status_material === 'RESERVADO';
          const podePromover =
            podeReservar &&
            m.status_material === 'FALTA_ESTOQUE' &&
            saldoDisp >= m.quantidade_solicitada;
          return `
            <tr>
              <td>
                <span class="inv-code-pill">${esc(m.codigo_lote || lt?.codigo_lote || m.lote_id)}</span>
                <div class="inv-submeta">${esc(m.nome_item || lt?.nome_item || 'Material')}</div>
              </td>
              <td><button type="button" class="btn btn-ghost btn-sm inv-btn-abrir-chamado" data-pendencia-id="${esc(m.pendencia_id)}">Abrir Chamado #${esc(m.pendencia_id)}</button></td>
              <td>${esc(m.quantidade_solicitada)} ${esc(un)}${m.status_material === 'FALTA_ESTOQUE' && lt ? `<div class="inv-submeta">Disp.: ${esc(saldoDisp)} ${esc(un)}</div>` : ''}</td>
              <td><span class="f15-badge ${badgeCls}">${esc(labelStatusMaterialChamado(m.status_material))}</span></td>
              <td>${m.remessa_codigo ? `<span class="inv-code-pill">${esc(m.remessa_codigo)}</span>` : '—'}${m.recebido_por_nome ? `<div class="inv-submeta">${esc(m.recebido_por_nome)}</div>` : ''}</td>
              <td>${
                podeSaida
                  ? `<button type="button" class="btn btn-primary btn-sm inv-btn-efetivar-saida-fila" data-registro-id="${esc(m.id)}">Efetivar Saída</button>`
                  : podePromover
                    ? `<button type="button" class="btn btn-secondary btn-sm inv-btn-promover-falta-fila" data-registro-id="${esc(m.id)}">Promover p/ Reserva</button>`
                    : '<span class="inv-submeta">—</span>'
              }</td>
            </tr>
          `;
        })
        .join('');
    }
  }
}

function renderAllTables(): void {
  renderTabelaItens();
  renderTabelaLotes();
  renderTabelaMovs();
  renderTabelaPendenciasChamados();
}

function switchTab(tab: 'itens' | 'consumiveis' | 'historico' | 'pendencias-chamados'): void {
  state.tab = tab;
  for (const id of ['invFilterStatus', 'invFilterLotacao', 'invFilterEstado', 'invFilterCategoria']) {
    const wrapper = document.getElementById(id)?.parentElement;
    wrapper?.classList.toggle(
      'hidden',
      tab === 'historico' || tab === 'pendencias-chamados' || (tab === 'consumiveis' && id !== 'invFilterCategoria'),
    );
  }
  const pesquisa = document.querySelector<HTMLInputElement>('#invSearchInput');
  if (pesquisa) pesquisa.placeholder = tab === 'itens' ? 'Código, bem ou escola' : tab === 'historico' ? 'Buscar movimentação' : tab === 'pendencias-chamados' ? 'Buscar trocas e reservas' : 'Código, lote ou fornecedor';
  document.querySelectorAll<HTMLButtonElement>('[data-inv-tab]').forEach((btn) => {
    const active = btn.dataset.invTab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.getElementById('invTabItens')?.classList.toggle('hidden', tab !== 'itens');
  document.getElementById('invTabConsumiveis')?.classList.toggle('hidden', tab !== 'consumiveis');
  document.getElementById('invTabHistorico')?.classList.toggle('hidden', tab !== 'historico');
  document.getElementById('invTabPendenciasChamados')?.classList.toggle('hidden', tab !== 'pendencias-chamados');
  renderAllTables();
}

function abrirModalEntrada(): void {
  const form = document.getElementById('formInvEntrada') as HTMLFormElement | null;
  if (form) form.reset();
  const dataEl = document.getElementById('invEntradaData') as HTMLInputElement | null;
  if (dataEl) {
    dataEl.value = new Date().toISOString().slice(0, 10);
  }
  atualizarCamposModoEntrada();
  window.OlymposDraftGuard?.bindFormDraft?.({
    key: 'inventario_entrada',
    title: 'Entrada de estoque em rascunho',
    route: 'inventario',
    fields: [{ id: 'invEntradaNome' }, { id: 'invEntradaMarca' }],
    bannerHostId: 'formInvEntrada',
    label: 'Rascunho de entrada no depósito restaurado automaticamente nesta sessão.',
  });
  openModal('modalInventarioEntrada');
}

function atualizarCamposModoEntrada(): void {
  const modo = (document.getElementById('invEntradaModo') as HTMLSelectElement | null)?.value || 'UNITARIO_CODIGO';
  const isCons = modo === 'CONSUMIVEL_QUANTITATIVO';
  document.getElementById('invEntradaConsumivelRow')?.classList.toggle('hidden', !isCons);
  document.getElementById('invEntradaUnitarioRow')?.classList.toggle('hidden', isCons);
  const hint = document.getElementById('invEntradaQtdHint');
  if (hint) {
    hint.textContent = isCons
      ? 'Material consumível: apenas 1 lote será criado com o saldo total informado.'
      : 'Para itens unitários: máx. 250 códigos únicos gerados por operação.';
  }
}

async function handleSubmitEntrada(e: Event): Promise<void> {
  e.preventDefault();
  const btn = document.getElementById('btnInvEntradaSubmit') as HTMLButtonElement | null;
  const modo = (document.getElementById('invEntradaModo') as HTMLSelectElement).value;
  const nome = (document.getElementById('invEntradaNome') as HTMLInputElement).value.trim();
  const categoria = (document.getElementById('invEntradaCategoria') as HTMLSelectElement).value;
  const qtd = Number((document.getElementById('invEntradaQtd') as HTMLInputElement).value || 1);
  const unidade = (document.getElementById('invEntradaUnidade') as HTMLInputElement).value.trim() || 'UN';
  const dataEntrada = (document.getElementById('invEntradaData') as HTMLInputElement).value;
  const marca = (document.getElementById('invEntradaMarca') as HTMLInputElement).value.trim();
  const fornecedor = (document.getElementById('invEntradaFornecedor') as HTMLInputElement).value.trim();
  const docEntrada = (document.getElementById('invEntradaDoc') as HTMLInputElement).value.trim();
  const descricao = (document.getElementById('invEntradaDescricao') as HTMLTextAreaElement).value.trim();
  const estado = (document.getElementById('invEntradaEstado') as HTMLSelectElement).value;
  const estoqueMin = Number((document.getElementById('invEntradaEstoqueMin') as HTMLInputElement).value || 0);
  const valorRaw = (document.getElementById('invEntradaValorUnit') as HTMLInputElement).value;
  const seriaisText = (document.getElementById('invEntradaSeriais') as HTMLTextAreaElement).value;
  const seriais = seriaisText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const fileEl = document.getElementById('invEntradaFotoFile') as HTMLInputElement | null;
  const fotoFile = fileEl?.files?.[0] || null;
  const fotoTipo = ((document.getElementById('invEntradaFotoTipo') as HTMLSelectElement).value || 'FOTO_ENTRADA') as InventarioTipoAnexo;

  if (modo === 'UNITARIO_CODIGO' && (qtd < 1 || qtd > 250)) {
    toast('Para bens unitários, informe entre 1 e 250 unidades por lote.', true);
    return;
  }
  if (modo === 'CONSUMIVEL_QUANTITATIVO' && (qtd < 1 || qtd > 5000)) {
    toast('Para consumíveis, informe entre 1 e 5.000 unidades por lançamento.', true);
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const sb = getSb();
    const { data, error } = await sb.rpc('rpc_inventario_registrar_entrada_lote', {
      p_payload: {
        modo_rastreio: modo,
        nome_item: nome,
        categoria,
        unidade_medida: unidade,
        quantidade: qtd,
        data_entrada_deposito: dataEntrada,
        marca_modelo: marca || null,
        fornecedor_origem: fornecedor || null,
        documento_entrada: docEntrada || null,
        descricao: descricao || null,
        estado_conservacao: estado || 'NOVO',
        estoque_minimo: estoqueMin,
        valor_unitario: valorRaw ? Number(valorRaw) : null,
        numeros_serie: seriais
      }
    });
    if (error) throw error;

    if (fotoFile && data?.lote_id) {
      try {
        await enviarAnexoInventarioDrive({
          file: fotoFile,
          loteId: data.lote_id,
          itemId: Array.isArray(data.itens_ids) && data.itens_ids.length === 1 ? data.itens_ids[0] : null,
          remessaCodigo: data.remessa_codigo || null,
          tipoAnexo: fotoTipo,
          codigoRef: data.codigo_lote || 'LOTE',
          legenda: `Entrada no depósito — ${nome}`
        });
      } catch (upErr: any) {
        toast(`Entrada salva (${data.codigo_lote}), mas o anexo no Drive falhou: ${upErr?.message || ''}`, true);
      }
    }

    window.OlymposDraftGuard?.clearDraft?.('inventario_entrada');
    closeModal('modalInventarioEntrada');
    toast(`Entrada registrada (${data?.codigo_lote || 'OK'}): ${qtd} ${unidade} adicionado(s).`);
    await carregarDadosCompletos();
  } catch (err: any) {
    toast(err?.message || 'Erro ao registrar entrada no inventário.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function atualizarDestinoMovUI(): void {
  const destTipo = (document.getElementById('invMovDestinoTipo') as HTMLSelectElement | null)?.value || 'ESCOLA';
  document.getElementById('invMovEscolaGroup')?.classList.toggle('hidden', destTipo !== 'ESCOLA');
  document.getElementById('invMovSetorGroup')?.classList.toggle('hidden', destTipo !== 'SETOR_SEDE');
  document
    .getElementById('invMovDestinoTextoGroup')
    ?.classList.toggle('hidden', destTipo === 'ESCOLA' || destTipo === 'SETOR_SEDE');

  const nomeEl = document.getElementById('invMovDestinoNome') as HTMLInputElement | null;
  if (nomeEl && destTipo === 'DEPOSITO') nomeEl.value = 'Depósito Central SMEB';
  if (nomeEl && destTipo === 'BAIXADO') nomeEl.value = 'Baixa Patrimonial Definitiva';
}

function popularPickersCarrinhoMov(): void {
  const unitSel = document.getElementById('invMovAddUnitarioSelect') as HTMLSelectElement | null;
  if (unitSel) {
    const escolhidos = new Set(state.cartUnitarioIds);
    const disponiveis = state.itens.filter((i) => !escolhidos.has(i.id) && i.status_item !== 'BAIXADO');
    unitSel.innerHTML =
      '<option value="">+ Selecione bem unitário disponível...</option>' +
      disponiveis
        .map(
          (i) =>
            `<option value="${esc(i.id)}">${esc(i.codigo_unico)} — ${esc(i.nome_detalhado)} (${esc(i.lotacao_atual_nome)})</option>`
        )
        .join('');
  }

  const consSel = document.getElementById('invMovAddConsumivelSelect') as HTMLSelectElement | null;
  if (consSel) {
    const disponiveisCons = state.lotes.filter(
      (l) => l.modo_rastreio === 'CONSUMIVEL_QUANTITATIVO' && calcularSaldoDisponivelLote(l).saldo_disponivel > 0
    );
    consSel.innerHTML =
      '<option value="">+ Selecione consumível em estoque...</option>' +
      disponiveisCons
        .map((l) => {
          const s = calcularSaldoDisponivelLote(l);
          return `<option value="${esc(l.id)}">${esc(l.codigo_lote)} — ${esc(l.nome_item)} (Disp.: ${esc(s.saldo_disponivel)} | Res.: ${esc(s.saldo_reservado)} ${esc(l.unidade_medida)})</option>`;
        })
        .join('');
  }
}

function renderCarrinhoMov(): void {
  const listEl = document.getElementById('invMovCartList');
  const resumo = document.getElementById('invMovResumoText');
  const unitRows = state.cartUnitarioIds
    .map((id) => state.itens.find((i) => i.id === id))
    .filter((i): i is InventarioItem => Boolean(i));
  const consRows = state.cartConsumiveis
    .map((entry) => ({ entry, lote: state.lotes.find((l) => l.id === entry.loteId) }))
    .filter((x): x is { entry: { loteId: string; quantidade: number }; lote: InventarioLote } => Boolean(x.lote));

  const totalTipos = unitRows.length + consRows.length;
  const totalUnidades = unitRows.length + consRows.reduce((acc, c) => acc + Math.max(1, Number(c.entry.quantidade || 1)), 0);

  if (resumo) {
    resumo.textContent =
      totalTipos === 0
        ? 'Nenhum item na remessa — adicione abaixo'
        : `${unitRows.length} bem(ns) unitário(s) + ${consRows.length} lote(s) consumível(eis) (${totalUnidades} un. total)`;
  }

  if (listEl) {
    if (totalTipos === 0) {
      listEl.innerHTML =
        '<div class="inv-submeta" style="padding: 0.4rem 0;">Selecione itens na tabela ou utilize os seletores acima para montar uma remessa multi-item.</div>';
    } else {
      const unitHtml = unitRows
        .map(
          (it) => `
          <div class="inv-cart-row">
            <div>
              <span class="inv-code-pill">${esc(it.codigo_unico)}</span>
              <strong style="margin-left: 0.45rem;">${esc(it.nome_detalhado)}</strong>
              <span class="inv-submeta" style="margin-left: 0.35rem;">(Origem: ${esc(it.lotacao_atual_nome)})</span>
            </div>
            <div class="inv-cart-row-actions">
              <span class="status-badge info">1 UN</span>
              <button type="button" class="btn btn-ghost btn-sm inv-cart-rm-unit" data-id="${esc(it.id)}">Remover</button>
            </div>
          </div>`
        )
        .join('');

      const consHtml = consRows
        .map(
          ({ entry, lote }) => `
          <div class="inv-cart-row">
            <div>
              <span class="inv-code-pill">${esc(lote.codigo_lote)}</span>
              <strong style="margin-left: 0.45rem;">${esc(lote.nome_item)}</strong>
              <span class="inv-submeta" style="margin-left: 0.35rem;">(Saldo: ${esc(lote.saldo_atual_deposito)} ${esc(lote.unidade_medida)})</span>
            </div>
            <div class="inv-cart-row-actions">
              <input
                type="number"
                class="form-input inv-cart-qty-input inv-cart-cons-qty"
                data-lote-id="${esc(lote.id)}"
                min="1"
                max="${Math.max(1, Number(lote.saldo_atual_deposito || 1))}"
                value="${esc(entry.quantidade)}"
                aria-label="Quantidade de ${esc(lote.nome_item)}"
              />
              <span class="inv-submeta">${esc(lote.unidade_medida)}</span>
              <button type="button" class="btn btn-ghost btn-sm inv-cart-rm-cons" data-lote-id="${esc(lote.id)}">Remover</button>
            </div>
          </div>`
        )
        .join('');

      listEl.innerHTML = unitHtml + consHtml;
    }
  }

  popularPickersCarrinhoMov();
}

function abrirModalMovimentar(
  itemIds: string[] = [],
  consumiveisInit: Array<{ loteId: string; quantidade: number }> = []
): void {
  const form = document.getElementById('formInvMov') as HTMLFormElement | null;
  if (form) form.reset();

  state.cartUnitarioIds = Array.from(new Set(itemIds.filter(Boolean)));
  state.cartConsumiveis = consumiveisInit
    .filter((c) => c && c.loteId && Number(c.quantidade) > 0)
    .map((c) => ({ loteId: c.loteId, quantidade: Number(c.quantidade) }));

  renderCarrinhoMov();
  atualizarDestinoMovUI();
  openModal('modalInventarioMovimentar');
}

async function handleSubmitMovimentar(e: Event): Promise<void> {
  e.preventDefault();
  if (state.cartUnitarioIds.length === 0 && state.cartConsumiveis.length === 0) {
    toast('Adicione ao menos 1 bem unitário ou 1 material consumível na remessa.', true);
    return;
  }
  const btn = document.getElementById('btnInvMovSubmit') as HTMLButtonElement | null;

  const tipoMov = (document.getElementById('invMovTipo') as HTMLSelectElement).value;
  const tipoTermoEl = document.getElementById('invMovTipoTermo') as HTMLSelectElement | null;
  const tipoTermo = (tipoTermoEl?.value || (tipoMov === 'EMPRESTIMO' ? 'EMPRESTIMO' : 'ENTREGA')).toUpperCase();
  const destTipo = (document.getElementById('invMovDestinoTipo') as HTMLSelectElement).value;
  const escolaId = (document.getElementById('invMovEscolaSelect') as HTMLSelectElement).value;
  const setorCode = (document.getElementById('invMovSetorSelect') as HTMLSelectElement).value;
  const destNomeManual = (document.getElementById('invMovDestinoNome') as HTMLInputElement).value.trim();
  const ambiente = (document.getElementById('invMovAmbiente') as HTMLInputElement).value.trim();
  const estado = (document.getElementById('invMovEstado') as HTMLSelectElement).value;
  const recebidoPor = (document.getElementById('invMovRecebidoPor') as HTMLInputElement).value.trim();
  const recebidoCargo = (document.getElementById('invMovRecebidoCargo') as HTMLInputElement).value.trim();
  const motivo = (document.getElementById('invMovMotivo') as HTMLTextAreaElement).value.trim();
  const fileEl = document.getElementById('invMovAnexoFile') as HTMLInputElement | null;
  const anexoFile = fileEl?.files?.[0] || null;
  const gerarTermo = (document.getElementById('invMovGerarTermo') as HTMLInputElement | null)?.checked ?? false;

  const escolaRef = state.escolas.find((es) => es.id === escolaId);
  const setoresObj: Record<string, any> = (window as any).OlymposRbac?.SETORES_ORGANIZACIONAIS || {};
  let destNome = destNomeManual;
  if (destTipo === 'ESCOLA') {
    if (!escolaRef) {
      toast('Selecione a escola de destino.', true);
      return;
    }
    destNome = escolaRef.nome;
  } else if (destTipo === 'SETOR_SEDE') {
    if (!setorCode) {
      toast('Selecione o setor da SMEB.', true);
      return;
    }
    destNome = setoresObj[setorCode]?.nome || setorCode;
  } else if (!destNome) {
    destNome = LOTACAO_LABELS[destTipo] || destTipo;
  }

  const targetItemsBefore = state.itens.filter((i) => state.cartUnitarioIds.includes(i.id));
  const origemNome = targetItemsBefore[0]?.lotacao_atual_nome || 'Depósito Central SMEB';

  if (btn) btn.disabled = true;
  try {
    const sb = getSb();
    const { data, error } = await sb.rpc('rpc_inventario_registrar_remessa_mista', {
      p_payload: {
        item_ids: state.cartUnitarioIds,
        consumiveis: state.cartConsumiveis.map((c) => ({
          lote_id: c.loteId,
          quantidade: Number(c.quantidade)
        })),
        tipo_movimentacao: tipoMov,
        tipo_termo: tipoTermo,
        destino_tipo: destTipo,
        destino_escola_id: destTipo === 'ESCOLA' ? escolaId : null,
        destino_setor_codigo: destTipo === 'SETOR_SEDE' ? setorCode : null,
        destino_nome: destNome,
        destino_ambiente: ambiente || null,
        estado_conservacao: estado || null,
        recebido_por_nome: recebidoPor || null,
        recebido_por_cargo: recebidoCargo || null,
        motivo_observacao: motivo || null
      }
    });
    if (error) throw error;

    const remessa = String(data?.remessa_codigo || '');
    if (anexoFile && remessa) {
      try {
        await enviarAnexoInventarioDrive({
          file: anexoFile,
          itemId: state.cartUnitarioIds.length === 1 && state.cartConsumiveis.length === 0 ? state.cartUnitarioIds[0] : null,
          remessaCodigo: remessa,
          tipoAnexo: 'FOTO_ENTREGA',
          codigoRef: remessa,
          legenda: `Entrega em ${destNome}`
        });
      } catch (upErr: any) {
        toast(`Movimentação concluída (${remessa}), mas anexo falhou: ${upErr?.message || ''}`, true);
      }
    }

    if (gerarTermo && remessa) {
      try {
        const session = (window as any).OlymposApp?.getSession?.();
        const itensTermo = Array.isArray(data?.itens_termo) && data.itens_termo.length > 0
          ? data.itens_termo
          : [
              ...targetItemsBefore.map((it) => ({
                modo: 'UNITARIO' as const,
                codigoUnico: it.codigo_unico,
                nomeDetalhado: it.nome_detalhado,
                marcaModelo: it.marca_modelo || '',
                numeroSerie: it.numero_serie || '',
                tombamento: it.tombamento_prefeitura || '',
                categoria: CATEGORIA_LABELS[it.categoria] || it.categoria,
                estadoConservacao: ESTADO_LABELS[estado || it.estado_conservacao] || it.estado_conservacao,
                quantidade: 1,
                unidade: 'UN'
              })),
              ...state.cartConsumiveis
                .map((c) => {
                  const lt = state.lotes.find((l) => l.id === c.loteId);
                  if (!lt) return null;
                  return {
                    modo: 'CONSUMIVEL' as const,
                    codigoUnico: lt.codigo_lote,
                    nomeDetalhado: lt.nome_item,
                    marcaModelo: lt.marca_modelo || '',
                    categoria: CATEGORIA_LABELS[lt.categoria] || lt.categoria,
                    estadoConservacao: 'NOVO',
                    quantidade: c.quantidade,
                    unidade: lt.unidade_medida || 'UN'
                  };
                })
                .filter((x): x is NonNullable<typeof x> => Boolean(x))
            ];

        const termoRes = await gerarTermoEntregaDrive({
          remessaCodigo: remessa,
          tipoMovimentacao: MOV_LABELS[tipoMov] || tipoMov,
          tipoTermo: tipoTermo === 'EMPRESTIMO' ? 'EMPRÉSTIMO' : 'ENTREGA',
          origemNome,
          destinoNome: destNome,
          destinoAmbiente: ambiente,
          destinoInep: escolaRef?.inep || '',
          recebidoPorNome: recebidoPor,
          recebidoPorCargo: recebidoCargo,
          motivoObservacao: motivo,
          operadorNome: session?.nome || session?.email || 'Servidor SMEB',
          itens: itensTermo
        });
        toast(`Remessa ${remessa} salva e Termo de ${tipoTermo === 'EMPRESTIMO' ? 'Empréstimo' : 'Entrega'} gerado no Google Docs!`, false);
        if (termoRes.docUrl) {
          window.open(termoRes.docUrl, '_blank', 'noopener,noreferrer');
        }
      } catch (termoErr: any) {
        toast(`Movimentação ${remessa} concluída (Termo Docs não gerado: ${termoErr?.message || ''})`, true);
      }
    } else {
      toast(`Movimentação concluída — Remessa ${remessa}.`);
    }

    state.selectedIds.clear();
    state.cartUnitarioIds = [];
    state.cartConsumiveis = [];
    closeModal('modalInventarioMovimentar');
    await carregarDadosCompletos();
  } catch (err: any) {
    toast(err?.message || 'Erro ao movimentar itens.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function abrirModalConsumivel(loteId: string): void {
  const lote = state.lotes.find((l) => l.id === loteId);
  if (!lote) return;
  const form = document.getElementById('formInvConsMov') as HTMLFormElement | null;
  if (form) form.reset();
  (document.getElementById('invConsLoteId') as HTMLInputElement).value = lote.id;
  const resEl = document.getElementById('invConsResumoText');
  if (resEl) {
    const s = calcularSaldoDisponivelLote(lote);
    resEl.textContent = `${lote.codigo_lote} — ${lote.nome_item} (Disponível: ${s.saldo_disponivel} | Físico: ${s.saldo_fisico} | Reservado: ${s.saldo_reservado} ${lote.unidade_medida})`;
  }
  openModal('modalInventarioConsumivelMov');
}

async function handleSubmitConsumivel(e: Event): Promise<void> {
  e.preventDefault();
  const btn = document.getElementById('btnInvConsSubmit') as HTMLButtonElement | null;
  const loteId = (document.getElementById('invConsLoteId') as HTMLInputElement).value;
  const tipo = (document.getElementById('invConsTipo') as HTMLSelectElement).value;
  const qtd = Number((document.getElementById('invConsQuantidade') as HTMLInputElement).value || 0);
  const destTipo = (document.getElementById('invConsDestinoTipo') as HTMLSelectElement).value;
  const destNome = (document.getElementById('invConsDestinoNome') as HTMLInputElement).value.trim();
  const recebedor = (document.getElementById('invConsRecebedor') as HTMLInputElement).value.trim();
  const obs = (document.getElementById('invConsObs') as HTMLTextAreaElement).value.trim();

  const lote = state.lotes.find((l) => l.id === loteId);
  if (lote && tipo !== 'REPOSICAO_CONSUMIVEL') {
    const saldo = calcularSaldoDisponivelLote(lote);
    if (qtd > saldo.saldo_disponivel) {
      toast(
        `Saldo disponível insuficiente (disponível: ${saldo.saldo_disponivel}; físico: ${saldo.saldo_fisico}; reservado em chamados: ${saldo.saldo_reservado}).`,
        true,
      );
      return;
    }
  }

  if (btn) btn.disabled = true;
  try {
    const sb = getSb();
    const { data, error } = await sb.rpc('rpc_inventario_movimentar_consumivel', {
      p_payload: {
        lote_id: loteId,
        tipo_movimentacao: tipo,
        quantidade: qtd,
        destino_tipo: destTipo,
        destino_nome: destNome,
        recebido_por_nome: recebedor || null,
        motivo_observacao: obs || null
      }
    });
    if (error) throw error;
    closeModal('modalInventarioConsumivelMov');
    toast(`Estoque atualizado — Remessa ${data?.remessa_codigo || ''} (Novo saldo: ${data?.saldo_atual_deposito ?? 0}).`);
    await carregarDadosCompletos();
  } catch (err: any) {
    toast(err?.message || 'Erro ao movimentar estoque de consumível.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function abrirDossieItem(item: InventarioItem): Promise<void> {
  state.dossieItem = item;
  const title = document.getElementById('modalInvDossieTitle');
  if (title) title.textContent = `Dossiê: ${item.codigo_unico} — ${item.nome_detalhado}`;
  const pill = document.getElementById('invDossieCodigoPill');
  if (pill) {
    pill.replaceChildren();
    const chip = document.createElement('olympos-copy-chip');
    chip.setAttribute('value', item.codigo_unico);
    chip.setAttribute('label', item.codigo_unico);
    pill.appendChild(chip);
  }

  const qrBox = document.getElementById('invDossieQrSvg');
  if (qrBox) {
    qrBox.innerHTML = '<div class="inv-submeta">Gerando QR Code...</div>';
    renderQrSvg(buildInventarioItemUrl(item.codigo_unico), 170)
      .then((svg) => {
        if (state.dossieItem?.id === item.id) {
          qrBox.innerHTML = svg;
        }
      })
      .catch(() => {
        qrBox.innerHTML = '<div class="inv-submeta">Falha ao gerar SVG QR.</div>';
      });
  }

  const metaGrid = document.getElementById('invDossieMetaGrid');
  if (metaGrid) {
    const fields = [
      { k: 'Nome Detalhado', v: item.nome_detalhado },
      { k: 'Categoria', v: CATEGORIA_LABELS[item.categoria] || item.categoria },
      { k: 'Tombamento / Série', v: [item.tombamento_prefeitura, item.numero_serie].filter(Boolean).join(' • ') || '—' },
      { k: 'Marca / Modelo', v: item.marca_modelo || '—' },
      { k: 'Estado / Status', v: `${ESTADO_LABELS[item.estado_conservacao] || item.estado_conservacao} • ${STATUS_LABELS[item.status_item] || item.status_item}` },
      { k: 'Lotação Atual', v: `${item.lotacao_atual_nome}${item.ambiente_detalhe ? ` (${item.ambiente_detalhe})` : ''}` },
      { k: 'Lotação Anterior', v: item.lotacao_anterior_nome || 'Nenhuma' },
      { k: 'Responsável Recebedor', v: item.responsavel_atual_nome || '—' },
      { k: 'Chegada no Depósito', v: fmtDataBr(item.data_entrada_deposito) },
      { k: 'Saída do Depósito', v: fmtDataBr(item.data_saida_deposito) }
    ];
    metaGrid.innerHTML = fields
      .map((f) => `<div class="inv-meta-item"><small>${esc(f.k)}</small><strong>${esc(f.v)}</strong></div>`)
      .join('');
  }

  renderDossieAnexosEHistorico(item);
  const btnExcluirDossie = document.getElementById('btnInvDossieExcluir');
  if (btnExcluirDossie) {
    btnExcluirDossie.classList.toggle('hidden', !podeExcluirModerador());
  }
  openModal('modalInventarioDossie');
}

function renderDossieAnexosEHistorico(item: InventarioItem): void {
  const anexosGrid = document.getElementById('invDossieAnexosGrid');
  if (anexosGrid) {
    const rel = state.anexos.filter((a) => a.item_id === item.id || (a.lote_id === item.lote_id && !a.item_id));
    if (rel.length === 0) {
      anexosGrid.innerHTML = '<div class="inv-submeta">Nenhum anexo enviado ao Google Drive para este bem ainda.</div>';
    } else {
      anexosGrid.innerHTML = rel
        .map(
          (a) => `
          <div class="inv-anexo-card">
            <span class="status-badge info">${esc(ANEXO_LABELS[a.tipo_anexo] || a.tipo_anexo)}</span>
            <strong style="font-size: 0.85rem; word-break: break-word;">${esc(a.nome_arquivo)}</strong>
            <span class="inv-submeta">${esc(fmtDataHoraBr(a.criado_em))}</span>
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              <button type="button" class="btn btn-ghost btn-sm inv-btn-lightbox-anexo" data-url="${esc(sanitizeHref(a.drive_view_url, ''))}" data-drive-id="${esc(a.drive_file_id || '')}" data-name="${esc(a.nome_arquivo)}" data-is-img="${String(a.mime_type || '').toLowerCase().startsWith('image/') ? '1' : '0'}">Visualizar</button>
              <a href="${esc(sanitizeHref(a.drive_view_url, '#'))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Abrir no Drive</a>
            </div>
          </div>`
        )
        .join('');
      if (!(anexosGrid as any)._lightboxBound) {
        (anexosGrid as any)._lightboxBound = true;
        anexosGrid.addEventListener('click', (ev) => {
          const tgt = ev.target as HTMLElement | null;
          const btn = tgt?.closest<HTMLButtonElement>('.inv-btn-lightbox-anexo');
          if (!btn) return;
          const driveId = btn.dataset.driveId || '';
          const rawUrl = btn.dataset.url || '';
          const isImg = btn.dataset.isImg === '1';
          const href = driveId
            ? `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`
            : rawUrl;
          if (!href) return;
          void openMediaLightbox([
            {
              href,
              type: driveId || !isImg ? 'external' : 'image',
              title: btn.dataset.name || 'Anexo Patrimonial',
            },
          ]);
        });
      }
    }
  }

  const histBody = document.getElementById('invDossieHistTbody');
  if (histBody) {
    const movsItem = state.movs.filter((m) => m.item_id === item.id || (m.lote_id === item.lote_id && m.tipo_movimentacao === 'ENTRADA_DEPOSITO'));
    histBody.innerHTML =
      movsItem.length === 0
        ? '<tr><td colspan="7" style="text-align:center; color: var(--text-muted);">Sem histórico registrado.</td></tr>'
        : movsItem
            .map(
              (m) => `
            <tr>
              <td>${esc(fmtDataHoraBr(m.realizado_em))}</td>
              <td><span class="inv-code-pill">${esc(m.remessa_codigo)}</span></td>
              <td>${esc(MOV_LABELS[m.tipo_movimentacao] || m.tipo_movimentacao)}</td>
              <td>${esc(m.origem_nome)}</td>
              <td>${esc(m.destino_nome)}</td>
              <td>${esc(m.recebido_por_nome || '—')}</td>
              <td>${m.termo_drive_url ? `<a href="${esc(sanitizeHref(m.termo_drive_url, '#'))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">Docs</a>` : '—'}</td>
            </tr>`
            )
            .join('');
    enhanceTable(document.getElementById('invDossieHistTable') as HTMLTableElement | null);
  }
}

async function handleSubmitDossieAnexo(e: Event): Promise<void> {
  e.preventDefault();
  if (!state.dossieItem) return;
  const fileEl = document.getElementById('invDossieAnexoFile') as HTMLInputElement | null;
  const file = fileEl?.files?.[0];
  if (!file) return;
  const tipo = ((document.getElementById('invDossieAnexoTipo') as HTMLSelectElement).value || 'FOTO_ENTREGA') as InventarioTipoAnexo;
  const btn = document.getElementById('btnInvDossieEnviarAnexo') as HTMLButtonElement | null;

  if (btn) btn.disabled = true;
  try {
    await enviarAnexoInventarioDrive({
      file,
      itemId: state.dossieItem.id,
      loteId: state.dossieItem.lote_id,
      tipoAnexo: tipo,
      codigoRef: state.dossieItem.codigo_unico,
      legenda: `${state.dossieItem.codigo_unico} — ${tipo}`
    });
    if (fileEl) fileEl.value = '';
    toast('Anexo enviado com sucesso para a pasta do Inventário no Google Drive.');
    await carregarDadosCompletos();
    const updated = state.itens.find((i) => i.id === state.dossieItem?.id);
    if (updated) {
      state.dossieItem = updated;
      renderDossieAnexosEHistorico(updated);
    }
  } catch (err: any) {
    toast(err?.message || 'Erro ao enviar anexo para o Drive.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function abrirModalEditarItem(item: InventarioItem): void {
  (document.getElementById('invEditItemId') as HTMLInputElement).value = item.id;
  (document.getElementById('invEditTombamento') as HTMLInputElement).value = item.tombamento_prefeitura || '';
  (document.getElementById('invEditSerie') as HTMLInputElement).value = item.numero_serie || '';
  (document.getElementById('invEditNome') as HTMLInputElement).value = item.nome_detalhado || '';
  (document.getElementById('invEditMarca') as HTMLInputElement).value = item.marca_modelo || '';
  (document.getElementById('invEditEstado') as HTMLSelectElement).value = item.estado_conservacao || 'BOM';
  (document.getElementById('invEditObs') as HTMLTextAreaElement).value = item.observacoes || '';
  openModal('modalInventarioEditarItem');
}

async function handleSubmitEditarItem(e: Event): Promise<void> {
  e.preventDefault();
  const id = (document.getElementById('invEditItemId') as HTMLInputElement).value;
  const btn = document.getElementById('btnInvEditarSubmit') as HTMLButtonElement | null;
  if (!id) return;

  if (btn) btn.disabled = true;
  try {
    const sb = getSb();
    const { error } = await sb
      .from('inventario_itens')
      .update({
        tombamento_prefeitura: (document.getElementById('invEditTombamento') as HTMLInputElement).value.trim() || null,
        numero_serie: (document.getElementById('invEditSerie') as HTMLInputElement).value.trim() || null,
        nome_detalhado: (document.getElementById('invEditNome') as HTMLInputElement).value.trim(),
        marca_modelo: (document.getElementById('invEditMarca') as HTMLInputElement).value.trim() || null,
        estado_conservacao: (document.getElementById('invEditEstado') as HTMLSelectElement).value,
        observacoes: (document.getElementById('invEditObs') as HTMLTextAreaElement).value.trim() || null
      })
      .eq('id', id);
    if (error) throw error;

    closeModal('modalInventarioEditarItem');
    toast('Cadastro patrimonial atualizado.');
    await carregarDadosCompletos();
    const updated = state.itens.find((i) => i.id === id);
    if (updated && state.dossieItem?.id === id) {
      await abrirDossieItem(updated);
    }
  } catch (err: any) {
    toast(err?.message || 'Erro ao atualizar cadastro do bem.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function abrirModalExcluirModerador(
  tipo: 'ITEM' | 'LOTE',
  id: string,
  codigo: string,
  nome: string,
  avisoExtra?: string
): void {
  if (!podeExcluirModerador()) {
    toast('Apenas o Moderador tem permissão para excluir itens ou lotes do inventário.', true);
    return;
  }
  state.excluirTarget = { tipo, id, codigo, nome, avisoExtra };
  const resumo = document.getElementById('invExcluirAlvoResumo');
  const extra = document.getElementById('invExcluirAvisoExtra');
  const motivoEl = document.getElementById('invExcluirMotivo') as HTMLTextAreaElement | null;
  if (resumo) {
    resumo.textContent = `${tipo === 'LOTE' ? 'Lote/Consumível' : 'Item Unitário'}: ${codigo} — ${nome}`;
  }
  if (extra) {
    extra.textContent =
      avisoExtra ||
      'A exclusão removerá definitivamente o registro (utilize apenas para corrigir cadastros feitos por engano).';
  }
  if (motivoEl) motivoEl.value = '';
  openModal('modalInventarioExcluirModerador');
}

async function handleConfirmarExclusaoModerador(e: Event): Promise<void> {
  e.preventDefault();
  if (!state.excluirTarget) return;
  if (!podeExcluirModerador()) {
    toast('Operação restrita ao perfil Moderador.', true);
    return;
  }
  const btn = document.getElementById('btnInvExcluirConfirm') as HTMLButtonElement | null;
  const motivo = ((document.getElementById('invExcluirMotivo') as HTMLTextAreaElement | null)?.value || '').trim();
  const { tipo, id, codigo } = state.excluirTarget;

  if (motivo.length < 3) {
    toast('Informe um motivo com pelo menos 3 caracteres.', true);
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const sb = getSb();
    const { error } = await sb.rpc('rpc_inventario_excluir_registro', {
      p_tipo: tipo,
      p_id: id,
      p_motivo: motivo
    });

    if (error) {
      const msg = String(error.message || '');
      const code = String((error as any).code || '');
      const rpcAusente =
        code === 'PGRST202' ||
        code === '42883' ||
        msg.includes('Could not find the function') ||
        msg.includes('does not exist');

      if (!rpcAusente) {
        throw error;
      }

      // Fallback protegido por RLS exclusiva de Moderador (ALTER POLICY na Migration 051)
      if (tipo === 'ITEM') {
        const itemAtual = state.itens.find((it) => it.id === id);
        const { error: delItemErr } = await sb.from('inventario_itens').delete().eq('id', id);
        if (delItemErr) throw delItemErr;

        if (itemAtual?.lote_id) {
          const { data: remItens } = await sb
            .from('inventario_itens')
            .select('id,status_item')
            .eq('lote_id', itemAtual.lote_id);
          const rest = Array.isArray(remItens) ? remItens : [];
          if (rest.length > 0) {
            const emEstoque = rest.filter((r: any) => r.status_item === 'EM_ESTOQUE').length;
            await sb
              .from('inventario_catalogo_lotes')
              .update({ quantidade_entrada: rest.length, saldo_atual_deposito: emEstoque })
              .eq('id', itemAtual.lote_id);
          } else {
            await sb.from('inventario_movimentacoes').delete().eq('lote_id', itemAtual.lote_id);
            await sb.from('inventario_anexos').delete().eq('lote_id', itemAtual.lote_id);
            await sb.from('inventario_catalogo_lotes').delete().eq('id', itemAtual.lote_id);
          }
        }
      } else {
        const { error: delItensErr } = await sb.from('inventario_itens').delete().eq('lote_id', id);
        if (delItensErr) throw delItensErr;
        const { error: delMovErr } = await sb.from('inventario_movimentacoes').delete().eq('lote_id', id);
        if (delMovErr) throw delMovErr;
        const { error: delAnexoErr } = await sb.from('inventario_anexos').delete().eq('lote_id', id);
        if (delAnexoErr) throw delAnexoErr;
        const { error: delLoteErr } = await sb.from('inventario_catalogo_lotes').delete().eq('id', id);
        if (delLoteErr) throw delLoteErr;
      }
    }

    state.selectedIds.delete(id);
    if (state.dossieItem?.id === id) {
      state.dossieItem = null;
      closeModal('modalInventarioDossie');
    }
    state.excluirTarget = null;
    closeModal('modalInventarioExcluirModerador');
    toast(`Registro ${codigo} excluído pelo Moderador.`);
    await carregarDadosCompletos();
  } catch (err: any) {
    toast(err?.message || 'Não foi possível excluir o registro.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function gerarTermoRetroativoPorRemessa(remessaCodigo: string, triggerBtn?: HTMLButtonElement | null): Promise<void> {
  const movsRem = state.movs.filter((m) => m.remessa_codigo === remessaCodigo);
  if (movsRem.length === 0) {
    toast(`Movimentação ${remessaCodigo} não localizada.`, true);
    return;
  }

  const itemById = new Map(state.itens.map((i) => [i.id, i]));
  const loteById = new Map(state.lotes.map((l) => [l.id, l]));
  const first = movsRem[0];
  const session = (window as any).OlymposApp?.getSession?.();

  const itensDocs = movsRem.map((m) => {
    const it = m.item_id ? itemById.get(m.item_id) : undefined;
    const lt = m.lote_id ? loteById.get(m.lote_id) : undefined;
    if (it) {
      return {
        modo: 'UNITARIO' as const,
        codigoUnico: it.codigo_unico,
        nomeDetalhado: it.nome_detalhado,
        marcaModelo: it.marca_modelo || '',
        numeroSerie: it.numero_serie || '',
        tombamento: it.tombamento_prefeitura || '',
        categoria: CATEGORIA_LABELS[it.categoria] || it.categoria,
        estadoConservacao: ESTADO_LABELS[it.estado_conservacao] || it.estado_conservacao,
        quantidade: Number(m.quantidade || 1),
        unidade: 'UN'
      };
    }
    return {
      modo: 'CONSUMIVEL' as const,
      codigoUnico: lt?.codigo_lote || remessaCodigo,
      nomeDetalhado: lt?.nome_item || 'Material / Lote Inventário',
      marcaModelo: lt?.marca_modelo || '',
      categoria: lt ? CATEGORIA_LABELS[lt.categoria] || lt.categoria : '',
      quantidade: Number(m.quantidade || 1),
      unidade: lt?.unidade_medida || 'UN'
    };
  });

  const tipoTermo =
    first.tipo_termo === 'EMPRESTIMO' || first.tipo_movimentacao === 'EMPRESTIMO' ? 'EMPRÉSTIMO' : 'ENTREGA';

  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const pendenciaIdVinculada = first.pendencia_id ?? null;
    const ticketsMem = (window as any).OlymposSignals?.tickets?.peek?.() || [];
    const chamadoRef = pendenciaIdVinculada
      ? ticketsMem.find((t: any) => String(t.id) === String(pendenciaIdVinculada))
      : null;
    const chamadoProtocolo = pendenciaIdVinculada
      ? String(chamadoRef?.numero_protocolo || `#${pendenciaIdVinculada}`)
      : '';
    const motivoBase = first.motivo_observacao || '';
    const motivoComProtocolo = chamadoProtocolo
      ? `${motivoBase ? `${motivoBase} — ` : ''}[Vínculo Chamado ${chamadoProtocolo}]`
      : motivoBase;

    const termoRes = await gerarTermoEntregaDrive({
      remessaCodigo,
      tipoMovimentacao: MOV_LABELS[first.tipo_movimentacao] || first.tipo_movimentacao,
      tipoTermo,
      origemNome: first.origem_nome || 'Depósito Central SMEB',
      destinoNome: first.destino_nome || 'Unidade Escolar / Setor',
      destinoAmbiente: first.destino_ambiente || '',
      recebidoPorNome: first.recebido_por_nome || '',
      recebidoPorCargo: first.recebido_por_cargo || '',
      motivoObservacao: motivoComProtocolo,
      operadorNome: session?.nome || session?.email || 'Servidor SMEB',
      pendenciaId: pendenciaIdVinculada,
      chamadoProtocolo,
      itens: itensDocs
    });
    toast(`Termo Docs gerado e vinculado à remessa ${remessaCodigo}!`);
    if (termoRes.docUrl) {
      window.open(termoRes.docUrl, '_blank', 'noopener,noreferrer');
    }
    await carregarDadosCompletos();
  } catch (err: any) {
    toast(err?.message || `Falha ao gerar Termo Docs da remessa ${remessaCodigo}.`, true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

async function exportarInventarioXlsx(): Promise<void> {
  try {
    const XLSX: any = await import('xlsx');
    const itensRows = sanitizeRowsForExport(
      getItensFiltrados().map((it) => ({
        'Código SMEB': it.codigo_unico,
        'Tombamento Prefeitura': it.tombamento_prefeitura || '',
        'Nº de Série': it.numero_serie || '',
        'Nome do Bem': it.nome_detalhado,
        Categoria: CATEGORIA_LABELS[it.categoria] || it.categoria,
        'Marca / Modelo': it.marca_modelo || '',
        Conservação: ESTADO_LABELS[it.estado_conservacao] || it.estado_conservacao,
        Status: STATUS_LABELS[it.status_item] || it.status_item,
        'Lotação Atual': it.lotacao_atual_nome,
        Ambiente: it.ambiente_detalhe || '',
        'Lotação Anterior': it.lotacao_anterior_nome || '',
        'Data Chegada Depósito': fmtDataBr(it.data_entrada_deposito),
        'Data Saída Depósito': fmtDataBr(it.data_saida_deposito),
        Responsável: it.responsavel_atual_nome || ''
      }))
    );

    const consRows = sanitizeRowsForExport(
      state.lotes
        .filter((l) => l.modo_rastreio === 'CONSUMIVEL_QUANTITATIVO')
        .map((l) => {
          const s = calcularSaldoDisponivelLote(l);
          return {
            'Código Lote': l.codigo_lote,
            Material: l.nome_item,
            Categoria: CATEGORIA_LABELS[l.categoria] || l.categoria,
            Unidade: l.unidade_medida,
            'Qtd. Entrada': l.quantidade_entrada,
            'Saldo Depósito': s.saldo_fisico,
            'Reservado em Chamados': s.saldo_reservado,
            'Saldo Disponível': s.saldo_disponivel,
            'Estoque Mínimo': s.estoque_minimo,
            'Data Entrada': fmtDataBr(l.data_entrada_deposito)
          };
        })
    );

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itensRows), 'Itens Tombados');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(consRows), 'Consumiveis');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Inventario_SMEB_CearaMirim_${stamp}.xlsx`);
    toast('Planilha XLSX exportada com sanitização de segurança.');
  } catch (err: any) {
    toast(err?.message || 'Falha ao exportar XLSX.', true);
  }
}

async function abrirPorCodigoDetectado(rawText: string): Promise<void> {
  const code = extrairCodigoDeLeituraQr(rawText);
  if (!code) return;
  closeModal('modalInventarioQrScanner');

  if (!temPerm('inventario.ver')) {
    await consultarQrPublico(code);
    return;
  }

  const found = state.itens.find((i) => i.codigo_unico.toUpperCase() === code || (i.tombamento_prefeitura || '').toUpperCase() === code);
  if (found) {
    await abrirDossieItem(found);
    return;
  }

  const searchInput = document.getElementById('invSearchInput') as HTMLInputElement | null;
  if (searchInput) {
    searchInput.value = code;
    renderAllTables();
  }
  await consultarQrPublico(code);
  toast(`Código ${code} não localizado na lista local; filtro aplicado.`);
}

async function toggleCameraScanner(): Promise<void> {
  const video = document.getElementById('invScannerVideo') as HTMLVideoElement | null;
  const statusEl = document.getElementById('invScannerStatus');
  const btn = document.getElementById('btnInvScannerCameraToggle');
  if (!video || !btn) return;

  if (state.stopCameraFn) {
    pararCameraScanner();
    if (statusEl) statusEl.textContent = 'Câmera pausada.';
    return;
  }

  video.classList.remove('hidden');
  btn.textContent = 'Parar Câmera';
  if (statusEl) statusEl.textContent = 'Iniciando câmera... aponte para o QR Code.';

  state.stopCameraFn = await iniciarLeitorCameraQr(
    video,
    (codigo) => {
      state.stopCameraFn = null;
      if (statusEl) statusEl.textContent = `Código detectado: ${codigo}`;
      void abrirPorCodigoDetectado(codigo);
    },
    (errMsg) => {
      pararCameraScanner();
      if (statusEl) statusEl.textContent = errMsg;
    }
  );
}

function bindEventsOnce(): void {
  const page = document.getElementById('page-inventario');
  if (!page || page.dataset.invBound === '1') return;
  page.dataset.invBound = '1';

  document.querySelectorAll<HTMLElement>('[data-inv-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-inv-close-modal');
      if (target === 'modalInvEfetivarSaidaChamado') state.saidaChamadoTarget = null;
      if (target === 'modalInvConfirmarDesfecho') state.desfechoTarget = null;
      if (target) closeModal(target);
    });
  });

  document.getElementById('modalInvEfetivarSaidaChamado')?.addEventListener('close', () => {
    state.saidaChamadoTarget = null;
  });
  document.getElementById('modalInvConfirmarDesfecho')?.addEventListener('close', () => {
    state.desfechoTarget = null;
  });

  document.getElementById('btnInvPublicEntrar')?.addEventListener('click', () => {
    (window as any).OlymposApp?.solicitarLogin?.();
  });

  document.getElementById('invPublicQrSearchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (document.getElementById('invPublicQrInput') as HTMLInputElement | null)?.value || '';
    void consultarQrPublico(val);
  });

  document.getElementById('btnInvPublicAbrirScanner')?.addEventListener('click', () => {
    openModal('modalInventarioQrScanner');
  });

  document.getElementById('btnInvNovaEntrada')?.addEventListener('click', abrirModalEntrada);
  document.getElementById('btnInvNovaSaida')?.addEventListener('click', () => abrirModalMovimentar([], []));
  document.getElementById('btnInvRecarregar')?.addEventListener('click', () => void recarregar());
  document.getElementById('btnInvLerQr')?.addEventListener('click', () => {
    openModal('modalInventarioQrScanner');
    setTimeout(() => document.getElementById('invScannerInput')?.focus(), 80);
  });

  document.getElementById('btnInvImprimirQr')?.addEventListener('click', async () => {
    const selected = state.itens.filter((i) => state.selectedIds.has(i.id));
    const list = (selected.length > 0 ? selected : getItensFiltrados().slice(0, 30)).map((i) => ({
      codigo: i.codigo_unico,
      nome: i.nome_detalhado,
      categoria: CATEGORIA_LABELS[i.categoria] || i.categoria,
      lote: i.lote_id
    }));
    if (list.length === 0) {
      toast('Nenhum item disponível para gerar etiquetas QR.', true);
      return;
    }
    await abrirImpressaoEtiquetasQr(list);
  });

  document.getElementById('btnInvImprimirSelecionados')?.addEventListener('click', async () => {
    const selected = state.itens
      .filter((i) => state.selectedIds.has(i.id))
      .map((i) => ({
        codigo: i.codigo_unico,
        nome: i.nome_detalhado,
        categoria: CATEGORIA_LABELS[i.categoria] || i.categoria
      }));
    if (selected.length > 0) {
      await abrirImpressaoEtiquetasQr(selected);
    }
  });

  document.getElementById('btnInvExportarXlsx')?.addEventListener('click', () => void exportarInventarioXlsx());

  document.getElementById('btnInvAbrirPastaDrive')?.addEventListener('click', async () => {
    try {
      const res = await obterPastaDriveInventario();
      if (res?.folderUrl) {
        window.open(res.folderUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      toast(err?.message || 'Não foi possível localizar a pasta do Inventário no Drive.', true);
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-inv-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = (btn.dataset.invTab as 'itens' | 'consumiveis' | 'historico' | 'pendencias-chamados') || 'itens';
      switchTab(t);
    });
  });

  document.getElementById('invTabPendenciasChamados')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const abrirChamadoBtn = target.closest('.inv-btn-abrir-chamado') as HTMLElement | null;
    if (abrirChamadoBtn?.dataset.pendenciaId) {
      const pid = abrirChamadoBtn.dataset.pendenciaId;
      void import('./chamadosTimelineDrawer').then((m) => m.openChamadoTimelineDrawer(pid));
      return;
    }

    const desfechoBtn = target.closest('.inv-btn-confirmar-desfecho') as HTMLElement | null;
    if (desfechoBtn?.dataset.trocaId) {
      const troca = state.trocasChamados.find((t) => t.id === desfechoBtn.dataset.trocaId);
      if (troca) {
        state.desfechoTarget = troca;
        const resumo = document.getElementById('invDesfechoResumo');
        const laudo = document.getElementById('invDesfechoLaudo') as HTMLTextAreaElement | null;
        const fb = document.getElementById('invDesfechoFeedback');
        const def = state.itens.find((i) => i.id === troca.item_defeituoso_id);
        if (resumo) {
          resumo.innerHTML =
            `<strong>Bem:</strong> ${esc(troca.item_defeituoso_codigo || def?.codigo_unico || troca.item_defeituoso_id)} — ${esc(troca.item_defeituoso_nome || def?.nome_detalhado || '')}<br/>` +
            `<strong>Chamado de origem:</strong> #${esc(troca.pendencia_id)}${troca.motivo_troca ? ` • ${esc(troca.motivo_troca)}` : ''}`;
        }
        if (laudo) laudo.value = '';
        if (fb) {
          fb.textContent = '';
          fb.classList.add('hidden');
        }
        openModal('modalInvConfirmarDesfecho');
      }
      return;
    }

    const saidaBtn = target.closest('.inv-btn-efetivar-saida-fila') as HTMLButtonElement | null;
    if (saidaBtn?.dataset.registroId) {
      const registroId = saidaBtn.dataset.registroId;
      const mat = state.materiaisChamados.find((m) => m.id === registroId);
      if (!mat) return;
      state.saidaChamadoTarget = mat;
      const lt = state.lotes.find((l) => l.id === mat.lote_id);
      const resumo = document.getElementById('invSaidaChamadoResumo');
      const recebedorInp = document.getElementById('invSaidaChamadoRecebedor') as HTMLInputElement | null;
      const fb = document.getElementById('invSaidaChamadoFeedback');
      if (resumo) {
        resumo.innerHTML =
          `<strong>Material:</strong> ${esc(mat.codigo_lote || lt?.codigo_lote || mat.lote_id)} — ${esc(mat.nome_item || lt?.nome_item || 'Material')}<br/>` +
          `<strong>Chamado:</strong> #${esc(mat.pendencia_id)} • <strong>Quantidade reservada:</strong> ${esc(mat.quantidade_solicitada)} ${esc(mat.unidade_medida || lt?.unidade_medida || 'UN')}`;
      }
      if (recebedorInp) recebedorInp.value = mat.recebido_por_nome || '';
      if (fb) {
        fb.textContent = '';
        fb.classList.add('hidden');
      }
      openModal('modalInvEfetivarSaidaChamado');
      recebedorInp?.focus();
      return;
    }

    const promoverBtn = target.closest('.inv-btn-promover-falta-fila') as HTMLButtonElement | null;
    if (promoverBtn?.dataset.registroId) {
      const registroId = promoverBtn.dataset.registroId;
      const mat = state.materiaisChamados.find((m) => m.id === registroId);
      if (!mat) return;
      void (async () => {
        promoverBtn.disabled = true;
        try {
          const sb = getSb();
          const { data, error } = await sb.rpc('rpc_chamado_reservar_ou_apontar_falta_material', {
            p_payload: {
              pendencia_id: mat.pendencia_id,
              lote_id: mat.lote_id,
              quantidade: mat.quantidade_solicitada,
              observacao: mat.observacao || null,
            },
          });
          if (error) throw error;
          if ((data as any)?.status_material === 'RESERVADO' && !(data as any)?.duplicado) {
            toast(`Falta do chamado #${mat.pendencia_id} promovida para reserva ativa.`);
          } else if ((data as any)?.duplicado) {
            toast('Pedido equivalente já está ativo neste chamado.');
          } else {
            toast('Saldo ainda insuficiente para reservar este pedido.', true);
          }
          await carregarDadosCompletos();
        } catch (err: any) {
          toast(traduzirErroSqlB4(err, 'materiais').mensagem, true);
        } finally {
          promoverBtn.disabled = false;
        }
      })();
    }
  });

  document.getElementById('formInvEfetivarSaidaChamado')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mat = state.saidaChamadoTarget;
    if (!mat) return;
    const recebedor = (document.getElementById('invSaidaChamadoRecebedor') as HTMLInputElement | null)?.value.trim() || '';
    const fb = document.getElementById('invSaidaChamadoFeedback');
    const btn = document.getElementById('btnInvSaidaChamadoSubmit') as HTMLButtonElement | null;
    if (recebedor.length < 3 || recebedor.length > 150) {
      if (fb) {
        fb.textContent = 'Informe o nome do recebedor com 3 a 150 caracteres.';
        fb.classList.remove('hidden');
      }
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const sb = getSb();
      const { data, error } = await sb.rpc('rpc_chamado_efetivar_saida_material', {
        p_registro_id: mat.id,
        p_recebido_por: recebedor,
      });
      if (error) throw error;
      state.saidaChamadoTarget = null;
      closeModal('modalInvEfetivarSaidaChamado');
      const remessa = String((data as any)?.remessa_codigo || '');
      if ((data as any)?.duplicado) {
        toast(remessa ? `Saída já havia sido efetivada (Remessa ${remessa}).` : 'Saída já havia sido efetivada.');
      } else {
        toast(remessa ? `Saída efetivada — Remessa ${remessa}.` : 'Saída física efetivada.');
      }
      await carregarDadosCompletos();
    } catch (err: any) {
      const msg = traduzirErroSqlB4(err, 'saida').mensagem;
      if (fb) {
        fb.textContent = msg;
        fb.classList.remove('hidden');
      }
      toast(msg, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('formInvConfirmarDesfecho')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const troca = state.desfechoTarget;
    if (!troca) return;
    const decisao = (document.getElementById('invDesfechoDecisao') as HTMLSelectElement | null)?.value || 'CONFIRMAR_BAIXA';
    const laudo = (document.getElementById('invDesfechoLaudo') as HTMLTextAreaElement | null)?.value.trim() || '';
    const fb = document.getElementById('invDesfechoFeedback');
    const btn = document.getElementById('btnInvDesfechoSubmit') as HTMLButtonElement | null;
    if (laudo.length < 5) {
      if (fb) {
        fb.textContent = 'Informe o laudo técnico (mínimo 5 caracteres).';
        fb.classList.remove('hidden');
      }
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const sb = getSb();
      const { data, error } = await sb.rpc('rpc_chamado_confirmar_desfecho_patrimonial', {
        p_troca_id: troca.id,
        p_decisao: decisao,
        p_laudo: laudo,
      });
      if (error) throw error;
      state.desfechoTarget = null;
      closeModal('modalInvConfirmarDesfecho');
      if ((data as any)?.duplicado) {
        toast('Este desfecho patrimonial já havia sido confirmado.');
      } else if (decisao === 'CONFIRMAR_BAIXA') {
        toast('Baixa patrimonial definitiva confirmada com laudo.');
      } else if (decisao === 'CANCELAR') {
        toast('Troca patrimonial cancelada: bem devolvido à lotação de origem e substituto ao depósito.');
      } else {
        toast('Equipamento retornado ao estoque com laudo.');
      }
      await carregarDadosCompletos();
    } catch (err: any) {
      const msg = traduzirErroSqlB4(err, 'desfecho').mensagem;
      if (fb) {
        fb.textContent = msg;
        fb.classList.remove('hidden');
      }
      toast(msg, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  restaurarFiltrosInventario();

  document.getElementById('invSearchInput')?.addEventListener('input', () => renderAllTables());
  ['invFilterStatus', 'invFilterCategoria', 'invFilterLotacao', 'invFilterEstado'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => renderAllTables());
  });

  document.getElementById('invCheckAll')?.addEventListener('change', (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    const visiveis = getItensFiltrados();
    visiveis.forEach((it) => {
      if (checked) state.selectedIds.add(it.id);
      else state.selectedIds.delete(it.id);
    });
    renderTabelaItens();
  });

  document.getElementById('btnInvLimparSelecao')?.addEventListener('click', () => {
    state.selectedIds.clear();
    renderTabelaItens();
  });

  document.getElementById('btnInvMovimentarLote')?.addEventListener('click', () => {
    abrirModalMovimentar(Array.from(state.selectedIds), []);
  });

  document.getElementById('btnInvMovAddUnitario')?.addEventListener('click', () => {
    const sel = document.getElementById('invMovAddUnitarioSelect') as HTMLSelectElement | null;
    const id = sel?.value || '';
    if (!id) {
      toast('Selecione um bem unitário para adicionar à remessa.', true);
      return;
    }
    if (!state.cartUnitarioIds.includes(id)) {
      state.cartUnitarioIds.push(id);
      renderCarrinhoMov();
    }
  });

  document.getElementById('btnInvMovAddConsumivel')?.addEventListener('click', () => {
    const sel = document.getElementById('invMovAddConsumivelSelect') as HTMLSelectElement | null;
    const qtdEl = document.getElementById('invMovAddConsumivelQtd') as HTMLInputElement | null;
    const loteId = sel?.value || '';
    const qtd = Math.max(1, parseInt(qtdEl?.value || '1', 10) || 1);
    if (!loteId) {
      toast('Selecione um material consumível em estoque.', true);
      return;
    }
    const lote = state.lotes.find((l) => l.id === loteId);
    const destTipo = (document.getElementById('invMovDestinoTipo') as HTMLSelectElement | null)?.value || 'ESCOLA';
    const saldoDisp = lote ? calcularSaldoDisponivelLote(lote).saldo_disponivel : 0;
    if (lote && destTipo !== 'DEPOSITO' && qtd > saldoDisp) {
      toast(`Saldo disponível insuficiente para ${lote.nome_item} (disponível: ${saldoDisp}; reservado em chamados: ${calcularSaldoDisponivelLote(lote).saldo_reservado}).`, true);
      return;
    }
    const existing = state.cartConsumiveis.find((c) => c.loteId === loteId);
    if (existing) {
      existing.quantidade += qtd;
    } else {
      state.cartConsumiveis.push({ loteId, quantidade: qtd });
    }
    if (qtdEl) qtdEl.value = '1';
    renderCarrinhoMov();
  });

  document.getElementById('invMovCartList')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const rmUnit = target.closest('.inv-cart-rm-unit') as HTMLElement | null;
    if (rmUnit?.dataset.id) {
      state.cartUnitarioIds = state.cartUnitarioIds.filter((id) => id !== rmUnit.dataset.id);
      renderCarrinhoMov();
      return;
    }
    const rmCons = target.closest('.inv-cart-rm-cons') as HTMLElement | null;
    if (rmCons?.dataset.loteId) {
      state.cartConsumiveis = state.cartConsumiveis.filter((c) => c.loteId !== rmCons.dataset.loteId);
      renderCarrinhoMov();
    }
  });

  document.getElementById('invMovCartList')?.addEventListener('change', (e) => {
    const inp = (e.target as HTMLElement).closest('.inv-cart-cons-qty') as HTMLInputElement | null;
    if (!inp?.dataset.loteId) return;
    const entry = state.cartConsumiveis.find((c) => c.loteId === inp.dataset.loteId);
    if (!entry) return;
    const maxVal = parseInt(inp.max || '5000', 10) || 5000;
    const val = Math.max(1, Math.min(maxVal, parseInt(inp.value || '1', 10) || 1));
    entry.quantidade = val;
    inp.value = String(val);
    renderCarrinhoMov();
  });

  document.getElementById('invItensTbody')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const check = target.closest('.inv-row-check') as HTMLInputElement | null;
    if (check) {
      const id = check.dataset.id || '';
      if (id) {
        if (check.checked) state.selectedIds.add(id);
        else state.selectedIds.delete(id);
        atualizarBatchBar();
      }
      return;
    }

    const dossieBtn = target.closest('.inv-btn-dossie') as HTMLElement | null;
    if (dossieBtn) {
      const item = state.itens.find((i) => i.id === dossieBtn.dataset.id);
      if (item) void abrirDossieItem(item);
      return;
    }

    const moverBtn = target.closest('.inv-btn-mover') as HTMLElement | null;
    if (moverBtn && moverBtn.dataset.id) {
      abrirModalMovimentar([moverBtn.dataset.id], []);
      return;
    }

    const exclBtn = target.closest('.inv-btn-excluir-item') as HTMLElement | null;
    if (exclBtn && exclBtn.dataset.id) {
      const item = state.itens.find((i) => i.id === exclBtn.dataset.id);
      if (item) {
        abrirModalExcluirModerador('ITEM', item.id, item.codigo_unico, item.nome_detalhado);
      }
    }
  });

  document.getElementById('invLotesTbody')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const cartConsBtn = target.closest('.inv-btn-cons-cart') as HTMLElement | null;
    if (cartConsBtn && cartConsBtn.dataset.loteId) {
      abrirModalMovimentar([], [{ loteId: cartConsBtn.dataset.loteId, quantidade: 1 }]);
      return;
    }
    const consBtn = target.closest('.inv-btn-cons-mov') as HTMLElement | null;
    if (consBtn && consBtn.dataset.loteId) {
      abrirModalConsumivel(consBtn.dataset.loteId);
      return;
    }
    const exclLoteBtn = target.closest('.inv-btn-excluir-lote') as HTMLElement | null;
    if (exclLoteBtn && exclLoteBtn.dataset.loteId) {
      const lote = state.lotes.find((l) => l.id === exclLoteBtn.dataset.loteId);
      if (lote) {
        const avisoFilhos =
          lote.modo_rastreio === 'UNITARIO_CODIGO'
            ? `Atenção: todos os itens unitários vinculados ao lote ${lote.codigo_lote} também serão excluídos definitivamente.`
            : undefined;
        abrirModalExcluirModerador('LOTE', lote.id, lote.codigo_lote, lote.nome_item, avisoFilhos);
      }
      return;
    }
    const loteBtn = target.closest('.inv-btn-filtrar-lote') as HTMLElement | null;
    if (loteBtn && loteBtn.dataset.loteId) {
      const lote = state.lotes.find((l) => l.id === loteBtn.dataset.loteId);
      if (lote) {
        const search = document.getElementById('invSearchInput') as HTMLInputElement | null;
        if (search) search.value = lote.nome_item;
        switchTab('itens');
      }
    }
  });

  document.getElementById('invMovsTbody')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const retroBtn = target.closest('.inv-btn-gerar-termo-retro') as HTMLButtonElement | null;
    if (retroBtn?.dataset.remessa) {
      void gerarTermoRetroativoPorRemessa(retroBtn.dataset.remessa, retroBtn);
    }
  });

  document.getElementById('invEntradaModo')?.addEventListener('change', atualizarCamposModoEntrada);
  document.getElementById('formInvEntrada')?.addEventListener('submit', (e) => void handleSubmitEntrada(e));

  document.getElementById('invMovTipo')?.addEventListener('change', (e) => {
    const tipo = (e.target as HTMLSelectElement).value;
    const destSel = document.getElementById('invMovDestinoTipo') as HTMLSelectElement | null;
    const termoSel = document.getElementById('invMovTipoTermo') as HTMLSelectElement | null;
    if (termoSel) {
      termoSel.value = tipo === 'EMPRESTIMO' ? 'EMPRESTIMO' : 'ENTREGA';
    }
    if (destSel) {
      const autoMap: Record<string, string> = {
        SAIDA_ESCOLA: 'ESCOLA',
        SAIDA_SETOR: 'SETOR_SEDE',
        EMPRESTIMO: 'ESCOLA',
        RETORNO_DEPOSITO: 'DEPOSITO',
        ENVIO_MANUTENCAO: 'EXTERNO_MANUTENCAO',
        BAIXA_PATRIMONIAL: 'BAIXADO'
      };
      if (autoMap[tipo]) {
        destSel.value = autoMap[tipo];
        atualizarDestinoMovUI();
      }
    }
  });
  document.getElementById('invConsTipo')?.addEventListener('change', (e) => {
    const tipo = (e.target as HTMLSelectElement).value;
    const destTipo = document.getElementById('invConsDestinoTipo') as HTMLSelectElement | null;
    const destNome = document.getElementById('invConsDestinoNome') as HTMLInputElement | null;
    if (tipo === 'REPOSICAO_CONSUMIVEL') {
      if (destTipo) destTipo.value = 'DEPOSITO';
      if (destNome) destNome.value = 'Depósito Central SMEB';
    } else if (tipo === 'SAIDA_SETOR' && destTipo) {
      destTipo.value = 'SETOR_SEDE';
    } else if (tipo === 'SAIDA_ESCOLA' && destTipo) {
      destTipo.value = 'ESCOLA';
    }
  });
  document.getElementById('invMovDestinoTipo')?.addEventListener('change', atualizarDestinoMovUI);
  document.getElementById('invMovEscolaSelect')?.addEventListener('change', (e) => {
    const id = (e.target as HTMLSelectElement).value;
    const escRef = state.escolas.find((es) => es.id === id);
    const recEl = document.getElementById('invMovRecebidoPor') as HTMLInputElement | null;
    const cargoEl = document.getElementById('invMovRecebidoCargo') as HTMLInputElement | null;
    if (escRef && recEl && !recEl.value.trim() && escRef.diretor) {
      recEl.value = escRef.diretor;
      if (cargoEl && !cargoEl.value.trim()) {
        cargoEl.value = 'Diretor(a) Escolar';
      }
    }
  });
  document.getElementById('formInvMov')?.addEventListener('submit', (e) => void handleSubmitMovimentar(e));
  document.getElementById('formInvConsMov')?.addEventListener('submit', (e) => void handleSubmitConsumivel(e));

  document.getElementById('btnInvDossieImprimirQr')?.addEventListener('click', async () => {
    if (!state.dossieItem) return;
    await abrirImpressaoEtiquetasQr([
      {
        codigo: state.dossieItem.codigo_unico,
        nome: state.dossieItem.nome_detalhado,
        categoria: CATEGORIA_LABELS[state.dossieItem.categoria] || state.dossieItem.categoria
      }
    ]);
  });

  document.getElementById('btnInvDossieCopiarQr')?.addEventListener('click', async () => {
    if (!state.dossieItem) return;
    const link = buildInventarioItemUrl(state.dossieItem.codigo_unico);
    try {
      await navigator.clipboard.writeText(link);
      toast(`Link QR copiado: ${state.dossieItem.codigo_unico}`);
    } catch {
      toast(`URL QR: ${link}`);
    }
  });

  document.getElementById('btnInvDossieMovimentar')?.addEventListener('click', () => {
    if (!state.dossieItem) return;
    closeModal('modalInventarioDossie');
    abrirModalMovimentar([state.dossieItem.id], []);
  });

  document.getElementById('btnInvDossieEditar')?.addEventListener('click', () => {
    if (!state.dossieItem) return;
    abrirModalEditarItem(state.dossieItem);
  });

  document.getElementById('btnInvDossieExcluir')?.addEventListener('click', () => {
    if (!state.dossieItem) return;
    abrirModalExcluirModerador('ITEM', state.dossieItem.id, state.dossieItem.codigo_unico, state.dossieItem.nome_detalhado);
  });

  document.getElementById('formInvDossieAnexo')?.addEventListener('submit', (e) => void handleSubmitDossieAnexo(e));
  document.getElementById('formInvEditarItem')?.addEventListener('submit', (e) => void handleSubmitEditarItem(e));
  document.getElementById('formInvExcluirModerador')?.addEventListener('submit', (e) => void handleConfirmarExclusaoModerador(e));

  document.getElementById('formInvScannerManual')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (document.getElementById('invScannerInput') as HTMLInputElement | null)?.value || '';
    void abrirPorCodigoDetectado(val);
  });

  document.getElementById('btnInvScannerCameraToggle')?.addEventListener('click', () => void toggleCameraScanner());

  window.addEventListener('hashchange', () => {
    if (!String(window.location.hash || '').startsWith('#inventario')) return;
    const code = getHashQrCodigo();
    if (code && code !== state.lastQrHandled) {
      state.lastQrHandled = code;
      void abrirPorCodigoDetectado(code);
    }
  });
}

async function recarregar(): Promise<void> {
  const pubSec = document.getElementById('invPublicQrSection');
  const staffSec = document.getElementById('invStaffSection');
  const qrCodigo = getHashQrCodigo();

  const canView = temPerm('inventario.ver');
  if (pubSec) pubSec.classList.toggle('hidden', canView);
  if (staffSec) staffSec.classList.toggle('hidden', !canView);

  const badge = document.getElementById('invViewModeBadge');
  if (badge) {
    const canWrite = temPerm('inventario.cadastrar') || temPerm('inventario.movimentar');
    badge.textContent = canWrite ? 'Acesso Operacional (Cadastro & Movimentação)' : 'Acesso Somente Leitura';
  }

  (window as any).OlymposRbac?.aplicarAtributosPermissaoDom?.(document.getElementById('page-inventario'));

  if (!canView) {
    if (qrCodigo) {
      state.lastQrHandled = qrCodigo;
      await consultarQrPublico(qrCodigo);
    }
    return;
  }

  await Promise.all([carregarCatalogoEscolas(), carregarDadosCompletos()]);

  if (qrCodigo && qrCodigo !== state.lastQrHandled) {
    state.lastQrHandled = qrCodigo;
    const item = state.itens.find((i) => i.codigo_unico.toUpperCase() === qrCodigo);
    if (item) {
      await abrirDossieItem(item);
    } else {
      await consultarQrPublico(qrCodigo);
    }
  }
}

export async function mount(): Promise<void> {
  bindEventsOnce();
  state.mounted = true;

  const apiObj = {
    recarregar,
    abrirDossiePorCodigo: (codigo: string) => abrirPorCodigoDetectado(codigo),
    buscarQrPublico: (codigo: string) => consultarQrPublico(codigo)
  };

  (window as any).OlymposInventario = apiObj;
  (window as any).OlymposViews = (window as any).OlymposViews || {};
  (window as any).OlymposViews.inventario = apiObj;

  await recarregar();
}
