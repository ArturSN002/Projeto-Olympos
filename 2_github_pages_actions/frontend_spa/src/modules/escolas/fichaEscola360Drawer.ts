/**
 * Onda F13 (Ciclo 01 Frontend) — Drawer Ficha Escola 360 (Lazy Top Layer <dialog>).
 * Projeção federada somente-leitura via rpc_obter_ficha_escola_360:
 * Manutenção (padrão + abertura rápida sem redigitação) | Patrimônio | Rotas Vigentes.
 */

import '../../styles/onda2.css';
import '../../styles/f13Integracao.css';
import { attachDialogLightDismissFallback } from '../../core/dialogService';
import { closeModal, openModal } from '../../core/modalManager';
import {
  ESCOLA360_PREFILL_STORAGE_KEY,
  type EscolaManutencaoPrefill,
  type FichaEscola360Cadastro,
  type FichaEscola360Response,
  montarArgsFichaEscola360,
  normalizarCodigoInep,
  traduzirErroSqlB2
} from '../f13Contratos';
import { escapeHtml, podeEditar } from './list';

export interface FichaEscola360Target {
  id?: string | null;
  inep?: string | null;
  nome?: string | null;
  categoria?: string | null;
  rede?: string | null;
  zona?: string | null;
  endereco?: string | null;
  bairroDistrito?: string | null;
  diretor?: string | null;
  telefone?: string | null;
  lat?: number | null;
  lng?: number | null;
}

type FichaTab = 'manutencao' | 'patrimonio' | 'rotas' | 'indicadores';

let currentTarget: FichaEscola360Target | null = null;
let currentFicha: FichaEscola360Response | null = null;

function podeVerIndicadoresFicha360(): boolean {
  const rbac = (window as any).OlymposRbac;
  if (!rbac || typeof rbac.getContextoAtual !== 'function') return false;
  const ctx = rbac.getContextoAtual();
  if (!ctx || !ctx.autenticado || ctx.ativo === false) return false;
  return Boolean(ctx.isModerador || (typeof rbac.temPermissao === 'function' && rbac.temPermissao('relatorios.ver')));
}

function getSupabaseClient(): any {
  const supa = (window as any).OlymposSupabase;
  if (!supa) return null;
  return typeof supa.getClient === 'function' ? supa.getClient() : supa.client || null;
}

function podeCriarChamado(): boolean {
  const rbac = (window as any).OlymposRbac;
  if (!rbac || typeof rbac.temPermissao !== 'function') return true;
  return Boolean(rbac.isModerador?.() || rbac.temPermissao('chamados.criar'));
}

function formatarDataBr(iso: unknown): string {
  const s = String(iso || '').trim();
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('pt-BR');
}

