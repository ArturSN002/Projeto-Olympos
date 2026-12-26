/**
 * Onda F17.2 (Ciclo 5) — Bridge lazy do Pincel de Atena (Lotação Docente Assistida)
 * Contrato: Migração 098 (`rpc_atena_criar_demanda`, `rpc_atena_simular_compatibilidade_lotacao`).
 *
 * Regras de segurança e privacidade:
 *   - Seleciona apenas UUIDs reais de `public.servidores` (nunca `folha_intermunicipal`).
 *   - Envia exatamente as 8 chaves permitidas por candidato (sem nome, CPF, matrícula ou notas).
 *   - Nunca armazena coordenadas de origem em localStorage/sessionStorage.
 *   - Nunca preenche coordenadas ausentes com 0.
 *   - Limpa todo o estado em memória ao detectar `olympos:auth-changed`.
 */

import '../../styles/f17Integracao.css';
import { closeModal, openModal } from '../../core/modalManager';
import { escapeHtml, showToast } from '../../core/navigationShell';
import { getContextoAtual } from '../../core/rbacEngine';
import {
  ATENA_DEMANDAS_PAGE_SIZE,
  ATENA_SERVIDORES_PAGE_SIZE,
  avaliarAcessoAtena,
  calcularJanelaPaginacaoAtena,
  type CandidatoAtenaInput,
  CARGA_DEMANDA_MAX,
  CARGA_DEMANDA_MIN,
  CARGA_LIMITE_PILOTO,
  type DemandaAtena,
  fatiarPaginaAtena,
  formatarRotuloServidorAtena,
  MAX_CANDIDATOS_ATENA,
  montarLoteCandidatosAtena,
  normalizarTermoBuscaAtena,
  type RodadaAtenaResponse,
  rotuloAlertaAtena,
  rotuloMotivoBloqueioAtena,
  traduzirErroAtena,
  type TurnoAtena,
  TURNOS_ATENA,
  validarNovaDemandaAtena,
} from '../f17Contratos';

interface EscolaAtena {
  id: string;
  nome: string;
  inep: string;
  status: string;
  categoria: string;
  turnos: string[];
  latitude: number | null;
  longitude: number | null;
}

interface ServidorAtena {
  id: string;
  nome: string;
  cargo: string | null;
  funcao: string | null;
  status: string | null;
}

const DIALOG_ID = 'modalAtenaLotacao';

let authListenerBound = false;
let escolasCache: EscolaAtena[] = [];
let servidoresCache: ServidorAtena[] = [];
let servidorBusca = '';
let servidorPagina = 0;
let servidorTemProxima = false;
let servidorSelecionado: ServidorAtena | null = null;
let servidoresSeq = 0;
let demandasCache: DemandaAtena[] = [];
let demandaBusca = '';
let demandaPagina = 0;
let demandaTemProxima = false;
let demandaSelecionada: DemandaAtena | null = null;
let demandasSeq = 0;
let demandaAtivaId = '';
let candidatosLote: CandidatoAtenaInput[] = [];
let cargaSeq = 0;

function getSb(): any {
  const sb = (window as any).OlymposSupabase?.getClient?.();
  if (!sb) throw new Error('Cliente Supabase não inicializado.');
  return sb;
}

function setStatusAtena(texto: string, tipo: 'info' | 'ok' | 'warn' | 'error' = 'info'): void {
  const el = document.getElementById('atenaStatusBanner');
  if (!el) return;
  el.className = 'f17-status-banner';
  if (tipo !== 'info') el.classList.add(`is-${tipo}`);
  el.textContent = texto;
  el.classList.toggle('hidden', !texto);
}

function limparEstadoMemoria(): void {
  servidoresSeq++;
  demandasSeq++;
  cargaSeq++;
  escolasCache = [];
  servidoresCache = [];
  servidorBusca = '';
  servidorPagina = 0;
  servidorTemProxima = false;
  servidorSelecionado = null;
  demandasCache = [];
  demandaBusca = '';
  demandaPagina = 0;
  demandaTemProxima = false;
  demandaSelecionada = null;
  demandaAtivaId = '';
  candidatosLote = [];

  const latEl = document.getElementById('atenaCandLat') as HTMLInputElement | null;
  const lonEl = document.getElementById('atenaCandLon') as HTMLInputElement | null;
  const srvBuscaEl = document.getElementById('atenaServidorBuscaInput') as HTMLInputElement | null;
  const demBuscaEl = document.getElementById('atenaDemandaBuscaInput') as HTMLInputElement | null;
  if (latEl) latEl.value = '';
  if (lonEl) lonEl.value = '';
  if (srvBuscaEl) srvBuscaEl.value = '';
  if (demBuscaEl) demBuscaEl.value = '';

  renderizarServidores();
  renderizarDemandas();
  renderizarLoteCandidatos();
  renderizarResultadoRodada(null);
}

function atualizarBannerPerfil(): boolean {
  const acesso = avaliarAcessoAtena(getContextoAtual());
  const infoBox = document.getElementById('atenaPerfilInfo');
  const conteudo = document.getElementById('atenaConteudoRestrito');
  const bloqueio = document.getElementById('atenaAcessoNegado');
  if (infoBox) {
    const ctx = getContextoAtual();
    const badges: string[] = [];
    if (ctx?.setorNome) badges.push(`<span class="f17-badge f17-badge--info">${escapeHtml(ctx.setorNome)} (${escapeHtml(ctx.cargoSetor || ctx.roleLegado)})</span>`);
    if (acesso.permitido) {
      badges.push(
        acesso.somenteAtivos
          ? '<span class="f17-badge f17-badge--warn">Recorte: apenas vínculos ATIVO</span>'
          : '<span class="f17-badge f17-badge--ok">Visibilidade completa de vínculos</span>',
      );
      if (acesso.requerMfaAal2) {
        badges.push('<span class="f17-badge f17-badge--warn">Exige sessão com MFA (AAL2)</span>');
      }
    }
    infoBox.innerHTML = badges.join(' ');
  }

  conteudo?.classList.toggle('hidden', !acesso.permitido);
  if (bloqueio) {
    bloqueio.classList.toggle('hidden', acesso.permitido);
    if (!acesso.permitido) {
      bloqueio.textContent = acesso.motivo || 'Acesso restrito ao simulador de lotação docente.';
    }
  }
  return acesso.permitido;
}

