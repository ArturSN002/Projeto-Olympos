/**
 * Carregador Sob Demanda (Lazy Data) para catálogos JSON estáticos.
 * Substitui wrappers .js síncronos pesados (permutasVigentesData.js, escolasCearaMirim.js).
 */

let escolasSeedPromise: Promise<any[]> | null = null;
let permutasDataPromise: Promise<any> | null = null;

async function fetchJsonWithPerfCache(cacheKey: string, url: string): Promise<any> {
  const perf = (window as any).OlymposPerfEngine;
  if (perf && typeof perf.getCache === 'function') {
    try {
      const cached = await perf.getCache(cacheKey);
      if (cached) return cached;
    } catch {
      // ignora erro de cache local
    }
  }

  const resp = await fetch(url, { cache: 'default' });
  if (!resp.ok) {
    throw new Error(`Falha ao carregar ${url}: HTTP ${resp.status}`);
  }
  const data = await resp.json();

  if (perf && typeof perf.setCache === 'function') {
    try {
      await perf.setCache(cacheKey, data, 1000 * 60 * 60 * 12);
    } catch {
      // ignora erro de persistência
    }
  }
  return data;
}

export function ensureEscolasSeedData(): Promise<any[]> {
  const win = window as any;
  if (Array.isArray(win.BANCO_SEMENTE_ESCOLAS) && win.BANCO_SEMENTE_ESCOLAS.length > 0) {
    return Promise.resolve(win.BANCO_SEMENTE_ESCOLAS);
  }
  if (escolasSeedPromise) return escolasSeedPromise;

  escolasSeedPromise = fetchJsonWithPerfCache('olympos_escolas_seed_v1', './data/escolas_ceara_mirim.json')
    .then((data) => {
      const list = Array.isArray(data) ? data : [];
      win.BANCO_SEMENTE_ESCOLAS = list;
      return list;
    })
    .catch((err) => {
      escolasSeedPromise = null;
      console.warn('[LazyData] Falha ao carregar escolas_ceara_mirim.json:', err);
      return [];
    });

  return escolasSeedPromise;
}

export async function ensurePermutasData(): Promise<any> {
  const win = window as any;
  if (win.OLYMPOS_PERMUTAS_VIGENTES && Array.isArray(win.OLYMPOS_PERMUTAS_VIGENTES.servidores)) {
    return win.OLYMPOS_PERMUTAS_VIGENTES;
  }
  if (permutasDataPromise) return permutasDataPromise;

  permutasDataPromise = (async () => {
    try {
      const supaClient = win.OlymposSupabase && typeof win.OlymposSupabase.getClient === 'function'
        ? win.OlymposSupabase.getClient()
        : null;
      if (supaClient && typeof supaClient.rpc === 'function') {
        const { data, error } = await supaClient.rpc('rpc_listar_permutas_vigentes', {
          p_busca: '',
          p_ente: '',
          p_status: ''
        });
        if (!error && data && Array.isArray(data.servidores) && data.servidores.length > 0) {
          win.DADOS_PERMUTAS_VIGENTES = data;
          win.OLYMPOS_PERMUTAS_VIGENTES = data;
          return data;
        }
      }
    } catch {
      // fallback transparente para catálogo JSON local se ainda não autenticado/offline
    }

    try {
      const data = await fetchJsonWithPerfCache('olympos_permutas_vigentes_v1', './data/permutas_vigentes.json');
      if (data) {
        win.DADOS_PERMUTAS_VIGENTES = data;
        win.OLYMPOS_PERMUTAS_VIGENTES = data;
      }
      return data;
    } catch (err) {
      permutasDataPromise = null;
      console.warn('[LazyData] Falha ao carregar permutas vigentes:', err);
      return null;
    }
  })();

  return permutasDataPromise;
}

export async function buscarServidoresSSOT(params?: {
  busca?: string;
  ente?: string;
  cargo?: string;
  lotacao?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ total: number; page: number; page_size: number; fonte: string; items: any[] }> {
  const win = window as any;
  const page = Math.max(1, Number(params?.page || 1));
  const pageSize = Math.min(200, Math.max(1, Number(params?.pageSize || 50)));
  try {
    const supaClient = win.OlymposSupabase && typeof win.OlymposSupabase.getClient === 'function'
      ? win.OlymposSupabase.getClient()
      : null;
    if (supaClient && typeof supaClient.rpc === 'function') {
      const { data, error } = await supaClient.rpc('rpc_buscar_servidores_paginado', {
        p_busca: String(params?.busca || ''),
        p_ente: String(params?.ente || ''),
        p_cargo: String(params?.cargo || ''),
        p_lotacao: String(params?.lotacao || ''),
        p_page: page,
        p_page_size: pageSize
      });
      if (!error && data && Array.isArray(data.items)) {
        return data;
      }
    }
  } catch {
    // fallback comprimido abaixo caso offline
  }

  try {
    const perf = win.OlymposPerfEngine;
    if (perf && typeof perf.fetchCompressedOrJson === 'function') {
      const arr = await perf.fetchCompressedOrJson('./data/servidores_consolidados.json.gz', './data/resumo_kpis.json');
      if (Array.isArray(arr)) {
        const busca = String(params?.busca || '').toLowerCase();
        const filtered = busca
          ? arr.filter((r: any) =>
              String(r?.n || '').toLowerCase().includes(busca) ||
              String(r?.g || '').toLowerCase().includes(busca) ||
              String(r?.l || '').toLowerCase().includes(busca)
            )
          : arr;
        const start = (page - 1) * pageSize;
        return {
          total: filtered.length,
          page,
          page_size: pageSize,
          fonte: 'gzip_fallback',
          items: filtered.slice(start, start + pageSize),
        };
      }
    }
  } catch {
    // ignora fallback offline indisponível
  }

  return { total: 0, page, page_size: pageSize, fonte: 'none', items: [] };
}

if (typeof window !== 'undefined') {
  (window as any).OlymposLazyData = {
    ensureEscolasSeedData,
    ensurePermutasData,
    buscarServidoresSSOT,
  };
}
