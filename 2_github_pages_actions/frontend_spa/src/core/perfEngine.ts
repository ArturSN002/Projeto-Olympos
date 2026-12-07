/**
 * Hub Olympos V5.9 — Motor de Alta Performance para GitHub Pages (OlymposPerfEngine)
 */
const DB_NAME = 'olympos_perf_cache_v3_1';
const STORE_NAME = 'datasets';
const DEFAULT_TTL_MS = 1000 * 60 * 60 * 12;

interface CacheEntry<T = unknown> {
  ts: number;
  ttl: number;
  data: T;
}

const memoryCache: Record<string, CacheEntry> = {};
let miniSearchInstance: any = null;
let tokenPrefixMap: Record<string, any[]> | null = null;
let indexedItemsById: Record<string, any> | null = null;
let indexedDatasetRef: any[] | null = null;
let workerInstance: Worker | null = null;
const workerCallbacks: Record<string, (data: unknown) => void> = {};

function normalizarTexto(txt: unknown): string {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizarMatricula(mat: unknown): string {
  return String(mat || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase().replace(/^0+/, '');
}

function openNativeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e: IDBVersionChangeEvent) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = (e: Event) => resolve((e.target as IDBOpenDBRequest).result);
      req.onerror = () => reject(req.error || new Error('Falha ao abrir IndexedDB'));
    } catch (err) {
      reject(err);
    }
  });
}

export function getCache<T = any>(key: string): Promise<T | null> {
  if (memoryCache[key] && Date.now() - memoryCache[key].ts < memoryCache[key].ttl) {
    return Promise.resolve(memoryCache[key].data as T);
  }

  const win = typeof window !== 'undefined' ? window : undefined;
  if (win && win.idbKeyval && typeof win.idbKeyval.get === 'function') {
    return win.idbKeyval
      .get(key)
      .then((entry: CacheEntry<T> | undefined) => {
        if (entry && entry.data && Date.now() - entry.ts < (entry.ttl || DEFAULT_TTL_MS)) {
          memoryCache[key] = entry;
          return entry.data;
        }
        return null;
      })
      .catch(() => null);
  }

  return openNativeDb()
    .then(
      (db) =>
        new Promise<T | null>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const getReq = store.get(key);
            getReq.onsuccess = () => {
              const entry = getReq.result as CacheEntry<T> | undefined;
              if (entry && entry.data && Date.now() - entry.ts < (entry.ttl || DEFAULT_TTL_MS)) {
                memoryCache[key] = entry;
                resolve(entry.data);
              } else {
                resolve(null);
              }
            };
            getReq.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        })
    )
    .catch(() => null);
}

export function setCache<T = unknown>(key: string, data: T, ttlMs?: number): Promise<boolean> {
  const entry: CacheEntry<T> = {
    ts: Date.now(),
    ttl: ttlMs || DEFAULT_TTL_MS,
    data
  };
  memoryCache[key] = entry;

  const win = typeof window !== 'undefined' ? window : undefined;
  if (win && win.idbKeyval && typeof win.idbKeyval.set === 'function') {
    return win.idbKeyval.set(key, entry).then(() => true).catch(() => false);
  }

  return openNativeDb()
    .then(
      (db) =>
        new Promise<boolean>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            store.put(entry, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          } catch {
            resolve(false);
          }
        })
    )
    .catch(() => false);
}

