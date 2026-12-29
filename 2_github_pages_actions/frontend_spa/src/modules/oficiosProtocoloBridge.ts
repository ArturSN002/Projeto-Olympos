/**
 * Onda F13 (Ciclo 01 Frontend) — Protocolos de Ofícios Recebidos ↔ Chamados (1:N)
 * + Geração de Minuta Consolidada em Rascunho PR/2018 (sem emissão automática).
 */

import '../styles/f13Integracao.css';
import { ensureEscolasSeedData } from '../core/lazyData';
import { setButtonBusy } from '../core/uiStates';
import {
  type ProtocoloAbrirPayload,
  type ProtocoloAbrirResponse,
  type ProtocoloEntradaRow,
  type ProtocoloMinutaResponse,
  montarTextoMinutaPr2018,
  normalizarCodigoInep,
  normalizarListaInepsProtocolo,
  traduzirErroSqlB2
} from './f13Contratos';

interface EscolaOption {
  id: string;
  inep: string;
  nome: string;
  bairro: string;
  zona: string;
}

interface ChamadoVinculadoRow {
  id: number;
  numero_protocolo?: string | null;
  status: string;
  codigo_inep?: string | null;
  escola_id?: string | null;
  assunto_tipo?: string | null;
  parecer_tecnico?: string | null;
  atualizado_em?: string | null;
  protocolo_entrada_id?: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  RECEBIDO: 'Recebido',
  EM_ANALISE: 'Em análise',
  AGUARDANDO_RESPOSTA: 'Aguardando resposta',
  RESOLVIDO: 'Resolvido',
  ARQUIVADO: 'Arquivado',
  ABERTO: 'Aberto',
  PARCIALMENTE_ATENDIDO: 'Parcialmente atendido',
  RESPONDIDO: 'Respondido'
};

const SETORES_FALLBACK: Array<{ codigo: string; nome: string }> = [
  { codigo: 'ENGENHARIA', nome: 'Engenharia e Infraestrutura Escolar' },
  { codigo: 'TI', nome: 'Tecnologia da Informação' },
  { codigo: 'TRANSPORTE', nome: 'Transporte Escolar' },
  { codigo: 'PEDAGOGICO', nome: 'Pedagógico' },
  { codigo: 'ADMINISTRATIVO', nome: 'Administrativo' },
  { codigo: 'GABINETE', nome: 'Gabinete SMEB' },
  { codigo: 'ALIMENTACAO', nome: 'Alimentação Escolar' },
  { codigo: 'RH', nome: 'Recursos Humanos' }
];

let escolasCache: EscolaOption[] = [];
let escolasPorInep = new Map<string, EscolaOption>();
let protocolosCache: ProtocoloEntradaRow[] = [];
let chamadosPorProtocolo = new Map<string, ChamadoVinculadoRow[]>();
let selectedIneps = new Set<string>();
let schoolSearchTerm = '';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSupabaseClient(): any {
  const supa = (window as any).OlymposSupabase;
  if (!supa) return null;
  return typeof supa.getClient === 'function' ? supa.getClient() : supa.client || null;
}

function podeCriarProtocolo(): boolean {
  const rbac = (window as any).OlymposRbac;
  if (!rbac || typeof rbac.temPermissao !== 'function') return true;
  return Boolean(rbac.isModerador?.() || rbac.temPermissao('chamados.criar'));
}

function getSetoresDisponiveis(): Array<{ codigo: string; nome: string }> {
  const rbac = (window as any).OlymposRbac;
  const map = rbac?.SETORES_MAP;
  if (map && typeof map === 'object') {
    const entries = Object.entries(map).map(([codigo, info]: [string, any]) => ({
      codigo,
      nome: String(info?.nome || codigo)
    }));
    if (entries.length > 0) return entries;
  }
  return SETORES_FALLBACK;
}

function getStatusBadgeClass(status: string): string {
  const norm = String(status || '').toUpperCase();
  if (norm === 'RESOLVIDO' || norm === 'RESPONDIDO') return 'badge-success';
  if (norm === 'EM_ANALISE' || norm === 'PARCIALMENTE_ATENDIDO' || norm === 'AGUARDANDO_RESPOSTA') {
    return 'badge-warning';
  }
  return 'badge-info';
}

