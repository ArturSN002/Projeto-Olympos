import '../styles/ds/00-tokens.css';
import './portal.css';
import './estudante.css';
import { initAccessibleFormValidation } from '../core/formValidationA11y';
import { runViewTransition } from '../core/viewTransition';
import { getPortalIconSvg, hydratePortalIcons, type PortalIconName } from './portalIcons';
import {
  escapeHtmlPortal,
  formatarCpf,
  formatarTamanhoBytes,
  validarCpfModulo11,
  validarPeriodoEstagioPortal,
} from './cpfUtils';
import {
  chamarTransporteAuth,
  chamarTransportePublico,
  comprimirArquivoPortal,
  EVENTO_SESSAO_CAMPO_ENCERRADA,
  obterSessaoCampoLocal,
  salvarSessaoCampoLocal,
  type SessaoCampoArmazenada,
} from './portalApi';
import {
  atualizarMarcadoresMapaParadasPortal,
  centralizarParadaNoMapaPortal,
  definirModoCapturaMapaPortal,
  inicializarMapaParadasPortal,
  invalidarMapaParadasPortal,
  recentralizarMapaParadasPortal,
} from './paradasCartoMap';
import {
  construirPayloadQrCarteira,
  obterVariantePorCodigo,
  OFFLINE_CARTEIRA_STORAGE_KEY,
  renderizarHtmlCarteiraDigital,
  type CarteiraDigitalDTO,
  type CarteiraOfflineSnapshot,
} from '../shared/transporte/carteiraEngine';
import {
  normalizarConsultaCartorio,
  validarQrContraSnapshotOffline,
  type RegistroSnapshotFiscal,
  type VereditoFiscal,
} from '../shared/transporte/cartorioFiscalEngine';
import {
  agruparParadasPorRota,
  filtrarAvisosMuralVigentes,
  filtrarRotasCatalogo,
  OFFLINE_ROTAS_MURAL_KEY,
  ordenarAvisosMural,
  rotuloOrigemCalendarioAviso,
  sanitizarTextoMural,
  type AvisoMuralDTO,
  type ParadaCatalogoDTO,
  type RotaCatalogoDTO,
} from '../shared/transporte/muralRotasEngine';
import { validarCoordenadasParada } from '../shared/transporte/types';
import { validarSubscriptionWebPushVapid } from '../shared/transporte/comunicacaoTemplatesEngine';

if (typeof window !== 'undefined' && import.meta.env.VITE_CARTO_API_KEY) {
  window.__OLYMPOS_CARTO_API_KEY__ = String(import.meta.env.VITE_CARTO_API_KEY).trim();
}

type PortalTab =
  | 'inicio'
  | 'consulta'
  | 'inscricao'
  | 'resgate'
  | 'conta'
  | 'carteira'
  | 'cartorio'
  | 'fiscal'
  | 'rotas-mural'
  | 'ajustes';

type PortalTheme = 'light' | 'dark';
type RotasMuralSubView = 'tudo' | 'rotas' | 'mural';
type MuralCategoriaFiltro = 'TODOS' | 'OFICIAIS' | 'ALTERACAO_ROTA' | 'COMUNITARIO';

interface SnapshotCatalogoMural {
  atualizadoEm: string;
  rotas: RotaCatalogoDTO[];
  paradas: ParadaCatalogoDTO[];
  avisos: AvisoMuralDTO[];
}

export const FISCAL_SNAPSHOT_STORAGE_KEY = 'olympos_transp_fiscal_snapshot_v1';
export const FISCAL_QUEUE_STORAGE_KEY = 'olympos_transp_fiscal_fila_v1';
const OFFLINE_TTL_MS = 24 * 60 * 60 * 1000;
const OFFLINE_APARELHO_KEY = 'olympos_transporte_aparelho';
const NOTIF_LIDAS_STORAGE_PREFIX = 'olympos_transp_notif_lidas_v1:';
const enviosAnexosPendentes = new Map<string, string>();

function obterEnvioAnexo(escopo: string, tipo: string, anexo: string | null, hash: string): { chave: string; id: string } {
  const chave = 'olympos_transporte_envio:' + JSON.stringify([escopo, tipo, anexo, hash]);
  let salvo: string | null | undefined = enviosAnexosPendentes.get(chave);
  try {
    salvo ||= sessionStorage.getItem(chave);
  } catch {
    // O envio ainda pode ser retomado nesta página.
  }
  const id = salvo && /^[a-f0-9-]{36}$/.test(salvo) ? salvo : crypto.randomUUID();
  enviosAnexosPendentes.set(chave, id);
  try { sessionStorage.setItem(chave, id); } catch { /* armazenamento indisponível */ }
  return { chave, id };
}

function concluirEnvioAnexo(chave: string): void {
  enviosAnexosPendentes.delete(chave);
  try { sessionStorage.removeItem(chave); } catch { /* armazenamento indisponível */ }
}

function chaveOfflinePrivada(
  base: string,
  papel: SessaoCampoArmazenada['conta']['papel'],
  sessao = obterSessaoCampoLocal(),
): string | null {
  if (sessao?.conta.papel !== papel || !sessao.conta.id) return null;
  try {
    let aparelho = localStorage.getItem(OFFLINE_APARELHO_KEY);
    if (!aparelho) {
      aparelho = crypto.randomUUID();
      localStorage.setItem(OFFLINE_APARELHO_KEY, aparelho);
    }
    return `${base}:v2:${aparelho}:${sessao.conta.id}`;
  } catch {
    return null;
  }
}

function limparSnapshotPrivado(base: string, papel: SessaoCampoArmazenada['conta']['papel'], sessao = obterSessaoCampoLocal()): void {
  const chave = chaveOfflinePrivada(base, papel, sessao);
  if (chave) {
    try { localStorage.removeItem(chave); } catch { /* armazenamento indisponível */ }
  }
}

function lerSnapshotPrivado<T>(chave: string | null, semestreAtual?: string): T | null {
  if (!chave) return null;
  try {
    const raw = localStorage.getItem(chave);
    if (!raw) return null;
    const registro = JSON.parse(raw) as { validoAte?: number; semestre?: string; dados: T };
    if (!registro.validoAte || registro.validoAte <= Date.now() || !registro.semestre ||
        (semestreAtual && registro.semestre !== semestreAtual)) {
      localStorage.removeItem(chave);
      return null;
    }
    return registro.dados;
  } catch {
    return null;
  }
}

function salvarSnapshotPrivado<T>(chave: string | null, semestre: string, dados: T): void {
  if (!chave || !semestre) return;
  const expiraEm = Date.parse(obterSessaoCampoLocal()?.expiraEm || '');
  if (!Number.isFinite(expiraEm)) return;
  const validoAte = Math.min(expiraEm, Date.now() + OFFLINE_TTL_MS);
  try {
    localStorage.setItem(chave, JSON.stringify({ validoAte, semestre, dados }));
  } catch {
    /* cota excedida ou armazenamento bloqueado */
  }
}

interface SnapshotFiscalArmazenado {
  semestre: { id?: string; codigo: string; label?: string } | null;
  geradoEm: string;
  registros: RegistroSnapshotFiscal[];
}

interface ItemFilaInspecaoFiscal {
  client_event_id: string;
  codigo_lido: string;
  id_aluno_informado: string | null;
  semestre_codigo: string | null;
  resultado: VereditoFiscal;
  modo_leitura: 'ONLINE' | 'OFFLINE_SYNC';
  inspecionado_em: string;
  nome_abreviado?: string;
}
type TipoDocPortal =
  | 'FOTO_3X4'
  | 'IDENTIDADE'
  | 'COMPROVANTE_RESIDENCIA'
  | 'DECLARACAO_VINCULO'
  | 'AUTORIZACAO_MENOR'
  | 'DECLARACAO_ESTAGIO';

interface SlotUploadEstado {
  tipoDocumento: TipoDocPortal;
  anexoId: string;
  tentativaId: string;
  nomeArquivo: string;
  tamanhoBytes: number;
  versao: number;
}

interface RotaPublica {
  id: string;
  codigo: string;
  nome: string;
}

interface ParadaPublica {
  id: string;
  nome: string;
  bairro: string | null;
  rota_id: string | null;
}

interface AnexoAtualResgate {
  id: string;
  tipoDocumento: TipoDocPortal;
  versao: number;
  nomeArquivo: string;
  statusUpload: string;
}

const DOC_LABELS: Record<TipoDocPortal, { titulo: string; aceita: string }> = {
  FOTO_3X4: { titulo: 'Foto 3x4 do Estudante', aceita: 'image/jpeg,image/png,image/webp' },
  IDENTIDADE: { titulo: 'Documento de Identidade (RG/CNH)', aceita: 'image/jpeg,image/png,image/webp,application/pdf' },
  COMPROVANTE_RESIDENCIA: { titulo: 'Comprovante de Residência', aceita: 'image/jpeg,image/png,image/webp,application/pdf' },
  DECLARACAO_VINCULO: { titulo: 'Declaração de Vínculo Acadêmico', aceita: 'image/jpeg,image/png,image/webp,application/pdf' },
  AUTORIZACAO_MENOR: { titulo: 'Autorização de Responsável (Menor 18)', aceita: 'image/jpeg,image/png,image/webp,application/pdf' },
  DECLARACAO_ESTAGIO: { titulo: 'Declaração / Termo de Estágio', aceita: 'image/jpeg,image/png,image/webp,application/pdf' },
};

const portalState = {
  tab: 'inicio' as PortalTab,
  step: 1,
  semestreAtual: null as { id: string; codigo: string; label: string } | null,
  rotas: [] as RotaPublica[],
  paradas: [] as ParadaPublica[],
  uploadsInscricao: new Map<TipoDocPortal, SlotUploadEstado>(),
  enviosInscricao: new Map<TipoDocPortal, symbol>(),
  resgateAnexosAtuais: [] as AnexoAtualResgate[],
  resgateSubstituicoes: new Map<string, { novoAnexoId: string; substituirAnexoId: string | null; nomeArquivo: string; versao: number }>(),
  sessao: obterSessaoCampoLocal(true),
  resumoConta: null as Record<string, unknown> | null,
  swWaiting: null as ServiceWorker | null,
  swStatus: 'navigator' in globalThis && 'serviceWorker' in navigator ? 'Ativo' : 'Indisponível neste contexto',
  temaAtual: 'light' as PortalTheme,
  notificacoes: [] as Array<Record<string, unknown>>,
  notificacoesCarregadas: false,
  notificacoesCarregando: false,
  rotasMuralSubView: 'tudo' as RotasMuralSubView,
  muralCategoriaFiltro: 'TODOS' as MuralCategoriaFiltro,
  rotaMapaSelecionadaId: '',
  paradaMapaSelecionadaId: '',
  catalogoOrigemRotulo: '',
  mapaCartoPronto: false,
  mapaCartoStatusMsg: '',
  fiscalPickMode: false,
  ultimoCliqueMapa: null as { lat: number; lng: number } | null,
  fiscalCameraStream: null as MediaStream | null,
  fiscalScanTimer: 0 as number,
};

let temporizadorSessao: number | undefined;
let toastTimer: number | undefined;
let portalBooted = false;
let portalLoginReturnTab: PortalTab | null = null;
let wakeLockSentinel: { release: () => Promise<void>; addEventListener?: (type: string, cb: () => void) => void } | null =
  null;

async function sincronizarWakeLockPortal(tab: PortalTab): Promise<void> {
  const precisaWakeLock = (tab === 'carteira' || tab === 'fiscal') && document.visibilityState === 'visible';
  if (!precisaWakeLock) {
    if (wakeLockSentinel) {
      const sentinel = wakeLockSentinel;
      wakeLockSentinel = null;
      await sentinel.release().catch(() => undefined);
    }
    return;
  }

  if (wakeLockSentinel) return;
  const wlApi = (navigator as Navigator & {
    wakeLock?: { request?: (type: 'screen') => Promise<typeof wakeLockSentinel> };
  }).wakeLock;
  if (!wlApi || typeof wlApi.request !== 'function') return;

  try {
    const sentinel = await wlApi.request('screen');
    if (portalState.tab !== 'carteira' && portalState.tab !== 'fiscal') {
      await sentinel?.release?.().catch(() => undefined);
      return;
    }
    if (document.visibilityState !== 'visible') {
      await sentinel?.release?.().catch(() => undefined);
      return;
    }
    wakeLockSentinel = sentinel;
    sentinel?.addEventListener?.('release', () => {
      if (wakeLockSentinel === sentinel) {
        wakeLockSentinel = null;
      }
    });
  } catch {
    // Permissões ou modo economia podem recusar Wake Lock silenciosamente
  }
}

