/**
 * Hub Olympos — Página Modular 7: O Papiro de Cadmo (ETL Mensal de Permutas RN)
 * Orquestrador modular estrito em TypeScript
 */
import { DOCENTES_CEARA_MIRIM } from './docentesCearaMirim';
import { applyInputMasks } from '../../core/inputMasks';
import {
  CadmoAba,
  PapiroState,
  SERVIDORES_ESTADO_RN,
  VINCULOS_TRANSPARENCIA,
  buscarInformacoesServidor,
  executarConsultaServidorCard,
  garantirBancoPermutasInicial,
  limparConsultaServidorCard,
  normalizarBusca,
  obterColecaoServidoresCadmo,
  popularDatalistServidores,
  processarArquivoCsv as processarCsvImpl,
  salvarNovaIntencaoPermuta as salvarIntencaoImpl,
  sincronizarServidoresUnificados,
} from './cruzador';
import {
  PONTOS_GEORREFERENCIADOS,
  abrirModalEdicaoSecretaria,
  alternarColapsoHera,
  alternarColapsoMapa,
  atualizarPermissoesMapa,
  carregarDadosPontoNoModal,
  definirDestinoForm,
  definirOrigemForm,
  excluirSecretariaSelecionada,
  fecharModalEdicaoSecretaria,
  focarLotacaoServidorNoMapa,
  inicializarMapa,
  invalidateCadmoMap,
  obterEscolasDinamicasCadmo,
  obterPontosSecretarias,
  obterTodosPontosMapa,
  popularSelectsFormularioPermuta,
  prepararNovaSecretaria,
  restaurarPadraoSecretarias,
  salvarEdicaoSecretaria,
  sincronizarEstadoBotaoMapa,
  tracarRotaPermuta,
} from './permutasMap';
import {
  alternarModoPainelSuperior,
  carregarStatusDrive,
  configurarAutofillServidor,
  copiarDadosServidorPermuta,
  dispararColetaMensal,
  executarCruzamentoVinculosHera as executarVinculosImpl,
  executarListagemDocentesGeral as executarDocentesImpl,
  executarMatchingHera as executarMatchingImpl,
  executarServidoresEmPermuta as executarVigentesImpl,
  exportarPermutasVigentesCsv,
  filtrarMatchesPorTermo,
  preencherFormComDocente,
  preencherFormComVinculo,
  renderizarPortais,
  resetarPaginacaoCadmo,
} from './permutasTable';

interface BoundEl extends HTMLElement {
  _bound?: boolean;
  _uploadBound?: boolean;
}

const state: PapiroState = {
  isStatusLoaded: false,
  hasInitializedMapaCollapse: false,
  abaAtiva: 'vigentes',
  termoBuscaServidor: '',
  filtroEnteVigente: 'TODOS',
  filtroFluxoVigente: 'TODOS',
  filtroStatusVigente: 'TODOS',
  paginaVigentes: 1,
  paginaDocentes: 1,
  paginaMatches: 1,
  paginaVinculos: 1,
};

let observerCadmo: MutationObserver | null = null;

function executarMatchingHera(): void {
  executarMatchingImpl(state);
}

function executarCruzamentoVinculosHera(): void {
  executarVinculosImpl(state);
}

function executarListagemDocentesGeral(): void {
  executarDocentesImpl(state);
}

function executarServidoresEmPermuta(): void {
  executarVigentesImpl(state);
}

function renderizarAbaAtivaComFiltro(): void {
  if (state.abaAtiva === 'vinculos') {
    executarCruzamentoVinculosHera();
  } else if (state.abaAtiva === 'docentes') {
    executarListagemDocentesGeral();
  } else if (state.abaAtiva === 'vigentes') {
    executarServidoresEmPermuta();
  } else {
    executarMatchingHera();
  }
}

