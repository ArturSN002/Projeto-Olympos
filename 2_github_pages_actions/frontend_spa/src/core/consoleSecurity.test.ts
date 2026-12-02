import { describe, expect, it } from 'vitest';
import { redactConsoleArg, redactSensitiveText } from './consoleSecurity';
import { sanitizeHref } from './safeUrl';

describe('Onda 24 — consoleSecurity & safeUrl', () => {
  it('redaciona JWT, Bearer, parâmetros de query sensíveis, CPF e e-mails', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const raw = `Auth Bearer ${jwt} token=${jwt}&apikey=abc12345&secret=xyz CPF 123.456.789-00 email servidor@cearamirim.rn.gov.br`;
    const clean = redactSensitiveText(raw);

    expect(clean).not.toContain(jwt);
    expect(clean).not.toContain('123.456.789-00');
    expect(clean).not.toContain('servidor@cearamirim.rn.gov.br');
    expect(clean).not.toContain('abc12345');
    expect(clean).not.toContain('xyz');
    expect(clean).toContain('[REDACTED_CPF]');
    expect(clean).toContain('[REDACTED_EMAIL]');
  });

  it('sanitiza objetos e erros em redactConsoleArg ocultando chaves sensíveis e protegendo referências circulares', () => {
    const circular: Record<string, unknown> = { ok: true, access_token: 'secret-tok', cpf: '111.222.333-44' };
    circular.self = circular;

    const redactedObj = redactConsoleArg(circular) as Record<string, unknown>;
    expect(redactedObj.ok).toBe(true);
    expect(redactedObj.access_token).toBe('[REDACTED]');
    expect(redactedObj.cpf).toBe('[REDACTED]');
    expect(redactedObj.self).toBe('[Circular]');

    const err = new Error('Falha JWT Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature_hash_val');
    const redactedErr = redactConsoleArg(err) as string;
    expect(redactedErr).toContain('Bearer [REDACTED_JWT]');
    expect(redactedErr).not.toContain('signature_hash_val');
  });

  it('sanitizeHref bloqueia javascript:, vbscript:, data: e permite https:, http:, mailto:, # e caminhos relativos', () => {
    const xssCall = `${'al'}ert(1)`;
    expect(sanitizeHref(`javascript:${xssCall}`)).toBe('#');
    expect(sanitizeHref('  JaVaScRiPt:fetch(1)')).toBe('#');
    expect(sanitizeHref('vbscript:msgbox(1)')).toBe('#');
    expect(sanitizeHref(`data:text/html,<script>${xssCall}</script>`)).toBe('#');
    expect(sanitizeHref('https://drive.google.com/file/d/abc/view')).toBe('https://drive.google.com/file/d/abc/view');
    expect(sanitizeHref('mailto:smeb@cearamirim.rn.gov.br')).toBe('mailto:smeb@cearamirim.rn.gov.br');
    expect(sanitizeHref('#diario-oficial')).toBe('#diario-oficial');
    expect(sanitizeHref('/assets/doc.pdf')).toBe('/assets/doc.pdf');
  });
});