function ensureDrawerDom(): HTMLDialogElement {
  const existing = document.getElementById('fichaEscola360Drawer');
  if (existing && existing.tagName.toUpperCase() === 'DIALOG') {
    return existing as HTMLDialogElement;
  }

  const container = document.getElementById('modal-root') || document.body;
  const dialog = document.createElement('dialog') as HTMLDialogElement;
  dialog.id = 'fichaEscola360Drawer';
  dialog.className = 'olympos-native-dialog olympos-drawer-dialog onda2-drawer-backdrop';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'ficha360Title');

  dialog.innerHTML =
    '<div class="modal-card onda2-drawer-panel ficha360-drawer-panel">' +
      '<div class="onda2-drawer-header">' +
        '<div style="min-width: 0; flex: 1;">' +
          '<span class="modal-context">Escola 360</span>' +
          '<h3 id="ficha360Title">Ficha da Unidade Escolar</h3>' +
          '<div id="ficha360HeaderMeta" class="ficha360-header-meta"></div>' +
        '</div>' +
        '<button type="button" id="btnFecharFicha360Drawer" class="icon-capsule-btn" aria-label="Fechar Ficha Escola 360">×</button>' +
      '</div>' +
      '<div class="onda2-drawer-body">' +
        '<button type="button" id="btnFicha360EditarCadastro" class="btn btn-secondary btn-sm hidden">Editar Cadastro</button>' +
        '<div id="ficha360InfoCard" class="ficha360-info-card"></div>' +
        '<div id="ficha360ConciliationBox" class="hidden" role="status"></div>' +
        '<div id="ficha360Tabs" class="ficha360-tabs" role="tablist" aria-label="Dimensões da Escola 360">' +
          '<button type="button" id="tabFicha360Manutencao" class="ficha360-tab-btn is-active" role="tab" aria-selected="true" aria-controls="paneFicha360Manutencao" data-ficha360-tab="manutencao">Manutenção &amp; Chamados</button>' +
          '<button type="button" id="tabFicha360Patrimonio" class="ficha360-tab-btn" role="tab" tabindex="-1" aria-selected="false" aria-controls="paneFicha360Patrimonio" data-ficha360-tab="patrimonio">Patrimônio Alocado</button>' +
          '<button type="button" id="tabFicha360Rotas" class="ficha360-tab-btn" role="tab" tabindex="-1" aria-selected="false" aria-controls="paneFicha360Rotas" data-ficha360-tab="rotas">Rotas Vigentes</button>' +
          '<button type="button" id="tabFicha360Indicadores" class="ficha360-tab-btn hidden" role="tab" tabindex="-1" aria-selected="false" aria-controls="paneFicha360Indicadores" data-ficha360-tab="indicadores">Indicadores</button>' +
        '</div>' +
        '<div id="paneFicha360Manutencao" role="tabpanel" aria-labelledby="tabFicha360Manutencao"></div>' +
        '<div id="paneFicha360Patrimonio" class="hidden" role="tabpanel" aria-labelledby="tabFicha360Patrimonio"></div>' +
        '<div id="paneFicha360Rotas" class="hidden" role="tabpanel" aria-labelledby="tabFicha360Rotas"></div>' +
        '<div id="paneFicha360Indicadores" class="hidden" role="tabpanel" aria-labelledby="tabFicha360Indicadores"></div>' +
      '</div>' +
    '</div>';

  container.appendChild(dialog);
  attachDialogLightDismissFallback(dialog, closeFichaEscola360Drawer);

  document.getElementById('btnFecharFicha360Drawer')?.addEventListener('click', closeFichaEscola360Drawer);

  document.getElementById('btnFicha360EditarCadastro')?.addEventListener('click', () => {
    const targetId = currentFicha?.cadastro?.id || currentTarget?.id || '';
    if (!targetId) return;
    closeFichaEscola360Drawer();
    const escolasApi = (window as any).OlymposViews?.escolas;
    if (escolasApi && typeof escolasApi.abrirModalEdicao === 'function') {
      escolasApi.abrirModalEdicao(String(targetId));
    }
  });

  const tabBtns = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-ficha360-tab]'));
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const tab = (btn.dataset.ficha360Tab || 'manutencao') as FichaTab;
      switchTab(tab);
    });
    btn.addEventListener('keydown', (ev: KeyboardEvent) => {
      const nextIdx =
        ev.key === 'ArrowRight'
          ? (idx + 1) % tabBtns.length
          : ev.key === 'ArrowLeft'
            ? (idx - 1 + tabBtns.length) % tabBtns.length
            : ev.key === 'Home'
              ? 0
              : ev.key === 'End'
                ? tabBtns.length - 1
                : -1;
      if (nextIdx < 0) return;
      ev.preventDefault();
      const targetBtn = tabBtns[nextIdx];
      if (targetBtn) {
        switchTab((targetBtn.dataset.ficha360Tab || 'manutencao') as FichaTab);
        targetBtn.focus();
      }
    });
  });

  return dialog;
}

function switchTab(tab: FichaTab): void {
  const panes: Record<FichaTab, string> = {
    manutencao: 'paneFicha360Manutencao',
    patrimonio: 'paneFicha360Patrimonio',
    rotas: 'paneFicha360Rotas',
    indicadores: 'paneFicha360Indicadores'
  };
  (Object.keys(panes) as FichaTab[]).forEach((k) => {
    document.getElementById(panes[k])?.classList.toggle('hidden', k !== tab);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-ficha360-tab]').forEach((btn) => {
    const isSel = btn.dataset.ficha360Tab === tab;
    btn.classList.toggle('is-active', isSel);
    btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
    btn.tabIndex = isSel ? 0 : -1;
  });
  if (tab === 'indicadores') {
    const paneInd = document.getElementById('paneFicha360Indicadores');
    if (paneInd && podeVerIndicadoresFicha360()) {
      void import('./mapaCamadasPedagogicas').then((mod) => {
        void mod.renderizarAbaIndicadoresFicha360(paneInd, currentFicha?.cadastro || currentTarget);
      });
    }
  }
}