function alternarAbaResultados(aba: CadmoAba): void {
  state.abaAtiva = aba;
  resetarPaginacaoCadmo(state, aba);
  const listas = {
    tabAbaPermutas: 'permutas',
    tabAbaVinculos: 'vinculos',
    tabAbaDocentesGeral: 'docentes',
    tabAbaPermutasVigentes: 'vigentes',
  };
  for (const [id, tipo] of Object.entries(listas)) {
    const botao = document.getElementById(id);
    botao?.classList.toggle('active', tipo === aba);
    botao?.setAttribute('aria-pressed', String(tipo === aba));
  }
  document.getElementById('btnExportarPermutasVigentesTopo')?.classList.toggle('hidden', aba !== 'vigentes');

  renderizarAbaAtivaComFiltro();
}

function limparBuscaServidor(): void {
  state.termoBuscaServidor = '';
  resetarPaginacaoCadmo(state);
  const inBusca = document.getElementById('cadmoBuscaServidorInput') as HTMLInputElement | null;
  const btnLimpar = document.getElementById('btnLimparBuscaServidor');
  if (inBusca) inBusca.value = '';
  if (btnLimpar) {
    btnLimpar.classList.add('hidden');
    btnLimpar.style.display = 'none';
  }
  renderizarAbaAtivaComFiltro();
}

function processarArquivoCsv(textoCsv: string, nomeArquivo: string): void {
  processarCsvImpl(textoCsv, nomeArquivo, () => {
    alternarAbaResultados('vinculos');
    executarCruzamentoVinculosHera();
  });
}

function configurarUploadCsv(): void {
  const btn = document.getElementById('btnCarregarCsvTransparencia') as BoundEl | null;
  const input = document.getElementById('cadmoUploadCsvInput') as (HTMLInputElement & BoundEl) | null;
  if (!btn || !input || btn._uploadBound) return;
  btn._uploadBound = true;

  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = String(evt.target?.result || '');
      processarArquivoCsv(text, file.name);
    };
    reader.onerror = () => {
      window.OlymposApp?.showToast?.('Erro ao ler arquivo CSV.', true);
    };
    reader.readAsText(file, 'utf-8');
    input.value = '';
  });
}

function observarVisibilidadePagina(): void {
  const pageCadmo = document.getElementById('page-papiro-cadmo');
  if (!pageCadmo || observerCadmo) return;

  observerCadmo = new MutationObserver(() => {
    if (!pageCadmo.classList.contains('hidden')) {
      setTimeout(() => invalidateCadmoMap(), 120);
    }
  });

  observerCadmo.observe(pageCadmo, {
    attributes: true,
    attributeFilter: ['class', 'style'],
  });
}

