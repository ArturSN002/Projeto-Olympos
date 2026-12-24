/**
 * Motor puro Zero-PII do Catálogo de Rotas e Mural Comunitário/Oficial (Onda 30 — V7.0.0).
 * Escopo reduzido sem rastreamento em tempo real nem check-in.
 */

export const OFFLINE_ROTAS_MURAL_KEY = 'olympos_transp_rotas_mural_v1';

export type CategoriaMuralTransporte =
  | 'AVISO_GERAL'
  | 'ALTERACAO_ROTA'
  | 'HORARIO'
  | 'CALENDARIO'
  | 'COMUNITARIO'
  | 'URGENTE';

export interface RotaCatalogoDTO {
  id: string;
  codigo: string;
  nome: string;
  turnos: string[];
  dias_semana: string[];
  origem?: string | null;
  destino?: string | null;
  instituicoes_atendidas?: string[];
  capacidade_estimada?: number;
  observacoes?: string | null;
}

export interface ParadaCatalogoDTO {
  id: string;
  rota_id: string | null;
  nome: string;
  bairro?: string | null;
  referencia?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  ordem_rota: number;
  turnos?: string[];
}

export function paradaTemCoordenadasValidas(
  p: ParadaCatalogoDTO,
): p is ParadaCatalogoDTO & { latitude: number; longitude: number } {
  const lat = Number(p.latitude);
  const lng = Number(p.longitude);
  return (
    p.latitude !== null &&
    p.latitude !== undefined &&
    p.longitude !== null &&
    p.longitude !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export interface RotaAfetadaMuralDTO {
  id: string;
  codigo: string;
  nome: string;
}

export interface AvisoMuralDTO {
  id: string;
  rota_id?: string | null;
  rota_nome?: string | null;
  semana_id: string;
  categoria: CategoriaMuralTransporte | string;
  titulo: string;
  texto: string;
  autor_papel: string;
  autor_exibicao: string;
  status_moderacao?: string;
  fixado: boolean;
  votos_positivos: number;
  votos_negativos: number;
  expira_em?: string | null;
  criado_em: string;
  evento_calendario_id?: string | null;
  origem_calendario?: 'UNIVERSITARIO' | 'FERIADO_MUNICIPAL' | 'OPERACIONAL_TRANSPORTE' | string | null;
  rotas_afetadas_ids?: string[];
  rotas_afetadas?: RotaAfetadaMuralDTO[];
  operacao_volta_normal_em?: string | null;
}

function dataHojeFortaleza(agora: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(agora);
  } catch {
    return new Date(agora.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

export function rotuloOrigemCalendarioAviso(origem?: string | null): string {
  const norm = String(origem || '').trim().toUpperCase();
  if (norm === 'UNIVERSITARIO') return 'Calendário Universitário';
  if (norm === 'FERIADO_MUNICIPAL') return 'Feriado Municipal';
  if (norm === 'OPERACIONAL_TRANSPORTE') return 'Operacional Transporte';
  return '';
}

export function isAvisoMuralVigente(
  aviso: Pick<AvisoMuralDTO, 'operacao_volta_normal_em' | 'expira_em'> | null | undefined,
  agora: Date = new Date(),
): boolean {
  if (!aviso) return false;
  const retornoRaw = String(aviso.operacao_volta_normal_em || '').trim();
  if (retornoRaw) {
    const ts = Date.parse(retornoRaw);
    if (Number.isFinite(ts)) return ts > agora.getTime();
  }
  const expiraRaw = String(aviso.expira_em || '').trim();
  if (expiraRaw) {
    const dataExp = expiraRaw.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataExp)) {
      return dataExp >= dataHojeFortaleza(agora);
    }
    const tsExp = Date.parse(expiraRaw);
    if (Number.isFinite(tsExp)) return tsExp > agora.getTime();
  }
  return true;
}

export function filtrarAvisosMuralVigentes<T extends Pick<AvisoMuralDTO, 'operacao_volta_normal_em' | 'expira_em'>>(
  avisos: readonly T[],
  agora: Date = new Date(),
): T[] {
  if (!Array.isArray(avisos)) return [];
  return avisos.filter((a) => isAvisoMuralVigente(a, agora));
}

/**
 * Remove tags HTML, espaços duplicados e limita tamanho para evitar XSS/injeções no mural.
 */
export function sanitizarTextoMural(raw: string | null | undefined, maxLength = 800): string {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Calcula a chave de semana ISO-8601 UTC (ex.: 2026-W49), compatível com Maestro V12 e SQL.
 */
export function calcularSemanaIsoAtual(dataRef = new Date()): string {
  const dt = new Date(Date.UTC(dataRef.getUTCFullYear(), dataRef.getUTCMonth(), dataRef.getUTCDate()));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Filtra catálogo de rotas por turno (MATUTINO, VESPERTINO, NOTURNO) e termo livre.
 */
export function filtrarRotasCatalogo(
  rotas: readonly RotaCatalogoDTO[],
  turnoFiltro = '',
  buscaLivre = '',
): RotaCatalogoDTO[] {
  const turno = String(turnoFiltro || '').trim().toUpperCase();
  const termo = String(buscaLivre || '').trim().toLowerCase();

  return rotas.filter((r) => {
    const turnosRota = Array.isArray(r.turnos) ? r.turnos.map((t) => String(t).toUpperCase()) : [];
    const okTurno = !turno || turnosRota.includes(turno);
    if (!okTurno) return false;
    if (!termo) return true;

    const texto = [
      r.codigo,
      r.nome,
      r.origem ?? '',
      r.destino ?? '',
      ...(Array.isArray(r.instituicoes_atendidas) ? r.instituicoes_atendidas : []),
    ]
      .join(' ')
      .toLowerCase();
    return texto.includes(termo);
  });
}

/**
 * Agrupa paradas ativas por rota e ordena numericamente pela sequência `ordem_rota`.
 */
export function agruparParadasPorRota(
  paradas: readonly ParadaCatalogoDTO[],
): Map<string, ParadaCatalogoDTO[]> {
  const mapa = new Map<string, ParadaCatalogoDTO[]>();
  for (const p of paradas) {
    const key = p.rota_id || '__SEM_ROTA__';
    const lista = mapa.get(key) || [];
    lista.push(p);
    mapa.set(key, lista);
  }
  for (const [key, lista] of mapa.entries()) {
    lista.sort((a, b) => Number(a.ordem_rota || 0) - Number(b.ordem_rota || 0));
    mapa.set(key, lista);
  }
  return mapa;
}

/**
 * Ordena avisos priorizando avisos fixados e depois data de criação mais recente.
 */
export function ordenarAvisosMural(avisos: readonly AvisoMuralDTO[]): AvisoMuralDTO[] {
  return avisos.toSorted((a, b) => {
    if (Boolean(a.fixado) !== Boolean(b.fixado)) {
      return a.fixado ? -1 : 1;
    }
    return String(b.criado_em || '').localeCompare(String(a.criado_em || ''));
  });
}

export interface NoDiagramaParada {
  id: string;
  ordem: number;
  indice: number;
  nome: string;
  bairro: string | null;
  referencia: string | null;
  turnos: string[];
  tipo: 'origem' | 'intermediaria' | 'destino';
  xPct: number;
  yPct: number;
}

/**
 * Converte a sequência real de paradas (ordenada por `ordem_rota`) em nós esquemáticos
 * distribuídos de forma determinística no palco SVG, sem coordenadas geográficas simuladas.
 */
export function construirNosDiagramaParadas(
  paradas: readonly ParadaCatalogoDTO[],
): NoDiagramaParada[] {
  if (!Array.isArray(paradas) || paradas.length === 0) return [];
  const ordenadas = [...paradas].sort(
    (a, b) => Number(a.ordem_rota || 0) - Number(b.ordem_rota || 0),
  );
  const total = ordenadas.length;
  if (total === 1) {
    const p = ordenadas[0];
    return [
      {
        id: p.id,
        ordem: Number(p.ordem_rota || 1),
        indice: 1,
        nome: p.nome,
        bairro: p.bairro ?? null,
        referencia: p.referencia ?? null,
        turnos: Array.isArray(p.turnos) ? [...p.turnos] : [],
        tipo: 'origem',
        xPct: 50,
        yPct: 50,
      },
    ];
  }

  return ordenadas.map((p, i) => {
    const t = i / (total - 1);
    const xPct = Number((14 + t * 72).toFixed(2));
    const yPct = Number((72 - t * 44 - Math.sin(t * Math.PI) * 8).toFixed(2));
    const tipo: NoDiagramaParada['tipo'] =
      i === 0 ? 'origem' : i === total - 1 ? 'destino' : 'intermediaria';
    return {
      id: p.id,
      ordem: Number(p.ordem_rota || i + 1),
      indice: i + 1,
      nome: p.nome,
      bairro: p.bairro ?? null,
      referencia: p.referencia ?? null,
      turnos: Array.isArray(p.turnos) ? [...p.turnos] : [],
      tipo,
      xPct,
      yPct,
    };
  });
}

/**
 * Gera o atributo `d` de um trajeto SVG suave ligando os nós esquemáticos em sequência.
 */
export function construirPathSvgTrajeto(
  nos: readonly NoDiagramaParada[],
  largura = 800,
  altura = 300,
): string {
  if (!Array.isArray(nos) || nos.length < 2) return '';
  const pts = nos.map((n) => ({
    x: Number(((n.xPct / 100) * largura).toFixed(1)),
    y: Number(((n.yPct / 100) * altura).toFixed(1)),
  }));
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cx = Number(((prev.x + curr.x) / 2).toFixed(1));
    d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  return d;
}
