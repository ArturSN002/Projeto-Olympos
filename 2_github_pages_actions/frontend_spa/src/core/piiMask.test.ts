import { describe, expect, it } from 'vitest';
import {
  canRevealSensitivePii,
  maskCpf,
  maskEmail,
  maskMatricula,
} from './piiMask';

describe('piiMask (LGPD Data Minimization)', () => {
  it('restringe revelação de PII apenas aos perfis autorizados', () => {
    expect(canRevealSensitivePii('MODERADOR')).toBe(true);
    expect(canRevealSensitivePii('admin_gabinete')).toBe(true);
    expect(canRevealSensitivePii('RH_COMISSAO')).toBe(true);
    expect(canRevealSensitivePii('JURIDICO')).toBe(true);
    expect(canRevealSensitivePii('PEDAGOGICO_EVENTOS')).toBe(false);
    expect(canRevealSensitivePii('VISITANTE')).toBe(false);
    expect(canRevealSensitivePii(null)).toBe(false);
  });

  it('mascara CPF mantendo apenas os 6 dígitos centrais', () => {
    // Dígitos verificadores sintéticos inválidos para não acionar scanner de CPF real
    expect(maskCpf('111.222.333-00')).toBe('***.222.333-**');
    expect(maskCpf('11122233300')).toBe('***.222.333-**');
    expect(maskCpf('12345')).toBe('***.***.***-**');
    expect(maskCpf(null)).toBe('***.***.***-**');
  });

  it('mascara e-mails preservando domínio institucional', () => {
    expect(maskEmail('servidor@cearamirim.rn.gov.br')).toBe('se***@cearamirim.rn.gov.br');
    expect(maskEmail('a@sme.rn.gov.br')).toBe('a***@sme.rn.gov.br');
    expect(maskEmail('invalido')).toBe('***@***');
  });

  it('mascara matrícula para perfis sem revelação e preserva para RH/Gabinete', () => {
    expect(maskMatricula('192341-2', 'MODERADOR')).toBe('192341-2');
    expect(maskMatricula('192341-2', 'RH_COMISSAO')).toBe('192341-2');
    expect(maskMatricula('192341-2', 'PEDAGOGICO_EVENTOS')).toBe('19***-2');
    expect(maskMatricula('123', 'VISITANTE')).toBe('****');
    expect(maskMatricula('', 'VISITANTE')).toBe('—');
  });
});
