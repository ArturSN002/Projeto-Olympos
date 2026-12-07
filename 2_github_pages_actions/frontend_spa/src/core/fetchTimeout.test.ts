import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestTimeoutError, fetchWithTimeout } from './fetchTimeout';

describe('fetchWithTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retorna a resposta normalmente antes de expirar o prazo', async () => {
    const fakeResp = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(fakeResp);

    const resp = await fetchWithTimeout('https://exemplo.test/api', { method: 'GET' }, 5_000);
    expect(resp.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejeita com RequestTimeoutError ao estourar o timeout nativo de AbortSignal.timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      return new Promise((_resolve, reject) => {
        const sig = init?.signal;
        if (sig?.aborted) {
          reject(new DOMException('Timed out', 'TimeoutError'));
          return;
        }
        sig?.addEventListener('abort', () => {
          reject(new DOMException('Timed out', 'TimeoutError'));
        });
      });
    });

    await expect(fetchWithTimeout('https://exemplo.test/lento', {}, 25)).rejects.toSatisfy(
      (err: unknown) => err instanceof RequestTimeoutError && err.code === 'REQUEST_TIMEOUT'
    );
  });

  it('utiliza fallback com AbortController e timers quando AbortSignal.timeout não está disponível', async () => {
    vi.useFakeTimers();
    const originalTimeout = AbortSignal.timeout;
    Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: undefined });

    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      });

      const pending = fetchWithTimeout('https://exemplo.test/fallback', {}, 1_000);
      const assertion = expect(pending).rejects.toMatchObject({
        name: 'RequestTimeoutError',
        code: 'REQUEST_TIMEOUT',
      });
      await vi.advanceTimersByTimeAsync(1_050);
      await assertion;
    } finally {
      Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: originalTimeout });
    }
  });

  it('preserva abort externo sem mascarar como RequestTimeoutError', async () => {
    const extController = new AbortController();
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('User canceled', 'AbortError'));
        });
      });
    });

    const promise = fetchWithTimeout('https://exemplo.test/cancel', { signal: extController.signal }, 5_000);
    extController.abort();

    await expect(promise).rejects.toSatisfy((err: unknown) => !(err instanceof RequestTimeoutError));
  });
});
