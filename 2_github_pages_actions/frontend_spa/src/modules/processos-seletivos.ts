/**
 * Onda 5 — Módulo Lazy de Processos Seletivos Simplificados (Motor Niké PSS).
 * Carregado sob demanda via routeLoader.ts (#processos-seletivos / #pss).
 */

import '../styles/pessoal.css';
import '../styles/onda5.css';
import pssTemplateHtml from '../templates/pages/processos-seletivos.html?raw';
import {
  escPss,
  formatarCriterioPss,
  formatarRotuloPss,
  getSupabaseClientPss,
  notifyPss,
  type PssEdital,
  type PssEtapaConfig,
  type PssSegmento
} from './pss/pssUtils';
import { renderSchemaMapperPanel, resetSchemaMapperState } from './pss/schemaMapper';
import { renderTriagemPanel, type PssInscricaoResumo } from './pss/triagemPanel';
import { renderCheckinDocumentalPanel } from './pss/checkinDocumental';
import { renderGradeNotasPanel, type PssCriterioAvaliacao, type PssNotaLancamento } from './pss/gradeNotas';
import { renderSegundaFasePanel } from './pss/segundaFase';
import { renderRecursosManagerPanel, type PssRecursoItem, type PssSnapshotItem } from './pss/recursosManager';
import { renderPublicacoesGeneratorPanel, type PssPublicacaoItem } from './pss/publicacoesGenerator';
import { renderConvocacoesManagerPanel, type PssConvocacaoHeader, type PssConvocacaoItem } from './pss/convocacoesManager';

export const routeId = 'processos-seletivos';
export const htmlTemplate = pssTemplateHtml;

interface PssRuntimeState {
  editais: PssEdital[];
  selectedEditalId: string;
  activeTab: string;
  showNewEditalForm: boolean;
  segmentos: PssSegmento[];
  etapas: PssEtapaConfig[];
  criterios: PssCriterioAvaliacao[];
  inscricoes: PssInscricaoResumo[];
  notas: PssNotaLancamento[];
  recursos: PssRecursoItem[];
  snapshots: PssSnapshotItem[];
  publicacoes: PssPublicacaoItem[];
  convocacoes: PssConvocacaoHeader[];
  itensConv: PssConvocacaoItem[];
}

const PSS_VALID_TABS = new Set([
  'editais',
  'mapeamento',
  'triagem',
  'checkin',
  'notas',
  'segunda-fase',
  'recursos',
  'publicacoes',
]);

function sanitizarPssTab(raw: string | null | undefined): string {
  const val = String(raw || '').trim().toLowerCase();
  return PSS_VALID_TABS.has(val) ? val : 'editais';
}

function lerPssTabDaUrl(): { tab: string; invalida: boolean } {
  const hash = String(window.location.hash || '');
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return { tab: 'editais', invalida: false };
  try {
    const raw = (new URLSearchParams(hash.slice(qIdx + 1)).get('tab') || '').trim().toLowerCase();
    if (!raw) return { tab: 'editais', invalida: false };
    if (!PSS_VALID_TABS.has(raw)) return { tab: 'editais', invalida: true };
    return { tab: raw, invalida: false };
  } catch {
    return { tab: 'editais', invalida: true };
  }
}