function bindEvents(): void {
  const resultados = document.getElementById('resultadoMatchingHera') as BoundEl | null;
  if (resultados && !resultados._bound) {
    resultados._bound = true;
    resultados.addEventListener('change', (event) => {
      const campo = event.target;
      if (!(campo instanceof HTMLSelectElement)) return;
      const id = campo.id;
      if (id === 'cadmoEnte') definirFiltroEnteVigente(campo.value);
      else if (id === 'cadmoFluxo') definirFiltroFluxoVigente(campo.value);
      else if (id === 'cadmoVigencia') definirFiltroStatusVigente(campo.value);
      else return;
      document.getElementById(id)?.focus({ preventScroll: true });
    });
    resultados.addEventListener('click', (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('#cadmoLimparFiltros')) return;
      limparFiltrosVigentes();
      document.getElementById('cadmoBuscaServidorInput')?.focus();
    });
  }

  const inFilter = document.getElementById('cadmoPortalFilterInput') as (HTMLInputElement & BoundEl) | null;
  if (inFilter && !inFilter._bound) {
    inFilter._bound = true;
    inFilter.addEventListener('input', () => renderizarPortais(inFilter.value));
  }

  const btnTrigger = document.getElementById('cadmoTriggerEtlBtn') as BoundEl | null;
  if (btnTrigger && !btnTrigger._bound) {
    btnTrigger._bound = true;
    btnTrigger.addEventListener('click', () => void dispararColetaMensal());
  }

  const formPermuta = document.getElementById('formPermutaCadmo') as (HTMLFormElement & BoundEl) | null;
  if (formPermuta && !formPermuta._bound) {
    formPermuta._bound = true;
    formPermuta.addEventListener('submit', (e: Event) =>
      salvarIntencaoImpl(e, () => {
        alternarAbaResultados('permutas');
        executarMatchingHera();
      })
    );
  }

  const btnLimpar = document.getElementById('btnLimparFormPermuta') as BoundEl | null;
  if (btnLimpar && !btnLimpar._bound) {
    btnLimpar._bound = true;
    btnLimpar.addEventListener('click', () => formPermuta?.reset());
  }

  const btnRecalcular = document.getElementById('btnRecalcularMatchesHera') as BoundEl | null;
  if (btnRecalcular && !btnRecalcular._bound) {
    btnRecalcular._bound = true;
    btnRecalcular.addEventListener('click', () => {
      if (state.abaAtiva === 'vinculos') executarCruzamentoVinculosHera();
      else executarMatchingHera();
      window.OlymposApp?.showToast?.('Algoritmo de matching da persona Hera recalculado com sucesso!');
    });
  }

  const btnToggleForm = document.getElementById('btnAlternarFormPermuta') as BoundEl | null;
  if (btnToggleForm && !btnToggleForm._bound) {
    btnToggleForm._bound = true;
    btnToggleForm.addEventListener('click', () => {
      const wrapper = document.getElementById('wrapperFormPermuta');
      if (!wrapper) return;
      alternarModoPainelSuperior(wrapper.classList.contains('hidden') ? 'intencao' : 'consulta');
    });
  }

  const btnModoConsulta = document.getElementById('btnModoConsultaServidor') as BoundEl | null;
  if (btnModoConsulta && !btnModoConsulta._bound) {
    btnModoConsulta._bound = true;
    btnModoConsulta.addEventListener('click', () => alternarModoPainelSuperior('consulta'));
  }

  const btnModoIntencao = document.getElementById('btnModoIntencaoPermuta') as BoundEl | null;
  if (btnModoIntencao && !btnModoIntencao._bound) {
    btnModoIntencao._bound = true;
    btnModoIntencao.addEventListener('click', () => alternarModoPainelSuperior('intencao'));
  }

  const formConsultaSrv = document.getElementById('formConsultaServidorCadmo') as BoundEl | null;
  const inConsultaSrv = document.getElementById('consultaServidorInput') as (HTMLInputElement & BoundEl) | null;
  const btnLimparConsultaSrv = document.getElementById('btnLimparConsultaServidor') as BoundEl | null;

  if (formConsultaSrv && !formConsultaSrv._bound) {
    formConsultaSrv._bound = true;
    formConsultaSrv.addEventListener('submit', (e: Event) => {
      e.preventDefault();
      executarConsultaServidorCard(inConsultaSrv ? inConsultaSrv.value : '');
    });
  }

  if (inConsultaSrv && !inConsultaSrv._bound) {
    inConsultaSrv._bound = true;
    inConsultaSrv.addEventListener('input', () => {
      const val = (inConsultaSrv.value || '').trim();
      if (!val) limparConsultaServidorCard();
      else if (val.length >= 2) executarConsultaServidorCard(val);
    });
  }

  if (btnLimparConsultaSrv && !btnLimparConsultaSrv._bound) {
    btnLimparConsultaSrv._bound = true;
    btnLimparConsultaSrv.addEventListener('click', () => limparConsultaServidorCard());
  }

  const tabPermutas = document.getElementById('tabAbaPermutas') as BoundEl | null;
  const tabVinculos = document.getElementById('tabAbaVinculos') as BoundEl | null;
  const tabDocentes = document.getElementById('tabAbaDocentesGeral') as BoundEl | null;
  const tabVigentes = document.getElementById('tabAbaPermutasVigentes') as BoundEl | null;
  if (tabPermutas && !tabPermutas._bound) {
    tabPermutas._bound = true;
    tabPermutas.addEventListener('click', () => alternarAbaResultados('permutas'));
  }
  if (tabVinculos && !tabVinculos._bound) {
    tabVinculos._bound = true;
    tabVinculos.addEventListener('click', () => alternarAbaResultados('vinculos'));
  }
  if (tabDocentes && !tabDocentes._bound) {
    tabDocentes._bound = true;
    tabDocentes.addEventListener('click', () => alternarAbaResultados('docentes'));
  }
  if (tabVigentes && !tabVigentes._bound) {
    tabVigentes._bound = true;
    tabVigentes.addEventListener('click', () => alternarAbaResultados('vigentes'));
  }

  const inBuscaServidor = document.getElementById('cadmoBuscaServidorInput') as (HTMLInputElement & BoundEl) | null;
  const btnLimparBusca = document.getElementById('btnLimparBuscaServidor') as BoundEl | null;
  const btnRemoverFiltro = document.getElementById('btnRemoverFiltroPesquisa') as BoundEl | null;

  if (inBuscaServidor && !inBuscaServidor._bound) {
    inBuscaServidor._bound = true;
    inBuscaServidor.addEventListener('input', (e: Event) => {
      state.termoBuscaServidor = ((e.target as HTMLInputElement).value || '').trim();
      resetarPaginacaoCadmo(state);
      if (btnLimparBusca) {
        btnLimparBusca.classList.toggle('hidden', !state.termoBuscaServidor);
        btnLimparBusca.style.display = state.termoBuscaServidor ? 'block' : 'none';
      }
      renderizarAbaAtivaComFiltro();
    });
  }

  if (btnLimparBusca && !btnLimparBusca._bound) {
    btnLimparBusca._bound = true;
    btnLimparBusca.addEventListener('click', () => limparBuscaServidor());
  }

  if (btnRemoverFiltro && !btnRemoverFiltro._bound) {
    btnRemoverFiltro._bound = true;
    btnRemoverFiltro.addEventListener('click', () => limparBuscaServidor());
  }

  const mapHeader = document.getElementById('cadmoMapCollapsibleHeader') as BoundEl | null;
  if (mapHeader && !mapHeader._bound) {
    mapHeader._bound = true;
    mapHeader.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('#btnGerenciarSecretarias') || target.closest('#btnToggleMapaCadmo'))) return;
      alternarColapsoMapa();
    });
  }

  const btnToggleMapa = document.getElementById('btnToggleMapaCadmo') as BoundEl | null;
  if (btnToggleMapa && !btnToggleMapa._bound) {
    btnToggleMapa._bound = true;
    btnToggleMapa.addEventListener('click', (e: Event) => {
      e.stopPropagation();
      alternarColapsoMapa();
    });
  }

  const heraHeader = document.getElementById('heraCollapsibleHeader') as BoundEl | null;
  if (heraHeader && !heraHeader._bound) {
    heraHeader._bound = true;
    heraHeader.addEventListener('click', () => alternarColapsoHera());
  }

  const btnSimuladorAtena = document.getElementById('btnCadmoAbrirSimuladorAtena') as BoundEl | null;
  if (btnSimuladorAtena && !btnSimuladorAtena._bound) {
    btnSimuladorAtena._bound = true;
    btnSimuladorAtena.addEventListener('click', () => {
      void import('../servidores/lotacaoAtenaBridge')
        .then((mod) => mod.abrirSimuladorLotacaoAtena())
        .catch(() => {
          window.OlymposApp?.showToast?.('Não foi possível abrir o simulador de lotação.', true);
        });
    });
  }

  document.querySelectorAll<BoundEl>('#page-papiro-cadmo [data-cadmo-jump]').forEach((btn) => {
    if (btn._bound) return;
    btn._bound = true;
    btn.addEventListener('click', () => {
      const section = document.getElementById(btn.dataset.cadmoJump || '');
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: 'start' });
    });
  });

  const btnGerenciarSec = document.getElementById('btnGerenciarSecretarias') as BoundEl | null;
  if (btnGerenciarSec && !btnGerenciarSec._bound) {
    btnGerenciarSec._bound = true;
    btnGerenciarSec.addEventListener('click', (e: Event) => {
      e.stopPropagation?.();
      abrirModalEdicaoSecretaria();
    });
  }

  const btnNovaSec = document.getElementById('btnNovaSecretaria') as BoundEl | null;
  if (btnNovaSec && !btnNovaSec._bound) {
    btnNovaSec._bound = true;
    btnNovaSec.addEventListener('click', () => prepararNovaSecretaria());
  }

  const btnExcluirSec = document.getElementById('btnExcluirSecretaria') as BoundEl | null;
  if (btnExcluirSec && !btnExcluirSec._bound) {
    btnExcluirSec._bound = true;
    btnExcluirSec.addEventListener('click', () => void excluirSecretariaSelecionada());
  }

  const selectPontoModal = document.getElementById('editSecSelectPonto') as (HTMLSelectElement & BoundEl) | null;
  if (selectPontoModal && !selectPontoModal._bound) {
    selectPontoModal._bound = true;
    selectPontoModal.addEventListener('change', function (this: HTMLSelectElement) {
      carregarDadosPontoNoModal(this.value);
    });
  }

  const btnFecharModalSec = document.getElementById('closeModalEdicaoSecretariaBtn') as BoundEl | null;
  if (btnFecharModalSec && !btnFecharModalSec._bound) {
    btnFecharModalSec._bound = true;
    btnFecharModalSec.addEventListener('click', () => fecharModalEdicaoSecretaria());
  }

  const btnCancelarModalSec = document.getElementById('btnCancelarEdicaoSecretaria') as BoundEl | null;
  if (btnCancelarModalSec && !btnCancelarModalSec._bound) {
    btnCancelarModalSec._bound = true;
    btnCancelarModalSec.addEventListener('click', () => fecharModalEdicaoSecretaria());
  }

  const btnRestaurarPadraoSec = document.getElementById('btnRestaurarPadraoSecretarias') as BoundEl | null;
  if (btnRestaurarPadraoSec && !btnRestaurarPadraoSec._bound) {
    btnRestaurarPadraoSec._bound = true;
    btnRestaurarPadraoSec.addEventListener('click', () => restaurarPadraoSecretarias());
  }

  const formEdicaoSec = document.getElementById('formEdicaoSecretaria') as (HTMLFormElement & BoundEl) | null;
  if (formEdicaoSec && !formEdicaoSec._bound) {
    formEdicaoSec._bound = true;
    formEdicaoSec.addEventListener('submit', (e: Event) => salvarEdicaoSecretaria(e));
  }

  const btnSyncServidores = document.getElementById('btnSincronizarCadmoServidores') as BoundEl | null;
  if (btnSyncServidores && !btnSyncServidores._bound) {
    btnSyncServidores._bound = true;
    btnSyncServidores.addEventListener('click', () => {
      sincronizarServidoresUnificados(true);
    });
  }

  const btnExportPermutasTopo = document.getElementById('btnExportarPermutasVigentesTopo') as BoundEl | null;
  if (btnExportPermutasTopo && !btnExportPermutasTopo._bound) {
    btnExportPermutasTopo._bound = true;
    btnExportPermutasTopo.addEventListener('click', () => {
      exportarPermutasVigentesCsv();
    });
  }

  window.addEventListener('resize', () => invalidateCadmoMap());
}