function formatarDataBr(iso: unknown): string {
  const raw = String(iso || '').trim();
  if (!raw) return '—';
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString('pt-BR');
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function carregarCatalogoEscolasValidas(): Promise<void> {
  if (escolasCache.length > 0) return;
  try {
    const raw = await ensureEscolasSeedData();
    const list: EscolaOption[] = [];
    const byInep = new Map<string, EscolaOption>();

    for (const item of raw) {
      const inep = normalizarCodigoInep(item?.inep);
      if (!inep) continue;
      const opt: EscolaOption = {
        id: String(item?.id || inep),
        inep,
        nome: String(item?.nome || `Escola INEP ${inep}`),
        bairro: String(item?.bairro_distrito || item?.bairroDistrito || ''),
        zona: String(item?.zona || '')
      };
      list.push(opt);
      byInep.set(inep, opt);
    }

    list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    escolasCache = list;
    escolasPorInep = byInep;
  } catch {
    escolasCache = [];
    escolasPorInep = new Map();
  }
}

function renderSelectedTags(): void {
  const host = document.getElementById('protEntSelectedTags');
  const countEl = document.getElementById('protEntSelectedCount');
  if (countEl) {
    countEl.textContent = `${selectedIneps.size} escola(s) selecionada(s)`;
  }
  if (!host) return;

  const sorted = normalizarListaInepsProtocolo(Array.from(selectedIneps));
  if (sorted.length === 0) {
    host.innerHTML =
      '<span class="text-muted" style="font-size: 0.78rem;">Nenhuma unidade selecionada. Pesquise e marque as escolas abaixo.</span>';
    return;
  }

  host.innerHTML = sorted
    .map((inep) => {
      const esc = escolasPorInep.get(inep);
      const label = esc ? `${esc.nome} (${inep})` : `INEP ${inep}`;
      return `<span class="prot-ent-tag">${escapeHtml(label)} <button type="button" class="prot-ent-tag-rm" data-prot-rm-inep="${escapeHtml(inep)}" aria-label="Remover ${escapeHtml(label)}">×</button></span>`;
    })
    .join('');
}

function renderSchoolCheckboxList(): void {
  const listEl = document.getElementById('protEntSchoolList');
  if (!listEl) return;

  if (escolasCache.length === 0) {
    listEl.innerHTML =
      '<div class="text-muted" style="font-size: 0.8rem;">Catálogo de escolas ainda não carregado.</div>';
    return;
  }

  const q = schoolSearchTerm.trim().toLowerCase();
  const filtered = q
    ? escolasCache.filter(
        (esc) =>
          esc.nome.toLowerCase().includes(q) ||
          esc.inep.includes(q) ||
          esc.bairro.toLowerCase().includes(q)
      )
    : escolasCache;

  const visible = filtered.slice(0, 80);
  if (visible.length === 0) {
    listEl.innerHTML =
      '<div class="text-muted" style="font-size: 0.8rem;">Nenhuma escola com INEP de 8 dígitos corresponde ao filtro.</div>';
    return;
  }

  listEl.innerHTML = visible
    .map((esc) => {
      const checked = selectedIneps.has(esc.inep) ? 'checked' : '';
      const meta = [ `INEP ${esc.inep}`, esc.bairro || esc.zona ].filter(Boolean).join(' • ');
      return `
        <label class="prot-ent-school-opt">
          <input type="checkbox" value="${escapeHtml(esc.inep)}" data-prot-school-cb="true" ${checked} />
          <span>
            <strong>${escapeHtml(esc.nome)}</strong><br />
            <small class="text-muted">${escapeHtml(meta)}</small>
          </span>
        </label>
      `;
    })
    .join('');
}

function renderProtocolosLista(): void {
  const listEl = document.getElementById('protocolosEntradaLista');
  if (!listEl) return;

  if (protocolosCache.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state" style="padding: 20px;">
        <p class="empty-state-desc">Nenhum protocolo de entrada vinculado a chamados foi encontrado.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = protocolosCache
    .map((proto) => {
      const ineps = normalizarListaInepsProtocolo(proto.codigos_inep_envolvidos || []);
      const tickets = chamadosPorProtocolo.get(proto.id) || [];
      const ticketByInep = new Map<string, ChamadoVinculadoRow>();
      tickets.forEach((tk) => {
        const key = normalizarCodigoInep(tk.codigo_inep);
        if (key) ticketByInep.set(key, tk);
      });

      const statusLabel = STATUS_LABELS[proto.status_protocolo] || proto.status_protocolo;
      const rowsHtml = ineps
        .map((inep) => {
          const tk = ticketByInep.get(inep);
          const esc = escolasPorInep.get(inep);
          const escolaNome = esc?.nome || `Unidade Escolar INEP ${inep}`;
          const tkStatus = tk?.status || 'VISIBILIDADE_SETOR';
          const tkStatusLabel = tk ? STATUS_LABELS[tk.status] || tk.status : 'Restrito ao setor';
          const tkBadgeClass = tk ? getStatusBadgeClass(tkStatus) : 'badge-neutral';
          const protoTag = tk?.numero_protocolo
            ? `<span class="badge badge-neutral" style="font-family: var(--font-mono);">#${escapeHtml(tk.numero_protocolo)}</span>`
            : '';

          return `
            <div class="prot-ent-school-row">
              <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px; min-width:0;">
                <strong>${escapeHtml(escolaNome)}</strong>
                <button type="button" class="chamado-inep-pill" data-prot-open-ficha-inep="${escapeHtml(inep)}" title="Abrir Ficha Escola 360">
                  INEP ${escapeHtml(inep)}
                </button>
                ${protoTag}
              </div>
              <span class="badge ${tkBadgeClass}">${escapeHtml(tkStatusLabel)}</span>
            </div>
          `;
        })
        .join('');

      return `
        <article class="prot-ent-card" data-protocolo-card-id="${escapeHtml(proto.id)}">
          <div class="prot-ent-card-head">
            <div style="min-width: 0;">
              <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
                <strong style="font-family: var(--font-mono);">${escapeHtml(proto.numero_protocolo_entrada)}</strong>
                <span class="badge badge-neutral">${escapeHtml(proto.numero_oficio_origem)}</span>
                <span class="badge ${getStatusBadgeClass(proto.status_protocolo)}">${escapeHtml(statusLabel)}</span>
              </div>
              <div style="margin-top: 4px; font-weight: 600;">${escapeHtml(proto.assunto)}</div>
              <div class="text-muted" style="font-size: 0.8rem; margin-top: 2px;">
                Origem: ${escapeHtml(proto.orgao_remetente)} • Recebido em ${escapeHtml(formatarDataBr(proto.data_recebimento))} • Setor: ${escapeHtml(proto.setor_destino_codigo)}
              </div>
            </div>
            <span class="badge badge-info">${ineps.length} escola(s)</span>
          </div>

          <div class="prot-ent-schools-status">
            ${rowsHtml || '<div class="text-muted" style="font-size:0.8rem;">Sem INEP listado.</div>'}
          </div>

          <div class="prot-ent-card-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-prot-ver-chamados="${escapeHtml(proto.id)}">
              Ver chamados na Central
            </button>
            <button type="button" class="btn btn-primary btn-sm" data-prot-gerar-minuta="${escapeHtml(proto.id)}">
              Montar Rascunho de Resposta
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

export async function carregarProtocolosEntrada(): Promise<void> {
  const listEl = document.getElementById('protocolosEntradaLista');
  const client = getSupabaseClient();
  if (!client) {
    if (listEl) {
      listEl.innerHTML =
        '<div class="text-muted" style="font-size:0.84rem;">Conecte-se à conta SMEB para visualizar e registrar protocolos recebidos.</div>';
    }
    return;
  }

  try {
    const { data, error } = await client
      .from('oficios_protocolos_entrada')
      .select(
        'id, numero_protocolo_entrada, numero_oficio_origem, orgao_remetente, data_recebimento, assunto, resumo_demanda, setor_destino_codigo, codigos_inep_envolvidos, status_protocolo, criado_em, atualizado_em'
      )
      .order('criado_em', { ascending: false })
      .limit(30);

    if (error) {
      if (listEl) {
        listEl.innerHTML = `<div class="ficha360-conciliation-alert">${escapeHtml(traduzirErroSqlB2(error, 'protocolo').mensagem)}</div>`;
      }
      return;
    }

    protocolosCache = Array.isArray(data) ? (data as ProtocoloEntradaRow[]) : [];
    chamadosPorProtocolo = new Map();

    const ids = protocolosCache.map((p) => p.id).filter(Boolean);
    if (ids.length > 0) {
      const { data: tickets } = await client
        .from('pendencias_solicitacoes')
        .select('id, numero_protocolo, status, codigo_inep, escola_id, assunto_tipo, parecer_tecnico, atualizado_em, protocolo_entrada_id')
        .in('protocolo_entrada_id', ids);

      if (Array.isArray(tickets)) {
        for (const tk of tickets as ChamadoVinculadoRow[]) {
          const pid = String(tk.protocolo_entrada_id || '').trim();
          if (!pid) continue;
          const bucket = chamadosPorProtocolo.get(pid) || [];
          bucket.push(tk);
          chamadosPorProtocolo.set(pid, bucket);
        }
      }
    }

    renderProtocolosLista();
  } catch (err: any) {
    if (listEl) {
      listEl.innerHTML = `<div class="ficha360-conciliation-alert">Erro ao carregar protocolos recebidos: ${escapeHtml(err?.message || 'falha inesperada')}</div>`;
    }
  }
}

function exibirErroFormulario(msg: string | null): void {
  const box = document.getElementById('protEntFormErro');
  if (!box) return;
  if (!msg) {
    box.classList.add('hidden');
    box.textContent = '';
    return;
  }
  box.textContent = msg;
  box.classList.remove('hidden');
}

async function handleSubmitProtocolo(e: Event): Promise<void> {
  e.preventDefault();
  exibirErroFormulario(null);

  const client = getSupabaseClient();
  if (!client) {
    exibirErroFormulario('Sessão Supabase não disponível para registrar o protocolo.');
    return;
  }

  const numProto = (document.getElementById('protEntNumeroInput') as HTMLInputElement | null)?.value.trim() || '';
  const numOficio = (document.getElementById('protEntOficioOrigemInput') as HTMLInputElement | null)?.value.trim() || '';
  const orgao = (document.getElementById('protEntOrgaoInput') as HTMLInputElement | null)?.value.trim() || '';
  const dataRec = (document.getElementById('protEntDataInput') as HTMLInputElement | null)?.value.trim() || getTodayIso();
  const setor = (document.getElementById('protEntSetorSelect') as HTMLSelectElement | null)?.value.trim() || 'ENGENHARIA';
  const categoria =
    ((document.getElementById('protEntCategoriaSelect') as HTMLSelectElement | null)?.value.trim() as ProtocoloAbrirPayload['categoria_operacional']) ||
    'MANUTENCAO_ESCOLAR';
  const assunto = (document.getElementById('protEntAssuntoInput') as HTMLInputElement | null)?.value.trim() || '';
  const resumo = (document.getElementById('protEntResumoInput') as HTMLTextAreaElement | null)?.value.trim() || '';

  const codigosInep = normalizarListaInepsProtocolo(Array.from(selectedIneps));

  if (!numProto || !numOficio || !orgao || !assunto) {
    exibirErroFormulario('Preencha número do protocolo, ofício de origem, órgão remetente e assunto.');
    return;
  }
  if (codigosInep.length === 0) {
    exibirErroFormulario('Selecione pelo menos 1 unidade escolar com INEP válido de 8 dígitos.');
    return;
  }

  const btn = document.getElementById('btnSalvarProtocoloEntrada') as HTMLButtonElement | null;
  setButtonBusy(btn, true, 'Abrindo chamados...');

  try {
    const payload: ProtocoloAbrirPayload = {
      numero_protocolo_entrada: numProto,
      numero_oficio_origem: numOficio,
      orgao_remetente: orgao,
      data_recebimento: dataRec,
      assunto,
      resumo_demanda: resumo || undefined,
      setor_destino_codigo: setor,
      categoria_operacional: categoria,
      codigos_inep_envolvidos: codigosInep
    };

    const { data, error } = await client.rpc('rpc_protocolo_abrir_chamados_vinculados', {
      p_payload: payload
    });

    if (error) {
      const traduzido = traduzirErroSqlB2(error, 'protocolo');
      exibirErroFormulario(traduzido.mensagem);
      return;
    }

    const res = data as ProtocoloAbrirResponse | null;
    const qtd = Array.isArray(res?.chamados) ? res!.chamados.length : codigosInep.length;
    window.OlymposApp?.showToast?.(
      `Protocolo ${numProto} registrado com ${qtd} chamado(s) vinculado(s)!`,
      'success'
    );

    const form = document.getElementById('formProtocoloEntrada') as HTMLFormElement | null;
    form?.reset();
    const dataInput = document.getElementById('protEntDataInput') as HTMLInputElement | null;
    if (dataInput) dataInput.value = getTodayIso();
    selectedIneps = new Set();
    schoolSearchTerm = '';
    const buscaEl = document.getElementById('protEntEscolaBusca') as HTMLInputElement | null;
    if (buscaEl) buscaEl.value = '';
    renderSelectedTags();
    renderSchoolCheckboxList();
    await carregarProtocolosEntrada();
  } catch (err: any) {
    exibirErroFormulario(traduzirErroSqlB2(err, 'protocolo').mensagem);
  } finally {
    setButtonBusy(btn, false);
  }
}

async function handleGerarMinuta(protocoloId: string, btn: HTMLButtonElement | null): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const proto = protocolosCache.find((p) => p.id === protocoloId);
  setButtonBusy(btn, true, 'Gerando minuta...');

  try {
    const { data, error } = await client.rpc('rpc_protocolo_gerar_minuta_resposta', {
      p_protocolo_id: protocoloId
    });

    if (error) {
      const traduzido = traduzirErroSqlB2(error, 'minuta');
      window.OlymposApp?.showToast?.(traduzido.mensagem, 'warning');
      return;
    }

    const minuta = data as ProtocoloMinutaResponse;
    const textoPr2018 = montarTextoMinutaPr2018(minuta, proto);
    window.OlymposOficiosBridge?.aplicarMinutaProtocoloEntrada?.(minuta, proto || null, textoPr2018);
  } catch (err: any) {
    window.OlymposApp?.showToast?.(traduzirErroSqlB2(err, 'minuta').mensagem, 'warning');
  } finally {
    setButtonBusy(btn, false);
  }
}

function bindEvents(root: HTMLElement): void {
  if ((root as any)._boundProtEnt) return;
  (root as any)._boundProtEnt = true;

  root.addEventListener('submit', (e) => {
    const form = (e.target as HTMLElement | null)?.closest('#formProtocoloEntrada');
    if (form) {
      void handleSubmitProtocolo(e);
    }
  });

  root.addEventListener('input', (e) => {
    const target = e.target as HTMLInputElement | null;
    if (target?.id === 'protEntEscolaBusca') {
      schoolSearchTerm = target.value || '';
      renderSchoolCheckboxList();
    }
  });

  root.addEventListener('change', (e) => {
    const cb = e.target as HTMLInputElement | null;
    if (cb?.matches('[data-prot-school-cb]')) {
      const inep = normalizarCodigoInep(cb.value);
      if (!inep) return;
      if (cb.checked) selectedIneps.add(inep);
      else selectedIneps.delete(inep);
      renderSelectedTags();
    }
  });

  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const rmBtn = target.closest('[data-prot-rm-inep]') as HTMLElement | null;
    if (rmBtn) {
      const inep = normalizarCodigoInep(rmBtn.getAttribute('data-prot-rm-inep'));
      if (inep) {
        selectedIneps.delete(inep);
        renderSelectedTags();
        renderSchoolCheckboxList();
      }
      return;
    }

    if (target.closest('#btnToggleFormProtocoloEntrada')) {
      const wrap = document.getElementById('protEntFormWrap');
      const btnToggle = document.getElementById('btnToggleFormProtocoloEntrada');
      if (!wrap || !btnToggle) return;
      const hiddenNow = wrap.classList.toggle('hidden');
      const expanded = !hiddenNow;
      btnToggle.setAttribute('aria-expanded', String(expanded));
      btnToggle.textContent = expanded ? 'Ocultar formulário' : 'Novo protocolo';
      if (expanded) {
        (document.getElementById('protEntNumeroInput') as HTMLInputElement | null)?.focus();
      }
      return;
    }

    if (target.closest('#btnAtualizarProtocolosEntrada')) {
      void carregarProtocolosEntrada();
      return;
    }

    const fichaBtn = target.closest('[data-prot-open-ficha-inep]') as HTMLElement | null;
    if (fichaBtn) {
      const inep = normalizarCodigoInep(fichaBtn.getAttribute('data-prot-open-ficha-inep'));
      if (inep) {
        const esc = escolasPorInep.get(inep);
        void import('./escolas/fichaEscola360Drawer').then((mod) =>
          mod.openFichaEscola360Drawer({
            id: esc?.id || null,
            inep,
            nome: esc?.nome || null,
            bairroDistrito: esc?.bairro || null,
            zona: esc?.zona || null
          })
        );
      }
      return;
    }

    const verChamadosBtn = target.closest('[data-prot-ver-chamados]') as HTMLElement | null;
    if (verChamadosBtn) {
      const pid = verChamadosBtn.getAttribute('data-prot-ver-chamados');
      if (pid) {
        window.location.hash = `#chamados?protocolo=${encodeURIComponent(pid)}`;
      }
      return;
    }

    const minutaBtn = target.closest('[data-prot-gerar-minuta]') as HTMLButtonElement | null;
    if (minutaBtn) {
      const pid = minutaBtn.getAttribute('data-prot-gerar-minuta');
      if (pid) {
        void handleGerarMinuta(pid, minutaBtn);
      }
    }
  });
}