function setActiveTab(tab: string, historyMode: 'push' | 'replace' | 'none' = 'push'): void {
  const safeTab = sanitizarPssTab(tab);
  state.activeTab = safeTab;
  if (historyMode !== 'none') {
    const route = String(window.location.hash || '').replace(/^#/, '').split('?')[0].trim();
    if (route === 'processos-seletivos' || route === 'pss') {
      const nextHash =
        safeTab === 'editais'
          ? '#processos-seletivos'
          : `#processos-seletivos?tab=${encodeURIComponent(safeTab)}`;
      if (window.location.hash !== nextHash) {
        if (historyMode === 'push') window.history.pushState(window.history.state, '', nextHash);
        else window.history.replaceState(window.history.state, '', nextHash);
      }
    }
  }
  renderActiveTab();
}

const state: PssRuntimeState = {
  editais: [],
  selectedEditalId: '',
  activeTab: 'editais',
  showNewEditalForm: false,
  segmentos: [],
  etapas: [],
  criterios: [],
  inscricoes: [],
  notas: [],
  recursos: [],
  snapshots: [],
  publicacoes: [],
  convocacoes: [],
  itensConv: []
};

let eventsBound = false;
let editalLoadSeq = 0;

function limparDadosEdital(): void {
  state.segmentos = [];
  state.etapas = [];
  state.criterios = [];
  state.inscricoes = [];
  state.notas = [];
  state.recursos = [];
  state.snapshots = [];
  state.publicacoes = [];
  state.convocacoes = [];
  state.itensConv = [];
  resetSchemaMapperState();
}

function getSelectedEdital(): PssEdital | null {
  return state.editais.find((e) => e.id === state.selectedEditalId) || state.editais[0] || null;
}

function rotuloPss(valor?: string | null): string {
  return formatarRotuloPss(valor);
}

function renderEditaisEEtapasTab(container: HTMLElement): void {
  const edital = getSelectedEdital();
  const formHtml = (!state.showNewEditalForm && state.editais.length > 0)
    ? ''
    : '<div class="surface-card" style="padding:20px; margin-bottom:16px;">' +
        '<h3 style="margin-top:0;">Cadastrar Novo Edital PSS</h3>' +
        '<form id="pssNovoEditalForm" class="pss-grid-2" style="gap:10px;">' +
          '<div><label for="pssNewNumEdital">Número do Edital</label><input type="text" id="pssNewNumEdital" class="input-clean" placeholder="001/2026" required /></div>' +
          '<div><label for="pssNewTituloEdital">Título do PSS</label><input type="text" id="pssNewTituloEdital" class="input-clean" placeholder="PSS Contratação Temporária SMEB 2026" required /></div>' +
          '<div><label for="pssNewRegraDup">Regra de Desduplicação</label><select id="pssNewRegraDup" class="input-clean"><option value="POR_EDITAL">Última inscrição por Edital (1 cargo)</option><option value="POR_EDITAL_CARGO">Última inscrição por Edital + Cargo</option></select></div>' +
          '<div><label for="pssNewVigFim">Vigência Prevista até</label><input type="date" id="pssNewVigFim" class="input-clean" /></div>' +
          '<div style="grid-column:1 / -1;"><button type="submit" class="btn btn-primary btn-sm">Criar Edital PSS</button></div>' +
        '</form>' +
      '</div>';

  if (!edital) {
    container.innerHTML = formHtml + '<div class="surface-card" style="padding:20px;">Nenhum edital cadastrado. Crie o primeiro edital PSS acima.</div>';
    bindEditaisTabHandlers(container);
    return;
  }

  const segRows = state.segmentos.map((s) => {
    const certs = Array.isArray(s.certificacoes_exigidas_json) ? s.certificacoes_exigidas_json : [];
    const certsHuman = certs.map((c) => formatarCriterioPss(c));
    let certsCell = '<span class="section-desc">Não exigida</span>';
    if (s.exige_certificacao && certsHuman.length > 0) {
      const visiveis = certsHuman.slice(0, 3).map((c) => `<span class="pss-crit-chip">${escPss(c)}</span>`).join('');
      const extras = certsHuman.length > 3
        ? `<span class="pss-crit-chip pss-crit-chip--more" title="${escPss(certsHuman.join(', '))}">+${certsHuman.length - 3}</span>`
        : '';
      certsCell = `<div class="pss-crit-chips">${visiveis}${extras}</div>`;
    } else if (s.exige_certificacao) {
      certsCell = '<span class="pss-crit-chip">Exigida</span>';
    }
    return (
      '<tr>' +
        `<td data-label="Cargo"><strong>${escPss(s.cargo_nome)}</strong></td>` +
        `<td data-label="Região">${escPss(s.regiao_nome || 'Município Único')}</td>` +
        `<td data-label="Vagas">${s.vagas_imediatas} + ${s.vagas_cr} CR</td>` +
        `<td data-label="Certificações e critérios">${certsCell}</td>` +
      '</tr>'
    );
  }).join('');

  const etapasRows = state.etapas.map((et) => (
    '<tr>' +
      `<td data-label="Etapa"><strong>${et.ordem}ª · ${escPss(et.titulo_etapa)}</strong><small>${escPss(rotuloPss(et.tipo_etapa))}</small></td>` +
      `<td data-label="Cargo">${escPss(et.cargo_nome || 'Todos os cargos')}</td>` +
      `<td data-label="Peso / mín.">Peso ${Number(et.peso || 1)} · Mín. ${Number(et.nota_minima || 0)}</td>` +
      `<td data-label="Situação"><span class="pill-badge">${escPss(rotuloPss(et.status_etapa))}</span><small>${escPss(rotuloPss(et.carater))}</small></td>` +
    '</tr>'
  )).join('');

  container.innerHTML =
    formHtml +
    '<div class="pss-grid-2 pss-overview">' +
      '<div class="surface-card" style="padding:20px;">' +
        '<h3 style="margin-top:0;">Vagas e regiões</h3>' +
        `<details class="pss-add"${state.segmentos.length ? '' : ' open'}><summary>Adicionar segmento</summary>` +
        '<form id="pssNovoSegmentoForm" class="pss-grid-2" style="gap:8px;">' +
          '<div><label for="pssSegCargo">Cargo *</label><input type="text" id="pssSegCargo" class="input-clean" placeholder="Ex: Motorista Escolar" required /></div>' +
          '<div><label for="pssSegRegiao">Região / Polo (vazio = único)</label><input type="text" id="pssSegRegiao" class="input-clean" placeholder="Ex: Zona Rural Norte" /></div>' +
          '<div><label for="pssSegVagas">Vagas Imediatas</label><input type="number" id="pssSegVagas" min="0" class="input-clean" value="5" /></div>' +
          '<div><label for="pssSegCr">Cadastro Reserva</label><input type="number" id="pssSegCr" min="0" class="input-clean" value="10" /></div>' +
          '<div style="grid-column:1 / -1;"><label for="pssSegCerts">Certificações obrigatórias eliminatórias (separadas por vírgula)</label><input type="text" id="pssSegCerts" class="input-clean" placeholder="Ex: CNH_D_VALIDA, CURSO_TRANSPORTE_ESCOLAR" /></div>' +
          '<div style="grid-column:1 / -1;"><button type="submit" class="btn btn-secondary btn-sm">+ Salvar segmento</button></div>' +
        '</form></details>' +
        `<div class="pss-table-scroll">${state.segmentos.length ? `<table class="clean-table table-responsive-cards"><thead><tr><th>Cargo</th><th>Região</th><th>Vagas</th><th>Certificações e critérios</th></tr></thead><tbody>${segRows}</tbody></table>` : '<p class="section-desc">Sem segmentos cadastrados.</p>'}</div>` +
      '</div>' +
      '<div class="surface-card" style="padding:20px;">' +
        '<h3 style="margin-top:0;">Etapas, critérios e pesos</h3>' +
        `<details class="pss-add"${state.etapas.length ? '' : ' open'}><summary>Adicionar etapa</summary>` +
        '<form id="pssNovaEtapaForm" class="pss-grid-2" style="gap:8px;">' +
          '<div><label for="pssEtapaTitulo">Título da etapa *</label><input type="text" id="pssEtapaTitulo" class="input-clean" placeholder="1ª Fase: Análise de Títulos" required /></div>' +
          '<div><label for="pssEtapaTipo">Modalidade</label><select id="pssEtapaTipo" class="input-clean"><option value="TITULOS">1ª Fase: Títulos / Qualificações</option><option value="TRIAGEM_DOCUMENTAL">Triagem Documental</option><option value="CHECKLIST_HABILITACAO">Checklist Habilitação</option><option value="ENTREVISTA">2ª Fase: Entrevista Presencial</option><option value="PROVA_PRATICA">2ª Fase: Prova Prática</option></select></div>' +
          '<div><label for="pssEtapaCargo">Restringir a cargo (opcional)</label><input type="text" id="pssEtapaCargo" class="input-clean" placeholder="Motorista Escolar" /></div>' +
          '<div><label for="pssEtapaCarater">Caráter</label><select id="pssEtapaCarater" class="input-clean"><option value="CLASSIFICATORIO">Classificatório</option><option value="ELIMINATORIO">Eliminatório</option><option value="MISTO">Classificatório e Eliminatório</option></select></div>' +
          '<div><label for="pssEtapaPeso">Peso</label><input type="number" id="pssEtapaPeso" min="0.1" step="0.1" class="input-clean" value="1" /></div>' +
          '<div><label for="pssEtapaNotaMin">Nota mínima</label><input type="number" id="pssEtapaNotaMin" min="0" step="0.5" class="input-clean" value="0" /></div>' +
          '<div style="grid-column:1 / -1;"><button type="submit" class="btn btn-secondary btn-sm">+ Salvar etapa</button></div>' +
        '</form></details>' +
        `<div class="pss-table-scroll">${state.etapas.length ? `<table class="clean-table table-responsive-cards"><thead><tr><th>Etapa</th><th>Cargo</th><th>Peso / mín.</th><th>Situação</th></tr></thead><tbody>${etapasRows}</tbody></table>` : '<p class="section-desc">Nenhuma etapa configurada.</p>'}</div>` +
        '<p class="section-desc" style="margin-top:12px;">O encerramento e a anonimização LGPD pós-vigência ficam isolados na fase <strong>Publicações</strong>.</p>' +
      '</div>' +
    '</div>';

  bindEditaisTabHandlers(container);
}

function bindEditaisTabHandlers(container: HTMLElement): void {
  container.querySelector<HTMLFormElement>('#pssNovoEditalForm')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const client = getSupabaseClientPss();
    if (!client) return;
    const numero_edital = (container.querySelector<HTMLInputElement>('#pssNewNumEdital')?.value || '').trim();
    const titulo = (container.querySelector<HTMLInputElement>('#pssNewTituloEdital')?.value || '').trim();
    const regra_duplicidade = container.querySelector<HTMLSelectElement>('#pssNewRegraDup')?.value || 'POR_EDITAL';
    const vigencia_fim = container.querySelector<HTMLInputElement>('#pssNewVigFim')?.value || null;

    const { data, error } = await client
      .from('pss_editais')
      .insert({ numero_edital, titulo, regra_duplicidade, vigencia_fim, status: 'EM_ANDAMENTO' })
      .select()
      .single();
    if (error) {
      notifyPss(`Erro ao criar edital PSS: ${error.message}`, true);
      return;
    }
    state.selectedEditalId = data.id;
    state.showNewEditalForm = false;
    notifyPss(`Edital PSS ${numero_edital} criado!`);
    await loadAllPssData();
  });

  const edital = getSelectedEdital();
  if (!edital) return;

  container.querySelector<HTMLFormElement>('#pssNovoSegmentoForm')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const client = getSupabaseClientPss();
    if (!client) return;
    const cargo_nome = (container.querySelector<HTMLInputElement>('#pssSegCargo')?.value || '').trim();
    const regiao_nome = (container.querySelector<HTMLInputElement>('#pssSegRegiao')?.value || '').trim() || null;
    const vagas_imediatas = parseInt(container.querySelector<HTMLInputElement>('#pssSegVagas')?.value || '0', 10) || 0;
    const vagas_cr = parseInt(container.querySelector<HTMLInputElement>('#pssSegCr')?.value || '0', 10) || 0;
    const certsRaw = (container.querySelector<HTMLInputElement>('#pssSegCerts')?.value || '').trim();
    const certs = certsRaw ? certsRaw.split(',').map((c) => c.trim()).filter(Boolean) : [];

    const { error } = await client.from('pss_segmentos').insert({
      edital_id: edital.id,
      cargo_nome,
      regiao_nome,
      vagas_imediatas,
      vagas_cr,
      exige_certificacao: certs.length > 0,
      certificacoes_exigidas_json: certs
    });
    if (error) {
      notifyPss(`Erro ao adicionar segmento: ${error.message}`, true);
      return;
    }
    notifyPss(`Segmento "${cargo_nome}" adicionado.`);
    await loadEditalDetails();
  });

  container.querySelector<HTMLFormElement>('#pssNovaEtapaForm')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const client = getSupabaseClientPss();
    if (!client) return;
    const titulo_etapa = (container.querySelector<HTMLInputElement>('#pssEtapaTitulo')?.value || '').trim();
    const tipo_etapa = container.querySelector<HTMLSelectElement>('#pssEtapaTipo')?.value || 'TITULOS';
    const cargo_nome = (container.querySelector<HTMLInputElement>('#pssEtapaCargo')?.value || '').trim() || null;
    const carater = container.querySelector<HTMLSelectElement>('#pssEtapaCarater')?.value || 'CLASSIFICATORIO';
    const peso = Number(container.querySelector<HTMLInputElement>('#pssEtapaPeso')?.value || 1) || 1;
    const nota_minima = Number(container.querySelector<HTMLInputElement>('#pssEtapaNotaMin')?.value || 0) || 0;

    const { error } = await client.from('pss_etapas_config').insert({
      edital_id: edital.id,
      ordem: state.etapas.length + 1,
      titulo_etapa,
      tipo_etapa,
      cargo_nome,
      carater,
      peso,
      nota_minima
    });
    if (error) {
      notifyPss(`Erro ao adicionar etapa: ${error.message}`, true);
      return;
    }
    notifyPss(`Etapa "${titulo_etapa}" configurada.`);
    await loadEditalDetails();
  });
}