function construirUrlValidacaoPublica(codigo: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?validar=${encodeURIComponent(String(codigo || '').trim())}`;
}

function renderBotaoCompartilharValidacao(codigo: string): string {
  const limpo = String(codigo || '').trim();
  if (!limpo) return '';
  const suportaShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const rotulo = suportaShare ? 'Compartilhar link de validação' : 'Copiar link de validação';
  return `<button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-share-validar="${escapeHtmlPortal(limpo)}">${getPortalIconSvg('share')}${rotulo}</button>`;
}

function renderBotaoModoEmbarque(): string {
  return '<button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-carteira-qr-spotlight="toggle" aria-pressed="false">Destacar QR para embarque</button>';
}

function renderAcoesCarteiraCard(codigo: string): string {
  const btnShare = renderBotaoCompartilharValidacao(codigo);
  return `<div class="carteira-boarding-actions">${renderBotaoModoEmbarque()}${btnShare}</div>`;
}

async function compartilharLinkValidacaoPublica(codigo: string): Promise<void> {
  const url = construirUrlValidacaoPublica(codigo);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Validação de Carteirinha — Transporte SMEB',
        text: 'Confira a autenticidade desta carteirinha estudantil no Cartório Digital da SMEB Ceará-Mirim.',
        url,
      });
      return;
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
    }
  }

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      showToast('Link público de validação copiado!');
      return;
    }
  } catch {
    // fallback abaixo
  }
  showToast('Não foi possível copiar o link neste navegador.', true);
}

function encerrarSessaoLocal(): void {
  const sessao = portalState.sessao;
  if (!sessao) return;
  window.clearTimeout(temporizadorSessao);
  fecharDialogSeguro($('portalParadaDialog') as HTMLDialogElement | null);
  fecharDialogSeguro($('portalConfirmarRemoverParadaDialog') as HTMLDialogElement | null);
  desativarModoCapturaMapa();
  limparSnapshotPrivado(OFFLINE_CARTEIRA_STORAGE_KEY, 'ESTUDANTE', sessao);
  limparSnapshotPrivado(FISCAL_SNAPSHOT_STORAGE_KEY, 'FISCAL', sessao);
  try {
    localStorage.removeItem(`${NOTIF_LIDAS_STORAGE_PREFIX}${sessao.conta.id}`);
  } catch {
    // ignore
  }
  salvarSessaoCampoLocal(null);
  portalState.sessao = null;
  portalState.resumoConta = null;
  portalState.notificacoes = [];
  portalState.notificacoesCarregadas = false;
  portalState.notificacoesCarregando = false;
  portalState.uploadsInscricao.clear();
  portalState.enviosInscricao.clear();
  enviosAnexosPendentes.clear();
  try {
    for (const chave of Object.keys(sessionStorage)) {
      if (chave.startsWith('olympos_transporte_envio:')) sessionStorage.removeItem(chave);
    }
  } catch { /* armazenamento indisponível */ }
  for (const id of ['inscProtocoloBox', 'inscSlotsContainer', 'carteiraDigitalBox', 'fiscalResultadoBox']) {
    $(id)?.replaceChildren();
  }
  $('inscProtocoloBox')?.classList.add('hidden');
  $('resgateConfirmarWrap')?.classList.add('hidden');
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    '#viewInscricao input, #viewInscricao select, #resgateObsInput',
  ).forEach((campo) => {
    if (campo instanceof HTMLSelectElement) campo.selectedIndex = 0;
    else if (campo instanceof HTMLInputElement && campo.type === 'checkbox') campo.checked = campo.defaultChecked;
    else campo.value = '';
  });
  for (const id of ['inscRenovacaoAuthBox', 'inscBairro23hBox', 'inscCidBox', 'inscEstagioBox']) {
    $(id)?.classList.add('hidden');
  }
  $('inscStep1Feedback')?.replaceChildren();
  $('inscStep2Feedback')?.replaceChildren();
  $('carteiraStatusModo')?.replaceChildren();
  atualizarAcoesCarteira(false, false);
  irParaEtapa(1, false);
  atualizarPainelConta();
  atualizarPainelFiscal();
  renderizarQuickStartPortal();
  renderizarPaginaInicial();
  renderizarPainelAjustes();
  renderizarPopoverNotificacoes();
  pararCameraFiscal();
}

function agendarExpiracaoSessao(): void {
  window.clearTimeout(temporizadorSessao);
  if (!portalState.sessao) return;
  const prazo = Date.parse(portalState.sessao.expiraEm) - Date.now();
  if (!(prazo > 0)) {
    encerrarSessaoLocal();
    showToast('Sessão expirada. Entre novamente para continuar.', true);
    return;
  }
  temporizadorSessao = window.setTimeout(agendarExpiracaoSessao, Math.min(prazo, 2_147_483_647));
}

const HERO_CONTEXT: Record<PortalTab, { eyebrow: string; destaque: string; sub: string }> = {
  inicio: {
    eyebrow: 'PORTAL HERMES • TRANSPORTE SMEB',
    destaque: 'Transporte escolar e universitário',
    sub: 'Consulte rotas ativas, solicite inscrição ou renovação semestral e acompanhe sua carteirinha digital.',
  },
  consulta: {
    eyebrow: 'Área do estudante',
    destaque: 'Inscrição & Protocolo',
    sub: 'Acompanhe o andamento da solicitação de transporte.',
  },
  inscricao: {
    eyebrow: 'Inscrições · Transporte estudantil',
    destaque: 'Vaga & Renovação',
    sub: 'Preencha as quatro etapas e confira os documentos antes de enviar.',
  },
  resgate: {
    eyebrow: 'Inscrições · Documentos',
    destaque: 'Substituir anexos',
    sub: 'Atualize os documentos pendentes sem refazer a inscrição.',
  },
  conta: {
    eyebrow: 'Acesso pessoal · Transporte',
    destaque: 'Minha conta',
    sub: 'Gerencie seu acesso e suas notificações.',
  },
  carteira: {
    eyebrow: 'Transporte estudantil · Embarque',
    destaque: 'Minha carteirinha',
    sub: 'Abra a carteirinha com internet antes da viagem para atualizar a cópia offline.',
  },
  cartorio: {
    eyebrow: 'Consulta pública · Transporte',
    destaque: 'Cartório digital',
    sub: 'Confira a validade de um documento de transporte emitido pela SMEB.',
  },
  fiscal: {
    eyebrow: 'Equipe de transporte · SMEB',
    destaque: 'Fiscalização de embarque',
    sub: 'Valide o código do estudante e sincronize as vistorias quando houver conexão.',
  },
  'rotas-mural': {
    eyebrow: 'Transporte estudantil · Ceará-Mirim',
    destaque: 'Rotas e mural',
    sub: 'Consulte os itinerários, os pontos de embarque e os avisos da secretaria.',
  },
  ajustes: {
    eyebrow: 'Preferências · Portal do Estudante',
    destaque: 'Ajustes',
    sub: 'Personalize o tema, confira a conexão e gerencie os dados armazenados neste aparelho.',
  },
};

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

function informarNoFormulario(id: string, mensagem: string, estado: 'info' | 'erro' | 'sucesso' = 'info'): void {
  const aviso = $(id);
  if (!aviso) return;
  aviso.dataset.estado = estado;
  aviso.textContent = mensagem;
}

function showToast(msg: string, isError = false): void {
  const el = $('portalToast');
  if (!el) return;
  window.clearTimeout(toastTimer);
  el.innerHTML = `${getPortalIconSvg(isError ? 'alertTriangle' : 'check')}<span>${escapeHtmlPortal(msg)}</span>`;
  el.classList.remove('hidden', 'badge-err', 'badge-ok');
  el.classList.add(isError ? 'badge-err' : 'badge-ok');
  toastTimer = window.setTimeout(() => {
    el.classList.add('hidden');
  }, isError ? 7500 : 5500);
}

function iniciaisPessoa(nome: string): string {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'CM';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

const GRUPO_POR_TAB: Partial<Record<PortalTab, 'estudante' | 'inscricoes'>> = {
  consulta: 'estudante',
  conta: 'estudante',
  carteira: 'estudante',
  inscricao: 'inscricoes',
  resgate: 'inscricoes',
};

function renderCardCredencialInicio(): string {
  const sess = portalState.sessao;
  if (!sess) {
    return `
      <aside class="portal-home-credential-card" aria-label="Acesso à credencial digital">
        <div class="portal-credential-banner portal-credential-banner-neutral">
          <div>
            <span class="portal-credential-eyebrow">Embarque · QR Code</span>
            <strong class="portal-credential-title">Carteirinha digital</strong>
          </div>
          <span class="portal-credential-sigla" aria-hidden="true">${getPortalIconSvg('idCard')}</span>
        </div>
        <div class="portal-credential-body">
          <p class="portal-muted">Entre e abra a carteirinha com internet para salvar uma cópia neste aparelho. Depois, apresente o QR Code mesmo sem conexão.</p>
          <div class="portal-credential-actions">
            <button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-open-login-modal="ESTUDANTE">${getPortalIconSvg('lock')}Entrar como estudante</button>
            <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="cartorio">${getPortalIconSvg('shieldCheck')}Validar documento</button>
          </div>
        </div>
      </aside>
    `;
  }

  if (sess.conta.papel === 'FISCAL') {
    const snapFiscal = lerSnapshotFiscalOffline();
    const filaCount = lerFilaInspecoesFiscais().length;
    const qtdSnap = snapFiscal?.registros?.length ?? 0;
    return `
      <aside class="portal-home-credential-card" aria-label="Resumo da operação fiscal">
        <div class="portal-credential-banner" style="background: #203887; color: #FFFFFF;">
          <div>
            <span class="portal-credential-eyebrow">OPERAÇÃO DE CAMPO • FISCAL SMEB</span>
            <strong class="portal-credential-title">Fiscalização QR</strong>
          </div>
          <span class="portal-credential-sigla" aria-hidden="true">FS</span>
        </div>
        <div class="portal-credential-body">
          <div class="portal-credential-person">
            <span class="portal-avatar-circle" aria-hidden="true">${escapeHtmlPortal(iniciaisPessoa(sess.conta.nomeExibicao))}</span>
            <div class="portal-credential-person-meta">
              <strong>${escapeHtmlPortal(sess.conta.nomeExibicao)}</strong>
              <span class="portal-muted">${qtdSnap > 0 ? `${qtdSnap} carteirinha(s) offline` : 'Base offline pendente'} • ${filaCount} na fila</span>
            </div>
          </div>
          <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm portal-btn-full" data-portal-goto="fiscal">${getPortalIconSvg('qrCode')}Abrir Fiscalização QR</button>
        </div>
      </aside>
    `;
  }

  const snap = lerSnapshotCarteiraOffline();
  const c = snap?.carteira;
  const resumo = portalState.resumoConta;
  const turnos = c?.turnos?.length
    ? c.turnos
    : Array.isArray(resumo?.turnos)
      ? (resumo.turnos as string[])
      : [];
  const variante = obterVariantePorCodigo(
    c?.carteiraVarianteTurno || (resumo?.carteiraVarianteTurno ? String(resumo.carteiraVarianteTurno) : undefined),
    turnos,
  );
  const nome = c?.nomeCompleto || sess.conta.nomeExibicao;
  const rotaNome = c?.rotaNome || (resumo?.rotaNome ? String(resumo.rotaNome) : 'Rota a consultar');
  const turnoResumo = turnos.length ? turnos.join(' / ') : 'Semestre vigente';
  const validade = c?.carteiraValidaAte
    ? `Validade · ${escapeHtmlPortal(String(c.carteiraValidaAte).slice(0, 10).split('-').reverse().join('/'))}`
    : resumo?.statusValidacao
      ? `Situação: ${textoSituacao(resumo.statusValidacao)}`
      : 'Consulte a disponibilidade na área da carteirinha.';
  const fotoSafe = c?.fotoDataUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(c.fotoDataUrl) ? c.fotoDataUrl : '';

  return `
    <aside class="portal-home-credential-card" aria-label="Resumo da carteirinha">
      <div class="portal-credential-banner" style="background: ${c ? escapeHtmlPortal(variante.corBannerHex) : "var(--hub-card)"}; color: ${c ? escapeHtmlPortal(variante.corTextoBannerHex) : "var(--text-primary)"};">
        <div>
          <span class="portal-credential-eyebrow">Carteirinha digital</span>
          <strong class="portal-credential-title">${c ? escapeHtmlPortal(variante.tituloCartao) : "Credencial de embarque"}</strong>
        </div>
        <span class="portal-credential-sigla" aria-hidden="true">${c ? escapeHtmlPortal(variante.sigla) : getPortalIconSvg("idCard")}</span>
      </div>
      <div class="portal-credential-body">
        <div class="portal-credential-person">
          ${
            fotoSafe
              ? `<img src="${escapeHtmlPortal(fotoSafe)}" alt="Foto de ${escapeHtmlPortal(nome)}" class="portal-credential-photo" />`
              : `<span class="portal-avatar-circle portal-credential-avatar" aria-hidden="true">${escapeHtmlPortal(iniciaisPessoa(nome))}</span>`
          }
          <div class="portal-credential-person-meta">
            <strong>${escapeHtmlPortal(nome)}</strong>
            <span class="portal-muted">${escapeHtmlPortal(rotaNome)} • ${escapeHtmlPortal(turnoResumo)}</span>
            <span class="portal-credential-validity">${validade}</span>
          </div>
        </div>
        <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm portal-btn-full" data-portal-goto="carteira">${getPortalIconSvg('qrCode')}Abrir carteirinha</button>
      </div>
    </aside>
  `;
}

function renderizarPaginaInicial(): void {
  const host = $('viewInicio');
  if (!host) return;
  const semestre = portalState.semestreAtual?.label;
  const rotas = portalState.rotas.length;
  const fiscal = portalState.sessao?.conta.papel === 'FISCAL';
  const atalhos = (itens: Array<[PortalTab, PortalIconName, string]>) =>
    itens.map(([aba, icone, titulo]) => `
      <button type="button" class="portal-home-link-btn" data-portal-goto="${aba}">
        <span class="portal-home-link-label">${getPortalIconSvg(icone)}<span>${titulo}</span></span>
        <span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span>
      </button>`).join('');

  host.innerHTML = `
    <div class="portal-home-hero">
      <div class="portal-home-hero-main">
        <div class="student-kicker">Portal do Estudante · Ceará-Mirim</div>
        <h1 class="portal-home-title" tabindex="-1">${fiscal ? 'Painel de fiscalização' : 'Transporte escolar e universitário'}</h1>
        <p class="portal-home-subtitle">${fiscal
          ? 'Consulte a base de embarque, valide carteirinhas e acompanhe as rotas.'
          : 'Solicite sua vaga, acompanhe a inscrição e consulte os pontos de embarque.'}</p>
        <div class="portal-home-cta-row">
          ${fiscal
            ? `<button type="button" class="btn-portal btn-portal-primary" data-portal-goto="fiscal">${getPortalIconSvg('qrCode')}Fiscalizar embarque</button>`
            : `<button type="button" class="btn-portal btn-portal-primary" data-portal-goto="inscricao">${getPortalIconSvg('filePlus')}Inscrição ou renovação</button>`}
          <button type="button" class="btn-portal btn-portal-secondary" data-portal-goto="rotas-mural">${getPortalIconSvg('route')}Rotas e mural</button>
        </div>
        <div class="student-context" role="status">
          ${semestre ? `<span>${getPortalIconSvg('calendar')}Semestre ${escapeHtmlPortal(semestre)}</span>` : ''}
          <span>${getPortalIconSvg('mapPin')}${rotas ? `${rotas} ${rotas === 1 ? 'rota publicada' : 'rotas publicadas'}` : 'Consulte o catálogo de rotas'}</span>
        </div>
      </div>
      ${renderCardCredencialInicio()}
    </div>

    <div class="portal-home-grid">
      <article class="portal-card portal-home-card">
        <h3>${getPortalIconSvg('user')}Área do estudante</h3>
        <div class="portal-home-card-actions">${atalhos([
          ['consulta', 'search', 'Consultar inscrição'],
          ['carteira', 'idCard', 'Minha carteirinha'],
          ['conta', 'user', 'Minha conta'],
        ])}</div>
      </article>
      <article class="portal-card portal-home-card">
        <h3>${getPortalIconSvg('fileCheck')}Inscrições e documentos</h3>
        <div class="portal-home-card-actions">${atalhos([
          ['inscricao', 'filePlus', 'Inscrição e renovação'],
          ['resgate', 'upload', 'Substituir anexos'],
          ['cartorio', 'shieldCheck', 'Validar documento'],
        ])}</div>
      </article>
      <article class="portal-card portal-home-card">
        <h3>${getPortalIconSvg('route')}Serviços do transporte</h3>
        <div class="portal-home-card-actions">${atalhos([
          ['rotas-mural', 'mapPin', 'Rotas e mural'],
          ['fiscal', 'qrCode', 'Fiscalização QR'],
          ['ajustes', 'settings', 'Ajustes'],
        ])}</div>
      </article>
    </div>
  `;
}

function renderizarMenuAcessoHeader(): void {
  const btn = $('portalAccessBtn');
  const initialsEl = $('portalAccessInitials');
  const nameEl = $('portalAccessName');
  const roleEl = $('portalAccessRole');
  const menu = $('portalAccessMenu');
  const sess = portalState.sessao;

  if (btn) {
    btn.classList.toggle('is-authenticated', Boolean(sess));
    btn.setAttribute('aria-label', sess ? `Perfil de ${sess.conta.nomeExibicao}` : 'Acessar como Estudante ou Servidor');
  }
  if (initialsEl) initialsEl.textContent = sess ? iniciaisPessoa(sess.conta.nomeExibicao) : '↪';
  if (nameEl) nameEl.textContent = sess ? sess.conta.nomeExibicao : 'Entrar';
  if (roleEl) {
    roleEl.textContent = sess
      ? sess.conta.papel === 'FISCAL'
        ? 'Servidor / Fiscal'
        : 'Estudante'
      : 'Estudante / Servidor';
  }
  if (!menu) return;

  if (!sess) {
    menu.innerHTML = `
      <div class="portal-profile-menu-head">
        <span class="portal-user-avatar-dot" aria-hidden="true">VS</span>
        <div class="portal-profile-menu-meta">
          <strong>Acesso ao Portal</strong>
          <span class="portal-muted">Escolha seu perfil para entrar</span>
        </div>
      </div>
      <div class="portal-profile-menu-list">
        <button type="button" id="btnAccessEstudante" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-access="ESTUDANTE">
          ${getPortalIconSvg('user')}
          <span>Estudante</span>
        </button>
        <button type="button" id="btnAccessServidor" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-access="FISCAL">
          ${getPortalIconSvg('briefcase')}
          <span>Servidor</span>
        </button>
      </div>
    `;
    return;
  }

  const rotaSub = portalState.resumoConta?.rotaNome
    ? ` • ${String(portalState.resumoConta.rotaNome)}`
    : '';
  const papelLabel = sess.conta.papel === 'FISCAL' ? 'Servidor / Fiscal' : 'Estudante';

  menu.innerHTML = `
    <div class="portal-profile-menu-head">
      <span class="portal-user-avatar-dot is-auth" aria-hidden="true">${escapeHtmlPortal(iniciaisPessoa(sess.conta.nomeExibicao))}</span>
      <div class="portal-profile-menu-meta">
        <strong>${escapeHtmlPortal(sess.conta.nomeExibicao)}</strong>
        <span class="portal-muted">${escapeHtmlPortal(`${papelLabel}${rotaSub}`)}</span>
      </div>
    </div>
    <div class="portal-profile-menu-list">
      <button type="button" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-goto="conta">
        ${getPortalIconSvg('user')}
        <span>Área do Estudante</span>
      </button>
      ${
        sess.conta.papel === 'FISCAL'
          ? `<button type="button" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-goto="fiscal">${getPortalIconSvg('qrCode')}<span>Fiscalização QR</span></button>`
          : `<button type="button" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-goto="carteira">${getPortalIconSvg('idCard')}<span>Minha Carteirinha</span></button>`
      }
      <button type="button" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-goto="ajustes">
        ${getPortalIconSvg('settings')}
        <span>Ajustes e Status</span>
      </button>
    </div>
    <div class="portal-profile-menu-divider"></div>
    <button type="button" id="btnHeaderAccessLogout" class="portal-nav-link portal-dropdown-item portal-dropdown-danger" role="menuitem" data-portal-logout="true">
      ${getPortalIconSvg('logOut')}
      <span>Sair da conta</span>
    </button>
  `;
}

function aprimorarDropdownsNav(): void {
  const itens: Array<{ id: string; icon: PortalIconName; titulo: string; desc: string }> = [
    { id: 'tabConsulta', icon: 'search', titulo: 'Consultar inscrição', desc: 'Acompanhe protocolo e pendências' },
    { id: 'tabConta', icon: 'user', titulo: 'Área do Estudante', desc: 'Dados cadastrais, avisos e histórico' },
    { id: 'tabCarteira', icon: 'qrCode', titulo: 'Minha carteirinha', desc: 'Credencial digital com QR Code' },
    { id: 'tabInscricao', icon: 'filePlus', titulo: 'Inscrição e renovação', desc: 'Cadastro semestral de novas vagas' },
    { id: 'tabResgate', icon: 'upload', titulo: 'Substituir anexos', desc: 'Reenviar comprovantes pendentes' },
  ];
  for (const item of itens) {
    const el = $(item.id);
    if (!el || el.classList.contains('portal-dropdown-item-rich')) continue;
    el.classList.add('portal-dropdown-item-rich');
    el.innerHTML = `
      <span class="portal-dropdown-item-icon" aria-hidden="true">${getPortalIconSvg(item.icon)}</span>
      <span class="portal-dropdown-item-copy">
        <span class="portal-dropdown-item-title">${escapeHtmlPortal(item.titulo)}</span>
        <span class="portal-dropdown-item-desc">${escapeHtmlPortal(item.desc)}</span>
      </span>
    `;
  }
  $('menuDropdownEstudante')?.classList.add('portal-dropdown-menu-rich');
  $('menuDropdownInscricoes')?.classList.add('portal-dropdown-menu-rich');
}

function chaveNotifLidasConta(): string | null {
  const contaId = portalState.sessao?.conta?.id;
  return contaId ? `${NOTIF_LIDAS_STORAGE_PREFIX}${contaId}` : null;
}

function obterIdsNotifLidas(): Set<string> {
  const chave = chaveNotifLidasConta();
  if (!chave) return new Set();
  try {
    const raw = localStorage.getItem(chave);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function idNotificacaoPortal(n: Record<string, unknown>, idx: number): string {
  return String(n.id || `${n.criado_em || ''}:${n.titulo || idx}`);
}

function marcarNotificacoesComoLidas(): void {
  const chave = chaveNotifLidasConta();
  if (!chave || !portalState.notificacoes.length) return;
  const ids = portalState.notificacoes.map((n, idx) => idNotificacaoPortal(n, idx));
  try {
    localStorage.setItem(chave, JSON.stringify(ids));
  } catch {
    // ignore
  }
  renderizarPopoverNotificacoes();
}

function montarPopoverNotificacoesHeader(): void {
  const controls = document.querySelector<HTMLElement>('.portal-header-controls');
  if (!controls || $('portalNotifDropdown')) return;

  const wrapper = document.createElement('div');
  wrapper.id = 'portalNotifDropdown';
  wrapper.className = 'portal-nav-dropdown portal-notif-dropdown';
  wrapper.innerHTML = `
    <button type="button" id="portalNotifBtn" class="portal-icon-capsule-btn portal-notif-btn" aria-label="Notificações" aria-haspopup="true" aria-expanded="false" aria-controls="portalNotifPopover">
      ${getPortalIconSvg('bell')}
      <span id="portalNotifDot" class="portal-notif-dot hidden" aria-hidden="true"></span>
    </button>
    <div id="portalNotifPopover" class="portal-dropdown-menu portal-dropdown-menu-right portal-notif-popover" role="region" aria-label="Notificações"></div>
  `;
  const accessDropdown = $('portalAccessDropdown');
  if (accessDropdown) {
    controls.insertBefore(wrapper, accessDropdown);
  } else {
    controls.prepend(wrapper);
  }
  renderizarPopoverNotificacoes();
}

function renderizarPopoverNotificacoes(): void {
  const pop = $('portalNotifPopover');
  const dot = $('portalNotifDot');
  const sess = portalState.sessao;
  if (!pop) return;

  if (!sess) {
    dot?.classList.add('hidden');
    pop.innerHTML = `
      <div class="portal-notif-head">
        <strong>Notificações</strong>
        <span class="portal-badge badge-info">Visitante</span>
      </div>
      <div class="portal-notif-empty">
        <p class="portal-muted">Entre na Área do Estudante para acompanhar pareceres, comunicados e alertas da sua rota.</p>
        <button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-open-login-modal="ESTUDANTE">${getPortalIconSvg('lock')}Entrar na conta</button>
      </div>
    `;
    return;
  }

  if (sess.conta.papel === 'FISCAL') {
    const filaCount = lerFilaInspecoesFiscais().length;
    dot?.classList.toggle('hidden', filaCount === 0);
    pop.innerHTML = `
      <div class="portal-notif-head">
        <strong>Notificações</strong>
        <span class="portal-badge ${filaCount > 0 ? 'badge-warn' : 'badge-ok'}">${filaCount > 0 ? `${filaCount} pendente(s)` : 'Em dia'}</span>
      </div>
      <div class="portal-notif-empty">
        <p class="portal-muted">${filaCount > 0 ? `Há ${filaCount} vistoria(s) offline aguardando sincronização no módulo Fiscalização QR.` : 'Nenhuma pendência de sincronização fiscal neste aparelho.'}</p>
        <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="fiscal">${getPortalIconSvg('qrCode')}Abrir Fiscalização QR</button>
      </div>
    `;
    return;
  }

  const lidas = obterIdsNotifLidas();
  const lista = portalState.notificacoes.slice(0, 5);
  const naoLidas = portalState.notificacoes.filter((n, idx) => !lidas.has(idNotificacaoPortal(n, idx))).length;
  dot?.classList.toggle('hidden', naoLidas === 0);

  const badgeTxt = portalState.notificacoesCarregando
    ? 'Buscando…'
    : naoLidas > 0
      ? `${naoLidas} ${naoLidas === 1 ? 'nova' : 'novas'}`
      : 'Em dia';

  const bodyHtml = portalState.notificacoesCarregando
    ? '<div class="portal-notif-empty"><p class="portal-muted">Buscando comunicados…</p></div>'
    : lista.length === 0
      ? '<div class="portal-notif-empty"><p class="portal-muted">Nenhum comunicado recente para sua inscrição.</p></div>'
      : `<div class="portal-notif-items">${lista
          .map((n, idx) => {
            const unread = !lidas.has(idNotificacaoPortal(n, idx));
            const data = new Date(String(n.criado_em || ''));
            const dataTxt = Number.isFinite(data.getTime()) ? formatoDataHoraPortal.format(data) : '';
            return `
              <div class="portal-notif-item${unread ? ' is-unread' : ''}">
                <span class="portal-notif-item-dot" aria-hidden="true"></span>
                <div class="portal-notif-item-copy">
                  <div class="portal-notif-item-top">
                    <strong>${escapeHtmlPortal(String(n.titulo || 'Comunicado SMEB'))}</strong>
                    ${dataTxt ? `<span class="portal-muted">${escapeHtmlPortal(dataTxt)}</span>` : ''}
                  </div>
                  <p class="portal-muted">${escapeHtmlPortal(String(n.mensagem || ''))}</p>
                </div>
              </div>
            `;
          })
          .join('')}</div>`;

  pop.innerHTML = `
    <div class="portal-notif-head">
      <strong>Notificações</strong>
      <span class="portal-badge ${naoLidas > 0 ? 'badge-info' : 'badge-ok'}">${escapeHtmlPortal(badgeTxt)}</span>
    </div>
    ${bodyHtml}
    <div class="portal-notif-footer">
      ${naoLidas > 0 ? '<button type="button" id="btnPortalNotifMarcarLidas" class="portal-notif-footer-btn">Marcar todas como lidas</button>' : ''}
      <button type="button" class="portal-notif-footer-btn" data-portal-goto="conta">Ver na Área do Estudante</button>
    </div>
  `;
}

function abrirAcessoPorPerfil(papel: 'ESTUDANTE' | 'FISCAL'): void {
  fecharTodosDropdowns();
  fecharMobileSidebar(false);
  if (portalState.sessao) {
    alternarAba('conta');
    return;
  }
  abrirModalLogin(papel, { returnTab: 'conta' });
}

function renderizarMobileSidebar(): void {
  const sidebar = $('portalMobileSidebar');
  if (!sidebar) return;
  const sess = portalState.sessao;
  const activeTab = portalState.tab;
  const groupOpen = GRUPO_POR_TAB[activeTab] || null;
  const isActive = (t: PortalTab) => (activeTab === t ? ' active' : '');
  const ariaCurrent = (t: PortalTab) => (activeTab === t ? ' aria-current="page"' : '');

  sidebar.innerHTML = `
    <div class="portal-drawer-header">
      <div class="portal-drawer-brand">
        <span class="portal-brand-badge portal-brand-badge-sm" aria-hidden="true">${getPortalIconSvg('hermes')}</span>
        <span id="portalMobileDrawerTitle" class="portal-drawer-title">Portal do Transporte</span>
      </div>
      <button type="button" id="btnFecharPortalSidebar" class="portal-drawer-close-btn" aria-label="Fechar menu">
        ${getPortalIconSvg('close')}
      </button>
    </div>

    <nav class="portal-mobile-nav-inner" aria-label="Navegação lateral do Portal do Transporte">
      <button type="button" class="portal-nav-link${isActive('inicio')}" data-portal-tab="inicio"${ariaCurrent('inicio')}>
        ${getPortalIconSvg('home')}<span>Início</span>
      </button>

      <div class="portal-nav-dropdown portal-mobile-dropdown${groupOpen === 'estudante' ? ' open active' : ''}" id="portalMobileDropdownEstudante">
        <button type="button" class="portal-nav-link portal-nav-dropdown-trigger" aria-expanded="${groupOpen === 'estudante' ? 'true' : 'false'}" aria-controls="portalMobileMenuEstudante">
          <span>Estudante</span>
          <span class="portal-dropdown-caret" aria-hidden="true">${getPortalIconSvg('chevronDown')}</span>
        </button>
        <div id="portalMobileMenuEstudante" class="portal-dropdown-menu portal-mobile-dropdown-menu"${groupOpen === 'estudante' ? '' : ' hidden'} aria-label="Opções de Estudante">
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('consulta')}" data-portal-tab="consulta"${ariaCurrent('consulta')}>${getPortalIconSvg('search')}<span>Consultar inscrição</span></button>
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('conta')}" data-portal-tab="conta"${ariaCurrent('conta')}>${getPortalIconSvg('user')}<span>Área do Estudante</span></button>
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('carteira')}" data-portal-tab="carteira"${ariaCurrent('carteira')}>${getPortalIconSvg('idCard')}<span>Minha carteirinha</span></button>
        </div>
      </div>

      <div class="portal-nav-dropdown portal-mobile-dropdown${groupOpen === 'inscricoes' ? ' open active' : ''}" id="portalMobileDropdownInscricoes">
        <button type="button" class="portal-nav-link portal-nav-dropdown-trigger" aria-expanded="${groupOpen === 'inscricoes' ? 'true' : 'false'}" aria-controls="portalMobileMenuInscricoes">
          <span>Inscrições</span>
          <span class="portal-dropdown-caret" aria-hidden="true">${getPortalIconSvg('chevronDown')}</span>
        </button>
        <div id="portalMobileMenuInscricoes" class="portal-dropdown-menu portal-mobile-dropdown-menu"${groupOpen === 'inscricoes' ? '' : ' hidden'} aria-label="Opções de Inscrições">
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('inscricao')}" data-portal-tab="inscricao"${ariaCurrent('inscricao')}>${getPortalIconSvg('filePlus')}<span>Inscrição e renovação</span></button>
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('resgate')}" data-portal-tab="resgate"${ariaCurrent('resgate')}>${getPortalIconSvg('upload')}<span>Substituir anexos</span></button>
        </div>
      </div>

      <button type="button" class="portal-nav-link${isActive('cartorio')}" data-portal-tab="cartorio"${ariaCurrent('cartorio')}>
        ${getPortalIconSvg('shieldCheck')}<span>Cartório Digital</span>
      </button>
      <button type="button" class="portal-nav-link${isActive('fiscal')}" data-portal-tab="fiscal"${ariaCurrent('fiscal')}>
        ${getPortalIconSvg('qrCode')}<span>Fiscalização QR</span>
      </button>
      <button type="button" class="portal-nav-link${isActive('rotas-mural')}" data-portal-tab="rotas-mural"${ariaCurrent('rotas-mural')}>
        ${getPortalIconSvg('route')}<span>Rotas e mural</span>
      </button>
      <button type="button" class="portal-nav-link${isActive('ajustes')}" data-portal-tab="ajustes"${ariaCurrent('ajustes')}>
        ${getPortalIconSvg('settings')}<span>Ajustes</span>
      </button>
    </nav>

    <div class="portal-drawer-access-section">
      <span class="portal-drawer-section-title">Acesso ao Portal</span>
      ${
        sess
          ? `
        <div class="portal-drawer-user-summary">
          <strong>${escapeHtmlPortal(sess.conta.nomeExibicao)}</strong>
          <small class="portal-muted">${sess.conta.papel === 'FISCAL' ? 'Servidor / Fiscal' : 'Estudante'}</small>
        </div>
        <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="conta">${getPortalIconSvg('user')}Minha Área</button>
        <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-logout="true">${getPortalIconSvg('logOut')}Sair da Conta</button>
      `
          : `
        <button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-access="ESTUDANTE">${getPortalIconSvg('user')}Entrar como Estudante</button>
        <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-access="FISCAL">${getPortalIconSvg('briefcase')}Entrar como Servidor</button>
      `
      }
      <button type="button" id="btnMobileResetCache" class="portal-drawer-reset-btn">
        ${getPortalIconSvg('refresh')}
        <span class="portal-drawer-reset-copy">
          <strong>Limpar rotas e avisos salvos</strong>
          <span class="portal-muted">Preserva sua carteirinha e as vistorias.</span>
        </span>
      </button>
    </div>
  `;
}

function obterItensMenuDropdown(dd: HTMLElement): HTMLElement[] {
  const menu = dd.querySelector<HTMLElement>('.portal-dropdown-menu');
  if (!menu) return [];
  return Array.from(
    menu.querySelectorAll<HTMLElement>('button:not([disabled]):not([hidden]), a[href]:not([hidden])'),
  ).filter((el) => !el.closest('[hidden]'));
}

function definirEstadoDropdown(
  dd: HTMLElement,
  abrir: boolean,
  opts?: { devolverFoco?: boolean; focarItem?: 'primeiro' | 'ultimo' },
): void {
  const trigger = dd.querySelector<HTMLElement>('.portal-nav-dropdown-trigger, .portal-user-capsule-btn, #portalNotifBtn');
  const menu = dd.querySelector<HTMLElement>('.portal-dropdown-menu');
  const tinhaFoco = dd.contains(document.activeElement);
  dd.classList.toggle('open', abrir);
  trigger?.setAttribute('aria-expanded', abrir ? 'true' : 'false');
  if (menu) menu.hidden = !abrir;
  if (abrir && opts?.focarItem) {
    const itens = obterItensMenuDropdown(dd);
    const alvo = opts.focarItem === 'ultimo' ? itens[itens.length - 1] : itens[0];
    alvo?.focus();
  }
  if (!abrir && opts?.devolverFoco && tinhaFoco && trigger && getComputedStyle(trigger).display !== 'none') {
    trigger.focus();
  }
}

function fecharTodosDropdowns(exceto?: HTMLElement | null, devolverFoco = false): void {
  document.querySelectorAll<HTMLElement>('.portal-header .portal-nav-dropdown.open').forEach((dd) => {
    if (exceto && dd === exceto) return;
    definirEstadoDropdown(dd, false, { devolverFoco });
  });
}

function abrirMobileSidebar(): void {
  const sidebar = $('portalMobileSidebar');
  const toggleBtn = $('portalMobileMenuBtn');
  if (!sidebar) return;
  fecharTodosDropdowns();
  renderizarMobileSidebar();
  document.body.classList.add('portal-drawer-open');
  sidebar.setAttribute('aria-hidden', 'false');
  sidebar.removeAttribute('inert');
  toggleBtn?.setAttribute('aria-expanded', 'true');
  ($('btnFecharPortalSidebar') || sidebar.querySelector<HTMLElement>('button, [href]'))?.focus();
}

function fecharMobileSidebar(devolverFoco = true): void {
  const sidebar = $('portalMobileSidebar');
  const toggleBtn = $('portalMobileMenuBtn');
  if (!document.body.classList.contains('portal-drawer-open')) return;
  document.body.classList.remove('portal-drawer-open');
  sidebar?.setAttribute('aria-hidden', 'true');
  sidebar?.setAttribute('inert', '');
  toggleBtn?.setAttribute('aria-expanded', 'false');
  if (devolverFoco && toggleBtn && getComputedStyle(toggleBtn).display !== 'none') {
    toggleBtn.focus();
  }
}

function renderizarPainelAjustes(): void {
  const host = $('viewAjustes');
  if (!host) return;
  const tema = portalState.temaAtual;
  const temCarteira = Boolean(lerSnapshotCarteiraOffline());
  const filaFiscal = lerFilaInspecoesFiscais().length;
  const semLabel = portalState.semestreAtual
    ? portalState.semestreAtual.label
    : listasIndisponiveis ? 'Consulta indisponível' : 'Sem semestre aberto';
  const online = navigator.onLine !== false;
  const sess = portalState.sessao;

  host.innerHTML = `
    <div class="portal-ajustes-grid">
      <div class="portal-subbox portal-stack">
        <div>
          <h3 class="portal-etapa-titulo">Aparência</h3>
          <p class="portal-muted">Escolha o tema visual mais confortável para leitura diurna ou noturna.</p>
        </div>
        <div class="portal-theme-bar" role="group" aria-label="Tema visual do portal">
          <button type="button" class="theme-btn${tema === 'light' ? ' active' : ''}" data-theme-choice="light" aria-pressed="${tema === 'light' ? 'true' : 'false'}">${getPortalIconSvg('sun')}<span>Claro</span></button>
          <button type="button" class="theme-btn${tema === 'dark' ? ' active' : ''}" data-theme-choice="dark" aria-pressed="${tema === 'dark' ? 'true' : 'false'}">${getPortalIconSvg('moon')}<span>Escuro</span></button>
        </div>
        <div class="portal-stack" aria-labelledby="portalAjustesA11yTitulo">
          <strong id="portalAjustesA11yTitulo">Acessibilidade</strong>
          <p class="portal-muted">Aumente a definição das bordas e o contraste de texto quando precisar de reforço visual.</p>
          <button type="button" class="btn-portal btn-portal-secondary" id="portalContraste" aria-pressed="${document.documentElement.dataset.contrast === 'high'}">Reforçar limites e contraste</button>
        </div>
      </div>

      <div class="portal-subbox portal-stack">
        <div>
          <h3 class="portal-etapa-titulo">Conexão e armazenamento</h3>
          <p class="portal-muted">Confira os dados disponíveis neste aparelho.</p>
        </div>
        <dl class="portal-status-list">
          <div class="portal-status-item">
            <dt>Conectividade</dt>
            <dd><span id="portalAjustesStatusRede" class="portal-badge ${online ? 'badge-ok' : 'badge-warn'}">${getPortalIconSvg(online ? 'wifi' : 'wifiOff')}<span>${online ? 'Online' : 'Modo Offline'}</span></span></dd>
          </div>
          <div class="portal-status-item">
            <dt>Semestre</dt>
            <dd>${escapeHtmlPortal(semLabel)}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Catálogo</dt>
            <dd>${portalState.rotas.length} ${portalState.rotas.length === 1 ? 'linha' : 'linhas'} e ${portalState.paradas.length} ${portalState.paradas.length === 1 ? 'parada' : 'paradas'}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Aplicativo</dt>
            <dd>${escapeHtmlPortal(portalState.swStatus)}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Sessão</dt>
            <dd>${sess ? escapeHtmlPortal(`${sess.conta.nomeExibicao} (${sess.conta.papel === 'FISCAL' ? 'Servidor' : 'Estudante'})`) : 'Modo visitante'}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Acesso offline</dt>
            <dd>Carteirinha: ${temCarteira ? 'Salva' : 'Não salva'} • Vistorias pendentes: ${filaFiscal}</dd>
          </div>
        </dl>
        <div class="portal-inline-actions">
          <button type="button" id="btnAjustesRecarregarListas" class="btn-portal btn-portal-secondary btn-portal-sm">${getPortalIconSvg('refresh')}Atualizar status e listas</button>
          <button type="button" id="btnAjustesLimparCache" class="btn-portal btn-portal-ghost btn-portal-sm">${getPortalIconSvg('trash')}Limpar rotas e avisos salvos</button>
        </div>
        <p class="portal-muted">A limpeza remove somente as rotas e os avisos salvos neste aparelho. Não encerra sua sessão e preserva a carteirinha offline (a cópia da carteirinha pode ser removida na própria página Carteirinha) e as vistorias pendentes.</p>
      </div>
    </div>
  `;
}

function atualizarStatusSistemaAjustes(): void {
  if (portalState.tab === 'ajustes') {
    renderizarPainelAjustes();
    return;
  }
  const badge = $('portalAjustesStatusRede');
  if (badge) {
    const online = navigator.onLine !== false;
    badge.className = `portal-badge ${online ? 'badge-ok' : 'badge-warn'}`;
    badge.innerHTML = `${getPortalIconSvg(online ? 'wifi' : 'wifiOff')}<span>${online ? 'Online' : 'Modo Offline'}</span>`;
  }
}
function renderizarQuickStartPortal(): void {
  const mount = $('portalQuickStart');
  if (!mount) return;
  const temDossie = Boolean($('consultaResultadoBox')?.querySelector('#consultaIdAluno'));
  if (temDossie || portalState.sessao) {
    mount.classList.add('hidden');
    mount.replaceChildren();
    return;
  }
  mount.classList.remove('hidden');
  mount.innerHTML = `
    <p class="portal-muted">Entre com sua conta de estudante pelo menu <strong>Entrar</strong> para acompanhar pareceres, protocolo e documentos enviados.</p>
  `;
}

function atualizarHeroPorAba(tab: PortalTab): void {
  const heroEl = $('portalHero');
  if (heroEl) {
    heroEl.classList.toggle('hidden', tab === 'inicio');
  }
  const cfg = HERO_CONTEXT[tab] || HERO_CONTEXT.inicio;
  const ey = $('portalHeroEyebrow');
  const title = $('portalHeroAccent');
  const sub = $('portalHeroSub');
  if (ey) ey.textContent = cfg.eyebrow;
  if (title) title.textContent = cfg.destaque;
  if (sub) sub.textContent = cfg.sub;
}

function atualizarBadgeConectividade(): void {
  atualizarStatusSistemaAjustes();
}

function bindSpotlightCards(): void {
  // Efeito spotlight desativado pelo Design System V2 (sem listener pointermove).
}

function sincronizarMetasTemaPortal(): void {
  const high = document.documentElement.dataset.contrast === 'high';
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const metaColorScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (metaColorScheme) {
    metaColorScheme.content = high || dark ? 'dark' : 'light';
  }
  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content = high ? '#000000' : dark ? '#14171F' : '#F2F4F7';
  }
}

function aplicarTema(tema: PortalTheme | string): void {
  const temaNormalizado: PortalTheme = tema === 'dark' ? 'dark' : 'light';
  portalState.temaAtual = temaNormalizado;
  const raiz = document.documentElement;
  // O texto e o fundo precisam assumir as cores do novo tema no mesmo quadro.
  raiz.classList.add('portal-trocando-tema');
  raiz.setAttribute('data-theme', temaNormalizado);
  sincronizarMetasTemaPortal();
  document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]').forEach((btn) => {
    const active = btn.dataset.themeChoice === temaNormalizado;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  void raiz.offsetWidth;
  raiz.classList.remove('portal-trocando-tema');
  try {
    localStorage.setItem('olympos_transporte_theme', temaNormalizado);
  } catch {
    // ignore
  }
}

function alternarAba(tab: PortalTab, registrar = true): void {
  fecharTodosDropdowns();
  fecharMobileSidebar(false);
  if (tab === 'conta' && !portalState.sessao) {
    abrirModalLogin('ESTUDANTE', { returnTab: 'conta' });
    return;
  }
  if (tab !== 'fiscal') {
    pararCameraFiscal();
  }
  const mapaViews: Record<PortalTab, string> = {
    inicio: 'viewInicio',
    consulta: 'viewConsulta',
    inscricao: 'viewInscricao',
    resgate: 'viewResgate',
    conta: 'viewConta',
    carteira: 'viewCarteira',
    cartorio: 'viewCartorio',
    fiscal: 'viewFiscal',
    'rotas-mural': 'viewRotasMural',
    ajustes: 'viewAjustes',
  };
  const sameTab = portalState.tab === tab && !$(mapaViews[tab])?.classList.contains('hidden');
  if (!sameTab) {
    window.clearTimeout(toastTimer);
    $('portalToast')?.classList.add('hidden');
    if (registrar && location.hash !== '#' + tab) history.pushState(null, '', '#' + tab);
  }
  portalState.tab = tab;
  const visitante = !portalState.sessao;
  const consulta = $('btnConsultarCpf');
  if (consulta) consulta.textContent = visitante ? 'Entrar para consultar inscrição' : 'Consultar situação';
  const resgate = $('btnResgateCarregar');
  if (resgate) resgate.textContent = visitante ? 'Entrar para ver meus anexos' : 'Ver meus anexos';
  atualizarEstadoInicialResgate();

  const headingTarget =
    portalBooted && !sameTab
      ? tab === 'inicio'
        ? document.querySelector<HTMLElement>('.portal-home-title')
        : $('portalHeroTitle')
      : null;

  void runViewTransition(
    () => {
      if (portalState.tab !== tab) return;
      (Object.keys(mapaViews) as PortalTab[]).forEach((k) => {
        const sec = $(mapaViews[k]);
        if (sec) sec.classList.toggle('hidden', k !== tab);
      });
      document.querySelectorAll<HTMLButtonElement>('[data-portal-tab]').forEach((btn) => {
        const active = btn.dataset.portalTab === tab;
        btn.classList.toggle('active', active);
        if (active) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
      });
      const activeGroup = GRUPO_POR_TAB[tab];
      $('portalDropdownEstudante')?.classList.toggle('active', activeGroup === 'estudante');
      $('portalDropdownInscricoes')?.classList.toggle('active', activeGroup === 'inscricoes');
      atualizarHeroPorAba(tab);
      if (tab === 'inicio') {
        renderizarPaginaInicial();
      } else if (tab === 'ajustes') {
        renderizarPainelAjustes();
      } else if (tab === 'rotas-mural') {
        invalidarMapaParadasPortal();
      }
      if (portalBooted && !sameTab) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    {
      skip: sameTab || !portalBooted,
      focusTarget: () =>
        (tab === 'inicio'
          ? document.querySelector<HTMLElement>('#viewInicio h1, #viewInicio h2')
          : $('portalHeroTitle')) ||
        $('portalMain') ||
        headingTarget,
      focusOnlyIfLost: true,
    }
  );

  void sincronizarWakeLockPortal(tab);
  if (tab === 'carteira') {
    void carregarCarteiraDigital(false);
  }
  if (tab === 'fiscal') {
    atualizarPainelFiscal();
  }
  if (tab === 'rotas-mural') {
    void carregarCatalogoRotasEMural(false);
  }
}

function irParaEtapa(step: number, moverFoco = true): void {
  portalState.step = step;
  for (let i = 1; i <= 4; i++) {
    const pane = $(`inscStep${i}`);
    if (pane) pane.classList.toggle('hidden', i !== step);
  }
  document.querySelectorAll<HTMLElement>('[data-step-indicator]').forEach((el) => {
    const num = Number(el.dataset.stepIndicator);
    const isActive = num === step;
    const isDone = num < step;
    el.classList.toggle('active', isActive);
    el.dataset.stepState = isDone ? 'done' : isActive ? 'active' : 'pending';
    if (isActive) {
      el.setAttribute('aria-current', 'step');
    } else {
      el.removeAttribute('aria-current');
    }
  });
  if (step === 4) {
    renderizarSlotsInscricao();
  }
  if (moverFoco && portalState.tab === 'inscricao') {
    $(`inscStep${step}`)?.querySelector<HTMLElement>('.portal-etapa-titulo')?.focus();
  }
}

function textoSituacao(valor: unknown): string {
  const codigo = String(valor ?? '').trim();
  const termos: Record<string, string> = { EM_ANALISE: 'Em análise', PENDENCIA: 'Pendência', VALIDACAO: 'Validação', CONCLUIDO: 'Concluído' };
  return escapeHtmlPortal(termos[codigo] || (codigo ? codigo.charAt(0).toUpperCase() + codigo.slice(1).replace(/_/g, ' ').toLowerCase() : 'Sem informação'));
}

function badgeClassStatus(status: string): string {
  const s = String(status || '').toUpperCase();
  if (s === 'ATIVO' || s === 'APROVADO' || s === 'APROVADO_MANUAL' || s === 'GERADO') return 'badge-ok';
  if (s === 'REJEITADO' || s === 'SUSPENSO' || s === 'CANCELADO' || s === 'ERRO' || s === 'ALERTA_FRAUDE') return 'badge-err';
  return 'badge-warn';
}

function bindMascaraCpf(inputId: string): void {
  const input = $(inputId) as HTMLInputElement | null;
  if (!input) return;
  input.addEventListener('input', () => {
    input.value = formatarCpf(input.value);
  });
}

let listasIndisponiveis = false;

function atualizarPontosInscricao(preferencia?: string): void {
  const rota = ($('inscRotaId') as HTMLSelectElement | null)?.value;
  const sel = $('inscParadaRef') as HTMLSelectElement | null;
  if (!sel) return;
  const atual = preferencia ?? sel.value;
  const pontos = portalState.paradas.filter(p => rota && p.rota_id === rota);
  sel.disabled = !pontos.length;
  sel.replaceChildren(new Option(!rota ? 'Selecione a rota primeiro' : pontos.length ? 'Sem preferência' : 'Sem pontos disponíveis', ''));
  for (const ponto of pontos) sel.add(new Option(ponto.nome + (ponto.bairro ? ' — ' + ponto.bairro : ''), ponto.id));
  if (pontos.some(p => p.id === atual)) sel.value = atual;
}

async function carregarListasPublicas(): Promise<boolean> {
  const rotaAnterior = ($('inscRotaId') as HTMLSelectElement | null)?.value;
  const badge = $('inscSemestreBadge');
  try {
    const res = await chamarTransportePublico('getListsInscricao', {});
    if (!Array.isArray(res.rotas) || !Array.isArray(res.paradas) || !('semestreAtual' in res)) throw new Error('Listas incompletas');
    portalState.semestreAtual = res.semestreAtual || null;
    portalState.rotas = Array.isArray(res.rotas) ? res.rotas : [];
    portalState.paradas = Array.isArray(res.paradas) ? res.paradas : [];

    if (badge) {
      badge.textContent = portalState.semestreAtual
        ? `Semestre ${portalState.semestreAtual.label}`
        : 'Nenhum semestre ativo no momento.';
    }
    const headerPill = $('portalHeaderSemestrePill');
    if (headerPill && portalState.semestreAtual?.label) {
      headerPill.textContent = `SEMESTRE ${portalState.semestreAtual.label}`;
    }

    const selRota = $('inscRotaId') as HTMLSelectElement | null;
    if (selRota) {
      selRota.innerHTML = '<option value="">Selecione uma rota...</option>' +
        portalState.rotas
          .map((r) => `<option value="${escapeHtmlPortal(r.id)}">${escapeHtmlPortal(r.nome)} (${escapeHtmlPortal(r.codigo)})</option>`)
          .join('');
    }
    if (selRota && rotaAnterior && portalState.rotas.some(r => r.id === rotaAnterior)) selRota.value = rotaAnterior;
    atualizarPontosInscricao();
    if (portalState.tab === 'inicio') {
      renderizarPaginaInicial();
    }
    listasIndisponiveis = false;
    atualizarStatusSistemaAjustes();
    return true;
  } catch {
    listasIndisponiveis = true;
    if (badge) badge.textContent = 'Não foi possível atualizar as listas. Tente novamente em Ajustes.';
    atualizarStatusSistemaAjustes();
    return false;
  }
}

function tiposObrigatoriosEtapa4(): TipoDocPortal[] {
  const lista: TipoDocPortal[] = ['FOTO_3X4', 'IDENTIDADE', 'COMPROVANTE_RESIDENCIA', 'DECLARACAO_VINCULO'];
  if (($('inscMenorIdade') as HTMLInputElement | null)?.checked) lista.push('AUTORIZACAO_MENOR');
  if (($('inscEstagioAtivo') as HTMLInputElement | null)?.checked) lista.push('DECLARACAO_ESTAGIO');
  return lista;
}

function vincularDropzonesSlots(root: ParentNode, onFile: (input: HTMLInputElement, file: File) => Promise<void>): void {
  root.querySelectorAll<HTMLElement>('.portal-slot-card').forEach((card) => {
    const input = card.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) return;
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      card.classList.add('is-dragover');
    });
    card.addEventListener('dragleave', () => {
      card.classList.remove('is-dragover');
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) void onFile(input, file);
    });
  });
}

function atualizarProgressoAnexosEtapa4(): void {
  const container = $('inscSlotsContainer');
  if (!container) return;
  const tipos = tiposObrigatoriosEtapa4();
  const enviados = tipos.filter((t) => portalState.uploadsInscricao.has(t)).length;
  const pct = tipos.length > 0 ? Math.round((enviados / tipos.length) * 100) : 0;

  let progressEl = $('inscAnexosProgresso');
  if (!progressEl) {
    progressEl = document.createElement('div');
    progressEl.id = 'inscAnexosProgresso';
    progressEl.className = 'portal-upload-progress-bar';
    progressEl.setAttribute('role', 'status');
    progressEl.setAttribute('aria-live', 'polite');
    container.parentElement?.insertBefore(progressEl, container);
  }
  progressEl.innerHTML = `
    <div class="portal-progress-head">
      <span>${enviados} de ${tipos.length} documentos obrigatórios anexados</span>
      <span class="portal-badge ${enviados === tipos.length && tipos.length > 0 ? 'badge-ok' : 'badge-info'}">${pct}%</span>
    </div>
    <div class="portal-progress-track" aria-hidden="true">
      <div class="portal-progress-fill" style="width:${pct}%"></div>
    </div>
  `;
}

function renderizarSlotsInscricao(): void {
  const container = $('inscSlotsContainer');
  if (!container) return;
  const tipos = tiposObrigatoriosEtapa4();
  atualizarProgressoAnexosEtapa4();

  container.innerHTML = tipos
    .map((tipo) => {
      const meta = DOC_LABELS[tipo];
      return `
        <div class="portal-slot-card" data-slot-tipo="${tipo}">
          <div class="portal-row-between">
            <strong>${escapeHtmlPortal(meta.titulo)}</strong>
            <span class="portal-badge" data-slot-badge></span>
          </div>
          <p class="portal-muted" id="fileSlotInfo_${tipo}" data-slot-info="${tipo}" role="status"></p>
          <label class="portal-field" for="fileSlot_${tipo}">
            <span data-slot-label></span>
            <input id="fileSlot_${tipo}" type="file" accept="${meta.aceita}" aria-describedby="fileSlotInfo_${tipo}" data-upload-tipo="${tipo}" />
          </label>
        </div>
      `;
    })
    .join('');
  tipos.forEach((tipo) => atualizarCartaoAnexo(tipo));

  container.querySelectorAll<HTMLInputElement>('input[data-upload-tipo]').forEach((input) => {
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      const tipo = input.dataset.uploadTipo as TipoDocPortal | undefined;
      if (!file || !tipo) return;
      input.value = '';
      await enviarArquivoParaSlotInscricao(tipo, file);
    });
  });

  vincularDropzonesSlots(container, async (input, file) => {
    const tipo = input.dataset.uploadTipo as TipoDocPortal | undefined;
    if (tipo) await enviarArquivoParaSlotInscricao(tipo, file);
  });
}

function atualizarCartaoAnexo(tipo: TipoDocPortal, erro?: string): void {
  const cartao = document.querySelector<HTMLElement>(`[data-slot-tipo="${tipo}"]`);
  if (!cartao) return;
  const atual = portalState.uploadsInscricao.get(tipo);
  const emEnvio = portalState.enviosInscricao.has(tipo);
  cartao.dataset.slotStatus = emEnvio ? 'uploading' : erro ? 'error' : atual ? 'sent' : 'pending';
  const badge = cartao.querySelector<HTMLElement>('[data-slot-badge]');
  const info = cartao.querySelector('[data-slot-info]');
  const label = cartao.querySelector('[data-slot-label]');
  const campo = cartao.querySelector('input');
  if (badge) {
    badge.className = 'portal-badge ' + (erro ? 'badge-err' : atual && !emEnvio ? 'badge-ok' : 'badge-warn');
    badge.textContent = emEnvio ? 'Enviando' : erro ? 'Falha no envio' : atual ? `Enviado v${atual.versao}` : 'Pendente';
  }
  if (info) {
    const formatos = tipo === 'FOTO_3X4' ? 'JPG, PNG ou WebP' : 'JPG, PNG, WebP ou PDF';
    const enviado = atual ? `${atual.nomeArquivo} (${formatarTamanhoBytes(atual.tamanhoBytes)})` : '';
    info.textContent = emEnvio ? 'Preparando e enviando o arquivo…' : erro || enviado || `${formatos}. Limite de 1,4 MB após o preparo.`;
  }
  if (label) label.textContent = atual ? 'Substituir arquivo' : 'Selecionar arquivo';
  campo?.setAttribute('aria-disabled', String(emEnvio));
  atualizarProgressoAnexosEtapa4();
}

async function enviarArquivoParaSlotInscricao(tipo: TipoDocPortal, file: File): Promise<void> {
  if (portalState.enviosInscricao.has(tipo)) return;
  const pedido = Symbol(tipo);
  const token = obterSessaoCampoLocal()?.token;
  portalState.enviosInscricao.set(tipo, pedido);
  atualizarCartaoAnexo(tipo);
  let falha: string | undefined;

  try {
    const prep = await comprimirArquivoPortal(file);
    if (obterSessaoCampoLocal()?.token !== token || portalState.enviosInscricao.get(tipo) !== pedido) return;
    if (tipo === 'FOTO_3X4' && prep.mimeType === 'application/pdf') throw new Error('Selecione uma imagem para a foto 3x4.');
    const anterior = portalState.uploadsInscricao.get(tipo);
    const semestre = portalState.semestreAtual?.codigo || 'ATUAL';
    const anteriorId = anterior?.anexoId || null;
    const envio = obterEnvioAnexo('inscricao:' + semestre, tipo, anteriorId, prep.sha256Hex);
    const tentativaId = anterior?.tentativaId || envio.id;
    const res = await chamarTransportePublico('preparar_upload_anexo', {
      tipoDocumento: tipo,
      mimeType: prep.mimeType,
      contentBase64: prep.contentBase64,
      nomeArquivo: prep.nomeArquivo,
      sha256Hex: prep.sha256Hex,
      semestreCodigo: semestre,
      tentativaId,
      idempotencyKey: `${tipo}:${envio.id}`,
      substituirAnexoId: anteriorId,
    });
    if (obterSessaoCampoLocal()?.token !== token || portalState.enviosInscricao.get(tipo) !== pedido) return;
    concluirEnvioAnexo(envio.chave);

    portalState.uploadsInscricao.set(tipo, {
      tipoDocumento: tipo,
      anexoId: String(res.anexoId),
      tentativaId,
      nomeArquivo: String(res.nomeArquivo || prep.nomeArquivo),
      tamanhoBytes: Number(res.tamanhoBytes || prep.tamanhoBytes),
      versao: Number(res.versao || 1),
    });

  } catch (err) {
    falha = (err as Error).message;
  } finally {
    if (portalState.enviosInscricao.get(tipo) === pedido) {
      portalState.enviosInscricao.delete(tipo);
      if (obterSessaoCampoLocal()?.token === token) atualizarCartaoAnexo(tipo, falha);
    }
  }
}

async function handleConsultarInscricao(e: Event): Promise<void> {
  e.preventDefault();
  const box = $('consultaResultadoBox');
  if (!box) return;
  const sessao = obterSessaoCampoLocal();
  if (sessao?.conta.papel !== 'ESTUDANTE') {
    abrirModalLogin('ESTUDANTE', { returnTab: 'consulta' });
    return;
  }
  box.innerHTML = '<div class="portal-skeleton" aria-label="Consultando inscrição"></div>';

  try {
    const res = await chamarTransportePublico('consultarMinhaInscricao');
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    if (!res.encontrado || !res.dados) {
      box.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('search')}</span><p>Nenhuma inscrição disponível para sua conta. Utilize a aba <strong>Inscrição &amp; Renovação</strong>.</p><button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-goto="inscricao">Iniciar inscrição</button></div>`;
      renderizarQuickStartPortal();
      return;
    }

    const d = res.dados;
    const anexosHtml = Array.isArray(d.anexos) && d.anexos.length > 0
      ? d.anexos
          .map(
            (a: any) => `
          <div class="portal-slot-card" data-slot-status="sent">
            <div class="portal-row-between">
              <strong>${escapeHtmlPortal(metaLabel(a.tipoDocumento as TipoDocPortal))}</strong>
              <span class="portal-badge badge-ok">v${escapeHtmlPortal(a.versao)}</span>
            </div>
            <span class="portal-muted">${escapeHtmlPortal(a.nomeArquivo)}</span>
            ${
              d.podeResgatarDocumentos
                ? '<button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-ir-resgate>Substituir este anexo</button>'
                : ''
            }
          </div>
        `
          )
          .join('')
      : '<p class="portal-muted">Nenhum anexo confirmado vinculado.</p>';

    box.innerHTML = `
      <div class="portal-subbox">
        <div class="portal-dossier-head">
          <div class="portal-kv-item">
            <span class="portal-kv-label">Protocolo</span>
            <strong id="consultaIdAluno" class="portal-dossier-protocolo">${escapeHtmlPortal(d.idAluno)}</strong>
          </div>
          <div class="portal-kv-item">
            <span class="portal-kv-label">Estudante</span>
            <div><strong>${escapeHtmlPortal(d.nomeExibicao)}</strong> <span class="portal-muted">(${escapeHtmlPortal(d.cpfMascarado)})</span></div>
          </div>
          <div class="portal-kv-item">
            <span class="portal-kv-label">Semestre / Rota</span>
            <div><strong>${escapeHtmlPortal(d.semestreLabel || '—')}</strong> • ${escapeHtmlPortal(d.rotaNome)}</div>
      ${d.paradaPreferencialId ? '<div>Embarque preferencial · ' + escapeHtmlPortal(portalState.paradas.find(p => p.id === d.paradaPreferencialId)?.nome || 'Ponto indisponível') + '</div>' : ''}
          </div>
        </div>
        <div class="portal-status-trio">
          <div class="portal-status-tile">
            <span class="portal-kv-label">Atividade</span>
            <span class="portal-badge ${badgeClassStatus(d.statusAtividade)}">Atividade: ${textoSituacao(d.statusAtividade)}</span>
          </div>
          <div class="portal-status-tile">
            <span class="portal-kv-label">Validação</span>
            <span class="portal-badge ${badgeClassStatus(d.statusValidacao)}">Validação: ${textoSituacao(d.statusValidacao)}</span>
          </div>
          <div class="portal-status-tile">
            <span class="portal-kv-label">Documentação</span>
            <span class="portal-badge ${badgeClassStatus(d.statusDocs)}">Docs: ${textoSituacao(d.statusDocs)}</span>
          </div>
        </div>
        ${d.parecerEstudante ? `<div class="portal-callout">${getPortalIconSvg('info')}<div><strong>Parecer SMEB:</strong> ${escapeHtmlPortal(d.parecerEstudante)}</div></div>` : ''}
        <div class="portal-slots-grid">${anexosHtml}</div>
      </div>
    `;

    box.querySelectorAll<HTMLButtonElement>('[data-ir-resgate]').forEach((btn) => {
      btn.addEventListener('click', () => alternarAba('resgate'));
    });
    renderizarQuickStartPortal();
  } catch (err) {
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    box.textContent = '';
    renderizarQuickStartPortal();
    showToast((err as Error).message, true);
  }
}

