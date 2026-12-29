/**
 * Onda F20.1 (Ciclo 8) — Contratos puros, filtros, datas civis e cliente anônimo
 * da Edge pública `GET /functions/v1/rede-escolar-publica` (Migração 103 · B9.1).
 *
 * Garantias:
 *   - Sem dependência de DOM; testável diretamente via Vitest.
 *   - Projeção fechada: 14 campos em `escolas[]` e 7 campos em `calendario[]`/`cardapios[]`.
 *   - Datas civis `AAAA-MM-DD` formatadas sem deslocamento de fuso (nunca `new Date(iso)`).
 *   - Nenhum token, sessão, `apikey` ou parâmetro de URL enviado à Edge pública.
 *   - Em 503/erro/429, nunca retorna cache interno, espelho, semente ou dados de BI.
 */

import { DEFAULT_PUBLIC_SUPABASE_URL } from '../services/supabaseClient';

export const ETAPAS_VITRINE_PUBLICA = [
  'EDUCACAO_INFANTIL',
  'ANOS_INICIAIS',
  'ANOS_FINAIS',
  'EJA',
  'EDUCACAO_ESPECIAL',
  'ENSINO_MEDIO',
] as const;
export type EtapaVitrinePublica = (typeof ETAPAS_VITRINE_PUBLICA)[number];

export const ETAPA_VITRINE_LABELS: Record<EtapaVitrinePublica, string> = {
  EDUCACAO_INFANTIL: 'Educação Infantil',
  ANOS_INICIAIS: 'Anos Iniciais',
  ANOS_FINAIS: 'Anos Finais',
  EJA: 'EJA',
  EDUCACAO_ESPECIAL: 'Educação Especial',
  ENSINO_MEDIO: 'Ensino Médio',
};

export const TIPOS_AVISO_VITRINE = ['MATRICULA', 'ANO_LETIVO', 'CARDAPIO'] as const;
export type TipoAvisoVitrine = (typeof TIPOS_AVISO_VITRINE)[number];

export const TIPO_AVISO_VITRINE_LABELS: Record<TipoAvisoVitrine, string> = {
  MATRICULA: 'Matrícula',
  ANO_LETIVO: 'Ano letivo',
  CARDAPIO: 'Cardápio',
};

export interface VitrineEscolaPublica {
  inep: string;
  nome: string;
  categoria: string | null;
  zona: string | null;
  bairro_distrito: string | null;
  polo_territorial: string | null;
  endereco: string | null;
  latitude: number | null;
  longitude: number | null;
  turnos: string[];
  etapas_ofertadas: string[];
  horario_atendimento_secretaria: string | null;
  telefone_institucional_publico: string | null;
  email_institucional_publico: string | null;
}

export interface VitrineAvisoPublico {
  tipo: TipoAvisoVitrine;
  titulo: string;
  resumo: string;
  inicio: string;
  fim: string;
  polo_territorial: string | null;
  etapa: string | null;
}

export interface VitrinePublicaPayload {
  ok: true;
  data_referencia: string;
  escolas: VitrineEscolaPublica[];
  calendario: VitrineAvisoPublico[];
  cardapios: VitrineAvisoPublico[];
}

export interface VitrineFiltros {
  termo?: string;
  bairro?: string;
  polo?: string;
  etapa?: string;
}

export interface VitrineOpcoesFiltro {
  bairros: string[];
  polos: string[];
  etapas: string[];
}

export type VitrineConsultaResultado =
  | { ok: true; status: 200; dados: VitrinePublicaPayload }
  | {
      ok: false;
      status: number;
      codigo:
        | 'LIMITE_DE_CONSULTAS'
        | 'VITRINE_INDISPONIVEL'
        | 'ORIGEM_NEGADA'
        | 'METODO_INVALIDO'
        | 'CONSULTA_SEM_PARAMETROS'
        | 'ABORTADO';
      mensagem: string;
      retryAfterSeconds?: number;
      abortado?: boolean;
    };

const DATA_CIVIL_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const INEP_REGEX = /^\d{8}$/;
const EMAIL_PUBLICO_REGEX = /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const TIPOS_AVISO_SET = new Set<string>(TIPOS_AVISO_VITRINE);

