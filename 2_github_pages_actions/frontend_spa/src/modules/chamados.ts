import '../styles/onda2.css';
import '../styles/f13Integracao.css';
import '../styles/f14Integracao.css';
import chamadosHtml from '../templates/pages/chamados.html?raw';
import './chamadosView';
import { deactivateKanbanForExternalView, mountChamadosKanban, renderKanbanBoard, setKanbanViewMode } from './chamadosKanban';
import { openChamadoTimelineDrawer } from './chamadosTimelineDrawer';
import {
  ESCOLA360_PREFILL_STORAGE_KEY,
  type EscolaManutencaoPrefill,
  traduzirErroSqlB2
} from './f13Contratos';
import { syncSearchableSelect } from '../core/searchableSelect';
import { setButtonBusy } from '../core/uiStates';

export const routeId = 'chamados';
export const htmlTemplate = chamadosHtml;

type ChamadosVisaoModo = 'tabela' | 'kanban' | 'setor' | 'pdde';
const CHAMADOS_VALID_VISOES: ReadonlySet<ChamadosVisaoModo> = new Set(['tabela', 'kanban', 'setor', 'pdde']);
const CHAMADOS_CONTEXT_KEYS = ['inep', 'escola', 'protocolo'] as const;

function sincronizarUrlVisaoChamados(
  modo: ChamadosVisaoModo,
  historyMode: 'push' | 'replace' | 'none' = 'push',
): void {
  if (historyMode === 'none') return;
  const hash = String(window.location.hash || '');
  const clean = hash.replace(/^#/, '').trim();
  const qIdx = clean.indexOf('?');
  const route = (qIdx >= 0 ? clean.slice(0, qIdx) : clean).trim();
  if (route !== 'chamados' && route !== 'pendencias') return;

  const out = new URLSearchParams();
  if (modo !== 'tabela') out.set('visao', modo);
  if (qIdx >= 0) {
    try {
      const existing = new URLSearchParams(clean.slice(qIdx + 1));
      for (const k of CHAMADOS_CONTEXT_KEYS) {
        const val = (existing.get(k) || '').trim();
        if (val) out.set(k, val);
      }
    } catch {
      // ignore invalid query
    }
  }
  const qs = out.toString();
  const nextHash = `#${route}${qs ? '?' + qs : ''}`;
  if (window.location.hash === nextHash) return;
  if (historyMode === 'push') window.history.pushState(window.history.state, '', nextHash);
  else window.history.replaceState(window.history.state, '', nextHash);
}

function ativarVisaoExternaChamados(modo: 'setor' | 'pdde', historyMode: 'push' | 'replace' | 'none' = 'push'): void {
  deactivateKanbanForExternalView();
  sincronizarUrlVisaoChamados(modo, historyMode);
  const btnSetor = document.getElementById('btnChamadosViewSetor');
  const btnPdde = document.getElementById('btnChamadosViewPdde');
  const setorRoot = document.getElementById('chamadosPrazosSetorRoot');
  const pddeRoot = document.getElementById('chamadosPddeRoot');

  if (btnSetor) {
    btnSetor.classList.toggle('is-active', modo === 'setor');
    btnSetor.setAttribute('aria-pressed', modo === 'setor' ? 'true' : 'false');
  }
  if (btnPdde) {
    btnPdde.classList.toggle('is-active', modo === 'pdde');
    btnPdde.setAttribute('aria-pressed', modo === 'pdde' ? 'true' : 'false');
  }
  if (setorRoot) setorRoot.classList.toggle('hidden', modo !== 'setor');
  if (pddeRoot) pddeRoot.classList.toggle('hidden', modo !== 'pdde');

  const alvo = modo === 'setor' ? setorRoot : pddeRoot;
  if (!alvo) return;
  void import('./chamados/visaoSetorialPrazosPdde').then((m) => {
    if (modo === 'setor') void m.renderVisaoPrazosSetor(alvo);
    else void m.renderVisaoProgramasPdde(alvo);
  });
}

function bindChamadosOnda2Events(): void {
  const btnTabela = document.getElementById('btnChamadosViewTabela') as any;
  const btnKanban = document.getElementById('btnChamadosViewKanban') as any;
  const btnSetor = document.getElementById('btnChamadosViewSetor') as any;
  const btnPdde = document.getElementById('btnChamadosViewPdde') as any;

  if (btnTabela && !btnTabela._boundOnda2) {
    btnTabela._boundOnda2 = true;
    btnTabela.addEventListener('click', () => {
      setKanbanViewMode('tabela');
      sincronizarUrlVisaoChamados('tabela', 'push');
    });
  }

  if (btnKanban && !btnKanban._boundOnda2) {
    btnKanban._boundOnda2 = true;
    btnKanban.addEventListener('click', () => {
      setKanbanViewMode('kanban');
      sincronizarUrlVisaoChamados('kanban', 'push');
    });
  }

  if (btnSetor && !btnSetor._boundF14) {
    btnSetor._boundF14 = true;
    btnSetor.addEventListener('click', () => {
      ativarVisaoExternaChamados('setor', 'push');
    });
  }

  if (btnPdde && !btnPdde._boundF14) {
    btnPdde._boundF14 = true;
    btnPdde.addEventListener('click', () => {
      ativarVisaoExternaChamados('pdde', 'push');
    });
  }

  // Re-renderiza o Kanban quando filtros da toolbar são alterados
  const refreshKanban = () => renderKanbanBoard();
  const busca = document.getElementById('chamadosBuscaInput') as any;
  if (busca && !busca._boundKanbanFilter) {
    busca._boundKanbanFilter = true;
    busca.addEventListener('input', refreshKanban);
  }
  const setor = document.getElementById('chamadosSetorSelect') as any;
  if (setor && !setor._boundKanbanFilter) {
    setor._boundKanbanFilter = true;
    setor.addEventListener('change', refreshKanban);
  }
  const statusGroup = document.getElementById('filterStatusGroup') as any;
  if (statusGroup && !statusGroup._boundKanbanFilter) {
    statusGroup._boundKanbanFilter = true;
    statusGroup.addEventListener('click', () => setTimeout(refreshKanban, 0));
  }
  const urgGroup = document.getElementById('filterUrgenciaGroup') as any;
  if (urgGroup && !urgGroup._boundKanbanFilter) {
    urgGroup._boundKanbanFilter = true;
    urgGroup.addEventListener('click', () => setTimeout(refreshKanban, 0));
  }

  // Clique no card na visão Tabela/Lista abre o Timeline Drawer (ignorando botões de ação e links)
  const lista = document.getElementById('chamadosListaContainer') as any;
  if (lista && !lista._boundTimelineClick) {
    lista._boundTimelineClick = true;
    lista.addEventListener('click', (ev: MouseEvent) => {
      const target = ev.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('button, a, input, select, olympos-copy-chip, .chamado-actions, .chamado-anexos')) {
        return;
      }
      const card = target.closest('.chamado-card[data-id]') as HTMLElement | null;
      if (card) {
        const id = card.getAttribute('data-id');
        if (id) void openChamadoTimelineDrawer(id);
      }
    });
  }
}