function sincronizarAcaoIdentificacao(): void {
  const renovacao = ($('inscTipoFluxo') as HTMLSelectElement | null)?.value === 'RENOVACAO';
  const estudante = obterSessaoCampoLocal()?.conta.papel === 'ESTUDANTE';
  $('inscRenovacaoAuthBox')?.classList.toggle('hidden', !renovacao);
  const orientacao = $('inscRenovacaoOrientacao');
  if (orientacao) orientacao.textContent = estudante
    ? 'Informe seu CPF para carregar os dados da inscrição anterior.'
    : 'Entre na Área do Estudante para carregar seus dados do semestre anterior.';
  const acao = $('btnStep1Avancar');
  if (acao) acao.textContent = renovacao
    ? estudante ? 'Carregar meus dados' : 'Entrar para renovar'
    : 'Validar CPF e avançar';
}

async function handleValidarStep1(): Promise<void> {
  const botao = $('btnStep1Avancar') as HTMLButtonElement | null;
  if (botao?.disabled) return;
  if (botao) botao.disabled = true;
  const tipo = $('inscTipoFluxo') as HTMLSelectElement | null;
  const cpf = $('inscCpfInput') as HTMLInputElement | null;
  const cpfRaw = cpf?.value || '';
  try {
    if (tipo?.value === 'RENOVACAO') {
      await handleCarregarRenovacao();
      return;
    }
    if (!validarCpfModulo11(cpfRaw)) {
      informarNoFormulario('inscStep1Feedback', !cpfRaw.trim() ? 'Informe o CPF do estudante.' : cpfRaw.replace(/\D/g, '').length < 11 ? 'Digite os 11 dígitos do CPF.' : 'CPF inválido. Verifique os dígitos.', 'erro');
      cpf?.setAttribute('aria-invalid', 'true');
      cpf?.focus();
      return;
    }
    informarNoFormulario('inscStep1Feedback', 'Consultando o CPF…');
    const res = await chamarTransportePublico('verificarDuplicidadeCPF', { cpf: cpfRaw });
    if (cpf?.value !== cpfRaw || tipo?.value === 'RENOVACAO') return;
    if (res.duplicado) {
      informarNoFormulario('inscStep1Feedback', 'Já existe inscrição para este CPF no semestre. Para atualizar um documento, use Substituir anexos.', 'erro');
      return;
    }
    if (res.estudanteExistente) {
      if (tipo) tipo.value = 'RENOVACAO';
      sincronizarAcaoIdentificacao();
      informarNoFormulario('inscStep1Feedback', 'Cadastro anterior localizado. Continue pela opção de renovação.');
      return;
    }
    informarNoFormulario('inscStep1Feedback', '');
    irParaEtapa(2);
  } catch (err) {
    informarNoFormulario('inscStep1Feedback', (err as Error).message, 'erro');
  } finally {
    if (botao) botao.disabled = false;
  }
}

async function handleCarregarRenovacao(): Promise<void> {
  const cpfInput = $('inscCpfInput') as HTMLInputElement | null;
  const cpfRaw = cpfInput?.value || '';
  const sessao = obterSessaoCampoLocal();
  if (sessao?.conta.papel !== 'ESTUDANTE') {
    abrirModalLogin('ESTUDANTE', {
      returnTab: 'inscricao',
      feedback: 'Entre com sua conta de estudante para continuar a renovação.',
    });
    return;
  }
  if (!validarCpfModulo11(cpfRaw)) {
    informarNoFormulario('inscStep1Feedback', 'Informe um CPF válido para carregar a renovação.', 'erro');
    cpfInput?.setAttribute('aria-invalid', 'true');
    cpfInput?.focus();
    return;
  }
  try {
    informarNoFormulario('inscStep1Feedback', 'Carregando os dados da inscrição anterior…');
    const res = await chamarTransportePublico('verificarCpfRenovacao', { cpf: cpfRaw });
    if (obterSessaoCampoLocal()?.token !== sessao.token || cpfInput?.value !== cpfRaw ||
        ($('inscTipoFluxo') as HTMLSelectElement | null)?.value !== 'RENOVACAO') return;
    const d = res.dadosPreenchimento || {};
    const setVal = (id: string, val: string) => {
      const el = $(id) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = val;
    };
    setVal('inscNomeCompleto', String(d.nomeCompleto || ''));
    setVal('inscDataNasc', String(d.dataNascimento || ''));
    setVal('inscEmail', String(d.email || ''));
    setVal('inscTelefone', String(d.telefone || ''));
    setVal('inscInstituicao', String(d.instituicaoEnsino || ''));
    setVal('inscMatricula', String(d.matriculaAcademica || ''));
    setVal('inscRotaId', portalState.rotas.some((rota) => rota.id === d.rotaId) ? String(d.rotaId) : '');
    atualizarPontosInscricao(String(d.paradaPreferencialId || ''));
    setVal('inscBairro23h', String(d.bairro23h || ''));
    setVal('inscCidCodigo', String(d.cidCodigo || ''));
    setVal('inscEstagioInicio', String(d.estagioDetalhes?.inicio || ''));
    setVal('inscEstagioFim', String(d.estagioDetalhes?.fim || ''));
    setVal('inscEstagioEmpresa', String(d.estagioDetalhes?.empresaInstituicao || ''));
    setVal('inscEstagioParada', String(d.estagioDetalhes?.parada || ''));
    for (const [id, valor] of [
      ['inscTransp23h', d.transporte23h], ['inscPcd', d.pcd], ['inscMenorIdade', d.menorIdade],
      ['inscAcompanhadoCrianca', d.acompanhadoCrianca], ['inscEstagioAtivo', d.estagioAtivo],
    ] as const) {
      const campo = $(id) as HTMLInputElement | null;
      if (campo) {
        campo.checked = Boolean(valor);
        campo.dispatchEvent(new Event('change'));
      }
    }

    const turnosSet = new Set((Array.isArray(d.turnos) ? d.turnos : []).map((t: string) => String(t).toUpperCase()));
    document.querySelectorAll<HTMLInputElement>('input[name="inscTurnos"]').forEach((cb) => {
      cb.checked = turnosSet.has(cb.value);
    });
    const diasSet = new Set((Array.isArray(d.diasSemana) ? d.diasSemana : []).map((t: string) => String(t).toUpperCase()));
    document.querySelectorAll<HTMLInputElement>('input[name="inscDias"]').forEach((cb) => {
      cb.checked = diasSet.has(cb.value);
    });

    informarNoFormulario('inscStep2Feedback', 'Revise os dados preenchidos com a inscrição anterior.');
    irParaEtapa(2);
  } catch (err) {
    if (obterSessaoCampoLocal()?.token === sessao.token) informarNoFormulario('inscStep1Feedback', (err as Error).message, 'erro');
  }
}

