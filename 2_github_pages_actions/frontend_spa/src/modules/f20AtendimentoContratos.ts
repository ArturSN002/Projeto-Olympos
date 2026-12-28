/**
 * Atendimento Conversacional Oficial — Contratos puros, cliente anônimo,
 * simulador editorial local e elegibilidade do console.
 *
 * Garantias:
 *   - Sem dependência de DOM; testável diretamente via Vitest.
 *   - Widget público permanece inativo por padrão até homologação conjunta.
 *   - POST anônimo sem query params, sem Authorization, sem apikey e `credentials: 'omit'`.
 *   - Zero fallback para cache interno, IA ou cadastro de estudantes.
 *   - Simulador local opera exclusivamente em memória, sem HTTP nem contagem pública.
 */

import { DEFAULT_PUBLIC_SUPABASE_URL } from '../services/supabaseClient';

export type AtendimentoIntencao =
  | 'MENU'
  | 'ESCOLAS'
  | 'AUTENTICIDADE'
  | 'TRANSPORTE'
  | 'DIARIO'
  | 'PROTOCOLO'
  | 'NAO_RECONHECIDA';

export type AtendimentoIntencaoCatalogo =
  | 'ESCOLAS'
  | 'AUTENTICIDADE'
  | 'TRANSPORTE'
  | 'DIARIO'
  | 'PROTOCOLO';

export type AtendimentoCanal = 'WEB_PUBLICO' | 'TELEGRAM' | 'WHATSAPP_CLOUD';

export interface CatalogoIntencaoItem {
  intencao: AtendimentoIntencaoCatalogo;
  atalho: number | null;
  titulo: string;
  orientacao: string;
  ativo: boolean;
}

export interface MetricaDiariaAtendimento {
  dia: string;
  canal: AtendimentoCanal;
  intencao: AtendimentoIntencao;
  consultas: number;
}

export type ModoComandoGuiado =
  | 'MENU'
  | 'ESCOLAS'
  | 'AUTENTICIDADE_ATO'
  | 'AUTENTICIDADE_CERTIFICADO'
  | 'TRANSPORTE'
  | 'DIARIO'
  | 'PROTOCOLO';

export type AtendimentoConsultaResultado =
  | { ok: true; status: 200; intencao: AtendimentoIntencao; resposta: string }
  | {
      ok: false;
      status: number;
      codigo:
        | 'ENTRADA_INVALIDA'
        | 'LIMITE_DE_CONSULTAS'
        | 'ATENDIMENTO_INDISPONIVEL'
        | 'ABORTADO';
      mensagem: string;
      retryAfterSeconds?: number;
      abortado?: boolean;
    };

export interface ComandoInterpretado {
  intencao: AtendimentoIntencao;
  codigo: string | null;
}

export interface ContextoElegibilidadeConsole {
  autenticado?: boolean;
  ativo?: boolean;
  setorCodigo?: string | null;
  cargoSetor?: string | null;
  permissoes?: string[];
  origem?: 'rpc' | 'fallback_legado' | 'visitante' | string | null;
}

export type ElegibilidadeConsoleAtendimento =
  | 'AUTORIZADO'
  | 'REQUER_AAL2'
  | 'PERMISSOES_NAO_CONFIRMADAS'
  | 'NEGADO';

export const ATENDIMENTO_MAX_CHARS = 128;
export const ATENDIMENTO_MAX_BYTES = 1024;
export const ORIENTACAO_MAX_CHARS = 240;

export const CANAL_LABELS: Record<AtendimentoCanal, string> = {
  WEB_PUBLICO: 'Web Público',
  TELEGRAM: 'Telegram Oficial',
  WHATSAPP_CLOUD: 'WhatsApp Cloud API',
};

export const INTENCAO_LABELS: Record<AtendimentoIntencao, string> = {
  MENU: 'Menu',
  ESCOLAS: 'Escolas e matrículas',
  AUTENTICIDADE: 'Autenticidade',
  TRANSPORTE: 'Transporte',
  DIARIO: 'Diário Oficial',
  PROTOCOLO: 'Protocolo',
  NAO_RECONHECIDA: 'Não reconhecida',
};

