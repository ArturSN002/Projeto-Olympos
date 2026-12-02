/**
 * OlymposPasswordSecurity — Módulo de Proteção de Senhas e Verificação HaveIBeenPwned (k-Anonymity SHA-1)
 */
import { defineImmutableGlobal } from './consoleSecurity';
export interface HibpCheckResult {
  leaked: boolean;
  pwned: boolean;
  count: number;
  breachCount: number;
  checked: boolean;
}

export interface ComplexityResult {
  valid: boolean;
  errors: string[];
}

export async function sha1Hex(text: string): Promise<string> {
  const input = typeof text === 'string' ? text : String(text || '');

  const cryptoObj: Crypto | undefined =
    (typeof window !== 'undefined' && (window.crypto || window.msCrypto)) ||
    (typeof globalThis !== 'undefined' ? globalThis.crypto : undefined);

  if (cryptoObj && cryptoObj.subtle && typeof TextEncoder !== 'undefined') {
    const encoder = new TextEncoder();
    const data = encoder.encode(input);
    const hashBuffer = await cryptoObj.subtle.digest('SHA-1', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  throw new Error('Ambiente criptográfico seguro (Web Crypto API) não disponível.');
}

export async function checkHaveIBeenPwned(password: string): Promise<HibpCheckResult> {
  if (!password || typeof password !== 'string') {
    return { leaked: false, pwned: false, count: 0, breachCount: 0, checked: false };
  }

  try {
    const fullHash = await sha1Hex(password);
    const prefix = fullHash.substring(0, 5);
    const suffix = fullHash.substring(5);

    const fetchFn = typeof fetch === 'function' ? fetch : (typeof window !== 'undefined' ? window.fetch : null);
    if (!fetchFn) {
      console.warn('[OlymposPasswordSecurity] Função fetch não disponível no ambiente.');
      return { leaked: false, pwned: false, count: 0, breachCount: 0, checked: false };
    }

    const response = await fetchFn('https://api.pwnedpasswords.com/range/' + prefix, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true'
      }
    });

    if (!response.ok) {
      console.warn(`[OlymposPasswordSecurity] API HaveIBeenPwned indisponível (HTTP ${response.status}). Prosseguindo em modo defensivo.`);
      return { leaked: false, pwned: false, count: 0, breachCount: 0, checked: false };
    }

    const bodyText = await response.text();
    const lines = bodyText.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split(':');
      if (parts[0] && parts[0].toUpperCase() === suffix) {
        const count = parseInt(parts[1], 10) || 1;
        return { leaked: true, pwned: true, count, breachCount: count, checked: true };
      }
    }

    return { leaked: false, pwned: false, count: 0, breachCount: 0, checked: true };
  } catch (err) {
    console.warn('[OlymposPasswordSecurity] Falha na verificação de vazamento HaveIBeenPwned:', err);
    return { leaked: false, pwned: false, count: 0, breachCount: 0, checked: false };
  }
}

export function validateComplexity(password: string): ComplexityResult {
  const errors: string[] = [];
  const pwd = password || '';
  if (!password || typeof password !== 'string' || password.length < 12) {
    errors.push('A senha deve possuir pelo menos 12 caracteres.');
  }
  if (!/[A-Z]/.test(pwd)) {
    errors.push('A senha deve conter ao menos uma letra maiúscula.');
  }
  if (!/[a-z]/.test(pwd)) {
    errors.push('A senha deve conter ao menos uma letra minúscula.');
  }
  if (!/[0-9]/.test(pwd)) {
    errors.push('A senha deve conter ao menos um número.');
  }
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(pwd)) {
    errors.push('A senha deve conter ao menos um caractere especial (!@#$%...).');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export const OlymposPasswordSecurity = {
  sha1Hex,
  checkHaveIBeenPwned,
  validateComplexity
};

if (typeof window !== 'undefined') {
  defineImmutableGlobal('OlymposPasswordSecurity', OlymposPasswordSecurity);
  defineImmutableGlobal('OlymposPasswordGuard', OlymposPasswordSecurity);
}

export default OlymposPasswordSecurity;