function init(): void {
  bindEvents();
  renderizarPortais('');
  if (!state.isStatusLoaded) {
    carregarStatusDrive(state);
  }
  garantirBancoPermutasInicial();
  popularDatalistServidores();
  configurarAutofillServidor();
  configurarUploadCsv();
  popularSelectsFormularioPermuta();
  inicializarMapa();
  alternarAbaResultados('vigentes');
  observarVisibilidadePagina();
  alternarColapsoHera(true);
  if (!state.hasInitializedMapaCollapse) {
    state.hasInitializedMapaCollapse = true;
    alternarColapsoMapa(true);
  } else {
    sincronizarEstadoBotaoMapa();
  }
  atualizarPermissoesMapa();
  sincronizarServidoresUnificados(false);
  void applyInputMasks(document.getElementById('page-papiro-cadmo') || document);
  obterColecaoServidoresCadmo();
}

function definirFiltroEnteVigente(val: string): void {
  state.filtroEnteVigente = val;
  state.paginaVigentes = 1;
  executarServidoresEmPermuta();
}

function definirFiltroFluxoVigente(val: string): void {
  state.filtroFluxoVigente = val;
  state.paginaVigentes = 1;
  executarServidoresEmPermuta();
}

function definirFiltroStatusVigente(val: string): void {
  state.filtroStatusVigente = val;
  state.paginaVigentes = 1;
  executarServidoresEmPermuta();
}