export const CATALOGO_ATENDIMENTO_PADRAO: readonly CatalogoIntencaoItem[] = [
  {
    intencao: 'ESCOLAS',
    atalho: 1,
    titulo: 'Escolas e matrículas',
    orientacao: 'Consulte a unidade pelo INEP. A divulgação do calendário não garante vaga.',
    ativo: true,
  },
  {
    intencao: 'AUTENTICIDADE',
    atalho: 2,
    titulo: 'Autenticidade de ato ou certificado',
    orientacao: 'Use o código de verificação do ato ou o identificador do certificado. Não envie arquivos.',
    ativo: true,
  },
  {
    intencao: 'TRANSPORTE',
    atalho: 3,
    titulo: 'Rotas e mural do transporte',
    orientacao: 'Consulte os detalhes das rotas e os avisos no Portal do Estudante.',
    ativo: true,
  },
  {
    intencao: 'DIARIO',
    atalho: 4,
    titulo: 'Diário Oficial',
    orientacao: 'Consulte as publicações da SMEB pelo código FEMURN.',
    ativo: true,
  },
  {
    intencao: 'PROTOCOLO',
    atalho: null,
    titulo: 'Situação de protocolo',
    orientacao: 'Informe apenas o número do protocolo de pendência.',
    ativo: true,
  },
];

const INEP_REGEX = /^[0-9]{8}$/;
const UUID_REGEX = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CERT_REGEX = /^SMEB-FORM-[0-9a-f]{32}$/i;
const FEMURN_REGEX = /^[0-9a-f]{8}$/i;
const PROTOCOLO_REGEX = /^PEND-\d{4}-(?:\d{3,6}|\d{6}-\d{3})$/i;
const ORIENTACAO_PROIBIDA_REGEX = /[<>@\p{Cc}]|([0-9][. ()+-]*){8}|:\/\//u;
const CHARS_CONTROLE_REGEX = /\p{Cc}/u;

const INTENCOES_VALIDAS = new Set<string>([
  'MENU',
  'ESCOLAS',
  'AUTENTICIDADE',
  'TRANSPORTE',
  'DIARIO',
  'PROTOCOLO',
  'NAO_RECONHECIDA',
]);

const COMANDOS_MAP = new Map<string, AtendimentoIntencao>([
  ['0', 'MENU'],
  ['menu', 'MENU'],
  ['ajuda', 'MENU'],
  ['atendimento', 'MENU'],
  ['1', 'ESCOLAS'],
  ['escolas', 'ESCOLAS'],
  ['matriculas', 'ESCOLAS'],
  ['2', 'AUTENTICIDADE'],
  ['autenticidade', 'AUTENTICIDADE'],
  ['verificar', 'AUTENTICIDADE'],
  ['3', 'TRANSPORTE'],
  ['transporte', 'TRANSPORTE'],
  ['rotas', 'TRANSPORTE'],
  ['4', 'DIARIO'],
  ['diario', 'DIARIO'],
  ['femurn', 'DIARIO'],
  ['status', 'PROTOCOLO'],
  ['protocolo', 'PROTOCOLO'],
]);

/**
 * Widget público permanece inativo no Hub publicado até homologação conjunta.
 * Ativável apenas por flag explícita em runtime de teste ou variável de build.
 * Nunca lê localStorage nem query string.
 */
export function isAtendimentoPublicoAtivo(): boolean {
  if (typeof window !== 'undefined' && (window as any).__OLYMPOS_ATENDIMENTO_PUBLICO_ATIVO__ === true) {
    return true;
  }
  const envFlag = (import.meta as any)?.env?.VITE_ATENDIMENTO_CONVERSACIONAL_ATIVO;
  return envFlag === 'true';
}

export function validarMensagemAtendimento(mensagem: string): { ok: true; valor: string } | { ok: false; erro: string } {
  if (typeof mensagem !== 'string') {
    return { ok: false, erro: 'Digite um comando válido.' };
  }
  const trimmed = mensagem.trim();
  if (!trimmed) {
    return { ok: false, erro: 'Informe um comando ou escolha um atalho antes de enviar.' };
  }
  if (mensagem.length > ATENDIMENTO_MAX_CHARS || trimmed.length > ATENDIMENTO_MAX_CHARS) {
    return { ok: false, erro: `A mensagem deve ter no máximo ${ATENDIMENTO_MAX_CHARS} caracteres.` };
  }
  if (CHARS_CONTROLE_REGEX.test(mensagem)) {
    return { ok: false, erro: 'A mensagem contém caracteres de controle não permitidos.' };
  }
  const bytes = new TextEncoder().encode(JSON.stringify({ mensagem: trimmed })).byteLength;
  if (bytes > ATENDIMENTO_MAX_BYTES) {
    return { ok: false, erro: `A requisição ultrapassou o limite de ${ATENDIMENTO_MAX_BYTES} bytes.` };
  }
  return { ok: true, valor: trimmed };
}