function renderHeaderAndCadastro(cadastro: FichaEscola360Cadastro | FichaEscola360Target): void {
  const titleEl = document.getElementById('ficha360Title');
  const metaEl = document.getElementById('ficha360HeaderMeta');
  const infoEl = document.getElementById('ficha360InfoCard');
  const editBtn = document.getElementById('btnFicha360EditarCadastro');

  const nome = String(cadastro?.nome || 'Unidade Escolar SMEB');
  const inep = normalizarCodigoInep((cadastro as FichaEscola360Cadastro)?.inep);
  const id = String(cadastro?.id || currentTarget?.id || '').trim();
  const zona = String(cadastro?.zona || currentTarget?.zona || 'Urbana');
  const rede = String(cadastro?.rede || currentTarget?.rede || 'Municipal');
  const endereco = String(cadastro?.endereco || currentTarget?.endereco || 'Não informado');
  const bairro = String(
    (cadastro as FichaEscola360Cadastro)?.bairro_distrito || currentTarget?.bairroDistrito || '—'
  );
  const diretor = String(cadastro?.diretor || currentTarget?.diretor || 'Não informado');

  if (titleEl) titleEl.textContent = nome;
  if (metaEl) {
    const badgeId = inep
      ? `<olympos-copy-chip value="${escapeHtml(inep)}" label="INEP ${escapeHtml(inep)}"></olympos-copy-chip>`
      : id === 'esc_000'
        ? '<span class="pill-badge pill-gold">Sede Administrativa · esc_000</span>'
        : '<span class="pill-badge pill-amber">Sem código INEP</span>';
    metaEl.innerHTML =
      `${badgeId}` +
      `<span class="pill-badge pill-blue">${escapeHtml(rede)}</span>` +
      `<span class="pill-badge">${escapeHtml(zona)}</span>`;
  }

  if (infoEl) {
    infoEl.innerHTML =
      `<div class="ficha360-info-item"><span class="ficha360-info-label">Endereço</span><span class="ficha360-info-val">${escapeHtml(endereco)}</span></div>` +
      `<div class="ficha360-info-item"><span class="ficha360-info-label">Bairro / Distrito</span><span class="ficha360-info-val">${escapeHtml(bairro)}</span></div>` +
      `<div class="ficha360-info-item"><span class="ficha360-info-label">Gestor(a) / Direção</span><span class="ficha360-info-val">${escapeHtml(diretor)}</span></div>` +
      `<div class="ficha360-info-item"><span class="ficha360-info-label">Identificador</span><span class="ficha360-info-val font-mono">${escapeHtml(inep || id || '—')}</span></div>`;
  }

  if (editBtn) {
    const canEdit = Boolean(podeEditar() && id);
    editBtn.classList.toggle('hidden', !canEdit);
  }
}

function renderConciliacaoAviso(motivo: string | null): void {
  const box = document.getElementById('ficha360ConciliationBox');
  if (!box) return;
  if (!motivo) {
    box.classList.add('hidden');
    box.replaceChildren();
    return;
  }
  box.className = 'ficha360-conciliation-alert';
  box.innerHTML =
    `<strong>Cadastro pendente de conferência na base da SMEB</strong>` +
    `<span>${escapeHtml(motivo)}</span>`;
}

function navegarComHash(route: string, query: string): void {
  closeFichaEscola360Drawer();
  const fullHash = query ? `${route}${query.startsWith('?') ? query : `?${query}`}` : route;
  const router = (window as any).OlymposRouter;
  if (router && typeof router.navegarPara === 'function') {
    router.navegarPara(route, false, query.startsWith('?') ? query : `?${query}`);
  } else {
    window.location.hash = `#${fullHash}`;
  }
}

