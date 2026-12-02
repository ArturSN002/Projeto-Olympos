/**
 * Hub Olympos V6.4.0 — Onda 24: Cibersegurança & Console Hardening
 * - Redação automática de JWT, Bearer, tokens de URL, CPF, e-mail e chaves sensíveis em logs
 * - Blindagem Anti-Tampering (Object.freeze + Object.defineProperty não gravável) para window.Olympos*
 * - Alerta institucional Anti-Self-XSS no Console de produção
 */

const SENSITIVE_KEY_RE = /token|secret|password|senha|jwt|apikey|api_key|authorization|cpf|email|cookie|private_key|refresh|matricula_cripto/i;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const QUERY_SECRET_RE = /([?&](?:apikey|access_token|refresh_token|token|secret|password)=)[^&\s#]+/gi;
const CPF_FORMATTED_RE = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

let consoleHardeningInstalled = false;

export function redactSensitiveText(input: unknown): string {
  return String(input ?? '')
    .replace(JWT_RE, '[REDACTED_JWT]')
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(QUERY_SECRET_RE, '$1[REDACTED]')
    .replace(CPF_FORMATTED_RE, '[REDACTED_CPF]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]');
}

export function redactConsoleArg(arg: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (arg === null || arg === undefined) return arg;
  if (typeof arg === 'string') return redactSensitiveText(arg);
  if (typeof arg === 'number' || typeof arg === 'boolean') return arg;
  if (arg instanceof Error) {
    return `${arg.name || 'Error'}: ${redactSensitiveText(arg.message)}`;
  }
  if (typeof arg !== 'object') return String(arg);

  if (seen.has(arg as object)) return '[Circular]';
  if (depth >= 2) return Array.isArray(arg) ? `[Array(${arg.length})]` : '[Object]';
  seen.add(arg as object);

  if (Array.isArray(arg)) {
    return arg.slice(0, 20).map((item) => redactConsoleArg(item, depth + 1, seen));
  }

  const out: Record<string, unknown> = {};
  const entries = Object.entries(arg as Record<string, unknown>).slice(0, 25);
  for (const [k, v] of entries) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactConsoleArg(v, depth + 1, seen);
    }
  }
  return out;
}

export function defineImmutableGlobal<T extends object>(name: string, value: T): T {
  const frozen = Object.isFrozen(value) ? value : Object.freeze(value);
  if (typeof window === 'undefined') return frozen;

  const win = window as unknown as Record<string, unknown>;
  const isVitest = Boolean((import.meta as any)?.env?.VITEST) || Boolean((globalThis as any).__vitest_worker__);

  if (isVitest) {
    try {
      win[name] = frozen;
    } catch {
      // ignora em mocks readonly
    }
    return frozen;
  }

  try {
    const desc = Object.getOwnPropertyDescriptor(win, name);
    if (!desc || desc.configurable) {
      Object.defineProperty(win, name, {
        value: frozen,
        writable: false,
        configurable: false,
        enumerable: false,
      });
      return frozen;
    }
  } catch {
    // fallback caso já esteja definido não-configurável
  }

  try {
    if (win[name] !== frozen) {
      win[name] = frozen;
    }
  } catch {
    // já travado como somente leitura
  }
  return frozen;
}

export function installConsoleHardening(): void {
  if (consoleHardeningInstalled || typeof window === 'undefined' || typeof console === 'undefined') return;
  consoleHardeningInstalled = true;

  const envObj = ((import.meta as any)?.env || {}) as Record<string, unknown>;
  const isTestEnv = Boolean(envObj.VITEST) || Boolean(navigator?.webdriver);
  const host = String(window.location?.hostname || '').toLowerCase();
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '';
  const isProductionBrowser = Boolean(envObj.PROD) && !isLocalHost && !isTestEnv;

  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);
  const origLog = console.log.bind(console);

  if (isProductionBrowser) {
    try {
      origLog(
        '%cPARE!',
        'color:#ef4444;font-size:32px;font-weight:900;text-shadow:0 1px 0 #7f1d1d;',
      );
      origLog(
        '%cÁrea técnica restrita à equipe SMEB Ceará-Mirim. Nunca cole códigos ou comandos recebidos de terceiros neste console (proteção contra Self-XSS).',
        'color:#f8fafc;background:#0f172a;padding:6px 10px;border-radius:6px;font-size:13px;',
      );
    } catch {
      // ignora em ambientes restritos
    }

    const noop = () => {};
    console.log = noop;
    console.debug = noop;
    console.info = noop;
  }

  console.warn = (...args: unknown[]) => {
    origWarn(...args.map((a) => redactConsoleArg(a)));
  };
  console.error = (...args: unknown[]) => {
    origError(...args.map((a) => redactConsoleArg(a)));
  };
}