function renderRoteiroPss(): void {
  const host = document.getElementById('pssRoteiroPanel');
  if (!host) return;
  const ativas = state.inscricoes.filter((i) => i.status_triagem === 'ATIVA').length;
  const quarentena = state.inscricoes.filter((i) => i.status_triagem === 'QUARENTENA_CONFLITO').length;
  const checkins = state.inscricoes.filter((i) => i.status_documental === 'DOCUMENTACAO_ENTREGUE').length;
  const f2Count = state.etapas.filter((e) => e.tipo_etapa === 'ENTREVISTA' || e.tipo_etapa === 'PROVA_PRATICA').length;
  const grupos = [
    {
      titulo: '1. Edital',
      itens: [
        { tab: 'editais', rotulo: 'Edital e etapas', badge: `${state.segmentos.length} seg. · ${state.etapas.length} et.` },
      ],
    },
    {
      titulo: '2. Inscrições',
      itens: [
        { tab: 'mapeamento', rotulo: 'Mapeador', badge: state.editais.length ? 'Pronto' : '—' },
        { tab: 'triagem', rotulo: 'Triagem', badge: `${ativas} at. · ${quarentena} q.` },
        { tab: 'checkin', rotulo: 'Check-in', badge: `${checkins} conf.` },
      ],
    },
    {
      titulo: '3. Avaliação',
      itens: [
        { tab: 'notas', rotulo: '1ª fase', badge: `${state.criterios.length} crit.` },
        { tab: 'segunda-fase', rotulo: '2ª fase', badge: `${f2Count} et.` },
        { tab: 'recursos', rotulo: 'Recursos', badge: `${state.recursos.length} rec.` },
      ],
    },
    {
      titulo: '4. Publicações',
      itens: [
        { tab: 'publicacoes', rotulo: 'Publicações e convocação', badge: `${state.publicacoes.length} pub. · ${state.convocacoes.length} ch.` },
      ],
    },
  ];
  host.innerHTML =
    '<div class="card-header-row" style="margin-bottom:4px;">' +
      '<div><h3 class="section-title" style="margin:0;">Roteiro completo do processo seletivo (8 tarefas)</h3>' +
      '<p class="section-desc" style="margin:2px 0 0;">Use as setas, Home, End ou Enter para navegar entre as tarefas. Pressione Esc para fechar.</p></div>' +
      '<button type="button" id="btnPssFecharRoteiro" class="btn btn-ghost btn-sm">Fechar roteiro</button>' +
    '</div>' +
    '<div class="pss-roteiro-grid">' +
      grupos.map((g) =>
        `<div class="pss-roteiro-group"><h4 class="pss-roteiro-group-title">${escPss(g.titulo)}</h4>` +
        g.itens.map((it) =>
          `<button type="button" class="pss-roteiro-task${state.activeTab === it.tab ? ' is-active' : ''}" data-roteiro-tab="${escPss(it.tab)}">` +
            `<span>${escPss(it.rotulo)}</span><span class="pill-badge">${escPss(it.badge)}</span>` +
          '</button>'
        ).join('') +
        '</div>'
      ).join('') +
    '</div>';
  host.querySelector('#btnPssFecharRoteiro')?.addEventListener('click', () => {
    host.classList.add('hidden');
    const toggle = document.getElementById('btnPssVerRoteiro');
    toggle?.setAttribute('aria-expanded', 'false');
    toggle?.focus();
  });
}

