// ==============================================================================
// OlymposDeviceTrust — Confiabilidade de Aparelho Pós-Logout Curto (Onda 16)
// WebCrypto ECDSA P-256 (extractable: false) em IndexedDB + Edge device-trust
// ==============================================================================
import { defineImmutableGlobal } from './consoleSecurity';
import { fetchWithTimeout } from './fetchTimeout';

const IDB_NAME = 'olympos_security_store';
const IDB_VERSION = 1;
const IDB_STORE = 'device_keys';
const DEFAULT_SUPABASE_URL = 'https://rbwizevjvbvjwtbwwyif.supabase.co';
const SESSION_TOKEN_KEY = 'olympos_device_trust_ephemeral_v1';

interface StoredDeviceRecord {
  userId: string;
  deviceId: string;
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
  deviceLabel: string;
  trustedUntil: string;
}

let inMemoryTrustToken = '';

function getDeviceTrustEndpoint(): string {
  const cfg =
    window.OlymposSupabase && typeof window.OlymposSupabase.getConfig === 'function'
      ? window.OlymposSupabase.getConfig()
      : null;
  const base = (cfg && cfg.url) || DEFAULT_SUPABASE_URL;
  return `${String(base).replace(/\/+$/, '')}/functions/v1/device-trust`;
}

function getAnonKey(): string {
  const cfg =
    window.OlymposSupabase && typeof window.OlymposSupabase.getConfig === 'function'
      ? window.OlymposSupabase.getConfig()
      : null;
  return (cfg && cfg.anonKey) || '';
}

function buildDeviceLabel(): string {
  const nav = typeof navigator !== 'undefined' ? navigator : ({} as Navigator);
  const platform = (nav as any).userAgentData?.platform || nav.platform || 'Estação';
  const ua = nav.userAgent || '';
  const browser = ua.includes('Edg')
    ? 'Edge'
    : ua.includes('Chrome')
      ? 'Chrome'
      : ua.includes('Firefox')
        ? 'Firefox'
        : ua.includes('Safari')
          ? 'Safari'
          : 'Navegador';
  return `${browser} • ${platform}`.slice(0, 80);
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir IndexedDB.'));
  });
}

async function idbGetRecord(userId: string): Promise<StoredDeviceRecord | null> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(userId);
    req.onsuccess = () => resolve((req.result as StoredDeviceRecord) || null);
    req.onerror = () => reject(req.error || new Error('Erro de leitura IndexedDB.'));
  });
}

async function idbPutRecord(record: StoredDeviceRecord): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Erro de escrita IndexedDB.'));
  });
}

async function idbDeleteRecord(userId: string): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.delete(userId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Erro ao remover registro IndexedDB.'));
  });
}

async function idbClearAll(): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Erro ao limpar IndexedDB.'));
  });
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export type RevogacaoMotivoErro =
  | 'missing_token'
  | 'unauthorized'
  | 'forbidden'
  | 'network_error'
  | 'server_error';

export interface RevogarAparelhoResultado {
  ok: boolean;
  remoteConfirmed: boolean;
  localCleared: boolean;
  status?: number;
  reason?: RevogacaoMotivoErro;
  message?: string;
}

class DeviceTrustEdgeError extends Error {
  status?: number;
  reason: Exclude<RevogacaoMotivoErro, 'missing_token'>;

  constructor(
    message: string,
    reason: Exclude<RevogacaoMotivoErro, 'missing_token'>,
    status?: number,
  ) {
    super(message);
    this.name = 'DeviceTrustEdgeError';
    this.reason = reason;
    this.status = status;
  }
}

