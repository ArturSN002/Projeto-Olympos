import './portal.css';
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
  construirNosDiagramaParadas,
  construirPathSvgTrajeto,
  filtrarRotasCatalogo,
  OFFLINE_ROTAS_MURAL_KEY,
  ordenarAvisosMural,
  sanitizarTextoMural,
  type AvisoMuralDTO,
  type NoDiagramaParada,
  type ParadaCatalogoDTO,
  type RotaCatalogoDTO,
} from '../shared/transporte/muralRotasEngine';
import { validarSubscriptionWebPushVapid } from '../shared/transporte/comunicacaoTemplatesEngine';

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
  localStorage.setItem(chave, JSON.stringify({ validoAte, semestre, dados }));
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
  rotaDiagramaSelecionadaId: '',
  paradaDiagramaSelecionadaId: '',
  fiscalCameraStream: null as MediaStream | null,
  fiscalScanTimer: 0 as number,
};

let temporizadorSessao: number | undefined;
let toastTimer: number | undefined;
let portalBooted = false;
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

const HERO_CONTEXT: Record<PortalTab, { eyebrow: string; prefixo: string; destaque: string; sub: string }> = {
  inicio: {
    eyebrow: 'PORTAL HERMES • TRANSPORTE SMEB',
    prefixo: 'Transporte Estudantil ',
    destaque: 'Digital e Transparente',
    sub: 'Consulte rotas ativas, solicite inscrição ou renovação semestral e acompanhe sua carteirinha digital.',
  },
  consulta: {
    eyebrow: 'ESTUDANTE • CONSULTA DE STATUS',
    prefixo: 'Acompanhamento de ',
    destaque: 'Inscrição & Protocolo',
    sub: 'Consulte a situação do estudante em três dimensões, pareceres e anexos enviados com privacidade.',
  },
  inscricao: {
    eyebrow: 'INSCRIÇÕES • ETAPAS SEMESTRAIS',
    prefixo: 'Solicitação de ',
    destaque: 'Vaga & Renovação',
    sub: 'Preencha seus dados em quatro etapas simples e acompanhe cada documento enviado ao repositório SMEB.',
  },
  resgate: {
    eyebrow: 'INSCRIÇÕES • AJUSTE DOCUMENTAL',
    prefixo: 'Atualização rápida de ',
    destaque: 'Documentos Pendentes',
    sub: 'Substitua apenas o comprovante ou documento solicitado sem precisar refazer todo o formulário.',
  },
  conta: {
    eyebrow: 'ACESSO SEGURO • ESTUDANTES & SERVIDORES',
    prefixo: 'Acesso pessoal à ',
    destaque: 'Área do Estudante',
    sub: 'Acompanhe pareceres oficiais, ative alertas Web Push no aparelho ou acesse o painel de fiscalização.',
  },
  carteira: {
    eyebrow: 'ESTUDANTE • CREDENCIAL DIGITAL',
    prefixo: 'Emissão digital da ',
    destaque: 'Minha Carteirinha',
    sub: 'Sincronize uma vez conectado para apresentar sua credencial e QR Code mesmo sem internet no embarque.',
  },
  cartorio: {
    eyebrow: 'VERIFICAÇÃO PÚBLICA • PRIVACIDADE PRESERVADA',
    prefixo: 'Autenticação oficial no ',
    destaque: 'Cartório Digital',
    sub: 'Confira a autenticidade de carteirinhas e declarações SMEB por QR Code, protocolo ou código de verificação.',
  },
  fiscal: {
    eyebrow: 'INSPEÇÃO DE EMBARQUE • LEITOR QR OFFLINE',
    prefixo: 'Validação em campo com ',
    destaque: 'Fiscalização Offline',
    sub: 'Baixe a base semestral, valide QR Codes no embarque sem sinal e sincronize vistorias ao reconectar.',
  },
  'rotas-mural': {
    eyebrow: 'LINHAS ATIVAS & COMUNICADOS • OFFLINE',
    prefixo: 'Catálogo público de ',
    destaque: 'Rotas & Mural SMEB',
    sub: 'Consulte itinerários, pontos de embarque e avisos oficiais moderados pela Secretaria de Educação.',
  },
  ajustes: {
    eyebrow: 'PREFERÊNCIAS & DIAGNÓSTICO • PORTAL HERMES',
    prefixo: 'Aparência e ',
    destaque: 'Status do Sistema',
    sub: 'Personalize o tema de exibição, acompanhe a conectividade do portal e gerencie o armazenamento local.',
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
            <span class="portal-credential-eyebrow">CREDENCIAL DIGITAL • OFFLINE</span>
            <strong class="portal-credential-title">Carteirinha Estudantil</strong>
          </div>
          <span class="portal-credential-sigla" aria-hidden="true">${getPortalIconSvg('idCard')}</span>
        </div>
        <div class="portal-credential-body">
          <p class="portal-muted">Entre na sua conta para visualizar sua carteirinha digital, QR Code de embarque e pareceres da SMEB mesmo sem internet.</p>
          <div class="portal-credential-actions">
            <button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-open-login-modal="ESTUDANTE">${getPortalIconSvg('lock')}Entrar na Conta</button>
            <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="cartorio">${getPortalIconSvg('shieldCheck')}Validar QR no Cartório</button>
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
        <div class="portal-credential-banner" style="background: #1E3282; color: #FFFFFF;">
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
  const rotaNome = c?.rotaNome || (resumo?.rotaNome ? String(resumo.rotaNome) : 'Rota vinculada');
  const turnoResumo = turnos.length ? turnos.join(' / ') : 'Semestre vigente';
  const validade = c?.carteiraValidaAte
    ? `Válida até ${escapeHtmlPortal(String(c.carteiraValidaAte).slice(0, 10))}`
    : resumo?.statusValidacao
      ? `Situação: ${escapeHtmlPortal(String(resumo.statusValidacao))}`
      : 'Disponível na aba Minha Carteirinha';
  const fotoSafe = c?.fotoDataUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(c.fotoDataUrl) ? c.fotoDataUrl : '';

  return `
    <aside class="portal-home-credential-card" aria-label="Resumo da credencial ativa">
      <div class="portal-credential-banner" style="background: ${escapeHtmlPortal(variante.corBannerHex)}; color: ${escapeHtmlPortal(variante.corTextoBannerHex)};">
        <div>
          <span class="portal-credential-eyebrow">CREDENCIAL ATIVA</span>
          <strong class="portal-credential-title">${escapeHtmlPortal(variante.tituloCartao)}</strong>
        </div>
        <span class="portal-credential-sigla" aria-hidden="true">${escapeHtmlPortal(variante.sigla)}</span>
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
        <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm portal-btn-full" data-portal-goto="carteira">${getPortalIconSvg('qrCode')}Abrir Carteirinha Digital</button>
      </div>
    </aside>
  `;
}

function renderizarPaginaInicial(): void {
  const host = $('viewInicio');
  if (!host) return;
  const semLabel = portalState.semestreAtual?.label || 'Vigente';
  const rotasCount = portalState.rotas.length;
  const sess = portalState.sessao;
  const resumo = portalState.resumoConta;
  const protocolo = resumo?.idAluno ? String(resumo.idAluno) : '';
  const statusAcesso = sess
    ? `${sess.conta.nomeExibicao} (${sess.conta.papel === 'FISCAL' ? 'Servidor' : 'Estudante'})`
    : 'Visitante • Acesso público';

  host.innerHTML = `
    <div class="portal-home-hero portal-card">
      <div class="portal-home-hero-grid">
        <div class="portal-home-hero-main">
          <div class="portal-home-hero-top">
            <span class="eyebrow-pill"><span class="eyebrow-dot" aria-hidden="true"></span><span>PORTAL HERMES • TRANSPORTE ESTUDANTIL</span></span>
            <span class="portal-edition-pill">${escapeHtmlPortal(`SEMESTRE ${semLabel}`)}</span>
          </div>
          <h2 class="portal-home-title">Transporte Estudantil <span class="aurora-text">Digital e Transparente</span></h2>
          <p class="portal-home-subtitle">
            Central única da SMEB Ceará-Mirim/RN para inscrições semestrais, carteirinha digital com QR Code, acompanhamento de rotas e fiscalização de embarque.
          </p>
          <div class="portal-home-cta-row">
            <button type="button" class="btn-portal btn-portal-primary" data-portal-goto="inscricao">${getPortalIconSvg('filePlus')}Fazer Inscrição ou Renovação</button>
            <button type="button" class="btn-portal btn-portal-secondary" data-portal-goto="rotas-mural">${getPortalIconSvg('route')}Ver Rotas e Mural</button>
            ${
              sess
                ? `<button type="button" class="btn-portal btn-portal-ghost" data-portal-goto="conta">${getPortalIconSvg('user')}Ir para Minha Área</button>`
                : `<button type="button" class="btn-portal btn-portal-ghost" data-portal-open-login-modal="ESTUDANTE">${getPortalIconSvg('lock')}Entrar</button>`
            }
          </div>
          <div class="portal-home-metrics">
            <div class="portal-metric-chip">
              <span class="portal-kv-label">Semestre Ativo</span>
              <strong>${escapeHtmlPortal(semLabel)}</strong>
            </div>
            <div class="portal-metric-chip">
              <span class="portal-kv-label">Rotas Publicadas</span>
              <strong>${rotasCount > 0 ? `${rotasCount} ${rotasCount === 1 ? 'rota ativa' : 'rotas ativas'}` : 'Catálogo em atualização'}</strong>
            </div>
            <div class="portal-metric-chip">
              <span class="portal-kv-label">${protocolo ? 'Protocolo' : 'Sessão Atual'}</span>
              <strong${protocolo ? ' class="portal-mono-val"' : ''}>${escapeHtmlPortal(protocolo || statusAcesso)}</strong>
            </div>
          </div>
        </div>
        ${renderCardCredencialInicio()}
      </div>
    </div>

    <div class="portal-home-grid">
      <article class="portal-card portal-home-card">
        <div class="portal-home-card-head">
          <span class="portal-quick-icon" aria-hidden="true">${getPortalIconSvg('user')}</span>
          <div>
            <h3>Estudante</h3>
            <p class="portal-muted">Acompanhamento de protocolo, mensagens e credencial de embarque.</p>
          </div>
        </div>
        <div class="portal-home-card-actions">
          <button type="button" class="portal-home-link-btn" data-portal-goto="consulta"><span class="portal-home-link-label">${getPortalIconSvg('search')}<span>Consultar inscrição</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
          <button type="button" class="portal-home-link-btn" data-portal-goto="conta"><span class="portal-home-link-label">${getPortalIconSvg('idCard')}<span>Área do Estudante</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
          <button type="button" class="portal-home-link-btn" data-portal-goto="carteira"><span class="portal-home-link-label">${getPortalIconSvg('qrCode')}<span>Minha carteirinha</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
        </div>
      </article>

      <article class="portal-card portal-home-card">
        <div class="portal-home-card-head">
          <span class="portal-quick-icon" aria-hidden="true">${getPortalIconSvg('filePlus')}</span>
          <div>
            <h3>Inscrições</h3>
            <p class="portal-muted">Cadastro semestral de novas vagas, renovação e envio de anexos.</p>
          </div>
        </div>
        <div class="portal-home-card-actions">
          <button type="button" class="portal-home-link-btn" data-portal-goto="inscricao"><span class="portal-home-link-label">${getPortalIconSvg('fileCheck')}<span>Inscrição e renovação</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
          <button type="button" class="portal-home-link-btn" data-portal-goto="resgate"><span class="portal-home-link-label">${getPortalIconSvg('upload')}<span>Substituir anexos</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
        </div>
      </article>

      <article class="portal-card portal-home-card">
        <div class="portal-home-card-head">
          <span class="portal-quick-icon" aria-hidden="true">${getPortalIconSvg('shieldCheck')}</span>
          <div>
            <h3>Operação &amp; Transparência</h3>
            <p class="portal-muted">Itinerários oficiais, validação pública de QR, fiscalização e ajustes.</p>
          </div>
        </div>
        <div class="portal-home-card-actions">
          <button type="button" class="portal-home-link-btn" data-portal-goto="rotas-mural"><span class="portal-home-link-label">${getPortalIconSvg('route')}<span>Rotas e mural</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
          <button type="button" class="portal-home-link-btn" data-portal-goto="cartorio"><span class="portal-home-link-label">${getPortalIconSvg('shieldCheck')}<span>Cartório Digital</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
          <button type="button" class="portal-home-link-btn" data-portal-goto="fiscal"><span class="portal-home-link-label">${getPortalIconSvg('qrCode')}<span>Fiscalização QR</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
          <button type="button" class="portal-home-link-btn" data-portal-goto="ajustes"><span class="portal-home-link-label">${getPortalIconSvg('settings')}<span>Ajustes e Status</span></span><span aria-hidden="true">${getPortalIconSvg('chevronRight')}</span></button>
        </div>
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
  if (initialsEl) initialsEl.textContent = sess ? iniciaisPessoa(sess.conta.nomeExibicao) : 'VS';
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
      <div class="portal-profile-menu-divider"></div>
      <button type="button" class="portal-nav-link portal-dropdown-item" role="menuitem" data-portal-open-login-modal="ESTUDANTE">
        ${getPortalIconSvg('lock')}
        <span>Entrar em janela rápida</span>
      </button>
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
  alternarAba('conta');
  if (portalState.sessao) return;
  document.querySelector<HTMLButtonElement>('[data-auth-mode="login"]')?.click();
  const sel = $('authLoginPapel') as HTMLSelectElement | null;
  if (sel) {
    sel.value = papel;
    sel.dispatchEvent(new Event('change'));
  }
  const ident = $('authLoginIdent') as HTMLInputElement | null;
  if (ident) {
    ident.placeholder = papel === 'FISCAL' ? 'Identificador funcional ou matrícula' : '000.000.000-00';
    ident.focus();
  }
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
        <button type="button" class="portal-nav-link portal-nav-dropdown-trigger" aria-haspopup="true" aria-expanded="${groupOpen === 'estudante' ? 'true' : 'false'}" aria-controls="portalMobileMenuEstudante">
          <span>Estudante</span>
          <span class="portal-dropdown-caret" aria-hidden="true">${getPortalIconSvg('chevronDown')}</span>
        </button>
        <div id="portalMobileMenuEstudante" class="portal-dropdown-menu portal-mobile-dropdown-menu" role="menu">
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('consulta')}" role="menuitem" data-portal-tab="consulta"${ariaCurrent('consulta')}>${getPortalIconSvg('search')}<span>Consultar inscrição</span></button>
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('conta')}" role="menuitem" data-portal-tab="conta"${ariaCurrent('conta')}>${getPortalIconSvg('user')}<span>Área do Estudante</span></button>
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('carteira')}" role="menuitem" data-portal-tab="carteira"${ariaCurrent('carteira')}>${getPortalIconSvg('idCard')}<span>Minha carteirinha</span></button>
        </div>
      </div>

      <div class="portal-nav-dropdown portal-mobile-dropdown${groupOpen === 'inscricoes' ? ' open active' : ''}" id="portalMobileDropdownInscricoes">
        <button type="button" class="portal-nav-link portal-nav-dropdown-trigger" aria-haspopup="true" aria-expanded="${groupOpen === 'inscricoes' ? 'true' : 'false'}" aria-controls="portalMobileMenuInscricoes">
          <span>Inscrições</span>
          <span class="portal-dropdown-caret" aria-hidden="true">${getPortalIconSvg('chevronDown')}</span>
        </button>
        <div id="portalMobileMenuInscricoes" class="portal-dropdown-menu portal-mobile-dropdown-menu" role="menu">
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('inscricao')}" role="menuitem" data-portal-tab="inscricao"${ariaCurrent('inscricao')}>${getPortalIconSvg('filePlus')}<span>Inscrição e renovação</span></button>
          <button type="button" class="portal-nav-link portal-dropdown-item${isActive('resgate')}" role="menuitem" data-portal-tab="resgate"${ariaCurrent('resgate')}>${getPortalIconSvg('upload')}<span>Substituir anexos</span></button>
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

    <div class="portal-drawer-shortcuts">
      <span class="portal-drawer-section-title">Atalhos rápidos</span>
      <button type="button" class="portal-drawer-shortcut-btn" data-portal-goto="carteira"><span>${getPortalIconSvg('idCard')}<span>Minha Carteirinha</span></span>${getPortalIconSvg('arrowUpRight')}</button>
      <button type="button" class="portal-drawer-shortcut-btn" data-portal-goto="consulta"><span>${getPortalIconSvg('search')}<span>Consultar Inscrição</span></span>${getPortalIconSvg('arrowUpRight')}</button>
      <button type="button" class="portal-drawer-shortcut-btn" data-portal-goto="conta"><span>${getPortalIconSvg('user')}<span>Área do Estudante</span></span>${getPortalIconSvg('arrowUpRight')}</button>
      <button type="button" class="portal-drawer-shortcut-btn" data-portal-goto="resgate"><span>${getPortalIconSvg('upload')}<span>Substituir Anexos</span></span>${getPortalIconSvg('arrowUpRight')}</button>
    </div>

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
        <button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-portal-open-login-modal="ESTUDANTE">${getPortalIconSvg('lock')}Entrar na Conta</button>
        <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-access="ESTUDANTE">${getPortalIconSvg('user')}Entrar como Estudante</button>
        <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-access="FISCAL">${getPortalIconSvg('briefcase')}Entrar como Servidor</button>
      `
      }
      <button type="button" id="btnMobileResetCache" class="portal-drawer-reset-btn">
        ${getPortalIconSvg('refresh')}
        <span class="portal-drawer-reset-copy">
          <strong>Limpar Cache Local</strong>
          <span class="portal-muted">Atualizar listas e cache público</span>
        </span>
      </button>
    </div>
  `;
}

function fecharTodosDropdowns(exceto?: HTMLElement | null): void {
  document.querySelectorAll<HTMLElement>('.portal-header .portal-nav-dropdown.open').forEach((dd) => {
    if (exceto && dd === exceto) return;
    dd.classList.remove('open');
    dd.querySelector('.portal-nav-dropdown-trigger, .portal-user-capsule-btn')?.setAttribute('aria-expanded', 'false');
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
    ? `${portalState.semestreAtual.label} (${portalState.semestreAtual.codigo})`
    : 'Não carregado';
  const online = navigator.onLine !== false;
  const sess = portalState.sessao;

  host.innerHTML = `
    <div class="portal-section-head">
      <h2>Ajustes &amp; Status do Sistema</h2>
      <p class="portal-muted">Configure a aparência do portal e acompanhe o funcionamento dos serviços em tempo real.</p>
    </div>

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
      </div>

      <div class="portal-subbox portal-stack">
        <div>
          <h3 class="portal-etapa-titulo">Status do Sistema</h3>
          <p class="portal-muted">Monitoramento técnico de rede, catálogo de rotas e cache offline deste aparelho.</p>
        </div>
        <dl class="portal-status-list">
          <div class="portal-status-item">
            <dt>Conectividade</dt>
            <dd><span id="portalAjustesStatusRede" class="portal-badge ${online ? 'badge-ok' : 'badge-warn'}">${getPortalIconSvg(online ? 'wifi' : 'wifiOff')}<span>${online ? 'Online' : 'Modo Offline'}</span></span></dd>
          </div>
          <div class="portal-status-item">
            <dt>Semestre Letivo</dt>
            <dd>${escapeHtmlPortal(semLabel)}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Rotas Carregadas</dt>
            <dd>${portalState.rotas.length} linha(s) e ${portalState.paradas.length} parada(s)</dd>
          </div>
          <div class="portal-status-item">
            <dt>Aplicativo Offline (PWA)</dt>
            <dd>${escapeHtmlPortal(portalState.swStatus)}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Sessão Autenticada</dt>
            <dd>${sess ? escapeHtmlPortal(`${sess.conta.nomeExibicao} (${sess.conta.papel === 'FISCAL' ? 'Servidor' : 'Estudante'})`) : 'Modo visitante'}</dd>
          </div>
          <div class="portal-status-item">
            <dt>Armazenamento Offline</dt>
            <dd>Carteirinha: ${temCarteira ? 'Salva' : 'Não salva'} • Vistorias pendentes: ${filaFiscal}</dd>
          </div>
        </dl>
        <div class="portal-inline-actions">
          <button type="button" id="btnAjustesRecarregarListas" class="btn-portal btn-portal-secondary btn-portal-sm">${getPortalIconSvg('refresh')}Atualizar status e listas</button>
          <button type="button" id="btnAjustesLimparCache" class="btn-portal btn-portal-ghost btn-portal-sm">${getPortalIconSvg('trash')}Limpar cache local</button>
        </div>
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
  mount.classList.toggle('hidden', temDossie);

  const sess = portalState.sessao;
  const contaTitulo = sess ? `Logado: ${sess.conta.nomeExibicao}` : 'Área do Estudante';
  const contaDesc = sess
    ? 'Ver comunicados, carteira e alertas do perfil.'
    : 'Entrar para consultar status, anexos e alertas.';

  const cards: Array<{ tab: PortalTab; icon: PortalIconName; titulo: string; desc: string }> = [
    {
      tab: 'inscricao',
      icon: 'filePlus',
      titulo: 'Inscrição e Renovação',
      desc: 'Solicitar vaga ou renovar cadastro semestral.',
    },
    {
      tab: 'carteira',
      icon: 'idCard',
      titulo: 'Minha Carteirinha',
      desc: 'Apresentar credencial e QR Code mesmo offline.',
    },
    {
      tab: 'rotas-mural',
      icon: 'route',
      titulo: 'Rotas e Mural',
      desc: 'Consultar itinerários, paradas e avisos oficiais.',
    },
    {
      tab: 'conta',
      icon: 'user',
      titulo: contaTitulo,
      desc: contaDesc,
    },
  ];

  mount.innerHTML = `
    <div class="portal-quick-head">
      <span class="portal-kv-label">Acesso rápido ao portal</span>
    </div>
    <div class="portal-quick-grid">
      ${cards
        .map(
          (c) => `
        <button type="button" class="portal-quick-card" data-portal-goto="${c.tab}">
          <span class="portal-quick-icon" aria-hidden="true">${getPortalIconSvg(c.icon)}</span>
          <span class="portal-quick-copy">
            <strong>${escapeHtmlPortal(c.titulo)}</strong>
            <span class="portal-muted">${escapeHtmlPortal(c.desc)}</span>
          </span>
          <span class="portal-quick-arrow" aria-hidden="true">${getPortalIconSvg('chevronRight')}</span>
        </button>
      `,
        )
        .join('')}
    </div>
    <div class="portal-utility-strip">
      <span class="portal-kv-label">Outros serviços</span>
      <div class="portal-inline-actions">
        <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-goto="resgate">${getPortalIconSvg('upload')}Substituir anexos</button>
        <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-goto="cartorio">${getPortalIconSvg('shieldCheck')}Cartório Digital</button>
        <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-goto="fiscal">${getPortalIconSvg('qrCode')}Fiscalização QR</button>
      </div>
    </div>
  `;
}