export function montarComandoGuiado(
  modo: ModoComandoGuiado,
  codigoBruto?: string,
): { ok: true; mensagem: string } | { ok: false; erro: string } {
  const codigo = String(codigoBruto ?? '').trim();
  switch (modo) {
    case 'MENU':
      return { ok: true, mensagem: 'menu' };
    case 'TRANSPORTE':
      return { ok: true, mensagem: '3' };
    case 'ESCOLAS':
      if (!codigo) return { ok: true, mensagem: '1' };
      if (!INEP_REGEX.test(codigo)) {
        return { ok: false, erro: 'Informe exatamente 8 dígitos para o código INEP, preservando o zero inicial.' };
      }
      return { ok: true, mensagem: `1 ${codigo}` };
    case 'AUTENTICIDADE_ATO':
      if (!UUID_REGEX.test(codigo)) {
        return { ok: false, erro: 'Informe o código de verificação do ato no formato UUID.' };
      }
      return { ok: true, mensagem: `2 ${codigo.toLowerCase()}` };
    case 'AUTENTICIDADE_CERTIFICADO':
      if (!CERT_REGEX.test(codigo)) {
        return { ok: false, erro: 'Informe o identificador do certificado no formato SMEB-FORM- seguido de 32 caracteres hexadecimais.' };
      }
      return { ok: true, mensagem: `2 SMEB-FORM-${codigo.slice(10).toLowerCase()}` };
    case 'DIARIO':
      if (!codigo) return { ok: true, mensagem: '4' };
      if (!FEMURN_REGEX.test(codigo)) {
        return { ok: false, erro: 'Informe exatamente 8 caracteres hexadecimais para o código FEMURN.' };
      }
      return { ok: true, mensagem: `4 ${codigo.toUpperCase()}` };
    case 'PROTOCOLO':
      if (!PROTOCOLO_REGEX.test(codigo)) {
        return { ok: false, erro: 'Informe o protocolo no formato PEND-AAAA-NNNNNN-NNN.' };
      }
      return { ok: true, mensagem: `/status ${codigo.toUpperCase()}` };
  }
}

export function validarOrientacaoEditorial(texto: string): { ok: true; valor: string } | { ok: false; erro: string } {
  if (typeof texto !== 'string') {
    return { ok: false, erro: 'A orientação deve ser um texto válido.' };
  }
  const valor = texto.trim();
  if (!valor) {
    return { ok: false, erro: 'A orientação não pode ficar vazia.' };
  }
  if (valor.length > ORIENTACAO_MAX_CHARS) {
    return { ok: false, erro: `A orientação deve ter no máximo ${ORIENTACAO_MAX_CHARS} caracteres.` };
  }
  if (ORIENTACAO_PROIBIDA_REGEX.test(valor)) {
    return {
      ok: false,
      erro: 'A orientação não pode conter e-mail, links, sinais < ou >, sequências de 8 ou mais dígitos nem caracteres de controle.',
    };
  }
  return { ok: true, valor };
}

function parseRetryAfterSeconds(headerVal: string | null): number {
  const raw = Number.parseInt(String(headerVal || '').trim(), 10);
  if (!Number.isFinite(raw) || raw <= 0) return 60;
  return Math.min(3600, Math.max(1, raw));
}

/**
 * Consulta estritamente anônima via POST em `/functions/v1/atendimento-conversacional`.
 * Envia apenas `{"mensagem":"..."}` com `credentials: 'omit'`.
 */