function isNullableString(val: unknown): val is string | null {
  return val === null || typeof val === 'string';
}

function isStringArray(val: unknown): val is string[] {
  return Array.isArray(val) && val.every((item) => typeof item === 'string');
}

function validarEscola(raw: unknown): VitrineEscolaPublica | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.inep !== 'string' || !INEP_REGEX.test(r.inep)) return null;
  if (typeof r.nome !== 'string' || !r.nome.trim()) return null;
  if (r.latitude !== null && (typeof r.latitude !== 'number' || !Number.isFinite(r.latitude))) return null;
  if (r.longitude !== null && (typeof r.longitude !== 'number' || !Number.isFinite(r.longitude))) return null;
  if (!isStringArray(r.turnos) || !isStringArray(r.etapas_ofertadas)) return null;
  if (
    !isNullableString(r.categoria) ||
    !isNullableString(r.zona) ||
    !isNullableString(r.bairro_distrito) ||
    !isNullableString(r.polo_territorial) ||
    !isNullableString(r.endereco) ||
    !isNullableString(r.horario_atendimento_secretaria) ||
    !isNullableString(r.telefone_institucional_publico) ||
    !isNullableString(r.email_institucional_publico)
  ) {
    return null;
  }

  return {
    inep: r.inep,
    nome: r.nome,
    categoria: r.categoria,
    zona: r.zona,
    bairro_distrito: r.bairro_distrito,
    polo_territorial: r.polo_territorial,
    endereco: r.endereco,
    latitude: r.latitude,
    longitude: r.longitude,
    turnos: [...r.turnos],
    etapas_ofertadas: [...r.etapas_ofertadas],
    horario_atendimento_secretaria: r.horario_atendimento_secretaria,
    telefone_institucional_publico: r.telefone_institucional_publico,
    email_institucional_publico: r.email_institucional_publico,
  };
}

function validarAviso(raw: unknown, exigirCardapio: boolean): VitrineAvisoPublico | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.tipo !== 'string' || !TIPOS_AVISO_SET.has(r.tipo)) return null;
  if (exigirCardapio && r.tipo !== 'CARDAPIO') return null;
  if (!exigirCardapio && r.tipo === 'CARDAPIO') return null;
  if (typeof r.titulo !== 'string' || !r.titulo.trim()) return null;
  if (typeof r.resumo !== 'string' || !r.resumo.trim()) return null;
  if (typeof r.inicio !== 'string' || !DATA_CIVIL_REGEX.test(r.inicio)) return null;
  if (typeof r.fim !== 'string' || !DATA_CIVIL_REGEX.test(r.fim)) return null;
  if (!isNullableString(r.polo_territorial) || !isNullableString(r.etapa)) return null;

  return {
    tipo: r.tipo as TipoAvisoVitrine,
    titulo: r.titulo,
    resumo: r.resumo,
    inicio: r.inicio,
    fim: r.fim,
    polo_territorial: r.polo_territorial,
    etapa: r.etapa,
  };
}

/**
 * Valida e projeta estritamente o payload da Edge `rede-escolar-publica`
 * (14 campos por escola, 7 campos por marco/cardápio), descartando campos extras.
 */
export function validarPayloadVitrinePublica(raw: unknown): VitrinePublicaPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.ok !== true) return null;
  if (typeof r.data_referencia !== 'string' || !DATA_CIVIL_REGEX.test(r.data_referencia)) return null;
  if (!Array.isArray(r.escolas) || !Array.isArray(r.calendario) || !Array.isArray(r.cardapios)) return null;

  const escolas: VitrineEscolaPublica[] = [];
  for (const item of r.escolas) {
    const valid = validarEscola(item);
    if (!valid) return null;
    escolas.push(valid);
  }

  const calendario: VitrineAvisoPublico[] = [];
  for (const item of r.calendario) {
    const valid = validarAviso(item, false);
    if (!valid) return null;
    calendario.push(valid);
  }

  const cardapios: VitrineAvisoPublico[] = [];
  for (const item of r.cardapios) {
    const valid = validarAviso(item, true);
    if (!valid) return null;
    cardapios.push(valid);
  }

  return {
    ok: true,
    data_referencia: r.data_referencia,
    escolas,
    calendario,
    cardapios,
  };
}