interface ChatPrefillPendencia {
  titulo?: string;
  justificativa?: string;
  referenciaChat?: {
    sala_id?: string;
    sala_nome?: string;
    mensagem_id?: number | string;
  };
}

let activeChatRef: ChatPrefillPendencia['referenciaChat'] | null = null;
let activeEscolaPrefill: EscolaManutencaoPrefill | null = null;
let novaPendenciaHashBound = false;

function showChamadosToast(msg: string, isErr = false): void {
  if (window.OlymposApp && typeof window.OlymposApp.showToast === 'function') {
    window.OlymposApp.showToast(msg, isErr);
  }
}

function atualizarBannerEscolaModal(prefill: EscolaManutencaoPrefill | null): void {
  const banner = document.getElementById('novaPendenciaEscolaBanner');
  if (!banner) return;
  if (!prefill) {
    banner.replaceChildren();
    banner.classList.add('hidden');
    return;
  }

  const esc = (v: unknown) =>
    window.OlymposApp?.escapeHtml ? window.OlymposApp.escapeHtml(String(v ?? '')) : String(v ?? '');
  const idLabel = prefill.codigo_inep ? `INEP ${prefill.codigo_inep}` : `ID ${prefill.escola_id}`;
  const locText = [prefill.endereco, prefill.bairro_distrito].filter(Boolean).join(' — ');

  banner.innerHTML =
    `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; width:100%;">` +
      `<div>` +
        `<strong>Manutenção Escolar vinculada: ${esc(prefill.nome)}</strong>` +
        `<div style="font-size:0.78rem; color:var(--text-secondary);">` +
          `${esc(idLabel)}${locText ? ` • ${esc(locText)}` : ''} • Categoria: <code>MANUTENCAO_ESCOLAR</code>` +
        `</div>` +
      `</div>` +
      `<button type="button" id="btnDesvincularEscolaPendencia" class="btn btn-ghost btn-sm">Desvincular escola</button>` +
    `</div>`;
  banner.classList.remove('hidden');

  document.getElementById('btnDesvincularEscolaPendencia')?.addEventListener('click', () => {
    activeEscolaPrefill = null;
    atualizarBannerEscolaModal(null);
  });
}