async function handleSubmeterInscricao(): Promise<void> {
  const botao = $('btnSubmeterInscricao') as HTMLButtonElement | null;
  if (botao?.disabled) return;
  if (portalState.enviosInscricao.size) {
    showToast('Aguarde a conclusão do envio dos anexos.', true);
    return;
  }
  const obrigatorios = tiposObrigatoriosEtapa4();
  const faltando = obrigatorios.filter((t) => !portalState.uploadsInscricao.has(t));
  if (faltando.length > 0) {
    showToast(`Envie os anexos obrigatórios antes de finalizar: ${faltando.join(', ')}`, true);
    return;
  }

  const turnos = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="inscTurnos"]:checked')).map((c) => c.value);
  const diasSemana = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="inscDias"]:checked')).map((c) => c.value);
  const estagioAtivo = Boolean(($('inscEstagioAtivo') as HTMLInputElement | null)?.checked);

  if (estagioAtivo) {
    const checkEst = validarPeriodoEstagioPortal(
      ($('inscEstagioInicio') as HTMLInputElement | null)?.value,
      ($('inscEstagioFim') as HTMLInputElement | null)?.value
    );
    if (!checkEst.ok) {
      showToast(checkEst.erro || 'Revise as datas do estágio.', true);
      return;
    }
  }

  const anexoIds = obrigatorios
    .map((t) => portalState.uploadsInscricao.get(t)?.anexoId)
    .filter((id): id is string => Boolean(id));

  const token = obterSessaoCampoLocal()?.token;
  if (botao) botao.disabled = true;
  try {
    const res = await chamarTransportePublico('submeterInscricaoNativa', {
      cpf: ($('inscCpfInput') as HTMLInputElement | null)?.value || '',
      nomeCompleto: ($('inscNomeCompleto') as HTMLInputElement | null)?.value || '',
      dataNascimento: ($('inscDataNasc') as HTMLInputElement | null)?.value || '',
      email: ($('inscEmail') as HTMLInputElement | null)?.value || '',
      telefone: ($('inscTelefone') as HTMLInputElement | null)?.value || '',
      instituicaoEnsino: ($('inscInstituicao') as HTMLInputElement | null)?.value || '',
      matriculaAcademica: ($('inscMatricula') as HTMLInputElement | null)?.value || '',
      semestreId: portalState.semestreAtual?.id || null,
    rotaId: ($('inscRotaId') as HTMLSelectElement | null)?.value || null,
    paradaPreferencialId: ($('inscParadaRef') as HTMLSelectElement | null)?.value || null,
      turnos,
      diasSemana,
      transporte23h: Boolean(($('inscTransp23h') as HTMLInputElement | null)?.checked),
      bairro23h: ($('inscBairro23h') as HTMLInputElement | null)?.value || '',
      pcd: Boolean(($('inscPcd') as HTMLInputElement | null)?.checked),
      cidCodigo: ($('inscCidCodigo') as HTMLInputElement | null)?.value || '',
      menorIdade: Boolean(($('inscMenorIdade') as HTMLInputElement | null)?.checked),
      acompanhadoCrianca: Boolean(($('inscAcompanhadoCrianca') as HTMLInputElement | null)?.checked),
      estagioAtivo,
      estagioDetalhes: estagioAtivo
        ? {
            inicio: ($('inscEstagioInicio') as HTMLInputElement | null)?.value || '',
            fim: ($('inscEstagioFim') as HTMLInputElement | null)?.value || '',
            empresaInstituicao: ($('inscEstagioEmpresa') as HTMLInputElement | null)?.value || '',
            parada: ($('inscEstagioParada') as HTMLInputElement | null)?.value || '',
          }
        : {},
      anexoIds,
    });
    if (obterSessaoCampoLocal()?.token !== token) return;

    const box = $('inscProtocoloBox');
    if (box) {
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="portal-subbox portal-confirm-card">
          <div class="portal-confirm-head">
            <span class="portal-empty-badge portal-confirm-badge" aria-hidden="true">${getPortalIconSvg('fileCheck')}</span>
            <div>
              <h3 tabindex="-1" class="portal-etapa-titulo">Inscrição protocolada</h3>
              <p class="portal-muted">Protocolo do Estudante: <strong id="protocoloIdAluno" class="portal-dossier-protocolo">${escapeHtmlPortal(res.idAluno)}</strong></p>
            </div>
          </div>
          <p>${escapeHtmlPortal(res.mensagem)}</p>
          <div class="portal-actions-row">
            <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="conta">Ir para Área do Estudante</button>
            <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-goto="rotas-mural">Ver Rotas e Mural</button>
          </div>
        </div>
      `;
      if (portalState.tab === 'inscricao') box.querySelector('h3')?.focus();
    }
    showToast(`Inscrição protocolada: ${res.idAluno}`);
  } catch (err) {
    if (obterSessaoCampoLocal()?.token === token) showToast((err as Error).message, true);
  } finally {
    if (botao) botao.disabled = false;
  }
}

function atualizarEstadoInicialResgate(): void {
  const orientacao = $('resgateOrientacaoTexto');
  if (!orientacao) return;
  const isEstudante = portalState.sessao?.conta.papel === 'ESTUDANTE';
  orientacao.textContent = isEstudante
    ? 'Sessão de estudante ativa. Clique em Ver meus anexos para conferir se há devolução documental pendente.'
    : 'Entre com sua conta de estudante para conferir o parecer e substituir o documento solicitado.';
}

async function handleCarregarAnexosResgate(e: Event): Promise<void> {
  e.preventDefault();
  const box = $('resgateListaBox');
  const sessao = obterSessaoCampoLocal();
  $('resgateConfirmarWrap')?.classList.add('hidden');
  if (sessao?.conta.papel !== 'ESTUDANTE') {
    abrirModalLogin('ESTUDANTE', { returnTab: 'resgate' });
    return;
  }
  if (box) box.innerHTML = '<div class="portal-skeleton" aria-label="Carregando anexos da inscrição"></div>';

  try {
    const res = await chamarTransportePublico('consultarMinhaInscricao');
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    if (!res.encontrado || !res.dados) {
      if (box) {
        box.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('info')}</span><p><strong>Sem inscrição encontrada.</strong> Sua sessão está ativa, mas não há inscrição vinculada a esta conta neste semestre.</p></div>`;
      }
      return;
    }

    if (res.dados.podeResgatarDocumentos === false) {
      if (box) {
        const parecerHtml = res.dados.parecerEstudante
          ? `<p class="portal-muted"><strong>Parecer da SMEB:</strong> ${escapeHtmlPortal(String(res.dados.parecerEstudante))}</p>`
          : '';
        box.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('check')}</span><p><strong>Nenhuma devolução documental pendente.</strong> Sua sessão está ativa e não há arquivo aguardando substituição no momento.</p>${parecerHtml}</div>`;
      }
      return;
    }
    portalState.resgateAnexosAtuais = Array.isArray(res.dados.anexos) ? res.dados.anexos : [];
    portalState.resgateSubstituicoes.clear();
    renderizarListaResgate();
    if (box && res.dados.parecerEstudante) {
      const parecer = document.createElement('p');
      parecer.textContent = 'Parecer da SMEB · ' + res.dados.parecerEstudante;
      box.prepend(parecer);
    }
    $('resgateConfirmarWrap')?.classList.remove('hidden');
  } catch (err) {
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    const status = (err as { status?: number })?.status || 0;
    if (box) {
      if (status === 401 || status === 403) {
        box.innerHTML = `<div class="portal-empty-state" role="alert"><span class="portal-empty-badge">${getPortalIconSvg('alertTriangle')}</span><p><strong>Sua sessão expirou.</strong> Entre novamente para carregar seus anexos.</p><button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-goto="conta">Entrar novamente</button></div>`;
      } else {
        box.innerHTML = `<div class="portal-empty-state" role="alert"><span class="portal-empty-badge">${getPortalIconSvg('alertTriangle')}</span><p><strong>Não foi possível consultar seus anexos agora.</strong> Verifique a conexão e tente novamente em instantes.</p></div>`;
      }
    }
    showToast(status === 401 || status === 403 ? 'Sua sessão expirou. Entre novamente para carregar seus anexos.' : 'Não foi possível consultar seus anexos agora. Tente novamente.', true);
  }
}

function renderizarListaResgate(): void {
  const box = $('resgateListaBox');
  if (!box) return;
  const tiposBase: TipoDocPortal[] = ['FOTO_3X4', 'IDENTIDADE', 'COMPROVANTE_RESIDENCIA', 'DECLARACAO_VINCULO'];
  const mapaExistente = new Map<string, AnexoAtualResgate>();
  portalState.resgateAnexosAtuais.forEach((a) => mapaExistente.set(a.tipoDocumento, a));

  box.innerHTML = `<div class="portal-slots-grid">${tiposBase
    .map((tipo) => {
      const atual = mapaExistente.get(tipo);
      const sub = portalState.resgateSubstituicoes.get(tipo);
      const meta = DOC_LABELS[tipo];
      return `
        <div class="portal-slot-card" data-slot-status="${sub ? 'sent' : 'pending'}">
          <div class="portal-row-between">
            <strong>${escapeHtmlPortal(meta.titulo)}</strong>
            <span class="portal-badge ${sub ? 'badge-ok' : 'badge-warn'}">
              ${sub ? `Novo v${sub.versao}` : atual ? `Atual v${atual.versao}` : 'Sem anexo'}
            </span>
          </div>
          <span class="portal-muted" data-resgate-status aria-live="polite">${escapeHtmlPortal(sub ? sub.nomeArquivo : atual ? atual.nomeArquivo : 'Nenhum arquivo enviado')}</span>
          <label class="portal-field" for="resgateFile_${tipo}">
            <span>Substituir este arquivo · ${escapeHtmlPortal(meta.aceita)}</span>
            <input id="resgateFile_${tipo}" type="file" accept="${meta.aceita}" data-resgate-tipo="${tipo}" data-antigo-id="${escapeHtmlPortal(atual?.id || '')}" />
          </label>
        </div>
      `;
    })
    .join('')}</div>`;

  const enviarArquivoResgate = async (input: HTMLInputElement, file: File) => {
    const tipo = input.dataset.resgateTipo as TipoDocPortal | undefined;
    if (!file || !tipo) return;
    const substituirAnexoId = input.dataset.antigoId || null;
    const sessao = obterSessaoCampoLocal();
    if (sessao?.conta.papel !== 'ESTUDANTE') return;
    const feedback = input.closest('.portal-slot-card')?.querySelector('[data-resgate-status]');
    if (feedback) feedback.textContent = 'Preparando e enviando arquivo…';
    try {
      const prep = await comprimirArquivoPortal(file);
      if (obterSessaoCampoLocal()?.token !== sessao.token) return;
      if (tipo === 'FOTO_3X4' && prep.mimeType === 'application/pdf') throw new Error('Selecione uma imagem para a foto 3x4.');
      const envio = obterEnvioAnexo('resgate:' + sessao.conta.id, tipo, substituirAnexoId, prep.sha256Hex);
      const up = await chamarTransportePublico('preparar_upload_anexo', {
        tipoDocumento: tipo,
        mimeType: prep.mimeType,
        contentBase64: prep.contentBase64,
        nomeArquivo: prep.nomeArquivo,
        sha256Hex: prep.sha256Hex,
        substituirAnexoId,
        tentativaId: envio.id,
        idempotencyKey: `${tipo}:${envio.id}`,
      });
      if (obterSessaoCampoLocal()?.token !== sessao.token) return;
      concluirEnvioAnexo(envio.chave);
      portalState.resgateSubstituicoes.set(tipo, {
        novoAnexoId: String(up.anexoId),
        substituirAnexoId,
        nomeArquivo: String(up.nomeArquivo || prep.nomeArquivo),
        versao: Number(up.versao || 1),
      });
      renderizarListaResgate();
      showToast(`Novo arquivo ${metaLabel(tipo)} carregado (v${up.versao}). Clique em Enviar Substituições para concluir.`);
    } catch (err) {
      if (obterSessaoCampoLocal()?.token !== sessao.token) return;
      if (feedback) feedback.textContent = (err as Error).message + ' Selecione novamente o arquivo para tentar de novo.';
      showToast((err as Error).message, true);
    }
  };

  box.querySelectorAll<HTMLInputElement>('input[data-resgate-tipo]').forEach((input) => {
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (file) {
        input.value = '';
        await enviarArquivoResgate(input, file);
      }
    });
  });

  vincularDropzonesSlots(box, enviarArquivoResgate);
}

function metaLabel(tipo: TipoDocPortal): string {
  return DOC_LABELS[tipo]?.titulo || tipo;
}

async function handleConfirmarResgate(): Promise<void> {
  const botao = $('btnConfirmarResgate') as HTMLButtonElement | null;
  const sessao = obterSessaoCampoLocal();
  if (botao?.disabled || sessao?.conta.papel !== 'ESTUDANTE') return;
  if (portalState.resgateSubstituicoes.size === 0) {
    showToast('Selecione e envie ao menos um novo arquivo antes de confirmar.', true);
    return;
  }
  if (botao) botao.disabled = true;
  try {
    const res = await chamarTransportePublico('submeterResgateDocumental', {
      observacao: ($('resgateObsInput') as HTMLInputElement | null)?.value || '',
      substituicoes: Array.from(portalState.resgateSubstituicoes.values()).map((s) => ({
        novoAnexoId: s.novoAnexoId,
        substituirAnexoId: s.substituirAnexoId,
      })),
    });
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    portalState.resgateSubstituicoes.clear();
    const mensagem = String(res.mensagem || 'Substituição enviada com sucesso!').replace(/\s*\(EM_ANALISE\)/gi, '');
    showToast(mensagem);
    const box = $('resgateListaBox');
    if (box) {
      box.innerHTML = `<div class="portal-subbox"><strong>${escapeHtmlPortal(mensagem)}</strong><br /><span class="portal-badge badge-warn">${res.statusValidacao === 'EM_ANALISE' ? 'Cadastro em análise documental' : textoSituacao(res.statusValidacao)}</span></div>`;
    }
    $('resgateConfirmarWrap')?.classList.add('hidden');
    $('consultaResultadoBox')?.replaceChildren();
  } catch (err) {
    if (obterSessaoCampoLocal()?.token === sessao.token) showToast((err as Error).message, true);
  } finally {
    if (botao) botao.disabled = false;
  }
}

function atualizarPainelConta(): void {
  sincronizarAcaoIdentificacao();
  atualizarEstadoInicialResgate();
  renderizarQuickStartPortal();
  renderizarMenuAcessoHeader();
  renderizarMobileSidebar();
  if (portalState.tab === 'inicio') {
    renderizarPaginaInicial();
  }
  atualizarStatusSistemaAjustes();
  const logadaBox = $('contaLogadaBox');
  const sess = portalState.sessao;

  if (!logadaBox) return;
  if (!sess) {
    $('consultaResultadoBox')?.replaceChildren();
    $('resgateListaBox')?.replaceChildren();
    $('resgateConfirmarWrap')?.classList.add('hidden');
    portalState.resgateAnexosAtuais = [];
    portalState.resgateSubstituicoes.clear();
    logadaBox.classList.add('hidden');
    logadaBox.replaceChildren();
    if (portalState.tab === 'conta') {
      alternarAba('inicio');
    }
    if (catalogoMuralMemoria) {
      renderizarCatalogoEMural(catalogoMuralMemoria);
    }
    return;
  }

  logadaBox.classList.remove('hidden');
  const resInsc = portalState.resumoConta;
  logadaBox.innerHTML = `
    <div class="portal-subbox">
      <div class="portal-profile-head">
        <div class="portal-profile-ident">
          <span class="portal-avatar-circle" aria-hidden="true">${escapeHtmlPortal(iniciaisPessoa(sess.conta.nomeExibicao))}</span>
          <div>
            <h3 tabindex="-1" class="portal-etapa-titulo">${escapeHtmlPortal(sess.conta.nomeExibicao)}</h3>
            <span class="portal-muted">Perfil ${escapeHtmlPortal(sess.conta.papel)} • ${escapeHtmlPortal(sess.conta.identificadorMascarado)}</span>
          </div>
        </div>
        <button type="button" id="btnAuthSair" class="btn-portal btn-portal-ghost btn-portal-sm">${getPortalIconSvg('logOut')}Sair</button>
      </div>
      ${
        resInsc
          ? `<div class="portal-callout">${getPortalIconSvg('bus')}<div>Inscrição ativa: <strong>${escapeHtmlPortal(resInsc.rotaNome || 'Rota a definir')}</strong> — Validação: <span class="portal-badge ${badgeClassStatus(String(resInsc.statusValidacao || ''))}">${textoSituacao(resInsc.statusValidacao)}</span></div></div>`
          : ''
      }
      ${
        sess.conta.papel === 'FISCAL'
          ? `<div class="portal-actions-row">
              <button type="button" id="btnAuthIrFiscal" class="btn-portal btn-portal-primary btn-portal-sm">Abrir Módulo de Fiscalização QR</button>
              <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="rotas-mural">${getPortalIconSvg('mapPin')}Gerenciar Pontos de Embarque</button>
            </div>`
          : ''
      }
      <div class="portal-actions-row portal-push-row">
        <button type="button" id="btnPushVapidToggle" class="btn-portal btn-portal-secondary btn-portal-sm" disabled>${getPortalIconSvg('bell')}<span data-push-label>Ativar alertas</span></button>
        <span id="pushVapidStatusText" class="portal-muted" aria-live="polite"></span>
      </div>
    </div>
    ${sess.conta.papel === 'ESTUDANTE' && sess.conta.estudanteId ? `
      <section id="contaNotificacoesBox" class="portal-subbox" aria-labelledby="contaNotificacoesTitulo">
        <div class="portal-row-between">
          <h3 id="contaNotificacoesTitulo">Comunicados e pareceres da SMEB</h3>
          <button type="button" id="btnContaNotificacoesAtualizar" class="btn-portal btn-portal-secondary btn-portal-sm">Atualizar comunicados</button>
        </div>
        <p id="contaNotificacoesStatus" class="portal-muted" role="status"></p>
        <ul id="contaNotificacoesLista" class="portal-stack notif-list" role="list"></ul>
      </section>
    ` : ''}
  `;

  $('btnAuthIrFiscal')?.addEventListener('click', () => alternarAba('fiscal'));
  $('btnPushVapidToggle')?.addEventListener('click', () => void ativarOuAlternarPushVapid());
  void atualizarEstadoPushVapid();
  if (sess.conta.papel === 'ESTUDANTE' && sess.conta.estudanteId) {
    $('btnContaNotificacoesAtualizar')?.addEventListener('click', () => void carregarNotificacoesEstudantePainel());
    void carregarNotificacoesEstudantePainel();
  }

  $('btnAuthSair')?.addEventListener('click', async () => {
    const pendencias = lerFilaInspecoesFiscais().length;
    const encerramento = chamarTransporteAuth('invalidar_sessao', {});
    encerrarSessaoLocal();
    try {
      await encerramento;
    } catch {
      // ignora erro de rede ao encerrar localmente
    }
    if (portalState.sessao) return;
    showToast(pendencias > 0
      ? 'Sessão encerrada. As vistorias pendentes permanecem neste aparelho para a mesma conta fiscal.'
      : 'Sessão encerrada. Cópias offline privadas removidas.');
  });
}

function lerSnapshotCarteiraOffline(): CarteiraOfflineSnapshot | null {
  return lerSnapshotPrivado(chaveOfflinePrivada(OFFLINE_CARTEIRA_STORAGE_KEY, 'ESTUDANTE'), portalState.semestreAtual?.codigo);
}

function salvarSnapshotCarteiraOffline(carteira: CarteiraDigitalDTO, qrDataUrl: string): boolean {
  const snap: CarteiraOfflineSnapshot = {
    versaoSchema: 1,
    salvaEmIso: new Date().toISOString(),
    carteira,
    qrDataUrl,
  };
  try {
    salvarSnapshotPrivado(chaveOfflinePrivada(OFFLINE_CARTEIRA_STORAGE_KEY, 'ESTUDANTE'), carteira.semestreCodigo, snap);
    return lerSnapshotCarteiraOffline()?.salvaEmIso === snap.salvaEmIso;
  } catch {
    return false;
  }
}

function atualizarAcoesCarteira(exibida: boolean, copiaOffline: boolean, carregando = false): void {
  $('carteiraDigitalBox')?.setAttribute('aria-busy', String(carregando));
  ($('btnCarteiraAtualizar') as HTMLButtonElement).disabled = carregando;
  ($('btnCarteiraImprimir') as HTMLButtonElement).disabled = carregando || !exibida;
  ($('btnCarteiraLimparOffline') as HTMLButtonElement).disabled = carregando || !copiaOffline;
}

const formatoDataHoraPortal = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Fortaleza',
});

function humanizarErroCarteira(err: unknown): { titulo: string; detalhe: string; tipo: 'sessao' | 'pendente' | 'indisponivel' } {
  const status = Number((err as { status?: number })?.status || 0);
  const rawMsg = String((err as Error)?.message || '').trim();
  const ehTecnico = /TypeError|SyntaxError|ReferenceError|Failed to fetch|NetworkError|Unexpected token|JSON|\bat\s+\w+\s*\(/i.test(rawMsg);
  if (status === 401 || status === 403) {
    return {
      tipo: 'sessao',
      titulo: 'Sua sessão expirou.',
      detalhe: 'Entre novamente com sua conta de estudante para emitir ou atualizar sua carteirinha.',
    };
  }
  if (status === 404 || (!ehTecnico && /pendente|em an[aá]lise|n[aã]o aprovada|aguardando|indispon[ií]vel para emiss/i.test(rawMsg))) {
    return {
      tipo: 'pendente',
      titulo: 'Carteirinha ainda não disponível.',
      detalhe: !ehTecnico && rawMsg ? rawMsg : 'Sua inscrição ainda está em análise ou não possui credencial liberada para este semestre.',
    };
  }
  return {
    tipo: 'indisponivel',
    titulo: 'Não foi possível atualizar sua carteirinha.',
    detalhe: !ehTecnico && rawMsg
      ? rawMsg
      : 'O serviço está temporariamente indisponível ou sem conexão. Tente novamente usando o botão Atualizar carteirinha.',
  };
}

async function carregarCarteiraDigital(forcarRede = false): Promise<void> {
  const box = $('carteiraDigitalBox');
  const statusModo = $('carteiraStatusModo');
  if (!box || !statusModo || box.getAttribute('aria-busy') === 'true') return;

  const snapLocal = lerSnapshotCarteiraOffline();
  const sessao = obterSessaoCampoLocal();
  const exibirCopiaOffline = (snap: CarteiraOfflineSnapshot) => {
    box.innerHTML =
      renderizarHtmlCarteiraDigital(snap.carteira, snap.qrDataUrl, escapeHtmlPortal, { offlineMode: true }) +
      renderAcoesCarteiraCard(snap.carteira.idAluno);
    const salvaEm = new Date(snap.salvaEmIso);
    statusModo.textContent = Number.isFinite(salvaEm.getTime())
      ? `Cópia offline • Salva em ${formatoDataHoraPortal.format(salvaEm)}.`
      : 'Exibindo a cópia offline deste aparelho.';
    atualizarAcoesCarteira(true, true);
  };

  if (sessao?.conta.papel === 'ESTUDANTE' && (forcarRede || navigator.onLine !== false)) {
    atualizarAcoesCarteira(false, !!snapLocal, true);
    statusModo.textContent = 'Atualizando carteirinha…';
    if (!box.querySelector('.carteira-card')) {
      box.innerHTML = '<div class="portal-skeleton" aria-hidden="true"></div>';
    }
    try {
      const res = await chamarTransportePublico('obterCarteiraDigital', { incluirFoto: true });
      const dto = res.carteira as CarteiraDigitalDTO;
      let qrDataUrl = '';
      try {
        const QRCode = await import('qrcode');
        qrDataUrl = await QRCode.toDataURL(construirPayloadQrCarteira(dto), { width: 224, margin: 4 });
      } catch {
        qrDataUrl = '';
      }
      if (obterSessaoCampoLocal()?.token !== sessao.token) return;
      const salva = salvarSnapshotCarteiraOffline(dto, qrDataUrl);
      box.innerHTML =
        renderizarHtmlCarteiraDigital(dto, qrDataUrl, escapeHtmlPortal) +
        renderAcoesCarteiraCard(dto.idAluno);
      statusModo.textContent = salva
        ? 'Carteirinha atualizada e disponível offline neste aparelho.'
        : 'Carteirinha atualizada. Não foi possível salvar esta versão para uso offline.';
      atualizarAcoesCarteira(true, salva || !!lerSnapshotCarteiraOffline());
      return;
    } catch (err) {
      if (obterSessaoCampoLocal()?.token !== sessao.token) return;
      const negado = [401, 403].includes((err as { status?: number }).status || 0);
      if (negado) limparSnapshotPrivado(OFFLINE_CARTEIRA_STORAGE_KEY, 'ESTUDANTE');
      if (snapLocal && !negado) {
        exibirCopiaOffline(snapLocal);
        return;
      }
      const erro = humanizarErroCarteira(err);
      const acaoSessao =
        erro.tipo === 'sessao'
          ? '<button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-goto="conta">Entrar novamente</button>'
          : '';
      box.innerHTML = `<div class="portal-empty-state" role="alert"><span class="portal-empty-badge">${getPortalIconSvg(erro.tipo === 'pendente' ? 'info' : 'alertTriangle')}</span><p><strong>${escapeHtmlPortal(erro.titulo)}</strong> ${escapeHtmlPortal(erro.detalhe)}</p>${acaoSessao}</div>`;
      statusModo.textContent = erro.titulo;
      atualizarAcoesCarteira(false, false);
      return;
    }
  }

  if (snapLocal) {
    exibirCopiaOffline(snapLocal);
    return;
  }

  statusModo.textContent = 'Nenhuma carteirinha disponível neste aparelho.';
  const orientacao = sessao?.conta.papel === 'ESTUDANTE'
    ? 'Conecte-se à internet e atualize a carteirinha para salvá-la neste aparelho.'
    : 'Entre com sua conta de estudante para baixar a carteirinha.';
  const acaoVazia = sessao?.conta.papel === 'ESTUDANTE'
    ? ''
    : '<button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-goto="conta">Entrar na Área do Estudante</button>';
  box.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('idCard')}</span><p>${orientacao}</p>${acaoVazia}</div>`;
  atualizarAcoesCarteira(false, false);
}

function classeVereditoCard(veredito: string): string {
  if (veredito === 'VALIDA') return 'veredito-ok';
  if (veredito === 'VENCIDA') return 'veredito-warn';
  return 'veredito-err';
}

function iconeVeredito(veredito: string): PortalIconName {
  if (veredito === 'VALIDA') return 'shieldCheck';
  if (veredito === 'VENCIDA') return 'alertTriangle';
  return 'xCircle';
}

function labelVereditoCartorio(veredito: string): string {
  switch (veredito) {
    case 'VALIDA':
      return 'AUTÊNTICA E ATIVA';
    case 'VENCIDA':
      return 'CREDENCIAL VENCIDA';
    case 'HASH_DIVERGENTE':
      return 'ASSINATURA DIVERGENTE';
    case 'SUSPENSA':
      return 'SUSPENSA / IRREGULAR';
    default:
      return 'NÃO LOCALIZADA';
  }
}

async function executarValidacaoCartorio(codigoRaw: string): Promise<void> {
  const box = $('cartorioResultadoBox');
  const campoInput = $('cartorioCodigoInput') as HTMLInputElement | null;
  const campoErro = $('cartorioCampoErro');
  if (!box) return;
  const parsed = normalizarConsultaCartorio(codigoRaw);
  if (parsed.tipo === 'INVALIDO') {
    const msg = 'Formato inválido. Informe um código QR OLYMPOS-CM, protocolo CM-AAAA-NNNN ou hash com pelo menos 12 caracteres hexadecimais.';
    if (campoErro) {
      campoErro.textContent = msg;
      campoErro.classList.remove('hidden');
    }
    campoInput?.setAttribute('aria-invalid', 'true');
    campoInput?.focus();
    showToast('Informe um QR OLYMPOS-CM, protocolo CM-AAAA-NNNN ou hash >= 12 hex.', true);
    return;
  }
  if (campoErro) {
    campoErro.textContent = '';
    campoErro.classList.add('hidden');
  }
  campoInput?.removeAttribute('aria-invalid');

  box.innerHTML = '<div class="portal-skeleton" aria-label="Consultando autenticidade no Cartório Digital"></div>';
  try {
    const res = await chamarTransportePublico('validarDocumentoPublico', { codigo: parsed.codigoLimpo });
    const veredito = String(res.veredito || 'NAO_ENCONTRADA');
    const c = res.certidao as Record<string, any> | null;
    const cardCls = classeVereditoCard(veredito);
    box.innerHTML = `
      <div class="veredito-card ${cardCls}" data-veredito="${escapeHtmlPortal(veredito)}">
        <div class="veredito-head">
          <div class="veredito-title-wrap">
            ${getPortalIconSvg(iconeVeredito(veredito))}
            <h3>${escapeHtmlPortal(labelVereditoCartorio(veredito))}</h3>
          </div>
          <span class="portal-badge ${veredito === 'VALIDA' ? 'badge-ok' : veredito === 'VENCIDA' ? 'badge-warn' : 'badge-err'}">${escapeHtmlPortal(veredito)}</span>
        </div>
        <p>${escapeHtmlPortal(res.mensagem || '')}</p>
        ${
          c
            ? `<div class="veredito-meta-grid">
                <div class="veredito-meta-item"><span class="portal-kv-label">Estudante (Privacidade Preservada)</span><strong>${escapeHtmlPortal(c.nome_abreviado)}</strong></div>
                <div class="veredito-meta-item"><span class="portal-kv-label">Protocolo</span><strong>${escapeHtmlPortal(c.id_aluno)}</strong></div>
                <div class="veredito-meta-item"><span class="portal-kv-label">Semestre</span><strong>${escapeHtmlPortal(c.semestre_label || c.semestre_codigo)}</strong></div>
                <div class="veredito-meta-item"><span class="portal-kv-label">Rota</span><strong>${escapeHtmlPortal(c.rota_nome)}</strong></div>
                <div class="veredito-meta-item"><span class="portal-kv-label">Variante Turno</span><strong>${escapeHtmlPortal(c.carteira_variante_turno)} (v${escapeHtmlPortal(c.carteira_versao)})</strong></div>
                <div class="veredito-meta-item"><span class="portal-kv-label">Validade</span><strong>${escapeHtmlPortal(c.carteira_valida_ate || 'Semestre vigente')}</strong></div>
                <div class="veredito-meta-item"><span class="portal-kv-label">Hash Verificação</span><strong class="carteira-hash">${escapeHtmlPortal(c.hash_prefixo)}</strong></div>
              </div>`
            : ''
        }
        ${veredito === 'VALIDA' && c?.id_aluno ? renderBotaoCompartilharValidacao(String(c.id_aluno)) : ''}
      </div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="veredito-card veredito-err"><p>${escapeHtmlPortal((err as Error).message)}</p></div>`;
  }
}

function lerSnapshotFiscalOffline(): SnapshotFiscalArmazenado | null {
  return lerSnapshotPrivado(chaveOfflinePrivada(FISCAL_SNAPSHOT_STORAGE_KEY, 'FISCAL'), portalState.semestreAtual?.codigo);
}

function chaveFilaFiscal(): string | null {
  const chave = chaveOfflinePrivada(FISCAL_QUEUE_STORAGE_KEY, 'FISCAL');
  const semestre = portalState.semestreAtual?.codigo || lerSnapshotFiscalOffline()?.semestre?.codigo;
  return chave && semestre ? `${chave}:${semestre}` : null;
}