function acionarNovoChamadoManutencao(cadastro: FichaEscola360Cadastro): void {
  const prefill: EscolaManutencaoPrefill = {
    escola_id: String(cadastro.id),
    codigo_inep: normalizarCodigoInep(cadastro.inep),
    nome: String(cadastro.nome),
    endereco: cadastro.endereco || null,
    bairro_distrito: cadastro.bairro_distrito || null,
    latitude: cadastro.latitude ?? null,
    longitude: cadastro.longitude ?? null,
    categoria_operacional: 'MANUTENCAO_ESCOLAR',
    setor_sugerido: 'ENGENHARIA'
  };

  try {
    sessionStorage.setItem(ESCOLA360_PREFILL_STORAGE_KEY, JSON.stringify(prefill));
  } catch {
    // storage restrito
  }

  closeFichaEscola360Drawer();
  const currentHash = window.location.hash.replace(/^#/, '').split(/[/?]/)[0];
  if (currentHash === 'chamados' || currentHash === 'pendencias') {
    window.dispatchEvent(new CustomEvent('olympos:escola360-prefill'));
    return;
  }

  const router = (window as any).OlymposRouter;
  if (router && typeof router.navegarPara === 'function') {
    router.navegarPara('chamados');
  } else {
    window.location.hash = '#chamados';
  }
}

function renderPanesFicha(ficha: FichaEscola360Response): void {
  const paneManut = document.getElementById('paneFicha360Manutencao');
  const panePatr = document.getElementById('paneFicha360Patrimonio');
  const paneRotas = document.getElementById('paneFicha360Rotas');

  const cad = ficha.cadastro;
  const inep = normalizarCodigoInep(cad?.inep);
  const queryChamados = inep ? `?inep=${encodeURIComponent(inep)}` : `?escola=${encodeURIComponent(cad.id)}`;

  if (paneManut) {
    const porStatus = ficha.manutencao?.por_status || {};
    const statusKeys = Object.keys(porStatus);
    const ultimos = Array.isArray(ficha.manutencao?.ultimos) ? ficha.manutencao.ultimos : [];
    const canCreate = podeCriarChamado();

    const statsHtml = statusKeys.length
      ? statusKeys
          .map(
            (st) =>
              `<div class="ficha360-status-tile"><span class="ficha360-info-label">${escapeHtml(st)}</span><span class="ficha360-status-num">${escapeHtml(porStatus[st])}</span></div>`
          )
          .join('')
      : '<div class="ficha360-status-tile"><span class="ficha360-info-label">Manutenção</span><span class="ficha360-status-num">0</span></div>';

    const listaHtml = ultimos.length
      ? `<div class="ficha360-ticket-list">${ultimos
          .map(
            (c) =>
              `<div class="ficha360-ticket-item">` +
                `<div>` +
                  `<strong class="font-mono" style="font-size:0.82rem;">#${escapeHtml(c.numero_protocolo || c.id)}</strong> ` +
                  `<span style="font-size:0.84rem; color:var(--text-primary);">${escapeHtml(c.assunto_tipo || 'Manutenção Escolar')}</span>` +
                  `<div style="font-size:0.75rem; color:var(--text-muted);">Atualizado em ${escapeHtml(formatarDataBr(c.atualizado_em))}</div>` +
                `</div>` +
                `<span class="pill-badge">${escapeHtml(c.status)}</span>` +
              `</div>`
          )
          .join('')}</div>`
      : '<div class="output-panel" style="padding:14px; text-align:center; font-size:0.83rem;">Nenhum chamado de manutenção registrado para esta unidade.</div>';

    paneManut.innerHTML =
      `<div style="display:grid; gap:14px;">` +
        `<div class="ficha360-actions-bar">` +
          (canCreate
            ? `<button type="button" id="btnFicha360NovoChamado" class="btn btn-primary btn-sm">+ Novo Chamado de Manutenção nesta Escola</button>`
            : '<span class="text-muted" style="font-size:0.8rem;">Modo consulta (sem permissão para abrir chamado)</span>') +
          `<button type="button" id="btnFicha360VerChamados" class="btn btn-secondary btn-sm">Ver todos em Chamados ↗</button>` +
        `</div>` +
        `<div class="ficha360-status-grid">${statsHtml}</div>` +
        `<div>` +
          `<div class="ficha360-info-label" style="margin-bottom:8px;">Últimos chamados de manutenção</div>` +
          `${listaHtml}` +
        `</div>` +
      `</div>`;

    document.getElementById('btnFicha360NovoChamado')?.addEventListener('click', () => {
      acionarNovoChamadoManutencao(cad);
    });
    document.getElementById('btnFicha360VerChamados')?.addEventListener('click', () => {
      navegarComHash('chamados', queryChamados);
    });
  }

  if (panePatr) {
    const inv = ficha.inventario_resumo;
    if (!inv) {
      panePatr.innerHTML =
        '<div class="output-panel" style="padding:14px; font-size:0.84rem;">' +
          'Resumo patrimonial indisponível para o seu perfil atual (requer permissão de visualização do Inventário).' +
        '</div>';
    } else {
      const grupos = Array.isArray(inv.por_categoria_estado) ? inv.por_categoria_estado : [];
      const itensHtml = grupos.length
        ? `<div class="ficha360-sub-list">${grupos
            .map(
              (g) =>
                `<div class="ficha360-sub-item">` +
                  `<div><strong>${escapeHtml(g.categoria)}</strong> <span class="text-muted">• ${escapeHtml(g.estado_conservacao)}</span></div>` +
                  `<span class="pill-badge pill-blue">${escapeHtml(g.total)} bem(ns)</span>` +
                `</div>`
            )
            .join('')}</div>`
        : '<div class="output-panel" style="padding:14px; font-size:0.83rem;">Nenhum item patrimonial alocado atualmente nesta unidade.</div>';

      panePatr.innerHTML =
        `<div style="display:grid; gap:12px;">` +
          `<div class="ficha360-actions-bar">` +
            `<div class="ficha360-status-tile" style="flex:1;"><span class="ficha360-info-label">Total Alocado</span><span class="ficha360-status-num">${escapeHtml(inv.total ?? 0)}</span></div>` +
            `<button type="button" id="btnFicha360IrInventario" class="btn btn-secondary btn-sm">Abrir no Inventário ↗</button>` +
          `</div>` +
          `${itensHtml}` +
        `</div>`;

      document.getElementById('btnFicha360IrInventario')?.addEventListener('click', () => {
        navegarComHash('inventario', `?escola=${encodeURIComponent(cad.id)}`);
      });
    }
  }

  if (paneRotas) {
    const rotas = Array.isArray(ficha.rotas_vigentes) ? ficha.rotas_vigentes : [];
    const rotasHtml = rotas.length
      ? `<div class="ficha360-sub-list">${rotas
          .map(
            (r) =>
              `<div class="ficha360-sub-item">` +
                `<div><strong>${escapeHtml(r.nome)}</strong><div class="font-mono text-muted" style="font-size:0.75rem;">${escapeHtml(r.codigo)}</div></div>` +
                `<span class="pill-badge pill-green">Ativa</span>` +
              `</div>`
          )
          .join('')}</div>`
      : (ficha as FichaEscola360Response & { rotas_autorizadas?: boolean }).rotas_autorizadas === true
          ? '<p>Nenhuma rota ativa vinculada a esta unidade.</p>'
          : '<p>Consulta de rotas restrita a perfis autorizados.</p>';

    paneRotas.innerHTML =
      `<div style="display:grid; gap:12px;">` +
        `<div class="ficha360-actions-bar">` +
          `<span class="ficha360-info-label">Rotas vigentes que atendem ${escapeHtml(inep || 'esta unidade')}</span>` +
          (inep
            ? '<button type="button" id="btnFicha360IrTransporte" class="btn btn-secondary btn-sm">Abrir no Transporte ↗</button>'
            : '') +
        `</div>` +
        `${rotasHtml}` +
      `</div>`;

    document.getElementById('btnFicha360IrTransporte')?.addEventListener('click', () => {
      navegarComHash('transporte', inep ? `?inep=${encodeURIComponent(inep)}` : '');
    });
  }
}

function renderIndisponivel(mensagem: string): void {
  renderConciliacaoAviso(null);
  for (const aba of ['Manutencao', 'Patrimonio', 'Rotas']) {
    const painel = document.getElementById('paneFicha360' + aba);
    if (painel) painel.textContent = mensagem;
  }
}

function renderPanesFallbackPendente(mensagem: string): void {
  const paneManut = document.getElementById('paneFicha360Manutencao');
  const panePatr = document.getElementById('paneFicha360Patrimonio');
  const paneRotas = document.getElementById('paneFicha360Rotas');

  if (paneManut) {
    paneManut.innerHTML =
      `<div style="display:grid; gap:12px;">` +
        `<div class="ficha360-actions-bar">` +
          `<button type="button" id="btnFicha360NovoChamado" class="btn btn-primary btn-sm" disabled title="Disponível após conciliação cadastral na base da SMEB">+ Novo Chamado de Manutenção nesta Escola</button>` +
        `</div>` +
        `<div class="output-panel" style="padding:14px; font-size:0.84rem;">${escapeHtml(mensagem)}</div>` +
      `</div>`;
  }
  if (panePatr) {
    panePatr.innerHTML = '<div class="output-panel" style="padding:14px; font-size:0.84rem;">Dados patrimoniais disponíveis após conciliação cadastral na base da SMEB.</div>';
  }
  if (paneRotas) {
    paneRotas.innerHTML = '<div class="output-panel" style="padding:14px; font-size:0.84rem;">Rotas vigentes disponíveis após conciliação cadastral na base da SMEB.</div>';
  }
}

export async function openFichaEscola360Drawer(alvo: FichaEscola360Target): Promise<void> {
  currentTarget = alvo;
  currentFicha = null;

  const dialog = ensureDrawerDom();
  const canBi = podeVerIndicadoresFicha360();
  document.getElementById('tabFicha360Indicadores')?.classList.toggle('hidden', !canBi);
  document.getElementById('paneFicha360Indicadores')?.replaceChildren();
  switchTab('manutencao');
  renderHeaderAndCadastro(alvo);
  renderConciliacaoAviso(null);

  const paneManut = document.getElementById('paneFicha360Manutencao');
  for (const aba of ['Patrimonio', 'Rotas']) {
    document.getElementById('paneFicha360' + aba)?.replaceChildren();
  }
  if (paneManut) {
    paneManut.innerHTML = '<div class="output-panel" style="padding:16px; font-size:0.85rem;">Consultando ficha integrada da unidade...</div>';
  }

  openModal(dialog);

  const argsRes = montarArgsFichaEscola360({ id: alvo.id, inep: alvo.inep });
  if (!argsRes.ok) {
    renderConciliacaoAviso(argsRes.motivo);
    renderPanesFallbackPendente(argsRes.motivo);
    return;
  }

  const client = getSupabaseClient();
  if (!client || typeof client.rpc !== 'function') {
    const msg = 'Conecte-se à sessão autenticada do Hub para carregar chamados, patrimônio e rotas em tempo real.';
    renderIndisponivel(msg);
    return;
  }

  try {
    const { data, error } = await client.rpc('rpc_obter_ficha_escola_360', argsRes.args);
    if (currentTarget !== alvo) return;
    if (error) {
      if (error.code === '42501' || error.code === 'PGRST301') {
        renderIndisponivel('Acesso restrito. Entre com uma conta autorizada para consultar esta ficha.');
      } else if (['P0002', '22023'].includes(error.code)) {
        const { mensagem } = traduzirErroSqlB2(error, 'ficha');
        renderConciliacaoAviso(mensagem);
        renderPanesFallbackPendente(mensagem);
      } else {
        renderIndisponivel('A consulta está indisponível. Tente novamente em instantes.');
      }
      return;
    }

    const ficha = (Array.isArray(data) ? data[0] : data) as FichaEscola360Response | null;
    if (!ficha || !ficha.cadastro) {
      const msg = 'Resposta incompleta da Ficha Escola 360 para esta unidade.';
      renderIndisponivel(msg);
      return;
    }

    currentFicha = ficha;
    renderHeaderAndCadastro(ficha.cadastro);
    renderConciliacaoAviso(null);
    renderPanesFicha(ficha);
  } catch (err: any) {
    if (currentTarget !== alvo) return;
    renderIndisponivel('Não foi possível consultar a ficha. Tente novamente.');
  }
}

export function closeFichaEscola360Drawer(): void {
  document.getElementById('paneFicha360Indicadores')?.replaceChildren();
  const dialog = document.getElementById('fichaEscola360Drawer');
  if (dialog) closeModal(dialog);
}