export function fetchCompressedOrJson<T = any>(gzUrl: string, jsonUrl: string): Promise<T> {
  const isBrowserHttp =
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
    (typeof DecompressionStream !== 'undefined' || (window.fflate && typeof window.fflate.gunzipSync === 'function'));

  if (!isBrowserHttp) {
    return fetch(jsonUrl).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  return fetch(gzUrl)
    .then((resp) => {
      if (!resp.ok) throw new Error('Gzip HTTP ' + resp.status);
      if (typeof DecompressionStream !== 'undefined' && resp.body && typeof resp.body.pipeThrough === 'function') {
        const ds = new DecompressionStream('gzip');
        const decompressedStream = resp.body.pipeThrough(ds);
        return new Response(decompressedStream).json();
      }
      if (window.fflate && typeof window.fflate.gunzipSync === 'function') {
        return resp.arrayBuffer().then((buf) => {
          const decompressed = window.fflate.gunzipSync(new Uint8Array(buf));
          const text = new TextDecoder('utf-8').decode(decompressed);
          return JSON.parse(text);
        });
      }
      throw new Error('Sem motor de descompressão');
    })
    .catch(() =>
      fetch(jsonUrl).then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
    );
}

export function buildSearchIndex(lista: any[]): void {
  if (!Array.isArray(lista) || lista.length === 0) return;
  if (indexedDatasetRef === lista && tokenPrefixMap) return;

  indexedDatasetRef = lista;
  tokenPrefixMap = Object.create(null);
  indexedItemsById = Object.create(null);

  for (let i = 0; i < lista.length; i++) {
    const s = lista[i];
    const uid = s.id || 'idx_' + i;
    s._uid = uid;
    if (!s._normNome) s._normNome = normalizarTexto(s.nome || s.n);
    if (!s._normMat) s._normMat = normalizarMatricula(s.matricula || s.m);
    if (!s._normCargo) s._normCargo = normalizarTexto(s.cargo || s.g);
    if (!s._normLot) s._normLot = normalizarTexto(s.lotacao || s.l);
    if (!s._normEnte) s._normEnte = normalizarTexto((s.enteId || '') + ' ' + (s.ente || '')).replace(/[^a-z0-9 ]/g, '');
    if (!s._normQuadro) s._normQuadro = normalizarTexto(s.quadro);
    if (!s._normRegime) s._normRegime = normalizarTexto(s.regime);
    if (!s._normSituacao) s._normSituacao = normalizarTexto(s.situacao || s.status);
    if (!s._searchBlob) {
      s._searchBlob = s._normNome + ' ' + s._normMat + ' ' + s._normCargo + ' ' + s._normLot + ' ' + s._normEnte;
    }

    if (indexedItemsById) indexedItemsById[uid] = s;

    const words = String(s._normNome).split(/\s+/);
    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      if (word.length >= 3 && tokenPrefixMap) {
        const pref = word.slice(0, 3);
        if (!tokenPrefixMap[pref]) tokenPrefixMap[pref] = [];
        tokenPrefixMap[pref].push(s);
      }
    }
    if (s._normMat && s._normMat.length >= 3 && tokenPrefixMap) {
      const matPref = s._normMat.slice(0, 3);
      if (!tokenPrefixMap[matPref]) tokenPrefixMap[matPref] = [];
      tokenPrefixMap[matPref].push(s);
    }
  }

  const win = typeof window !== 'undefined' ? window : undefined;
  if (win && typeof win.MiniSearch === 'function' && lista.length <= 15000) {
    try {
      miniSearchInstance = new win.MiniSearch({
        idField: '_uid',
        fields: ['nome', 'matricula', 'cargo', 'lotacao', 'ente'],
        storeFields: ['_uid'],
        searchOptions: { prefix: true, fuzzy: 0.15 }
      });
      miniSearchInstance.addAll(lista);
    } catch {
      miniSearchInstance = null;
    }
  }
}

export interface SearchServidoresFiltros {
  ente?: string;
  quadro?: string;
  regime?: string;
  situacao?: string;
}

export function fastSearchServidores(lista: any[], termo: string, filtros?: SearchServidoresFiltros): any[] {
  const f = filtros || {};
  buildSearchIndex(lista);

  const termoNorm = normalizarTexto(termo);
  const termoMat = normalizarMatricula(termo);
  const eFiltro = f.ente && f.ente !== 'todos' ? normalizarTexto(f.ente).replace(/[^a-z0-9]/g, '') : '';
  const qFiltro = f.quadro && f.quadro !== 'todos' ? normalizarTexto(f.quadro) : '';
  const rFiltro = f.regime && f.regime !== 'todos' ? normalizarTexto(f.regime) : '';
  const sitFiltro = f.situacao && f.situacao !== 'todos' ? normalizarTexto(f.situacao) : '';

  let candidatos = lista;

  if (termoNorm && termoNorm.length >= 3 && tokenPrefixMap) {
    const firstWord = termoNorm.split(/\s+/)[0];
    if (firstWord.length >= 3) {
      const bucket = tokenPrefixMap[firstWord.slice(0, 3)];
      if (bucket && bucket.length > 0 && bucket.length < lista.length) {
        candidatos = bucket;
      }
    }
  }

  const results: any[] = [];
  const seen: Record<string, boolean> = Object.create(null);

  function testItem(s: any): void {
    if (seen[s._uid]) return;
    if (termoNorm) {
      const matchBlob = s._searchBlob && s._searchBlob.indexOf(termoNorm) !== -1;
      const matchMat = termoMat && s._normMat && (s._normMat.indexOf(termoMat) !== -1 || termoMat.indexOf(s._normMat) !== -1);
      if (!matchBlob && !matchMat) return;
    }
    if (eFiltro && (!s._normEnte || s._normEnte.replace(/\s+/g, '').indexOf(eFiltro) === -1)) return;
    if (qFiltro && (!s._normQuadro || s._normQuadro.indexOf(qFiltro) === -1)) return;
    if (rFiltro && (!s._normRegime || s._normRegime.indexOf(rFiltro) === -1)) return;
    if (sitFiltro && (!s._normSituacao || s._normSituacao.indexOf(sitFiltro) === -1)) return;

    seen[s._uid] = true;
    results.push(s);
  }

  for (let i = 0; i < candidatos.length; i++) {
    testItem(candidatos[i]);
  }

  if (results.length === 0 && candidatos !== lista && termoNorm) {
    for (let j = 0; j < lista.length; j++) {
      testItem(lista[j]);
    }
  }

  return results;
}