function abrirModalNovaPendencia(prefill?: ChatPrefillPendencia, escolaPrefill?: EscolaManutencaoPrefill | null): void {
  const modal = document.getElementById('modalNovaPendenciaInterna');
  if (!modal) return;

  const assuntoEl = document.getElementById('novaPendenciaAssunto') as HTMLInputElement | null;
  const justEl = document.getElementById('novaPendenciaJustificativa') as HTMLTextAreaElement | null;
  const urgEl = document.getElementById('novaPendenciaUrgencia') as HTMLInputElement | null;
  const dataEl = document.getElementById('novaPendenciaDataLimite') as HTMLInputElement | null;
  const setorEl = document.getElementById('novaPendenciaSetor') as HTMLSelectElement | null;
  const bannerEl = document.getElementById('novaPendenciaChatRefBanner');

  if (assuntoEl) assuntoEl.value = prefill?.titulo || '';
  if (justEl) justEl.value = prefill?.justificativa || '';
  if (urgEl) urgEl.checked = false;
  if (dataEl) dataEl.value = '';

  activeChatRef = prefill?.referenciaChat || null;
  if (bannerEl) {
    if (activeChatRef && (activeChatRef.sala_nome || activeChatRef.mensagem_id)) {
      bannerEl.textContent = `Origem vinculada ao Chat Interno: ${activeChatRef.sala_nome || 'Sala SMEB'} (Msg #${activeChatRef.mensagem_id || '--'})`;
      bannerEl.classList.remove('hidden');
    } else {
      bannerEl.textContent = '';
      bannerEl.classList.add('hidden');
    }
  }

  activeEscolaPrefill = escolaPrefill || null;
  atualizarBannerEscolaModal(activeEscolaPrefill);
  if (activeEscolaPrefill && setorEl) {
    setorEl.value = activeEscolaPrefill.setor_sugerido || 'ENGENHARIA';
    syncSearchableSelect(setorEl);
  }

  if (!prefill?.titulo && !prefill?.justificativa && !activeEscolaPrefill) {
    window.OlymposDraftGuard?.bindFormDraft?.({
      key: 'chamado_novo',
      title: 'Pendência interna em rascunho',
      route: 'chamados',
      fields: [
        { id: 'novaPendenciaAssunto' },
        { id: 'novaPendenciaJustificativa' }
      ],
      bannerHostId: 'formNovaPendenciaInterna',
      label: 'Rascunho de solicitação restaurado automaticamente nesta sessão.'
    });
  }

  window.OlymposModalManager?.openModal?.(modal);
  if (activeEscolaPrefill) {
    assuntoEl?.focus();
  }
}

function consumirPrefillChamadoEscola360(): void {
  try {
    const raw = sessionStorage.getItem(ESCOLA360_PREFILL_STORAGE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(ESCOLA360_PREFILL_STORAGE_KEY);
    const parsed = JSON.parse(raw) as EscolaManutencaoPrefill;
    if (parsed && parsed.escola_id && parsed.nome) {
      abrirModalNovaPendencia(undefined, parsed);
    }
  } catch {
    // prefill inválido ignorado silenciosamente
  }
}

function aplicarFiltrosHashChamados(): void {
  const hash = String(window.location.hash || '');
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) {
    setKanbanViewMode('tabela');
    return;
  }
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  const inepParam = (params.get('inep') || '').trim();
  const escolaParam = (params.get('escola') || '').trim();
  const protoParam = (params.get('protocolo') || '').trim();
  const rawVisao = (params.get('visao') || '').trim().toLowerCase();
  const visaoValida = CHAMADOS_VALID_VISOES.has(rawVisao as ChamadosVisaoModo)
    ? (rawVisao as ChamadosVisaoModo)
    : null;
  if (rawVisao && !visaoValida) {
    sincronizarUrlVisaoChamados('tabela', 'replace');
  }
  const sig = window.OlymposSignals;
  if (visaoValida === 'setor' || visaoValida === 'pdde') {
    ativarVisaoExternaChamados(visaoValida, 'none');
    return;
  }
  setKanbanViewMode(visaoValida === 'kanban' ? 'kanban' : 'tabela');
  if (!sig) return;

  let mudou = false;
  if (inepParam || escolaParam === 'esc_000') {
    sig.filterInep.value = inepParam || 'esc_000';
    mudou = true;
  }
  if (protoParam) {
    sig.filterProtocoloEntrada.value = protoParam;
    mudou = true;
  }
  if (mudou) {
    window.OlymposViews?.chamados?.renderFila?.();
    renderKanbanBoard();
  }
}

