export class RequestTimeoutError extends Error {
  readonly code = 'REQUEST_TIMEOUT';

  constructor(message: string) {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 20_000
): Promise<Response> {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API indisponível neste ambiente.');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return fetch(input, init);
  }

  const externalSignal = init.signal;
  const timeoutLabel = `${Math.max(1, Math.round(timeoutMs / 1000))}s`;
  const timeoutMsg = `Tempo limite de rede excedido (${timeoutLabel}).`;

  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    if (!externalSignal) {
      try {
        return await fetch(input, { ...init, signal: timeoutSignal });
      } catch (err) {
        if (timeoutSignal.aborted || (err instanceof Error && err.name === 'TimeoutError')) {
          throw new RequestTimeoutError(timeoutMsg);
        }
        throw err;
      }
    }
    if (typeof AbortSignal.any === 'function') {
      const combinedSignal = AbortSignal.any([externalSignal, timeoutSignal]);
      try {
        return await fetch(input, { ...init, signal: combinedSignal });
      } catch (err) {
        if (!externalSignal.aborted && (timeoutSignal.aborted || (err instanceof Error && err.name === 'TimeoutError'))) {
          throw new RequestTimeoutError(timeoutMsg);
        }
        throw err;
      }
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  let onExternalAbort: (() => void) | null = null;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      onExternalAbort = () => controller.abort(externalSignal.reason);
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut && !externalSignal?.aborted) {
      throw new RequestTimeoutError(timeoutMsg);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