function atualizarHeroPorAba(tab: PortalTab): void {
  const heroEl = $('portalHero');
  if (heroEl) {
    heroEl.classList.toggle('hidden', tab === 'inicio');
  }
  const cfg = HERO_CONTEXT[tab] || HERO_CONTEXT.inicio;
  const ey = $('portalHeroEyebrow');
  const title = $('portalHeroTitle');
  const sub = $('portalHeroSub');
  if (ey) ey.textContent = cfg.eyebrow;
  if (title) {
    title.innerHTML = `${escapeHtmlPortal(cfg.prefixo)}<span id="portalHeroAccent" class="aurora-text">${escapeHtmlPortal(cfg.destaque)}</span>`;
  }
  if (sub) sub.textContent = cfg.sub;
}

function atualizarBadgeConectividade(): void {
  atualizarStatusSistemaAjustes();
}

function bindSpotlightCards(): void {
  const canHover = window.matchMedia?.('(hover: hover)')?.matches;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (!canHover || reduced) return;
  document.querySelectorAll<HTMLElement>('.portal-card').forEach((card) => {
    card.addEventListener(
      'pointermove',
      (ev: PointerEvent) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mouse-x', `${Math.round(ev.clientX - rect.left)}px`);
        card.style.setProperty('--mouse-y', `${Math.round(ev.clientY - rect.top)}px`);
      },
      { passive: true },
    );
  });
}