export async function mountOficiosProtocolosBridge(): Promise<void> {
  const root = document.getElementById('oficiosProtocolosEntradaRoot');
  if (!root) return;

  await carregarCatalogoEscolasValidas();

  const setoresOpts = getSetoresDisponiveis()
    .map(
      (s) =>
        `<option value="${escapeHtml(s.codigo)}" ${s.codigo === 'ENGENHARIA' ? 'selected' : ''}>${escapeHtml(s.nome)} (${escapeHtml(s.codigo)})</option>`
    )
    .join('');

  const podeCriar = podeCriarProtocolo();

  root.innerHTML = `
    <div class="prot-ent-shell">
      <div class="card-header-row">
        <div>
          <h2 class="section-title">Protocolos recebidos</h2>
          <p class="section-desc">
            Vincule um ofício recebido a uma ou mais escolas (INEP) para acompanhar cada chamado e montar a minuta de resposta em rascunho.
          </p>
        </div>
        <div class="prot-ent-head-actions">
          ${
            podeCriar
              ? '<button type="button" id="btnToggleFormProtocoloEntrada" class="btn btn-primary btn-sm" aria-expanded="false" aria-controls="protEntFormWrap">Novo protocolo</button>'
              : ''
          }
          <button type="button" id="btnAtualizarProtocolosEntrada" class="btn btn-secondary btn-sm">
            Atualizar
          </button>
        </div>
      </div>

      ${
        podeCriar
          ? `
      <div id="protEntFormWrap" class="prot-ent-form-wrap hidden">
      <form id="formProtocoloEntrada" class="prot-ent-form" novalidate>
        <div class="prot-ent-grid">
          <div class="field-group">
            <label for="protEntNumeroInput">Nº Protocolo de Entrada *</label>
            <input type="text" id="protEntNumeroInput" class="input-clean" placeholder="Ex: PROT-2026-041" required />
          </div>
          <div class="field-group">
            <label for="protEntOficioOrigemInput">Ofício de Origem *</label>
            <input type="text" id="protEntOficioOrigemInput" class="input-clean" placeholder="Ex: Ofício nº 142/2026 - MP/RN" required />
          </div>
          <div class="field-group">
            <label for="protEntOrgaoInput">Órgão Remetente *</label>
            <input type="text" id="protEntOrgaoInput" class="input-clean" placeholder="Ex: Ministério Público / TCE / Câmara" required />
          </div>
          <div class="field-group">
            <label for="protEntDataInput">Data de Recebimento</label>
            <input type="date" id="protEntDataInput" class="input-clean" value="${escapeHtml(getTodayIso())}" />
          </div>
          <div class="field-group">
            <label for="protEntSetorSelect">Setor de Destino *</label>
            <select id="protEntSetorSelect" class="input-clean">${setoresOpts}</select>
          </div>
          <div class="field-group">
            <label for="protEntCategoriaSelect">Categoria Operacional *</label>
            <select id="protEntCategoriaSelect" class="input-clean">
              <option value="MANUTENCAO_ESCOLAR" selected>Manutenção Escolar</option>
              <option value="GERAL">Geral</option>
              <option value="PRAZO_NORMATIVO">Prazo Normativo</option>
              <option value="DIARIO_OFICIAL">Diário Oficial</option>
              <option value="PATRIMONIO_ESTOQUE">Patrimônio e Estoque</option>
            </select>
          </div>
        </div>

        <div class="field-group">
          <label for="protEntAssuntoInput">Assunto / Demanda *</label>
          <input type="text" id="protEntAssuntoInput" class="input-clean" placeholder="Ex: Vistoria elétrica e cobertura em duas unidades escolares" required />
        </div>

        <div class="field-group">
          <label for="protEntResumoInput">Resumo da Demanda</label>
          <textarea id="protEntResumoInput" class="input-clean" rows="2" placeholder="Síntese opcional para instrução inicial dos chamados vinculados..."></textarea>
        </div>

        <div class="prot-ent-school-picker">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px;">
            <label for="protEntEscolaBusca" style="margin:0; font-size:0.845rem; font-weight:600; color:var(--ol-ink);">Unidades Escolares Envolvidas (INEP válido) *</label>
            <span id="protEntSelectedCount" class="badge badge-neutral">0 escola(s) selecionada(s)</span>
          </div>
          <input type="search" id="protEntEscolaBusca" class="input-clean" placeholder="Buscar escola por nome, INEP de 8 dígitos ou bairro..." autocomplete="off" />
          <div id="protEntSelectedTags" class="prot-ent-selected-tags"></div>
          <div id="protEntSchoolList" class="prot-ent-school-list"></div>
          <div class="text-muted" style="font-size: 0.74rem;">
            Somente unidades com código INEP oficial de 8 dígitos podem ser vinculadas diretamente em lote.
          </div>
        </div>

        <div id="protEntFormErro" class="ficha360-conciliation-alert hidden" role="alert"></div>

        <div style="display:flex; justify-content:flex-end;">
          <button type="submit" id="btnSalvarProtocoloEntrada" class="btn btn-primary">
            Registrar Protocolo e Abrir Chamados
          </button>
        </div>
      </form>
      </div>
      `
          : '<div class="ficha360-conciliation-alert">Seu perfil está em modo somente-leitura para abertura de protocolos vinculados.</div>'
      }

      <div id="protocolosEntradaLista" class="prot-ent-cards-list">
        <div class="text-muted" style="font-size: 0.85rem;">Carregando protocolos recebidos...</div>
      </div>
    </div>
  `;

  renderSelectedTags();
  renderSchoolCheckboxList();
  bindEvents(root);
  await carregarProtocolosEntrada();
}