function consumirPrefillPendenciaDoChat(): void {
  try {
    const raw = sessionStorage.getItem('olympos_chat_prefill_pendencia');
    if (!raw) return;
    sessionStorage.removeItem('olympos_chat_prefill_pendencia');
    const parsed = JSON.parse(raw) as ChatPrefillPendencia;
    abrirModalNovaPendencia(parsed);
  } catch {
    // prefill inválido ignorado silenciosamente
  }
}

async function handleSubmitNovaPendencia(ev: Event): Promise<void> {
  ev.preventDefault();
  const client = window.OlymposSupabase?.getClient?.();
  if (!client) {
    showChamadosToast('Autentique-se para registrar nova pendência.', true);
    return;
  }

  const assuntoEl = document.getElementById('novaPendenciaAssunto') as HTMLInputElement | null;
  const setorEl = document.getElementById('novaPendenciaSetor') as HTMLSelectElement | null;
  const urgEl = document.getElementById('novaPendenciaUrgencia') as HTMLInputElement | null;
  const dataEl = document.getElementById('novaPendenciaDataLimite') as HTMLInputElement | null;
  const justEl = document.getElementById('novaPendenciaJustificativa') as HTMLTextAreaElement | null;
  const submitBtn = document.getElementById('btnSalvarNovaPendencia') as HTMLButtonElement | null;

  const assunto = (assuntoEl?.value || '').trim();
  const setor = (setorEl?.value || 'Gabinete SMEB').trim() || 'Gabinete SMEB';
  const urgencia = Boolean(urgEl?.checked);
  const dataLimite = (dataEl?.value || '').trim() || null;
  let justificativa = (justEl?.value || '').trim();

  if (assunto.length < 3 || justificativa.length < 3) {
    showChamadosToast('Preencha assunto e descrição da pendência.', true);
    return;
  }

  if (activeChatRef && (activeChatRef.sala_nome || activeChatRef.mensagem_id)) {
    justificativa += `\n\n[Ref. Chat: Sala ${activeChatRef.sala_nome || activeChatRef.sala_id || 'SMEB'} #${activeChatRef.mensagem_id || ''}]`;
  }

  if (activeEscolaPrefill) {
    const locParts = [activeEscolaPrefill.endereco, activeEscolaPrefill.bairro_distrito].filter(Boolean);
    const locTag = locParts.length ? ` | Endereço: ${locParts.join(' — ')}` : '';
    const coordTag =
      activeEscolaPrefill.latitude != null && activeEscolaPrefill.longitude != null
        ? ` | Coords: ${activeEscolaPrefill.latitude}, ${activeEscolaPrefill.longitude}`
        : '';
    justificativa += `\n\n[Unidade: ${activeEscolaPrefill.nome} | ${activeEscolaPrefill.codigo_inep ? `INEP ${activeEscolaPrefill.codigo_inep}` : `ID ${activeEscolaPrefill.escola_id}`}${locTag}${coordTag}]`;
  }

  if (submitBtn) setButtonBusy(submitBtn, true, 'Registrando...');
  try {
    const sess = window.OlymposApp?.getSession?.();
    let userEmail = String(sess?.usuario || '').trim();
    if (!userEmail) {
      const authRes = await client.auth.getUser();
      userEmail = String(authRes?.data?.user?.email || '').trim() || 'interno@smeb.cearamirim.rn.gov.br';
    }
    const userName = String(sess?.nome || '').trim() || 'Operador SMEB';
    const year = new Date().getFullYear();
    const protoSuffix = String(Date.now()).slice(-6);
    const protocolo = `INT-${year}-${protoSuffix}`;

    const insertPayload: Record<string, any> = {
      numero_protocolo: protocolo,
      email: userEmail,
      nome: userName,
      setor,
      assunto_tipo: assunto.slice(0, 160),
      justificativa,
      urgencia,
      data_limite_entrega: dataLimite,
      status: 'PENDENTE'
    };
    if (activeEscolaPrefill) {
      insertPayload.codigo_inep = activeEscolaPrefill.codigo_inep;
      insertPayload.escola_id = activeEscolaPrefill.escola_id;
      insertPayload.categoria_operacional = 'MANUTENCAO_ESCOLAR';
    }

    // Inserção direta interna sem disparo de e-mail
    const { error } = await client.from('pendencias_solicitacoes').insert(insertPayload);

    if (error) {
      const msg = activeEscolaPrefill
        ? traduzirErroSqlB2(error, 'chamado').mensagem
        : 'Erro ao registrar pendência: ' + error.message;
      showChamadosToast(msg, true);
      return;
    }

    const modal = document.getElementById('modalNovaPendenciaInterna');
    if (modal) window.OlymposModalManager?.closeModal?.(modal);
    (document.getElementById('formNovaPendenciaInterna') as HTMLFormElement | null)?.reset();
    window.OlymposDraftGuard?.clearDraft?.('chamado_novo');
    activeChatRef = null;
    activeEscolaPrefill = null;
    atualizarBannerEscolaModal(null);
    document.getElementById('novaPendenciaChatRefBanner')?.classList.add('hidden');
    showChamadosToast(`Pendência ${protocolo} registrada na fila (sem envio de e-mail).`);

    if (window.OlymposViews?.chamados && typeof window.OlymposViews.chamados.carregarChamados === 'function') {
      void window.OlymposViews.chamados.carregarChamados(true);
    } else {
      document.getElementById('chamadosAtualizarBtn')?.click();
    }
    renderKanbanBoard();
  } finally {
    if (submitBtn) setButtonBusy(submitBtn, false);
  }
}