async function callDeviceTrustEdge(jwtToken: string, body: Record<string, unknown>): Promise<any> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${jwtToken}`,
    'x-supabase-auth': jwtToken,
  };
  const anon = getAnonKey();
  if (anon) headers['apikey'] = anon;

  let resp: Response;
  try {
    resp = await fetchWithTimeout(getDeviceTrustEndpoint(), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }, 15_000);
  } catch (err) {
    const msg = err instanceof Error && err.message ? err.message : 'Falha de rede ao contactar o servidor.';
    throw new DeviceTrustEdgeError(msg, 'network_error');
  }
  const json = await resp.json().catch(() => ({ ok: false }));
  if (!resp.ok || json.ok === false) {
    const reason: Exclude<RevogacaoMotivoErro, 'missing_token'> =
      resp.status === 401 ? 'unauthorized' : resp.status === 403 ? 'forbidden' : 'server_error';
    throw new DeviceTrustEdgeError(json.mensagem || json.code || `HTTP ${resp.status}`, reason, resp.status);
  }
  return json;
}

export function setActiveTrustToken(token: string): void {
  inMemoryTrustToken = String(token || '').trim();
  try {
    if (inMemoryTrustToken) {
      sessionStorage.setItem(SESSION_TOKEN_KEY, inMemoryTrustToken);
    } else {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

export function getActiveTrustToken(): string {
  if (inMemoryTrustToken) return inMemoryTrustToken;
  try {
    inMemoryTrustToken = sessionStorage.getItem(SESSION_TOKEN_KEY) || '';
  } catch {
    inMemoryTrustToken = '';
  }
  return inMemoryTrustToken;
}

export function clearActiveTrustToken(): void {
  inMemoryTrustToken = '';
  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function registrarAparelhoConfiavel(jwtAal2: string, userId: string): Promise<{ ok: boolean; deviceId?: string; trustedUntil?: string }> {
  if (!jwtAal2 || !userId || !crypto?.subtle) return { ok: false };
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign', 'verify']
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const deviceLabel = buildDeviceLabel();

  const res = await callDeviceTrustEdge(jwtAal2, {
    action: 'register',
    deviceLabel,
    publicKeyJwk,
  });

  await idbPutRecord({
    userId,
    deviceId: String(res.deviceId),
    privateKey: keyPair.privateKey,
    publicKeyJwk,
    deviceLabel,
    trustedUntil: String(res.trustedUntil || ''),
  });

  return { ok: true, deviceId: res.deviceId, trustedUntil: res.trustedUntil };
}

export async function marcarJanelaCurtaPosLogout(jwtToken: string, userId: string): Promise<boolean> {
  try {
    if (!jwtToken || !userId) return false;
    const rec = await idbGetRecord(userId);
    if (!rec || !rec.deviceId) return false;
    const res = await callDeviceTrustEdge(jwtToken, {
      action: 'mark_short_grace',
      deviceId: rec.deviceId,
    });
    rec.trustedUntil = String(res.trustedUntil || rec.trustedUntil || '');
    await idbPutRecord(rec);
    return true;
  } catch {
    return false;
  } finally {
    clearActiveTrustToken();
  }
}

export async function tentarValidarAparelhoConfiavel(
  jwtToken: string,
  userId: string
): Promise<{ ok: boolean; deviceTrustToken?: string; trustedUntil?: string; deviceId?: string }> {
  try {
    if (!jwtToken || !userId || !crypto?.subtle) return { ok: false };
    const rec = await idbGetRecord(userId);
    if (!rec || !rec.deviceId || !rec.privateKey) return { ok: false };

    if (rec.trustedUntil && Date.parse(rec.trustedUntil) <= Date.now()) {
      await idbDeleteRecord(userId).catch(() => undefined);
      return { ok: false };
    }

    const ch = await callDeviceTrustEdge(jwtToken, {
      action: 'challenge',
      deviceId: rec.deviceId,
    });

    const canonical = `${userId}:${rec.deviceId}:${ch.nonce}:${ch.timestamp}`;
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      rec.privateKey,
      new TextEncoder().encode(canonical)
    );
    const signature = arrayBufferToBase64(sigBuf);

    const ver = await callDeviceTrustEdge(jwtToken, {
      action: 'verify',
      deviceId: rec.deviceId,
      nonce: ch.nonce,
      timestamp: ch.timestamp,
      signature,
    });

    if (ver?.deviceTrustToken) {
      setActiveTrustToken(ver.deviceTrustToken);
      return {
        ok: true,
        deviceId: rec.deviceId,
        deviceTrustToken: ver.deviceTrustToken,
        trustedUntil: ver.trustedUntil,
      };
    }
    return { ok: false };
  } catch {
    clearActiveTrustToken();
    return { ok: false };
  }
}

export async function listarAparelhosConfiaveis(jwtToken: string): Promise<any[]> {
  if (!jwtToken) return [];
  const res = await callDeviceTrustEdge(jwtToken, { action: 'list' });
  return Array.isArray(res.devices) ? res.devices : [];
}

export async function revogarAparelho(
  jwtToken: string,
  opts: { userId?: string; deviceId?: string; allDevices?: boolean } = {}
): Promise<RevogarAparelhoResultado> {
  const tokenLimpo = String(jwtToken || '').trim();
  clearActiveTrustToken();
  let localCleared = false;
  try {
    if (opts.allDevices || !opts.userId) {
      await idbClearAll();
    } else {
      await idbDeleteRecord(opts.userId);
    }
    localCleared = true;
  } catch {
    localCleared = false;
  }

  if (!tokenLimpo) {
    return {
      ok: false,
      remoteConfirmed: false,
      localCleared,
      reason: 'missing_token',
      message: 'Sessão sem token válido para confirmar revogação no servidor.',
    };
  }

  try {
    await callDeviceTrustEdge(tokenLimpo, {
      action: 'revoke',
      deviceId: opts.deviceId || '',
      allDevices: Boolean(opts.allDevices),
    });
    return {
      ok: true,
      remoteConfirmed: true,
      localCleared,
    };
  } catch (err) {
    if (err instanceof DeviceTrustEdgeError) {
      return {
        ok: false,
        remoteConfirmed: false,
        localCleared,
        status: err.status,
        reason: err.reason,
        message: err.message,
      };
    }
    return {
      ok: false,
      remoteConfirmed: false,
      localCleared,
      reason: 'server_error',
      message: err instanceof Error ? err.message : 'Falha desconhecida ao revogar no servidor.',
    };
  }
}

const deviceTrustApi = {
  registrarAparelhoConfiavel,
  marcarJanelaCurtaPosLogout,
  tentarValidarAparelhoConfiavel,
  listarAparelhosConfiaveis,
  revogarAparelho,
  getActiveTrustToken,
  setActiveTrustToken,
  clearActiveTrustToken,
};

if (typeof window !== 'undefined') {
  defineImmutableGlobal('OlymposDeviceTrust', deviceTrustApi);
}

export default deviceTrustApi;
