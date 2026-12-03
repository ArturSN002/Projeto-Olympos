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
  ordem_rota: number;
  turnos?: string[];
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
  return [...avisos].sort((a, b) => {
    if (Boolean(a.fixado) !== Boolean(b.fixado)) {
      return a.fixado ? -1 : 1;
    }
    return String(b.criado_em || '').localeCompare(String(a.criado_em || ''));
  });
}
