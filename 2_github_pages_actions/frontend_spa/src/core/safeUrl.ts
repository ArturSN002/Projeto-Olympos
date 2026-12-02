/**
 * Hub Olympos V6.4.0 — Onda 24: Sanitização Estrita de URLs / HREFs
 * Bloqueia esquemas javascript:, vbscript:, data: e payloads com caracteres de controle.
 */

const SAFE_RELATIVE_RE = /^(\/|#|\.\.?\/)/;

export function sanitizeHref(rawUrl: unknown, fallback = '#'): string {
  const cleaned = String(rawUrl ?? '')
    .replace(/[\u0000-\u001F\u007F\s]+/g, ' ')
    .trim();
  if (!cleaned) return fallback;

  const compactForScheme = cleaned.replace(/[\s\u0000-\u001F\u007F]+/g, '').toLowerCase();
  if (
    compactForScheme.startsWith('javascript:') ||
    compactForScheme.startsWith('vbscript:') ||
    compactForScheme.startsWith('data:')
  ) {
    return fallback;
  }

  if (SAFE_RELATIVE_RE.test(cleaned)) {
    return cleaned;
  }

  try {
    const base = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://localhost';
    const parsed = new URL(cleaned, base);
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'https:' || proto === 'http:' || proto === 'mailto:') {
      return cleaned;
    }
    return fallback;
  } catch {
    return fallback;
  }
}