function garantirDialogo(): HTMLDialogElement {
  const existing = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
  if (existing) return existing;

  const dialog = document.createElement('dialog');
  dialog.id = DIALOG_ID;
  dialog.className = 'olympos-native-dialog olympos-modal-dialog';
  dialog.setAttribute('aria-labelledby', 'atenaModalTitle');
  dialog.innerHTML = `
    <div class="modal-card f17-dialog-card">
      <div class="modal-header">
        <div>
          <h3 id="atenaModalTitle" class="modal-title">Pincel de Atena · Simulador de lotação docente</h3>
          <p class="f17-muted" style="margin:2px 0 0;">Comparação assistida de demandas escolares com explicação de restrições e rascunhos auditáveis.</p>
        </div>
        <button type="button" id="atenaFecharBtn" class="modal-close-btn" aria-label="Fechar simulador de lotação">×</button>
      </div>
      <div class="modal-body f17-dialog-body">
        <div class="f17-guardrail-banner" role="note">
          <span><strong>Simulação de apoio à decisão:</strong> os resultados ficam como <code>RASCUNHO</code> e não alteram lotação efetiva, folha de pagamento nem Portarias. Coordenadas de origem são usadas apenas no cálculo e nunca ficam salvas em cache local.</span>
        </div>

        <div id="atenaPerfilInfo" class="f17-actions-row"></div>
        <div id="atenaAcessoNegado" class="f17-status-banner is-error hidden" role="alert"></div>
        <div id="atenaStatusBanner" class="f17-status-banner hidden" role="status" aria-live="polite"></div>

        <div id="atenaConteudoRestrito" class="f17-dialog-body">
          <details class="f17-details-box">
            <summary>Como funcionam as regras e os pesos provisórios deste piloto?</summary>
            <ul>
              <li><strong>Carga semanal:</strong> soma horas atuais na SMEB + horas externas declaradas + horas da demanda. Até 59 h sem alerta; 60 h gera alerta <code>NO_LIMITE_60H</code>; acima de 60 h bloqueia com <code>CARGA_ACIMA_60H</code>.</li>
              <li><strong>Turnos:</strong> <code>INTEGRAL</code> ocupa manhã e tarde e permite o noturno. Colisão com o turno da demanda bloqueia com <code>CHOQUE_TURNO</code>.</li>
              <li><strong>Pontuação provisória (0 a 100):</strong> proximidade Haversine <code>50 / (1 + km / 10)</code> + horário (20 sem janela; 0 com janela) + margem de carga <code>(60 − total) × 0,5</code>. Desempate por menor distância e UUID do vínculo.</li>
              <li><strong>Origem ausente:</strong> se latitude e longitude ficarem em branco, o candidato recebe <code>ORIGEM_NAO_INFORMADA</code>. Nunca preencha com zeros.</li>
            </ul>
          </details>

          <section class="f17-section-card" aria-labelledby="atenaSec1Title">
            <div class="f17-section-head">
              <h4 id="atenaSec1Title">1. Criar ou selecionar demanda escolar</h4>
              <button type="button" id="btnAtenaRecarregarDados" class="btn btn-secondary btn-sm">Recarregar dados</button>
            </div>
            <form id="formAtenaNovaDemanda" class="f17-form-grid">
              <div class="f17-field">
                <label for="atenaEscolaSelect">Escola ativa (catálogo)</label>
                <select id="atenaEscolaSelect"><option value="">Selecione uma escola...</option></select>
              </div>
              <div class="f17-field">
                <label for="atenaCodigoInep">Código INEP (8 dígitos) *</label>
                <input id="atenaCodigoInep" type="text" inputmode="numeric" maxlength="8" placeholder="01234567" required />
              </div>
              <div class="f17-field">
                <label for="atenaAnoLetivo">Ano letivo *</label>
                <input id="atenaAnoLetivo" type="number" min="2000" max="9999" value="${new Date().getFullYear() + 1}" required />
              </div>
              <div class="f17-field">
                <label for="atenaComponente">Componente curricular *</label>
                <input id="atenaComponente" type="text" maxlength="120" placeholder="Ex.: Matemática" required />
              </div>
              <div class="f17-field">
                <label for="atenaTurno">Turno da demanda *</label>
                <select id="atenaTurno" required>
                  ${TURNOS_ATENA.map((t) => `<option value="${t}">${t}</option>`).join('')}
                </select>
              </div>
              <div class="f17-field">
                <label for="atenaCargaSemanal">Carga semanal (${CARGA_DEMANDA_MIN}–${CARGA_DEMANDA_MAX} h) *</label>
                <input id="atenaCargaSemanal" type="number" min="${CARGA_DEMANDA_MIN}" max="${CARGA_DEMANDA_MAX}" value="10" required />
              </div>
              <div class="f17-actions-row">
                <button type="submit" id="btnAtenaCriarDemanda" class="btn btn-primary btn-sm">Criar demanda</button>
              </div>
            </form>

            <div id="atenaDemandaToolbar" class="f17-search-bar" role="search" aria-label="Filtrar demandas no servidor">
              <div class="f17-field">
                <label for="atenaDemandaBuscaInput">Filtrar demandas no servidor (INEP, componente ou ano)</label>
                <input id="atenaDemandaBuscaInput" type="search" maxlength="80" placeholder="Ex.: 01234567, Matemática ou 2027" autocomplete="off" />
              </div>
              <div class="f17-pager-row">
                <button type="button" id="btnAtenaDemandaBuscar" class="btn btn-secondary btn-sm">Buscar</button>
                <button type="button" id="btnAtenaDemandaLimparBusca" class="btn btn-ghost btn-sm">Limpar</button>
                <button type="button" id="btnAtenaDemandaPagAnt" class="btn btn-ghost btn-sm" disabled>Anterior</button>
                <span id="atenaDemandaPagInfo" class="f17-muted" role="status" aria-live="polite">Página 1</span>
                <button type="button" id="btnAtenaDemandaPagProx" class="btn btn-ghost btn-sm" disabled>Próxima</button>
              </div>
            </div>

            <div class="f17-form-grid" style="margin-top:0.25rem;">
              <div class="f17-field">
                <label for="atenaDemandaSelect">Demanda selecionada</label>
                <select id="atenaDemandaSelect"><option value="">Nenhuma demanda carregada</option></select>
              </div>
              <div class="f17-actions-row">
                <button type="button" id="btnAtenaConsultarRodada" class="btn btn-secondary btn-sm">Consultar última rodada</button>
              </div>
            </div>
            <div id="atenaDemandaResumo" class="f17-muted"></div>
          </section>

          <section class="f17-section-card" aria-labelledby="atenaSec2Title">
            <div class="f17-section-head">
              <h4 id="atenaSec2Title">2. Indicar vínculos docentes (UUID de public.servidores)</h4>
              <span id="atenaLoteCountBadge" class="f17-badge f17-badge--info">0 / ${MAX_CANDIDATOS_ATENA}</span>
            </div>
            <div id="atenaServidorToolbar" class="f17-search-bar" role="search" aria-label="Buscar vínculos docentes no servidor">
              <div class="f17-field">
                <label for="atenaServidorBuscaInput">Buscar vínculo docente no servidor (nome ou UUID)</label>
                <input id="atenaServidorBuscaInput" type="search" maxlength="120" placeholder="Digite parte do nome ou o UUID completo..." autocomplete="off" />
              </div>
              <div class="f17-pager-row">
                <button type="button" id="btnAtenaServidorBuscar" class="btn btn-secondary btn-sm">Buscar</button>
                <button type="button" id="btnAtenaServidorLimparBusca" class="btn btn-ghost btn-sm">Limpar</button>
                <button type="button" id="btnAtenaServidorPagAnt" class="btn btn-ghost btn-sm" disabled>Anterior</button>
                <span id="atenaServidorPagInfo" class="f17-muted" role="status" aria-live="polite">Página 1</span>
                <button type="button" id="btnAtenaServidorPagProx" class="btn btn-ghost btn-sm" disabled>Próxima</button>
              </div>
            </div>
            <div id="atenaServidorSelResumo" class="f17-muted" aria-live="polite"></div>
            <form id="formAtenaAddCandidato" class="f17-dialog-body" style="gap:0.75rem;">
              <div class="f17-form-grid">
                <div class="f17-field">
                  <label for="atenaServidorSelect">Docente cadastrado *</label>
                  <select id="atenaServidorSelect" required><option value="">Selecione um vínculo...</option></select>
                </div>
                <div class="f17-field">
                  <label for="atenaCandComponente">Componente habilitado *</label>
                  <input id="atenaCandComponente" type="text" maxlength="120" placeholder="Ex.: Matemática" required />
                </div>
                <div class="f17-field">
                  <label for="atenaCandCargaSmeb">Carga atual SMEB (h)</label>
                  <input id="atenaCandCargaSmeb" type="number" min="0" max="168" value="20" required />
                </div>
                <div class="f17-field">
                  <label for="atenaCandCargaExt">Carga externa declarada (h)</label>
                  <input id="atenaCandCargaExt" type="number" min="0" max="168" value="0" required />
                </div>
                <div class="f17-field">
                  <label for="atenaCandLat">Latitude origem (opcional)</label>
                  <input id="atenaCandLat" type="text" inputmode="decimal" placeholder="-5.6200" autocomplete="off" />
                </div>
                <div class="f17-field">
                  <label for="atenaCandLon">Longitude origem (opcional)</label>
                  <input id="atenaCandLon" type="text" inputmode="decimal" placeholder="-35.4200" autocomplete="off" />
                </div>
              </div>

              <div class="f17-checks-row" role="group" aria-label="Turnos já ocupados pelo docente">
                <span class="f17-muted" style="font-weight:600;">Turnos ocupados:</span>
                ${TURNOS_ATENA.map(
                  (t) => `<label class="f17-check-item"><input type="checkbox" name="atenaCandTurnos" value="${t}" /> ${t}</label>`,
                ).join('')}
                <label class="f17-check-item" style="margin-left:auto;">
                  <input type="checkbox" id="atenaCandJanela" /> Possui janela de horário
                </label>
              </div>

              <div class="f17-actions-row">
                <button type="submit" id="btnAtenaAddCandidato" class="btn btn-secondary btn-sm">+ Incluir no lote</button>
                <span id="atenaSomaPreview" class="f17-muted" role="status"></span>
              </div>
            </form>

            <div id="atenaCandidatosLoteList" class="f17-history-list"></div>

            <div class="f17-actions-row">
              <button type="button" id="btnAtenaSimular" class="btn btn-primary btn-sm">Simular compatibilidade</button>
              <button type="button" id="btnAtenaLimparLote" class="btn btn-ghost btn-sm">Limpar lote</button>
            </div>
          </section>

          <section class="f17-section-card" aria-labelledby="atenaSec3Title">
            <div class="f17-section-head">
              <h4 id="atenaSec3Title">3. Resultado da rodada</h4>
              <span id="atenaRodadaMetaBadge" class="f17-badge f17-badge--info hidden"></span>
            </div>
            <div id="atenaPropostasBox" aria-live="polite">
              <p class="f17-muted" style="margin:0;">Nenhuma simulação executada ou consultada nesta sessão.</p>
            </div>
            <div id="atenaBloqueadosWrap" class="hidden" style="display:flex; flex-direction:column; gap:0.5rem;">
              <h4 style="margin:0.35rem 0 0; font-size:0.92rem;">Indicações bloqueadas</h4>
              <div id="atenaBloqueadosBox" class="f17-blocked-list"></div>
            </div>
          </section>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" id="atenaFecharFooterBtn" class="btn btn-secondary btn-sm">Fechar</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  const fechar = () => closeModal(dialog);
  dialog.querySelector('#atenaFecharBtn')?.addEventListener('click', fechar);
  dialog.querySelector('#atenaFecharFooterBtn')?.addEventListener('click', fechar);
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) fechar();
  });

  dialog.querySelector('#atenaEscolaSelect')?.addEventListener('change', (ev) => {
    const id = (ev.target as HTMLSelectElement).value;
    const escola = escolasCache.find((e) => e.id === id);
    const inepIn = document.getElementById('atenaCodigoInep') as HTMLInputElement | null;
    if (escola && inepIn) inepIn.value = String(escola.inep || '').padStart(8, '0').slice(0, 8);
  });

  const executarBuscaDemandas = () => {
    const val = (document.getElementById('atenaDemandaBuscaInput') as HTMLInputElement | null)?.value || '';
    void carregarPaginaDemandas(0, val);
  };
  dialog.querySelector('#btnAtenaDemandaBuscar')?.addEventListener('click', executarBuscaDemandas);
  dialog.querySelector('#atenaDemandaBuscaInput')?.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key === 'Enter') {
      ev.preventDefault();
      executarBuscaDemandas();
    }
  });
  dialog.querySelector('#btnAtenaDemandaLimparBusca')?.addEventListener('click', () => {
    const inp = document.getElementById('atenaDemandaBuscaInput') as HTMLInputElement | null;
    if (inp) inp.value = '';
    void carregarPaginaDemandas(0, '');
  });
  dialog.querySelector('#btnAtenaDemandaPagAnt')?.addEventListener('click', () => {
    if (demandaPagina > 0) void carregarPaginaDemandas(demandaPagina - 1, demandaBusca);
  });
  dialog.querySelector('#btnAtenaDemandaPagProx')?.addEventListener('click', () => {
    if (demandaTemProxima) void carregarPaginaDemandas(demandaPagina + 1, demandaBusca);
  });

  dialog.querySelector('#atenaDemandaSelect')?.addEventListener('change', (ev) => {
    const id = (ev.target as HTMLSelectElement).value;
    demandaAtivaId = id;
    demandaSelecionada =
      demandasCache.find((d) => d.id === id) || (demandaSelecionada?.id === id ? demandaSelecionada : null);
    atualizarResumoDemanda();
    renderizarResultadoRodada(null);
  });

  const executarBuscaServidores = () => {
    const val = (document.getElementById('atenaServidorBuscaInput') as HTMLInputElement | null)?.value || '';
    void carregarPaginaServidores(0, val);
  };
  dialog.querySelector('#btnAtenaServidorBuscar')?.addEventListener('click', executarBuscaServidores);
  dialog.querySelector('#atenaServidorBuscaInput')?.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key === 'Enter') {
      ev.preventDefault();
      executarBuscaServidores();
    }
  });
  dialog.querySelector('#btnAtenaServidorLimparBusca')?.addEventListener('click', () => {
    const inp = document.getElementById('atenaServidorBuscaInput') as HTMLInputElement | null;
    if (inp) inp.value = '';
    void carregarPaginaServidores(0, '');
  });
  dialog.querySelector('#btnAtenaServidorPagAnt')?.addEventListener('click', () => {
    if (servidorPagina > 0) void carregarPaginaServidores(servidorPagina - 1, servidorBusca);
  });
  dialog.querySelector('#btnAtenaServidorPagProx')?.addEventListener('click', () => {
    if (servidorTemProxima) void carregarPaginaServidores(servidorPagina + 1, servidorBusca);
  });

  dialog.querySelector('#atenaServidorSelect')?.addEventListener('change', (ev) => {
    const sid = (ev.target as HTMLSelectElement).value;
    servidorSelecionado = sid
      ? servidoresCache.find((s) => s.id === sid) || (servidorSelecionado?.id === sid ? servidorSelecionado : null)
      : null;
    atualizarResumoServidorSelecionado();
  });

  dialog.querySelector('#formAtenaNovaDemanda')?.addEventListener('submit', (e) => void criarDemandaSubmit(e));
  dialog.querySelector('#btnAtenaRecarregarDados')?.addEventListener('click', () => void carregarBasesAtena());
  dialog.querySelector('#btnAtenaConsultarRodada')?.addEventListener('click', () => void consultarUltimaRodada());
  dialog.querySelector('#formAtenaAddCandidato')?.addEventListener('submit', (e) => incluirCandidatoNoLote(e));
  dialog.querySelector('#btnAtenaSimular')?.addEventListener('click', () => void executarSimulacao());
  dialog.querySelector('#btnAtenaLimparLote')?.addEventListener('click', () => {
    candidatosLote = [];
    renderizarLoteCandidatos();
  });

  dialog.querySelector('#atenaCandCargaSmeb')?.addEventListener('input', atualizarPreviewCarga);
  dialog.querySelector('#atenaCandCargaExt')?.addEventListener('input', atualizarPreviewCarga);

  dialog.querySelector('#atenaCandidatosLoteList')?.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('.atena-btn-remover-cand');
    if (btn?.dataset.sid) {
      candidatosLote = candidatosLote.filter((c) => c.servidor_id !== btn.dataset.sid);
      renderizarLoteCandidatos();
    }
  });

  if (!authListenerBound) {
    authListenerBound = true;
    window.addEventListener('olympos:auth-changed', () => {
      limparEstadoMemoria();
      const dlg = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
      const permitido = atualizarBannerPerfil();
      if (dlg?.open && permitido) {
        setStatusAtena('Perfil atualizado. Recarregando dados com o novo escopo de acesso...', 'info');
        void carregarBasesAtena();
      }
    });
  }

  return dialog;
}

function obterDemandaAtiva(): DemandaAtena | undefined {
  if (!demandaAtivaId) return undefined;
  return (
    demandasCache.find((d) => d.id === demandaAtivaId) ||
    (demandaSelecionada?.id === demandaAtivaId ? demandaSelecionada : undefined)
  );
}

function atualizarPreviewCarga(): void {
  const smeb = Number((document.getElementById('atenaCandCargaSmeb') as HTMLInputElement | null)?.value || 0);
  const ext = Number((document.getElementById('atenaCandCargaExt') as HTMLInputElement | null)?.value || 0);
  const dem = obterDemandaAtiva();
  const demHoras = dem ? Number(dem.carga_horaria_semanal || 0) : 0;
  const somaOcupada = (Number.isFinite(smeb) ? smeb : 0) + (Number.isFinite(ext) ? ext : 0);
  const total = somaOcupada + demHoras;
  const el = document.getElementById('atenaSomaPreview');
  if (el) {
    el.textContent = dem
      ? `Prévia de carga: ${somaOcupada} h + ${demHoras} h (vaga) = ${total} h${total === CARGA_LIMITE_PILOTO ? ' (no limite)' : total > CARGA_LIMITE_PILOTO ? ' (excede 60 h)' : ''}`
      : `Carga declarada: ${somaOcupada} h`;
  }
  const semCarga = somaOcupada === 0;
  document.querySelectorAll<HTMLInputElement>('input[name="atenaCandTurnos"]').forEach((chk) => {
    if (semCarga) chk.checked = false;
    chk.disabled = semCarga;
  });
}

function atualizarResumoServidorSelecionado(): void {
  const el = document.getElementById('atenaServidorSelResumo');
  if (!el) return;
  if (!servidorSelecionado) {
    el.textContent = '';
    return;
  }
  el.textContent = `Vínculo selecionado mantido: ${servidorSelecionado.nome} [${servidorSelecionado.status || '—'}] · UUID ${servidorSelecionado.id}`;
}

function atualizarResumoDemanda(): void {
  const el = document.getElementById('atenaDemandaResumo');
  const btnSim = document.getElementById('btnAtenaSimular') as HTMLButtonElement | null;
  const btnCons = document.getElementById('btnAtenaConsultarRodada') as HTMLButtonElement | null;
  const dem = obterDemandaAtiva();
  if (el) {
    el.textContent = dem
      ? `Demanda ${dem.status_demanda} · INEP ${dem.codigo_inep} · ${dem.componente_curricular} · ${dem.turno} · ${dem.carga_horaria_semanal} h/semana`
      : 'Crie ou selecione uma demanda para simular ou consultar.';
  }
  if (btnSim) btnSim.disabled = !dem || candidatosLote.length === 0;
  if (btnCons) btnCons.disabled = !dem;
  const candComp = document.getElementById('atenaCandComponente') as HTMLInputElement | null;
  if (dem && candComp && !candComp.value.trim()) {
    candComp.value = dem.componente_curricular;
  }
  atualizarPreviewCarga();
}

function renderizarEscolas(): void {
  const sel = document.getElementById('atenaEscolaSelect') as HTMLSelectElement | null;
  if (!sel) return;
  if (escolasCache.length === 0) {
    sel.innerHTML = '<option value="">Nenhuma escola ativa com coordenadas</option>';
    return;
  }
  sel.innerHTML =
    '<option value="">Selecione uma escola...</option>' +
    escolasCache
      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.inep)} — ${escapeHtml(e.nome)}</option>`)
      .join('');
}