function limparFiltrosVigentes(): void {
  state.filtroEnteVigente = 'TODOS';
  state.filtroFluxoVigente = 'TODOS';
  state.filtroStatusVigente = 'TODOS';
  state.termoBuscaServidor = '';
  state.paginaVigentes = 1;
  const inBusca = document.getElementById('cadmoBuscaServidorInput') as HTMLInputElement | null;
  const btnLimpar = document.getElementById('btnLimparBuscaServidor');
  if (inBusca) inBusca.value = '';
  if (btnLimpar) {
    btnLimpar.classList.add('hidden');
    btnLimpar.style.display = 'none';
  }
  executarServidoresEmPermuta();
}

export const papiroCadmoController = {
  init,
  definirOrigemForm,
  definirDestinoForm,
  executarMatchingHera,
  renderizarCardsPermutas: executarMatchingHera,
  executarCruzamentoVinculosHera,
  tracarRotaPermuta,
  preencherFormComVinculo,
  processarArquivoCsv,
  alternarColapsoHera,
  alternarColapsoMapa,
  atualizarPermissoesMapa,
  prepararNovaSecretaria,
  excluirSecretariaSelecionada,
  obterEscolasDinamicasCadmo,
  obterTodosPontosMapa,
  popularSelectsFormularioPermuta,
  obterPontosSecretarias,
  abrirModalEdicaoSecretaria,
  fecharModalEdicaoSecretaria,
  salvarEdicaoSecretaria,
  restaurarPadraoSecretarias,
  PONTOS_GEORREFERENCIADOS,
  sincronizarServidores: sincronizarServidoresUnificados,
  obterTodosServidores: obterColecaoServidoresCadmo,
  obterDocentesCearaMirim: () => DOCENTES_CEARA_MIRIM,
  obterVinculosTransparencia: () => VINCULOS_TRANSPARENCIA,
  preencherFormComDocente,
  executarListagemDocentesGeral,
  executarServidoresEmPermuta,
  exportarPermutasVigentesCsv,
  copiarDadosServidorPermuta,
  definirFiltroEnteVigente,
  definirFiltroFluxoVigente,
  definirFiltroStatusVigente,
  limparFiltrosVigentes,
  alternarAbaResultados,
  limparBuscaServidor,
  filtrarMatchesPorTermo,
  normalizarBusca,
  alternarModoPainelSuperior,
  buscarInformacoesServidor,
  consultarServidorPorNomeOuMatricula: buscarInformacoesServidor,
  executarConsultaServidorCard,
  limparConsultaServidorCard,
  focarLotacaoServidorNoMapa,
  SERVIDORES_ESTADO_RN,
  DOCENTES_CEARA_MIRIM,
};

if (typeof window !== 'undefined') {
  window.OlymposViews = window.OlymposViews || {};
  window.OlymposViews.papiroCadmo = papiroCadmoController;
  window.SERVIDORES_ESTADO_RN = window.SERVIDORES_ESTADO_RN || SERVIDORES_ESTADO_RN;
}
if (typeof globalThis !== 'undefined') {
  const g = globalThis as Record<string, unknown>;
  g.SERVIDORES_ESTADO_RN = g.SERVIDORES_ESTADO_RN || SERVIDORES_ESTADO_RN;
}