export async function mount(): Promise<void> {
  mountChamadosKanban('chamadosKanbanRoot');
  bindChamadosOnda2Events();

  if (typeof window !== 'undefined') {
    window.OlymposChamados = {
      sincronizarVisaoDaUrl: aplicarFiltrosHashChamados,
    };
  }

  const btnNova = document.getElementById('btnNovaPendenciaInterna') as any;
  if (btnNova && !btnNova._boundOnda6) {
    btnNova._boundOnda6 = true;
    btnNova.addEventListener('click', () => abrirModalNovaPendencia());
  }

  const btnFechar = document.getElementById('btnFecharNovaPendenciaModal') as any;
  if (btnFechar && !btnFechar._boundOnda6) {
    btnFechar._boundOnda6 = true;
    btnFechar.addEventListener('click', () => {
      const m = document.getElementById('modalNovaPendenciaInterna');
      if (m) window.OlymposModalManager?.closeModal?.(m);
    });
  }

  const btnCancelar = document.getElementById('btnCancelarNovaPendencia') as any;
  if (btnCancelar && !btnCancelar._boundOnda6) {
    btnCancelar._boundOnda6 = true;
    btnCancelar.addEventListener('click', () => {
      const m = document.getElementById('modalNovaPendenciaInterna');
      if (m) window.OlymposModalManager?.closeModal?.(m);
    });
  }

  const form = document.getElementById('formNovaPendenciaInterna') as any;
  if (form && !form._boundOnda6) {
    form._boundOnda6 = true;
    form.addEventListener('submit', (ev: Event) => {
      void handleSubmitNovaPendencia(ev);
    });
  }

  if (!novaPendenciaHashBound) {
    novaPendenciaHashBound = true;
    window.addEventListener('hashchange', () => {
      const hash = window.location.hash.replace('#', '').trim().split(/[/?]/)[0];
      if (hash === 'chamados' || hash === 'pendencias') {
        aplicarFiltrosHashChamados();
        consumirPrefillPendenciaDoChat();
        consumirPrefillChamadoEscola360();
      }
    });
    window.addEventListener('olympos:escola360-prefill', () => {
      consumirPrefillChamadoEscola360();
    });
  }

  aplicarFiltrosHashChamados();
  consumirPrefillPendenciaDoChat();
  consumirPrefillChamadoEscola360();
}