export function getOrCreateWorker(): Worker | null {
  if (workerInstance) return workerInstance;
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return null;
  }
  try {
    const workerCode = [
      'self.onmessage = function(e) {',
      '  var msg = e.data || {};',
      '  var id = msg.id;',
      '  var task = msg.task;',
      '  try {',
      "    if (task === 'ping') {",
      "      self.postMessage({ id: id, ok: true, result: 'pong' });",
      '    } else {',
      '      self.postMessage({ id: id, ok: true, result: msg.payload });',
      '    }',
      '  } catch (err) {',
      '    self.postMessage({ id: id, ok: false, error: err.message });',
      '  }',
      '};'
    ].join('\n');
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    workerInstance = new Worker(URL.createObjectURL(blob));
    workerInstance.onmessage = (e: MessageEvent) => {
      const data = e.data || {};
      const cb = workerCallbacks[data.id];
      if (cb) {
        delete workerCallbacks[data.id];
        cb(data);
      }
    };
    return workerInstance;
  } catch {
    return null;
  }
}

export function debounce<T extends (...args: any[]) => void>(fn: T, waitMs?: number): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const delay = typeof waitMs === 'number' ? waitMs : 120;
  return function (this: unknown, ...args: Parameters<T>) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, delay);
  };
}

export function yieldToMain(): Promise<void> {
  const g = globalThis as typeof globalThis & { scheduler?: { yield?: () => Promise<void> } };
  if (g.scheduler && typeof g.scheduler.yield === 'function') {
    return g.scheduler.yield();
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function renderChunkedHtml(
  container: (HTMLElement & { _olymposRenderVersion?: number }) | null,
  htmlRowsArray: string[],
  initialChunkSize?: number
): void {
  if (!container || !Array.isArray(htmlRowsArray)) return;
  const firstBatch = initialChunkSize || 20;
  const renderVersion = (container._olymposRenderVersion || 0) + 1;
  container._olymposRenderVersion = renderVersion;

  if (htmlRowsArray.length <= firstBatch) {
    container.innerHTML = htmlRowsArray.join('');
    return;
  }

  container.innerHTML = htmlRowsArray.slice(0, firstBatch).join('');
  let offset = firstBatch;

  void (async () => {
    await yieldToMain();
    let deadline = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 16;
    while (offset < htmlRowsArray.length) {
      if (!container || container._olymposRenderVersion !== renderVersion) return;
      const nextSlice = htmlRowsArray.slice(offset, offset + 30);
      if (nextSlice.length > 0) {
        container.insertAdjacentHTML('beforeend', nextSlice.join(''));
      }
      offset += 30;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (offset < htmlRowsArray.length && now >= deadline) {
        await yieldToMain();
        deadline = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 16;
      }
    }
  })();
}

export function scheduleIdleWarmup(): void {
  if (typeof window === 'undefined') return;
  const runWarmup = () => {
    if (window.OlymposServidores && typeof window.OlymposServidores.carregarBaseConsolidadaAsync === 'function') {
      window.OlymposServidores.carregarBaseConsolidadaAsync()
        .then((lista: any[]) => {
          if (Array.isArray(lista) && lista.length > 0) {
            buildSearchIndex(lista);
          }
        })
        .catch(() => {});
    }
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(runWarmup, { timeout: 3500 });
  } else {
    setTimeout(runWarmup, 1800);
  }
}

export const OlymposPerfEngine = {
  getCache,
  setCache,
  fetchCompressedOrJson,
  buildSearchIndex,
  fastSearchServidores,
  getOrCreateWorker,
  debounce,
  yieldToMain,
  renderChunkedHtml,
  scheduleIdleWarmup,
  getMiniSearchInstance: () => miniSearchInstance
};

if (typeof window !== 'undefined') {
  window.OlymposPerfEngine = OlymposPerfEngine;
}

export default OlymposPerfEngine;
