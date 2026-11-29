/**
 * Hub Olympos V5.9 — Wrapper assíncrono tipado para o catálogo oficial de servidores em permuta vigente.
 * Consome prioritariamente Supabase RPC (rpc_listar_permutas_vigentes) com fallback sob demanda via LazyData.
 */
import type { PermutaVigente } from '../types/olympos';
import { ensurePermutasData } from '../core/lazyData';

export interface PermutasDatasetSnapshot {
  atualizado_em?: string;
  drive_pasta_id?: string;
  drive_pasta_url?: string;
  totais?: Record<string, number>;
  servidores?: Array<Partial<PermutaVigente> & Record<string, unknown>>;
  [key: string]: unknown;
}

export async function carregarPermutasVigentes(): Promise<PermutasDatasetSnapshot | null> {
  if (typeof window !== 'undefined' && window.OlymposLazyData?.ensurePermutasData) {
    return (await window.OlymposLazyData.ensurePermutasData()) as PermutasDatasetSnapshot | null;
  }
  return (await ensurePermutasData()) as PermutasDatasetSnapshot | null;
}

export function obterPermutasEmMemoria(): PermutasDatasetSnapshot | null {
  if (typeof window !== 'undefined') {
    return (window.OLYMPOS_PERMUTAS_VIGENTES || window.DADOS_PERMUTAS_VIGENTES || null) as PermutasDatasetSnapshot | null;
  }
  return null;
}

export default carregarPermutasVigentes;