function renderGovernancaLgpdPss(host: HTMLElement, edital: PssEdital): void {
  const vigencia = edital.vigencia_fim
    ? `Vigência prevista até ${escPss(edital.vigencia_fim)} (+365 dias de retenção legal).`
    : 'Defina a data de fim de vigência no edital para acompanhar o prazo legal (+365 dias).';
  host.innerHTML =
    '<section class="pss-governance-card" aria-labelledby="pssLgpdGovTitulo">' +
      '<div>' +
        '<h3 id="pssLgpdGovTitulo" style="margin:0 0 4px;">Encerramento e retenção LGPD</h3>' +
        `<p class="section-desc" style="margin:0;">${vigencia} Exige autorização de governança, confirmação explícita e verificação em duas etapas (MFA AAL2).</p>` +
      '</div>' +
      '<button type="button" id="btnPssRetencaoLgpd" class="btn btn-secondary btn-sm">Anonimizar dados após a vigência (MFA)</button>' +
    '</section>';
  host.querySelector('#btnPssRetencaoLgpd')?.addEventListener('click', async () => {
    const confirmed = window.OlymposDialog?.confirmarAcao
      ? await window.OlymposDialog.confirmarAcao({
          title: 'Verificação de Retenção LGPD',
          message: `Confirmar verificação de retenção e anonimização pós-vigência para o Edital ${edital.numero_edital}? Esta ação exige MFA e só anonimiza registros fora do prazo legal.`,
          confirmLabel: 'Executar verificação',
          danger: true,
        })
      : false;
    if (!confirmed) return;
    const client = getSupabaseClientPss();
    const { data, error } = await client.rpc('rpc_pss_aplicar_retencao_lgpd', { p_edital_id: edital.id, p_dias_apos_vigencia: 365 });
    if (error) {
      notifyPss(`Falha na retenção LGPD: ${error.message}`, true);
      return;
    }
    notifyPss(data?.ok ? `LGPD: ${data.candidatos_anonimizados} registro(s) anonimizados.` : (data?.mensagem || 'Retenção verificada.'));
  });
}