function aplicarTema(tema: PortalTheme | string): void {
  const temaNormalizado: PortalTheme = tema === 'dark' ? 'dark' : 'light';
  portalState.temaAtual = temaNormalizado;
  document.documentElement.setAttribute('data-theme', temaNormalizado);
  const metaColorScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (metaColorScheme) {
    metaColorScheme.content = temaNormalizado;
  }
  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content = temaNormalizado === 'dark' ? '#0B0D12' : '#F8F9FA';
  }
  document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]').forEach((btn) => {
    const active = btn.dataset.themeChoice === temaNormalizado;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  try {
    localStorage.setItem('olympos_transporte_theme', temaNormalizado);
  } catch {
    // ignore
  }
}

function alternarAba(tab: PortalTab): void {
  fecharTodosDropdowns();
  fecharMobileSidebar(false);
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
  portalState.tab = tab;

  void runViewTransition(
    () => {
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
      }
    },
    { skip: sameTab || !portalBooted }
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

async function carregarListasPublicas(): Promise<void> {
  const badge = $('inscSemestreBadge');
  try {
    const res = await chamarTransportePublico('getListsInscricao', {});
    portalState.semestreAtual = res.semestreAtual || null;
    portalState.rotas = Array.isArray(res.rotas) ? res.rotas : [];
    portalState.paradas = Array.isArray(res.paradas) ? res.paradas : [];

    if (badge) {
      badge.textContent = portalState.semestreAtual
        ? `Semestre Letivo Vigente: ${portalState.semestreAtual.label} (${portalState.semestreAtual.codigo})`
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
    const selParada = $('inscParadaRef') as HTMLSelectElement | null;
    if (selParada) {
      selParada.innerHTML = '<option value="">Opcional...</option>' +
        portalState.paradas
          .map((p) => `<option value="${escapeHtmlPortal(p.id)}">${escapeHtmlPortal(p.nome)}${p.bairro ? ` — ${escapeHtmlPortal(p.bairro)}` : ''}</option>`)
          .join('');
    }
    if (portalState.tab === 'inicio') {
      renderizarPaginaInicial();
    }
    atualizarStatusSistemaAjustes();
  } catch (err) {
    if (badge) {
      badge.textContent = `Não foi possível carregar semestres/rotas agora: ${(err as Error).message}`;
    }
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
    box.innerHTML = `
      <div class="portal-empty-state">
        <span class="portal-empty-badge">${getPortalIconSvg('lock')}</span>
        <p>Entre na Área do Estudante para consultar sua inscrição.</p>
        <button type="button" class="btn-portal btn-portal-primary" data-consulta-auth-cta>Entrar na Área do Estudante</button>
      </div>
    `;
    box.querySelector('[data-consulta-auth-cta]')?.addEventListener('click', () => {
      alternarAba('conta');
      $('authLoginIdent')?.focus();
    });
    renderizarQuickStartPortal();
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
          </div>
        </div>
        <div class="portal-status-trio">
          <div class="portal-status-tile">
            <span class="portal-kv-label">Atividade</span>
            <span class="portal-badge ${badgeClassStatus(d.statusAtividade)}">Atividade: ${escapeHtmlPortal(d.statusAtividade)}</span>
          </div>
          <div class="portal-status-tile">
            <span class="portal-kv-label">Validação</span>
            <span class="portal-badge ${badgeClassStatus(d.statusValidacao)}">Validação: ${escapeHtmlPortal(d.statusValidacao)}</span>
          </div>
          <div class="portal-status-tile">
            <span class="portal-kv-label">Documentação</span>
            <span class="portal-badge ${badgeClassStatus(d.statusDocs)}">Docs: ${escapeHtmlPortal(d.statusDocs)}</span>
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
      informarNoFormulario('inscStep1Feedback', 'CPF inválido. Verifique os dígitos.', 'erro');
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
    alternarAba('conta');
    informarNoFormulario('authLoginFeedback', 'Entre com sua conta de estudante para continuar a renovação.');
    $('authLoginIdent')?.focus();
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

async function handleCarregarAnexosResgate(e: Event): Promise<void> {
  e.preventDefault();
  const box = $('resgateListaBox');
  const sessao = obterSessaoCampoLocal();
  if (sessao?.conta.papel !== 'ESTUDANTE') {
    if (box) {
      box.innerHTML = `
        <div class="portal-empty-state">
          <span class="portal-empty-badge">${getPortalIconSvg('lock')}</span>
          <p>Entre na Área do Estudante para consultar seus anexos.</p>
          <button type="button" class="btn-portal btn-portal-primary btn-portal-sm" data-resgate-auth-cta>Entrar na Área do Estudante</button>
        </div>
      `;
      box.querySelector('[data-resgate-auth-cta]')?.addEventListener('click', () => {
        alternarAba('conta');
        $('authLoginIdent')?.focus();
      });
    }
    return;
  }
  if (box) box.innerHTML = '<div class="portal-skeleton" aria-label="Carregando anexos da inscrição"></div>';

  try {
    const res = await chamarTransportePublico('consultarMinhaInscricao');
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    if (!res.encontrado || !res.dados) {
      if (box) {
        box.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('info')}</span><p>Nenhuma inscrição disponível para sua conta.</p></div>`;
      }
      return;
    }

    portalState.resgateAnexosAtuais = Array.isArray(res.dados.anexos) ? res.dados.anexos : [];
    portalState.resgateSubstituicoes.clear();
    renderizarListaResgate();
    $('resgateConfirmarWrap')?.classList.remove('hidden');
  } catch (err) {
    if (obterSessaoCampoLocal()?.token !== sessao.token) return;
    if (box) box.textContent = '';
    showToast((err as Error).message, true);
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
            <span>Substituir apenas este arquivo</span>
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
      if (feedback) feedback.textContent = (err as Error).message;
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
    showToast(String(res.mensagem || 'Substituição enviada com sucesso!'));
    const box = $('resgateListaBox');
    if (box) {
      box.innerHTML = `<div class="portal-subbox"><strong>${escapeHtmlPortal(res.mensagem)}</strong><br />Status atual: <span class="portal-badge badge-warn">${escapeHtmlPortal(res.statusValidacao)}</span></div>`;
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
  renderizarQuickStartPortal();
  renderizarMenuAcessoHeader();
  renderizarMobileSidebar();
  if (portalState.tab === 'inicio') {
    renderizarPaginaInicial();
  }
  atualizarStatusSistemaAjustes();
  const anonBox = $('contaAnonBox');
  const logadaBox = $('contaLogadaBox');
  const contaPill = $('portalContaPill');
  const sess = portalState.sessao;

  if (contaPill) {
    if (sess) {
      contaPill.textContent = `${sess.conta.nomeExibicao} (${sess.conta.papel})`;
      contaPill.classList.remove('hidden');
    } else {
      contaPill.textContent = '';
      contaPill.classList.add('hidden');
    }
  }

  if (!anonBox || !logadaBox) return;
  if (!sess) {
    $('consultaResultadoBox')?.replaceChildren();
    $('resgateListaBox')?.replaceChildren();
    $('resgateConfirmarWrap')?.classList.add('hidden');
    portalState.resgateAnexosAtuais = [];
    portalState.resgateSubstituicoes.clear();
    anonBox.classList.remove('hidden');
    logadaBox.classList.add('hidden');
    logadaBox.replaceChildren();
    return;
  }

  anonBox.classList.add('hidden');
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
          ? `<div class="portal-callout">${getPortalIconSvg('bus')}<div>Inscrição ativa: <strong>${escapeHtmlPortal(resInsc.rotaNome || 'Rota a definir')}</strong> — Validação: <span class="portal-badge ${badgeClassStatus(String(resInsc.statusValidacao || ''))}">${escapeHtmlPortal(resInsc.statusValidacao)}</span></div></div>`
          : ''
      }
      ${
        sess.conta.papel === 'FISCAL'
          ? '<div><button type="button" id="btnAuthIrFiscal" class="btn-portal btn-portal-primary btn-portal-sm">Abrir Módulo de Fiscalização QR</button></div>'
          : `<div class="portal-actions-row">
              <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="consulta">${getPortalIconSvg('search')}Ver inscrição</button>
              <button type="button" class="btn-portal btn-portal-secondary btn-portal-sm" data-portal-goto="carteira">${getPortalIconSvg('idCard')}Carteirinha</button>
              <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-goto="resgate">${getPortalIconSvg('upload')}Substituir anexos</button>
              <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm" data-portal-goto="rotas-mural">${getPortalIconSvg('route')}Rotas e Mural</button>
            </div>`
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
      box.innerHTML = `<div class="portal-subbox"><p>${escapeHtmlPortal((err as Error).message)}</p></div>`;
      statusModo.textContent = 'Não foi possível atualizar sua carteirinha.';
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
  if (!box) return;
  const parsed = normalizarConsultaCartorio(codigoRaw);
  if (parsed.tipo === 'INVALIDO') {
    showToast('Informe um QR OLYMPOS-CM, protocolo CM-AAAA-NNNN ou hash >= 12 hex.', true);
    return;
  }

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

  if (badgeFila) {
    badgeFila.textContent = `Fila: ${fila.length} pendente(s)`;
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
    showToast(`Snapshot offline atualizado (${snap.registros.length} registros)!`);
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
    return parsed;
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
  mount.innerHTML = `
    <form id="formMuralContribuir" class="portal-subbox portal-stack" novalidate>
      <strong>Enviar Aviso Comunitário para Moderação SMEB</strong>
      <div class="portal-grid-2">
        <div class="portal-field">
          <label for="muralInputTitulo">Título *</label>
          <input id="muralInputTitulo" type="text" maxlength="120" placeholder="Ex.: Ponto provisório na parada central" required />
        </div>
        <div class="portal-field">
          <label for="muralInputRota">Rota relacionada (opcional)</label>
          <select id="muralInputRota">
            <option value="">Aviso geral</option>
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
      showToast('Informe título (>= 4 caracteres) e mensagem (>= 8 caracteres).', true);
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
  $('catalogoRotasBox')?.classList.toggle('hidden', !showRotas);
  $('muralContribuirMount')?.classList.toggle('hidden', !showMural);
  $('muralAvisosBox')?.classList.toggle('hidden', !showMural);
  $('muralCategoriaBar')?.classList.toggle('hidden', !showMural);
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

function etiquetaTipoParada(no: NoDiagramaParada): string {
  if (no.tipo === 'origem') return 'Ponto inicial';
  if (no.tipo === 'destino') return 'Ponto final';
  return `Parada ${no.indice}`;
}

function descreverLocalParada(no: NoDiagramaParada): string {
  const partes = [no.bairro, no.referencia].map((v) => String(v || '').trim()).filter(Boolean);
  return partes.length > 0 ? partes.join(' • ') : 'Ponto cadastrado no itinerário oficial SMEB';
}

function descreverMetaParada(no: NoDiagramaParada, rota?: RotaCatalogoDTO): string {
  const turnos = no.turnos.length > 0 ? no.turnos : rota?.turnos || [];
  const turnoStr = turnos.length > 0 ? turnos.join(', ') : 'Turnos da rota';
  return `Ordem ${no.ordem} • ${turnoStr}`;
}

function renderizarDiagramaRotasHtml(
  rotasFiltradas: readonly RotaCatalogoDTO[],
  paradasMapa: Map<string, ParadaCatalogoDTO[]>,
): string {
  if (!rotasFiltradas.length) return '';
  const rotaAtiva =
    rotasFiltradas.find((r) => r.id === portalState.rotaDiagramaSelecionadaId) || rotasFiltradas[0];
  portalState.rotaDiagramaSelecionadaId = rotaAtiva.id;

  const paradasRota = paradasMapa.get(rotaAtiva.id) || [];
  const nos = construirNosDiagramaParadas(paradasRota);
  const noAtivo = nos.find((n) => n.id === portalState.paradaDiagramaSelecionadaId) || nos[0] || null;
  portalState.paradaDiagramaSelecionadaId = noAtivo?.id || '';

  const trajetoD = construirPathSvgTrajeto(nos, 800, 300);
  const origemDestino = [rotaAtiva.origem, rotaAtiva.destino].filter(Boolean).join(' → ');
  const capMeta =
    Number(rotaAtiva.capacidade_estimada || 0) > 0
      ? ` • Cap. est.: ${Number(rotaAtiva.capacidade_estimada)}`
      : '';

  return `
    <section id="rotasDiagramaSection" class="portal-route-diagram-shell" aria-label="Diagrama de rotas e pontos de embarque">
      <div class="portal-route-diagram-head">
        <div class="portal-route-diagram-title-wrap">
          <span class="portal-route-diagram-icon" aria-hidden="true">${getPortalIconSvg('route')}</span>
          <div class="portal-route-diagram-title-copy">
            <h3>${escapeHtmlPortal(rotaAtiva.nome)}</h3>
            <p class="portal-muted">${escapeHtmlPortal(origemDestino || 'Itinerário oficial da SMEB')}</p>
          </div>
        </div>
        <div class="portal-route-diagram-controls">
          <span class="portal-code-pill">${escapeHtmlPortal(rotaAtiva.codigo)} • ${nos.length} ${nos.length === 1 ? 'parada' : 'paradas'}${escapeHtmlPortal(capMeta)}</span>
          ${
            rotasFiltradas.length > 1
              ? `<select id="rotasDiagramaSelect" class="portal-route-diagram-select" aria-label="Selecionar rota no diagrama">
                  ${rotasFiltradas
                    .map(
                      (r) =>
                        `<option value="${escapeHtmlPortal(r.id)}"${r.id === rotaAtiva.id ? ' selected' : ''}>${escapeHtmlPortal(r.nome)} (${escapeHtmlPortal(r.codigo)})</option>`,
                    )
                    .join('')}
                </select>`
              : ''
          }
        </div>
      </div>

      ${
        nos.length > 0 && noAtivo
          ? `<div class="portal-route-diagram-grid">
              <div class="portal-route-canvas-card">
                <div class="portal-route-stage">
                  <svg viewBox="0 0 800 300" class="portal-route-svg" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                      <pattern id="portalRouteGridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
                        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="currentColor" stroke-opacity="0.09" stroke-width="1"></path>
                      </pattern>
                    </defs>
                    <rect width="800" height="300" fill="url(#portalRouteGridPattern)"></rect>
                    ${trajetoD ? `<path d="${trajetoD}" class="portal-route-path" fill="none" stroke-width="4" stroke-dasharray="8 6" stroke-linecap="round"></path>` : ''}
                  </svg>
                  ${nos
                    .map((n) => {
                      const active = n.id === noAtivo.id;
                      const kindCls = `is-${n.tipo}`;
                      return `
                        <button
                          type="button"
                          class="portal-stop-pin ${kindCls}${active ? ' is-active' : ''}"
                          style="left: ${n.xPct}%; top: ${n.yPct}%"
                          data-diagram-stop-id="${escapeHtmlPortal(n.id)}"
                          aria-pressed="${active ? 'true' : 'false'}"
                          aria-label="${escapeHtmlPortal(`${n.indice}. ${n.nome} (${etiquetaTipoParada(n)})`)}"
                        >
                          <span class="portal-stop-pin-label">
                            <span class="portal-stop-pin-num">${n.indice}</span>
                            <span class="portal-stop-pin-name">• ${escapeHtmlPortal(n.nome)}</span>
                          </span>
                          <span class="portal-stop-pin-dot" aria-hidden="true"></span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>

                <div class="portal-stop-detail-card" aria-live="polite">
                  <div class="portal-stop-detail-top">
                    <strong id="rotasDiagramaStopTitle">${escapeHtmlPortal(noAtivo.nome)}</strong>
                    <span id="rotasDiagramaStopBadge" class="portal-badge badge-info">${escapeHtmlPortal(etiquetaTipoParada(noAtivo))}</span>
                  </div>
                  <p id="rotasDiagramaStopRef" class="portal-muted">${escapeHtmlPortal(descreverLocalParada(noAtivo))}</p>
                  <div class="portal-stop-detail-foot">
                    <span id="rotasDiagramaStopMeta" class="portal-code-pill">${escapeHtmlPortal(descreverMetaParada(noAtivo, rotaAtiva))}</span>
                    <span class="portal-muted portal-stop-detail-note">Sequência oficial de pontos de embarque — itinerário SMEB</span>
                  </div>
                </div>
              </div>

              <aside class="portal-stop-list-panel" aria-label="Sequência de pontos de embarque">
                <div class="portal-stop-list-head">
                  <strong>Pontos de Embarque</strong>
                  <span class="portal-code-pill">${escapeHtmlPortal(rotaAtiva.codigo)}</span>
                </div>
                <div class="portal-stop-list">
                  ${nos
                    .map((n) => {
                      const active = n.id === noAtivo.id;
                      const loc = [n.bairro, n.referencia].filter(Boolean).join(' • ');
                      return `
                        <button
                          type="button"
                          class="portal-stop-list-item${active ? ' is-active' : ''}"
                          data-diagram-stop-id="${escapeHtmlPortal(n.id)}"
                          aria-pressed="${active ? 'true' : 'false'}"
                        >
                          <span class="portal-stop-list-copy">
                            <span class="portal-stop-list-name">${n.indice}. ${escapeHtmlPortal(n.nome)}</span>
                            ${loc ? `<span class="portal-muted portal-stop-list-sub">${escapeHtmlPortal(loc)}</span>` : ''}
                          </span>
                          <span class="portal-code-pill">#${n.ordem}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </aside>
            </div>`
          : `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('mapPin')}</span><p>Esta rota ainda não possui pontos de embarque cadastrados no catálogo.</p></div>`
      }
    </section>
  `;
}

function selecionarParadaNoDiagrama(stopId: string): void {
  if (!catalogoMuralMemoria || !stopId) return;
  const paradasMapa = agruparParadasPorRota(catalogoMuralMemoria.paradas);
  const rotaAtiva = catalogoMuralMemoria.rotas.find((r) => r.id === portalState.rotaDiagramaSelecionadaId);
  if (!rotaAtiva) return;
  const nos = construirNosDiagramaParadas(paradasMapa.get(rotaAtiva.id) || []);
  const no = nos.find((n) => n.id === stopId);
  if (!no) return;

  portalState.paradaDiagramaSelecionadaId = no.id;
  document.querySelectorAll<HTMLButtonElement>('[data-diagram-stop-id]').forEach((btn) => {
    const active = btn.dataset.diagramStopId === no.id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const titleEl = $('rotasDiagramaStopTitle');
  const badgeEl = $('rotasDiagramaStopBadge');
  const refEl = $('rotasDiagramaStopRef');
  const metaEl = $('rotasDiagramaStopMeta');
  if (titleEl) titleEl.textContent = no.nome;
  if (badgeEl) badgeEl.textContent = etiquetaTipoParada(no);
  if (refEl) refEl.textContent = descreverLocalParada(no);
  if (metaEl) metaEl.textContent = descreverMetaParada(no, rotaAtiva);
}

function renderizarCatalogoEMural(snap: SnapshotCatalogoMural): void {
  const avisosBox = $('muralAvisosBox');
  const rotasBox = $('catalogoRotasBox');
  const turnoFiltro = ($('rotasMuralTurnoFilter') as HTMLSelectElement | null)?.value || '';
  const busca = ($('rotasMuralBusca') as HTMLInputElement | null)?.value || '';

  const avisosOrdenados = filtrarAvisosPorCategoria(ordenarAvisosMural(snap.avisos), portalState.muralCategoriaFiltro);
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
            .map(
              (a) => `
            <article class="mural-aviso-card ${a.fixado ? 'mural-fixado' : ''}" data-aviso-id="${escapeHtmlPortal(a.id)}">
              <div class="mural-aviso-head">
                <strong class="mural-aviso-title">${a.fixado ? '[FIXADO] ' : ''}${escapeHtmlPortal(a.titulo)}</strong>
                <span class="portal-badge ${a.categoria === 'URGENTE' ? 'badge-err' : 'badge-ok'}">${escapeHtmlPortal(a.categoria)}</span>
              </div>
              <p class="mural-aviso-body">${escapeHtmlPortal(a.texto)}</p>
              <div class="mural-aviso-foot">
                <span class="portal-muted mural-aviso-meta">${escapeHtmlPortal(a.autor_exibicao)}${a.rota_nome ? ` • ${escapeHtmlPortal(a.rota_nome)}` : ''}</span>
                <div class="portal-inline-actions">
                  <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm mural-btn-voto" data-voto-aviso="${escapeHtmlPortal(a.id)}" data-voto-tipo="POSITIVO">Útil (${Number(a.votos_positivos || 0)})</button>
                  <button type="button" class="btn-portal btn-portal-ghost btn-portal-sm mural-btn-voto" data-voto-aviso="${escapeHtmlPortal(a.id)}" data-voto-tipo="NEGATIVO">Atenção (${Number(a.votos_negativos || 0)})</button>
                </div>
              </div>
            </article>
          `,
            )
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

  const rotasFiltradas = filtrarRotasCatalogo(snap.rotas, turnoFiltro, busca);
  const paradasMapa = agruparParadasPorRota(snap.paradas);
  if (rotasBox) {
    if (rotasFiltradas.length === 0) {
      rotasBox.innerHTML = `<div class="portal-empty-state"><span class="portal-empty-badge">${getPortalIconSvg('route')}</span><p>Nenhuma rota encontrada para o filtro selecionado.</p></div>`;
    } else {
      rotasBox.innerHTML = `
        <div class="portal-stack">
          ${renderizarDiagramaRotasHtml(rotasFiltradas, paradasMapa)}
          <div class="portal-section-subhead">
            <h3>Rotas Disponíveis (${rotasFiltradas.length})</h3>
          </div>
          <div class="portal-rotas-grid">
            ${rotasFiltradas
              .map((r) => {
                const paradasRota = paradasMapa.get(r.id) || [];
                const isDiag = r.id === portalState.rotaDiagramaSelecionadaId;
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
                      <button type="button" class="btn-portal ${isDiag ? 'btn-portal-secondary' : 'btn-portal-ghost'} btn-portal-sm" data-diagram-select-rota="${escapeHtmlPortal(r.id)}">${getPortalIconSvg('route')}${isDiag ? 'No diagrama acima' : 'Ver no diagrama'}</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      $('rotasDiagramaSelect')?.addEventListener('change', (e) => {
        portalState.rotaDiagramaSelecionadaId = (e.target as HTMLSelectElement).value || '';
        portalState.paradaDiagramaSelecionadaId = '';
        if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
      });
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
        avisos: Array.isArray(res.avisos) ? res.avisos : [],
      };
      catalogoMuralMemoria = snap;
      try {
        localStorage.setItem(OFFLINE_ROTAS_MURAL_KEY, JSON.stringify(snap));
      } catch {
        // ignore quota error
      }
      renderizarCatalogoEMural(snap);
      if (statusEl) {
        statusEl.textContent = `Catálogo sincronizado (${snap.rotas.length} rota(s), ${snap.avisos.length} aviso(s)) e salvo para consulta offline.`;
      }
      return;
    } catch (err) {
      if (snapLocal) {
        catalogoMuralMemoria = snapLocal;
        renderizarCatalogoEMural(snapLocal);
        if (statusEl) statusEl.textContent = `Exibindo catálogo offline salvo (${(err as Error).message}).`;
        return;
      }
    }
  }
  if (snapLocal) {
    catalogoMuralMemoria = snapLocal;
    renderizarCatalogoEMural(snapLocal);
    if (statusEl) statusEl.textContent = 'Modo Offline ativo — exibindo último catálogo de rotas e mural salvo.';
  } else if (statusEl) {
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
      portalState.swStatus = reg.active ? 'Ativo (cache pronto)' : 'Instalando';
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

  $('btnPortalSwAtualizar')?.addEventListener('click', () => {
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

    const themeBtn = target.closest<HTMLButtonElement>('[data-theme-choice]');
    if (themeBtn) {
      const choice: PortalTheme = themeBtn.dataset.themeChoice === 'dark' ? 'dark' : 'light';
      aplicarTema(choice);
      return;
    }

    if (target.closest('#btnAjustesRecarregarListas')) {
      void carregarListasPublicas().then(() => {
        atualizarStatusSistemaAjustes();
        showToast('Status e catálogo de rotas atualizados.');
      });
      return;
    }

    if (target.closest('#btnAjustesLimparCache') || target.closest('#btnMobileResetCache')) {
      try {
        localStorage.removeItem(OFFLINE_ROTAS_MURAL_KEY);
      } catch {
        // ignore
      }
      atualizarStatusSistemaAjustes();
      fecharMobileSidebar(false);
      showToast('Cache público de rotas/avisos limpo deste aparelho.');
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
      abrirModalLogin(papel);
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

    const diagStopBtn = target.closest<HTMLButtonElement>('[data-diagram-stop-id]');
    if (diagStopBtn?.dataset.diagramStopId) {
      selecionarParadaNoDiagrama(diagStopBtn.dataset.diagramStopId);
      return;
    }

    const diagRotaBtn = target.closest<HTMLButtonElement>('[data-diagram-select-rota]');
    if (diagRotaBtn?.dataset.diagramSelectRota && catalogoMuralMemoria) {
      portalState.rotaDiagramaSelecionadaId = diagRotaBtn.dataset.diagramSelectRota;
      portalState.paradaDiagramaSelecionadaId = '';
      renderizarCatalogoEMural(catalogoMuralMemoria);
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      $('rotasDiagramaSection')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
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
        dd.classList.toggle('open', !isOpen);
        ddTrigger.setAttribute('aria-expanded', !isOpen ? 'true' : 'false');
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

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      fecharTodosDropdowns();
      fecharMobileSidebar();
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
    aplicarTema(savedTheme === 'dark' ? 'dark' : 'light');
  } catch {
    aplicarTema('light');
  }

  bindMascaraCpf('inscCpfInput');
  $('inscCpfInput')?.addEventListener('input', (e) => {
    (e.target as HTMLInputElement).removeAttribute('aria-invalid');
    informarNoFormulario('inscStep1Feedback', '');
  });
  for (const [papelId, campoId] of [
    ['authLoginPapel', 'authLoginIdent'],
    ['authRecPapel', 'authRecCpf'],
    ['modalLoginPapel', 'modalLoginIdent'],
    ['modalRecPapel', 'modalRecCpf'],
  ]) {
    const papel = $(papelId) as HTMLSelectElement | null;
    const campo = $(campoId) as HTMLInputElement | null;
    if (!papel || !campo) continue;
    const atualizarTeclado = () => {
      campo.inputMode = papel.value === 'ESTUDANTE' ? 'numeric' : 'text';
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
  $('btnFiscalIrLogin')?.addEventListener('click', () => alternarAba('conta'));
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
  $('rotasMuralTurnoFilter')?.addEventListener('change', () => {
    if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
  });
  $('rotasMuralBusca')?.addEventListener('input', () => {
    if (catalogoMuralMemoria) renderizarCatalogoEMural(catalogoMuralMemoria);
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

  document.querySelectorAll<HTMLButtonElement>('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.authMode || 'login';
      document.querySelectorAll<HTMLButtonElement>('[data-auth-mode]').forEach((other) => {
        const isSel = other.dataset.authMode === mode;
        other.classList.toggle('btn-portal-secondary', isSel);
        other.classList.toggle('btn-portal-ghost', !isSel);
        other.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
      $('formContaLogin')?.classList.toggle('hidden', mode !== 'login');
      $('contaPrimeiroAcessoBox')?.classList.toggle('hidden', mode !== 'primeiro-acesso');
      $('formContaRecuperarBox')?.classList.toggle('hidden', mode !== 'recuperar');
    });
  });
  $('btnPrimeiroAcessoPin')?.addEventListener('click', () => {
    document.querySelector<HTMLButtonElement>('[data-auth-mode="recuperar"]')?.click();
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
      if (portalState.tab === 'conta') {
        if (sess.conta.papel === 'ESTUDANTE' && ($('inscTipoFluxo') as HTMLSelectElement | null)?.value === 'RENOVACAO') {
          alternarAba('inscricao');
          $('inscCpfInput')?.focus();
        } else {
          $('contaLogadaBox')?.querySelector<HTMLElement>('h3')?.focus();
        }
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
      document.querySelector<HTMLButtonElement>('[data-auth-mode="login"]')?.click();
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
        <div class="portal-hero-meta">
          <span id="portalContaPill" class="portal-badge badge-info hidden"></span>
        </div>
      </div>
      <h2 id="portalHeroTitle" class="portal-hero-title">Transporte Estudantil <span id="portalHeroAccent" class="aurora-text">Digital e Transparente</span></h2>
      <p id="portalHeroSub" class="portal-hero-sub"></p>
    `;
  }
}

function hidratarSecoesEstaticas(): void {
  const fiscal = $('viewFiscal');
  if (fiscal && !fiscal.children.length) {
    fiscal.innerHTML = `
      <div class="portal-section-head">
        <h2>Fiscalização de Embarque — Leitor QR Offline</h2>
        <p id="fiscalStatusModo" class="portal-muted" aria-live="polite">Baixe a base semestral como Fiscal para validar carteirinhas offline e sincronizar as vistorias depois.</p>
      </div>
      <div class="portal-header-actions portal-actions-row fiscal-ops-bar">
        <button type="button" id="btnFiscalBaixarSnapshot" class="btn-portal btn-portal-primary btn-portal-sm">Baixar Base Offline</button>
        <button type="button" id="btnFiscalSincronizar" class="btn-portal btn-portal-secondary btn-portal-sm"><span data-portal-icon="refresh"></span>Sincronizar Fila</button>
        <span id="fiscalContadorFila" class="portal-badge badge-warn">Fila: 0 pendente(s)</span>
      </div>
      <div id="fiscalAvisoAuth" class="portal-subbox hidden">
        <p><strong>Acesso de Fiscal necessário para baixar snapshot e sincronizar vistorias.</strong> Entre com uma conta <strong>FISCAL</strong> na Área de Acesso ou utilize a base offline já salva neste aparelho.</p>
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
        <h2>Rotas Disponíveis &amp; Mural Oficial</h2>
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
          <button type="button" id="btnRotasMuralAtualizar" class="btn-portal btn-portal-secondary btn-portal-sm"><span data-portal-icon="refresh"></span>Atualizar</button>
        </div>
      </div>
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
  renderizarPopoverNotificacoes();
  return sess;
}

function alternarAbaModalLogin(mode: 'login' | 'primeiro-acesso' | 'pin'): void {
  document.querySelectorAll<HTMLButtonElement>('[data-modal-auth-mode]').forEach((tab) => {
    const sel = tab.dataset.modalAuthMode === mode;
    tab.classList.toggle('active', sel);
    tab.setAttribute('aria-selected', sel ? 'true' : 'false');
  });
  $('formModalLogin')?.classList.toggle('hidden', mode !== 'login');
  $('modalPrimeiroAcessoBox')?.classList.toggle('hidden', mode !== 'primeiro-acesso');
  $('formModalSolicitarPin')?.classList.toggle('hidden', mode !== 'pin');
}

function abrirModalLogin(papel: 'ESTUDANTE' | 'FISCAL' = 'ESTUDANTE'): void {
  fecharTodosDropdowns();
  fecharMobileSidebar(false);
  const dlg = $('portalLoginDialog') as HTMLDialogElement | null;
  if (!dlg) {
    abrirAcessoPorPerfil(papel);
    return;
  }
  alternarAbaModalLogin('login');
  const sel = $('modalLoginPapel') as HTMLSelectElement | null;
  if (sel) {
    sel.value = papel;
    sel.dispatchEvent(new Event('change'));
  }
  const ident = $('modalLoginIdent') as HTMLInputElement | null;
  if (ident) {
    ident.placeholder = papel === 'FISCAL' ? 'Identificador funcional ou matrícula' : '000.000.000-00';
  }
  informarNoFormulario('modalLoginFeedback', '');
  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
  ident?.focus();
}

function fecharModalLogin(): void {
  const dlg = $('portalLoginDialog') as HTMLDialogElement | null;
  if (!dlg) return;
  if (typeof dlg.close === 'function' && dlg.open) {
    dlg.close();
  } else {
    dlg.removeAttribute('open');
  }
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
            <span class="portal-login-eyebrow">PORTAL HERMES • ACESSO SEGURO</span>
            <h2 id="portalLoginModalTitle">Área do Estudante &amp; Fiscais</h2>
          </div>
        </div>
        <button type="button" id="btnFecharPortalLoginModal" class="portal-drawer-close-btn" aria-label="Fechar janela de login">
          ${getPortalIconSvg('close')}
        </button>
      </header>
      <div class="portal-login-dialog-body">
        <p class="portal-muted">Entre com seu CPF ou identificador para acompanhar sua inscrição, comunicados e carteirinha digital.</p>
        <div class="portal-login-tabs" role="tablist" aria-label="Modos de acesso rápido">
          <button type="button" role="tab" aria-selected="true" class="portal-login-tab active" data-modal-auth-mode="login">Entrar</button>
          <button type="button" role="tab" aria-selected="false" class="portal-login-tab" data-modal-auth-mode="primeiro-acesso">1º Acesso</button>
          <button type="button" role="tab" aria-selected="false" class="portal-login-tab" data-modal-auth-mode="pin">PIN</button>
        </div>

        <form id="formModalLogin" class="portal-stack" novalidate>
          <div class="portal-field">
            <label for="modalLoginPapel">Perfil de Acesso</label>
            <select id="modalLoginPapel">
              <option value="ESTUDANTE">Estudante</option>
              <option value="FISCAL">Servidor / Fiscal Autorizado</option>
            </select>
          </div>
          <div class="portal-field">
            <label for="modalLoginIdent">CPF ou Identificador *</label>
            <input id="modalLoginIdent" type="text" inputmode="numeric" autocomplete="username" maxlength="60" placeholder="000.000.000-00" required />
          </div>
          <div class="portal-field">
            <label for="modalLoginSenha">Senha *</label>
            <input id="modalLoginSenha" type="password" autocomplete="current-password" maxlength="128" placeholder="••••••••" required />
          </div>
          <div id="modalLoginFeedback" class="portal-inline-msg" role="status"></div>
          <button type="submit" id="btnModalLoginEntrar" class="btn-portal btn-portal-primary portal-btn-full">Entrar na Área ${getPortalIconSvg('arrowRight')}</button>
        </form>

        <div id="modalPrimeiroAcessoBox" class="portal-subbox hidden">
          <p class="portal-muted">Procure a equipe do Transporte Escolar da SMEB para ativar sua conta.</p>
          <p class="portal-muted">Após confirmar seu e-mail no atendimento, solicite o PIN na aba ao lado para definir sua senha.</p>
          <button type="button" id="btnModalIrPin" class="btn-portal btn-portal-secondary btn-portal-sm">Definir senha por PIN</button>
        </div>

        <form id="formModalSolicitarPin" class="portal-stack hidden" novalidate>
          <div class="portal-field">
            <label for="modalRecPapel">Perfil de acesso</label>
            <select id="modalRecPapel">
              <option value="ESTUDANTE">Estudante</option>
              <option value="FISCAL">Servidor / Fiscal Autorizado</option>
            </select>
          </div>
          <div class="portal-field">
            <label for="modalRecCpf">CPF ou identificador para envio do PIN *</label>
            <input id="modalRecCpf" type="text" inputmode="numeric" autocomplete="username" maxlength="60" placeholder="000.000.000-00" required />
          </div>
          <div id="modalPinFeedback" class="portal-inline-msg" role="status"></div>
          <div class="portal-inline-actions">
            <button type="submit" id="btnModalSolicitarPin" class="btn-portal btn-portal-primary btn-portal-sm">Solicitar PIN</button>
            <button type="button" id="btnModalAbrirRecuperarCompleto" class="btn-portal btn-portal-ghost btn-portal-sm">Já tenho o código PIN</button>
          </div>
        </form>
      </div>
    </article>
  `;
  document.body.appendChild(dlg);

  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) fecharModalLogin();
  });
  $('btnFecharPortalLoginModal')?.addEventListener('click', fecharModalLogin);
  dlg.querySelectorAll<HTMLButtonElement>('[data-modal-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      alternarAbaModalLogin((btn.dataset.modalAuthMode as 'login' | 'primeiro-acesso' | 'pin') || 'login');
    });
  });
  $('btnModalIrPin')?.addEventListener('click', () => {
    alternarAbaModalLogin('pin');
    $('modalRecCpf')?.focus();
  });
  $('btnModalAbrirRecuperarCompleto')?.addEventListener('click', () => {
    fecharModalLogin();
    alternarAba('conta');
    document.querySelector<HTMLButtonElement>('[data-auth-mode="recuperar"]')?.click();
    $('authPinCodigo')?.focus();
  });

  $('formModalLogin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = $('btnModalLoginEntrar') as HTMLButtonElement | null;
    const ident = $('modalLoginIdent') as HTMLInputElement | null;
    const senha = $('modalLoginSenha') as HTMLInputElement | null;
    if (botao?.disabled || portalState.sessao) return;
    if (!ident?.value.trim() || !senha?.value) {
      informarNoFormulario('modalLoginFeedback', 'Informe seu CPF ou identificador e a senha.', 'erro');
      (ident?.value.trim() ? senha : ident)?.focus();
      return;
    }
    if (botao) botao.disabled = true;
    informarNoFormulario('modalLoginFeedback', 'Verificando seu acesso…');
    try {
      const papel = ($('modalLoginPapel') as HTMLSelectElement | null)?.value || 'ESTUDANTE';
      const sess = await executarAutenticacaoCampo(papel, ident.value, senha.value);
      if (senha) senha.value = '';
      informarNoFormulario('modalLoginFeedback', '');
      fecharModalLogin();
      showToast(`Bem-vindo(a), ${sess.conta.nomeExibicao}!`);
    } catch (err) {
      informarNoFormulario('modalLoginFeedback', (err as Error).message, 'erro');
    } finally {
      if (botao) botao.disabled = false;
    }
  });

  $('formModalSolicitarPin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = $('btnModalSolicitarPin') as HTMLButtonElement | null;
    const ident = $('modalRecCpf') as HTMLInputElement | null;
    if (botao?.disabled) return;
    if (!ident?.value.trim()) {
      informarNoFormulario('modalPinFeedback', 'Informe seu CPF ou identificador para solicitar o PIN.', 'erro');
      ident?.focus();
      return;
    }
    if (botao) botao.disabled = true;
    informarNoFormulario('modalPinFeedback', 'Solicitando o código…');
    try {
      const res = await chamarTransporteAuth('solicitar_recuperacao', {
        papel: ($('modalRecPapel') as HTMLSelectElement | null)?.value || 'ESTUDANTE',
        identificador: ident.value,
      });
      informarNoFormulario('modalPinFeedback', String(res.mensagem || 'Solicitação registrada.'), 'sucesso');
    } catch (err) {
      informarNoFormulario('modalPinFeedback', (err as Error).message, 'erro');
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

  try {
    const params = new URLSearchParams(window.location.search);
    const validarParam = (params.get('validar') || '').trim();
    if (validarParam) {
      const inp = $('cartorioCodigoInput') as HTMLInputElement | null;
      if (inp) inp.value = validarParam;
      alternarAba('cartorio');
      void executarValidacaoCartorio(validarParam);
    }
  } catch {
    // ignore URLSearchParams error
  }
  portalBooted = true;
}

void initPortal();