export function formatarDataCivilBr(iso: string | null | undefined): string {
  const m = String(iso || '').trim().match(DATA_CIVIL_REGEX);
  if (!m) return '—';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatarIntervaloCivilBr(inicio: string | null | undefined, fim: string | null | undefined): string {
  const ini = formatarDataCivilBr(inicio);
  const f = formatarDataCivilBr(fim);
  if (ini === '—' && f === '—') return '—';
  if (ini === f) return ini;
  return `${ini} a ${f}`;
}

export function formatarEtapaVitrine(codigo: string | null | undefined): string {
  const norm = String(codigo || '').trim().toUpperCase();
  if (!norm) return 'Todas as etapas';
  return (ETAPA_VITRINE_LABELS as Record<string, string>)[norm] || norm;
}

export function formatarPoloProvisorioVitrine(polo: string | null | undefined): string {
  const norm = String(polo || '').trim().toUpperCase();
  if (!norm) return 'Toda a rede';
  return `${norm} (Agrupamento provisório)`;
}

export function formatarAbrangenciaAviso(aviso: Pick<VitrineAvisoPublico, 'polo_territorial' | 'etapa'>): string {
  const poloTxt = aviso.polo_territorial ? formatarPoloProvisorioVitrine(aviso.polo_territorial) : 'Toda a rede';
  const etapaTxt = aviso.etapa ? formatarEtapaVitrine(aviso.etapa) : 'Todas as etapas';
  return `${poloTxt} · ${etapaTxt}`;
}

export function montarHrefTelefone(tel: string | null | undefined): string | null {
  const raw = String(tel || '').trim();
  if (!raw || !/^[+]?[0-9 ()-]{8,24}$/.test(raw)) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 13) return null;
  return `tel:${raw.startsWith('+') ? `+${digits}` : digits}`;
}

export function montarHrefEmail(email: string | null | undefined): string | null {
  const raw = String(email || '').trim();
  if (!raw || raw.length > 254 || !EMAIL_PUBLICO_REGEX.test(raw)) return null;
  return `mailto:${raw}`;
}

export function extrairOpcoesFiltroVitrine(escolas: VitrineEscolaPublica[]): VitrineOpcoesFiltro {
  const bairrosSet = new Set<string>();
  const polosSet = new Set<string>();
  const etapasSet = new Set<string>();
  for (const esc of escolas) {
    if (esc.bairro_distrito && esc.bairro_distrito.trim()) bairrosSet.add(esc.bairro_distrito.trim());
    if (esc.polo_territorial && esc.polo_territorial.trim()) polosSet.add(esc.polo_territorial.trim());
    for (const et of esc.etapas_ofertadas || []) {
      if (et && et.trim()) etapasSet.add(et.trim());
    }
  }
  const cmp = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });
  return {
    bairros: Array.from(bairrosSet).sort(cmp),
    polos: Array.from(polosSet).sort(cmp),
    etapas: Array.from(etapasSet).sort(cmp),
  };
}

export function filtrarEscolasVitrine(
  escolas: VitrineEscolaPublica[],
  filtros: VitrineFiltros,
): VitrineEscolaPublica[] {
  const termo = String(filtros.termo || '').trim().toLowerCase();
  const bairro = String(filtros.bairro || '').trim().toLowerCase();
  const polo = String(filtros.polo || '').trim().toUpperCase();
  const etapa = String(filtros.etapa || '').trim().toUpperCase();

  return escolas.filter((esc) => {
    if (bairro && String(esc.bairro_distrito || '').trim().toLowerCase() !== bairro) return false;
    if (polo && String(esc.polo_territorial || '').trim().toUpperCase() !== polo) return false;
    if (etapa && !(esc.etapas_ofertadas || []).some((e) => e.toUpperCase() === etapa)) return false;
    if (termo) {
      const blob = [
        esc.nome,
        esc.inep,
        esc.bairro_distrito || '',
        esc.polo_territorial || '',
        esc.endereco || '',
        esc.categoria || '',
        esc.zona || '',
        ...(esc.turnos || []),
        ...(esc.etapas_ofertadas || []).map(formatarEtapaVitrine),
      ]
        .join(' ')
        .toLowerCase();
      if (!blob.includes(termo)) return false;
    }
    return true;
  });
}

