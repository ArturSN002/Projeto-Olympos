import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearActiveTrustToken,
  getActiveTrustToken,
  listarAparelhosConfiaveis,
  marcarJanelaCurtaPosLogout,
  registrarAparelhoConfiavel,
  revogarAparelho,
  setActiveTrustToken,
  tentarValidarAparelhoConfiavel,
} from './deviceTrust';

function installMemoryIndexedDbShim(): Map<string, any> {
  const records = new Map<string, any>();

  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => undefined,
    transaction: () => ({
      objectStore: () => ({
        get: (key: string) => {
          const req: any = {};
          queueMicrotask(() => {
            req.result = records.get(key) ?? undefined;
            req.onsuccess?.();
          });
          return req;
        },
        put: (val: any) => {
          const req: any = {};
          queueMicrotask(() => {
            records.set(String(val.userId), val);
            req.onsuccess?.();
          });
          return req;
        },
        delete: (key: string) => {
          const req: any = {};
          queueMicrotask(() => {
            records.delete(key);
            req.onsuccess?.();
          });
          return req;
        },
        clear: () => {
          const req: any = {};
          queueMicrotask(() => {
            records.clear();
            req.onsuccess?.();
          });
          return req;
        },
      }),
    }),
  };

  (globalThis as any).indexedDB = {
    open: () => {
      const req: any = { result: fakeDb };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };

  return records;
}

describe('deviceTrust (ECDSA P-256 Não-Exportável + Edge Device-Trust)', () => {
  let idbMap: Map<string, any>;

  beforeEach(() => {
    sessionStorage.clear();
    clearActiveTrustToken();
    idbMap = installMemoryIndexedDbShim();
    if (!globalThis.crypto?.subtle) {
      Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
    }
    window.OlymposSupabase = {
      getConfig: () => ({ url: 'https://rbwizevjvbvjwtbwwyif.supabase.co', anonKey: 'anon-test' }),
    };
  });

  it('registra aparelho P-256 não-exportável, valida desafio ECDSA e revoga sessão', async () => {
    const trustedUntilFuture = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      if (body.action === 'register') {
        expect(body.publicKeyJwk?.kty).toBe('EC');
        expect(body.publicKeyJwk?.crv).toBe('P-256');
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, deviceId: 'dev-001', trustedUntil: trustedUntilFuture }),
        };
      }
      if (body.action === 'mark_short_grace') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, trustedUntil: trustedUntilFuture }),
        };
      }
      if (body.action === 'challenge') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, nonce: 'nonce-123', timestamp: 1796000000 }),
        };
      }
      if (body.action === 'verify') {
        expect(typeof body.signature).toBe('string');
        expect(body.signature.length).toBeGreaterThan(20);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            deviceTrustToken: 'dt-token-xyz',
            trustedUntil: trustedUntilFuture,
          }),
        };
      }
      if (body.action === 'list') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, devices: [{ id: 'dev-001', device_label: 'Chrome • Win32' }] }),
        };
      }
      if (body.action === 'revoke') {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 400, json: async () => ({ ok: false }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const reg = await registrarAparelhoConfiavel('jwt-aal2', 'user-1');
    expect(reg).toEqual({ ok: true, deviceId: 'dev-001', trustedUntil: trustedUntilFuture });

    const stored = idbMap.get('user-1');
    expect(stored.privateKey.extractable).toBe(false);

    setActiveTrustToken('tok-temp');
    expect(getActiveTrustToken()).toBe('tok-temp');

    const graced = await marcarJanelaCurtaPosLogout('jwt-aal2', 'user-1');
    expect(graced).toBe(true);
    expect(getActiveTrustToken()).toBe('');

    const verified = await tentarValidarAparelhoConfiavel('jwt-aal1', 'user-1');
    expect(verified.ok).toBe(true);
    expect(verified.deviceTrustToken).toBe('dt-token-xyz');
    expect(getActiveTrustToken()).toBe('dt-token-xyz');

    const lista = await listarAparelhosConfiaveis('jwt-aal1');
    expect(lista).toHaveLength(1);

    const revoked = await revogarAparelho('jwt-aal1', { userId: 'user-1', deviceId: 'dev-001' });
    expect(revoked).toEqual({ ok: true, remoteConfirmed: true, localCleared: true });
    expect(getActiveTrustToken()).toBe('');
    expect(idbMap.has('user-1')).toBe(false);
  });

  it('distingue falta de token, 401, 403 e falha de rede na revogação sem falso sucesso remoto', async () => {
    const semeiaLocal = () => {
      idbMap.set('user-r', {
        userId: 'user-r',
        deviceId: 'dev-r',
        privateKey: {} as CryptoKey,
        publicKeyJwk: {},
        deviceLabel: 'Test',
        trustedUntil: new Date(Date.now() + 60_000).toISOString(),
      });
      setActiveTrustToken('tok-local');
    };

    // 1. Falta de token -> não chama fetch, limpa local, remoteConfirmed=false
    const fetchMissing = vi.fn();
    vi.stubGlobal('fetch', fetchMissing);
    semeiaLocal();
    const resMissing = await revogarAparelho('', { userId: 'user-r', deviceId: 'dev-r' });
    expect(resMissing.ok).toBe(false);
    expect(resMissing.remoteConfirmed).toBe(false);
    expect(resMissing.localCleared).toBe(true);
    expect(resMissing.reason).toBe('missing_token');
    expect(fetchMissing).not.toHaveBeenCalled();
    expect(getActiveTrustToken()).toBe('');
    expect(idbMap.has('user-r')).toBe(false);

    // 2. HTTP 401 (sessão expirada)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, mensagem: 'Expirado' }), { status: 401 })));
    semeiaLocal();
    const res401 = await revogarAparelho('jwt-exp', { userId: 'user-r', deviceId: 'dev-r' });
    expect(res401.ok).toBe(false);
    expect(res401.remoteConfirmed).toBe(false);
    expect(res401.localCleared).toBe(true);
    expect(res401.reason).toBe('unauthorized');
    expect(res401.status).toBe(401);
    expect(idbMap.has('user-r')).toBe(false);

    // 3. HTTP 403 (recusado)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, mensagem: 'Recusado' }), { status: 403 })));
    semeiaLocal();
    const res403 = await revogarAparelho('jwt-neg', { userId: 'user-r', deviceId: 'dev-r' });
    expect(res403.ok).toBe(false);
    expect(res403.remoteConfirmed).toBe(false);
    expect(res403.localCleared).toBe(true);
    expect(res403.reason).toBe('forbidden');
    expect(res403.status).toBe(403);
    expect(idbMap.has('user-r')).toBe(false);

    // 4. Falha de rede
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    semeiaLocal();
    const resNet = await revogarAparelho('jwt-ok', { userId: 'user-r', deviceId: 'dev-r' });
    expect(resNet.ok).toBe(false);
    expect(resNet.remoteConfirmed).toBe(false);
    expect(resNet.localCleared).toBe(true);
    expect(resNet.reason).toBe('network_error');
    expect(idbMap.has('user-r')).toBe(false);
  });

  it('rejeita e remove localmente registro expirado sem chamar endpoint challenge', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    idbMap.set('user-exp', {
      userId: 'user-exp',
      deviceId: 'dev-exp',
      privateKey: {} as CryptoKey,
      publicKeyJwk: {},
      deviceLabel: 'Test',
      trustedUntil: new Date(Date.now() - 60_000).toISOString(),
    });

    const res = await tentarValidarAparelhoConfiavel('jwt-aal1', 'user-exp');
    expect(res.ok).toBe(false);
    expect(idbMap.has('user-exp')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