function lerFilaInspecoesFiscais(): ItemFilaInspecaoFiscal[] {
  try {
    const chave = chaveFilaFiscal();
    const raw = chave ? localStorage.getItem(chave) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function salvarFilaInspecoesFiscais(itens: ItemFilaInspecaoFiscal[], chave = chaveFilaFiscal()): boolean {
  if (!chave) return false;
  try {
    localStorage.setItem(chave, JSON.stringify(itens));
    return true;
  } catch {
    return false;
  }
}

function atualizarPainelFiscal(): void {
  const aviso = $('fiscalAvisoAuth');
  const statusModo = $('fiscalStatusModo');
  const badgeFila = $('fiscalContadorFila');
  const filaBox = $('fiscalFilaBox');

  const isFiscal = portalState.sessao?.conta?.papel === 'FISCAL';
  aviso?.classList.toggle('hidden', Boolean(isFiscal));

  const snap = lerSnapshotFiscalOffline();
  const fila = lerFilaInspecoesFiscais();
  $('fiscalPainelOperacional')?.classList.toggle('hidden', !snap && !isFiscal);
  $('btnFiscalBaixarSnapshot')?.classList.toggle('hidden', !isFiscal);
  $('btnFiscalSincronizar')?.classList.toggle('hidden', !isFiscal || fila.length === 0);

  if (badgeFila) {
    badgeFila.textContent = `${fila.length ? 'Vistorias pendentes · ' + fila.length : 'Nenhuma vistoria pendente'}`;
    badgeFila.className = `portal-badge ${fila.length > 0 ? 'badge-warn' : 'badge-ok'}`;
  }

  if (statusModo) {
    if (snap) {
      statusModo.textContent = `Base offline pronta: ${snap.registros.length} estudante(s) do semestre ${snap.semestre?.codigo || 'atual'} (salva em ${snap.geradoEm.slice(0, 16).replace('T', ' ')}).`;
    } else if (isFiscal) {
      statusModo.textContent = 'Clique em "Baixar Base Offline" antes de iniciar o embarque sem internet.';
    } else {
      statusModo.textContent = 'Entre como Fiscal na Área de Acesso para baixar a base semestral e sincronizar vistorias.';
    }
  }

  if (filaBox) {
    if (fila.length === 0) {
      filaBox.innerHTML = '<p class="portal-muted">Nenhuma inspeção aguardando sincronização.</p>';
    } else {
      filaBox.innerHTML = `
        <div class="portal-subbox">
          <strong>Vistorias pendentes de sincronização (${fila.length})</strong>
          <div class="fiscal-queue-list">
            ${fila
              .slice(-8)
              .reverse()
              .map(
                (item) => `
              <div class="fiscal-queue-item">
                <span><strong>${escapeHtmlPortal(item.id_aluno_informado || 'Código avulso')}</strong> ${item.nome_abreviado ? `(${escapeHtmlPortal(item.nome_abreviado)})` : ''}</span>
                <span class="portal-badge ${item.resultado === 'VALIDA' ? 'badge-ok' : item.resultado === 'VENCIDA' ? 'badge-warn' : 'badge-err'}">${escapeHtmlPortal(item.resultado)}</span>
              </div>
            `,
              )
              .join('')}
          </div>
        </div>
      `;
    }
  }
}

async function baixarSnapshotFiscal(): Promise<void> {
  const sessao = obterSessaoCampoLocal();
  if (sessao?.conta.papel !== 'FISCAL') {
    showToast('Entre com uma conta FISCAL para baixar a base offline.', true);
    return;
  }
  try {
    const res = await chamarTransportePublico('baixarSnapshotFiscalOffline', {});
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    const snap: SnapshotFiscalArmazenado = {
      semestre: res.semestre || null,
      geradoEm: String(res.gerado_em || new Date().toISOString()),
      registros: Array.isArray(res.registros) ? res.registros : [],
    };
    salvarSnapshotPrivado(chaveOfflinePrivada(FISCAL_SNAPSHOT_STORAGE_KEY, 'FISCAL'), snap.semestre?.codigo || '', snap);
    atualizarPainelFiscal();
    if (lerSnapshotFiscalOffline()?.geradoEm !== snap.geradoEm) {
      showToast('Não foi possível salvar a base para uso offline neste aparelho.', true);
      return;
    }
    showToast(`Base offline atualizada (${snap.registros.length} registros).`);
  } catch (err) {
    showToast((err as Error).message, true);
  }
}

async function sincronizarFilaFiscal(silencioso = false): Promise<void> {
  const chave = chaveFilaFiscal();
  const fila = lerFilaInspecoesFiscais();
  if (!chave || fila.length === 0) {
    if (!silencioso) showToast('Nenhuma vistoria pendente para sincronizar.');
    return;
  }
  if (portalState.sessao?.conta?.papel !== 'FISCAL') {
    if (!silencioso) showToast('Entre com uma conta FISCAL para sincronizar as vistorias.', true);
    return;
  }
  try {
    const lote = fila.slice(0, 200).map((item) => ({
      client_event_id: item.client_event_id,
      codigo_lido: item.codigo_lido,
      id_aluno_informado: item.id_aluno_informado,
      semestre_codigo: item.semestre_codigo,
      resultado: item.resultado,
      modo_leitura: item.modo_leitura,
      inspecionado_em: item.inspecionado_em,
    }));
    const res = await chamarTransportePublico('sincronizarInspecoesFiscais', { registros: lote });
    if (chaveFilaFiscal() !== chave) return;
    if (Number(res.processados) !== lote.length) {
      throw new Error('Sincronização parcial. A fila foi mantida para nova tentativa.');
    }
    const idsSincronizados = new Set(lote.map((x) => x.client_event_id));
    const restante = lerFilaInspecoesFiscais().filter((x) => !idsSincronizados.has(x.client_event_id));
    if (!salvarFilaInspecoesFiscais(restante, chave)) throw new Error('Não foi possível atualizar a fila local.');
    atualizarPainelFiscal();
    if (!silencioso) {
      showToast(`Sincronização concluída: ${res.processados || lote.length} vistoria(s) registrada(s)!`);
    }
  } catch (err) {
    if (!silencioso) showToast((err as Error).message, true);
  }
}

function executarValidacaoFiscalOffline(codigoRaw: string): void {
  const resBox = $('fiscalResultadoBox');
  if (!resBox) return;

  const texto = String(codigoRaw || '').trim();
  if (!texto) {
    showToast('Informe ou leia o QR Code da carteirinha.', true);
    return;
  }

  const snap = lerSnapshotFiscalOffline();
  if (!snap) {
    resBox.innerHTML = '<div class="veredito-card veredito-warn"><strong>Base offline não carregada neste aparelho.</strong><p>Conecte-se como Fiscal e clique em "Baixar Base Offline" antes de fiscalizar.</p></div>';
    return;
  }

  const ver = validarQrContraSnapshotOffline(texto, snap.registros);
  const cls = classeVereditoCard(ver.resultado);

  const novoLog: ItemFilaInspecaoFiscal = {
    client_event_id: crypto.randomUUID(),
    codigo_lido: texto.slice(0, 220),
    id_aluno_informado: ver.idAlunoInformado,
    semestre_codigo: snap.semestre?.codigo || null,
    resultado: ver.resultado,
    modo_leitura: navigator.onLine === false ? 'OFFLINE_SYNC' : 'ONLINE',
    inspecionado_em: new Date().toISOString(),
    nome_abreviado: ver.registro?.nome_abreviado,
  };

  const filaAtual = lerFilaInspecoesFiscais();
  filaAtual.push(novoLog);
  if (!salvarFilaInspecoesFiscais(filaAtual)) {
    showToast('A vistoria não foi salva. Verifique o armazenamento deste aparelho.', true);
    return;
  }

  resBox.innerHTML = `
    <div class="veredito-card ${cls}" data-fiscal-veredito="${escapeHtmlPortal(ver.resultado)}">
      <div class="veredito-head">
        <div class="veredito-title-wrap">
          ${getPortalIconSvg(iconeVeredito(ver.resultado))}
          <h3>${escapeHtmlPortal(labelVereditoCartorio(ver.resultado))}</h3>
        </div>
        <span class="portal-badge ${ver.resultado === 'VALIDA' ? 'badge-ok' : ver.resultado === 'VENCIDA' ? 'badge-warn' : 'badge-err'}">${escapeHtmlPortal(ver.resultado)}</span>
      </div>
      <p>${escapeHtmlPortal(ver.mensagem)}</p>
      ${
        ver.registro
          ? `<div class="veredito-meta-grid">
              <div class="veredito-meta-item"><span class="portal-kv-label">Estudante</span><strong>${escapeHtmlPortal(ver.registro.nome_abreviado)}</strong></div>
              <div class="veredito-meta-item"><span class="portal-kv-label">Protocolo</span><strong>${escapeHtmlPortal(ver.registro.id_aluno)}</strong></div>
              <div class="veredito-meta-item"><span class="portal-kv-label">Rota</span><strong>${escapeHtmlPortal(ver.registro.rota_nome)}</strong></div>
              <div class="veredito-meta-item"><span class="portal-kv-label">Turno / Versão</span><strong>${escapeHtmlPortal(ver.registro.carteira_variante_turno)} (v${escapeHtmlPortal(ver.registro.carteira_versao)})</strong></div>
            </div>`
          : ''
      }
    </div>
  `;

  atualizarPainelFiscal();
  if (window.matchMedia?.('(max-width: 480px)')?.matches) {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    resBox.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }
  if (navigator.onLine !== false && portalState.sessao?.conta?.papel === 'FISCAL') {
    void sincronizarFilaFiscal(true);
  }
}

function pararCameraFiscal(): void {
  if (portalState.fiscalScanTimer) {
    window.clearInterval(portalState.fiscalScanTimer);
    portalState.fiscalScanTimer = 0;
  }
  if (portalState.fiscalCameraStream) {
    portalState.fiscalCameraStream.getTracks().forEach((t) => t.stop());
    portalState.fiscalCameraStream = null;
  }
  const video = $('fiscalVideoPreview') as HTMLVideoElement | null;
  if (video) {
    video.srcObject = null;
    video.classList.add('hidden');
  }
  $('btnFiscalPararCamera')?.classList.add('hidden');
  $('btnFiscalIniciarCamera')?.classList.remove('hidden');
}

async function iniciarCameraFiscal(): Promise<void> {
  const BarcodeDetectorCtor = (window as any).BarcodeDetector;
  if (!navigator.mediaDevices?.getUserMedia || !BarcodeDetectorCtor) {
    showToast('Leitura direta por câmera indisponível neste navegador; utilize o campo manual/leitor USB.', true);
    return;
  }
  const video = $('fiscalVideoPreview') as HTMLVideoElement | null;
  if (!video) return;

  try {
    pararCameraFiscal();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    portalState.fiscalCameraStream = stream;
    video.srcObject = stream;
    video.classList.remove('hidden');
    await video.play();
    $('btnFiscalIniciarCamera')?.classList.add('hidden');
    $('btnFiscalPararCamera')?.classList.remove('hidden');

    const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
    portalState.fiscalScanTimer = window.setInterval(async () => {
      if (!portalState.fiscalCameraStream || video.readyState < 2) return;
      try {
        const codes = await detector.detect(video);
        const valor = codes?.[0]?.rawValue;
        if (valor) {
          const input = $('fiscalCodigoInput') as HTMLInputElement | null;
          if (input) input.value = String(valor);
          pararCameraFiscal();
          executarValidacaoFiscalOffline(String(valor));
        }
      } catch {
        // aguarda próximo frame
      }
    }, 350);
  } catch (err) {
    pararCameraFiscal();
    showToast(`Não foi possível abrir a câmera: ${(err as Error).message}`, true);
  }
}

let catalogoMuralMemoria: SnapshotCatalogoMural | null = null;

function lerCatalogoMuralOffline(): SnapshotCatalogoMural | null {
  try {
    const raw = localStorage.getItem(OFFLINE_ROTAS_MURAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SnapshotCatalogoMural;
    if (!parsed || !Array.isArray(parsed.rotas)) return null;
    return {
      ...parsed,
      avisos: filtrarAvisosMuralVigentes(Array.isArray(parsed.avisos) ? parsed.avisos : []),
    };
  } catch {
    return null;
  }
}

function renderizarContribuicaoMural(rotas: readonly RotaCatalogoDTO[]): void {
  const mount = $('muralContribuirMount');
  if (!mount) return;
  if (!portalState.sessao) {
    mount.innerHTML = '<p class="portal-muted">Entre na Área do Estudante para enviar avisos comunitários ao mural (sujeito à moderação SMEB).</p>';
    return;
  }
  // Não apagar um rascunho quando o catálogo da mesma conta for atualizado.
  const seletor = $('muralInputRota') as HTMLSelectElement | null;
  if (seletor && mount.dataset.autor === portalState.sessao.conta.id) {
    const previa = seletor.value;
    const rotuloCat = `todo o catálogo — ${rotas.length} ${rotas.length === 1 ? 'rota' : 'rotas'}`;
    const lbl = mount.querySelector<HTMLLabelElement>('label[for="muralInputRota"]');
    if (lbl) lbl.textContent = `Rota relacionada (${rotuloCat}, opcional)`;
    seletor.replaceChildren(
      new Option('Aviso geral (todo o catálogo)', ''),
      ...rotas.map((r) => new Option(r.nome, r.id)),
    );
    if (rotas.some((r) => r.id === previa)) seletor.value = previa;
    return;
  }
  mount.dataset.autor = portalState.sessao.conta.id;
  const rotuloCatInicial = `todo o catálogo — ${rotas.length} ${rotas.length === 1 ? 'rota' : 'rotas'}`;
  mount.innerHTML = `
    <form id="formMuralContribuir" class="portal-subbox portal-stack" novalidate>
      <strong>Enviar Aviso Comunitário para Moderação SMEB</strong>
      <div class="portal-grid-2">
        <div class="portal-field">
          <label for="muralInputTitulo">Título *</label>
          <input id="muralInputTitulo" type="text" maxlength="120" placeholder="Ex.: Ponto provisório na parada central" required />
        </div>
        <div class="portal-field">
          <label for="muralInputRota">Rota relacionada (${escapeHtmlPortal(rotuloCatInicial)}, opcional)</label>
          <select id="muralInputRota">
            <option value="">Aviso geral (todo o catálogo)</option>
            ${rotas.map((r) => `<option value="${escapeHtmlPortal(r.id)}">${escapeHtmlPortal(r.nome)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="portal-field">
        <label for="muralInputTexto">Mensagem *</label>
        <textarea id="muralInputTexto" rows="2" maxlength="800" placeholder="Descreva a informação útil para os colegas da rota..." required></textarea>
      </div>
      <div>
        <button type="submit" id="btnMuralEnviarMsg" class="btn-portal btn-portal-primary btn-portal-sm">Enviar para Moderação</button>
      </div>
    </form>
  `;

  $('formMuralContribuir')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const titulo = sanitizarTextoMural(($('muralInputTitulo') as HTMLInputElement | null)?.value, 120);
    const texto = sanitizarTextoMural(($('muralInputTexto') as HTMLTextAreaElement | null)?.value, 800);
    const rotaId = ($('muralInputRota') as HTMLSelectElement | null)?.value || null;
    if (titulo.length < 4 || texto.length < 8) {
      showToast('Informe um título com pelo menos 4 caracteres e uma mensagem com pelo menos 8.', true);
      return;
    }
    try {
      const res = await chamarTransportePublico('publicarMensagemMural', { titulo, texto, rotaId, categoria: 'COMUNITARIO' });
      showToast(String(res.mensagem || 'Mensagem enviada para moderação!'));
      ($('formMuralContribuir') as HTMLFormElement | null)?.reset();
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });
}

function aplicarSubViewRotasMural(sub: RotasMuralSubView): void {
  portalState.rotasMuralSubView = sub;
  document.querySelectorAll<HTMLButtonElement>('[data-rotas-mural-subview]').forEach((btn) => {
    const active = btn.dataset.rotasMuralSubview === sub;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const showRotas = sub === 'tudo' || sub === 'rotas';
  const showMural = sub === 'tudo' || sub === 'mural';
  $('rotasMapaSection')?.classList.toggle('hidden', !showRotas);
  $('catalogoRotasBox')?.classList.toggle('hidden', !showRotas);
  $('muralContribuirMount')?.classList.toggle('hidden', !showMural);
  $('muralAvisosBox')?.classList.toggle('hidden', !showMural);
  $('muralCategoriaBar')?.classList.toggle('hidden', !showMural);
  if (showRotas) {
    invalidarMapaParadasPortal();
  }
}

function filtrarAvisosPorCategoria(avisos: readonly AvisoMuralDTO[], cat: MuralCategoriaFiltro): AvisoMuralDTO[] {
  if (cat === 'TODOS') return [...avisos];
  if (cat === 'OFICIAIS') {
    return avisos.filter((a) => String(a.autor_papel || '').toUpperCase().includes('STAFF') || String(a.categoria || '').toUpperCase() === 'AVISO_GERAL');
  }
  if (cat === 'ALTERACAO_ROTA') {
    return avisos.filter((a) => ['ALTERACAO_ROTA', 'HORARIO', 'URGENTE'].includes(String(a.categoria || '').toUpperCase()));
  }
  return avisos.filter((a) => String(a.categoria || '').toUpperCase() === 'COMUNITARIO');
}

function usuarioEhFiscal(): boolean {
  return portalState.sessao?.conta.papel === 'FISCAL';
}

function paradasVisiveisNoMapa(
  snap: SnapshotCatalogoMural,
  rotasFiltradas: readonly RotaCatalogoDTO[],
): ParadaCatalogoDTO[] {
  const selecionada = portalState.rotaMapaSelecionadaId;
  if (selecionada && rotasFiltradas.some((r) => r.id === selecionada)) {
    return snap.paradas
      .filter((p) => p.rota_id === selecionada)
      .sort((a, b) => Number(a.ordem_rota || 0) - Number(b.ordem_rota || 0));
  }
  const rotasIds = new Set(rotasFiltradas.map((r) => r.id));
  const temFiltroTextoOuTurno = Boolean(
    ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value ||
      ($('rotasMuralBusca') as HTMLInputElement | null)?.value?.trim(),
  );
  return snap.paradas
    .filter((p) => {
      if (!p.rota_id) return !temFiltroTextoOuTurno;
      return rotasIds.has(p.rota_id);
    })
    .sort((a, b) => Number(a.ordem_rota || 0) - Number(b.ordem_rota || 0));
}

function descreverLocalParada(p: ParadaCatalogoDTO): string {
  const partes = [p.bairro, p.referencia].map((v) => String(v || '').trim()).filter(Boolean);
  return partes.length > 0 ? partes.join(' • ') : 'Ponto cadastrado no itinerário oficial SMEB';
}

function descreverMetaParada(p: ParadaCatalogoDTO, rotas: readonly RotaCatalogoDTO[]): string {
  const rota = p.rota_id ? rotas.find((r) => r.id === p.rota_id) : undefined;
  const turnos = Array.isArray(p.turnos) && p.turnos.length > 0 ? p.turnos : rota?.turnos || [];
  const turnoStr = turnos.length > 0 ? turnos.join(', ') : 'Turnos da rota';
  const ordemTxt = Number.isFinite(Number(p.ordem_rota)) ? `Ordem ${Number(p.ordem_rota)}` : 'Parada';
  return rota ? `${rota.codigo} • ${ordemTxt} • ${turnoStr}` : `${ordemTxt} • ${turnoStr}`;
}

function atualizarCartaoDetalheParada(
  parada: ParadaCatalogoDTO | null,
  rotas: readonly RotaCatalogoDTO[],
  indice = 0,
  total = 0,
): void {
  const titleEl = $('rotasMapaStopTitle');
  const badgeEl = $('rotasMapaStopBadge');
  const refEl = $('rotasMapaStopRef');
  const metaEl = $('rotasMapaStopMeta');
  if (!titleEl || !badgeEl || !refEl || !metaEl) return;

  if (!parada) {
    titleEl.textContent = 'Nenhum ponto de embarque selecionado';
    badgeEl.textContent = 'Mapa Carto';
    refEl.textContent = usuarioEhFiscal()
      ? 'Clique no mapa Carto para capturar coordenadas ou adicione um novo ponto.'
      : 'Selecione uma rota ou ponto de embarque para visualizar localização e turnos.';
    metaEl.textContent = 'Itinerário oficial SMEB';
    return;
  }

  titleEl.textContent = parada.nome;
  badgeEl.textContent = indice === 1 && total > 1
    ? 'Ponto inicial'
    : indice > 1 && indice === total
      ? 'Ponto final'
      : `Parada #${Number(parada.ordem_rota || indice || 1)}`;
  refEl.textContent = descreverLocalParada(parada);
  metaEl.textContent = descreverMetaParada(parada, rotas);
}

function selecionarParadaNoMapa(stopId: string, voarNoMapa = true): void {
  if (!catalogoMuralMemoria || !stopId) return;
  const turnoFiltro = ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value || '';
  const busca = ($('rotasMuralBusca') as HTMLInputElement | null)?.value || '';
  const rotasFiltradas = filtrarRotasCatalogo(catalogoMuralMemoria.rotas, turnoFiltro, busca);
  const paradas = paradasVisiveisNoMapa(catalogoMuralMemoria, rotasFiltradas);
  const idx = paradas.findIndex((p) => p.id === stopId);
  const parada = idx >= 0 ? paradas[idx] : paradas[0] || null;
  if (!parada) return;

  portalState.paradaMapaSelecionadaId = parada.id;
  document.querySelectorAll<HTMLElement>('[data-map-stop-row]').forEach((row) => {
    const active = row.dataset.mapStopRow === parada.id;
    row.classList.toggle('is-active', active);
    const btn = row.querySelector<HTMLButtonElement>('[data-map-stop-id]');
    if (btn) btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  atualizarCartaoDetalheParada(parada, catalogoMuralMemoria.rotas, idx + 1, paradas.length);
  atualizarMarcadoresMapaParadasPortal({
    paradas,
    rotas: catalogoMuralMemoria.rotas,
    rotaSelecionadaId: portalState.rotaMapaSelecionadaId,
    paradaSelecionadaId: parada.id,
    isFiscal: usuarioEhFiscal(),
    fitBounds: false,
  });
  if (voarNoMapa) {
    centralizarParadaNoMapaPortal(parada.id);
  }
}

interface ParadaFormDraft {
  id: string;
  nome: string;
  rotaId: string;
  bairro: string;
  referencia: string;
  ordemRota: number;
  turnos: string[];
  latitude: string;
  longitude: string;
}

let paradaDraftAtivo: ParadaFormDraft | null = null;
let paradaParaRemover: ParadaCatalogoDTO | null = null;

function popularSelectRotaModalParada(rotaSelecionada = ''): void {
  const sel = $('paradaRotaSelect') as HTMLSelectElement | null;
  if (!sel) return;
  const rotas = catalogoMuralMemoria?.rotas || portalState.rotas;
  sel.innerHTML =
    '<option value="">Sem vínculo exclusivo (geral)</option>' +
    rotas
      .map(
        (r) =>
          `<option value="${escapeHtmlPortal(r.id)}"${r.id === rotaSelecionada ? ' selected' : ''}>${escapeHtmlPortal(r.nome)} (${escapeHtmlPortal(r.codigo)})</option>`,
      )
      .join('');
}

function capturarDraftDoModalParada(): ParadaFormDraft {
  const turnos = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="paradaTurnos"]:checked')).map(
    (cb) => cb.value,
  );
  return {
    id: ($('paradaEditId') as HTMLInputElement | null)?.value || '',
    nome: ($('paradaNomeInput') as HTMLInputElement | null)?.value || '',
    rotaId: ($('paradaRotaSelect') as HTMLSelectElement | null)?.value || '',
    bairro: ($('paradaBairroInput') as HTMLInputElement | null)?.value || '',
    referencia: ($('paradaRefInput') as HTMLInputElement | null)?.value || '',
    ordemRota: Math.max(0, Number(($('paradaOrdemInput') as HTMLInputElement | null)?.value || '1') || 1),
    turnos,
    latitude: ($('paradaLatInput') as HTMLInputElement | null)?.value || '-5.634000',
    longitude: ($('paradaLngInput') as HTMLInputElement | null)?.value || '-35.428000',
  };
}

function fecharDialogSeguro(dlg: HTMLDialogElement | null): void {
  if (!dlg) return;
  if (typeof dlg.close === 'function' && dlg.open) {
    dlg.close();
  } else {
    dlg.removeAttribute('open');
  }
}

function abrirDialogSeguro(dlg: HTMLDialogElement | null): void {
  if (!dlg) return;
  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
}

function desativarModoCapturaMapa(): void {
  portalState.fiscalPickMode = false;
  definirModoCapturaMapaPortal(false);
  $('fiscalMapaPickBanner')?.classList.add('hidden');
}

function abrirModalParadaFiscal(opts?: {
  parada?: ParadaCatalogoDTO | null;
  coords?: { lat: number; lng: number } | null;
  draft?: ParadaFormDraft | null;
}): void {
  if (!usuarioEhFiscal()) {
    abrirModalLogin('FISCAL', { returnTab: 'rotas-mural' });
    return;
  }
  desativarModoCapturaMapa();
  const dlg = $('portalParadaDialog') as HTMLDialogElement | null;
  if (!dlg) return;

  const p = opts?.parada || null;
  const draft = opts?.draft || null;
  const rotaPadrao = draft?.rotaId ?? p?.rota_id ?? portalState.rotaMapaSelecionadaId ?? '';
  popularSelectRotaModalParada(rotaPadrao);

  const latVal =
    opts?.coords !== undefined && opts.coords !== null
      ? opts.coords.lat.toFixed(6)
      : draft?.latitude ?? (Number.isFinite(Number(p?.latitude)) ? Number(p?.latitude).toFixed(6) : '-5.634000');
  const lngVal =
    opts?.coords !== undefined && opts.coords !== null
      ? opts.coords.lng.toFixed(6)
      : draft?.longitude ?? (Number.isFinite(Number(p?.longitude)) ? Number(p?.longitude).toFixed(6) : '-35.428000');

  const editId = draft?.id ?? p?.id ?? '';
  ($('paradaEditId') as HTMLInputElement).value = editId;
  ($('portalParadaDialogTitle') as HTMLElement).textContent = editId
    ? 'Editar Ponto de Embarque'
    : 'Novo Ponto de Embarque';
  ($('paradaNomeInput') as HTMLInputElement).value = draft?.nome ?? p?.nome ?? '';
  ($('paradaRotaSelect') as HTMLSelectElement).value = rotaPadrao;
  ($('paradaBairroInput') as HTMLInputElement).value = draft?.bairro ?? p?.bairro ?? '';
  ($('paradaRefInput') as HTMLInputElement).value = draft?.referencia ?? p?.referencia ?? '';
  ($('paradaOrdemInput') as HTMLInputElement).value = String(draft?.ordemRota ?? p?.ordem_rota ?? 1);
  ($('paradaLatInput') as HTMLInputElement).value = latVal;
  ($('paradaLngInput') as HTMLInputElement).value = lngVal;

  const turnosAtivos = new Set((draft?.turnos ?? p?.turnos ?? ['MATUTINO']).map((t) => String(t).toUpperCase()));
  document.querySelectorAll<HTMLInputElement>('input[name="paradaTurnos"]').forEach((cb) => {
    cb.checked = turnosAtivos.has(cb.value);
  });

  informarNoFormulario('paradaFormFeedback', '');
  abrirDialogSeguro(dlg);
  $('paradaNomeInput')?.focus();
}

function abrirConfirmacaoRemoverParadaFiscal(paradaId: string): void {
  if (!usuarioEhFiscal()) {
    abrirModalLogin('FISCAL', { returnTab: 'rotas-mural' });
    return;
  }
  const parada = catalogoMuralMemoria?.paradas.find((p) => p.id === paradaId) || null;
  if (!parada) return;
  paradaParaRemover = parada;
  const nomeEl = $('paradaRemoverNome');
  if (nomeEl) nomeEl.textContent = parada.nome;
  informarNoFormulario('paradaRemoverFeedback', '');
  abrirDialogSeguro($('portalConfirmarRemoverParadaDialog') as HTMLDialogElement | null);
}

async function sincronizarCatalogoAposCrudParada(paradaIdFoco?: string): Promise<void> {
  if (catalogoMuralMemoria) {
    try {
      localStorage.setItem(OFFLINE_ROTAS_MURAL_KEY, JSON.stringify(catalogoMuralMemoria));
    } catch {
      // ignore storage quota
    }
    if (paradaIdFoco) {
      portalState.paradaMapaSelecionadaId = paradaIdFoco;
    }
    renderizarCatalogoEMural(catalogoMuralMemoria);
  }
  await Promise.allSettled([carregarCatalogoRotasEMural(true), carregarListasPublicas()]);
}

function montarModaisParadaFiscal(): void {
  if ($('portalParadaDialog')) return;

  const dlgForm = document.createElement('dialog');
  dlgForm.id = 'portalParadaDialog';
  dlgForm.className = 'portal-login-dialog portal-parada-dialog';
  dlgForm.setAttribute('aria-labelledby', 'portalParadaDialogTitle');
  dlgForm.innerHTML = `
    <article class="portal-login-dialog-card">
      <header class="portal-login-dialog-head">
        <div class="portal-login-head-ident">
          <span class="portal-login-head-icon" aria-hidden="true">${getPortalIconSvg('mapPin')}</span>
          <div>
            <span class="portal-login-eyebrow">FISCALIZAÇÃO EM CAMPO • MAPA CARTO</span>
            <h2 id="portalParadaDialogTitle">Novo Ponto de Embarque</h2>
          </div>
        </div>
        <button type="button" id="btnFecharPortalParadaDialog" class="portal-drawer-close-btn" aria-label="Fechar formulário de ponto de embarque">
          ${getPortalIconSvg('close')}
        </button>
      </header>
      <div class="portal-login-dialog-body">
        <form id="formFiscalParada" class="portal-stack" novalidate>
          <input type="hidden" id="paradaEditId" />
          <div class="portal-field">
            <label for="paradaNomeInput">Nome do Ponto de Embarque *</label>
            <input id="paradaNomeInput" type="text" maxlength="120" placeholder="Ex.: Praça da Matriz (Embarque Principal)" required />
          </div>
          <div class="portal-grid-2">
            <div class="portal-field">
              <label for="paradaRotaSelect">Rota Vinculada</label>
              <select id="paradaRotaSelect">
                <option value="">Sem vínculo exclusivo (geral)</option>
              </select>
            </div>
            <div class="portal-field">
              <label for="paradaOrdemInput">Ordem na Rota</label>
              <input id="paradaOrdemInput" type="number" min="0" max="999" step="1" value="1" />
            </div>
          </div>
          <div class="portal-grid-2">
            <div class="portal-field">
              <label for="paradaBairroInput">Bairro / Distrito</label>
              <input id="paradaBairroInput" type="text" maxlength="100" placeholder="Ex.: Centro" />
            </div>
            <div class="portal-field">
              <label for="paradaRefInput">Referência</label>
              <input id="paradaRefInput" type="text" maxlength="160" placeholder="Ex.: Em frente à Igreja Matriz" />
            </div>
          </div>
          <fieldset class="portal-fieldset">
            <legend>Turnos atendidos</legend>
            <div class="portal-check-row">
              <label class="portal-check"><input type="checkbox" name="paradaTurnos" value="MATUTINO" /> Matutino</label>
              <label class="portal-check"><input type="checkbox" name="paradaTurnos" value="VESPERTINO" /> Vespertino</label>
              <label class="portal-check"><input type="checkbox" name="paradaTurnos" value="NOTURNO" /> Noturno</label>
            </div>
          </fieldset>
          <div class="portal-grid-2">
            <div class="portal-field">
              <label for="paradaLatInput">Latitude *</label>
              <input id="paradaLatInput" type="text" inputmode="decimal" value="-5.634000" required />
            </div>
            <div class="portal-field">
              <label for="paradaLngInput">Longitude *</label>
              <input id="paradaLngInput" type="text" inputmode="decimal" value="-35.428000" required />
            </div>
          </div>
          <div class="portal-inline-actions">
            <button type="button" id="btnParadaEscolherNoMapa" class="btn-portal btn-portal-secondary btn-portal-sm">${getPortalIconSvg('crosshair')}Escolher no mapa Carto</button>
          </div>
          <div id="paradaFormFeedback" class="portal-inline-msg" role="status"></div>
          <div class="portal-inline-actions">
            <button type="button" id="btnCancelarParadaDialog" class="btn-portal btn-portal-ghost btn-portal-sm">Cancelar</button>
            <button type="submit" id="btnSalvarParadaFiscal" class="btn-portal btn-portal-primary btn-portal-sm">Salvar Ponto de Embarque</button>
          </div>
        </form>
      </div>
    </article>
  `;
  document.body.appendChild(dlgForm);

  const dlgRemover = document.createElement('dialog');
  dlgRemover.id = 'portalConfirmarRemoverParadaDialog';
  dlgRemover.className = 'portal-login-dialog';
  dlgRemover.setAttribute('aria-labelledby', 'portalRemoverParadaTitle');
  dlgRemover.innerHTML = `
    <article class="portal-login-dialog-card">
      <header class="portal-login-dialog-head">
        <div class="portal-login-head-ident">
          <span class="portal-login-head-icon" aria-hidden="true">${getPortalIconSvg('trash')}</span>
          <div>
            <span class="portal-login-eyebrow">CONFIRMAÇÃO FISCAL</span>
            <h2 id="portalRemoverParadaTitle">Remover Ponto de Embarque</h2>
          </div>
        </div>
        <button type="button" id="btnFecharRemoverParadaDialog" class="portal-drawer-close-btn" aria-label="Cancelar remoção">
          ${getPortalIconSvg('close')}
        </button>
      </header>
      <div class="portal-login-dialog-body portal-stack">
        <p>Deseja remover o ponto de embarque <strong id="paradaRemoverNome"></strong> do mapa público?</p>
        <p class="portal-muted">A remoção registra auditoria da ação fiscal e retira o ponto do catálogo ativo.</p>
        <div id="paradaRemoverFeedback" class="portal-inline-msg" role="status"></div>
        <div class="portal-inline-actions">
          <button type="button" id="btnCancelarRemoverParada" class="btn-portal btn-portal-ghost btn-portal-sm">Cancelar</button>
          <button type="button" id="btnConfirmarRemoverParada" class="btn-portal btn-portal-danger btn-portal-sm">${getPortalIconSvg('trash')}Confirmar Remoção</button>
        </div>
      </div>
    </article>
  `;
  document.body.appendChild(dlgRemover);

  dlgForm.addEventListener('click', (e) => {
    if (e.target === dlgForm) fecharDialogSeguro(dlgForm);
  });
  $('btnFecharPortalParadaDialog')?.addEventListener('click', () => fecharDialogSeguro(dlgForm));
  $('btnCancelarParadaDialog')?.addEventListener('click', () => fecharDialogSeguro(dlgForm));

  $('btnParadaEscolherNoMapa')?.addEventListener('click', () => {
    paradaDraftAtivo = capturarDraftDoModalParada();
    fecharDialogSeguro(dlgForm);
    portalState.fiscalPickMode = true;
    definirModoCapturaMapaPortal(true);
    $('fiscalMapaPickBanner')?.classList.remove('hidden');
    $('rotasMapaSection')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast('Clique no mapa Carto para capturar latitude e longitude.');
  });

  $('formFiscalParada')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!usuarioEhFiscal()) return;
    const btn = $('btnSalvarParadaFiscal') as HTMLButtonElement | null;
    if (btn?.disabled) return;

    const id = ($('paradaEditId') as HTMLInputElement | null)?.value.trim() || '';
    const nome = ($('paradaNomeInput') as HTMLInputElement | null)?.value.trim() || '';
    const rotaId = ($('paradaRotaSelect') as HTMLSelectElement | null)?.value || null;
    const bairro = ($('paradaBairroInput') as HTMLInputElement | null)?.value.trim() || null;
    const referencia = ($('paradaRefInput') as HTMLInputElement | null)?.value.trim() || null;
    const ordemRota = Math.max(0, Number(($('paradaOrdemInput') as HTMLInputElement | null)?.value || '1') || 1);
    const turnos = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="paradaTurnos"]:checked')).map(
      (cb) => cb.value,
    );
    const coordCheck = validarCoordenadasParada(
      ($('paradaLatInput') as HTMLInputElement | null)?.value,
      ($('paradaLngInput') as HTMLInputElement | null)?.value,
    );

    if (nome.length < 2) {
      informarNoFormulario('paradaFormFeedback', 'Informe o nome do ponto de embarque (mínimo 2 caracteres).', 'erro');
      $('paradaNomeInput')?.focus();
      return;
    }
    if (!coordCheck.ok || coordCheck.latitude === undefined || coordCheck.longitude === undefined) {
      informarNoFormulario('paradaFormFeedback', coordCheck.erro || 'Coordenadas geográficas inválidas.', 'erro');
      $('paradaLatInput')?.focus();
      return;
    }

    if (btn) btn.disabled = true;
    informarNoFormulario('paradaFormFeedback', 'Salvando ponto de embarque…');
    try {
      const modo = id ? 'ATUALIZAR' : 'CRIAR';
      const res = await chamarTransportePublico('gerenciarParadaFiscal', {
        modo,
        id: id || null,
        nome,
        bairro,
        referencia,
        rota_id: rotaId,
        ordem_rota: ordemRota,
        latitude: coordCheck.latitude,
        longitude: coordCheck.longitude,
        turnos,
      });

      const salva: ParadaCatalogoDTO = res.parada
        ? {
            id: String(res.parada.id || id || res.paradaId || crypto.randomUUID()),
            rota_id: res.parada.rota_id ?? rotaId,
            nome: String(res.parada.nome || nome),
            bairro: res.parada.bairro ?? bairro,
            referencia: res.parada.referencia ?? referencia,
            latitude: Number(res.parada.latitude ?? coordCheck.latitude),
            longitude: Number(res.parada.longitude ?? coordCheck.longitude),
            ordem_rota: Number(res.parada.ordem_rota ?? ordemRota),
            turnos: Array.isArray(res.parada.turnos) ? res.parada.turnos : turnos,
          }
        : {
            id: String(res.paradaId || id || crypto.randomUUID()),
            rota_id: rotaId,
            nome,
            bairro,
            referencia,
            latitude: coordCheck.latitude,
            longitude: coordCheck.longitude,
            ordem_rota: ordemRota,
            turnos,
          };

      if (catalogoMuralMemoria) {
        const idx = catalogoMuralMemoria.paradas.findIndex((p) => p.id === salva.id);
        if (idx >= 0) catalogoMuralMemoria.paradas[idx] = salva;
        else catalogoMuralMemoria.paradas.push(salva);
      }
      paradaDraftAtivo = null;
      fecharDialogSeguro(dlgForm);
      showToast(String(res.mensagem || 'Ponto de embarque salvo!'));
      await sincronizarCatalogoAposCrudParada(salva.id);
    } catch (err) {
      informarNoFormulario('paradaFormFeedback', (err as Error).message, 'erro');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  dlgRemover.addEventListener('click', (e) => {
    if (e.target === dlgRemover) fecharDialogSeguro(dlgRemover);
  });
  $('btnFecharRemoverParadaDialog')?.addEventListener('click', () => fecharDialogSeguro(dlgRemover));
  $('btnCancelarRemoverParada')?.addEventListener('click', () => fecharDialogSeguro(dlgRemover));
  $('btnConfirmarRemoverParada')?.addEventListener('click', async () => {
    if (!usuarioEhFiscal() || !paradaParaRemover) return;
    const btn = $('btnConfirmarRemoverParada') as HTMLButtonElement | null;
    if (btn?.disabled) return;
    const targetId = paradaParaRemover.id;
    if (btn) btn.disabled = true;
    informarNoFormulario('paradaRemoverFeedback', 'Removendo ponto de embarque…');
    try {
      const res = await chamarTransportePublico('gerenciarParadaFiscal', { modo: 'REMOVER', id: targetId });
      if (catalogoMuralMemoria) {
        catalogoMuralMemoria.paradas = catalogoMuralMemoria.paradas.filter((p) => p.id !== targetId);
      }
      if (portalState.paradaMapaSelecionadaId === targetId) {
        portalState.paradaMapaSelecionadaId = '';
      }
      paradaParaRemover = null;
      fecharDialogSeguro(dlgRemover);
      showToast(String(res.mensagem || 'Ponto de embarque removido!'));
      await sincronizarCatalogoAposCrudParada();
    } catch (err) {
      informarNoFormulario('paradaRemoverFeedback', (err as Error).message, 'erro');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

function limparFiltrosRotasMural(): void {
  const turnoEl = $('rotasMuralTurnoFilter') as HTMLSelectElement | null;
  const buscaEl = $('rotasMuralBusca') as HTMLInputElement | null;
  if (turnoEl) turnoEl.value = '';
  if (buscaEl) buscaEl.value = '';
  portalState.rotaMapaSelecionadaId = '';
  portalState.paradaMapaSelecionadaId = '';
  if (catalogoMuralMemoria) {
    renderizarCatalogoEMural(catalogoMuralMemoria);
  }
}

function atualizarFaixaStatusRotasMural(
  snap: SnapshotCatalogoMural,
  rotasFiltradas: readonly RotaCatalogoDTO[],
  paradasVisiveis: readonly ParadaCatalogoDTO[],
  avisosVigentes: readonly AvisoMuralDTO[],
): void {
  const statusEl = $('rotasMuralStatusModo');
  const turnoFiltro = ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value || '';
  const buscaFiltro = ($('rotasMuralBusca') as HTMLInputElement | null)?.value?.trim() || '';
  const filtroAtivo = Boolean(turnoFiltro || buscaFiltro || portalState.rotaMapaSelecionadaId);
  $('btnLimparFiltrosRotasMural')?.classList.toggle('hidden', !filtroAtivo);

  if (!statusEl) return;
  const rCat = snap.rotas.length;
  const pCat = snap.paradas.length;
  const aCat = avisosVigentes.length;
  const rExib = rotasFiltradas.length;
  const pExib = paradasVisiveis.length;

  statusEl.dataset.catalogoRotas = String(rCat);
  statusEl.dataset.exibindoRotas = String(rExib);
  statusEl.dataset.catalogoParadas = String(pCat);
  statusEl.dataset.exibindoParadas = String(pExib);

  const resumoCat = `Catálogo: ${rCat} ${rCat === 1 ? 'rota' : 'rotas'} · ${pCat} ${pCat === 1 ? 'parada' : 'paradas'} · ${aCat} ${aCat === 1 ? 'aviso' : 'avisos'}`;
  const resumoExib = `Exibindo: ${rExib} ${rExib === 1 ? 'rota' : 'rotas'} · ${pExib} ${pExib === 1 ? 'parada' : 'paradas'}${filtroAtivo ? ' (filtro ativo)' : ''}`;
  const sufixo = portalState.catalogoOrigemRotulo ? ` · ${portalState.catalogoOrigemRotulo}` : '';
  statusEl.textContent = `${resumoCat} | ${resumoExib}${sufixo}`;
}

function sincronizarPainelMapaParadas(
  snap: SnapshotCatalogoMural,
  rotasFiltradas: readonly RotaCatalogoDTO[],
  fitBounds = false,
): ParadaCatalogoDTO[] {
  const isFiscal = usuarioEhFiscal();
  const rotaSelect = $('rotasMapaRotaSelect') as HTMLSelectElement | null;
  if (portalState.rotaMapaSelecionadaId && !rotasFiltradas.some((r) => r.id === portalState.rotaMapaSelecionadaId)) {
    portalState.rotaMapaSelecionadaId = '';
  }

  const turnoFiltro = ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value || '';
  const buscaFiltro = ($('rotasMuralBusca') as HTMLInputElement | null)?.value?.trim() || '';
  const filtroAtivo = Boolean(turnoFiltro || buscaFiltro || portalState.rotaMapaSelecionadaId);

  const rotaAtiva = portalState.rotaMapaSelecionadaId
    ? rotasFiltradas.find((r) => r.id === portalState.rotaMapaSelecionadaId) || null
    : null;

  if (rotaSelect) {
    const labelTodas = filtroAtivo
      ? `Todas as rotas exibidas (${rotasFiltradas.length} de ${snap.rotas.length} no catálogo)`
      : `Todas as rotas do catálogo (${snap.rotas.length})`;
    rotaSelect.innerHTML =
      `<option value="">${escapeHtmlPortal(labelTodas)}</option>` +
      rotasFiltradas
        .map(
          (r) =>
            `<option value="${escapeHtmlPortal(r.id)}"${r.id === portalState.rotaMapaSelecionadaId ? ' selected' : ''}>${escapeHtmlPortal(r.nome)} (${escapeHtmlPortal(r.codigo)})</option>`,
        )
        .join('');
  }

  const paradasVisiveis = paradasVisiveisNoMapa(snap, rotasFiltradas);
  const selecionada =
    paradasVisiveis.find((p) => p.id === portalState.paradaMapaSelecionadaId) || paradasVisiveis[0] || null;
  portalState.paradaMapaSelecionadaId = selecionada?.id || '';

  const headingTitle = $('rotasMapaHeadingTitle');
  const headingSub = $('rotasMapaHeadingSub');
  const countPill = $('rotasMapaCountPill');
  const sidebarPill = $('rotasSidebarCountPill');
  if (headingTitle) {
    headingTitle.textContent = rotaAtiva ? rotaAtiva.nome : 'Mapa de Rotas & Pontos de Embarque';
  }
  if (headingSub) {
    const od = rotaAtiva ? [rotaAtiva.origem, rotaAtiva.destino].filter(Boolean).join(' → ') : '';
    headingSub.textContent = od || 'Mapa Carto oficial dos pontos de embarque da SMEB Ceará-Mirim';
  }
  const countTxt = filtroAtivo
    ? `Exibindo ${paradasVisiveis.length} de ${snap.paradas.length} ${snap.paradas.length === 1 ? 'parada' : 'paradas'}`
    : `${paradasVisiveis.length} ${paradasVisiveis.length === 1 ? 'parada' : 'paradas'}`;
  if (countPill) countPill.textContent = rotaAtiva ? `${rotaAtiva.codigo} • ${countTxt}` : countTxt;
  if (sidebarPill) {
    sidebarPill.textContent = rotaAtiva
      ? rotaAtiva.codigo
      : filtroAtivo
        ? `${rotasFiltradas.length} de ${snap.rotas.length} ${snap.rotas.length === 1 ? 'rota' : 'rotas'}`
        : `${rotasFiltradas.length} ${rotasFiltradas.length === 1 ? 'rota' : 'rotas'}`;
  }

  $('fiscalMapaToolbar')?.classList.toggle('hidden', !isFiscal);
  if (!isFiscal) {
    desativarModoCapturaMapa();
  }

  const listEl = $('rotasParadasList');
  if (listEl) {
    if (paradasVisiveis.length === 0) {
      if (filtroAtivo && snap.paradas.length > 0) {
        listEl.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('mapPin')}</span><p>Nenhum ponto exibido para o filtro atual (${snap.paradas.length} no catálogo).</p><button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-limpar-filtros-rotas="1">Limpar filtros</button></div>`;
        listEl.querySelector<HTMLButtonElement>('[data-limpar-filtros-rotas]')?.addEventListener('click', limparFiltrosRotasMural);
      } else {
        listEl.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('mapPin')}</span><p>Nenhum ponto de embarque cadastrado para o filtro atual.</p></div>`;
      }
    } else {
      listEl.innerHTML = paradasVisiveis
        .map((p, idx) => {
          const active = p.id === portalState.paradaMapaSelecionadaId;
          const rotaParada = p.rota_id ? snap.rotas.find((r) => r.id === p.rota_id) : undefined;
          const locParts = [rotaParada?.codigo, p.bairro, p.referencia].filter(Boolean);
          const loc = locParts.join(' • ');
          return `
            <div class="portal-stop-list-row${active ? ' is-active' : ''}" data-map-stop-row="${escapeHtmlPortal(p.id)}">
              <button
                type="button"
                class="portal-stop-list-item${active ? ' is-active' : ''}"
                data-map-stop-id="${escapeHtmlPortal(p.id)}"
                aria-pressed="${active ? 'true' : 'false'}"
              >
                <span class="portal-stop-list-copy">
                  <span class="portal-stop-list-name">${idx + 1}. ${escapeHtmlPortal(p.nome)}</span>
                  ${loc ? `<span class="portal-muted portal-stop-list-sub">${escapeHtmlPortal(loc)}</span>` : ''}
                </span>
                <span class="portal-code-pill">#${Number(p.ordem_rota || idx + 1)}</span>
              </button>
              ${
                isFiscal
                  ? `<div class="portal-stop-row-actions">
                      <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-fiscal-editar-parada="${escapeHtmlPortal(p.id)}" aria-label="${escapeHtmlPortal(`Editar ponto ${p.nome}`)}">${getPortalIconSvg('edit')}<span>Editar</span></button>
                      <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm is-danger" data-fiscal-remover-parada="${escapeHtmlPortal(p.id)}" aria-label="${escapeHtmlPortal(`Remover ponto ${p.nome}`)}">${getPortalIconSvg('trash')}<span>Remover</span></button>
                    </div>`
                  : ''
              }
            </div>
          `;
        })
        .join('');
    }
  }

  const idxAtivo = selecionada ? paradasVisiveis.findIndex((p) => p.id === selecionada.id) : -1;
  atualizarCartaoDetalheParada(selecionada, snap.rotas, idxAtivo + 1, paradasVisiveis.length);

  void inicializarMapaParadasPortal('mapaParadasPortal', {
    onSelectParada: (paradaId) => selecionarParadaNoMapa(paradaId, false),
    onMapClick: (coords) => {
      portalState.ultimoCliqueMapa = coords;
      const coordLive = $('portalMapaCoordLive');
      if (coordLive) {
        coordLive.textContent = `Lat: ${coords.lat.toFixed(6)} | Lng: ${coords.lng.toFixed(6)}`;
      }
      $('btnFiscalUsarClique')?.classList.remove('hidden');
      if (portalState.fiscalPickMode) {
        const draft = paradaDraftAtivo;
        desativarModoCapturaMapa();
        abrirModalParadaFiscal({ coords, draft });
        showToast('Coordenadas capturadas do mapa Carto!');
      }
    },
    onEditarParada: (paradaId) => {
      const parada = catalogoMuralMemoria?.paradas.find((p) => p.id === paradaId) || null;
      if (parada) abrirModalParadaFiscal({ parada });
    },
    onRemoverParada: (paradaId) => abrirConfirmacaoRemoverParadaFiscal(paradaId),
    onCopyCoords: async (coordsText) => {
      try {
        await navigator.clipboard?.writeText?.(coordsText);
        showToast(`Coordenadas copiadas: ${coordsText}`);
      } catch {
        showToast(`Coordenadas: ${coordsText}`);
      }
    },
  }).then((res) => {
    portalState.mapaCartoPronto = res.pronto;
    portalState.mapaCartoStatusMsg = res.motivo || '';
    const mapStatusEl = $('mapaParadasPortalStatus');
    if (mapStatusEl) {
      mapStatusEl.textContent = res.pronto
        ? isFiscal
          ? 'Mapa Carto ativo • Modo Fiscal: clique no mapa para capturar coordenadas ou edite os marcadores.'
          : 'Mapa Carto ativo • Clique em qualquer marcador ou item da lista para ver os detalhes.'
        : res.motivo || '';
    }
    if (res.pronto && catalogoMuralMemoria) {
      const rotasAtualizadas = filtrarRotasCatalogo(
        catalogoMuralMemoria.rotas,
        ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value || '',
        ($('rotasMuralBusca') as HTMLInputElement | null)?.value || '',
      );
      atualizarMarcadoresMapaParadasPortal({
        paradas: paradasVisiveisNoMapa(catalogoMuralMemoria, rotasAtualizadas),
        rotas: catalogoMuralMemoria.rotas,
        rotaSelecionadaId: portalState.rotaMapaSelecionadaId,
        paradaSelecionadaId: portalState.paradaMapaSelecionadaId,
        isFiscal: usuarioEhFiscal(),
        fitBounds,
      });
    }
  });
  return paradasVisiveis;
}

function renderizarCatalogoEMural(snap: SnapshotCatalogoMural): void {
  const avisosBox = $('muralAvisosBox');
  const rotasBox = $('catalogoRotasBox');
  const turnoFiltro = ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value || '';
  const busca = ($('rotasMuralBusca') as HTMLInputElement | null)?.value || '';

  const avisosVigentes = filtrarAvisosMuralVigentes(snap.avisos);
  const avisosOrdenados = filtrarAvisosPorCategoria(ordenarAvisosMural(avisosVigentes), portalState.muralCategoriaFiltro);
  if (avisosBox) {
    if (avisosOrdenados.length === 0) {
      avisosBox.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('megaphone')}</span><p>Nenhum aviso publicado no mural no momento.</p></div>`;
    } else {
      avisosBox.innerHTML = `
        <div class="portal-stack">
          <div class="portal-section-subhead">
            <h3>Mural de Avisos</h3>
            <span class="portal-badge badge-info">${avisosOrdenados.length} ${avisosOrdenados.length === 1 ? 'aviso' : 'avisos'}</span>
          </div>
          ${avisosOrdenados
            .map((a) => {
              const origemRotulo = rotuloOrigemCalendarioAviso(a.origem_calendario);
              const rotasAfetadas = Array.isArray(a.rotas_afetadas) ? a.rotas_afetadas : [];
              const retornoLabel = a.operacao_volta_normal_em && Number.isFinite(Date.parse(a.operacao_volta_normal_em))
                ? new Date(a.operacao_volta_normal_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                : '';
              return `
            <article class="mural-aviso-card ${a.fixado ? 'mural-fixado' : ''}" data-aviso-id="${escapeHtmlPortal(a.id)}">
              <div class="mural-aviso-head">
                <strong class="mural-aviso-title">${a.fixado ? '[FIXADO] ' : ''}${escapeHtmlPortal(a.titulo)}</strong>
                <div class="portal-inline-actions">
                  ${origemRotulo ? `<span class="portal-badge badge-info" data-origem-calendario="${escapeHtmlPortal(a.origem_calendario || '')}">${escapeHtmlPortal(origemRotulo)}</span>` : ''}
                  <span class="portal-badge ${a.categoria === 'URGENTE' ? 'badge-err' : 'badge-ok'}">${escapeHtmlPortal(a.categoria)}</span>
                </div>
              </div>
              <p class="mural-aviso-body">${escapeHtmlPortal(a.texto)}</p>
              ${
                rotasAfetadas.length > 0 || retornoLabel
                  ? `<div class="portal-inline-actions" style="flex-wrap:wrap; margin-top:6px;">
                      ${rotasAfetadas.map((r) => `<span class="portal-code-pill" data-rota-afetada="${escapeHtmlPortal(r.codigo)}">${escapeHtmlPortal(r.codigo)} • ${escapeHtmlPortal(r.nome)}</span>`).join('')}
                      ${retornoLabel ? `<span class="portal-muted" style="font-size:0.78rem;">Retorno previsto: ${escapeHtmlPortal(retornoLabel)}</span>` : ''}
                    </div>`
                  : ''
              }
              <div class="mural-aviso-foot">
                <span class="portal-muted mural-aviso-meta">${escapeHtmlPortal(a.autor_exibicao)}${a.rota_nome ? ` • ${escapeHtmlPortal(a.rota_nome)}` : ''}</span>
                <div class="portal-inline-actions">
                  <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm mural-btn-voto" data-voto-aviso="${escapeHtmlPortal(a.id)}" data-voto-tipo="POSITIVO">Útil (${Number(a.votos_positivos || 0)})</button>
                  <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm mural-btn-voto" data-voto-aviso="${escapeHtmlPortal(a.id)}" data-voto-tipo="NEGATIVO">Atenção (${Number(a.votos_negativos || 0)})</button>
                </div>
              </div>
            </article>
          `;
            })
            .join('')}
        </div>
      `;

      avisosBox.querySelectorAll<HTMLButtonElement>('.mural-btn-voto').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const avisoId = btn.dataset.votoAviso || '';
          const tipoVoto = btn.dataset.votoTipo || 'POSITIVO';
          try {
            const res = await chamarTransportePublico('votarAvisoMural', { avisoId, tipoVoto });
            if (catalogoMuralMemoria) {
              const target = catalogoMuralMemoria.avisos.find((x) => x.id === avisoId);
              if (target) {
                target.votos_positivos = Number(res.votosPositivos ?? target.votos_positivos);
                target.votos_negativos = Number(res.votosNegativos ?? target.votos_negativos);
                renderizarCatalogoEMural(catalogoMuralMemoria);
              }
            }
          } catch (err) {
            showToast((err as Error).message, true);
          }
        });
      });
    }
  }

  const filtroAtivo = Boolean(turnoFiltro || busca.trim() || portalState.rotaMapaSelecionadaId);
  const rotasFiltradas = filtrarRotasCatalogo(snap.rotas, turnoFiltro, busca);
  const paradasMapa = agruparParadasPorRota(snap.paradas);
  const paradasVisiveis = sincronizarPainelMapaParadas(snap, rotasFiltradas, true);
  atualizarFaixaStatusRotasMural(snap, rotasFiltradas, paradasVisiveis, avisosVigentes);

  if (rotasBox) {
    if (rotasFiltradas.length === 0) {
      if (filtroAtivo && snap.rotas.length > 0) {
        rotasBox.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('route')}</span><p>Nenhuma rota exibida para o filtro selecionado (${snap.rotas.length} no catálogo).</p><button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-limpar-filtros-rotas="1">Limpar filtros</button></div>`;
        rotasBox.querySelector<HTMLButtonElement>('[data-limpar-filtros-rotas]')?.addEventListener('click', limparFiltrosRotasMural);
      } else {
        rotasBox.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('route')}</span><p>Nenhuma rota encontrada para o filtro selecionado.</p></div>`;
      }
    } else {
      const tituloRotas = filtroAtivo
        ? `Rotas exibidas (${rotasFiltradas.length} de ${snap.rotas.length} no catálogo)`
        : `Rotas Disponíveis (${rotasFiltradas.length})`;
      rotasBox.innerHTML = `
        <div class="portal-stack">
          <div class="portal-section-subhead">
            <h3>${tituloRotas}</h3>
          </div>
          <div class="portal-rotas-grid">
            ${rotasFiltradas
              .map((r) => {
                const paradasRota = paradasMapa.get(r.id) || [];
                const isSelecionada = r.id === portalState.rotaMapaSelecionadaId;
                return `
                  <article class="rota-catalogo-card">
                    <div class="rota-catalogo-head">
                      <div class="rota-catalogo-title-wrap">
                        <strong>${escapeHtmlPortal(r.nome)}</strong>
                        <span class="portal-code-pill">${escapeHtmlPortal(r.codigo)}</span>
                      </div>
                      <span class="portal-badge badge-ok">${escapeHtmlPortal((r.turnos || []).join(', ') || 'Turno a definir')}</span>
                    </div>
                    <div class="rota-meta-rows">
                      ${
                        r.origem || r.destino
                          ? `<p class="portal-muted rota-meta-item">${getPortalIconSvg('mapPin')}<span>${r.origem ? `Origem: ${escapeHtmlPortal(r.origem)}` : ''}${r.origem && r.destino ? ' • ' : ''}${r.destino ? `Destino: ${escapeHtmlPortal(r.destino)}` : ''}</span></p>`
                          : ''
                      }
                      <p class="portal-muted rota-meta-item">${getPortalIconSvg('calendar')}<span>Dias: ${escapeHtmlPortal((r.dias_semana || []).join(', ') || 'Seg–Sex')}</span></p>
                    </div>
                    ${
                      paradasRota.length > 0
                        ? `<p class="rota-paradas-line"><strong>Paradas (${paradasRota.length}):</strong> ${paradasRota.map((p) => escapeHtmlPortal(p.nome)).join(' → ')}</p>`
                        : '<p class="portal-muted">Sem paradas cadastradas para esta linha.</p>'
                    }
                    <div class="rota-catalogo-foot">
                      <button type="button" class="btn-portal ${isSelecionada ? 'btn-portal-secondary' : 'btn-portal-ghost'} btn-portal-sm" data-mapa-select-rota="${escapeHtmlPortal(r.id)}">${getPortalIconSvg('route')}${isSelecionada ? 'Exibindo no mapa' : 'Ver no mapa'}</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }
  }

  renderizarContribuicaoMural(snap.rotas);
  aplicarSubViewRotasMural(portalState.rotasMuralSubView);
}

async function carregarCatalogoRotasEMural(forcarRede = false): Promise<void> {
  const statusEl = $('rotasMuralStatusModo');
  const snapLocal = lerCatalogoMuralOffline();
  if (forcarRede || navigator.onLine !== false) {
    try {
      const res = await chamarTransportePublico('obterCatalogoRotasEMural', {});
      const snap: SnapshotCatalogoMural = {
        atualizadoEm: String(res.atualizado_em || new Date().toISOString()),
        rotas: Array.isArray(res.rotas) ? res.rotas : [],
        paradas: Array.isArray(res.paradas) ? res.paradas : [],
        avisos: filtrarAvisosMuralVigentes(Array.isArray(res.avisos) ? res.avisos : []),
      };
      catalogoMuralMemoria = snap;
      let salvo = false;
      try {
        const json = JSON.stringify(snap);
        localStorage.setItem(OFFLINE_ROTAS_MURAL_KEY, json);
        salvo = localStorage.getItem(OFFLINE_ROTAS_MURAL_KEY) === json;
      } catch {
        // O catálogo em memória continua disponível nesta sessão.
      }
      portalState.catalogoOrigemRotulo = salvo
        ? 'Catálogo salvo para consulta offline.'
        : 'Consulta online. A cópia offline não foi atualizada.';
      renderizarCatalogoEMural(snap);
      return;
    } catch (err) {
      if (snapLocal) {
        catalogoMuralMemoria = snapLocal;
        portalState.catalogoOrigemRotulo = `Sem atualização. Cópia de ${new Date(snapLocal.atualizadoEm).toLocaleString('pt-BR')}.`;
        renderizarCatalogoEMural(snapLocal);
        return;
      }
    }
  }
  if (snapLocal) {
    catalogoMuralMemoria = snapLocal;
    portalState.catalogoOrigemRotulo = `Sem internet. Cópia de ${new Date(snapLocal.atualizadoEm).toLocaleString('pt-BR')}.`;
    renderizarCatalogoEMural(snapLocal);
  } else if (statusEl) {
    portalState.catalogoOrigemRotulo = '';
    statusEl.textContent = 'Conecte-se ao menos uma vez para carregar e salvar as rotas disponíveis offline.';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const out = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    out[i] = rawData.charCodeAt(i);
  }
  return out;
}

async function atualizarEstadoPushVapid(): Promise<void> {
  const txt = $('pushVapidStatusText');
  const btn = $('btnPushVapidToggle') as HTMLButtonElement | null;
  const sessao = portalState.sessao;
  if (!sessao || !txt || !btn) return;
  btn.disabled = true;
  try {
    const st = await chamarTransportePublico('gerenciarPushVapid', { modo: 'status' });
    if (sessao !== portalState.sessao || !btn.isConnected) return;
    const ativas = Number(st.inscricoesAtivas || 0);
    const inscrito = ativas > 0;
    txt.textContent = inscrito
      ? `${ativas} ${ativas === 1 ? 'assinatura registrada' : 'assinaturas registradas'} neste perfil. O recebimento no aparelho depende do envio.`
      : st.vapidConfigurado
        ? 'Ative os alertas para registrar este navegador.'
        : 'A inscrição para alertas aguarda configuração. Os comunicados ficam disponíveis no painel.';
    btn.dataset.pushAtivo = inscrito ? '1' : '0';
    const rotulo = btn.querySelector('[data-push-label]');
    if (rotulo) rotulo.textContent = inscrito ? 'Desativar alertas do perfil' : 'Ativar alertas';
    btn.disabled = !inscrito && !st.vapidConfigurado;
  } catch {
    if (sessao !== portalState.sessao || !btn.isConnected) return;
    txt.textContent = 'Não foi possível consultar as assinaturas. Os comunicados ficam disponíveis no painel.';
    btn.disabled = false;
  }
}

async function ativarOuAlternarPushVapid(): Promise<void> {
  const txt = $('pushVapidStatusText');
  const btn = $('btnPushVapidToggle') as HTMLButtonElement | null;
  const sessao = portalState.sessao;
  if (!sessao || !btn || btn.disabled) return;
  const mesmaVisualizacao = () => sessao === portalState.sessao && btn.isConnected;
  const revogar = btn.dataset.pushAtivo === '1';
  let atualizarEstado = false;
  btn.disabled = true;
  try {
    const st = await chamarTransportePublico('gerenciarPushVapid', { modo: 'status' });
    if (!mesmaVisualizacao()) return;
    if (revogar) {
      if (Number(st.inscricoesAtivas || 0) > 0) {
        await chamarTransportePublico('gerenciarPushVapid', { modo: 'revogar' });
      }
      atualizarEstado = true;
      return;
    }

    if (!st.vapidPublicKey) {
      atualizarEstado = true;
      return;
    }

    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      if (txt) txt.textContent = 'Este navegador não suporta Push API; os comunicados permanecem disponíveis abaixo.';
      showToast('Navegador sem Push API — acompanhe os comunicados no painel.');
      return;
    }

    const perm = await Notification.requestPermission();
    if (!mesmaVisualizacao()) return;
    if (perm !== 'granted') {
      showToast('Permissão de notificação negada pelo navegador.', true);
      return;
    }

    const reg = await navigator.serviceWorker.ready;
    if (!mesmaVisualizacao()) return;
    const keyBytes = urlBase64ToUint8Array(String(st.vapidPublicKey));
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    });
    if (!mesmaVisualizacao()) return;
    const subJson = sub.toJSON();
    const checkSub = validarSubscriptionWebPushVapid(subJson);
    if (!checkSub.ok) {
      showToast(checkSub.erro || 'Subscription VAPID inválida.', true);
      return;
    }
    await chamarTransportePublico('gerenciarPushVapid', { modo: 'registrar', subscription: subJson });
    if (!mesmaVisualizacao()) return;
    showToast('Assinatura deste navegador registrada.');
    atualizarEstado = true;
  } catch (err) {
    if (mesmaVisualizacao()) showToast((err as Error).message, true);
  } finally {
    if (mesmaVisualizacao()) {
      if (atualizarEstado) await atualizarEstadoPushVapid();
      else btn.disabled = false;
    }
  }
}

function rotuloEntregaComunicado(canal: unknown, estado: unknown): string {
  switch (estado) {
    case 'REGISTRADO': return canal === 'PORTAL_MURAL' ? 'Publicado no painel' : 'Comunicado registrado';
    case 'ENVIADO': return 'Envio registrado';
    case 'LIDO': return 'Leitura registrada';
    case 'FALHA': return 'Falha no envio';
    default: return 'Estado de envio indisponível';
  }
}

function rotuloPushComunicado(estado: unknown): string {
  switch (estado) {
    case 'RECEBIDO': return 'Alerta exibido no aparelho';
    case 'ACEITO': return 'Alerta aceito pelo serviço de envio';
    case 'PENDENTE': return 'Alerta aguardando envio';
    case 'FALHA': return 'Alerta não entregue';
    default: return '';
  }
}

async function carregarNotificacoesHeaderSobDemanda(): Promise<void> {
  const sessao = obterSessaoCampoLocal();
  if (!sessao?.conta.estudanteId || portalState.notificacoesCarregando) return;
  portalState.notificacoesCarregando = true;
  renderizarPopoverNotificacoes();
  try {
    const res = await chamarTransportePublico('listarNotificacoesEstudante', {});
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    portalState.notificacoes = Array.isArray(res.notificacoes) ? res.notificacoes : [];
    portalState.notificacoesCarregadas = true;
  } catch {
    // silencioso no popover do header
  } finally {
    portalState.notificacoesCarregando = false;
    renderizarPopoverNotificacoes();
  }
}

async function carregarNotificacoesEstudantePainel(): Promise<void> {
  const listaBox = $('contaNotificacoesLista');
  const status = $('contaNotificacoesStatus');
  const atualizar = $('btnContaNotificacoesAtualizar') as HTMLButtonElement | null;
  const sessao = obterSessaoCampoLocal();
  if (!listaBox || !status || !atualizar || atualizar.disabled || !sessao?.conta.estudanteId) return;
  atualizar.disabled = true;
  listaBox.setAttribute('aria-busy', 'true');
  status.textContent = 'Buscando comunicados…';
  const painelAtivo = () => obterSessaoCampoLocal()?.token === sessao.token && listaBox.isConnected;
  try {
    const res = await chamarTransportePublico('listarNotificacoesEstudante', {});
    if (!painelAtivo()) return;
    const lista = Array.isArray(res.notificacoes) ? res.notificacoes : [];
    portalState.notificacoes = lista;
    portalState.notificacoesCarregadas = true;
    renderizarPopoverNotificacoes();
    status.textContent = lista.length === 0 ? 'Nenhum comunicado para sua inscrição até o momento.'
      : lista.length === 1 ? '1 comunicado' : `${lista.length} comunicados`;
    listaBox.innerHTML = lista.map((n: Record<string, unknown>) => {
      const data = new Date(String(n.criado_em || ''));
      const dataValida = Number.isFinite(data.getTime());
      const push = rotuloPushComunicado(n.push_estado);
      return `
        <li>
          <article class="notif-card">
            <header class="notif-card-header">
              <h4>${escapeHtmlPortal(String(n.titulo || 'Comunicado SMEB'))}</h4>
              ${dataValida ? `<time class="portal-muted" datetime="${data.toISOString()}">${formatoDataHoraPortal.format(data)}</time>` : ''}
            </header>
            <p class="notif-card-message">${escapeHtmlPortal(String(n.mensagem || ''))}</p>
            <footer class="notif-card-status">
              <span class="portal-badge">${rotuloEntregaComunicado(n.canal || 'PORTAL_MURAL', n.status_entrega)}</span>
              ${push ? `<span class="portal-muted">${push}</span>` : ''}
            </footer>
          </article>
        </li>`;
    }).join('');
  } catch (err) {
    if (!painelAtivo()) return;
    if ([401, 403].includes((err as { status?: number }).status || 0)) listaBox.replaceChildren();
    status.textContent = listaBox.childElementCount
      ? 'Falha ao atualizar. Exibindo os comunicados já carregados.'
      : 'Não foi possível carregar os comunicados. Tente atualizar.';
  } finally {
    if (painelAtivo()) {
      atualizar.disabled = false;
      listaBox.setAttribute('aria-busy', 'false');
    }
  }
}

function registrarServiceWorkerPortal(): void {
  if (!('serviceWorker' in navigator)) {
    portalState.swStatus = 'Indisponível neste contexto';
    return;
  }
  navigator.serviceWorker
    .register('./sw.js', { scope: './' })
    .then((reg) => {
      portalState.swStatus = reg.active ? 'Ativo' : 'Instalando';
      atualizarStatusSistemaAjustes();
      reg.addEventListener('updatefound', () => {
        const nextSw = reg.installing;
        if (!nextSw) return;
        nextSw.addEventListener('statechange', () => {
          if (nextSw.state === 'installed' && navigator.serviceWorker.controller) {
            portalState.swWaiting = nextSw;
            portalState.swStatus = 'Atualização disponível';
            $('portalSwBanner')?.classList.remove('hidden');
            atualizarStatusSistemaAjustes();
          }
        });
      });
    })
    .catch(() => {
      portalState.swStatus = 'Sem registro ativo';
    });

  $('btnAdiarAtualizacao')?.addEventListener('click', () => {
    const btnUpd = $('btnPortalSwAtualizar');
    if (btnUpd) {
      delete btnUpd.dataset.confirmUpdate;
      btnUpd.textContent = 'Atualizar agora';
    }
    $('portalSwBanner')?.classList.add('hidden');
  });
  $('btnPortalSwAtualizar')?.addEventListener('click', () => {
    const btnUpd = $('btnPortalSwAtualizar');
    const temRascunho = Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('#viewInscricao input[type="text"], #viewInscricao input[type="email"], #viewResgate input[type="text"]'),
    ).some((el) => el.value.trim().length > 0);
    if (temRascunho && btnUpd && btnUpd.dataset.confirmUpdate !== '1') {
      btnUpd.dataset.confirmUpdate = '1';
      btnUpd.textContent = 'Atualizar e descartar rascunho';
      showToast('Há dados preenchidos no formulário. Conclua o envio ou clique novamente para atualizar.', false);
      return;
    }
    portalState.swWaiting?.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  });
}

function bindEventos(): void {
  $('portalToast')?.addEventListener('click', () => {
    window.clearTimeout(toastTimer);
    $('portalToast')?.classList.add('hidden');
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('#portalContraste')) {
      const high = document.documentElement.dataset.contrast !== 'high';
      if (high) document.documentElement.dataset.contrast = 'high';
      else delete document.documentElement.dataset.contrast;
      $('portalContraste')?.setAttribute('aria-pressed', String(high));
      sincronizarMetasTemaPortal();
      try { localStorage.setItem('olympos_transporte_contrast', high ? '1' : '0'); } catch { /* Só nesta sessão. */ }
      return;
    }
    const themeBtn = target.closest<HTMLButtonElement>('[data-theme-choice]');
    if (themeBtn) {
      const choice: PortalTheme = themeBtn.dataset.themeChoice === 'dark' ? 'dark' : 'light';
      aplicarTema(choice);
      return;
    }

    if (target.closest('#btnAjustesRecarregarListas')) {
      void carregarListasPublicas().then(ok => {
        atualizarStatusSistemaAjustes();
        showToast(ok ? 'Semestre, rotas e pontos atualizados.' : 'Não foi possível atualizar as listas.', !ok);
      });
      return;
    }

    if (target.closest('#btnAjustesLimparCache') || target.closest('#btnMobileResetCache')) {
      try {
        localStorage.removeItem(OFFLINE_ROTAS_MURAL_KEY);
        if (localStorage.getItem(OFFLINE_ROTAS_MURAL_KEY) !== null) throw new Error();
        catalogoMuralMemoria = null;
      } catch {
        showToast('Não foi possível limpar as rotas e os avisos deste aparelho.', true);
        return;
      }
      atualizarStatusSistemaAjustes();
      fecharMobileSidebar(false);
      showToast('Rotas e avisos salvos foram removidos deste aparelho.');
      return;
    }

    if (target.closest('#btnPortalNotifMarcarLidas')) {
      marcarNotificacoesComoLidas();
      fecharTodosDropdowns();
      return;
    }

    const loginModalBtn = target.closest<HTMLElement>('[data-portal-open-login-modal]');
    if (loginModalBtn) {
      const papel = loginModalBtn.dataset.portalOpenLoginModal === 'FISCAL' ? 'FISCAL' : 'ESTUDANTE';
      abrirModalLogin(papel, { returnTab: 'conta' });
      return;
    }

    const subViewBtn = target.closest<HTMLButtonElement>('[data-rotas-mural-subview]');
    if (subViewBtn?.dataset.rotasMuralSubview) {
      aplicarSubViewRotasMural(subViewBtn.dataset.rotasMuralSubview as RotasMuralSubView);
      return;
    }

    const catBtn = target.closest<HTMLButtonElement>('[data-mural-cat]');
    if (catBtn?.dataset.muralCat) {
      portalState.muralCategoriaFiltro = catBtn.dataset.muralCat as MuralCategoriaFiltro;
      document.querySelectorAll<HTMLButtonElement>('[data-mural-cat]').forEach((b) => {
        const active = b.dataset.muralCat === portalState.muralCategoriaFiltro;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
      return;
    }

    const mapStopBtn = target.closest<HTMLButtonElement>('[data-map-stop-id]');
    if (mapStopBtn?.dataset.mapStopId) {
      selecionarParadaNoMapa(mapStopBtn.dataset.mapStopId, true);
      return;
    }

    if (target.closest('#rotasParadasList')) {
      const editStopBtn = target.closest<HTMLButtonElement>('[data-fiscal-editar-parada]');
      if (editStopBtn?.dataset.fiscalEditarParada && catalogoMuralMemoria) {
        const parada = catalogoMuralMemoria.paradas.find((p) => p.id === editStopBtn.dataset.fiscalEditarParada) || null;
        if (parada) abrirModalParadaFiscal({ parada });
        return;
      }
      const removeStopBtn = target.closest<HTMLButtonElement>('[data-fiscal-remover-parada]');
      if (removeStopBtn?.dataset.fiscalRemoverParada) {
        abrirConfirmacaoRemoverParadaFiscal(removeStopBtn.dataset.fiscalRemoverParada);
        return;
      }
    }

    const mapRotaBtn = target.closest<HTMLButtonElement>('[data-mapa-select-rota]');
    if (mapRotaBtn?.dataset.mapaSelectRota && catalogoMuralMemoria) {
      portalState.rotaMapaSelecionadaId = mapRotaBtn.dataset.mapaSelectRota;
      portalState.paradaMapaSelecionadaId = '';
      renderizarCatalogoEMural(catalogoMuralMemoria);
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      $('rotasMapaSection')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      return;
    }

    const accessBtn = target.closest<HTMLElement>('[data-portal-access]');
    if (accessBtn) {
      const papel = accessBtn.dataset.portalAccess === 'FISCAL' ? 'FISCAL' : 'ESTUDANTE';
      abrirAcessoPorPerfil(papel);
      return;
    }

    if (target.closest('[data-portal-logout]')) {
      fecharTodosDropdowns();
      fecharMobileSidebar(false);
      encerrarSessaoLocal();
      showToast('Sessão encerrada neste aparelho.');
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-portal-tab]');
    if (tabBtn?.dataset.portalTab) {
      alternarAba(tabBtn.dataset.portalTab as PortalTab);
      return;
    }

    const gotoEl = target.closest<HTMLElement>('[data-portal-goto]');
    if (gotoEl?.dataset.portalGoto) {
      alternarAba(gotoEl.dataset.portalGoto as PortalTab);
      return;
    }

    if (target.closest('#portalMobileMenuBtn')) {
      abrirMobileSidebar();
      return;
    }

    if (target.closest('#btnFecharPortalSidebar') || target.id === 'portalSidebarBackdrop') {
      fecharMobileSidebar();
      return;
    }

    const ddTrigger = target.closest<HTMLElement>('.portal-nav-dropdown-trigger, .portal-user-capsule-btn, #portalNotifBtn');
    if (ddTrigger) {
      const dd = ddTrigger.closest<HTMLElement>('.portal-nav-dropdown');
      if (dd) {
        const insideMobile = Boolean(dd.closest('#portalMobileSidebar'));
        const isOpen = dd.classList.contains('open');
        if (!insideMobile) fecharTodosDropdowns(dd);
        definirEstadoDropdown(dd, !isOpen);
        if (!isOpen && ddTrigger.id === 'portalNotifBtn') {
          if (portalState.sessao?.conta.papel === 'ESTUDANTE' && !portalState.notificacoesCarregadas) {
            void carregarNotificacoesHeaderSobDemanda();
          } else {
            renderizarPopoverNotificacoes();
          }
        }
      }
      return;
    }

    if (!target.closest('.portal-nav-dropdown')) {
      fecharTodosDropdowns();
    }
  });

  document.addEventListener('focusout', (e: FocusEvent) => {
    const target = e.target as Element | null;
    const dd = target?.closest<HTMLElement>('.portal-nav-dropdown.open');
    if (!dd) return;
    const next = e.relatedTarget;
    if (next instanceof Node && !dd.contains(next)) {
      definirEstadoDropdown(dd, false);
    }
  });

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    const active = document.activeElement as HTMLElement | null;
    const dd = active?.closest<HTMLElement>('.portal-nav-dropdown');

    if (dd && active && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      const trigger = dd.querySelector<HTMLElement>('.portal-nav-dropdown-trigger, .portal-user-capsule-btn, #portalNotifBtn');
      const insideMenu = Boolean(active.closest('.portal-dropdown-menu'));
      if (active === trigger && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        if (!dd.closest('#portalMobileSidebar')) fecharTodosDropdowns(dd);
        definirEstadoDropdown(dd, true, { focarItem: e.key === 'ArrowUp' ? 'ultimo' : 'primeiro' });
        return;
      }
      if (insideMenu && dd.classList.contains('open')) {
        const itens = obterItensMenuDropdown(dd);
        const idx = itens.indexOf(active);
        if (idx >= 0 && itens.length > 0) {
          e.preventDefault();
          const prox =
            e.key === 'ArrowDown'
              ? (idx + 1) % itens.length
              : e.key === 'ArrowUp'
                ? (idx - 1 + itens.length) % itens.length
                : e.key === 'Home'
                  ? 0
                  : itens.length - 1;
          itens[prox].focus();
          return;
        }
      }
    }

    if (e.key === 'Escape') {
      const abertoHeader = document.querySelector<HTMLElement>('.portal-header .portal-nav-dropdown.open');
      if (abertoHeader) {
        e.preventDefault();
        fecharTodosDropdowns(undefined, true);
        return;
      }
      const ddMobileFocado = active?.closest<HTMLElement>('#portalMobileSidebar .portal-nav-dropdown.open');
      if (ddMobileFocado) {
        e.preventDefault();
        definirEstadoDropdown(ddMobileFocado, false, { devolverFoco: true });
        return;
      }
      fecharMobileSidebar(true);
    }
  });

  window.addEventListener(EVENTO_SESSAO_CAMPO_ENCERRADA, (e) => {
    if (portalState.sessao?.token !== (e as CustomEvent<string>).detail) return;
    encerrarSessaoLocal();
    showToast('Sessão encerrada. Entre novamente para continuar.', true);
  });
  document.addEventListener('visibilitychange', agendarExpiracaoSessao);
  try {
    const savedTheme = localStorage.getItem('olympos_transporte_theme');
    const hubTheme = localStorage.getItem('olympos_theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const temaInicial: PortalTheme =
      savedTheme === 'dark' || savedTheme === 'light'
        ? savedTheme
        : hubTheme === 'dark' || hubTheme === 'light'
          ? hubTheme
          : prefersDark
            ? 'dark'
            : 'light';
    aplicarTema(temaInicial);
  } catch {
    aplicarTema('light');
  }

  $('inscRotaId')?.addEventListener('change', () => atualizarPontosInscricao());
  bindMascaraCpf('inscCpfInput');
  $('cartorioCodigoInput')?.addEventListener('input', (e) => {
    (e.target as HTMLInputElement).removeAttribute('aria-invalid');
    const erroEl = $('cartorioCampoErro');
    if (erroEl) {
      erroEl.textContent = '';
      erroEl.classList.add('hidden');
    }
  });
  $('inscCpfInput')?.addEventListener('input', (e) => {
    (e.target as HTMLInputElement).removeAttribute('aria-invalid');
    informarNoFormulario('inscStep1Feedback', '');
  });
  for (const [papelId, campoId] of [
    ['authLoginPapel', 'authLoginIdent'],
    ['authRecPapel', 'authRecCpf'],
  ]) {
    const papel = $(papelId) as HTMLSelectElement | null;
    const campo = $(campoId) as HTMLInputElement | null;
    if (!papel || !campo) continue;
    const atualizarTeclado = () => {
      const isEstudante = papel.value === 'ESTUDANTE';
      const label = document.querySelector<HTMLLabelElement>('label[for="' + campoId + '"]');
      if (label) label.textContent = isEstudante ? 'CPF do estudante *' : 'Identificador funcional ou matrícula *';
      atualizarAjudaLogin();
      campo.inputMode = isEstudante ? 'numeric' : 'text';
      campo.placeholder = isEstudante ? '000.000.000-00' : 'Identificador funcional ou matrícula';
    };
    campo.addEventListener('input', () => {
      if (papel.value === 'ESTUDANTE') campo.value = formatarCpf(campo.value);
    });
    papel.addEventListener('change', atualizarTeclado);
    atualizarTeclado();
  }

  $('formCartorioValidar')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const codigo = ($('cartorioCodigoInput') as HTMLInputElement | null)?.value || '';
    void executarValidacaoCartorio(codigo);
  });

  $('btnFiscalBaixarSnapshot')?.addEventListener('click', () => void baixarSnapshotFiscal());
  $('btnFiscalSincronizar')?.addEventListener('click', () => void sincronizarFilaFiscal(false));
  $('btnFiscalIrLogin')?.addEventListener('click', () => abrirModalLogin('FISCAL', { returnTab: 'fiscal' }));
  $('btnFiscalIniciarCamera')?.addEventListener('click', () => void iniciarCameraFiscal());
  $('btnFiscalPararCamera')?.addEventListener('click', () => pararCameraFiscal());
  $('btnFiscalLimpar')?.addEventListener('click', () => {
    const inp = $('fiscalCodigoInput') as HTMLInputElement | null;
    if (inp) inp.value = '';
    const box = $('fiscalResultadoBox');
    if (box) box.replaceChildren();
    inp?.focus();
  });
  $('formFiscalValidar')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const codigo = ($('fiscalCodigoInput') as HTMLInputElement | null)?.value || '';
    executarValidacaoFiscalOffline(codigo);
  });

  $('btnRotasMuralAtualizar')?.addEventListener('click', () => void carregarCatalogoRotasEMural(true));
  $('btnLimparFiltrosRotasMural')?.addEventListener('click', limparFiltrosRotasMural);
  $('rotasMuralTurnoFilter')?.addEventListener('change', () => {
    if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
  });
  $('rotasMuralBusca')?.addEventListener('input', () => {
    if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
  });
  $('rotasMapaRotaSelect')?.addEventListener('change', (e) => {
    portalState.rotaMapaSelecionadaId = (e.target as HTMLSelectElement).value || '';
    portalState.paradaMapaSelecionadaId = '';
    if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
  });
  $('btnMapaParadasRecenter')?.addEventListener('click', () => recentralizarMapaParadasPortal());
  $('btnFiscalNovaParada')?.addEventListener('click', () =>
    abrirModalParadaFiscal({ coords: portalState.ultimoCliqueMapa }),
  );
  $('btnFiscalUsarClique')?.addEventListener('click', () =>
    abrirModalParadaFiscal({ coords: portalState.ultimoCliqueMapa }),
  );
  $('btnFiscalCancelarPick')?.addEventListener('click', () => {
    const draft = paradaDraftAtivo;
    desativarModoCapturaMapa();
    if (draft) {
      abrirModalParadaFiscal({ draft });
    }
  });

  $('formConsultaInscricao')?.addEventListener('submit', handleConsultarInscricao);

  $('inscTipoFluxo')?.addEventListener('change', () => {
    sincronizarAcaoIdentificacao();
    informarNoFormulario('inscStep1Feedback', '');
  });

  $('btnStep1Avancar')?.addEventListener('click', handleValidarStep1);
  $('btnStep2Avancar')?.addEventListener('click', () => {
    const reqIds = ['inscNomeCompleto', 'inscDataNasc', 'inscEmail', 'inscTelefone', 'inscInstituicao'];
    const invalido = reqIds.map((id) => $(id) as HTMLInputElement | null)
      .find((campo) => campo && (!campo.value.trim() || !campo.validity.valid));
    if (invalido) {
      const nome = invalido.labels?.[0]?.textContent?.replace(/\s*\*$/, '').trim() || 'campo indicado';
      informarNoFormulario('inscStep2Feedback', `Revise o campo ${nome}.`, 'erro');
      invalido.setAttribute('aria-invalid', 'true');
      invalido.setAttribute('aria-describedby', 'inscStep2Feedback');
      invalido.focus();
      return;
    }
    informarNoFormulario('inscStep2Feedback', '');
    irParaEtapa(3);
  });
  $('inscStep2')?.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement) e.target.removeAttribute('aria-invalid');
  });

  $('btnStep3Avancar')?.addEventListener('click', () => {
    const rotaId = ($('inscRotaId') as HTMLSelectElement | null)?.value || '';
    const turnos = document.querySelectorAll('input[name="inscTurnos"]:checked').length;
    const dias = document.querySelectorAll('input[name="inscDias"]:checked').length;
    if (!rotaId || turnos === 0 || dias === 0) {
      showToast('Selecione uma rota, ao menos um turno e um dia da semana.', true);
      return;
    }
    irParaEtapa(4);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-step-go]').forEach((btn) => {
    btn.addEventListener('click', () => {
      irParaEtapa(Number(btn.dataset.stepGo || '1'));
    });
  });

  $('inscTransp23h')?.addEventListener('change', (e) => {
    $('inscBairro23hBox')?.classList.toggle('hidden', !(e.target as HTMLInputElement).checked);
  });
  $('inscPcd')?.addEventListener('change', (e) => {
    $('inscCidBox')?.classList.toggle('hidden', !(e.target as HTMLInputElement).checked);
  });
  $('inscEstagioAtivo')?.addEventListener('change', (e) => {
    $('inscEstagioBox')?.classList.toggle('hidden', !(e.target as HTMLInputElement).checked);
  });

  $('btnSubmeterInscricao')?.addEventListener('click', handleSubmeterInscricao);
  $('formResgateIdentificar')?.addEventListener('submit', handleCarregarAnexosResgate);
  $('btnConfirmarResgate')?.addEventListener('click', handleConfirmarResgate);
  $('btnCarteiraAtualizar')?.addEventListener('click', () => void carregarCarteiraDigital(true));
  $('btnCarteiraImprimir')?.addEventListener('click', () => window.print());
  const delegarCompartilharValidacao = (e: Event) => {
    const target = e.target as HTMLElement | null;
    const spotlightBtn = target?.closest<HTMLButtonElement>('[data-carteira-qr-spotlight="toggle"]');
    if (spotlightBtn) {
      const card = $('carteiraDigitalBox')?.querySelector<HTMLElement>('.carteira-card');
      if (card) {
        const active = card.classList.toggle('carteira-qr-spotlight');
        spotlightBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
        spotlightBtn.textContent = active ? 'Sair do modo embarque' : 'Destacar QR para embarque';
        if (active) card.querySelector('.carteira-qr-img')?.scrollIntoView({ block: 'center' });
        else spotlightBtn.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    const btn = target?.closest<HTMLButtonElement>('[data-share-validar]');
    if (!btn?.dataset.shareValidar) return;
    void compartilharLinkValidacaoPublica(btn.dataset.shareValidar);
  };
  $('carteiraDigitalBox')?.addEventListener('click', delegarCompartilharValidacao);
  $('cartorioResultadoBox')?.addEventListener('click', delegarCompartilharValidacao);
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    const box = $('carteiraDigitalBox');
    const card = box?.querySelector<HTMLElement>('.carteira-card.carteira-qr-spotlight');
    if (!card) return;
    card.classList.remove('carteira-qr-spotlight');
    const toggleBtn = box?.querySelector<HTMLButtonElement>('[data-carteira-qr-spotlight="toggle"]');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', 'false');
      toggleBtn.textContent = 'Destacar QR para embarque';
      if (portalState.tab === 'carteira') toggleBtn.focus();
    }
  });
  document.addEventListener('visibilitychange', () => void sincronizarWakeLockPortal(portalState.tab));
  $('btnCarteiraLimparOffline')?.addEventListener('click', () => {
    limparSnapshotPrivado(OFFLINE_CARTEIRA_STORAGE_KEY, 'ESTUDANTE');
    if (lerSnapshotCarteiraOffline()) {
      showToast('Não foi possível remover a cópia offline.', true);
      return;
    }
    const box = $('carteiraDigitalBox');
    box?.replaceChildren();
    const statusModo = $('carteiraStatusModo');
    if (statusModo) statusModo.textContent = 'Cópia offline removida deste aparelho.';
    atualizarAcoesCarteira(false, false);
    $('btnCarteiraAtualizar')?.focus();
  });
}

function montarAtmosferaEHero(): void {
  if (!document.querySelector('.ambient-glow')) {
    const glow = document.createElement('div');
    glow.className = 'ambient-glow';
    glow.setAttribute('aria-hidden', 'true');
    const grid = document.createElement('div');
    grid.className = 'subtle-grid';
    grid.setAttribute('aria-hidden', 'true');
    document.body.prepend(grid);
    document.body.prepend(glow);
  }
  const hero = $('portalHero');
  if (hero && !$('portalHeroTitle')) {
    hero.innerHTML = `
      <div class="portal-hero-top">
        <span class="eyebrow-pill"><span class="eyebrow-dot" aria-hidden="true"></span><span id="portalHeroEyebrow">PORTAL HERMES • TRANSPORTE SMEB</span></span>
      </div>
      <h1 id="portalHeroTitle" class="portal-hero-title" tabindex="-1"><span id="portalHeroAccent"></span></h1>
      <p id="portalHeroSub" class="portal-hero-sub"></p>
    `;
  }
}

function hidratarSecoesEstaticas(): void {
  const fiscal = $('viewFiscal');
  if (fiscal && !fiscal.children.length) {
    fiscal.innerHTML = `
      <div class="portal-section-head">
        <p id="fiscalStatusModo" class="portal-muted" aria-live="polite">Baixe a base semestral como Fiscal para validar carteirinhas offline e sincronizar as vistorias depois.</p>
      </div>
      <div class="portal-header-actions portal-actions-row fiscal-ops-bar">
        <button type="button" id="btnFiscalBaixarSnapshot" class="btn-portal btn-portal-primary btn-portal-sm">Baixar Base Offline</button>
        <button type="button" id="btnFiscalSincronizar" class="btn-portal btn-portal-secondary btn-portal-sm"><span data-portal-icon="refresh"></span>Sincronizar Fila</button>
        <span id="fiscalContadorFila" class="portal-badge badge-warn">Fila: 0 pendente(s)</span>
      </div>
      <div id="fiscalAvisoAuth" class="portal-subbox hidden">
        <p><strong>Acesso de Fiscal necessário para baixar a base e sincronizar vistorias.</strong> Entre com uma conta <strong>FISCAL</strong> na Área de Acesso ou utilize a base offline já salva neste aparelho.</p>
        <div><button type="button" id="btnFiscalIrLogin" class="btn-portal btn-portal-secondary btn-portal-sm">Ir para Acesso Fiscal</button></div>
      </div>
      <div id="fiscalPainelOperacional" class="portal-stack">
        <div class="portal-header-actions portal-actions-row">
          <button type="button" id="btnFiscalIniciarCamera" class="btn-portal btn-portal-secondary btn-portal-sm"><span data-portal-icon="camera"></span>Ler QR com Câmera</button>
          <button type="button" id="btnFiscalPararCamera" class="btn-portal btn-portal-ghost btn-portal-sm hidden">Parar Câmera</button>
        </div>
        <video id="fiscalVideoPreview" class="fiscal-video hidden" autoplay playsinline muted></video>
        <form id="formFiscalValidar" class="portal-form-row" novalidate>
          <div class="portal-field portal-field-grow">
            <label for="fiscalCodigoInput">Código QR Lido ou Protocolo CM-AAAA-NNNN *</label>
            <input id="fiscalCodigoInput" type="text" maxlength="220" placeholder="OLYMPOS-CM|v1|CM-2026-0001|..." autocomplete="off" required />
          </div>
          <div class="portal-field-action portal-inline-actions">
            <button type="submit" id="btnFiscalValidar" class="btn-portal btn-portal-primary">Validar Embarque</button>
            <button type="button" id="btnFiscalLimpar" class="btn-portal btn-portal-ghost btn-portal-sm">Limpar</button>
          </div>
        </form>
        <div id="fiscalResultadoBox" class="portal-result-area" aria-live="polite"></div>
        <div id="fiscalFilaBox" class="portal-result-area" aria-live="polite"></div>
      </div>`;
  }
  const rotas = $('viewRotasMural');
  if (rotas && !rotas.children.length) {
    rotas.innerHTML = `
      <div class="portal-section-head">
        <p id="rotasMuralStatusModo" class="portal-muted" aria-live="polite">Consulte as linhas ativas, pontos de embarque e avisos oficiais da SMEB (disponível offline).</p>
      </div>
      <div class="portal-rotas-toolbar">
        <div class="portal-view-pills" role="group" aria-label="Visualização de rotas e mural">
          <button type="button" class="portal-pill-tab active" data-rotas-mural-subview="tudo" aria-pressed="true">Tudo</button>
          <button type="button" class="portal-pill-tab" data-rotas-mural-subview="rotas" aria-pressed="false">Rotas</button>
          <button type="button" class="portal-pill-tab" data-rotas-mural-subview="mural" aria-pressed="false">Mural</button>
        </div>
        <div id="muralCategoriaBar" class="portal-category-chips" role="group" aria-label="Filtrar avisos do mural">
          <button type="button" class="portal-chip-filter active" data-mural-cat="TODOS" aria-pressed="true">Todos</button>
          <button type="button" class="portal-chip-filter" data-mural-cat="OFICIAIS" aria-pressed="false">Avisos Oficiais</button>
          <button type="button" class="portal-chip-filter" data-mural-cat="ALTERACAO_ROTA" aria-pressed="false">Alterações de Rota</button>
          <button type="button" class="portal-chip-filter" data-mural-cat="COMUNITARIO" aria-pressed="false">Comunidade</button>
        </div>
      </div>
      <div class="portal-filter-bar">
        <div class="portal-field">
          <label for="rotasMuralTurnoFilter">Turno</label>
          <select id="rotasMuralTurnoFilter">
            <option value="">Todos</option>
            <option value="MATUTINO">Matutino</option>
            <option value="VESPERTINO">Vespertino</option>
            <option value="NOTURNO">Noturno</option>
          </select>
        </div>
        <div class="portal-field portal-field-grow">
          <label for="rotasMuralBusca">Buscar rota ou instituição</label>
          <input id="rotasMuralBusca" type="search" maxlength="80" placeholder="Ex.: UFRN, IFRN, Natal, Centro..." />
        </div>
        <div class="portal-field-action">
          <button type="button" id="btnLimparFiltrosRotasMural" class="btn-portal btn-portal-ghost btn-portal-sm hidden">Limpar filtros</button>
          <button type="button" id="btnRotasMuralAtualizar" class="btn-portal btn-portal-secondary btn-portal-sm"><span data-portal-icon="refresh"></span>Atualizar</button>
        </div>
      </div>
      <section id="rotasMapaSection" class="portal-route-diagram-shell" aria-label="Mapa Carto de rotas e pontos de embarque">
        <div class="portal-route-diagram-head">
          <div class="portal-route-diagram-title-wrap">
            <span class="portal-route-diagram-icon" aria-hidden="true">${getPortalIconSvg('route')}</span>
            <div class="portal-route-diagram-title-copy">
              <h3 id="rotasMapaHeadingTitle">Mapa de Rotas &amp; Pontos de Embarque</h3>
              <p id="rotasMapaHeadingSub" class="portal-muted">Mapa Carto oficial dos pontos de embarque da SMEB Ceará-Mirim</p>
            </div>
          </div>
          <div class="portal-route-diagram-controls">
            <span id="rotasMapaCountPill" class="portal-code-pill">0 paradas</span>
            <select id="rotasMapaRotaSelect" class="portal-route-diagram-select" aria-label="Selecionar rota no mapa">
              <option value="">Todas as rotas</option>
            </select>
            <button type="button" id="btnMapaParadasRecenter" class="btn-portal btn-portal-ghost btn-portal-sm" aria-label="Centralizar mapa">${getPortalIconSvg('compass')}Centralizar</button>
          </div>
        </div>
        <div id="fiscalMapaToolbar" class="portal-fiscal-map-bar hidden" role="region" aria-label="Ferramentas fiscais de pontos de embarque">
          <div class="portal-inline-actions">
            <button type="button" id="btnFiscalNovaParada" class="btn-portal btn-portal-primary btn-portal-sm">${getPortalIconSvg('plus')}Novo ponto de embarque</button>
            <button type="button" id="btnFiscalUsarClique" class="btn-portal btn-portal-secondary btn-portal-sm hidden">${getPortalIconSvg('mapPin')}Cadastrar neste ponto</button>
          </div>
          <span id="portalMapaCoordLive" class="portal-code-pill" aria-live="polite">Clique no mapa para capturar coordenadas</span>
        </div>
        <div id="fiscalMapaPickBanner" class="portal-map-pick-banner hidden" role="status">
          <span>Clique no mapa Carto para definir a latitude e longitude do ponto de embarque.</span>
          <button type="button" id="btnFiscalCancelarPick" class="btn-portal btn-portal-ghost btn-portal-sm">Cancelar seleção</button>
        </div>
        <div class="portal-route-map-grid">
          <div class="portal-route-canvas-card">
            <div id="mapaParadasPortal" class="portal-carto-map" role="region" aria-label="Mapa Carto dos pontos de embarque"></div>
            <p id="mapaParadasPortalStatus" class="portal-muted portal-map-status" role="status" aria-live="polite">Carregando mapa Carto…</p>
            <div class="portal-stop-detail-card" aria-live="polite">
              <div class="portal-stop-detail-top">
                <strong id="rotasMapaStopTitle">Nenhum ponto de embarque selecionado</strong>
                <span id="rotasMapaStopBadge" class="portal-badge badge-info">Mapa Carto</span>
              </div>
              <p id="rotasMapaStopRef" class="portal-muted">Selecione uma rota ou ponto de embarque para visualizar localização e turnos.</p>
              <div class="portal-stop-detail-foot">
                <span id="rotasMapaStopMeta" class="portal-code-pill">Itinerário oficial SMEB</span>
                <span class="portal-muted portal-stop-detail-note">Camada cartográfica CARTO integrada ao tema</span>
              </div>
            </div>
          </div>
          <aside id="rotasParadasSidebar" class="portal-stop-list-panel" aria-label="Pontos de embarque">
            <div class="portal-stop-list-head">
              <strong>Pontos de Embarque</strong>
              <span id="rotasSidebarCountPill" class="portal-code-pill">SMEB</span>
            </div>
            <div id="rotasParadasList" class="portal-stop-list"></div>
          </aside>
        </div>
      </section>
      <div id="muralContribuirMount" class="portal-result-area"></div>
      <div id="muralAvisosBox" class="portal-result-area" aria-live="polite"></div>
      <div id="catalogoRotasBox" class="portal-result-area" aria-live="polite"></div>`;
  }
}

async function executarAutenticacaoCampo(papel: string, cpf: string, senha: string): Promise<SessaoCampoArmazenada> {
  const res = await chamarTransporteAuth('autenticar_campo', { papel, cpf, senha });
  const sess: SessaoCampoArmazenada = {
    token: res.token,
    expiraEm: res.expiraEm,
    conta: res.conta,
  };
  salvarSessaoCampoLocal(sess);
  portalState.sessao = sess;
  portalState.notificacoes = [];
  portalState.notificacoesCarregadas = false;
  agendarExpiracaoSessao();
  atualizarPainelConta();
  atualizarPainelFiscal();
  renderizarPopoverNotificacoes();
  return sess;
}

function atualizarAjudaLogin(): void {
  const ajuda = $('ajudaLoginPortal');
  const modo = document.querySelector<HTMLElement>('#portalLoginDialog [data-auth-mode].active')?.dataset.authMode;
  const perfil = ($(modo === 'recuperar' ? 'authRecPapel' : 'authLoginPapel') as HTMLSelectElement | null)?.value;
  if (ajuda) ajuda.textContent = modo === 'recuperar' ? 'Solicite o código e use os seis dígitos para definir sua senha.'
    : modo === 'primeiro-acesso' ? 'Para ativar uma conta, procure a equipe de Transporte. Com o cadastro ativo, defina a senha por PIN.'
    : perfil === 'FISCAL' ? 'Use sua identificação funcional para acessar a fiscalização de embarques.'
    : 'Entre com seu CPF para acompanhar a inscrição e acessar a carteirinha.';
}

function alternarAbaModalLogin(mode: 'login' | 'primeiro-acesso' | 'recuperar'): void {
  document.querySelectorAll<HTMLButtonElement>('#portalLoginDialog [data-auth-mode]').forEach((tab) => {
    const sel = tab.dataset.authMode === mode;
    tab.classList.toggle('active', sel);
    tab.setAttribute('aria-pressed', sel ? 'true' : 'false');
  });
  $('formContaLogin')?.classList.toggle('hidden', mode !== 'login');
  $('contaPrimeiroAcessoBox')?.classList.toggle('hidden', mode !== 'primeiro-acesso');
  $('formContaRecuperarBox')?.classList.toggle('hidden', mode !== 'recuperar');
  atualizarAjudaLogin();
}

function abrirModalLogin(
  papel: 'ESTUDANTE' | 'FISCAL' = 'ESTUDANTE',
  opts?: { returnTab?: PortalTab | null; mode?: 'login' | 'primeiro-acesso' | 'recuperar'; feedback?: string },
): void {
  fecharTodosDropdowns();
  fecharMobileSidebar(false);
  if (portalState.sessao) {
    alternarAba(opts?.returnTab || 'conta');
    return;
  }
  const dlg = $('portalLoginDialog') as HTMLDialogElement | null;
  if (!dlg) return;
  portalLoginReturnTab = opts?.returnTab ?? null;
  const mode = opts?.mode || 'login';
  alternarAbaModalLogin(mode);
  for (const selId of ['authLoginPapel', 'authRecPapel']) {
    const sel = $(selId) as HTMLSelectElement | null;
    if (sel) {
      sel.value = papel;
      sel.dispatchEvent(new Event('change'));
    }
  }
  const ident = $('authLoginIdent') as HTMLInputElement | null;
  if (ident) {
    ident.placeholder = papel === 'FISCAL' ? 'Identificador funcional ou matrícula' : '000.000.000-00';
  }
  informarNoFormulario('authLoginFeedback', opts?.feedback || '');
  informarNoFormulario('authSolicitarFeedback', '');
  informarNoFormulario('authRedefinirFeedback', '');
  abrirDialogSeguro(dlg);
  if (mode === 'recuperar') {
    $('authRecCpf')?.focus();
  } else {
    ident?.focus();
  }
}

function fecharModalLogin(): void {
  fecharDialogSeguro($('portalLoginDialog') as HTMLDialogElement | null);
}

function montarModalLogin(): void {
  if ($('portalLoginDialog')) return;
  const dlg = document.createElement('dialog');
  dlg.id = 'portalLoginDialog';
  dlg.className = 'portal-login-dialog';
  dlg.setAttribute('aria-labelledby', 'portalLoginModalTitle');
  dlg.innerHTML = `
    <article class="portal-login-dialog-card">
      <header class="portal-login-dialog-head">
        <div class="portal-login-head-ident">
          <span class="portal-login-head-icon" aria-hidden="true">${getPortalIconSvg('lock')}</span>
          <div>
            <span class="portal-login-eyebrow">PORTAL DO TRANSPORTE</span>
            <h2 id="portalLoginModalTitle">Acesso ao portal</h2>
          </div>
        </div>
        <button type="button" id="btnFecharPortalLoginModal" class="portal-drawer-close-btn" aria-label="Fechar janela de login">
          ${getPortalIconSvg('close')}
        </button>
      </header>
      <div class="portal-login-dialog-body">
        <p id="ajudaLoginPortal" class="portal-muted"></p>
        <div class="portal-login-tabs" role="group" aria-label="Modos de acesso">
          <button type="button" aria-pressed="true" class="portal-login-tab active" data-auth-mode="login">Entrar</button>
          <button type="button" aria-pressed="false" class="portal-login-tab" data-auth-mode="primeiro-acesso">Primeiro Acesso</button>
          <button type="button" aria-pressed="false" class="portal-login-tab" data-auth-mode="recuperar">Recuperar PIN</button>
        </div>

        <form id="formContaLogin" class="portal-stack" novalidate>
          <div class="portal-field">
            <label for="authLoginPapel">Perfil de acesso</label>
            <select id="authLoginPapel">
              <option value="ESTUDANTE">Estudante</option>
              <option value="FISCAL">Servidor / Fiscal Autorizado</option>
            </select>
          </div>
          <div class="portal-field">
            <label for="authLoginIdent">CPF ou Identificador *</label>
            <input id="authLoginIdent" type="text" inputmode="numeric" autocomplete="username" maxlength="60" placeholder="000.000.000-00" required />
          </div>
          <div class="portal-field">
            <label for="authLoginSenha">Senha *</label>
            <input id="authLoginSenha" type="password" autocomplete="current-password" maxlength="128" placeholder="••••••••" required />
          </div>
          <div id="authLoginFeedback" class="portal-inline-msg" role="status"></div>
          <button type="submit" id="btnAuthEntrar" class="btn-portal btn-portal-primary portal-btn-full">Entrar ${getPortalIconSvg('arrowRight')}</button>
        </form>

        <div id="contaPrimeiroAcessoBox" class="portal-subbox portal-stack hidden">
          <p class="portal-muted">Procure a equipe do Transporte Escolar da SMEB para ativar sua conta.</p>
          <p class="portal-muted">Após a confirmação do e-mail no atendimento, use a opção de senha por PIN para definir sua senha.</p>
          <div>
            <button type="button" id="btnPrimeiroAcessoPin" class="btn-portal btn-portal-secondary btn-portal-sm">Definir senha por PIN</button>
          </div>
        </div>

        <div id="formContaRecuperarBox" class="portal-stack hidden">
          <div class="portal-subbox portal-stack">
            <h3 class="portal-etapa-titulo">Etapa 1 de 2 · Solicitar PIN</h3>
            <form id="formSolicitarPin" class="portal-stack" novalidate>
              <div class="portal-field">
                <label for="authRecPapel">Perfil de acesso</label>
                <select id="authRecPapel">
                  <option value="ESTUDANTE">Estudante</option>
                  <option value="FISCAL">Servidor / Fiscal autorizado</option>
                </select>
              </div>
              <div class="portal-field">
                <label for="authRecCpf">CPF ou identificador fiscal para envio do PIN *</label>
                <input id="authRecCpf" type="text" inputmode="numeric" autocomplete="username" maxlength="60" placeholder="000.000.000-00" required />
              </div>
              <div>
                <button type="submit" id="btnSolicitarPin" class="btn-portal btn-portal-secondary btn-portal-sm">Solicitar PIN</button>
              </div>
              <div id="authSolicitarFeedback" class="portal-inline-msg" role="status"></div>
            </form>
          </div>

          <div class="portal-subbox portal-stack">
            <h3 class="portal-etapa-titulo">Etapa 2 de 2 · Definir senha</h3>
            <form id="formRedefinirPin" class="portal-stack" novalidate>
              <div class="portal-grid-2">
                <div class="portal-field">
                  <label for="authPinCodigo">Código PIN (6 dígitos) *</label>
                  <input id="authPinCodigo" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required />
                </div>
                <div class="portal-field">
                  <label for="authPinNovaSenha">Nova Senha *</label>
                  <input id="authPinNovaSenha" type="password" autocomplete="new-password" maxlength="128" required />
                </div>
              </div>
              <div>
                <button type="submit" id="btnRedefinirPin" class="btn-portal btn-portal-primary btn-portal-sm">Redefinir Senha</button>
              </div>
              <div id="authRedefinirFeedback" class="portal-inline-msg" role="status"></div>
            </form>
          </div>
        </div>
      </div>
    </article>
  `;
  document.body.appendChild(dlg);

  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) fecharModalLogin();
  });
  $('btnFecharPortalLoginModal')?.addEventListener('click', fecharModalLogin);
  dlg.querySelectorAll<HTMLButtonElement>('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      alternarAbaModalLogin((btn.dataset.authMode as 'login' | 'primeiro-acesso' | 'recuperar') || 'login');
    });
  });
  $('btnPrimeiroAcessoPin')?.addEventListener('click', () => {
    alternarAbaModalLogin('recuperar');
    $('authRecCpf')?.focus();
  });

  $('formContaLogin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = $('btnAuthEntrar') as HTMLButtonElement | null;
    const ident = $('authLoginIdent') as HTMLInputElement | null;
    const senha = $('authLoginSenha') as HTMLInputElement | null;
    if (botao?.disabled || portalState.sessao) return;
    if (!ident?.value.trim() || !senha?.value) {
      informarNoFormulario('authLoginFeedback', 'Informe seu CPF ou identificador e a senha.', 'erro');
      (ident?.value.trim() ? senha : ident)?.focus();
      return;
    }
    if (botao) botao.disabled = true;
    informarNoFormulario('authLoginFeedback', 'Verificando seu acesso…');
    try {
      const papel = ($('authLoginPapel') as HTMLSelectElement | null)?.value || 'ESTUDANTE';
      const sess = await executarAutenticacaoCampo(papel, ident.value, senha.value);
      if (senha) senha.value = '';
      informarNoFormulario('authLoginFeedback', '');
      const retorno = portalLoginReturnTab;
      portalLoginReturnTab = null;
      fecharModalLogin();
      if (sess.conta.papel === 'ESTUDANTE' && ($('inscTipoFluxo') as HTMLSelectElement | null)?.value === 'RENOVACAO' && portalState.tab === 'inscricao') {
        $('inscCpfInput')?.focus();
      } else if (retorno) {
        alternarAba(retorno);
          if (sess.conta.papel === 'ESTUDANTE' && (retorno === 'consulta' || retorno === 'resgate')) {
            const form = $(retorno === 'consulta' ? 'formConsultaInscricao' : 'formResgateIdentificar');
            if (form instanceof HTMLFormElement) form.requestSubmit();
          }
        if (retorno === 'conta') {
          $('contaLogadaBox')?.querySelector<HTMLElement>('h3')?.focus();
        }
      }
      if (catalogoMuralMemoria) {
        renderizarCatalogoEMural(catalogoMuralMemoria);
      }
      showToast(`Bem-vindo(a), ${sess.conta.nomeExibicao}!`);
    } catch (err) {
      informarNoFormulario('authLoginFeedback', (err as Error).message, 'erro');
    } finally {
      if (botao) botao.disabled = false;
    }
  });

  $('formSolicitarPin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = $('btnSolicitarPin') as HTMLButtonElement | null;
    const ident = $('authRecCpf') as HTMLInputElement | null;
    if (botao?.disabled) return;
    if (!ident?.value.trim()) {
      informarNoFormulario('authSolicitarFeedback', 'Informe seu CPF ou identificador para solicitar o PIN.', 'erro');
      ident?.focus();
      return;
    }
    if (botao) botao.disabled = true;
    informarNoFormulario('authSolicitarFeedback', 'Solicitando o código…');
    try {
      const res = await chamarTransporteAuth('solicitar_recuperacao', {
        papel: ($('authRecPapel') as HTMLSelectElement | null)?.value || 'ESTUDANTE',
        identificador: ident.value,
      });
      informarNoFormulario('authSolicitarFeedback', String(res.mensagem || 'Solicitação registrada.'), 'sucesso');
      $('authPinCodigo')?.focus();
    } catch (err) {
      informarNoFormulario('authSolicitarFeedback', (err as Error).message, 'erro');
    } finally {
      if (botao) botao.disabled = false;
    }
  });

  $('formRedefinirPin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = $('btnRedefinirPin') as HTMLButtonElement | null;
    const papelRecuperacao = ($('authRecPapel') as HTMLSelectElement | null)?.value || 'ESTUDANTE';
    const ident = $('authRecCpf') as HTMLInputElement | null;
    const pin = $('authPinCodigo') as HTMLInputElement | null;
    const senha = $('authPinNovaSenha') as HTMLInputElement | null;
    if (botao?.disabled) return;
    if (!ident?.value.trim() || !/^\d{6}$/.test(pin?.value || '') || !senha?.value) {
      informarNoFormulario('authRedefinirFeedback', 'Confira o CPF ou identificador, os seis dígitos do PIN e a nova senha.', 'erro');
      (!ident?.value.trim() ? ident : !/^\d{6}$/.test(pin?.value || '') ? pin : senha)?.focus();
      return;
    }
    const idRecuperacao = ident.value;
    if (botao) botao.disabled = true;
    informarNoFormulario('authRedefinirFeedback', 'Validando o código…');
    try {
      const res = await chamarTransporteAuth('redefinir_com_pin', {
        papel: papelRecuperacao,
        identificador: idRecuperacao,
        pin: pin?.value || '',
        novaSenha: senha.value,
      });
      ($('formRedefinirPin') as HTMLFormElement | null)?.reset();
      alternarAbaModalLogin('login');
      const papel = $('authLoginPapel') as HTMLSelectElement | null;
      const identificador = $('authLoginIdent') as HTMLInputElement | null;
      if (papel) {
        papel.value = papelRecuperacao;
        papel.dispatchEvent(new Event('change'));
      }
      if (identificador) identificador.value = idRecuperacao;
      informarNoFormulario('authRedefinirFeedback', '');
      informarNoFormulario('authSolicitarFeedback', '');
      informarNoFormulario('authLoginFeedback', String(res.mensagem || 'Senha redefinida. Entre com a nova senha.'), 'sucesso');
      $('authLoginSenha')?.focus();
    } catch (err) {
      informarNoFormulario('authRedefinirFeedback', (err as Error).message, 'erro');
    } finally {
      if (botao) botao.disabled = false;
    }
  });
}

async function initPortal(): Promise<void> {
  try {
    localStorage.removeItem(OFFLINE_CARTEIRA_STORAGE_KEY);
    localStorage.removeItem(FISCAL_SNAPSHOT_STORAGE_KEY);
  } catch {
    // A fila legada permanece intocada para triagem da operação.
  }
  hidratarSecoesEstaticas();
  aprimorarDropdownsNav();
  montarPopoverNotificacoesHeader();
  montarModalLogin();
  montarModaisParadaFiscal();
  montarAtmosferaEHero();
  renderizarPaginaInicial();
  renderizarPainelAjustes();
  renderizarMenuAcessoHeader();
  renderizarMobileSidebar();
  hydratePortalIcons(document);
  bindSpotlightCards();
  bindEventos();
  initAccessibleFormValidation();
  agendarExpiracaoSessao();
  atualizarHeroPorAba(portalState.tab);
  atualizarBadgeConectividade();
  window.addEventListener('online', atualizarBadgeConectividade);
  window.addEventListener('offline', atualizarBadgeConectividade);
  registrarServiceWorkerPortal();
  await carregarListasPublicas();
  if (portalState.sessao) {
    const token = portalState.sessao.token;
    try {
      const val = await chamarTransporteAuth('validar_sessao', {});
      if (portalState.sessao?.token === token) portalState.resumoConta = val.resumoInscricao || null;
    } catch (err) {
      if ((err as { status?: number }).status === 401 && portalState.sessao?.token === token) encerrarSessaoLocal();
    }
  }
  atualizarPainelConta();
  atualizarPainelFiscal();
  renderizarQuickStartPortal();
  renderizarPaginaInicial();
  renderizarPainelAjustes();
  renderizarPopoverNotificacoes();

  let abriuPorValidar = false;
  try {
    const params = new URLSearchParams(window.location.search);
    const validarParam = (params.get('validar') || '').trim();
    if (validarParam) {
      abriuPorValidar = true;
      const inp = $('cartorioCodigoInput') as HTMLInputElement | null;
      if (inp) inp.value = validarParam;
      alternarAba('cartorio', false);
      void executarValidacaoCartorio(validarParam);
    } else if (params.has('validar') && !location.hash) {
      abriuPorValidar = true;
      alternarAba('cartorio', false);
    }
  } catch {
    // ignore URLSearchParams error
  }
  const restaurarSecao = () => {
    const destino = location.hash.slice(1) || 'inicio';
    if (Object.hasOwn(HERO_CONTEXT, destino) || destino === 'inicio') alternarAba(destino as PortalTab, false);
  };
  window.addEventListener('popstate', restaurarSecao);
  if (location.hash && !abriuPorValidar) restaurarSecao();
  portalBooted = true;
}

void initPortal();