function formatarOpcaoDemanda(d: DemandaAtena): string {
  return `<option value="${escapeHtml(d.id)}">${escapeHtml(String(d.ano_letivo))} · INEP ${escapeHtml(d.codigo_inep)} · ${escapeHtml(d.componente_curricular)} (${escapeHtml(d.turno)}, ${escapeHtml(String(d.carga_horaria_semanal))} h) [${escapeHtml(d.status_demanda)}]</option>`;
}

function renderizarServidores(): void {
  const sel = document.getElementById('atenaServidorSelect') as HTMLSelectElement | null;
  const pagInfo = document.getElementById('atenaServidorPagInfo');
  const btnAnt = document.getElementById('btnAtenaServidorPagAnt') as HTMLButtonElement | null;
  const btnProx = document.getElementById('btnAtenaServidorPagProx') as HTMLButtonElement | null;

  if (pagInfo) {
    const sufixoBusca = servidorBusca.trim() ? ` · filtro "${servidorBusca.trim()}"` : '';
    pagInfo.textContent = `Página ${servidorPagina + 1} (${servidoresCache.length} vínculo${servidoresCache.length === 1 ? '' : 's'})${sufixoBusca}`;
  }
  if (btnAnt) btnAnt.disabled = servidorPagina <= 0;
  if (btnProx) btnProx.disabled = !servidorTemProxima;

  if (!sel) return;
  const selAtual = servidorSelecionado;
  const selNaPagina = selAtual ? servidoresCache.some((s) => s.id === selAtual.id) : false;
  const opcoesPagina = servidoresCache
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(formatarRotuloServidorAtena(s))}</option>`)
    .join('');

  if (servidoresCache.length === 0 && !selAtual) {
    sel.innerHTML = '<option value="">Nenhum vínculo visível para este filtro/perfil</option>';
  } else if (selAtual && !selNaPagina) {
    sel.innerHTML =
      '<option value="">Selecione um vínculo...</option>' +
      `<optgroup label="Vínculo selecionado (mantido)"><option value="${escapeHtml(selAtual.id)}">${escapeHtml(formatarRotuloServidorAtena(selAtual))}</option></optgroup>` +
      (servidoresCache.length > 0
        ? `<optgroup label="Resultados da página ${servidorPagina + 1}">${opcoesPagina}</optgroup>`
        : '');
    sel.value = selAtual.id;
  } else {
    sel.innerHTML = '<option value="">Selecione um vínculo...</option>' + opcoesPagina;
    if (selAtual && selNaPagina) sel.value = selAtual.id;
  }
  atualizarResumoServidorSelecionado();
}

function renderizarDemandas(): void {
  const sel = document.getElementById('atenaDemandaSelect') as HTMLSelectElement | null;
  const pagInfo = document.getElementById('atenaDemandaPagInfo');
  const btnAnt = document.getElementById('btnAtenaDemandaPagAnt') as HTMLButtonElement | null;
  const btnProx = document.getElementById('btnAtenaDemandaPagProx') as HTMLButtonElement | null;

  if (pagInfo) {
    const sufixoBusca = demandaBusca.trim() ? ` · filtro "${demandaBusca.trim()}"` : '';
    pagInfo.textContent = `Página ${demandaPagina + 1} (${demandasCache.length} demanda${demandasCache.length === 1 ? '' : 's'})${sufixoBusca}`;
  }
  if (btnAnt) btnAnt.disabled = demandaPagina <= 0;
  if (btnProx) btnProx.disabled = !demandaTemProxima;

  if (!sel) return;
  const selAtual = demandaSelecionada;
  const selNaPagina = selAtual ? demandasCache.some((d) => d.id === selAtual.id) : false;

  if (demandasCache.length === 0 && !selAtual) {
    sel.innerHTML = '<option value="">Nenhuma demanda encontrada</option>';
    demandaAtivaId = '';
  } else if (selAtual && !selNaPagina) {
    sel.innerHTML =
      `<optgroup label="Demanda selecionada (mantida)">${formatarOpcaoDemanda(selAtual)}</optgroup>` +
      (demandasCache.length > 0
        ? `<optgroup label="Resultados da página ${demandaPagina + 1}">${demandasCache.map(formatarOpcaoDemanda).join('')}</optgroup>`
        : '');
    demandaAtivaId = selAtual.id;
    sel.value = demandaAtivaId;
  } else {
    sel.innerHTML = demandasCache.map(formatarOpcaoDemanda).join('');
    if (!demandaAtivaId || !demandasCache.some((d) => d.id === demandaAtivaId)) {
      demandaAtivaId = demandasCache[0].id;
    }
    demandaSelecionada = demandasCache.find((d) => d.id === demandaAtivaId) || selAtual;
    sel.value = demandaAtivaId;
  }
  atualizarResumoDemanda();
}

function renderizarLoteCandidatos(): void {
  const badge = document.getElementById('atenaLoteCountBadge');
  if (badge) badge.textContent = `${candidatosLote.length} / ${MAX_CANDIDATOS_ATENA}`;
  const host = document.getElementById('atenaCandidatosLoteList');
  if (host) {
    if (candidatosLote.length === 0) {
      host.innerHTML = '<p class="f17-muted" style="margin:0;">Nenhum docente incluído neste lote ainda.</p>';
    } else {
      host.innerHTML = candidatosLote
        .map((c) => {
          const coords =
            c.latitude_origem !== null && c.longitude_origem !== null
              ? 'Coordenadas informadas (apenas em memória)'
              : 'Sem origem (ORIGEM_NAO_INFORMADA)';
          return `
            <article class="f17-history-item" data-servidor-id="${escapeHtml(c.servidor_id)}">
              <div class="f17-section-head">
                <strong>${escapeHtml(c.nome_exibicao_local || c.servidor_id)} <span class="f17-mono f17-muted">· ID ${escapeHtml(c.servidor_id.slice(0, 8))}</span></strong>
                <button type="button" class="btn btn-ghost btn-sm atena-btn-remover-cand" data-sid="${escapeHtml(c.servidor_id)}">Remover</button>
              </div>
              <div class="f17-muted">
                ${escapeHtml(c.componente_curricular)} · SMEB ${c.carga_atual_smeb} h + Externa ${c.carga_externa_declarada} h ·
                Turnos: ${escapeHtml(c.turnos_ocupados.length ? c.turnos_ocupados.join(', ') : 'nenhum')} ·
                ${c.tem_janela ? 'Com janela' : 'Sem janela'} · ${escapeHtml(coords)}
              </div>
            </article>`;
        })
        .join('');
    }
  }
  atualizarResumoDemanda();
}

function nomeServidorLocal(id: string): string {
  return (
    servidoresCache.find((s) => s.id === id)?.nome ||
    (servidorSelecionado?.id === id ? servidorSelecionado.nome : undefined) ||
    candidatosLote.find((c) => c.servidor_id === id)?.nome_exibicao_local ||
    id
  );
}

function renderizarResultadoRodada(rodada: RodadaAtenaResponse | null): void {
  const metaBadge = document.getElementById('atenaRodadaMetaBadge');
  const propBox = document.getElementById('atenaPropostasBox');
  const bloqWrap = document.getElementById('atenaBloqueadosWrap');
  const bloqBox = document.getElementById('atenaBloqueadosBox');
  if (!propBox || !bloqWrap || !bloqBox) return;

  if (!rodada) {
    metaBadge?.classList.add('hidden');
    propBox.innerHTML = '<p class="f17-muted" style="margin:0;">Nenhuma simulação executada ou consultada nesta sessão.</p>';
    bloqWrap.classList.add('hidden');
    bloqBox.replaceChildren();
    return;
  }

  if (metaBadge) {
    metaBadge.textContent = `${rodada.modo === 'CONSULTA' ? 'CONSULTA (sem nova gravação)' : 'SIMULAÇÃO'} · Lote: ${rodada.simulacao_id ? rodada.simulacao_id.slice(0, 8) : 'nenhum'}`;
    metaBadge.classList.remove('hidden');
  }

  const propostas = Array.isArray(rodada.propostas) ? rodada.propostas : [];
  if (propostas.length === 0) {
    propBox.innerHTML =
      '<div class="f17-status-banner is-warn">Nenhuma proposta compatível nesta rodada. O ranking anterior foi limpo.</div>';
  } else {
    propBox.innerHTML = `
      <div class="f17-table-wrap" tabindex="0" role="region" aria-label="Ranking de propostas compatíveis em rascunho">
        <table class="f17-table">
          <thead>
            <tr>
              <th>Pos.</th>
              <th>Docente</th>
              <th>Pontuação</th>
              <th>Parcelas (Prox. / Hor. / Marg.)</th>
              <th>Distância</th>
              <th>Carga total</th>
              <th>Alertas / Status</th>
            </tr>
          </thead>
          <tbody>
            ${propostas
              .map(
                (p, idx) => `
              <tr>
                <td><strong>#${idx + 1}</strong></td>
                <td>
                  <strong>${escapeHtml(p.nome_servidor)}</strong>
                  <div class="f17-mono f17-muted">${escapeHtml(p.servidor_id.slice(0, 8))}</div>
                </td>
                <td><strong>${escapeHtml(Number(p.score_compatibilidade).toFixed(2).replace('.', ','))}</strong></td>
                <td class="f17-mono">
                  ${escapeHtml(Number(p.pontos?.proximidade ?? 0).toFixed(2).replace('.', ','))} /
                  ${escapeHtml(Number(p.pontos?.horario ?? 0).toFixed(0))} /
                  ${escapeHtml(Number(p.pontos?.margem ?? 0).toFixed(2).replace('.', ','))}
                </td>
                <td>${escapeHtml(Number(p.distancia_km).toFixed(2).replace('.', ','))} km</td>
                <td>
                  <strong>${escapeHtml(String(p.carga_total))} h</strong>
                  <div class="f17-muted">(${escapeHtml(String(p.carga_atual_smeb))} + ${escapeHtml(String(p.carga_externa_declarada))})</div>
                </td>
                <td>
                  <span class="f17-badge f17-badge--info">${escapeHtml(p.status_proposta)}</span>
                  ${(Array.isArray(p.alertas_restricao) ? p.alertas_restricao : [])
                    .map((a) => ` <span class="f17-badge f17-badge--warn">${escapeHtml(rotuloAlertaAtena(a))}</span>`)
                    .join('')}
                </td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (rodada.modo === 'CONSULTA') {
    bloqWrap.classList.remove('hidden');
    bloqBox.innerHTML =
      '<div class="f17-muted">Modo consulta: os motivos individuais de bloqueio ficam disponíveis apenas na resposta original da simulação.</div>';
  } else {
    const bloqueados = Array.isArray(rodada.bloqueados) ? rodada.bloqueados : [];
    if (bloqueados.length === 0) {
      bloqWrap.classList.add('hidden');
      bloqBox.replaceChildren();
    } else {
      bloqWrap.classList.remove('hidden');
      bloqBox.innerHTML = bloqueados
        .map(
          (b) => `
          <article class="f17-blocked-item" data-bloqueado-id="${escapeHtml(b.servidor_id)}">
            <strong>${escapeHtml(nomeServidorLocal(b.servidor_id))} <span class="f17-mono f17-muted">· ID ${escapeHtml(b.servidor_id.slice(0, 8))}</span></strong>
            <div class="f17-actions-row">
              ${(Array.isArray(b.motivos) ? b.motivos : [])
                .map((m) => `<span class="f17-badge f17-badge--danger">${escapeHtml(rotuloMotivoBloqueioAtena(m))}</span>`)
                .join('')}
            </div>
          </article>`,
        )
        .join('');
    }
  }
}

async function carregarPaginaServidores(pagina: number, termo = servidorBusca): Promise<void> {
  const acesso = avaliarAcessoAtena(getContextoAtual());
  if (!acesso.permitido) return;
  const seq = ++servidoresSeq;
  const norm = normalizarTermoBuscaAtena(termo);
  const { paginaSegura, from, to } = calcularJanelaPaginacaoAtena(pagina, ATENA_SERVIDORES_PAGE_SIZE);
  const btnBuscar = document.getElementById('btnAtenaServidorBuscar') as HTMLButtonElement | null;
  if (btnBuscar) btnBuscar.disabled = true;

  try {
    let query = getSb()
      .from('servidores')
      .select('id, nome, cargo, funcao, status')
      .order('nome', { ascending: true })
      .order('id', { ascending: true });

    if (norm.tipo === 'uuid') {
      query = query.eq('id', norm.valor);
    } else if (norm.tipo !== 'vazio') {
      query = query.ilike('nome', `%${norm.valor}%`);
    }

    const { data, error } = await query.range(from, to);
    if (seq !== servidoresSeq) return;
    if (error) {
      setStatusAtena(traduzirErroAtena(error), 'error');
      return;
    }
    const { itens, temProxima } = fatiarPaginaAtena(
      Array.isArray(data) ? (data as ServidorAtena[]) : [],
      ATENA_SERVIDORES_PAGE_SIZE,
    );
    servidorBusca = norm.raw;
    servidorPagina = paginaSegura;
    servidorTemProxima = temProxima;
    servidoresCache = itens;
    renderizarServidores();
  } catch (err: any) {
    if (seq !== servidoresSeq) return;
    setStatusAtena(traduzirErroAtena(err), 'error');
  } finally {
    if (seq === servidoresSeq && btnBuscar) btnBuscar.disabled = false;
  }
}

async function carregarPaginaDemandas(pagina: number, termo = demandaBusca): Promise<void> {
  const acesso = avaliarAcessoAtena(getContextoAtual());
  if (!acesso.permitido) return;
  const seq = ++demandasSeq;
  const norm = normalizarTermoBuscaAtena(termo);
  const { paginaSegura, from, to } = calcularJanelaPaginacaoAtena(pagina, ATENA_DEMANDAS_PAGE_SIZE);
  const btnBuscar = document.getElementById('btnAtenaDemandaBuscar') as HTMLButtonElement | null;
  if (btnBuscar) btnBuscar.disabled = true;

  try {
    let query = getSb()
      .from('lotacoes_demandas_escolares')
      .select(
        'id, ano_letivo, codigo_inep, escola_id, componente_curricular, turno, carga_horaria_semanal, status_demanda, ultima_simulacao_id, criada_em',
      )
      .order('criada_em', { ascending: false })
      .order('id', { ascending: false });

    if (norm.tipo === 'uuid') {
      query = query.eq('id', norm.valor);
    } else if (norm.tipo === 'inep') {
      query = query.eq('codigo_inep', norm.valor);
    } else if (norm.tipo === 'ano') {
      query = query.eq('ano_letivo', Number(norm.valor));
    } else if (norm.tipo === 'texto') {
      query = query.ilike('componente_curricular', `%${norm.valor}%`);
    }

    const { data, error } = await query.range(from, to);
    if (seq !== demandasSeq) return;
    if (error) {
      setStatusAtena(traduzirErroAtena(error), 'error');
      return;
    }
    const { itens, temProxima } = fatiarPaginaAtena(
      Array.isArray(data) ? (data as DemandaAtena[]) : [],
      ATENA_DEMANDAS_PAGE_SIZE,
    );
    demandaBusca = norm.raw;
    demandaPagina = paginaSegura;
    demandaTemProxima = temProxima;
    demandasCache = itens;
    renderizarDemandas();
  } catch (err: any) {
    if (seq !== demandasSeq) return;
    setStatusAtena(traduzirErroAtena(err), 'error');
  } finally {
    if (seq === demandasSeq && btnBuscar) btnBuscar.disabled = false;
  }
}

async function carregarBasesAtena(): Promise<void> {
  const acesso = avaliarAcessoAtena(getContextoAtual());
  if (!acesso.permitido) return;
  const seq = ++cargaSeq;
  try {
    const sb = getSb();
    const escolasPromise = sb
      .from('escolas')
      .select('id, nome, inep, status, categoria, turnos, latitude, longitude')
      .order('nome', { ascending: true })
      .limit(300);

    const [escRes] = await Promise.all([
      escolasPromise,
      carregarPaginaServidores(servidorPagina, servidorBusca),
      carregarPaginaDemandas(demandaPagina, demandaBusca),
    ]);
    if (seq !== cargaSeq) return;

    if (!escRes.error && Array.isArray(escRes.data)) {
      escolasCache = (escRes.data as EscolaAtena[]).filter(
        (e) => String(e.status || '').trim().toUpperCase() === 'ATIVA' && e.categoria !== 'Instituição' && /^[0-9]{8}$/.test(String(e.inep || '')),
      );
      renderizarEscolas();
    }
  } catch (err: any) {
    if (seq !== cargaSeq) return;
    setStatusAtena(traduzirErroAtena(err), 'error');
  }
}

async function criarDemandaSubmit(ev: Event): Promise<void> {
  ev.preventDefault();
  const valid = validarNovaDemandaAtena({
    ano_letivo: (document.getElementById('atenaAnoLetivo') as HTMLInputElement | null)?.value,
    codigo_inep: (document.getElementById('atenaCodigoInep') as HTMLInputElement | null)?.value,
    componente_curricular: (document.getElementById('atenaComponente') as HTMLInputElement | null)?.value,
    turno: (document.getElementById('atenaTurno') as HTMLSelectElement | null)?.value,
    carga_horaria_semanal: (document.getElementById('atenaCargaSemanal') as HTMLInputElement | null)?.value,
  });
  if (!valid.ok || !valid.payload) {
    setStatusAtena(valid.erro || 'Revise os campos da demanda.', 'warn');
    return;
  }

  const btn = document.getElementById('btnAtenaCriarDemanda') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await getSb().rpc('rpc_atena_criar_demanda', valid.payload);
    if (error) {
      setStatusAtena(traduzirErroAtena(error), 'error');
      return;
    }
    if (data?.id) {
      const criada = data as DemandaAtena;
      demandaSelecionada = criada;
      demandasCache = [criada, ...demandasCache.filter((d) => d.id !== criada.id)].slice(0, ATENA_DEMANDAS_PAGE_SIZE);
      demandaAtivaId = String(criada.id);
      renderizarDemandas();
      renderizarResultadoRodada(null);
    }
    setStatusAtena('Demanda criada com status ABERTA. Indique os docentes abaixo para simular.', 'ok');
    showToast('Demanda de lotação criada.');
  } catch (err: any) {
    setStatusAtena(traduzirErroAtena(err), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function incluirCandidatoNoLote(ev: Event): void {
  ev.preventDefault();
  const selSrv = document.getElementById('atenaServidorSelect') as HTMLSelectElement | null;
  const sid = selSrv?.value || '';
  const srv =
    servidoresCache.find((s) => s.id === sid) || (servidorSelecionado?.id === sid ? servidorSelecionado : undefined);
  const comp = (document.getElementById('atenaCandComponente') as HTMLInputElement | null)?.value || '';
  const smeb = Number((document.getElementById('atenaCandCargaSmeb') as HTMLInputElement | null)?.value || 0);
  const ext = Number((document.getElementById('atenaCandCargaExt') as HTMLInputElement | null)?.value || 0);
  const turnos = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="atenaCandTurnos"]:checked')).map(
    (c) => c.value as TurnoAtena,
  );
  const temJanela = Boolean((document.getElementById('atenaCandJanela') as HTMLInputElement | null)?.checked);
  const latRaw = ((document.getElementById('atenaCandLat') as HTMLInputElement | null)?.value || '').trim().replace(',', '.');
  const lonRaw = ((document.getElementById('atenaCandLon') as HTMLInputElement | null)?.value || '').trim().replace(',', '.');

  if ((latRaw === '') !== (lonRaw === '')) {
    setStatusAtena('Informe latitude e longitude juntas ou deixe ambas em branco (nunca preencha com zeros).', 'warn');
    return;
  }

  const novo: CandidatoAtenaInput = {
    servidor_id: sid,
    nome_exibicao_local: srv?.nome || sid,
    componente_curricular: comp,
    carga_atual_smeb: smeb,
    carga_externa_declarada: ext,
    turnos_ocupados: turnos,
    tem_janela: temJanela,
    latitude_origem: latRaw === '' ? null : Number(latRaw),
    longitude_origem: lonRaw === '' ? null : Number(lonRaw),
  };

  const valid = montarLoteCandidatosAtena([...candidatosLote, novo]);
  if (!valid.ok) {
    setStatusAtena(valid.erro || 'Revise os dados do candidato.', 'warn');
    return;
  }

  candidatosLote = [...candidatosLote, novo];
  renderizarLoteCandidatos();
  setStatusAtena(`Vínculo "${novo.nome_exibicao_local}" incluído no lote.`, 'info');

  const latEl = document.getElementById('atenaCandLat') as HTMLInputElement | null;
  const lonEl = document.getElementById('atenaCandLon') as HTMLInputElement | null;
  if (latEl) latEl.value = '';
  if (lonEl) lonEl.value = '';
}

async function executarSimulacao(): Promise<void> {
  if (!demandaAtivaId) {
    setStatusAtena('Crie ou selecione uma demanda antes de simular.', 'warn');
    return;
  }
  const loteValid = montarLoteCandidatosAtena(candidatosLote);
  if (!loteValid.ok || !loteValid.candidatos) {
    setStatusAtena(loteValid.erro || 'Revise o lote de candidatos.', 'warn');
    return;
  }

  const btn = document.getElementById('btnAtenaSimular') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Simulando...';
  }
  renderizarResultadoRodada(null);
  try {
    const { data, error } = await getSb().rpc('rpc_atena_simular_compatibilidade_lotacao', {
      p_demanda_id: demandaAtivaId,
      p_candidatos: loteValid.candidatos,
    });
    if (error) {
      setStatusAtena(
        `${traduzirErroAtena(error)} Em caso de dúvida de rede, clique em "Consultar última rodada" antes de reenviar.`,
        error.code === 'PT409' ? 'warn' : 'error',
      );
      if (error.code === 'PT409') await carregarBasesAtena();
      return;
    }

    const rodada = data as RodadaAtenaResponse;
    renderizarResultadoRodada(rodada);
    const dem = obterDemandaAtiva();
    if (dem) {
      dem.status_demanda = 'EM_SIMULACAO';
      dem.ultima_simulacao_id = rodada.simulacao_id;
      demandaSelecionada = dem;
      renderizarDemandas();
    }
    setStatusAtena(
      `Simulação concluída: ${rodada.propostas.length} proposta(s) em rascunho e ${rodada.bloqueados?.length ?? 0} bloqueada(s).`,
      'ok',
    );
  } catch (err: any) {
    setStatusAtena(
      `${traduzirErroAtena(err)} Em caso de dúvida de rede, clique em "Consultar última rodada" antes de reenviar.`,
      'error',
    );
  } finally {
    if (btn) {
      btn.textContent = 'Simular compatibilidade';
      btn.disabled = !demandaAtivaId || candidatosLote.length === 0;
    }
  }
}

async function consultarUltimaRodada(): Promise<void> {
  if (!demandaAtivaId) return;
  const btn = document.getElementById('btnAtenaConsultarRodada') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await getSb().rpc('rpc_atena_simular_compatibilidade_lotacao', {
      p_demanda_id: demandaAtivaId,
    });
    if (error) {
      setStatusAtena(traduzirErroAtena(error), 'error');
      return;
    }
    renderizarResultadoRodada(data as RodadaAtenaResponse);
    setStatusAtena('Última rodada carregada em modo CONSULTA (nenhum registro foi gravado).', 'info');
  } catch (err: any) {
    setStatusAtena(traduzirErroAtena(err), 'error');
  } finally {
    if (btn) btn.disabled = !demandaAtivaId;
  }
}

export function abrirSimuladorLotacaoAtena(): void {
  const dialog = garantirDialogo();
  limparEstadoMemoria();
  setStatusAtena('', 'info');
  const permitido = atualizarBannerPerfil();
  openModal(dialog);
  if (permitido) {
    void carregarBasesAtena();
  }
}