export async function consultarAtendimentoPublico(opcoes: {
  mensagem: string;
  signal?: AbortSignal;
  baseUrl?: string;
  fetcher?: typeof fetch;
}): Promise<AtendimentoConsultaResultado> {
  const valid = validarMensagemAtendimento(opcoes.mensagem);
  if (!valid.ok) {
    return {
      ok: false,
      status: 422,
      codigo: 'ENTRADA_INVALIDA',
      mensagem: valid.erro,
    };
  }

  const rawBase =
    opcoes.baseUrl ||
    (typeof window !== 'undefined' && (window as any).OlymposSupabase?.getUrl?.()) ||
    DEFAULT_PUBLIC_SUPABASE_URL;
  const base = String(rawBase || '').replace(/\/+$/, '');
  const endpoint = `${base}/functions/v1/atendimento-conversacional`;
  const doFetch = opcoes.fetcher || fetch;

  try {
    const resp = await doFetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mensagem: valid.valor }),
      signal: opcoes.signal,
    });

    if (resp.status === 429) {
      const retryAfterSeconds = parseRetryAfterSeconds(resp.headers.get('Retry-After'));
      return {
        ok: false,
        status: 429,
        codigo: 'LIMITE_DE_CONSULTAS',
        retryAfterSeconds,
        mensagem: `Limite de consultas atingido. Aguarde ${retryAfterSeconds}s antes de enviar novamente.`,
      };
    }

    if (resp.status === 400 || resp.status === 413 || resp.status === 415 || resp.status === 422) {
      return {
        ok: false,
        status: resp.status,
        codigo: 'ENTRADA_INVALIDA',
        mensagem: 'Revise o comando informado e tente novamente usando os atalhos oficiais.',
      };
    }

    if (!resp.ok) {
      return {
        ok: false,
        status: 503,
        codigo: 'ATENDIMENTO_INDISPONIVEL',
        mensagem: 'Atendimento temporariamente indisponível. Tente novamente em instantes.',
      };
    }

    const body = (await resp.json()) as Record<string, unknown> | null;
    if (
      !body ||
      body.ok !== true ||
      typeof body.intencao !== 'string' ||
      !INTENCOES_VALIDAS.has(body.intencao) ||
      typeof body.resposta !== 'string' ||
      !body.resposta.trim()
    ) {
      return {
        ok: false,
        status: 503,
        codigo: 'ATENDIMENTO_INDISPONIVEL',
        mensagem: 'Resposta inválida do serviço de atendimento. Tente novamente em instantes.',
      };
    }

    return {
      ok: true,
      status: 200,
      intencao: body.intencao as AtendimentoIntencao,
      resposta: body.resposta,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError' || opcoes.signal?.aborted) {
      return {
        ok: false,
        status: 0,
        codigo: 'ABORTADO',
        abortado: true,
        mensagem: '',
      };
    }
    return {
      ok: false,
      status: 503,
      codigo: 'ATENDIMENTO_INDISPONIVEL',
      mensagem: 'Não foi possível conectar ao atendimento oficial. Verifique a conexão e tente novamente.',
    };
  }
}

/**
 * Replica localmente o interpretador determinístico de `_shared/atendimento.ts`
 * para uso no simulador editorial (sem rede e sem somar métricas públicas).
 */
