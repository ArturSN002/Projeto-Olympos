/**
 * Hub Olympos V5.9 — Wrapper assíncrono tipado para o catálogo de escolas e instituições de Ceará-Mirim/RN.
 * Delega para window.OlymposLazyData / ./data/escolas_ceara_mirim.json sem embutir JSON pesado no chunk principal.
 */
import type { EscolaItem } from '../types/olympos';
import { ensureEscolasSeedData } from '../core/lazyData';

export type EscolaSeedRecord = Partial<EscolaItem> & Record<string, unknown>;

export async function carregarEscolasSeed(): Promise<EscolaSeedRecord[]> {
  if (typeof window !== 'undefined' && window.OlymposLazyData?.ensureEscolasSeedData) {
    const lista = await window.OlymposLazyData.ensureEscolasSeedData();
    return Array.isArray(lista) ? (lista as EscolaSeedRecord[]) : [];
  }
  const lista = await ensureEscolasSeedData();
  return Array.isArray(lista) ? (lista as EscolaSeedRecord[]) : [];
}

export function obterBancoSementeEscolas(): EscolaSeedRecord[] {
  if (typeof window !== 'undefined' && Array.isArray(window.BANCO_SEMENTE_ESCOLAS)) {
    return window.BANCO_SEMENTE_ESCOLAS as EscolaSeedRecord[];
  }
  return [];
}

export default carregarEscolasSeed;