/**
 * Filtra marcos de calendário e cardápios mantendo sempre registros com
 * `polo_territorial === null` ou `etapa === null` (abrangência geral naquela dimensão).
 */
export function filtrarAvisosVitrine(
  avisos: VitrineAvisoPublico[],
  filtros: Pick<VitrineFiltros, 'polo' | 'etapa'>,
): VitrineAvisoPublico[] {
  const polo = String(filtros.polo || '').trim().toUpperCase();
  const etapa = String(filtros.etapa || '').trim().toUpperCase();

  return avisos.filter((av) => {
    if (polo && av.polo_territorial !== null && av.polo_territorial.toUpperCase() !== polo) return false;
    if (etapa && av.etapa !== null && av.etapa.toUpperCase() !== etapa) return false;
    return true;
  });
}

function parseRetryAfterSeconds(headerVal: string | null): number {
  const raw = Number.parseInt(String(headerVal || '').trim(), 10);
  if (!Number.isFinite(raw) || raw <= 0) return 60;
  return Math.min(3600, Math.max(1, raw));
}

/**
 * Consulta estritamente anônima à Edge `GET /functions/v1/rede-escolar-publica`:
 *   - Sem query params, sem Authorization, sem apikey, `credentials: 'omit'`.
 *   - Nunca faz fallback para sessão, cache local interno, espelho ou semente.
 */
export async function consultarVitrineRedeEscolarPublica(opcoes?: {
  signal?: AbortSignal;
  baseUrl?: string;
  fetcher?: typeof fetch;
}): Promise<VitrineConsultaResultado> {
  const rawBase =
    opcoes?.baseUrl ||
    (typeof window !== 'undefined' && (window as any).OlymposSupabase?.getUrl?.()) ||
    DEFAULT_PUBLIC_SUPABASE_URL;
  const base = String(rawBase || '').replace(/\/+$/, '');
  const endpoint = `${base}/functions/v1/rede-escolar-publica`;
  const doFetch = opcoes?.fetcher || fetch;

  try {
    const resp = await doFetch(endpoint, {
      method: 'GET',
      credentials: 'omit',
      signal: opcoes?.signal,
    });

    if (resp.status === 429) {
      const retryAfterSeconds = parseRetryAfterSeconds(resp.headers.get('Retry-After'));
      return {
        ok: false,
        status: 429,
        codigo: 'LIMITE_DE_CONSULTAS',
        retryAfterSeconds,
        mensagem: `Muitas consultas em sequência. Aguarde ${retryAfterSeconds}s e tente novamente.`,
      };
    }
    if (resp.status === 403) {
      return {
        ok: false,
        status: 403,
        codigo: 'ORIGEM_NEGADA',
        mensagem: 'Esta origem não está autorizada a consultar a vitrine pública.',
      };
    }
    if (resp.status === 405) {
      return {
        ok: false,
        status: 405,
        codigo: 'METODO_INVALIDO',
        mensagem: 'Método de consulta inválido para a vitrine pública.',
      };
    }
    if (resp.status === 422) {
      return {
        ok: false,
        status: 422,
        codigo: 'CONSULTA_SEM_PARAMETROS',
        mensagem: 'A vitrine pública não aceita parâmetros na requisição.',
      };
    }
    if (!resp.ok) {
      return {
        ok: false,
        status: 503,
        codigo: 'VITRINE_INDISPONIVEL',
        mensagem: 'Vitrine pública temporariamente indisponível. Tente novamente em instantes.',
      };
    }

    const body = await resp.json();
    const dados = validarPayloadVitrinePublica(body);
    if (!dados) {
      return {
        ok: false,
        status: 503,
        codigo: 'VITRINE_INDISPONIVEL',
        mensagem: 'Resposta inválida da vitrine pública. Tente novamente em instantes.',
      };
    }

    return { ok: true, status: 200, dados };
  } catch (err: any) {
    if (err?.name === 'AbortError' || opcoes?.signal?.aborted) {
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
      codigo: 'VITRINE_INDISPONIVEL',
      mensagem: 'Não foi possível conectar à vitrine pública. Verifique a conexão e tente novamente.',
    };
  }
}
