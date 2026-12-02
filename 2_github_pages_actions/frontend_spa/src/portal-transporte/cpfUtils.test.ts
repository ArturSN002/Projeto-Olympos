import { describe, expect, it } from 'vitest';
import {
  escapeHtmlPortal,
  formatarCpf,
  formatarTamanhoBytes,
  mascararCpfPortal,
  normalizarCpf,
  validarCpfModulo11,
  validarForcaSenha,
  validarPeriodoEstagioPortal,
} from './cpfUtils';

function gerarCpfSintetico(base9: string): string {
  const nums = base9.replace(/\D/g, '').slice(0, 9).split('').map(Number);
  const s1 = nums.reduce((acc, n, i) => acc + n * (10 - i), 0);
  const r1 = (s1 * 10) % 11;
  const d1 = r1 === 10 ? 0 : r1;
  nums.push(d1);
  const s2 = nums.reduce((acc, n, i) => acc + n * (11 - i), 0);
  const r2 = (s2 * 10) % 11;
  const d2 = r2 === 10 ? 0 : r2;
  nums.push(d2);
  return nums.join('');
}

describe('portal-transporte/cpfUtils', () => {
  it('valida CPF pelo algoritmo Módulo 11 e rejeita repetidos ou adulterados', () => {
    const cpfValido = gerarCpfSintetico('482915370');
    expect(validarCpfModulo11(cpfValido)).toBe(true);
    expect(validarCpfModulo11(formatarCpf(cpfValido))).toBe(true);

    const adulterado = `${cpfValido.slice(0, 10)}${(Number(cpfValido[10]) + 1) % 10}`;
    expect(validarCpfModulo11(adulterado)).toBe(false);
    expect(validarCpfModulo11('11111111111')).toBe(false);
    expect(validarCpfModulo11('12345')).toBe(false);
  });

  it('formata e mascara CPF corretamente sem expor pontas', () => {
    const cpf = gerarCpfSintetico('739104826');
    const masked = mascararCpfPortal(cpf);
    expect(masked).toBe(`***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`);
    expect(normalizarCpf(formatarCpf(cpf))).toBe(cpf);
  });

  it('valida força mínima da senha de campo', () => {
    expect(validarForcaSenha('Abc1234').ok).toBe(false);
    expect(validarForcaSenha('somenteletras').ok).toBe(false);
    expect(validarForcaSenha('123456789').ok).toBe(false);
    expect(validarForcaSenha('Olympos2026').ok).toBe(true);
  });

  it('valida vigência de período de estágio', () => {
    const ref = new Date('2026-06-15T12:00:00Z');
    expect(validarPeriodoEstagioPortal('2026-03-01', '2026-12-20', ref).ok).toBe(true);
    expect(validarPeriodoEstagioPortal('2026-09-01', '2026-06-01', ref).ok).toBe(false);
    expect(validarPeriodoEstagioPortal('2026-01-01', '2026-05-01', ref).ok).toBe(false);
  });

  it('formata tamanho de bytes e escapa HTML perigoso', () => {
    expect(formatarTamanhoBytes(512)).toBe('512 B');
    expect(formatarTamanhoBytes(2048)).toBe('2.0 KB');
    expect(escapeHtmlPortal(`<img src=x onerror="x"> & 'ok'`)).toBe('&lt;img src=x onerror=&quot;x&quot;&gt; &amp; &#39;ok&#39;');
  });
});
