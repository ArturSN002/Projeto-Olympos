/**
 * Cache Offline Zero-PII (Onda 21) — Snapshots somente leitura para operação em campo.
 * Escopo estrito sem PII: escolas, calendário escolar e diário oficial sanitizado.
 */

export type OfflineDomainKey = 'escolas' | 'calendario' | 'diario';

export interface OfflineSnapshotRecord<T = unknown> {
  domain: OfflineDomainKey;
  updatedAt: number;
  items: T[];
}

const DB_NAME = 'olympos_offline_snapshots_v1';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const LS_PREFIX = 'olympos_offline_snap:';

const MAX_ITEMS_PER_DOMAIN: Record<OfflineDomainKey, number> = {
  escolas: 300,
  calendario: 350,
  diario: 200,
};

function sanitizeEscolaPublic(raw: any): Record<string, any> | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: String(raw.id || ''),
    inep: String(raw.inep || ''),
    nome: String(raw.nome || '').slice(0, 180),
    categoria: String(raw.categoria || 'Escola'),
    rede: String(raw.rede || 'Municipal'),
    zona: String(raw.zona || 'Urbana'),
    bairro: String(raw.bairro || raw.localidade || '').slice(0, 120),
    endereco: String(raw.endereco || '').slice(0, 220),
    gestor: String(raw.gestor || raw.diretor || '').slice(0, 120),
    segmentos: Array.isArray(raw.segmentos) ? raw.segmentos.slice(0, 10) : [],
    lat: typeof raw.lat === 'number' ? raw.lat : null,
    lng: typeof raw.lng === 'number' ? raw.lng : null,
  };
}

function sanitizeCalendarioPublic(raw: any): Record<string, any> | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: String(raw.id || ''),
    titulo: String(raw.titulo || raw.title || '').slice(0, 180),
    categoria: String(raw.categoria || 'agenda_intersetorial'),
    setor: String(raw.setor || ''),
    dataInicio: String(raw.dataInicio || raw.data_inicio || ''),
    dataFim: String(raw.dataFim || raw.data_fim || raw.dataInicio || ''),
    horaInicio: String(raw.horaInicio || ''),
    local: String(raw.local || '').slice(0, 140),
    status: String(raw.status || 'PENDENTE'),
    concluido: Boolean(raw.concluido),
    descricao: String(raw.descricao || '').slice(0, 260),
  };
}

function sanitizeDiarioZeroPii(raw: any): Record<string, any> | null {
  if (!raw || typeof raw !== 'object') return null;
  // Zero-PII estrito: omite listas nominais de servidores/matrículas e credenciais pessoais
  return {
    data: String(raw.data || raw.data_publicacao || '--'),
    setor: String(raw.setor || 'SMEB'),
    categoria: String(raw.categoria || raw.ato_tipo || 'ATO_OFICIAL'),
    escopoOrgao: String(raw.escopoOrgao || raw.escopo_orgao || 'SMEB'),
    secretariaOrigem: String(raw.secretariaOrigem || raw.secretaria_origem || raw.orgao || 'SMEB'),
    relevanciaSmeb: Boolean(raw.relevanciaSmeb ?? raw.relevancia_smeb ?? true),
    resumoIa: String(raw.resumoIa || raw.resumo_ia || '').slice(0, 240),
    tagsIa: Array.isArray(raw.tagsIa) ? raw.tagsIa.slice(0, 6) : [],
    modeloIa: String(raw.modeloIa || ''),
    titulo: String(raw.titulo || 'Publicação Oficial FEMURN').slice(0, 220),
    codigo: String(raw.codigo || raw.codigo_femurn || ''),
    servidores: [],
    matriculas: [],
    url: String(raw.url || raw.url_drive || ''),
    isDriveLink: Boolean(raw.isDriveLink),
    urlMateria: String(raw.urlMateria || ''),
    planilhaNome: raw.planilhaNome ? String(raw.planilhaNome) : undefined,
    origem: raw.origem ? String(raw.origem) : 'Cache Offline',
  };
}

export function sanitizeItemsZeroPii(domain: OfflineDomainKey, items: unknown[]): Array<Record<string, any>> {
  const list = Array.isArray(items) ? items.slice(0, MAX_ITEMS_PER_DOMAIN[domain] || 200) : [];
  const fn =
    domain === 'escolas'
      ? sanitizeEscolaPublic
      : domain === 'calendario'
        ? sanitizeCalendarioPublic
        : sanitizeDiarioZeroPii;
  const out: Array<Record<string, any>> = [];
  for (const item of list) {
    const clean = fn(item);
    if (clean) out.push(clean);
  }
  return out;
}

function openSnapshotDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'domain' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function saveFallbackLs(rec: OfflineSnapshotRecord): void {
  try {
    localStorage.setItem(`${LS_PREFIX}${rec.domain}`, JSON.stringify(rec));
  } catch {
    // ignore storage quota errors
  }
}

function loadFallbackLs<T>(domain: OfflineDomainKey): OfflineSnapshotRecord<T> | null {
  try {
    const raw = localStorage.getItem(`${LS_PREFIX}${domain}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items)) return parsed as OfflineSnapshotRecord<T>;
  } catch {
    // ignore invalid json
  }
  return null;
}

export async function saveOfflineSnapshot(domain: OfflineDomainKey, items: unknown[]): Promise<OfflineSnapshotRecord> {
  const rec: OfflineSnapshotRecord = {
    domain,
    updatedAt: Date.now(),
    items: sanitizeItemsZeroPii(domain, items),
  };
  saveFallbackLs(rec);
  const db = await openSnapshotDb();
  if (!db) return rec;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(rec);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  return rec;
}

export async function loadOfflineSnapshot<T = Record<string, any>>(
  domain: OfflineDomainKey
): Promise<OfflineSnapshotRecord<T> | null> {
  const db = await openSnapshotDb();
  if (db) {
    const fromIdb = await new Promise<OfflineSnapshotRecord<T> | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(domain);
        req.onsuccess = () => resolve((req.result as OfflineSnapshotRecord<T>) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb && Array.isArray(fromIdb.items)) return fromIdb;
  }
  return loadFallbackLs<T>(domain);
}

export function getLatestOfflineTimestamp(): number | null {
  const domains: OfflineDomainKey[] = ['escolas', 'calendario', 'diario'];
  let latest: number | null = null;
  for (const d of domains) {
    const rec = loadFallbackLs(d);
    if (rec && typeof rec.updatedAt === 'number' && (latest === null || rec.updatedAt > latest)) {
      latest = rec.updatedAt;
    }
  }
  return latest;
}

export function formatOfflineTimestampBr(ts: number | null): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

export async function clearOfflineSnapshot(domain: OfflineDomainKey): Promise<void> {
  try {
    localStorage.removeItem(`${LS_PREFIX}${domain}`);
  } catch {
    // ignore
  }
  const db = await openSnapshotDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(domain);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearOfflineSnapshots(): Promise<void> {
  for (const d of ['escolas', 'calendario', 'diario'] as OfflineDomainKey[]) {
    try {
      localStorage.removeItem(`${LS_PREFIX}${d}`);
    } catch {
      // ignore
    }
  }
  const db = await openSnapshotDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const offlineCacheApi = {
  saveOfflineSnapshot,
  loadOfflineSnapshot,
  getLatestOfflineTimestamp,
  formatOfflineTimestampBr,
  clearOfflineSnapshot,
  clearOfflineSnapshots,
  sanitizeItemsZeroPii,
};

if (typeof window !== 'undefined') {
  window.OlymposOfflineCache = offlineCacheApi;
}

export default offlineCacheApi;