export function interpretarComandoLocal(texto: string): ComandoInterpretado {
  const desconhecido: ComandoInterpretado = { intencao: 'NAO_RECONHECIDA', codigo: null };
  if (typeof texto !== 'string' || texto.length > ATENDIMENTO_MAX_CHARS || CHARS_CONTROLE_REGEX.test(texto)) {
    return desconhecido;
  }
  const limpo = texto.trim().replace(/^\//, '');
  if (!limpo) return desconhecido;
  const [nome, arg, ...extras] = limpo.split(/ +/);
  const chave = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const intencao = COMANDOS_MAP.get(chave);
  if (!intencao || extras.length > 0) return desconhecido;
  if (!arg) return { intencao, codigo: null };
  if (intencao === 'ESCOLAS' && INEP_REGEX.test(arg)) return { intencao, codigo: arg };
  if (intencao === 'PROTOCOLO' && PROTOCOLO_REGEX.test(arg)) {
    return { intencao, codigo: arg.toUpperCase() };
  }
  if (intencao === 'DIARIO' && FEMURN_REGEX.test(arg)) {
    return { intencao, codigo: arg.toUpperCase() };
  }
  if (intencao === 'AUTENTICIDADE') {
    if (CERT_REGEX.test(arg)) return { intencao, codigo: `SMEB-FORM-${arg.slice(10).toLowerCase()}` };
    if (UUID_REGEX.test(arg)) return { intencao, codigo: arg.toLowerCase() };
  }
  return desconhecido;
}

const EXEMPLO_UUID_ATO = '11111111-2222-4333-8444-555555555555';
const EXEMPLO_CERTIFICADO = 'SMEB-FORM-0123456789abcdef0123456789abcdef';

/**
 * Simulador 100% local usando apenas o catálogo em memória e registros sintéticos.
 */
export function simularAtendimentoLocal(
  mensagem: string,
  catalogo: readonly CatalogoIntencaoItem[],
): { intencao: AtendimentoIntencao; codigo: string | null; resposta: string } {
  const cmd = interpretarComandoLocal(mensagem);
  const ordenados = [...catalogo].sort((a, b) => (a.atalho ?? 99) - (b.atalho ?? 99));

  if (cmd.intencao === 'MENU' || cmd.intencao === 'NAO_RECONHECIDA') {
    const ativos = ordenados.filter((item) => item.ativo);
    const opcoes = ativos.map((item) => `${item.atalho ?? '/status'} · ${item.titulo}`);
    const resposta = [
      cmd.intencao === 'MENU' ? 'Atendimento oficial da SMEB (simulação local)' : 'Opção não reconhecida.',
      ...opcoes,
      'Digite o número da opção. Não envie informações pessoais.',
    ].join('\n');
    return { intencao: cmd.intencao, codigo: null, resposta };
  }

  const item = ordenados.find((entry) => entry.intencao === cmd.intencao);
  if (!item || !item.ativo) {
    return {
      intencao: cmd.intencao,
      codigo: cmd.codigo,
      resposta: 'Esta consulta está desativada. Digite menu para ver as opções.',
    };
  }

  const linhas = [item.orientacao];
  switch (cmd.intencao) {
    case 'ESCOLAS':
      if (cmd.codigo) {
        if (cmd.codigo === '01000001') {
          linhas.push('E.M. Exemplo Local (simulação)', 'Rua Exemplo, 100 — Centro', 'Turnos · Matutino, Vespertino');
        } else {
          linhas.push('Unidade não localizada na vitrine de simulação local.');
        }
      } else {
        linhas.push(
          'Matrícula da rede (exemplo) · 05/01/2027 a 20/01/2027',
          'Para endereço e turnos, digite 1 seguido do INEP de oito dígitos.',
        );
      }
      linhas.push('Referência: vitrine pública (#comunidade)');
      break;
    case 'AUTENTICIDADE':
      if (!cmd.codigo) {
        linhas.push('Digite 2 seguido do código do ato (UUID) ou do certificado SMEB-FORM.');
      } else if (cmd.codigo.startsWith('SMEB-FORM-')) {
        linhas.push(
          cmd.codigo.toLowerCase() === EXEMPLO_CERTIFICADO.toLowerCase()
            ? 'Cadastro de certificado localizado na simulação. Confira o QR para validar o documento apresentado.'
            : 'Certificado não localizado na simulação local.',
        );
      } else {
        linhas.push(
          cmd.codigo === EXEMPLO_UUID_ATO
            ? 'Assinatura conferida para o registro (simulação). Para comparar o arquivo, valide o PDF no Hub.'
            : 'Ato não localizado na simulação local.',
        );
      }
      break;
    case 'TRANSPORTE':
      linhas.push(
        'Rotas ativas (simulação) · 2',
        'Códigos (até 5) · R01, R02',
        'Avisos oficiais vigentes (simulação) · 1',
        'Assuntos · aviso geral',
        'Referência: Portal do Estudante (transporte/)',
      );
      break;
    case 'DIARIO':
      if (!cmd.codigo) {
        linhas.push('27/12/2026 · FEMURN ABCDEF12 (simulação)');
      } else if (cmd.codigo === 'ABCDEF12') {
        linhas.push('27/12/2026 · FEMURN ABCDEF12 (simulação)');
      } else {
        linhas.push('Nenhuma publicação localizada na simulação local.');
      }
      linhas.push('Referência: Diário Oficial (#diario-oficial)');
      break;
    case 'PROTOCOLO':
      if (!cmd.codigo) {
        linhas.push('Digite /status seguido de PEND-AAAA-NNNNNN-NNN.');
      } else if (cmd.codigo === 'PEND-2026-100001-123') {
        linhas.push('Situação · Em análise (simulação)');
      } else {
        linhas.push('Protocolo não localizado na simulação local.');
      }
      break;
  }

  return { intencao: cmd.intencao, codigo: cmd.codigo, resposta: linhas.join('\n') };
}

/**
 * Política estrita espelhando `olympos_security.vitrine_editor() = 'GABINETE'`
 * e exigência de `mural.publicar` + sessão `aal2`.
 */
export function avaliarElegibilidadeConsoleAtendimento(
  ctx: ContextoElegibilidadeConsole | null | undefined,
  aal: string | null | undefined,
): ElegibilidadeConsoleAtendimento {
  if (!ctx || !ctx.autenticado || ctx.ativo === false) return 'NEGADO';
  if (ctx.setorCodigo !== 'GABINETE' || ctx.cargoSetor !== 'ENCARREGADO') return 'NEGADO';
  if (ctx.origem !== 'rpc') return 'PERMISSOES_NAO_CONFIRMADAS';
  const perms = Array.isArray(ctx.permissoes) ? ctx.permissoes : [];
  if (!perms.includes('mural.publicar')) return 'NEGADO';
  if (String(aal || '').toLowerCase() !== 'aal2') return 'REQUER_AAL2';
  return 'AUTORIZADO';
}
