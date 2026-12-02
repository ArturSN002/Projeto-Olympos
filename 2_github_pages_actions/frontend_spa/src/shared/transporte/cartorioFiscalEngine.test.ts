import { describe, expect, it } from 'vitest';
import {
  abreviarNomeZeroPii,
  normalizarConsultaCartorio,
  parsearQrCarteira,
  validarQrContraSnapshotOffline,
  type RegistroSnapshotFiscal,
} from './cartorioFiscalEngine';

const SNAPSHOT_BASE: RegistroSnapshotFiscal[] = [
  {
    id_aluno: 'CM-2026-0001',
    nome_abreviado: 'Ana C. S.',
    semestre_codigo: '2026_1',
    rota_nome: 'Rota UFRN Noturno',
    carteira_variante_turno: 'MAT_NOT',
    carteira_valida_ate: '2026-12-31',
    carteira_versao: 2,
    status_atividade: 'ATIVO',
    status_validacao: 'APROVADO',
    hash_prefixo: 'abcdef1234567890',
  },
  {
    id_aluno: 'CM-2026-0002',
    nome_abreviado: 'Bruno M. L.',
    semestre_codigo: '2026_1',
    rota_nome: 'Rota IFRN Centro',
    carteira_variante_turno: 'MATUTINO',
    carteira_valida_ate: '2026-12-31',
    carteira_versao: 1,
    status_atividade: 'SUSPENSO',
    status_validacao: 'APROVADO',
    hash_prefixo: 'fedcba0987654321',
  },
  {
    id_aluno: 'CM-2026-0003',
    nome_abreviado: 'Carla R.',
    semestre_codigo: '2026_1',
    rota_nome: 'Rota IFRN Centro',
    carteira_variante_turno: 'VESPERTINO',
    carteira_valida_ate: '2026-06-30',
    carteira_versao: 1,
    status_atividade: 'ATIVO',
    status_validacao: 'APROVADO_MANUAL',
    hash_prefixo: '1122334455667788',
  },
];

describe('Onda 29 — cartorioFiscalEngine (Zero-PII + Offline QR)', () => {
  it('abrevia nomes sem expor nome completo nem PII', () => {
    expect(abreviarNomeZeroPii('Ana Clara Souza')).toBe('Ana C. S.');
    expect(abreviarNomeZeroPii('  Mariana  ')).toBe('Mariana');
    expect(abreviarNomeZeroPii('')).toBe('Estudante');
  });

  it('faz parse e normalizacao de payload QR, protocolo e hash hex', () => {
    const qr = 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|ABCDEF1234567890';
    const parsed = parsearQrCarteira(qr);
    expect(parsed).toEqual({
      versao: 'v1',
      idAluno: 'CM-2026-0001',
      semestreCodigo: '2026_1',
      varianteSigla: 'M+N',
      validaAte: '2026-12-31',
      hashPrefixo: 'abcdef1234567890',
    });

    expect(normalizarConsultaCartorio('cm-2026-0001').tipo).toBe('PROTOCOLO');
    expect(normalizarConsultaCartorio('abcdef123456').tipo).toBe('HASH');
    expect(normalizarConsultaCartorio('abc').tipo).toBe('INVALIDO');
  });

  it('retorna os 5 vereditos esperados no snapshot offline', () => {
    const qrValido = 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|ABCDEF1234567890';
    expect(validarQrContraSnapshotOffline(qrValido, SNAPSHOT_BASE, '2026-10-15').resultado).toBe('VALIDA');

    const qrAdulterado = 'OLYMPOS-CM|v1|CM-2026-0001|2026_1|M+N|2026-12-31|0000000000000000';
    expect(validarQrContraSnapshotOffline(qrAdulterado, SNAPSHOT_BASE, '2026-10-15').resultado).toBe('HASH_DIVERGENTE');

    const qrSuspenso = 'OLYMPOS-CM|v1|CM-2026-0002|2026_1|M|2026-12-31|FEDCBA0987654321';
    expect(validarQrContraSnapshotOffline(qrSuspenso, SNAPSHOT_BASE, '2026-10-15').resultado).toBe('SUSPENSA');

    const qrVencido = 'OLYMPOS-CM|v1|CM-2026-0003|2026_1|V|2026-06-30|1122334455667788';
    expect(validarQrContraSnapshotOffline(qrVencido, SNAPSHOT_BASE, '2026-10-15').resultado).toBe('VENCIDA');

    const qrDesconhecido = 'OLYMPOS-CM|v1|CM-2026-9999|2026_1|M|2026-12-31|9999999999999999';
    expect(validarQrContraSnapshotOffline(qrDesconhecido, SNAPSHOT_BASE, '2026-10-15').resultado).toBe('NAO_ENCONTRADA');
  });
});