function etapaDoAssistente(aba: string): string {
  if (aba === 'triagem' || aba === 'checkin') return 'mapeamento';
  if (aba === 'segunda-fase' || aba === 'recursos') return 'notas';
  return aba;
}

function renderActiveTab(): void {
  const etapa = etapaDoAssistente(state.activeTab);
  document.querySelectorAll<HTMLElement>('#pssUi5Wizard [data-pss-step]').forEach((el) => {
    const isCurrent = el.dataset.pssStep === etapa;
    el.toggleAttribute('selected', isCurrent);
    if (isCurrent) {
      el.setAttribute('aria-current', 'step');
    } else {
      el.removeAttribute('aria-current');
    }
  });
  const edital = getSelectedEdital();
  const novo = document.getElementById('btnPssToggleNovoEdital');
  if (novo) {
    const visivel = state.activeTab === 'editais' && (state.showNewEditalForm || !edital);
    novo.setAttribute('aria-expanded', String(visivel));
    novo.textContent = visivel && edital ? 'Fechar cadastro' : '+ Novo edital';
  }
  const selEl = document.getElementById('pssEditalSelect') as HTMLSelectElement | null;
  const badgeEl = document.getElementById('pssEditalStatusBadge');

  if (selEl) {
    selEl.innerHTML = state.editais.length === 0
      ? '<option value="">Nenhum edital cadastrado</option>'
      : state.editais
          .map((e) => `<option value="${escPss(e.id)}"${e.id === edital?.id ? ' selected' : ''}>Edital ${escPss(e.numero_edital)} — ${escPss(e.titulo)}</option>`)
          .join('');
  }
  if (badgeEl) {
    const rotulo = rotuloPss(edital?.status);
    badgeEl.textContent = edital ? [rotulo || 'Edital selecionado', edital.ano].filter(Boolean).join(' · ') : 'Sem edital ativo';
  }

  const tabMap: Record<string, string> = {
    'editais': 'pssTabEditais',
    'mapeamento': 'pssTabMapeamento',
    'triagem': 'pssTabTriagem',
    'checkin': 'pssTabCheckin',
    'notas': 'pssTabNotas',
    'segunda-fase': 'pssTabSegundaFase',
    'recursos': 'pssTabRecursos',
    'publicacoes': 'pssTabPublicacoes'
  };

  Object.entries(tabMap).forEach(([tabKey, domId]) => {
    const el = document.getElementById(domId);
    if (!el) return;
    el.classList.toggle('hidden', state.activeTab !== tabKey);
  });

  document.querySelectorAll<HTMLButtonElement>('.pss-subtab-btn').forEach((btn) => {
    const active = btn.dataset.pssTab === state.activeTab;
    const phase = btn.dataset.pssPhase || etapaDoAssistente(btn.dataset.pssTab || '');
    const outside = phase !== etapa;
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('is-outside-phase', outside);
    btn.hidden = outside;
    btn.tabIndex = active ? 0 : -1;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  renderRoteiroPss();

  const orientacao = document.getElementById('pssOrientacao');
  if (orientacao) {
    const fases: Record<string, string> = { editais: '1 de 4 · Edital e etapas', mapeamento: '2 de 4 · Inscrições', notas: '3 de 4 · Avaliação', publicacoes: '4 de 4 · Publicações' };
    const aba = document.querySelector('#pssSubtabsNav [aria-selected="true"]')?.textContent?.trim();
    const ativasCnt = state.inscricoes.filter((i) => i.status_triagem === 'ATIVA').length;
    const quarCnt = state.inscricoes.filter((i) => i.status_triagem === 'QUARENTENA_CONFLITO').length;
    orientacao.textContent = [
      edital ? edital.titulo : 'Sem edital selecionado',
      'Fase ' + fases[etapa],
      aba,
      `${state.segmentos.length} seg. · ${state.etapas.length} etapas · ${ativasCnt} ativas · ${quarCnt} quarentena · ${state.recursos.length} recursos`,
    ].filter(Boolean).join(' / ');
    const destino = !edital || !state.etapas.length ? 'editais' : !state.inscricoes.length ? 'mapeamento' : null;
    if (destino && state.activeTab !== destino) {
      const acao = document.createElement('button');
      acao.type = 'button';
      acao.className = 'btn btn-secondary btn-sm';
      acao.textContent = !edital ? 'Selecionar ou criar edital' : destino === 'editais' ? 'Configurar etapas' : 'Importar inscrições';
      acao.addEventListener('click', () => {
        const alvo = document.querySelector<HTMLButtonElement>('[data-pss-tab="' + destino + '"]');
        alvo?.click();
        alvo?.focus();
      });
      orientacao.append(' ', acao);
    }
  }

  const panel = document.getElementById(tabMap[state.activeTab] || 'pssTabEditais');
  if (!panel) return;

  switch (state.activeTab) {
    case 'editais':
      renderEditaisEEtapasTab(panel);
      break;
    case 'mapeamento':
      renderSchemaMapperPanel(panel, edital, loadEditalDetails);
      break;
    case 'triagem':
      renderTriagemPanel(panel, edital, state.segmentos, state.inscricoes, loadEditalDetails);
      break;
    case 'checkin':
      renderCheckinDocumentalPanel(panel, edital, state.segmentos, state.inscricoes, loadEditalDetails);
      break;
    case 'notas':
      renderGradeNotasPanel(panel, edital, state.segmentos, state.etapas, state.criterios, state.inscricoes, state.notas, loadEditalDetails);
      break;
    case 'segunda-fase':
      renderSegundaFasePanel(panel, edital, state.segmentos, state.etapas, state.criterios, state.inscricoes, state.notas, loadEditalDetails);
      break;
    case 'recursos':
      renderRecursosManagerPanel(panel, edital, state.etapas, state.criterios, state.inscricoes, state.recursos, state.snapshots, loadEditalDetails);
      break;
    case 'publicacoes':
      panel.innerHTML = '<div id="pssPubHostSub"></div><div id="pssConvHostSub" style="margin-top:16px;"></div><div id="pssLgpdGovHostSub"></div>';
      renderPublicacoesGeneratorPanel(panel.querySelector('#pssPubHostSub')!, edital, state.snapshots, state.publicacoes, loadEditalDetails);
      renderConvocacoesManagerPanel(panel.querySelector('#pssConvHostSub')!, edital, state.segmentos, state.inscricoes, state.snapshots, state.convocacoes, state.itensConv, loadEditalDetails);
      if (edital) {
        renderGovernancaLgpdPss(panel.querySelector('#pssLgpdGovHostSub')!, edital);
      }
      break;
  }
}

async function loadEditalDetails(): Promise<void> {
  const seq = ++editalLoadSeq;
  const edital = getSelectedEdital();
  const client = getSupabaseClientPss();
  if (!edital || !client) {
    limparDadosEdital();
    renderActiveTab();
    return;
  }

  const [rSeg, rEt, rInsc, rRec, rSnap, rPub, rConv] = await Promise.all([
    client.from('pss_segmentos').select('*').eq('edital_id', edital.id).order('cargo_nome'),
    client.from('pss_etapas_config').select('*').eq('edital_id', edital.id).order('ordem'),
    client
      .from('pss_inscricoes')
      .select('id,numero_inscricao,segmento_id,submitted_at,source_row_number,status_triagem,motivo_triagem,substituida_por_id,status_documental,certificacoes_validadas_json,pss_candidatos(id,nome_completo,cpf_mascarado),pss_segmentos(id,cargo_nome,regiao_nome)')
      .eq('edital_id', edital.id)
      .order('submitted_at', { ascending: false })
      .limit(1000),
    client.from('pss_recursos').select('*').eq('edital_id', edital.id).order('criado_em', { ascending: false }),
    client.from('pss_classificacao_snapshots').select('*').eq('edital_id', edital.id).order('versao', { ascending: false }),
    client.from('pss_publicacoes').select('*').eq('edital_id', edital.id).order('publicado_em', { ascending: false }),
    client.from('pss_convocacoes').select('*').eq('edital_id', edital.id).order('numero_chamada', { ascending: false })
  ]);
  if (seq !== editalLoadSeq) return;

  state.segmentos = Array.isArray(rSeg.data) ? rSeg.data : [];
  state.etapas = Array.isArray(rEt.data) ? rEt.data : [];
  state.inscricoes = Array.isArray(rInsc.data) ? rInsc.data : [];
  state.recursos = Array.isArray(rRec.data) ? rRec.data : [];
  state.snapshots = Array.isArray(rSnap.data) ? rSnap.data : [];
  state.publicacoes = Array.isArray(rPub.data) ? rPub.data : [];
  state.convocacoes = Array.isArray(rConv.data) ? rConv.data : [];

  const etapaIds = state.etapas.map((e) => e.id);
  if (etapaIds.length > 0) {
    const [rCrit, rNotas] = await Promise.all([
      client.from('pss_criterios_avaliacao').select('*').in('etapa_id', etapaIds).order('ordem'),
      client.from('pss_notas_lancamentos').select('*').in('etapa_id', etapaIds)
    ]);
    if (seq !== editalLoadSeq) return;
    state.criterios = Array.isArray(rCrit.data) ? rCrit.data : [];
    state.notas = Array.isArray(rNotas.data) ? rNotas.data : [];
  } else {
    state.criterios = [];
    state.notas = [];
  }

  const convIds = state.convocacoes.map((c) => c.id);
  if (convIds.length > 0) {
    const rItens = await client.from('pss_convocacoes_itens').select('*').in('convocacao_id', convIds).order('posicao_classificacao');
    if (seq !== editalLoadSeq) return;
    state.itensConv = Array.isArray(rItens.data) ? rItens.data : [];
  } else {
    state.itensConv = [];
  }

  renderActiveTab();
}

async function loadAllPssData(): Promise<void> {
  const client = getSupabaseClientPss();
  if (!client) {
    renderActiveTab();
    return;
  }

  const { data, error } = await client.from('pss_editais').select('*').order('criado_em', { ascending: false });
  if (!error && Array.isArray(data)) {
    state.editais = data;
    if (!state.selectedEditalId && data.length > 0) {
      state.selectedEditalId = data[0].id;
    }
  }
  await loadEditalDetails();
}

export async function mount(): Promise<void> {
  if (!eventsBound) {
    eventsBound = true;
    if (window.matchMedia('(max-width: 760px)').matches) {
      document.getElementById('pssWizardHost')?.classList.add('hidden');
      document.getElementById('btnPssToggleWizard')?.setAttribute('aria-expanded', 'false');
    }

    const nav = document.getElementById('pssSubtabsNav');
    nav?.addEventListener('keydown', (ev) => {
      const tabs = Array.from(nav.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(.is-outside-phase):not([hidden])'));
      const index = tabs.indexOf(ev.target as HTMLButtonElement);
      if (index < 0) return;
      const destino: Record<string, number> = {
        Home: 0, End: tabs.length - 1,
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
      };
      const tab = tabs[destino[ev.key]];
      if (!tab) return;
      ev.preventDefault();
      tab.focus();
      tab.click();
    });
    document.getElementById('pssEditalSelect')?.addEventListener('change', (ev) => {
      state.selectedEditalId = (ev.target as HTMLSelectElement).value;
      limparDadosEdital();
      renderActiveTab();
      void loadEditalDetails();
    });

    document.getElementById('btnPssVerRoteiro')?.addEventListener('click', (ev) => {
      const panel = document.getElementById('pssRoteiroPanel');
      const btn = ev.currentTarget as HTMLButtonElement | null;
      if (!panel) return;
      const hiddenNow = panel.classList.toggle('hidden');
      btn?.setAttribute('aria-expanded', String(!hiddenNow));
      if (!hiddenNow) {
        renderRoteiroPss();
        panel.querySelector<HTMLButtonElement>('[data-roteiro-tab]')?.focus();
      }
    });

    document.getElementById('pssRoteiroPanel')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-roteiro-tab]');
      const tabKey = btn?.dataset.roteiroTab;
      if (!tabKey) return;
      document.getElementById('pssRoteiroPanel')?.classList.add('hidden');
      document.getElementById('btnPssVerRoteiro')?.setAttribute('aria-expanded', 'false');
      setActiveTab(tabKey, 'push');
      document.querySelector<HTMLButtonElement>(`.pss-subtab-btn[data-pss-tab="${sanitizarPssTab(tabKey)}"]`)?.focus();
    });

    document.getElementById('pssRoteiroPanel')?.addEventListener('keydown', (ev) => {
      const panel = document.getElementById('pssRoteiroPanel');
      if (!panel) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        panel.classList.add('hidden');
        const toggle = document.getElementById('btnPssVerRoteiro');
        toggle?.setAttribute('aria-expanded', 'false');
        toggle?.focus();
        return;
      }
      const items = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-roteiro-tab]'));
      const idx = items.indexOf(ev.target as HTMLButtonElement);
      if (idx < 0 || items.length === 0) return;
      const map: Record<string, number> = {
        ArrowRight: (idx + 1) % items.length,
        ArrowDown: (idx + 1) % items.length,
        ArrowLeft: (idx + items.length - 1) % items.length,
        ArrowUp: (idx + items.length - 1) % items.length,
        Home: 0,
        End: items.length - 1,
      };
      const next = map[ev.key];
      if (next === undefined) return;
      ev.preventDefault();
      items[next].focus();
    });

    document.getElementById('btnPssToggleWizard')?.addEventListener('click', (ev) => {
      const host = document.getElementById('pssWizardHost');
      const btn = ev.currentTarget as HTMLButtonElement | null;
      if (!host) return;
      const hiddenNow = host.classList.toggle('hidden');
      if (btn) btn.setAttribute('aria-expanded', hiddenNow ? 'false' : 'true');
    });

    document.getElementById('pssUi5Wizard')?.addEventListener('click', (ev: Event) => {
      const stepEl = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-pss-step]');
      const stepTab = stepEl?.getAttribute('data-pss-step');
      if (stepTab && stepTab !== etapaDoAssistente(state.activeTab)) {
        setActiveTab(stepTab, 'push');
      }
    });

    document.getElementById('btnPssAtualizarTudo')?.addEventListener('click', () => {
      void loadAllPssData();
    });

    document.getElementById('btnPssToggleNovoEdital')?.addEventListener('click', () => {
      state.showNewEditalForm = state.activeTab !== 'editais' || !state.showNewEditalForm;
      setActiveTab('editais', 'push');
      document.getElementById('pssNewNumEdital')?.focus();
    });

    document.getElementById('pssSubtabsNav')?.addEventListener('click', (ev) => {
      const raw = ev.target as HTMLElement | null;
      if (!raw || typeof raw.closest !== 'function') return;
      const btn = raw.closest<HTMLElement>('.pss-subtab-btn');
      if (!btn?.dataset.pssTab || btn.dataset.pssTab === state.activeTab) return;
      setActiveTab(btn.dataset.pssTab, 'push');
    });
  }

  if (typeof window !== 'undefined') {
    window.OlymposPss = {
      reload: loadAllPssData,
      setTab: (tab: string, historyMode: 'push' | 'replace' | 'none' = 'push') => {
        setActiveTab(tab, historyMode);
      }
    };
  }

  const fromUrl = lerPssTabDaUrl();
  setActiveTab(fromUrl.tab, fromUrl.invalida ? 'replace' : 'none');

  await loadAllPssData();
}
